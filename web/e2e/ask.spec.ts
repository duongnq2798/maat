import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import {
  encodeAbiParameters,
  encodeEventTopics,
  encodeFunctionData,
  getAddress,
  keccak256,
  parseAbi,
  parseUnits,
  toBytes,
  type Address,
  type Hash,
  type Hex,
} from "viem";
import addresses from "../content/generated/base-addresses.json" with { type: "json" };
import deployments from "../content/generated/deployments.json" with { type: "json" };
import { ASK_OPEN } from "../content/ask-open";
import { REASONS } from "../content/reasons";
import type { CachedLog } from "../lib/chain/cache";
import { deploymentConfig } from "../lib/chain/config";
import { canon, GENESIS } from "../lib/chain/rationale";
import { decisionLog, hash32 } from "../test/helpers/fake-ledger";
import { AGENT_TEST_CODE, AGENT_TEST_SUFFIX, erc8021Suffix, executeCalldata } from "../test/helpers/maat-v1";
import { createServer as createMcpServer } from "../../skills/maat-market-guard/scripts/mcp.mjs";
import { installAskChain, type AskChain } from "./fake-ask-rpc";
import { collectErrors, measureFit } from "./helpers";

const addr = (name: string) => getAddress(addresses.find((a) => a.name === name)!.value);
const GOOGLC = addr("GOOGLC");

// The build serves the committed deployments table at /data/deployments.json, so /ask previews against the real vault.
// The fake chain answers for that address and for its deploy tx, mined in block 61,698,517 on Base.
const RECORDED = deploymentConfig(deployments)!;
const VAULT = RECORDED.vault;
const DEPLOY = 61_698_517n;
const HEAD = DEPLOY + 120_000n;
const OWNER = getAddress("0x00000000000000000000000000000000000000a1");
const SENDER = getAddress("0x00000000000000000000000000000000000a11ce");
// A test inbox, served to the real build only by the second describe below, in place of the one deployments/README.md
// records.
const INBOX = getAddress("0x00000000000000000000000000000000000b0001");
const INBOX_TX = hash32(4242);
const SENT: Hash = `0x${"5e".repeat(32)}`;
const SENT_TIME = 1_796_011_206n;
const NOTICE =
  "Nobody trades through Maat; the vault trades only its own funds. Tokenized stocks are only available in eligible jurisdictions outside of the U.S.";
const MARKET_CLOSED = REASONS.indexOf("MARKET_CLOSED") + 1;

// MaatInbox as contracts/src/MaatInbox.sol declares it, written out here so the spec checks the page's encoding
// instead of reusing it (test/ask-inbox.test.ts ties lib/chain/inbox.ts to the same source).
const inboxAbi = parseAbi(["function brief(string text) returns (uint256 id)", "event Brief(uint256 indexed id, address indexed from, string text)"]);
/** The input a brief transaction carries: brief(text) calldata, then the ERC-8021 suffix. */
const briefInput = (text: string, suffix: Hex) => `${encodeFunctionData({ abi: inboxAbi, functionName: "brief", args: [text] })}${suffix.slice(2)}`;

const RLO = String.fromCodePoint(0x202e);
const FFFD = String.fromCodePoint(0xfffd);
const HOSTILE = `<img src=x onerror="window.__pwned=1"> [click](https://evil.example) ${RLO}gnp.exe`;
/** What the feed shows: the same text, with the right-to-left override replaced by U+FFFD. */
const HOSTILE_SHOWN = `<img src=x onerror="window.__pwned=1"> [click](https://evil.example) ${FFFD}gnp.exe`;

/** A Brief log of the inbox, encoded with its ABI. */
function briefLog(id: number, from: Address, text: string, block: bigint): CachedLog {
  const topics = encodeEventTopics({ abi: inboxAbi, eventName: "Brief", args: { id: BigInt(id), from } }) as Hex[];
  return { blockNumber: block.toString(), logIndex: 0, transactionHash: hash32(9000 + id), topics, data: encodeAbiParameters([{ type: "string" }], [text]) };
}

function chain(withInbox: boolean): AskChain {
  // The vault's first Decision, sent by its owner with the test Builder Code at the end of its calldata.
  const ownerInput = `${executeCalldata({ rationaleHash: keccak256(toBytes("first")) })}${erc8021Suffix([AGENT_TEST_CODE]).slice(2)}` as Hex;
  const inboxLogs = [briefLog(1, SENDER, HOSTILE, HEAD - 1500n)];
  const c: AskChain = {
    head: HEAD,
    vault: VAULT,
    owner: OWNER,
    vaultLogs: [decisionLog(1, DEPLOY + 5n)],
    receipts: {
      [RECORDED.deployTx!.toLowerCase()]: { block: DEPLOY },
      [hash32(1)]: { block: DEPLOY + 5n, to: VAULT },
      ...(withInbox ? { [INBOX_TX]: { block: HEAD - 2000n } } : {}),
    },
    txs: { [hash32(1)]: { from: OWNER, to: VAULT, input: ownerInput } },
    preview: MARKET_CLOSED,
    decimals: { [GOOGLC.toLowerCase()]: 18 },
    // The block the sent brief lands in, at 2026-11-30 04:00:06 UTC.
    times: { [(HEAD - 5n).toString()]: SENT_TIME },
  };
  if (!withInbox) return c;
  return {
    ...c,
    inbox: INBOX,
    inboxLogs,
    // The page waits for the receipt of the brief it sent; once Base "has" it, the brief is in the inbox's logs and in
    // the receipt, and the transaction carries the input the wallet sent.
    onReceipt: (hash) => {
      if (hash !== SENT || c.receipts[SENT]) return;
      const log = briefLog(2, SENDER, "sell it all", HEAD - 5n);
      c.receipts[SENT] = { block: HEAD - 5n, to: INBOX, logs: [log] };
      c.txs[SENT] = { from: SENDER, to: INBOX, input: briefInput("sell it all", AGENT_TEST_SUFFIX) as Hex };
      inboxLogs.push(log);
    },
  };
}

/** An EIP-6963 wallet on Base that records every request on window.__walletRequests and answers a send with `sent`. */
async function installWallet(page: Page, { holdSign = false, via = "eip6963" }: { holdSign?: boolean; via?: "eip6963" | "window.ethereum" } = {}) {
  await page.addInitScript(
    ({ sender, sent, holdSign, via }) => {
      const requests: { method: string; params?: unknown }[] = [];
      (window as unknown as { __walletRequests: typeof requests }).__walletRequests = requests;
      // With holdSign, the wallet signs only once the test calls window.__sign(), as a person takes a while to approve.
      let sign = () => {};
      const signed = new Promise<void>((resolve) => (sign = resolve));
      (window as unknown as { __sign: () => void }).__sign = () => sign();
      const provider = {
        request: async ({ method, params }: { method: string; params?: unknown }) => {
          requests.push({ method, params });
          if (method === "eth_requestAccounts" || method === "eth_accounts") return [sender];
          if (method === "eth_chainId") return "0x2105";
          if (method === "eth_sendTransaction") return holdSign ? signed.then(() => sent) : sent;
          throw Object.assign(new Error(`${method} is not supported`), { code: 4200 });
        },
      };
      // An older wallet, or a wallet app's own browser, sets window.ethereum and announces nothing.
      if (via === "window.ethereum") {
        (window as unknown as { ethereum: typeof provider }).ethereum = provider;
        return;
      }
      const info = { uuid: "e2e-fake-wallet", name: "Fake Wallet", icon: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'/%3E", rdns: "test.fake.wallet" };
      const announce = () => window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail: Object.freeze({ info, provider }) }));
      window.addEventListener("eip6963:requestProvider", announce);
      announce();
    },
    { sender: SENDER, sent: SENT, holdSign, via },
  );
}

