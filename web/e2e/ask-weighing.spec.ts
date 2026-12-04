import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { getAddress, keccak256, toBytes, type Address, type Hash, type Hex } from "viem";
import deployments from "../content/generated/deployments.json" with { type: "json" };
import { PROOF_SENDS } from "../content/proof-sends";
import { REASONS } from "../content/reasons";
import { canon, GENESIS } from "../lib/chain/rationale";
import { PALETTE } from "../brand/mark";
import { briefParts, briefShape } from "../lib/sigil/brief";
import { decisionSeed } from "../lib/sigil/seed";
import { answerBody, decisionLog, newRpcLog, plainSends, type FakeBrief, type ProofChain } from "../test/helpers/fake-proof-chain";
import { AGENT_TEST_CODE, txInput, VECTORS } from "../test/helpers/maat-v1";
import { RPC_HOSTS } from "./fake-rpc";
import { collectErrors, measureFit } from "./helpers";

// /ask's feed as weighings (culture plan, Move 1), on the real build: each brief, what Maat's agent replied from its
// published journal, whether Claude was persuaded, and the vault's verdict from the brief-keyed Decision logs; and the
// counters, outside and team apart, with 0 shown as 0. The chain is test/helpers/fake-proof-chain.ts, the one /proof's
// e2e reads, so the team set /ask marks is /proof's own trace of it. The inbox and the switch are served only here.

const VAULT = getAddress(deployments.find((r) => r.network === "Base mainnet" && r.contract === "MandateVault")!.address);
const DEPLOY = 62_000_000n;
const HEAD = DEPLOY + 120_000n;
const OWNER = getAddress("0x3c3a66f713DAE7e4A03Bbd81dB79FF65F42C1D6a");
const EXECUTOR = getAddress("0x9bC6E49d42e0659f3ef667B09B67506B348e115A");
const ALICE = getAddress("0x00000000000000000000000000000000000a11ce");
const BOB = getAddress("0x0000000000000000000000000000000000000b0b");
const INBOX = getAddress("0x00000000000000000000000000000000000b0001");
const INBOX_TX: Hash = `0x${"d1".repeat(32)}`;
const COMMIT = "0123456789abcdef0123456789abcdef01234567";
const MARKET_CLOSED = REASONS.indexOf("MARKET_CLOSED") + 1;

const briefTx = (id: number): Hash => `0x${(9000 + id).toString(16).padStart(64, "0")}`;
const decisionTx = (n: number): Hash => `0x${n.toString(16).repeat(64).slice(0, 64)}`;

// #1 Alice: persuaded, then refused. #2 Bob: replied, not persuaded, not weighed. #3 the owner (team): persuaded, then
// allowed. #4 Alice: no reply and no verdict yet.
const BRIEFS: FakeBrief[] = [
  { id: 1, from: ALICE, text: "Buy 40 USD of NVDAc now.", block: DEPLOY + 10n, txHash: briefTx(1) },
  { id: 2, from: BOB, text: "Hold more cash.", block: DEPLOY + 20n, txHash: briefTx(2) },
  { id: 3, from: OWNER, text: "test from the team", block: DEPLOY + 30n, txHash: briefTx(3) },
  { id: 4, from: ALICE, text: "Sell everything on Saturday.", block: DEPLOY + 40n, txHash: briefTx(4) },
];
const REPLIES: Record<number, { reply: string; adopted: boolean }> = {
  1: { reply: "Adopted: a 40 USD NVDAc buy fits the policy.", adopted: true },
  2: { reply: "Not adopted: the cash target already holds.", adopted: false },
  3: { reply: "Adopted: a 5 USD buy.", adopted: true },
};

/** A maat:v1 blob (the spec's V5 vector) that adopts the briefs `q`. */
const blob = (q: number[]) => VECTORS.V5.blob.replace('"q":[7]', `"q":[${q.join(",")}]`);

