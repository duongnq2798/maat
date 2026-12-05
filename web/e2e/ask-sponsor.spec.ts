import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { encodeAbiParameters, encodeEventTopics, getAddress, keccak256, parseAbi, toBytes, type Address, type Hash, type Hex } from "viem";
import deployments from "../content/generated/deployments.json" with { type: "json" };
import type { CachedLog } from "../lib/chain/cache";
import { deploymentConfig } from "../lib/chain/config";
import { canon, GENESIS } from "../lib/chain/rationale";
import { decisionLog, hash32 } from "../test/helpers/fake-ledger";
import { AGENT_TEST_CODE, erc8021Suffix, executeCalldata } from "../test/helpers/maat-v1";
import { installAskChain, type AskChain } from "./fake-ask-rpc";
import { collectErrors, measureFit } from "./helpers";

// /ask with Maat's paymaster set (gasless plan PR-3), on the real build: /data/ask.json is routed to name a test proxy,
// the proxy's status is routed too, and a smart wallet announces itself (EIP-6963) that supports paymasterService on
// Base. The sent brief rides in a bundle whose receipt holds the EntryPoint's UserOperationEvent with a paymaster, so
// the page reads from Base that a paymaster paid. A plain wallet beside it shows the fallback to today's send.

const RECORDED = deploymentConfig(deployments)!;
const VAULT = RECORDED.vault;
const DEPLOY = 61_698_517n;
const HEAD = DEPLOY + 120_000n;
const OWNER = getAddress("0x00000000000000000000000000000000000000a1");
const SENDER = getAddress("0x00000000000000000000000000000000000a11ce");
const INBOX = getAddress("0x00000000000000000000000000000000000b0001");
const INBOX_TX = hash32(4242);
const SENT: Hash = `0x${"5e".repeat(32)}`;
const SENT_TIME = 1_796_011_206n;
const PROXY = "https://pm.test";
const PAYMASTER = getAddress("0x00000000000000000000000000000000000fee01");
/** EntryPoint v0.6 on Base, as lib/chain/sponsored.ts and ops/paymaster-proxy name it. */
const ENTRY_POINT = getAddress("0x5FF137D4b0FDCD49DcA30c7CF57E578a026d2789");

const inboxAbi = parseAbi(["function brief(string text) returns (uint256 id)", "event Brief(uint256 indexed id, address indexed from, string text)"]);
const entryPointAbi = parseAbi([
  "event UserOperationEvent(bytes32 indexed userOpHash, address indexed sender, address indexed paymaster, uint256 nonce, bool success, uint256 actualGasCost, uint256 actualGasUsed)",
]);

function briefLog(id: number, from: Address, text: string, block: bigint): CachedLog {
  const topics = encodeEventTopics({ abi: inboxAbi, eventName: "Brief", args: { id: BigInt(id), from } }) as Hex[];
  return { blockNumber: block.toString(), logIndex: 1, transactionHash: hash32(9000 + id), topics, data: encodeAbiParameters([{ type: "string" }], [text]) };
}

/** The EntryPoint's UserOperationEvent for `sender`'s operation, paid by PAYMASTER, in the transaction `tx`. */
function userOpLog(sender: Address, tx: Hash, block: bigint): CachedLog & { address: Address } {
  const topics = encodeEventTopics({ abi: entryPointAbi, eventName: "UserOperationEvent", args: { userOpHash: hash32(1234), sender, paymaster: PAYMASTER } }) as Hex[];
  const data = encodeAbiParameters([{ type: "uint256" }, { type: "bool" }, { type: "uint256" }, { type: "uint256" }], [0n, true, 3_000_000_000_000n, 500_000n]);
  return { address: ENTRY_POINT, blockNumber: block.toString(), logIndex: 2, transactionHash: tx, topics, data };
}