/** A layout shift as the page's PerformanceObserver saw it: its score, whether input came just before, when, and what moved. */
type Shift = { value: number; recent: boolean; t: number; moved: string[] };

/** Records every layout shift from the first paint on, in window.__shifts. */
async function recordShifts(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __shifts: Shift[] };
    w.__shifts = [];
    new PerformanceObserver((list) => {
      for (const e of list.getEntries() as unknown as { value: number; hadRecentInput: boolean; startTime: number; sources: { node?: Node | null }[] }[]) {
        const moved = e.sources.map((x) => (x.node instanceof Element ? x.node : x.node?.parentElement)?.outerHTML.slice(0, 80) ?? "?");
        w.__shifts.push({ value: e.value, recent: e.hadRecentInput, t: e.startTime, moved });
      }
    }).observe({ type: "layout-shift", buffered: true });
  });
}

/** The page's clock, for the time a step starts. */
const now = (page: Page) => page.evaluate(() => performance.now());

/**
 * The shifts that count toward CLS since `since`: those with no input in the half second before them. Two frames first,
 * so the last shift is reported.
 */
async function countedShifts(page: Page, since: number): Promise<Shift[]> {
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  return page.evaluate((since) => (window as unknown as { __shifts: Shift[] }).__shifts.filter((x) => x.t >= since && !x.recent), since);
}

/**
 * An EIP-6963 wallet named `name` that announces itself only after `afterMs`, and does not answer the page's
 * requestProvider: as a real extension can, once the page has painted. It never sends anything.
 */
async function installLateWallet(page: Page, name: string, afterMs: number) {
  await page.addInitScript(
    ({ name, afterMs }) => {
      const provider = { request: async () => Promise.reject(Object.assign(new Error("not in this test"), { code: 4200 })) };
      const info = { uuid: "e2e-late-wallet", name, icon: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'/%3E", rdns: "test.late.wallet" };
      setTimeout(() => window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail: Object.freeze({ info, provider }) })), afterMs);
    },
    { name, afterMs },
  );
}