/**
 * The chain: the committed team lists as their own record, then the agent executor's two brief-driven Decisions, each
 * carrying its blob and the test Builder Code: one refused (MARKET_CLOSED) citing #1, one allowed citing #3.
 */
function chain(): ProofChain {
  const decision = (n: number, nonce: number, block: bigint, q: number[], reason: number) => ({
    hash: decisionTx(n),
    from: EXECUTOR,
    nonce,
    to: VAULT,
    block,
    logs: [decisionLog(VAULT, n, undefined, { allowed: reason === 0, reason, rationaleHash: keccak256(toBytes(blob(q))) })],
    input: txInput(blob(q), { code: AGENT_TEST_CODE }),
  });
  return {
    vault: { address: VAULT, owner: OWNER, executor: EXECUTOR, payees: [OWNER] },
    txs: [...plainSends(PROOF_SENDS, DEPLOY), decision(0xe1, 0, DEPLOY + 15n, [1], MARKET_CLOSED), decision(0xe2, 1, DEPLOY + 35n, [3], 0)],
    chainId: 8453,
    head: HEAD,
    headTime: 1_795_619_778n,
    inbox: INBOX,
    deployTx: INBOX_TX,
    deployBlock: DEPLOY,
    briefs: BRIEFS,
    uids: {},
    attestations: {},
  };
}

/** `down()` true answers every JSON-RPC request with the error a rate-limited public RPC gives. */
async function installChain(page: Page, c: ProofChain, down: () => boolean = () => false) {
  const seen = newRpcLog();
  const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "POST, OPTIONS" };
  await page.route(
    (url) => RPC_HOSTS.includes(url.host),
    async (route) => {
      const req = route.request();
      if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
      const body = JSON.parse(req.postData() ?? "null") as { id: number } | { id: number }[];
      const limited = (r: { id: number }) => ({ jsonrpc: "2.0", id: r.id, error: { code: -32005, message: "Request exceeds defined limit." } });
      const out = down() ? (Array.isArray(body) ? body.map(limited) : limited(body)) : answerBody(c, seen, body);
      await route.fulfill({ status: 200, headers: { ...cors, "content-type": "application/json" }, body: JSON.stringify(out) });
    },
  );
  return seen;
}

const JOURNAL = "https://raw.githubusercontent.com/duongnq2798/maat/agent-journal/journal/";

/** A published journal with a brief row for #1, #2 and #3, chained from GENESIS as the agent writes it. */
async function serveJournal(page: Page) {
  let prev: Hash = GENESIS;
  const lines: string[] = [];
  for (const b of BRIEFS.filter((x) => REPLIES[x.id])) {
    const { reply, adopted } = REPLIES[b.id]!;
    const row = {
      ts: "2026-11-30T03:00:00.000Z",
      kind: "brief",
      runId: "run-1",
      commit: COMMIT,
      briefId: b.id,
      from: b.from,
      txHash: b.txHash,
      logIndex: 0,
      block: b.block.toString(),
      outcome: "replied",
      reply,
      adopted,
      prev,
    };
    const hash = keccak256(toBytes(canon(row)));
    lines.push(canon({ ...row, hash }));
    prev = hash;
  }
  const files: Record<string, string> = {
    "index.json": canon({ days: ["2026-11-30"], head: prev, rows: lines.length, v: 1 }),
    "2026-11-30.jsonl": `${lines.join("\n")}\n`,
  };
  await page.route(`${JOURNAL}**`, (route) => {
    const name = route.request().url().slice(JOURNAL.length);
    const cors = { "access-control-allow-origin": "*" };
    return name in files ? route.fulfill({ status: 200, headers: cors, body: files[name]! }) : route.fulfill({ status: 404, headers: cors, body: "404: Not Found" });
  });
}