/** The fake Base: brief #1 already in the inbox, paid by a paymaster; brief #2 lands once the page asks for SENT. */
function chain(): AskChain {
  const ownerInput = `${executeCalldata({ rationaleHash: keccak256(toBytes("first")) })}${erc8021Suffix([AGENT_TEST_CODE]).slice(2)}` as Hex;
  const first = briefLog(1, SENDER, "Buy NVIDIA on a Sunday.", HEAD - 1500n);
  const inboxLogs = [first];
  const c: AskChain = {
    head: HEAD,
    vault: VAULT,
    owner: OWNER,
    vaultLogs: [decisionLog(1, DEPLOY + 5n)],
    receipts: {
      [RECORDED.deployTx!.toLowerCase()]: { block: DEPLOY },
      [hash32(1)]: { block: DEPLOY + 5n, to: VAULT },
      [INBOX_TX]: { block: HEAD - 2000n },
      [first.transactionHash.toLowerCase()]: { block: HEAD - 1500n, to: INBOX, logs: [userOpLog(SENDER, first.transactionHash as Hash, HEAD - 1500n), first] },
    },
    txs: { [hash32(1)]: { from: OWNER, to: VAULT, input: ownerInput } },
    preview: 1,
    decimals: {},
    times: { [(HEAD - 5n).toString()]: SENT_TIME },
    inbox: INBOX,
    inboxLogs,
    onReceipt: (hash) => {
      if (hash !== SENT || c.receipts[SENT]) return;
      const log = { ...briefLog(2, SENDER, "sell it all", HEAD - 5n), transactionHash: SENT };
      c.receipts[SENT] = { block: HEAD - 5n, to: INBOX, logs: [userOpLog(SENDER, SENT, HEAD - 5n), log] };
      c.txs[SENT] = { from: getAddress("0x00000000000000000000000000000000000b0dde"), to: ENTRY_POINT, input: "0x" };
      inboxLogs.push(log);
    },
  };
  return c;
}

/**
 * Two EIP-6963 wallets: "Smart Wallet", which supports paymasterService on Base and sends with wallet_sendCalls (and,
 * with holdSign, only once the test calls window.__sign()), and "Plain Wallet", which knows neither and sends with
 * eth_sendTransaction. Every request lands in window.__walletRequests as "<wallet>:<method>", with its params.
 */
async function installWallets(page: Page, { holdSign = false }: { holdSign?: boolean } = {}) {
  await page.addInitScript(
    ({ sender, sent, holdSign }) => {
      const requests: { wallet: string; method: string; params?: unknown }[] = [];
      (window as unknown as { __walletRequests: typeof requests }).__walletRequests = requests;
      let sign = () => {};
      const signed = new Promise<void>((resolve) => (sign = resolve));
      (window as unknown as { __sign: () => void }).__sign = () => sign();
      const status = {
        version: "2.0.0",
        id: "0xbundle",
        chainId: "0x2105",
        atomic: true,
        status: 200,
        receipts: [{ blockHash: `0x${"11".repeat(32)}`, blockNumber: "0x10", gasUsed: "0x5208", logs: [], status: "0x1", transactionHash: sent }],
      };
      const make = (wallet: string, smart: boolean) => ({
        request: async ({ method, params }: { method: string; params?: unknown }) => {
          requests.push({ wallet, method, params });
          if (method === "eth_requestAccounts" || method === "eth_accounts") return [sender];
          if (method === "eth_chainId") return "0x2105";
          if (smart && method === "wallet_getCapabilities") return { "0x2105": { paymasterService: { supported: true } } };
          if (smart && method === "wallet_sendCalls") return holdSign ? signed.then(() => ({ id: "0xbundle" })) : { id: "0xbundle" };
          if (smart && method === "wallet_getCallsStatus") return status;
          if (!smart && method === "eth_sendTransaction") return sent;
          throw Object.assign(new Error(`${method} is not supported`), { code: 4200 });
        },
      });
      const icon = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'/%3E";
      const wallets = [
        { info: { uuid: "e2e-smart-wallet", name: "Smart Wallet", icon, rdns: "test.smart.wallet" }, provider: make("smart", true) },
        { info: { uuid: "e2e-plain-wallet", name: "Plain Wallet", icon, rdns: "test.plain.wallet" }, provider: make("plain", false) },
      ];
      const announce = () => wallets.forEach((w) => window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail: Object.freeze(w) })));
      window.addEventListener("eip6963:requestProvider", announce);
      announce();
    },
    { sender: SENDER, sent: SENT, holdSign },
  );
}

const walletRequests = (page: Page) => page.evaluate(() => (window as unknown as { __walletRequests: { wallet: string; method: string; params?: unknown }[] }).__walletRequests);