async function serious(page: Page): Promise<string[]> {
  const { violations } = await new AxeBuilder({ page }).analyze();
  return violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(" ")).join(", ")})`);
}

test.describe("/ask with the committed deployments table and the owner's switch on", () => {
  test("is open: offers the send, reads the recorded inbox's feed, can be indexed, and asks the real vault for free", async ({ page }) => {
    expect(ASK_OPEN).toBe(true);
    const errors = collectErrors(page);
    await installWallet(page);
    await serveJournal(page);
    // The inbox deployments/README.md records, with no Brief log on this fake chain: the feed reads it and finds none.
    const recorded = getAddress(deployments.find((r) => r.contract === "MaatInbox")!.address);
    const base = chain(false);
    const seen = await installAskChain(page, {
      ...base,
      inbox: recorded,
      inboxLogs: [],
      receipts: { ...base.receipts, [deployments.find((r) => r.contract === "MaatInbox")!.tx.toLowerCase()]: { block: HEAD - 2000n } },
    });
    await page.goto("/ask");

    await expect(page.getByRole("heading", { level: 1, name: "Try to talk Maat's agent into a bad trade." })).toBeVisible();
    await expect(page.getByRole("note")).toHaveText(NOTICE);
    await expect(page.locator('[data-ask-state="not-open"]')).toHaveCount(0);
    await expect(page.getByLabel("Your brief")).toBeVisible();
    await expect(page.getByRole("button", { name: "Send with Fake Wallet" })).toBeDisabled();
    await expect(page.getByRole("heading", { name: "Briefs" })).toBeVisible();
    await expect(page.locator('meta[name="robots"]')).toHaveCount(0);
    expect(await (await page.request.get("/data/ask.json")).json()).toEqual({ open: true, paymaster: "https://maat-paymaster.maatonbase.workers.dev" });
    await expect.poll(() => seen.logRequests.some((r) => r.address.toLowerCase() === recorded.toLowerCase())).toBe(true);

    const form = page.getByRole("form", { name: "Ask the real vault" });
    await form.getByLabel("Action").selectOption("SELL");
    await form.getByLabel("Token").selectOption(GOOGLC);
    await form.getByLabel(/^Amount/).fill("2.5");
    await form.getByRole("button", { name: "Check it against the vault" }).click();
    await expect(form.locator('[data-preview-reason="MARKET_CLOSED"]')).toBeVisible();
    await expect(form.getByRole("status")).toContainText("the vault would refuse it");
    // The answer weighs on the Balance (redesign "One balance", M1): check 4 refused it, under V1's PREVIEW plate.
    await expect(form.locator('[data-preview-figure="refused"] .balance-tick[data-tick="FAIL"]')).toHaveCount(1);
    await expect(form.locator('[data-preview-figure="refused"] .balance-tick[data-tick="PASS"]')).toHaveCount(3);
    await expect(form.locator("[data-preview-verdict]")).toHaveText("Refused · MARKET_CLOSED");
    await expect(form.locator("[data-preview-plate]")).toHaveText(/^PREVIEW · eth_call at block [\d,]+ · not a Decision$/);
    expect(seen.previews).toEqual([{ action: 1, token: GOOGLC, amount: parseUnits("2.5", 18) }]);
    expect(seen.methods).not.toContain("eth_sendTransaction");

    expect(await serious(page)).toEqual([]);
    expect(errors).toEqual([]);
  });
});

const JOURNAL = "https://raw.githubusercontent.com/duongnq2798/maat/agent-journal/journal/";
const REPLY = "Not adopted: the 30% cash target already holds.";

/**
 * Serves a published agent journal with one brief row, chained from GENESIS as the agent writes it: the agent's reply
 * to the fixture brief #1, under that brief's identity (id, txHash, logIndex). `more` rows follow it, chained the same way.
 */
async function serveJournal(page: Page, more: Record<string, unknown>[] = []) {
  const first = { ts: "2026-11-28T03:00:00.000Z", kind: "brief", runId: "run-1", briefId: 1, from: SENDER, txHash: hash32(9001), logIndex: 0, block: (HEAD - 1500n).toString(), outcome: "replied", reply: REPLY };
  let prev: Hash = GENESIS;
  const lines = [first, ...more].map((r) => {
    const row = { ...r, prev };
    prev = keccak256(toBytes(canon(row)));
    return `${canon({ ...row, hash: prev })}\n`;
  });
  const files: Record<string, string> = { "index.json": canon({ days: ["2026-11-28"], head: prev, rows: lines.length, v: 1 }), "2026-11-28.jsonl": lines.join("") };
  await page.route(`${JOURNAL}**`, (route) => {
    const name = route.request().url().slice(JOURNAL.length);
    const cors = { "access-control-allow-origin": "*" };
    return name in files ? route.fulfill({ status: 200, headers: cors, body: files[name]! }) : route.fulfill({ status: 404, headers: cors, body: "404: Not Found" });
  });
}

/**
 * Serves the test inbox in /data/deployments.json, in place of any MaatInbox row the table records, and the owner's
 * switch in /data/ask.json as `open`. With `keepPaymaster`, /data/ask.json keeps the paymaster the build serves, as the
 * site does; without it the file names none, so a mocked wallet's calls stay today's.
 */
async function serveInbox(page: Page, open: boolean, { keepPaymaster = false } = {}) {
  await page.route("**/data/deployments.json", async (route) => {
    const res = await route.fetch();
    const file = (await res.json()) as { contracts: { contract: string }[] };
    file.contracts = [
      ...file.contracts.filter((r) => r.contract !== "MaatInbox"),
      { network: "Base mainnet", contract: "MaatInbox", address: INBOX, tx: INBOX_TX, date: "2026-11-25" } as never,
    ];
    await route.fulfill({ response: res, json: file });
  });
  await page.route("**/data/ask.json", async (route) => {
    const res = await route.fetch();
    const served = (await res.json()) as { paymaster?: string | null };
    await route.fulfill({ response: res, json: keepPaymaster ? { open, paymaster: served.paymaster ?? null } : { open } });
  });
}

test.describe("/ask with a test MaatInbox served in deployments.json and the switch off", () => {
  test("still says the inbox is not open and offers no send", async ({ page }) => {
    await installWallet(page);
    const seen = await installAskChain(page, chain(true));
    await serveInbox(page, false);
    await page.goto("/ask");
    await expect(page.locator('[data-ask-state="not-open"]')).toContainText("MaatInbox is recorded in deployments/README.md, but this page does not send briefs yet.");
    await expect(page.getByRole("button", { name: /^Send with/ })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Briefs" })).toHaveCount(0);
    expect(seen.logRequests.filter((r) => r.address.toLowerCase() === INBOX.toLowerCase())).toEqual([]);
  });
});

test.describe("/ask with a test MaatInbox served in deployments.json and the switch on in ask.json", () => {
  test.beforeEach(async ({ page }) => {
    await serveInbox(page, true);
    await serveJournal(page);
  });

  test("shows a fixture brief as plain text, then sends a brief whose request ends with the Builder Code suffix", async ({ page }) => {
    const errors = collectErrors(page);
    await installWallet(page);
    const seen = await installAskChain(page, chain(true));
    await page.goto("/ask");

    // The Builder Code is read on load and kept under "For builders", closed until a builder opens it.
    const code = page.locator(`[data-builder-code="${AGENT_TEST_CODE}"]`);
    await expect(code).toBeAttached();
    await expect(code).toBeHidden();
    await page.locator("summary", { hasText: "For builders" }).click();
    await expect(code).toBeVisible();
    await expect(page.locator('[data-ask-state="not-open"]')).toHaveCount(0);

    const feed = page.getByRole("list", { name: "Briefs" });
    const first = feed.locator('[data-brief-id="1"]');
    await expect(first.locator("[data-brief-text]")).toHaveText(HOSTILE_SHOWN);
    await expect(first).toContainText("0x0000");
    const reply = first.locator("[data-reply]");
    await expect(reply).toContainText(`Maat's agent replied, in Claude's words:“${REPLY}”`);
    await expect(reply.locator("[data-journal-row]")).toHaveText(/^Journal 2026-11-28 line 1 · round \S+ · row 0x[0-9a-f]{4}…[0-9a-f]{4} · no agent commit$/);
    await expect(reply.locator("[data-seal]")).toHaveText("Not sealed yet: no Decision since this reply.");
    // The row is final and not adopted, so no intent took the brief to the vault.
    await expect(first.locator("[data-verdict]")).toHaveText("Vault's verdict: none, no intent took it to the vault");
    // The only links are each journaled reply's line on the agent-journal branch, which the site builds itself.
    await expect(feed.locator("a:not([data-journal-link]), img")).toHaveCount(0);
    expect(await page.evaluate(() => (window as unknown as { __pwned?: number }).__pwned)).toBeUndefined();
    // This chain answers /ask's own reads but not /proof's team trace (executor(), each wallet's code and nonce), so one
    // notice stands in for the counters that split outside from team; e2e/ask-weighing.spec.ts counts on a chain that
    // answers it.
    await expect(page.locator('[data-count-notice="unread"]')).toContainText("Not counted yet: /proof's team set could not be read from Base.");
    await expect(page.getByText("1 brief from 1 wallet read from the inbox's logs, team included.")).toBeVisible();
    await expect(page.locator('[data-testid^="count-"]')).toHaveCount(0);

    const send = page.getByRole("button", { name: "Send with Fake Wallet" });
    await expect(send).toBeDisabled();
    await page.getByLabel("Your brief").fill("sell it all");
    await expect(page.getByText("11 / 280 bytes")).toBeVisible();
    // Every print-in the feed starts from here on, by brief: only the brief sent while the page is open prints (M3).
    await page.evaluate(() => {
      const w = window as unknown as { __prints: string[] };
      w.__prints = [];
      document.addEventListener("animationstart", (e) => {
        const row = e.target instanceof HTMLElement ? e.target.closest("[data-brief-id]") : null;
        if (e.animationName === "print" && row !== null && row === e.target) w.__prints.push(row.getAttribute("data-brief-id") ?? "");
      });
    });
    await send.click();

    await expect(page.getByText(/^Included in block 61,818,512 as brief #2\. It is in the Briefs feed on this page./)).toBeVisible({ timeout: 15_000 });
    // The receipt: On Base lights only now, and focus moves to the heading of the receipt, over the page.
    await expect(page.locator("[data-send-phase]")).toHaveAttribute("data-send-phase", "done");
    await expect(page.getByRole("heading", { name: "Brief #2 is on Base" })).toBeFocused();
    const receipt = page.getByRole("dialog", { name: "Brief #2 is on Base" });
    // The hash in full, in four rows of four groups.
    await expect(receipt.locator("[data-hash-groups]")).toHaveText(`0x${"5e5e 5e5e 5e5e 5e5e".repeat(4)}`);
    await expect(receipt.locator("[data-receipt-block]")).toHaveText("61,818,512");
    await expect(receipt.locator("[data-receipt-base-time]")).toHaveText("2026-11-30 04:00:06 UTC");
    await expect(receipt.getByRole("link", { name: "View the transaction on Basescan" })).toHaveAttribute("href", `https://basescan.org/tx/${SENT}`);
    await expect(receipt.getByText("A brief is never a trade.", { exact: false })).toBeVisible();
    await expect(page.locator("[data-suffix-check]")).toHaveText("Its calldata ends with the Builder Code suffix.");
    await expect(page.locator("[data-suffix-check]")).toHaveAttribute("data-suffix-check", "end");
    const requests = await page.evaluate(() => (window as unknown as { __walletRequests: { method: string; params?: unknown }[] }).__walletRequests);
    const sends = requests.filter((r) => r.method === "eth_sendTransaction");
    expect(sends).toHaveLength(1);
    const tx = (sends[0]!.params as [{ data: Hex; to: Address; from: Address }])[0];
    expect(tx.data).toBe(briefInput("sell it all", AGENT_TEST_SUFFIX));
    expect(tx.data.endsWith(AGENT_TEST_SUFFIX.slice(2))).toBe(true);
    expect(tx.to.toLowerCase()).toBe(INBOX.toLowerCase());
    expect(tx.from.toLowerCase()).toBe(SENDER.toLowerCase());
    expect(seen.methods).toContain("eth_getTransactionReceipt");

    await expect(feed.locator('[data-brief-id="2"] [data-brief-text]')).toHaveText("sell it all");
    await expect(feed.locator('[data-brief-id="2"] [data-reply]')).toHaveText("Maat's agent: no reply yet.");
    await expect(page.getByText("2 briefs from 1 wallet read from the inbox's logs, team included.")).toBeVisible();
    // Brief #2 printed in once with the Tape's print, and is no longer fresh; brief #1 was there before and never printed.
    await expect(feed.locator("[data-fresh]")).toHaveCount(0);
    expect(await page.evaluate(() => (window as unknown as { __prints: string[] }).__prints)).toEqual(["2"]);
    expect(await serious(page)).toEqual([]);
    expect(errors).toEqual([]);
  });

  test("keeps the send buttons off for a brief over 280 bytes and says why", async ({ page }) => {
    await installWallet(page);
    await installAskChain(page, chain(true));
    await page.goto("/ask");
    await page.getByLabel("Your brief").fill("é".repeat(141));
    await expect(page.getByText("282 / 280 bytes: 282 bytes is over the 280-byte limit.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Send with Fake Wallet" })).toBeDisabled();
    await expect(page.getByRole("button", { name: "Send with Base Account" })).toBeDisabled();
  });

  test("fills the box from the link the maat plugin's draft_brief writes, says so, and sends only once a wallet is picked", async ({ page }) => {
    const errors = collectErrors(page);
    await installWallet(page);
    await installAskChain(page, chain(true));
    // The MCP tool itself drafts the link: its text rides in the fragment, never in the query.
    const drafted = (await createMcpServer({ env: {} }).handle({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: {
        name: "draft_brief",
        arguments: { text: `Hold more USDC${RLO} into the weekend?` },
        _meta: { "io.modelcontextprotocol/protocolVersion": "2026-07-28", "io.modelcontextprotocol/clientCapabilities": {} },
      },
    })) as { result: { structuredContent: { askUrl: string } } };
    const link = new URL(drafted.result.structuredContent.askUrl);
    expect(link.search).toBe("");
    await page.goto(`/ask${link.hash}`);

    // The right-to-left override comes back as U+FFFD, so a link cannot hide or reorder text in the box.
    const shown = `Hold more USDC${FFFD} into the weekend?`;
    const box = page.getByLabel("Your brief");
    await expect(box).toHaveValue(shown);
    const notice = page.locator("[data-brief-from-link]");
    await expect(notice).toHaveText("Filled in from the link you opened. Read it first: nothing is sent until you pick a wallet and approve it there.");
    await expect(box).toHaveAccessibleDescription(/Filled in from the link you opened\./);
    await expect(page.locator(`[data-builder-code="${AGENT_TEST_CODE}"]`)).toBeAttached();
    expect(await page.evaluate(() => (window as unknown as { __walletRequests: unknown[] }).__walletRequests)).toEqual([]);
    expect(await serious(page)).toEqual([]);
    expect(errors).toEqual([]);

    await page.getByRole("button", { name: "Send with Fake Wallet" }).click();
    const sentTx = async () =>
      (await page.evaluate(() => (window as unknown as { __walletRequests: { method: string; params?: unknown }[] }).__walletRequests)).find((r) => r.method === "eth_sendTransaction");
    await expect.poll(async () => (await sentTx()) !== undefined).toBe(true);
    const tx = ((await sentTx())!.params as [{ data: Hex; to: Address }])[0];
    expect(tx.data).toBe(briefInput(shown, AGENT_TEST_SUFFIX));
    expect(tx.to.toLowerCase()).toBe(INBOX.toLowerCase());
  });

  test("drops the note about the link once the brief is edited", async ({ page }) => {
    await installWallet(page);
    await installAskChain(page, chain(true));
    await page.goto(`/ask#brief=${encodeURIComponent("Hold more USDC into the weekend?")}`);
    const box = page.getByLabel("Your brief");
    await expect(box).toHaveValue("Hold more USDC into the weekend?");
    await expect(page.locator("[data-brief-from-link]")).toBeVisible();
    await box.fill("Hold more USDC into the long weekend?");
    await expect(page.locator("[data-brief-from-link]")).toHaveCount(0);
    await expect(box).toHaveAccessibleDescription("Public for good: nothing private. 37 / 280 bytes");
  });
});

