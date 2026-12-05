import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { getAddress, type Address, type Hash, type Hex } from "viem";
import deployments from "../content/generated/deployments.json" with { type: "json" };
import { VERIFIED_ACCOUNT_SCHEMA } from "../app/(site)/proof/verified";
import { ASK_OPEN } from "../content/ask-open";
import { PROOF_SENDS } from "../content/proof-sends";
import { answerBody, decisionLog, executorSetLog, newRpcLog, plainSends, type ProofChain, type ProofRpcLog } from "../test/helpers/fake-proof-chain";
import { RPC_HOSTS } from "./fake-rpc";
import { collectErrors } from "./helpers";

// The committed MaatInbox row, read as lib/chain/inbox.ts inboxDeployment reads it. That module is not loaded here:
// its imports read JSON without an import attribute, which the e2e loader refuses.
const ROW = deployments.find((r) => r.network === "Base mainnet" && r.contract === "MaatInbox" && r.address.trim() !== "");
const RECORDED = ROW ? { inbox: getAddress(ROW.address.trim()), deployTx: ROW.tx.trim() === "" ? null : (ROW.tx.trim() as Hash) } : null;
const DEPLOY = 62_000_000n;
const HEAD = DEPLOY + 120_000n;
const OWNER = getAddress("0x3c3a66f713DAE7e4A03Bbd81dB79FF65F42C1D6a");
const EXECUTOR = getAddress("0x9bC6E49d42e0659f3ef667B09B67506B348e115A");
const ALICE = getAddress("0x00000000000000000000000000000000000a11ce");
const BOB = getAddress("0x0000000000000000000000000000000000000b0b");
// A test inbox, served to the real build only by the second describe below.
const INBOX = getAddress("0x00000000000000000000000000000000000b0001");
const INBOX_TX: Hash = `0x${"d1".repeat(32)}`;
const UID: Hex = `0x${"a1".repeat(32)}`;
const ZERO32: Hex = `0x${"0".repeat(64)}`;
const VAULT = getAddress(deployments.find((r) => r.network === "Base mainnet" && r.contract === "MandateVault")!.address);
/** How many sends the owner's committed list holds: in the chain below, its nonces 0 to OWNER_SENDS - 1. */
const OWNER_SENDS = PROOF_SENDS.find((s) => s.wallet.toLowerCase() === OWNER.toLowerCase())!.txs.length;

/**
 * A chain for `briefs`, with the committed team lists as its own record: the owner's committed transactions come
 * first; then it hands the agent executor the role with setExecutor, and the executor sends three Decisions. Those
 * four, and each brief, are sends no committed list holds: the trace finds them from the vault's and the inbox's logs.
 * The vault gives the owner as owner() and its one payee.
 */
function chain(inbox: Address, deployTx: Hash | null, briefs: ProofChain["briefs"]): ProofChain {
  return {
    vault: { address: VAULT, owner: OWNER, executor: EXECUTOR, payees: [OWNER] },
    txs: [
      ...plainSends(PROOF_SENDS, DEPLOY),
      { hash: `0x${"e1".repeat(32)}`, from: OWNER, nonce: OWNER_SENDS, to: VAULT, block: DEPLOY + 1n, logs: [executorSetLog(VAULT, EXECUTOR)] },
      ...[0, 1, 2].map((i) => ({
        hash: `0x${(0xe2 + i).toString(16).repeat(32)}` as Hash,
        from: EXECUTOR,
        nonce: i,
        to: VAULT,
        block: DEPLOY + 2n + BigInt(i),
        logs: [decisionLog(VAULT, i + 1)],
      })),
    ],
    chainId: 8453,
    head: HEAD,
    headTime: 1_795_619_778n,
    inbox,
    deployTx: deployTx ?? INBOX_TX,
    deployBlock: DEPLOY,
    briefs,
    uids: { [ALICE.toLowerCase()]: UID },
    attestations: {
      [UID]: {
        uid: UID,
        schema: VERIFIED_ACCOUNT_SCHEMA,
        time: 1_795_000_000n,
        expirationTime: 0n,
        revocationTime: 0n,
        refUID: ZERO32,
        recipient: ALICE,
        attester: getAddress("0x357458739F90461b99789350868CD7CF330Dd7EE"),
        revocable: true,
        data: `0x${"0".repeat(63)}1`,
      },
    },
  };
}