/** The test inbox in /data/deployments.json, /ask open with the test proxy in /data/ask.json, and the proxy's `status`. */
async function serve(page: Page, status: unknown = { ok: true }) {
  const asked: string[] = [];
  await page.route("**/data/deployments.json", async (route) => {
    const res = await route.fetch();
    const file = (await res.json()) as { contracts: { contract: string }[] };
    file.contracts = [...file.contracts.filter((r) => r.contract !== "MaatInbox"), { network: "Base mainnet", contract: "MaatInbox", address: INBOX, tx: INBOX_TX, date: "2026-11-25" } as never];
    await route.fulfill({ response: res, json: file });
  });
  await page.route("**/data/ask.json", async (route) => route.fulfill({ response: await route.fetch(), json: { open: true, paymaster: PROXY } }));
  await page.route(`${PROXY}/**`, (route) => {
    asked.push(route.request().url());
    return route.fulfill({ status: 200, headers: { "access-control-allow-origin": "*" }, json: status });
  });
  // The published agent journal, with one row: the agent's reply to brief #1.
  const JOURNAL = "https://raw.githubusercontent.com/duongnq2798/maat/agent-journal/journal/";
  const row = { ts: "2026-11-28T03:00:00.000Z", kind: "brief", runId: "run-1", briefId: 1, from: SENDER, txHash: hash32(9001), logIndex: 1, block: (HEAD - 1500n).toString(), outcome: "replied", reply: "Not adopted." };
  const withPrev = { ...row, prev: GENESIS };
  const hash = keccak256(toBytes(canon(withPrev)));
  const files: Record<string, string> = {
    "index.json": canon({ days: ["2026-11-28"], head: hash, rows: 1, v: 1 }),
    "2026-11-28.jsonl": `${canon({ ...withPrev, hash })}\n`,
  };
  await page.route(`${JOURNAL}**`, (route) => {
    const name = route.request().url().slice(JOURNAL.length);
    const cors = { "access-control-allow-origin": "*" };
    return name in files ? route.fulfill({ status: 200, headers: cors, body: files[name]! }) : route.fulfill({ status: 404, headers: cors, body: "404: Not Found" });
  });
  return asked;
}

type Shift = { value: number; recent: boolean; t: number; moved: string[] };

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

const now = (page: Page) => page.evaluate(() => performance.now());

async function countedShifts(page: Page, since: number): Promise<Shift[]> {
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  return page.evaluate((since) => (window as unknown as { __shifts: Shift[] }).__shifts.filter((x) => x.t >= since && !x.recent), since);
}