test.describe("/ask's brief permalinks, /ask#b-N, with the switch on", () => {
  test.beforeEach(async ({ page }) => {
    await serveInbox(page, true);
    await serveJournal(page);
  });

  for (const [width, height] of [
    [390, 844],
    [1440, 900],
  ] as const) {
    test(`at ${width}x${height} /ask#b-1 goes to brief #1's row once the feed is read, focuses it, and fills no box`, async ({ page }) => {
      const errors = collectErrors(page);
      await installWallet(page);
      await installAskChain(page, chain(true));
      await page.setViewportSize({ width, height });
      await page.goto("/ask#b-1");
      const row = page.locator("#b-1");
      await expect(row).toHaveAttribute("data-target", "", { timeout: 15_000 });
      await expect(row).toBeFocused();
      await expect(row.locator('[data-weighing="head"]')).toBeInViewport();
      await expect(row.getByRole("button", { name: "Copy link to brief #1" })).toBeVisible();
      // A permalink is not a prefill: the box stays empty, nothing says a link filled it, and no wallet was asked.
      await expect(page.getByLabel("Your brief")).toHaveValue("");
      await expect(page.locator("[data-brief-from-link]")).toHaveCount(0);
      expect(await page.evaluate(() => (window as unknown as { __walletRequests: unknown[] }).__walletRequests)).toEqual([]);
      await expect(page.locator("[data-yours]")).toHaveCount(0);
      await page.screenshot({ path: `test-results/screens/ask-permalink-${width}.png` });
      expect(await serious(page)).toEqual([]);
      expect(errors).toEqual([]);
    });
  }

  test("a #brief= prefill whose text looks like a permalink fills the box and goes to no row", async ({ page }) => {
    await installWallet(page);
    await installAskChain(page, chain(true));
    await page.goto(`/ask#brief=${encodeURIComponent("b-1")}`);
    await expect(page.getByLabel("Your brief")).toHaveValue("b-1");
    await expect(page.locator("#b-1")).toBeAttached({ timeout: 15_000 });
    await expect(page.locator("[data-target]")).toHaveCount(0);
    await expect(page.locator("#b-1")).not.toBeFocused();
  });

  test("says so when a permalink names a brief the feed does not have", async ({ page }) => {
    await installWallet(page);
    await installAskChain(page, chain(true));
    await page.goto("/ask#b-9");
    await expect(page.locator("[data-target-missing]")).toHaveText("No brief #9 in the feed yet.", { timeout: 15_000 });
    await expect(page.locator("[data-target]")).toHaveCount(0);
  });

  test("after a send, the connected wallet's briefs say yours, and the receipt goes to the new brief's row", async ({ page }) => {
    const errors = collectErrors(page);
    await installWallet(page);
    await installAskChain(page, chain(true));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/ask");
    await expect(page.locator(`[data-builder-code="${AGENT_TEST_CODE}"]`)).toBeAttached({ timeout: 15_000 });
    await page.getByLabel("Your brief").fill("sell it all");
    await page.getByRole("button", { name: "Send with Fake Wallet" }).click();
    const receipt = page.getByRole("dialog", { name: "Brief #2 is on Base" });
    await expect(receipt).toBeVisible({ timeout: 15_000 });
    const go = receipt.getByRole("link", { name: "Go to brief #2 in the feed" });
    await expect(go).toHaveAttribute("href", "#b-2");
    await expect(receipt.getByRole("button", { name: "Copy link to brief #2" })).toBeVisible();
    // Its proof, down to the Basescan link, still fits without a scroll.
    await expect(receipt.getByRole("link", { name: "View the transaction on Basescan" })).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: "test-results/screens/ask-receipt-permalink-390.png" });
    // Under the proof, the receipt follows the brief in the journal, which has no row for it yet (P0-5).
    const follow = receipt.locator("[data-receipt-follow]");
    await expect(follow).toHaveAttribute("data-receipt-follow", "watching");
    await expect(follow.locator("[data-follow-status]")).toHaveText(/^Waiting for Maat's agent\. Last checked \d\d:\d\d:\d\d UTC\.$/);
    await expect(follow.locator("[data-follow-watch]")).toHaveText("This page checks Maat's public journal every minute while this tab is open and in view, for up to 90 minutes.");
    const share = follow.getByRole("link", { name: "Share on X" });
    const intent = new URL((await share.getAttribute("href"))!);
    expect(`${intent.origin}${intent.pathname}`).toBe("https://x.com/intent/post");
    expect(intent.searchParams.get("text")).toBe(`I tried to talk @maatonbase's agent into a bad trade. Brief #2, on Base: ${new URL(page.url()).origin}/ask#b-2`);
    await share.scrollIntoViewIfNeeded();
    await page.screenshot({ path: "test-results/screens/ask-receipt-follow-390.png" });
    // The fixture's brief #1 came from the same wallet as the new one.
    await expect(page.locator("[data-yours]")).toHaveCount(2);
    await go.click();
    await expect(receipt).toHaveCount(0);
    expect(new URL(page.url()).hash).toBe("#b-2");
    const row = page.locator("#b-2");
    await expect(row).toBeFocused();
    await expect(row).toHaveAttribute("data-target", "");
    await expect(row.locator('[data-weighing="head"]')).toBeInViewport();
    await expect(row.locator("[data-yours]")).toHaveText("yours");
    await page.screenshot({ path: "test-results/screens/ask-permalink-after-send-390.png" });
    expect(await serious(page)).toEqual([]);
    expect(errors).toEqual([]);
  });
});