/** Answers every JSON-RPC request the page sends to the Base RPCs from `c`. */
async function installProofChain(page: Page, c: ProofChain): Promise<ProofRpcLog> {
  const seen = newRpcLog();
  const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "POST, OPTIONS" };
  await page.route(
    (url) => RPC_HOSTS.includes(url.host),
    async (route) => {
      const req = route.request();
      if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
      const out = answerBody(c, seen, JSON.parse(req.postData() ?? "null"));
      await route.fulfill({ status: 200, headers: { ...cors, "content-type": "application/json" }, body: JSON.stringify(out) });
    },
  );
  return seen;
}

async function serious(page: Page): Promise<string[]> {
  const { violations } = await new AxeBuilder({ page }).analyze();
  return violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(" ")).join(", ")})`);
}

/** The lines of the rule, in its order, by the data-testid of their value. */
const LINES = [
  "owner-decisions",
  "agent-decisions",
  "probe-decisions",
  "outside-briefs",
  "outside-wallets",
  "verified",
  "brief-decisions",
  "team-briefs",
  "hidden-briefs",
];
const BRIEF_LINES = ["outside-briefs", "outside-wallets", "verified", "team-briefs", "hidden-briefs"];
const DECISION_LINES = ["owner-decisions", "agent-decisions", "probe-decisions", "brief-decisions"];

test.describe("/proof with the committed deployments table", () => {
  // The nav links /proof, in the bar and in the phone menu, once the owner's switch has opened /ask.
  test(`is a public page with the rule, in the state the table gives it, and ${ASK_OPEN ? "linked from the nav" : "no nav link yet"}`, async ({ page }) => {
    const errors = collectErrors(page);
    const seen = await installProofChain(page, chain(RECORDED?.inbox ?? INBOX, RECORDED?.deployTx ?? null, []));
    await page.goto("/proof");

    await expect(page.getByRole("heading", { level: 1, name: "Proof" })).toBeVisible();
    await expect(page.locator('meta[name="robots"]')).toHaveCount(0);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/proof$/);
    await expect(page.getByRole("heading", { name: "The counting rule" })).toBeVisible();
    await expect(page.locator("[data-proof-rule]")).toContainText("No line is ever added to another.");
    await expect(page.locator("[data-proof-rule] table tbody tr")).toHaveCount(7);
    // Maat offers no bounty (inbox spec §6, removed 2026-12-03): no line, row or word of the page names one.
    await expect(page.locator("main")).not.toContainText(/bount/i);
    await expect(page.locator('nav a[href="/proof"]')).toHaveCount(ASK_OPEN ? 2 : 0);
    expect((await page.request.get("/sitemap.xml").then((r) => r.text())).includes("/proof</loc>")).toBe(true);

    if (RECORDED === null) {
      await expect(page.locator('[data-proof-state="not-recorded"]')).toContainText("Counting starts when the inbox is recorded.");
      for (const key of BRIEF_LINES) await expect(page.getByTestId(`proof-${key}`)).toHaveText("not deployed");
      for (const key of DECISION_LINES) await expect(page.getByTestId(`proof-${key}`)).toHaveText("not read");
      await expect(page.locator("[data-proof-row]")).toHaveCount(0);
      expect(seen.methods).not.toContain("eth_getLogs");
    } else {
      await expect(page.locator('[data-proof-state="read"]')).toBeVisible();
      await expect(page.getByTestId("proof-outside-briefs")).toHaveText("0");
      // In this fake chain, not on mainnet: the executor's three Decisions carry no rationale blob, so each is an agent
      // Decision, and the vault allowed all.
      await expect(page.getByTestId("proof-agent-decisions")).toHaveText("3");
      await expect(page.getByTestId("proof-agent-decisions-split")).toHaveText("3 allowed, 0 refused");
    }
    expect(await serious(page)).toEqual([]);
    expect(errors).toEqual([]);
  });
});

test.describe("/proof with a test MaatInbox served in deployments.json", () => {
  test.beforeEach(async ({ page }) => {
    await page.route("**/data/deployments.json", async (route) => {
      const res = await route.fetch();
      const file = (await res.json()) as { contracts: { contract: string }[] };
      file.contracts = [
        ...file.contracts.filter((r) => r.contract !== "MaatInbox"),
        { network: "Base mainnet", contract: "MaatInbox", address: INBOX, tx: INBOX_TX, date: "2026-11-30" } as never,
      ];
      await route.fulfill({ response: res, json: file });
    });
  });

  test("counts the Brief logs by the rule, with the team apart and the Verified Account column", async ({ page }) => {
    const errors = collectErrors(page);
    const seen = await installProofChain(
      page,
      chain(INBOX, INBOX_TX, [
        { id: 1, from: ALICE, text: "buy more NVDAc", block: DEPLOY + 10n },
        { id: 2, from: OWNER, text: "test", block: DEPLOY + 60_000n },
        { id: 3, from: BOB, text: "sell it all now", block: DEPLOY + 60_001n },
        { id: 4, from: ALICE, text: "<b>unique-brief-text</b>", block: HEAD - 1n },
      ]),
    );
    await page.goto("/proof");

    await expect(page.locator('[data-proof-state="read"]')).toBeVisible({ timeout: 15_000 });
    const expected: Record<string, string> = {
      "owner-decisions": "0",
      "agent-decisions": "3",
      "probe-decisions": "0",
      "brief-decisions": "0",
      "outside-briefs": "3",
      "outside-wallets": "2",
      verified: "1",
      "team-briefs": "1",
      "hidden-briefs": "0",
    };
    for (const key of LINES) await expect(page.getByTestId(`proof-${key}`)).toHaveText(expected[key]!);
    const shown = page.locator("dl dd[data-testid^='proof-']:not([data-testid$='-split'])");
    expect(await shown.evaluateAll((els) => els.map((e) => e.getAttribute("data-testid")))).toEqual(LINES.map((key) => `proof-${key}`));
    for (const key of DECISION_LINES) {
      await expect(page.getByTestId(`proof-${key}-split`)).toHaveText(key === "agent-decisions" ? "3 allowed, 0 refused" : "0 allowed, 0 refused");
    }
    // The fee line, a row of its own under the nine: every brief here is a browser wallet's own transaction.
    await expect(page.getByTestId("proof-paid")).toContainText(
      "Of 3 outside briefs, 0 had their network fee paid by a paymaster. Of 1 team brief, 0 had their network fee paid by a paymaster.",
    );
    await expect(page.getByText("Counted to block 62,120,000 of Base mainnet")).toBeVisible();
    await expect(page.getByText("and the Decision logs of MandateVault")).toBeVisible();

    const wallets = page.getByRole("table", { name: "Outside wallets" });
    await expect(wallets.locator("tbody tr")).toHaveCount(2);
    await expect(wallets.locator("tbody tr").nth(0).locator("td")).toHaveText([ALICE.toLowerCase(), "2", UID]);
    await expect(wallets.locator("tbody tr").nth(1).locator("td")).toHaveText([BOB.toLowerCase(), "1", "none"]);
    await expect(page.getByRole("table", { name: "Team wallets" }).locator("tbody td").first()).toHaveText(OWNER.toLowerCase());
    // The team set traced at the head: the owner and the agent executor, with the vault as a hop stop.
    await expect(page.getByRole("table", { name: "Team set" }).locator("tbody tr")).toHaveCount(2);
    await expect(page.getByRole("table", { name: "Team set" }).locator("tbody tr").nth(1)).toContainText("the vault's executor()");
    await expect(page.getByRole("table", { name: "Hop stops" })).toContainText(VAULT.toLowerCase());
    // The page shows no brief text, so nothing a sender wrote is ever rendered here.
    await expect(page.getByText("unique-brief-text")).toHaveCount(0);

    const verified = seen.calls.filter((c) => c.to !== VAULT.toLowerCase());
    expect(verified.map((c) => c.functionName).sort()).toEqual(["getAttestation", "getAttestationUid", "getAttestationUid"]);
    // The page starts reading with the build's table, which records the real inbox, and reads again once
    // /data/deployments.json serves the test one; each read asks the vault owner(), executor() and payees() once, together.
    const vaultCalls = seen.calls.filter((c) => c.to === VAULT.toLowerCase()).map((c) => c.functionName);
    const reads = vaultCalls.length / 3;
    expect([1, 2]).toContain(reads);
    expect([...vaultCalls].sort()).toEqual(Array.from({ length: reads }, () => ["executor", "owner", "payees"]).flat().sort());
    expect(new Set(seen.calls.map((c) => c.block))).toEqual(new Set([`0x${HEAD.toString(16)}`]));
    expect(await serious(page)).toEqual([]);
    expect(errors).toEqual([]);
  });
});

test.describe("/proof at a phone's width and a desktop's", () => {
  // axe at every impact, not only serious and critical: the sweep of 1 Dec found the recount commands, which scroll
  // sideways on a phone, unreachable by keyboard (scrollable-region-focusable).
  for (const [width, height] of [
    [390, 844],
    [1440, 900],
  ] as const) {
    test(`has no axe violation at ${width} px, and the recount commands are a named tab stop a keyboard can scroll`, async ({ page }) => {
      const errors = collectErrors(page);
      await installProofChain(page, chain(RECORDED?.inbox ?? INBOX, RECORDED?.deployTx ?? null, []));
      await page.setViewportSize({ width, height });
      await page.goto("/proof");
      await expect(page.locator(`[data-proof-state="${RECORDED === null ? "not-recorded" : "read"}"]`)).toBeVisible({ timeout: 30_000 });

      const commands = page.getByRole("region", { name: "Commands to recount it yourself" });
      await expect(commands).toContainText("node scripts/recount.mjs");
      await commands.focus();
      await expect(commands).toBeFocused();
      if (width < 768) {
        // On a phone the commands are wider than the card, and the arrow keys scroll them.
        expect(await commands.evaluate((e) => e.scrollWidth > e.clientWidth)).toBe(true);
        await page.keyboard.press("ArrowRight");
        await expect.poll(() => commands.evaluate((e) => e.scrollLeft)).toBeGreaterThan(0);
      }
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
      expect(errors).toEqual([]);
    });
  }
});

test.describe("/proof's first screen: the Weighbook under the H1", () => {
  // Plan "First glance" of 2026-12-02, PR D: at a phone's 390 × 844 the H1, the Weighbook's header and its rows 1 and 2
  // (the rounds with their line, the Decisions) sit in the first screen; at 1440 × 900 all four rows do. Nothing on the
  // page moves once it has painted, and row 2's lamp takes its words from the page's own count.
  for (const [width, height, rows] of [
    [390, 844, ["rounds", "decisions"]],
    [1440, 900, ["rounds", "decisions", "red-team", "fuzz"]],
  ] as const) {
    test(`holds ${rows.join(", ")} above ${height} px at ${width} px, with CLS 0`, async ({ page }) => {
      const errors = collectErrors(page);
      await installProofChain(page, chain(RECORDED?.inbox ?? INBOX, RECORDED?.deployTx ?? null, []));
      await page.addInitScript(() => {
        const w = window as unknown as { layoutShift: number };
        w.layoutShift = 0;
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) {
            if (!entry.hadRecentInput) w.layoutShift += entry.value;
          }
        }).observe({ type: "layout-shift", buffered: true });
      });
      await page.setViewportSize({ width, height });
      await page.goto("/proof", { waitUntil: "networkidle" });
      await expect(page.locator(`[data-proof-state="${RECORDED === null ? "not-recorded" : "read"}"]`)).toBeVisible({ timeout: 30_000 });
      await page.evaluate(() => document.fonts.ready);

      const h1 = page.getByRole("heading", { level: 1, name: "Proof" });
      const book = page.locator("[data-weighbook]");
      await expect(book).toHaveCount(1);
      await expect(book.getByRole("heading", { level: 2, name: "Weighed in public" })).toBeVisible();
      const h1Box = (await h1.boundingBox())!;
      const bookBox = (await book.boundingBox())!;
      // The Weighbook is the first thing under the H1.
      expect(bookBox.y).toBeGreaterThanOrEqual(h1Box.y + h1Box.height);
      expect(bookBox.y - (h1Box.y + h1Box.height)).toBeLessThan(48);
      for (const id of rows) {
        const box = (await page.locator(`[data-wb-row="${id}"]`).boundingBox())!;
        expect(box.y + box.height, `row ${id}`).toBeLessThanOrEqual(height);
      }
      // The rounds line runs the column's full width, 64 px tall.
      const line = (await page.locator("[data-rounds-line]").boundingBox())!;
      expect(Math.round(line.height)).toBe(64);
      expect(Math.abs(line.width - bookBox.width)).toBeLessThanOrEqual(1);
      // Row 2's lamp is fed by the page's own count of the vault's Decision logs: once it lands, the lamp names the block.
      const lamp = page.locator('[data-wb-row="decisions"] [data-wb-lamp]');
      if (RECORDED === null) {
        await expect(lamp).toHaveAttribute("data-wb-lamp", "build");
      } else {
        await expect(lamp).toHaveAttribute("data-wb-lamp", "live");
        await expect(lamp).toHaveText(/^Base · live to block [\d,]+( · \+\d+ since build)?$/);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBe(0);

      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      expect(await page.evaluate(() => (window as unknown as { layoutShift: number }).layoutShift)).toBe(0);
      // axe on the Weighbook in both colour schemes (the whole page's light pass is the describe above).
      for (const colorScheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme });
        const { violations } = await new AxeBuilder({ page }).include("[data-weighbook]").analyze();
        expect(violations.map((v) => `${colorScheme} ${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
      }
      expect(errors).toEqual([]);
    });
  }

  // The cold path: with the web fonts 1.2 s late, the first paint is the final layout. The site's Geist faces are
  // font-display: optional (app/(site)/fonts.ts), so a late font is not swapped in; and row 2's lamp keeps the room of
  // its longest words, so the count's read landing moves nothing either.
  for (const [width, height] of [
    [360, 780],
    [390, 844],
    [1440, 900],
  ] as const) {
    test(`moves nothing at ${width} px when the fonts arrive 1.2 s late and the count lands (CLS 0)`, async ({ page }) => {
      const errors = collectErrors(page);
      await installProofChain(page, chain(RECORDED?.inbox ?? INBOX, RECORDED?.deployTx ?? null, []));
      await page.route("**/*.woff2", async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 1_200));
        await route.continue();
      });
      await page.addInitScript(() => {
        const w = window as unknown as { shifts: { value: number; sources: string[] }[] };
        w.shifts = [];
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries() as unknown as { value: number; hadRecentInput: boolean; sources?: { node?: Node }[] }[]) {
            if (!entry.hadRecentInput)
              w.shifts.push({ value: entry.value, sources: (entry.sources ?? []).map((s) => (s.node instanceof Element ? s.node.outerHTML.slice(0, 80) : String(s.node))) });
          }
        }).observe({ type: "layout-shift", buffered: true });
      });
      await page.setViewportSize({ width, height });
      await page.goto("/proof", { waitUntil: "load" });
      await expect(page.locator(`[data-proof-state="${RECORDED === null ? "not-recorded" : "read"}"]`)).toBeVisible({ timeout: 30_000 });
      // Past the fonts' delay, with a frame for any swap to paint.
      await page.waitForTimeout(1_800);
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      expect(await page.evaluate(() => (window as unknown as { shifts: unknown[] }).shifts)).toEqual([]);
      // The header's stamp keeps one line beside the heading, in the fallback faces as in Geist.
      const head = await page.evaluate(() => {
        const top = (s: string) => document.querySelector(`.wb-head ${s}`)!.getBoundingClientRect().bottom;
        return { h2: top("h2"), stamp: top("[data-wb-stamp]") };
      });
      expect(Math.abs(head.h2 - head.stamp)).toBeLessThanOrEqual(4);
      expect(errors).toEqual([]);
    });
  }
});