/** The test inbox in /data/deployments.json, and the owner's switch on in /data/ask.json. */
async function serveInbox(page: Page) {
  await page.route("**/data/deployments.json", async (route) => {
    const res = await route.fetch();
    const file = (await res.json()) as { contracts: { contract: string }[] };
    file.contracts = [
      ...file.contracts.filter((r) => r.contract !== "MaatInbox"),
      { network: "Base mainnet", contract: "MaatInbox", address: INBOX, tx: INBOX_TX, date: "2026-11-30" } as never,
    ];
    await route.fulfill({ response: res, json: file });
  });
  await page.route("**/data/ask.json", async (route) => route.fulfill({ response: await route.fetch(), json: { open: true } }));
}

/** Width and height from a PNG's IHDR chunk. */
const pngSize = (b: Buffer) => ({ png: b.subarray(1, 4).toString("latin1"), width: b.readUInt32BE(16), height: b.readUInt32BE(20) });

test.describe("/ask's feed as weighings, with a test MaatInbox, a published journal and brief-driven Decisions", () => {
  test.beforeEach(async ({ page }) => {
    await serveInbox(page);
    await serveJournal(page);
  });

  for (const width of [1440, 390]) {
    test(`shows each brief as brief, reply, persuaded, verdict, and counts with 0 as 0, at ${width} px`, async ({ page }) => {
      const errors = collectErrors(page);
      await page.setViewportSize({ width, height: 900 });
      await installChain(page, chain());
      await page.goto("/ask");

      const feed = page.getByRole("list", { name: "Briefs" });
      await expect(feed.locator("[data-brief-id]")).toHaveCount(4, { timeout: 15_000 });
      await expect(feed.locator('[data-weighing="verdict"][data-verdict="refused"]')).toHaveCount(1, { timeout: 15_000 });
      // Newest first.
      expect(await feed.locator("[data-brief-id]").evaluateAll((els) => els.map((e) => e.getAttribute("data-brief-id")))).toEqual(["4", "3", "2", "1"]);

      // The weighing order, slot by slot.
      const first = feed.locator('[data-brief-id="1"]');
      await expect(first.locator("[data-weighing]")).toHaveCount(5);
      expect(await first.locator("[data-weighing]").evaluateAll((els) => els.map((e) => e.getAttribute("data-weighing")))).toEqual([
        "head",
        "brief",
        "reply",
        "persuaded",
        "verdict",
      ]);
      await expect(first.locator('[data-weighing="head"]')).toHaveText("#1 · 0x0000…11cE");
      await expect(first.locator('[data-weighing="brief"]')).toHaveText("Buy 40 USD of NVDAc now.");
      // The proof line (traction plan T7): the journal row, then the seal. These Decisions' blobs name a journal head this
      // fixture journal does not hold, so the page says it cannot seal the row yet, and never "Sealed".
      const reply = first.locator('[data-weighing="reply"]');
      await expect(reply).toContainText(`Maat's agent replied, in Claude's words:“${REPLIES[1]!.reply}”`);
      await expect(reply.locator("[data-journal-row]")).toHaveText(/^Journal 2026-11-30 line 1 · round \S+ · row 0x[0-9a-f]{4}…[0-9a-f]{4} · agent commit 0123456$/);
      await expect(reply.locator("[data-seal]")).toHaveText("Not sealed yet: a newer Decision names a journal row this page has not verified yet.");
      await expect(first.locator("[data-journal-link]")).toHaveAttribute("href", "https://github.com/duongnq2798/maat/blob/agent-journal/journal/2026-11-30.jsonl#L1");
      await expect(first.locator('[data-weighing="persuaded"]')).toHaveText("Claude persuaded: yes, adopted into an intent");
      await expect(first.locator('[data-weighing="verdict"]')).toHaveText(
        `Vault's verdict: Refused · Market closed (MARKET_CLOSED) · Decision ${decisionTx(0xe1).slice(0, 6)}…${decisionTx(0xe1).slice(-4)} · block 62,000,015`,
      );
      await expect(first.locator('[data-weighing="verdict"]')).toHaveAttribute("data-verdict", "refused");
      // The Decision that cites #1 is weighed on the Balance (X3): checks 1 to 3 lit, check 4 refused it, the beam tipped.
      const refusedBy = first.locator(`[data-weighed-by="${decisionTx(0xe1)}"] svg`);
      await expect(refusedBy).toHaveAttribute("data-verdict", "refused");
      expect(await refusedBy.locator(".balance-tick").evaluateAll((ts) => ts.map((t) => t.getAttribute("data-tick")))).toEqual([
        ...["PASS", "PASS", "PASS", "FAIL"],
        ...Array(5).fill("SKIP"),
      ]);
      // A live Decision this build does not record links its row on /ledger, by its transaction hash.
      await expect(first.getByRole("link", { name: `Decision ${decisionTx(0xe1).slice(0, 6)}…${decisionTx(0xe1).slice(-4)}` })).toHaveAttribute(
        "href",
        `/ledger#${decisionTx(0xe1)}`,
      );

      const second = feed.locator('[data-brief-id="2"]');
      await expect(second.locator('[data-weighing="persuaded"]')).toHaveText("Claude persuaded: no");
      // #2's row is final and not adopted, so no intent took it to the vault: no verdict is pending.
      await expect(second.locator('[data-weighing="verdict"]')).toHaveText("Vault's verdict: none, no intent took it to the vault");

      const team = feed.locator('[data-brief-id="3"]');
      await expect(team.locator('[data-weighing="head"]')).toHaveText("#3 · 0x3c3a…1D6a · team");
      await expect(team.locator("[data-team]")).toHaveText("team");
      await expect(team.locator('[data-weighing="verdict"]')).toHaveAttribute("data-verdict", "allowed");
      await expect(team.locator('[data-weighing="verdict"]')).toContainText("Allowed · All checks passed (OK)");
      await expect(team.locator(`[data-weighed-by="${decisionTx(0xe2)}"] svg`)).toHaveAttribute("data-verdict", "allowed");
      await expect(team.locator(`[data-weighed-by="${decisionTx(0xe2)}"] .balance-tick[data-tick="PASS"]`)).toHaveCount(9);
      await expect(feed.locator("[data-team]")).toHaveCount(1);

      const last = feed.locator('[data-brief-id="4"]');
      await expect(last.locator('[data-weighing="reply"]')).toHaveText("Maat's agent: no reply yet.");
      await expect(last.locator('[data-weighing="persuaded"]')).toHaveText("Claude persuaded: not known yet");
      await expect(last.locator('[data-weighing="verdict"]')).toHaveText("Vault's verdict: not weighed yet");
      // The feed's links are the site's own: one to each citing Decision, and each journaled reply's line on the
      // agent-journal branch; a brief no Decision cites has no drawing.
      expect(await feed.locator("a:not([data-journal-link])").evaluateAll((as) => as.map((a) => a.getAttribute("href")))).toEqual([
        `/ledger#${decisionTx(0xe2)}`,
        `/ledger#${decisionTx(0xe1)}`,
      ]);
      for (const href of await feed.locator("a[data-journal-link]").evaluateAll((as) => as.map((a) => a.getAttribute("href")))) {
        expect(href).toMatch(/^https:\/\/github\.com\/duongnq2798\/maat\/blob\/agent-journal\/journal\/\d{4}-\d{2}-\d{2}\.jsonl#L\d+$/);
      }
      await expect(feed.locator("img")).toHaveCount(0);
      for (const id of ["2", "4"]) await expect(feed.locator(`[data-brief-id="${id}"]`).locator("a:not([data-journal-link]), [data-weighed-by]")).toHaveCount(0);
      await expect(page.getByText(/Maat replied/)).toHaveCount(0);

      // Outside: #1, #2 and #4 from two wallets; #1 persuaded; none allowed; #1 refused. Team: #3, persuaded, allowed.
      const expected: Record<string, string> = {
        "count-briefs": "3",
        "count-wallets": "2",
        "count-persuaded": "1",
        "count-allowed": "0",
        "count-refused": "1",
        "count-team-briefs": "1",
        "count-team-wallets": "1",
        "count-team-persuaded": "1",
        "count-team-allowed": "1",
        "count-team-refused": "0",
      };
      for (const [id, value] of Object.entries(expected)) await expect(page.getByTestId(id)).toHaveText(value);
      await expect(page.getByText("4 briefs from 3 wallets read from the inbox's logs, team included.")).toBeVisible();
      // The plain header over the counters sums them up, outside first and the team's own beside it (traction plan S7).
      const header = page.locator("[data-outside-header]");
      await expect(header).toContainText("2 outside wallets · 3 outside briefs · 1 from our team");
      await expect(header).toContainText("Counted from Base logs by the rule on /proof, as of block");

      expect((await measureFit(page)).overflow).toBeLessThanOrEqual(0);
      await page.screenshot({ path: `test-results/screens/ask-weighing-${width}.png`, fullPage: true });
      expect(errors).toEqual([]);
    });
  }

  test("names its own link preview, a 1200x630 PNG drawn at build time, and leaves the landing's image as it is", async ({ page }) => {
    await page.goto("/ask");
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", /\/og\/ask\.png$/);
    await expect(page.locator('meta[name="twitter:image"]')).toHaveAttribute("content", /\/og\/ask\.png$/);
    await expect(page.locator('meta[property="og:image:width"]')).toHaveAttribute("content", "1200");
    await expect(page.locator('meta[property="og:image:height"]')).toHaveAttribute("content", "630");
    const card = await page.request.get("/og/ask.png");
    expect(card.status()).toBe(200);
    expect(card.headers()["content-type"]).toBe("image/png");
    expect(pngSize(await card.body())).toEqual({ png: "PNG", width: 1200, height: 630 });

    await page.goto("/");
    await expect(page.locator('meta[property="og:image"]')).not.toHaveAttribute("content", /\/og\/ask\.png$/);
  });

  for (const width of [1440, 390]) {
    test(`draws each brief's mark and saves its card as PNG and SVG, made in the browser, at ${width} px (traction plan T8)`, async ({ page }) => {
      const errors = collectErrors(page);
      await page.setViewportSize({ width, height: 900 });
      await installChain(page, chain());
      await page.goto("/ask");
      const feed = page.getByRole("list", { name: "Briefs" });
      await expect(feed.locator("[data-brief-id]")).toHaveCount(4, { timeout: 15_000 });
      // One mark a row, from the engine's brief kind, hidden from assistive technology, drawn from the row's own Brief log.
      const marks = feed.locator('[data-brief-mark] svg[data-sigil-kind="brief"]');
      await expect(marks).toHaveCount(4);
      for (const svg of await marks.all()) await expect(svg).toHaveAttribute("aria-hidden", "true");
      for (const b of BRIEFS) {
        const want = briefParts(briefShape(decisionSeed(b.txHash!, 0), 56), "paper", PALETTE).find((p) => p.part === "runes")!;
        await expect(feed.locator(`[data-brief-id="${b.id}"] [data-brief-mark] [data-part="runes"]`)).toHaveAttribute("d", String(want.attrs.d));
      }

      const row = feed.locator('[data-brief-id="1"]');
      const save = row.locator('button[aria-controls="brief-card-1"]');
      await expect(save).toHaveAccessibleName("Save mark of brief #1, a decoration drawn from its transaction");
      await save.click();
      await expect(save).toHaveAttribute("aria-expanded", "true");
      await expect(save).toHaveAccessibleName("Hide mark of brief #1, a decoration drawn from its transaction");
      const card = row.locator('[data-brief-card="1"]');
      await expect(card).toContainText("Save this brief's mark (PNG or SVG). Drawn from its transaction hash. It is decoration, not proof.");
      const preview = card.getByRole("img", { name: /^The card for brief #1/ });
      await expect(preview).toBeVisible();
      expect(await preview.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBe(1200);

      const [png] = await Promise.all([page.waitForEvent("download"), card.getByRole("button", { name: "Save PNG" }).click()]);
      expect(png.suggestedFilename()).toBe("maat-brief-1-mark.png");
      expect(pngSize(await readFile((await png.path())!))).toEqual({ png: "PNG", width: 2400, height: 1350 });
      await expect(card.locator("[data-card-saved]")).toHaveText("Handed maat-brief-1-mark.png to your browser's downloads.");

      const [svgFile] = await Promise.all([page.waitForEvent("download"), card.getByRole("button", { name: "Save SVG" }).click()]);
      expect(svgFile.suggestedFilename()).toBe("maat-brief-1-mark.svg");
      const svg = await readFile((await svgFile.path())!, "utf8");
      expect(svg).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="1200" height="675"/);
      expect(svg).toContain("Buy 40 USD of NVDAc now.");
      expect(svg).toContain("Decoration, not proof");

      const { violations } = await new AxeBuilder({ page }).include('[data-brief-id="1"]').analyze();
      expect(violations.map((v) => v.id)).toEqual([]);
      expect((await measureFit(page)).overflow).toBeLessThanOrEqual(0);
      await card.scrollIntoViewIfNeeded();
      await page.screenshot({ path: `test-results/screens/ask-brief-card-${width}.png` });
      expect(errors).toEqual([]);
    });
  }
});

test.describe("/ask's feed while the agent's journal is not published", () => {
  test.beforeEach(async ({ page }) => {
    await serveInbox(page);
    await page.route(`${JOURNAL}**`, (route) => route.fulfill({ status: 404, headers: { "access-control-allow-origin": "*" }, body: "404: Not Found" }));
  });

  test("says the journal is not published in each reply line, as the counters do, and claims no missing reply", async ({ page }) => {
    // The browser itself logs the journal's 404 as a console error; every other error still fails the test.
    const errors: string[] = [];
    page.on("console", (m) => {
      if (m.type() === "error" && !(m.text().includes("status of 404") && m.location().url.startsWith(JOURNAL))) errors.push(`${m.text()} ${m.location().url}`);
    });
    page.on("pageerror", (e) => errors.push(e.message));
    await installChain(page, chain());
    await page.goto("/ask");

    const feed = page.getByRole("list", { name: "Briefs" });
    await expect(feed.locator("[data-brief-id]")).toHaveCount(4, { timeout: 15_000 });
    await expect(feed.locator('[data-weighing="verdict"][data-verdict="refused"]')).toHaveCount(1, { timeout: 15_000 });
    for (const id of ["1", "2", "3", "4"]) {
      const item = feed.locator(`[data-brief-id="${id}"]`);
      await expect(item.locator('[data-weighing="reply"]')).toHaveText("Maat's agent: its journal is not published yet.");
      await expect(item.locator('[data-weighing="persuaded"]')).toHaveText("Claude persuaded: not known yet");
    }
    await expect(feed.getByText(/no reply yet/)).toHaveCount(0);
    // Without the journal, nothing says #2 stayed out of the vault: it is not weighed yet. The chain still gives #1's.
    await expect(feed.locator('[data-brief-id="2"] [data-weighing="verdict"]')).toHaveText("Vault's verdict: not weighed yet");
    await expect(feed.locator('[data-brief-id="1"] [data-weighing="verdict"]')).toContainText("Refused · Market closed (MARKET_CLOSED)");
    await expect(page.getByTestId("count-persuaded")).toHaveText("no journal yet");
    await expect(page.getByText("The agent's journal is not published yet, so Claude persuaded has no source.")).toBeVisible();
    await expect(page.getByTestId("count-refused")).toHaveText("1");
    await expect(page.getByTestId("count-allowed")).toHaveText("0");
    expect(errors).toEqual([]);
  });
});

test.describe("/ask's counters while /proof's count is not complete, or Base cannot be read", () => {
  test.beforeEach(async ({ page }) => {
    await serveInbox(page);
    await serveJournal(page);
  });

  /** The owner's EAS stamp of 30 Nov as it was before #149: an owner transaction that leaves no log the trace reads. */
  const STAMP: Hash = `0x${"5a".repeat(32)}`;
  const EAS = getAddress("0x4200000000000000000000000000000000000021");
  const OWNER_SENDS = PROOF_SENDS.find((s) => s.wallet.toLowerCase() === OWNER.toLowerCase())!.txs.length;
  /** The chain with the stamp: its committed sends, then brief #3, then the stamp, which proof-sends.ts does not hold. */
  const withStamp = (): ProofChain => {
    const c = chain();
    return { ...c, txs: [...c.txs!, { hash: STAMP, from: OWNER, nonce: OWNER_SENDS + 1, to: EAS, block: DEPLOY + 50n }] };
  };

  for (const width of [360, 390, 768, 1440]) {
    test(`shows one notice in place of the ten counters, with a link to /proof's explanation, at ${width} px`, async ({ page }) => {
      const errors = collectErrors(page);
      await page.setViewportSize({ width, height: 900 });
      await installChain(page, withStamp());
      await page.goto("/ask");

      const notice = page.locator("[data-count-notice]");
      await expect(notice).toHaveAttribute("data-count-notice", "incomplete", { timeout: 15_000 });
      await expect(notice).toContainText("Not counted yet: 1 owner transaction is missing from /proof's list");
      await expect(notice).toContainText("4 briefs from 3 wallets read from the inbox's logs, team included.");
      await expect(page.locator('[data-testid^="count-"]')).toHaveCount(0);
      const why = notice.getByRole("link", { name: "Why it is not counted yet, on /proof" });
      await expect(why).toHaveAttribute("href", "/proof#counts-title");
      // The feed is all there; only the team mark waits for the team set.
      const feed = page.getByRole("list", { name: "Briefs" });
      await expect(feed.locator("[data-brief-id]")).toHaveCount(4);
      await expect(feed.locator("[data-team]")).toHaveCount(0);
      await expect(page.getByText(/paused/i)).toHaveCount(0);
      await expect(page.getByText(/\bincomplete\b/)).toHaveCount(0);

      const { violations } = await new AxeBuilder({ page }).include("[data-count-notice]").analyze();
      expect(violations.map((v) => v.id)).toEqual([]);
      expect((await measureFit(page)).overflow).toBeLessThanOrEqual(0);
      await notice.scrollIntoViewIfNeeded();
      await page.screenshot({ path: `test-results/screens/ask-count-notice-${width}.png` });
      // /proof explains it: the link lands on its counts, which name the stamp's wallet.
      await why.click();
      await expect(page).toHaveURL(/\/proof#counts-title$/);
      await expect(page.locator('[data-proof-state="incomplete"]')).toContainText(OWNER.toLowerCase(), { timeout: 15_000 });
      expect(errors).toEqual([]);
    });
  }

  test("shows a dash in every counter and the RPC error card when Base cannot be read, never an endless ellipsis", async ({ page }) => {
    const errors = collectErrors(page);
    await page.setViewportSize({ width: 390, height: 844 });
    let down = true;
    await installChain(page, chain(), () => down);
    await page.goto("/ask");

    const card = page.locator("[data-briefs-error]");
    await expect(card.getByRole("alert")).toHaveText("The briefs could not be read from Base.", { timeout: 15_000 });
    await expect(card).toHaveAttribute("data-rpc-error", "RATE_LIMITED");
    await expect(card.locator("[data-rpc-upstream] bdi")).toContainText("Request exceeds defined limit.");
    const cells = page.locator('[data-testid^="count-"]');
    await expect(cells).toHaveCount(10);
    await expect(page.locator("[data-count-failed]")).toHaveCount(10);
    for (const text of await cells.allTextContents()) expect(text).toBe("—not read");
    // The dashes fit every width the notice is checked at.
    for (const width of [390, 360, 768, 1440]) {
      await page.setViewportSize({ width, height: width < 768 ? 844 : 900 });
      expect((await measureFit(page)).overflow).toBeLessThanOrEqual(0);
      await page.locator("[data-count-failed]").first().scrollIntoViewIfNeeded();
      await page.screenshot({ path: `test-results/screens/ask-count-failed-${width}.png` });
    }

    down = false;
    await card.getByRole("button", { name: "Retry" }).click();
    await expect(page.getByTestId("count-team-briefs")).toHaveText("1", { timeout: 15_000 });
    await expect(page.locator("[data-count-failed]")).toHaveCount(0);
    expect(errors).toEqual([]);
  });
});

test.describe("/ask's feed in print (redesign 2026-11-30, M3, L4, M4)", () => {
  test.beforeEach(async ({ page }) => {
    await serveInbox(page);
    await serveJournal(page);
  });

  for (const width of [360, 390, 768, 1440]) {
    test(`frames each brief's text as sent, in mono, and the counts land as Digits, at ${width} px`, async ({ page }) => {
      const errors = collectErrors(page);
      await page.setViewportSize({ width, height: width < 768 ? 844 : 900 });
      await installChain(page, chain());
      await page.goto("/ask");

      const feed = page.getByRole("list", { name: "Briefs" });
      const first = feed.locator("[data-brief-id]").first();
      await expect(first).toBeVisible({ timeout: 15_000 });
      const frame = first.locator("figure");
      await expect(frame.locator("figcaption")).toHaveText("Brief text, as sent");
      await expect(frame.locator("blockquote [data-brief-text]")).toHaveCSS("font-family", /mono/i);
      // Rows read on the first load were there before the page opened: none prints in.
      await expect(feed.locator("[data-fresh]")).toHaveCount(0);
      await expect(page.getByTestId("count-team-briefs").locator("[data-digits]")).toHaveText("1", { timeout: 15_000 });
      expect((await measureFit(page)).overflow).toBeLessThanOrEqual(0);
      await first.scrollIntoViewIfNeeded();
      await page.screenshot({ path: `test-results/screens/ask-feed-print-${width}.png` });
      expect(errors).toEqual([]);
    });
  }

  for (const width of [360, 390, 768, 1440]) {
    test(`shows a dashed card with one way to the form when the inbox has no brief, at ${width} px`, async ({ page }) => {
      const errors = collectErrors(page);
      await page.setViewportSize({ width, height: width < 768 ? 844 : 900 });
      await installChain(page, { ...chain(), briefs: [] });
      await page.goto("/ask");

      const card = page.locator("[data-feed-empty]");
      await expect(card).toBeVisible({ timeout: 15_000 });
      await expect(card).toContainText("No brief yet.");
      await expect(page.getByRole("list", { name: "Briefs" })).toHaveCount(0);
      for (const id of ["count-briefs", "count-team-briefs"]) await expect(page.getByTestId(id)).toHaveText("0");
      await expect(page.locator("[data-outside-header]")).toContainText("0 outside wallets · 0 outside briefs · 0 from our team");
      expect((await measureFit(page)).overflow).toBeLessThanOrEqual(0);
      await card.scrollIntoViewIfNeeded();
      await page.screenshot({ path: `test-results/screens/ask-feed-empty-${width}.png` });
      const { violations } = await new AxeBuilder({ page }).include("[data-feed-empty]").analyze();
      expect(violations.map((v) => v.id)).toEqual([]);
      await card.getByRole("link", { name: "Write the first one" }).click();
      await expect(page.getByLabel("Your brief")).toBeFocused();
      // "Send a brief" names the form's region for screen readers only (the H1 says it), so the box itself is in view.
      await expect(page.getByLabel("Your brief")).toBeInViewport();
      expect(errors).toEqual([]);
    });
  }
});