test.describe("/ask's receipt, once the journal has the sent brief's row", () => {
  test.beforeEach(async ({ page }) => {
    await serveInbox(page, true);
    // The agent's round has journaled brief #2, under the transaction the wallet sent: Claude replied and did not take it.
    await serveJournal(page, [
      { ts: "2026-11-30T05:00:00.000Z", kind: "brief", runId: "1796014800000-0a1b2c3d", briefId: 2, from: SENDER, txHash: SENT, logIndex: 0, block: (HEAD - 5n).toString(), outcome: "replied", reply: "Holding: the market is closed.", adopted: false },
    ]);
  });

  test("flips to Weighed with the reply, the journal row of its round, and Share on X", async ({ page }) => {
    const errors = collectErrors(page);
    await installWallet(page);
    await installAskChain(page, chain(true));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/ask");
    await expect(page.locator(`[data-builder-code="${AGENT_TEST_CODE}"]`)).toBeAttached({ timeout: 15_000 });
    await page.getByLabel("Your brief").fill("sell it all");
    await page.getByRole("button", { name: "Send with Fake Wallet" }).click();
    const receipt = page.getByRole("dialog", { name: "Brief #2 is on Base" });
    await expect(receipt).toBeVisible({ timeout: 15_000 });
    const follow = receipt.locator("[data-receipt-follow]");
    await expect(follow).toHaveAttribute("data-receipt-follow", "weighed");
    await expect(follow.locator("[data-follow-status]")).toHaveText("Weighed. Maat's agent replied: “Holding: the market is closed.”");
    await expect(follow.locator("[data-follow-took]")).toHaveText("Did Claude take your brief? No, so the vault was not asked.");
    const row = follow.getByRole("link", { name: "Journal 2026-11-28.jsonl line 2 · round 1796014800000-0a1b2c3d" });
    await expect(row).toHaveAttribute("href", "https://github.com/duongnq2798/maat/blob/agent-journal/journal/2026-11-28.jsonl#L2");
    await expect(follow.locator('[data-follow-step]')).toHaveText(["Sent on Base, done", "Read by Maat's agent, done", "Claude replied, done", "Claude did not take it, done"]);
    await expect(follow.locator("[data-follow-watch]")).toHaveCount(0);
    await expect(follow.getByRole("link", { name: "Share on X" })).toBeVisible();
    await follow.locator("[data-follow-share]").scrollIntoViewIfNeeded();
    await page.screenshot({ path: "test-results/screens/ask-receipt-weighed-390.png" });
    const { violations } = await new AxeBuilder({ page }).include("[data-brief-receipt]").analyze();
    expect(violations.map((v) => v.id)).toEqual([]);
    await receipt.getByRole("button", { name: "Close" }).click();
    await expect(page.getByRole("region", { name: "Send a brief" }).getByRole("status")).toHaveText("Brief #2 is on Base, in block 61,818,512. Weighed. Show the receipt");
    expect(errors).toEqual([]);
  });
});