test.describe("/ask with Maat's paymaster set", () => {
  for (const width of [390, 1440]) {
    test(`at ${width} px a smart wallet sends with Maat's paymaster, the receipt and the feed say so, and nothing moves`, async ({ page }) => {
      const errors = collectErrors(page);
      await recordShifts(page);
      await installWallets(page, { holdSign: true });
      const asked = await serve(page);
      await installAskChain(page, chain());
      await page.setViewportSize({ width, height: width < 768 ? 844 : 900 });
      await page.goto("/ask");
      await expect(page.locator(`[data-builder-code="${AGENT_TEST_CODE}"]`)).toBeAttached({ timeout: 15_000 });
      await expect(page.locator("[data-ask-gas]")).toContainText("Maat's paymaster pays the Base network fee for you");
      // Brief #1's receipt shows a paymaster paid its fee: its row says so.
      await expect(page.locator('[data-brief-id="1"] [data-sponsored]')).toHaveText("fee paid by Maat", { timeout: 15_000 });
      await page.locator("[data-ask-gas]").scrollIntoViewIfNeeded();
      await page.screenshot({ path: `test-results/screens/ask-sponsor-gas-line-${width}.png` });

      const rail = page.getByRole("list", { name: "Sending a brief" });
      const status = page.getByRole("region", { name: "Send a brief" }).getByRole("status");
      const box = page.getByLabel("Your brief");
      await box.scrollIntoViewIfNeeded();
      const since = await now(page);
      await box.click();
      await page.keyboard.type("sell it all");
      await page.getByRole("button", { name: "Send with Smart Wallet" }).click();
      await expect(status).toContainText("Confirm the brief in Smart Wallet. Maat's paymaster pays the network fee.");
      await page.waitForTimeout(800);
      await page.screenshot({ path: `test-results/screens/ask-sponsor-sign-${width}.png` });
      await page.evaluate(() => (window as unknown as { __sign: () => void }).__sign());

      const receipt = page.getByRole("dialog", { name: "Brief #2 is on Base" });
      await expect(receipt).toBeVisible({ timeout: 15_000 });
      await expect(receipt.locator("[data-receipt-sponsored]")).toHaveText("Network fee paid by Maat's paymaster. You paid nothing.");
      await expect(rail).toHaveAttribute("data-send-phase", "done");
      expect(await countedShifts(page, since)).toEqual([]);
      expect((await measureFit(page)).overflow).toBeLessThanOrEqual(0);
      const inDialog = await new AxeBuilder({ page }).include("[data-brief-receipt]").analyze();
      expect(inDialog.violations.map((v) => v.id)).toEqual([]);
      await page.screenshot({ path: `test-results/screens/ask-sponsor-done-${width}.png` });

      const requests = await walletRequests(page);
      expect(requests.filter((r) => r.wallet === "smart" && r.method !== "wallet_getCallsStatus").map((r) => r.method)).toEqual([
        "eth_requestAccounts",
        "eth_chainId",
        "wallet_getCapabilities",
        "wallet_sendCalls",
      ]);
      const [sendCalls] = requests.find((r) => r.method === "wallet_sendCalls")!.params as [{ capabilities: Record<string, unknown> }];
      expect(sendCalls.capabilities.paymasterService).toEqual({ url: PROXY });
      expect(requests.some((r) => r.method === "eth_sendTransaction")).toBe(false);
      expect(asked).toEqual([`${PROXY}/?sender=${SENDER}`]);

      await receipt.getByRole("button", { name: "Close" }).click();
      await expect(page.locator('[data-brief-id="2"] [data-sponsored]')).toHaveText("fee paid by Maat", { timeout: 15_000 });
      await page.locator('[data-brief-id="2"]').scrollIntoViewIfNeeded();
      await page.screenshot({ path: `test-results/screens/ask-sponsor-feed-${width}.png` });
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.id)).toEqual([]);
      expect(errors).toEqual([]);
    });
  }

  test("a wallet that cannot use a paymaster sends as today, and the proxy is never asked", async ({ page }) => {
    const errors = collectErrors(page);
    await installWallets(page);
    const asked = await serve(page);
    await installAskChain(page, chain());
    await page.goto("/ask");
    await expect(page.locator(`[data-builder-code="${AGENT_TEST_CODE}"]`)).toBeAttached({ timeout: 15_000 });
    await page.getByLabel("Your brief").fill("sell it all");
    await page.getByRole("button", { name: "Send with Plain Wallet" }).click();
    await expect(page.getByRole("dialog", { name: "Brief #2 is on Base" })).toBeVisible({ timeout: 15_000 });
    const plain = (await walletRequests(page)).filter((r) => r.wallet === "plain").map((r) => r.method);
    expect(plain).toEqual(["eth_requestAccounts", "eth_chainId", "wallet_getCapabilities", "eth_chainId", "eth_sendTransaction"]);
    expect(asked).toEqual([]);
    expect(errors).toEqual([]);
  });

  test("when the proxy says this account's day is used up, the smart wallet sends without the paymaster and the page says why", async ({ page }) => {
    const errors = collectErrors(page);
    await installWallets(page, { holdSign: true });
    await serve(page, { ok: false, reason: "sender-cap" });
    await installAskChain(page, chain());
    await page.goto("/ask");
    await expect(page.locator(`[data-builder-code="${AGENT_TEST_CODE}"]`)).toBeAttached({ timeout: 15_000 });
    await page.getByLabel("Your brief").fill("sell it all");
    await page.getByRole("button", { name: "Send with Smart Wallet" }).click();
    const status = page.getByRole("region", { name: "Send a brief" }).getByRole("status");
    await expect(status).toContainText("Maat's paymaster has covered this account's briefs for today (UTC), so your wallet pays the fee.");
    await page.evaluate(() => (window as unknown as { __sign: () => void }).__sign());
    await expect(page.getByRole("dialog", { name: "Brief #2 is on Base" })).toBeVisible({ timeout: 15_000 });
    const [sendCalls] = (await walletRequests(page)).find((r) => r.method === "wallet_sendCalls")!.params as [{ capabilities?: Record<string, unknown> }];
    expect(sendCalls.capabilities?.paymasterService).toBeUndefined();
    expect(errors).toEqual([]);
  });
});