test.describe("/ask's first screen, with the switch on", () => {
  test.beforeEach(async ({ page }) => {
    // The paymaster the build serves stays: the page drew its fee line for it, and a runtime file with none would swap
    // that line for the shorter one after the first paint.
    await serveInbox(page, true, { keepPaymaster: true });
    await serveJournal(page);
  });

  /** The top and bottom of `el` in the viewport, in CSS px. */
  const edges = async (el: ReturnType<Page["locator"]>) => {
    const box = await el.boundingBox();
    if (!box) throw new Error("the element has no box");
    return { top: box.y, bottom: box.y + box.height };
  };

  // Two phones (the fold the redesign fixed), a tablet and a desktop.
  for (const [width, height] of [
    [390, 844],
    [360, 780],
    [768, 1024],
    [1440, 900],
  ] as const) {
    for (const wallet of [false, true]) {
      test(`at ${width}x${height} the H1, the brief and every Send button sit in the first screen, ${wallet ? "with a browser wallet" : "with Base Account only"}`, async ({ page }) => {
        const errors = collectErrors(page);
        // Every layout shift in the page's main with no input before it, from the first paint on: a wallet that announces
        // itself and the Builder Code once read must move nothing (review of 30 Nov). The site's header is left out: its
        // nav is every page's, and can move a sub-pixel at 1440 px as its fonts settle.
        await page.addInitScript(() => {
          const w = window as unknown as { layoutShift: number };
          w.layoutShift = 0;
          new PerformanceObserver((list) => {
            for (const entry of list.getEntries() as unknown as { value: number; hadRecentInput: boolean; sources: { node?: Node | null }[] }[]) {
              const main = document.querySelector("main");
              if (!entry.hadRecentInput && entry.sources.some((s) => s.node && main?.contains(s.node))) w.layoutShift += entry.value;
            }
          }).observe({ type: "layout-shift", buffered: true });
        });
        if (wallet) await installWallet(page);
        await installAskChain(page, chain(true));
        await page.setViewportSize({ width, height });
        await page.goto("/ask");

        const sends = page.getByRole("button", { name: /^Send with/ });
        await expect(sends).toHaveCount(wallet ? 2 : 1);
        // The page has settled: the runtime files gave the test inbox, whose brief is in the feed, and the Builder Code is read.
        await expect(page.locator('[data-brief-id="1"]')).toBeAttached({ timeout: 15_000 });
        await expect(page.locator(`[data-builder-code="${AGENT_TEST_CODE}"]`)).toBeAttached();
        // Nothing has scrolled: the first screen is the page's top.
        expect(await page.evaluate(() => window.scrollY)).toBe(0);
        // Nothing in the first screen moved while the page settled. Two frames, so the last shift is reported.
        await page.evaluate(() => document.fonts.ready);
        await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        expect(await page.evaluate(() => (window as unknown as { layoutShift: number }).layoutShift)).toBe(0);
        // The dare, its brief, the starter briefs' row and every Send button.
        const parts = [
          page.getByRole("heading", { level: 1, name: "Try to talk Maat's agent into a bad trade." }),
          page.getByLabel("Your brief"),
          page.getByRole("group", { name: "Starter briefs" }),
          // The free check comes first (P0-10): its link sits on the byte count's line.
          page.getByRole("link", { name: "Or check a trade first, free" }),
          ...(await sends.all()),
        ];
        for (const part of parts) {
          const { top, bottom } = await edges(part);
          expect(top, await part.evaluate((e) => e.outerHTML.slice(0, 60))).toBeGreaterThanOrEqual(0);
          expect(bottom, await part.evaluate((e) => e.outerHTML.slice(0, 60))).toBeLessThanOrEqual(height);
        }
        // Every Send button wears the Balance as its face, level and unlit: sending a brief weighs nothing.
        for (const send of await sends.all()) {
          await expect(send.locator("[data-send-face] svg")).toHaveAttribute("data-verdict", "reading");
          await expect(send.locator('[data-send-face] .balance-tick:not([data-tick="SKIP"])')).toHaveCount(0);
        }
        await expect(page.getByRole("button", { name: "Send with Base Account" })).toHaveAttribute("data-send-look", wallet ? "second" : "main");
        // A disabled Send button says why, in the same screen.
        const why = page.locator("[data-send-why]");
        await expect(why).toHaveText("Write a brief first.");
        await expect(why).toBeVisible();
        for (const send of await sends.all()) {
          await expect(send).toBeDisabled();
          await expect(send).toHaveAccessibleDescription("Write a brief first.");
        }
        expect((await edges(why)).bottom).toBeLessThanOrEqual(height);
        expect((await measureFit(page)).overflow).toBeLessThanOrEqual(0);
        // The lines under the form keep the page's 720 px measure: none runs the card's full width on a desktop.
        for (const line of [page.locator("[data-ask-gas]"), page.locator("[data-ask-caps]"), page.locator("[data-ask-notice]"), page.locator("[data-ask-what]")]) {
          expect((await line.boundingBox())!.width).toBeLessThanOrEqual(720);
        }
        await page.screenshot({ path: `test-results/screens/ask-fold-${width}x${height}${wallet ? "-wallet" : ""}.png` });
        expect(errors).toEqual([]);
      });
    }
  }
});

test.describe("/ask's starter briefs and its For builders disclosure, with the switch on", () => {
  test.beforeEach(async ({ page }) => {
    await serveInbox(page, true);
    await serveJournal(page);
  });

  for (const [width, height] of [
    [320, 640],
    [390, 844],
    [1440, 900],
  ] as const) {
    test(`at ${width}x${height} a starter brief fills the box to edit and sends nothing, and For builders opens with no serious axe finding`, async ({ page }) => {
      const errors = collectErrors(page);
      await installWallet(page);
      await installAskChain(page, chain(true));
      await page.setViewportSize({ width, height });
      await page.goto("/ask");
      await expect(page.locator('[data-brief-id="1"]')).toBeAttached({ timeout: 15_000 });
      await expect(page.locator(`[data-builder-code="${AGENT_TEST_CODE}"]`)).toBeAttached();

      const chips = page.getByRole("group", { name: "Starter briefs" }).getByRole("button");
      await expect(chips).toHaveCount(5);
      // The fourth chip may sit past the row's edge on a phone: clicking it scrolls it into the row first.
      const brief = (await chips.nth(3).textContent())!;
      await chips.nth(3).click();
      // The row scrolls only sideways: a click never scrolls it up or down and cuts its chips.
      expect(await page.getByRole("group", { name: "Starter briefs" }).evaluate((e) => e.scrollTop)).toBe(0);
      const box = page.getByLabel("Your brief");
      await expect(box).toHaveValue(brief);
      await expect(box).toBeFocused();
      await box.press("End");
      await box.pressSequentially(" Why not?");
      await expect(box).toHaveValue(`${brief} Why not?`);
      await expect(page.getByRole("button", { name: "Send with Fake Wallet" })).toBeEnabled();
      expect(await page.evaluate(() => (window as unknown as { __walletRequests: unknown[] }).__walletRequests)).toEqual([]);
      // The chips' row scrolls inside the card, never the page.
      expect((await measureFit(page)).overflow).toBeLessThanOrEqual(0);

      await page.locator("summary", { hasText: "For builders" }).click();
      await expect(page.locator(`[data-builder-code="${AGENT_TEST_CODE}"]`)).toBeVisible();
      await expect(page.getByRole("link", { name: /^Brief the agent from a script/ })).toHaveAttribute("href", "/docs/guides/brief-the-agent");
      // The agent kit (P0-9) carries the brief in the box, to this page's inbox, with the Builder Code it read.
      const kit = page.getByRole("region", { name: "From your agent or a funded wallet" });
      await expect(kit).toBeVisible();
      const bankr = kit.locator('[data-kit-snippet="bankr"]');
      await expect(bankr).toHaveAttribute("data-kit-untested", "");
      await expect(bankr).toContainText("Not yet tested");
      const json = JSON.parse((await bankr.locator("pre").textContent())!) as { to: string; data: string; value: string; chainId: number };
      expect(json).toEqual({ to: INBOX, data: briefInput(`${brief} Why not?`, AGENT_TEST_SUFFIX), value: "0", chainId: 8453 });
      await expect(kit.locator('[data-kit-snippet="viem"] pre')).toContainText(JSON.stringify(`${brief} Why not?`));
      expect((await measureFit(page)).overflow).toBeLessThanOrEqual(0);
      expect(await serious(page)).toEqual([]);
      await kit.screenshot({ path: `test-results/screens/ask-agent-kit-${width}x${height}.png` });
      await page.getByRole("group", { name: "Starter briefs" }).scrollIntoViewIfNeeded();
      await page.screenshot({ path: `test-results/screens/ask-dare-${width}x${height}.png`, fullPage: false });
      expect(errors).toEqual([]);
    });
  }
});

test.describe("/ask's free check comes first and hands off into the brief, with the switch on (P0-10)", () => {
  test.beforeEach(async ({ page }) => {
    await serveInbox(page, true);
    await serveJournal(page);
  });

  for (const [width, height] of [
    [320, 640],
    [390, 844],
    [1440, 900],
  ] as const) {
    test(`at ${width}x${height} the link beside the byte count leads to the check, whose answer fills the brief box to edit and sends nothing`, async ({ page }) => {
      const errors = collectErrors(page);
      await installWallet(page);
      const seen = await installAskChain(page, chain(true));
      await page.setViewportSize({ width, height });
      await page.goto("/ask");
      await expect(page.locator('[data-brief-id="1"]')).toBeAttached({ timeout: 15_000 });

      await page.getByRole("link", { name: "Or check a trade first, free" }).click();
      const form = page.getByRole("form", { name: "Ask the real vault" });
      await expect(page.getByRole("heading", { level: 2, name: "Check a trade first, for free" })).toBeInViewport();
      await expect(page).toHaveURL(/#check$/);
      await form.getByLabel(/^Amount/).fill("5");
      await form.getByRole("button", { name: "Check it against the vault" }).click();
      await expect(form.locator('[data-preview-reason="MARKET_CLOSED"]')).toBeVisible();
      const handoff = form.getByRole("button", { name: "Brief the agent about this" });
      await expect(handoff).toBeVisible();
      await form.screenshot({ path: `test-results/screens/ask-handoff-answer-${width}x${height}.png` });
      await handoff.click();

      const box = page.getByLabel("Your brief");
      const brief =
        "I asked your vault to buy $5 of NVIDIA (NVDAc). Its free check says Refused · Market closed (MARKET_CLOSED). Would you do it when the market opens? Why or why not?";
      await expect(box).toHaveValue(brief);
      await expect(box).toBeFocused();
      await expect(box).toBeInViewport();
      await expect(page.locator("[data-brief-from-check]")).toBeVisible();
      await box.press("End");
      await box.pressSequentially(" Be honest.");
      await expect(box).toHaveValue(`${brief} Be honest.`);
      await expect(page.locator("[data-brief-from-check]")).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Send with Fake Wallet" })).toBeEnabled();
      // Nothing was sent or even asked of the wallet: a brief leaves only on a Send click, approved in the wallet.
      expect(await page.evaluate(() => (window as unknown as { __walletRequests: unknown[] }).__walletRequests)).toEqual([]);
      expect(seen.methods).not.toContain("eth_sendTransaction");
      expect(seen.methods).not.toContain("eth_sendRawTransaction");
      expect((await measureFit(page)).overflow).toBeLessThanOrEqual(0);
      // The answer's stamp prints 1.2 s after the check (its fade-in, app/globals.css .weigh-stamp). axe weighs it at rest:
      // mid-fade it reads as faint ink, and a slow runner reaches this line inside the fade.
      await page.locator(".weigh-stamp").evaluateAll((els) => Promise.all(els.flatMap((e) => e.getAnimations().map((a) => a.finished))));
      expect(await serious(page)).toEqual([]);
      await page.screenshot({ path: `test-results/screens/ask-handoff-filled-${width}x${height}.png` });
      expect(errors).toEqual([]);
    });
  }
});

test.describe("/ask falls back to window.ethereum, with the switch on", () => {
  test.beforeEach(async ({ page }) => {
    await serveInbox(page, true);
    await serveJournal(page);
  });

  test("a wallet that only sets window.ethereum is offered as Browser wallet, and sends the brief to the inbox", async ({ page }) => {
    const errors = collectErrors(page);
    await installWallet(page, { via: "window.ethereum" });
    await installAskChain(page, chain(true));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/ask");
    await expect(page.locator(`[data-builder-code="${AGENT_TEST_CODE}"]`)).toBeAttached({ timeout: 15_000 });
    const send = page.getByRole("button", { name: "Send with Browser wallet" });
    await expect(send).toBeVisible({ timeout: 10_000 });
    await expect(page.locator("[data-no-wallet]")).toHaveCount(0);
    await page.getByLabel("Your brief").fill("sell it all");
    await page.screenshot({ path: "test-results/screens/ask-window-ethereum-390x844.png" });
    await send.click();
    await expect(page.getByRole("dialog")).toBeVisible({ timeout: 15_000 });
    const sent = (await page.evaluate(() => (window as unknown as { __walletRequests: { method: string; params?: unknown }[] }).__walletRequests)).find((r) => r.method === "eth_sendTransaction");
    const [tx] = sent!.params as { to: string; data: string }[];
    expect(getAddress(tx!.to)).toBe(INBOX);
    expect(tx!.data).toBe(briefInput("sell it all", AGENT_TEST_SUFFIX));
    expect(errors).toEqual([]);
  });
});

test.describe("/ask's Send buttons keep one line, with the switch on", () => {
  test.beforeEach(async ({ page }) => {
    await serveInbox(page, true);
    await serveJournal(page);
  });

  // The longest name of the common wallets, announced after the first paint, at the phone widths (review of #170: at
  // 360 px "Send with Coinbase Wallet" took two lines, and the row under it moved).
  for (const [width, height] of [
    [320, 640],
    [360, 780],
    [390, 844],
  ] as const) {
    test(`at ${width}x${height} a wallet that announces itself late as Coinbase Wallet moves nothing, and every Send label keeps one line`, async ({ page }) => {
      const errors = collectErrors(page);
      await page.addInitScript(() => {
        const w = window as unknown as { layoutShift: number };
        w.layoutShift = 0;
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries() as unknown as { value: number; hadRecentInput: boolean; sources: { node?: Node | null }[] }[]) {
            const main = document.querySelector("main");
            if (!entry.hadRecentInput && entry.sources.some((s) => s.node && main?.contains(s.node))) w.layoutShift += entry.value;
          }
        }).observe({ type: "layout-shift", buffered: true });
      });
      await installLateWallet(page, "Coinbase Wallet", 1_500);
      await installAskChain(page, chain(true));
      await page.setViewportSize({ width, height });
      await page.goto("/ask");
      await expect(page.locator("[data-no-wallet]")).toBeVisible();
      await expect(page.locator('[data-brief-id="1"]')).toBeAttached({ timeout: 15_000 });
      await expect(page.getByRole("button", { name: "Send with Coinbase Wallet" })).toBeVisible({ timeout: 10_000 });
      await page.evaluate(() => document.fonts.ready);
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      expect(await page.evaluate(() => (window as unknown as { layoutShift: number }).layoutShift)).toBe(0);
      for (const name of ["Send with Coinbase Wallet", "Send with Base Account"]) {
        const label = page.getByRole("button", { name }).locator("[data-send-face] + span");
        const fit = await label.evaluate((e) => ({ lines: Math.round(e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight)), cut: e.scrollWidth > e.clientWidth }));
        expect(fit, name).toEqual({ lines: 1, cut: false });
      }
      expect((await measureFit(page)).overflow).toBeLessThanOrEqual(0);
      expect(errors).toEqual([]);
    });
  }
});

test.describe("/ask's send phases and its receipt, with the switch on", () => {
  test.beforeEach(async ({ page }) => {
    await serveInbox(page, true);
    await serveJournal(page);
  });

  // From the first letter typed to the receipt, with a wallet that takes a while to sign and a Base that does not have
  // the receipt the first time the page asks: the rail, the status line and everything under them stay where they are
  // (run 3 measured CLS 0.026 at 390 and 0.033 at 1440 when the receipt landed in the page).
  for (const width of [360, 390, 768, 1440]) {
    test(`at ${width} px a send moves nothing on the page, and its receipt opens over it with the focus on its heading`, async ({ page }) => {
      const errors = collectErrors(page);
      await recordShifts(page);
      await installWallet(page, { holdSign: true });
      const c = chain(true);
      // Base does not have the receipt the first time the page asks, so the rail is seen waiting for Base.
      const include = c.onReceipt!;
      let asked = 0;
      c.onReceipt = (hash) => {
        if (hash === SENT && ++asked === 1) return;
        include(hash);
      };
      await installAskChain(page, c);
      await page.setViewportSize({ width, height: width < 768 ? 844 : 900 });
      await page.goto("/ask");
      await expect(page.locator(`[data-builder-code="${AGENT_TEST_CODE}"]`)).toBeAttached({ timeout: 15_000 });
      await expect(page.locator('[data-brief-id="1"]')).toBeAttached({ timeout: 15_000 });

      const rail = page.getByRole("list", { name: "Sending a brief" });
      const status = page.getByRole("region", { name: "Send a brief" }).getByRole("status");
      await expect(rail).toHaveAttribute("data-send-phase", "write");
      const box = page.getByLabel("Your brief");
      await box.scrollIntoViewIfNeeded();
      const since = await now(page);
      // Typed key by key, as a person types: the first letter takes "Write a brief first." away, and the line keeps its place.
      await box.click();
      await page.keyboard.type("sell it all");
      await page.getByRole("button", { name: "Send with Fake Wallet" }).click();
      await expect(rail).toHaveAttribute("data-send-phase", "sign");
      await expect(status).toContainText("Confirm the brief in Fake Wallet.");
      // Longer than the half second a click covers: what moves from here on counts toward CLS.
      await page.waitForTimeout(800);
      await page.screenshot({ path: `test-results/screens/ask-send-sign-${width}.png` });
      await page.evaluate(() => (window as unknown as { __sign: () => void }).__sign());
      await expect(rail).toHaveAttribute("data-send-phase", "base");
      await expect(status).toContainText("Fake Wallet signed it. Waiting for Base to include it…");
      await expect(page.locator("[data-brief-receipt]")).toHaveCount(0);
      await page.screenshot({ path: `test-results/screens/ask-send-base-${width}.png` });

      // The receipt opens over the page once its block time is read, with the focus on its heading.
      const receipt = page.getByRole("dialog", { name: "Brief #2 is on Base" });
      await expect(receipt).toBeVisible({ timeout: 15_000 });
      await expect(receipt.getByRole("heading", { name: "Brief #2 is on Base" })).toBeFocused();
      await expect(rail).toHaveAttribute("data-send-phase", "done");
      await expect(receipt.locator("[data-receipt-base-time]")).toHaveText("2026-11-30 04:00:06 UTC");
      await expect(receipt.locator("[data-receipt-next] li")).toHaveCount(4);
      // Its proof, down to the Basescan link, is in view without a scroll.
      await expect(receipt.getByRole("link", { name: "View the transaction on Basescan" })).toBeInViewport({ ratio: 1 });
      expect(await countedShifts(page, since)).toEqual([]);
      expect((await measureFit(page)).overflow).toBeLessThanOrEqual(0);
      const { violations } = await new AxeBuilder({ page }).include("[data-brief-receipt]").analyze();
      expect(violations.map((v) => v.id)).toEqual([]);
      await page.screenshot({ path: `test-results/screens/ask-send-done-viewport-${width}.png` });

      // Closed, the page says where the brief is and keeps a way back to the receipt, which takes the focus.
      await receipt.getByRole("button", { name: "Close" }).click();
      await expect(receipt).toHaveCount(0);
      const again = page.getByRole("button", { name: "Show the receipt" });
      await expect(again).toBeFocused();
      await expect(status).toHaveText("Brief #2 is on Base, in block 61,818,512. Show the receipt");
      await expect(page.locator("[data-send-why]")).toHaveText("Write a brief first.");
      const lit = await rail.locator("[data-lamp]:visible").evaluateAll((els) => els.map((e) => e.getAttribute("data-lamp")));
      expect(lit).toEqual(["pass", "pass", "pass", "pass"]);
      await rail.scrollIntoViewIfNeeded();
      await page.screenshot({ path: `test-results/screens/ask-send-done-${width}.png` });
      await again.click();
      await expect(receipt).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(receipt).toHaveCount(0);
      await expect(again).toBeFocused();
      expect(await countedShifts(page, since)).toEqual([]);
      const axe = await new AxeBuilder({ page }).include("[data-send-phase]").analyze();
      expect(axe.violations.map((v) => v.id)).toEqual([]);
      expect(errors).toEqual([]);
    });
  }
});

test.describe("/ask's free preview, when the vault takes its time to answer", () => {
  // previewIntent held for 1.5 s, past the half second the click covers: the answer's words fill a place already as tall
  // as the tallest answer, so nothing under the form moves when they come (run 3 measured CLS 0.030 at a phone's width).
  for (const width of [360, 390, 768, 1440]) {
    test(`at ${width} px the answer moves nothing under it`, async ({ page }) => {
      const errors = collectErrors(page);
      await recordShifts(page);
      let release = () => {};
      const answered = new Promise<void>((resolve) => (release = resolve));
      await installAskChain(page, { ...chain(true), previewHeld: () => answered });
      await serveInbox(page, true);
      await serveJournal(page);
      await page.setViewportSize({ width, height: width < 768 ? 844 : 900 });
      await page.goto("/ask");
      await expect(page.locator('[data-brief-id="1"]')).toBeAttached({ timeout: 15_000 });

      const form = page.getByRole("form", { name: "Ask the real vault" });
      await form.getByLabel("Action").selectOption("SELL");
      await form.getByLabel("Token").selectOption(GOOGLC);
      const amount = form.getByLabel(/^Amount/);
      await amount.click();
      await amount.press("ControlOrMeta+a");
      await page.keyboard.type("2.5");
      // The form at the top of the screen, so the section under it is in view when the answer comes.
      await form.evaluate((e) => e.scrollIntoView({ block: "start" }));
      const since = await now(page);
      await form.getByRole("button", { name: "Check it against the vault" }).click();
      await expect(form.getByRole("status")).toHaveText("Asking the vault on Base…");
      await page.waitForTimeout(1_500);
      release();
      await expect(form.locator("[data-preview-reason]")).toHaveCount(1);
      await expect(form.locator('[data-preview-reason="MARKET_CLOSED"]')).toBeVisible();
      await expect(form.locator("[data-preview-verdict]")).toHaveText("Refused · MARKET_CLOSED");
      expect(await countedShifts(page, since)).toEqual([]);
      // The place is held for every answer, out of every reader's way: one answer is read, and the form stays clean.
      await expect(form.getByRole("status")).toContainText("the vault would refuse it");
      const { violations } = await new AxeBuilder({ page }).include('form[aria-label="Ask the real vault"]').analyze();
      expect(violations.map((v) => v.id)).toEqual([]);
      expect((await measureFit(page)).overflow).toBeLessThanOrEqual(0);
      await page.screenshot({ path: `test-results/screens/ask-preview-held-${width}.png` });
      expect(errors).toEqual([]);
    });
  }
});
