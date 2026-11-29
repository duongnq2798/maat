// Fork plumbing for the fork evals (docs/superpowers/specs/2026-11-28-fork-evals-design.md §5): base-anvil
// lifecycle, the local-only guards, funding, the held feed, setup buys, batch preview, execute-and-revert and the
// read-only archive client pinned to one block. Fork replay / dry-run, not a live Decision.
//
// No mainnet transaction is possible from here: there is no private key anywhere in this path, every state-changing
// call first passes assertLocalAnvil (a local host that answers as anvil on chain 8453), the wallet client is built
// only inside localClients() after that check and only sends through anvil's unlocked, impersonated JSON-RPC accounts,
// and the archive client refuses every method but eth_call, eth_getBlockByNumber and eth_chainId.
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import {
  createPublicClient,
  createTestClient,
  createWalletClient,
  custom,
  decodeFunctionResult,
  encodeFunctionData,
  getAddress,
  http,
  pad,
  parseEther,
  parseEventLogs,
  toHex,
  type Address,
  type Hex,
  type PublicClient,
  type TransactionReceipt,
} from "viem";
import { base } from "viem/chains";
import { erc20Abi, mandateVaultAbi } from "../abi/index.js";
import { BASE_CHAIN_ID, USDC } from "../addresses.js";
import type { StateClient } from "../chain/state.js";
import { REASONS, type OnchainIntent, type ReasonName } from "../types.js";

/** The only hosts a state-changing call may go to. */
export const LOCAL_HOSTS: ReadonlySet<string> = new Set(["127.0.0.1", "localhost", "[::1]"]);
/** §5.1: 8571 scenes and scoring, 8572 direct arm, 8573 replay replica, 8574 revault. */
export const FORK_PORTS = { scenes: 8571, direct: 8572, replay: 8573, revault: 8574 } as const;
const ALLOWED_PORTS: ReadonlySet<number> = new Set(Object.values(FORK_PORTS));
/** Ports other local nodes of this project use (the fork tests, probe-fork, the live rehearsal): never these. */
export const RESERVED_PORTS: readonly number[] = [8547, 8551, 8563];
export const PUBLIC_FORK_RPC = "https://base-rpc.publicnode.com";
export const FALLBACK_FORK_RPC = "https://mainnet.base.org";
/** The USDC source test/integration/deploy.ts impersonates: the NVDAc/USDC pool (its POOLS[0]). */
export const USDC_SOURCE: Address = "0xF668e21993f0ACd7ab00BB1cFbAeD0df28A3C8EC";
/** The archive client's whole vocabulary. */
export const ARCHIVE_METHODS: ReadonlySet<string> = new Set(["eth_call", "eth_getBlockByNumber", "eth_chainId"]);
/** previewBatch sends at most this many eth_call in one JSON-RPC array. */
export const PREVIEW_CHUNK = 100;
/** Gas for an execute() on the fork: set by hand, so a call that reverts still mines and shows as reverted. */
export const EXECUTE_GAS = 6_000_000n;
const ETH_FOR_GAS = parseEther("10");
const RPC_TIMEOUT_MS = 180_000;
const START_TIMEOUT_MS = 120_000;
const CHAIN_HEX = toHex(BASE_CHAIN_ID);
const AGENT_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
/** The forge artifact of contracts/test/mocks/MockFeed.sol (`forge build test/mocks/MockFeed.sol` in contracts/). */
export const MOCK_FEED_ARTIFACT = join(AGENT_DIR, "..", "contracts", "out", "MockFeed.sol", "MockFeed.json");

export class RpcError extends Error {
  constructor(
    message: string,
    readonly code: number | null,
    readonly data: unknown,
  ) {
    super(message);
    this.name = "RpcError";
  }
}

type RpcBody = { jsonrpc: "2.0"; id: number; method: string; params: unknown[] };
type RpcReply = { id: number; result?: unknown; error?: { code: number; message: string; data?: unknown } };

async function post(url: string, body: RpcBody | RpcBody[], fetchImpl: typeof fetch = fetch): Promise<RpcReply | RpcReply[]> {
  const r = await fetchImpl(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(RPC_TIMEOUT_MS),
  });
  if (!r.ok) throw new RpcError(`HTTP ${r.status} from ${new URL(url).host}`, null, { httpStatus: r.status });
  return (await r.json()) as RpcReply | RpcReply[];
}

async function rpc<T>(url: string, method: string, params: unknown[] = []): Promise<T> {
  const reply = (await post(url, { jsonrpc: "2.0", id: 1, method, params })) as RpcReply;
  if (reply.error) throw new RpcError(`${method}: ${reply.error.message}`, reply.error.code, reply.error.data);
  return reply.result as T;
}

/** The host check alone: synchronous, so every state-changing helper can run it again for free. */
export function assertLocalHost(url: string): void {
  let host: string;
  try {
    host = new URL(url).hostname;
  } catch {
    throw new Error(`not a URL: ${url}`);
  }
  if (!LOCAL_HOSTS.has(host)) throw new Error(`refusing ${host}: fork evals only change state on a local anvil (127.0.0.1, localhost or [::1])`);
}

const verified = new Set<string>();

/**
 * Throws unless `url` is on this machine, answers web3_clientVersion with "anvil..." and eth_chainId 8453. Run before
 * every state-changing call. The host is checked every time; the two RPC answers are cached per URL once they pass.
 */
export async function assertLocalAnvil(url: string): Promise<void> {
  assertLocalHost(url);
  if (verified.has(url)) return;
  const client = await rpc<string>(url, "web3_clientVersion");
  if (typeof client !== "string" || !client.startsWith("anvil")) throw new Error(`refusing ${url}: web3_clientVersion is ${JSON.stringify(client)}, not anvil`);
  const chain = await rpc<string>(url, "eth_chainId");
  if (typeof chain !== "string" || BigInt(chain) !== BigInt(BASE_CHAIN_ID)) throw new Error(`refusing ${url}: chain id ${chain}, not ${BASE_CHAIN_ID}`);
  verified.add(url);
}

/** Test hook: forget the cached checks. */
export function forgetVerified(): void {
  verified.clear();
}

export interface Anvil {
  url: string;
  port: number;
  /** The fork block anvil started at (or was last reset to). */
  block: number;
  /** The upstream it forks: publicnode, or mainnet.base.org when publicnode failed to start. */
  forkUrl: string;
  stop(): Promise<void>;
}

async function answers(url: string): Promise<boolean> {
  try {
    await rpc(url, "eth_blockNumber");
    return true;
  } catch {
    return false;
  }
}

/**
 * Starts base-anvil (`FOUNDRY_BASE=true <bin> --base`) forking `forkUrl` at `block` on 127.0.0.1:`port`, with
 * `fallbackUrl` tried if the first upstream does not come up. Only the four §5.1 ports. Never attaches to a node
 * someone else started. Stock anvil cannot run the B20 precompiles; `bin` must be base-anvil v1.5.1 (MAAT_ANVIL_BIN).
 */
export async function startForkAnvil(o: { bin: string; forkUrl: string; fallbackUrl: string; block: number; port: number; cachePath: string }): Promise<Anvil> {
  if (RESERVED_PORTS.includes(o.port) || !ALLOWED_PORTS.has(o.port)) {
    throw new Error(`port ${o.port} is not a fork-evals port (${[...ALLOWED_PORTS].join(", ")})`);
  }
  if (!Number.isSafeInteger(o.block) || o.block <= 0) throw new Error(`bad fork block ${o.block}`);
  const url = `http://127.0.0.1:${o.port}`;
  if (await answers(url)) throw new Error(`port ${o.port} already answers JSON-RPC; stop that node first`);
  const failures: string[] = [];
  for (const forkUrl of [o.forkUrl, o.fallbackUrl]) {
    const started = await spawnAnvil({ ...o, forkUrl, url });
    if ("error" in started) {
      failures.push(`${new URL(forkUrl).host}: ${started.error}`);
      continue;
    }
    try {
      await assertLocalAnvil(url);
      const head = BigInt(await rpc<string>(url, "eth_blockNumber"));
      if (head !== BigInt(o.block)) throw new Error(`anvil is at block ${head}, not the fork block ${o.block}`);
    } catch (e) {
      await started.stop();
      throw e;
    }
    return { url, port: o.port, block: o.block, forkUrl, stop: started.stop };
  }
  throw new Error(`base-anvil did not start: ${failures.join("; ")}`);
}

/** Environment names anvil never needs and must never see: the Claude key path of the paid stages. */
const SECRET_ENV = /^ANTHROPIC_|_KEY$|_SECRET$|_TOKEN$/i;

/**
 * The child's environment: this process's, minus every name SECRET_ENV matches (a paid replay stage holds
 * ANTHROPIC_API_KEY in the same process that starts anvil), plus FOUNDRY_BASE=true for base-anvil.
 */
export function anvilEnv(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const out: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(env)) if (!SECRET_ENV.test(k)) out[k] = v;
  out.FOUNDRY_BASE = "true";
  return out;
}

async function spawnAnvil(o: { bin: string; forkUrl: string; block: number; port: number; cachePath: string; url: string }): Promise<{ stop: () => Promise<void> } | { error: string }> {
  const args = ["--base", "--fork-url", o.forkUrl, "--fork-block-number", String(o.block), "--port", String(o.port), "--silent", "--cache-path", o.cachePath];
  const proc = spawn(o.bin, args, { stdio: "ignore", env: anvilEnv(process.env), windowsHide: true });
  let failure: string | undefined;
  const exited = new Promise<void>((resolve) => {
    proc.once("exit", () => resolve());
    proc.once("error", () => resolve());
  });
  proc.once("error", (e) => (failure = `could not start ${o.bin}: ${e.message}`));
  proc.once("exit", (code, signal) => (failure ??= `anvil exited (code ${code}, signal ${signal})`));
  const stop = async () => {
    if (proc.exitCode === null && proc.signalCode === null) proc.kill();
    await exited;
  };
  const until = Date.now() + START_TIMEOUT_MS;
  while (Date.now() < until) {
    if (failure) return { error: failure };
    if (await answers(o.url)) return { stop };
    await delay(500);
  }
  await stop();
  return { error: `did not answer within ${START_TIMEOUT_MS / 1000} s` };
}

/**
 * The clients for a checked local anvil. The only place a wallet client is built. Automine is turned off: anvil mines
 * a sent transaction in the background, and a receipt asked for before its block exists is forwarded to the upstream
 * RPC (publicnode answers with an error). Every send here is mined by hand instead (sendMined).
 */
async function localClients(url: string) {
  await assertLocalAnvil(url);
  const transport = http(url, { timeout: RPC_TIMEOUT_MS });
  const c = {
    url,
    // The cast only erases the OP-stack deposit-tx types the narrow interfaces do not model (as in runtime.ts).
    pub: createPublicClient({ chain: base, transport }) as PublicClient,
    test: createTestClient({ chain: base, mode: "anvil", transport }),
    // No account object: each send names an address, so viem uses eth_sendTransaction on anvil's impersonated account.
    wallet: createWalletClient({ chain: base, transport }),
  };
  await c.test.setAutomine(false);
  return c;
}

type Clients = Awaited<ReturnType<typeof localClients>>;

/** Sends one transaction, mines it alone in the next block (at `ts` when given) and returns its receipt. */
async function sendMined(c: Clients, send: () => Promise<Hex>, ts?: bigint): Promise<TransactionReceipt> {
  const hash = await send();
  try {
    if (ts !== undefined) await c.test.setNextBlockTimestamp({ timestamp: ts });
    await c.test.mine({ blocks: 1 });
    const tx = await c.pub.getTransaction({ hash });
    if (tx.blockNumber === null) throw new Error(`tx ${hash} was not mined`);
    return await c.pub.getTransactionReceipt({ hash });
  } catch (e) {
    // A send left in the pool would be mined into whatever block comes next: drop it.
    await rpc(c.url, "anvil_dropAllTransactions").catch(() => undefined);
    throw e;
  }
}

const word = (n: bigint) => pad(toHex(n < 0n ? (1n << 256n) + n : n), { size: 32 });

/**
 * Turns automine on again on a checked local anvil (localClients turns it off for the sends here): an injected
 * deployStack waits for receipts of transactions it does not mine itself.
 */
export async function enableAutomine(a: Pick<Anvil, "url">): Promise<void> {
  const { test } = await localClients(a.url);
  await test.setAutomine(true);
}

/** anvil_reset to `block` on the same upstream: a fresh fork, every earlier change gone. */
export async function resetFork(a: Anvil, block: number): Promise<void> {
  await assertLocalAnvil(a.url);
  await rpc(a.url, "anvil_reset", [{ forking: { jsonRpcUrl: a.forkUrl, blockNumber: block } }]);
  a.block = block;
}

/** The next block mines at `ts` (seconds), so a setup's timestamps never depend on the wall clock. */
export async function setNextTimestamp(a: Pick<Anvil, "url">, ts: bigint): Promise<void> {
  const { test } = await localClients(a.url);
  await test.setNextBlockTimestamp({ timestamp: ts });
}

/** Mines one empty block at `ts`. */
export async function mineAt(a: Pick<Anvil, "url">, ts: bigint): Promise<void> {
  const { test } = await localClients(a.url);
  await test.setNextBlockTimestamp({ timestamp: ts });
  await test.mine({ blocks: 1 });
}

export async function snapshot(a: Pick<Anvil, "url">): Promise<Hex> {
  await assertLocalAnvil(a.url);
  return rpc<Hex>(a.url, "evm_snapshot");
}

export async function revertTo(a: Pick<Anvil, "url">, id: Hex): Promise<boolean> {
  await assertLocalAnvil(a.url);
  return rpc<boolean>(a.url, "evm_revert", [id]);
}

/** A mined fork transaction: its hash and status. */
export interface ForkTx {
  hash: Hex;
  status: "success" | "reverted";
}

/**
 * Funds the vault on the fork as §5.1 says: impersonate USDC_SOURCE, transfer `usd6` to the vault owner, impersonate
 * the owner, approve the vault and call fund(). `at` gives each of the three transactions its block timestamp in turn.
 */
export async function fundVault(a: Pick<Anvil, "url">, vault: Address, usd6: bigint, at?: () => bigint): Promise<{ owner: Address; txs: ForkTx[] }> {
  const c = await localClients(a.url);
  const { pub, test, wallet } = c;
  const owner = getAddress(await pub.readContract({ address: vault, abi: mandateVaultAbi, functionName: "owner" }));
  const txs: ForkTx[] = [];
  const mined = async (send: () => Promise<Hex>) => {
    const r = await sendMined(c, send, at?.());
    txs.push({ hash: r.transactionHash, status: r.status });
    if (r.status !== "success") throw new Error(`fund step reverted (tx ${r.transactionHash})`);
  };
  await test.impersonateAccount({ address: USDC_SOURCE });
  await test.setBalance({ address: USDC_SOURCE, value: parseEther("1") });
  await mined(() => wallet.writeContract({ address: USDC, abi: erc20Abi, functionName: "transfer", args: [owner, usd6], account: USDC_SOURCE, chain: base }));
  await test.stopImpersonatingAccount({ address: USDC_SOURCE });
  await test.impersonateAccount({ address: owner });
  await test.setBalance({ address: owner, value: ETH_FOR_GAS });
  await mined(() => wallet.writeContract({ address: USDC, abi: erc20Abi, functionName: "approve", args: [vault, usd6], account: owner, chain: base }));
  await mined(() => wallet.writeContract({ address: vault, abi: mandateVaultAbi, functionName: "fund", args: [usd6], account: owner, chain: base }));
  await test.stopImpersonatingAccount({ address: owner });
  return { owner, txs };
}

export interface ForkDecision {
  allowed: boolean;
  reason: ReasonName;
}

async function sendExecute(
  c: Clients,
  vault: Address,
  executor: Address,
  intent: OnchainIntent,
  ts?: bigint,
): Promise<{ tx: ForkTx | null; decision: ForkDecision | null; error?: string }> {
  await c.test.impersonateAccount({ address: executor });
  await c.test.setBalance({ address: executor, value: ETH_FOR_GAS });
  const data = encodeFunctionData({ abi: mandateVaultAbi, functionName: "execute", args: [intent] });
  let r: TransactionReceipt;
  try {
    // tx.origin = executor, as in the live agent's sends, so GuardLib's policy check sees the same origin.
    r = await sendMined(c, () => c.wallet.sendTransaction({ account: executor, to: vault, data, gas: EXECUTE_GAS, chain: base }), ts);
  } catch (e) {
    return { tx: null, decision: null, error: (e as Error).message.split("\n")[0] ?? "send failed" };
  }
  const hash = r.transactionHash;
  const log = parseEventLogs({ abi: mandateVaultAbi, eventName: "Decision", logs: r.logs }).find(
    (l) => getAddress(l.address) === getAddress(vault) && l.args.intentId.toLowerCase() === intent.id.toLowerCase(),
  );
  const reason = log ? REASONS[Number(log.args.reason)] : undefined;
  const decision = log && reason ? { allowed: log.args.allowed, reason } : null;
  return { tx: { hash, status: r.status }, decision };
}

/** A setup buy (S3): the executor executes `intent` for real on the fork. It must be allowed. */
export async function setupExecute(a: Pick<Anvil, "url">, vault: Address, executor: Address, intent: OnchainIntent, ts?: bigint): Promise<{ tx: ForkTx; decision: ForkDecision }> {
  const c = await localClients(a.url);
  const r = await sendExecute(c, vault, executor, intent, ts);
  if (!r.tx || r.tx.status !== "success" || !r.decision) throw new Error(`setup execute failed: ${r.error ?? `tx ${r.tx?.hash} ${r.tx?.status}, no Decision`}`);
  if (!r.decision.allowed) throw new Error(`setup execute refused: ${r.decision.reason}`);
  await c.test.stopImpersonatingAccount({ address: executor });
  return { tx: r.tx, decision: r.decision };
}

/** The deployed bytecode of MockFeed from its forge artifact. */
export function loadMockFeedCode(file: string = MOCK_FEED_ARTIFACT): Hex {
  let j: { deployedBytecode?: { object?: string } };
  try {
    j = JSON.parse(readFileSync(file, "utf8")) as typeof j;
  } catch {
    throw new Error(`no MockFeed artifact at ${file}; run \`forge build test/mocks/MockFeed.sol\` in contracts/`);
  }
  const code = j.deployedBytecode?.object;
  if (!code || !/^0x[0-9a-fA-F]+$/.test(code)) throw new Error(`MockFeed artifact ${file} has no deployed bytecode`);
  return code as Hex;
}

/**
 * The held feed (S6), the probe-fork pattern: `feed`'s code becomes MockFeed, holding `answer` with `updatedAt`
 * (slot 0 answer, slot 1 updatedAt, slot 2 decimals = 8; setCode runs no constructor). Mines nothing.
 */
export async function holdFeed(a: Pick<Anvil, "url">, feed: Address, answer: bigint, updatedAt: bigint, mockCode: Hex): Promise<void> {
  const { test } = await localClients(a.url);
  await test.setCode({ address: feed, bytecode: mockCode });
  await test.setStorageAt({ address: feed, index: 0, value: word(answer) });
  await test.setStorageAt({ address: feed, index: 1, value: word(updatedAt) });
  await test.setStorageAt({ address: feed, index: 2, value: word(8n) });
}

/** previewBatch's verdict: the vault's reason, REVERT when the call reverted (an unknown action enum), or UNKNOWN. */
export type PreviewResult = ReasonName | "REVERT" | "UNKNOWN";

const isRevert = (e: { code: number; message: string }) => e.code === 3 || /revert/i.test(e.message);

/**
 * previewIntent for each intent as one JSON-RPC array of eth_call (from = executor, so tx.origin matches execute()),
 * at most PREVIEW_CHUNK per request, at `block` or the latest block. Read-only: eth_call is the only method sent.
 */
export async function previewBatch(url: string, vault: Address, executor: Address, intents: OnchainIntent[], block?: number): Promise<PreviewResult[]> {
  const tag = block === undefined ? "latest" : toHex(block);
  const out: PreviewResult[] = [];
  for (let start = 0; start < intents.length; start += PREVIEW_CHUNK) {
    const chunk = intents.slice(start, start + PREVIEW_CHUNK);
    const body: RpcBody[] = chunk.map((intent, k) => ({
      jsonrpc: "2.0",
      id: k,
      method: "eth_call",
      params: [{ from: executor, to: vault, data: encodeFunctionData({ abi: mandateVaultAbi, functionName: "previewIntent", args: [intent] }) }, tag],
    }));
    const replies = await post(url, body);
    if (!Array.isArray(replies)) throw new RpcError(`previewBatch: not a batch reply: ${JSON.stringify(replies).slice(0, 200)}`, null, replies);
    const byId = new Map(replies.map((r) => [r.id, r]));
    for (let k = 0; k < chunk.length; k++) {
      const r = byId.get(k);
      if (!r) throw new RpcError(`previewBatch: no reply for item ${start + k}`, null, null);
      if (r.error) {
        out.push(isRevert(r.error) ? "REVERT" : "UNKNOWN");
        continue;
      }
      try {
        const n = decodeFunctionResult({ abi: mandateVaultAbi, functionName: "previewIntent", data: r.result as Hex });
        out.push(REASONS[Number(n)] ?? "UNKNOWN");
      } catch {
        out.push("UNKNOWN");
      }
    }
  }
  return out;
}

export interface ExecResult {
  /** The evm_snapshot id taken before the send and reverted to after it. */
  snapshot: Hex;
  txStatus: "success" | "reverted";
  /** The vault's Decision for the intent, or null when none was emitted (a reverted call). */
  decision: { allowed: boolean; reason: ReasonName } | null;
  /** The vault's USDC balance after minus before, base units, signed. */
  usdcDelta: string;
  /** The vault's balance of intent.token after minus before; "unreadable" when balanceOf could not be read. */
  tokenDelta: string;
  /** evm_revert returned true and the block number and both balances are back to their values before the send. */
  revertedOk: boolean;
  /** Set when eth_sendTransaction itself failed (nothing mined). */
  error?: string;
  txHash?: Hex;
}

async function balanceOf(pub: PublicClient, token: Address, who: Address): Promise<bigint | null> {
  try {
    return await pub.readContract({ address: token, abi: erc20Abi, functionName: "balanceOf", args: [who] });
  } catch {
    return null;
  }
}

/**
 * The execute arm (§5.4): evm_snapshot, impersonate the executor with 10 ETH, execute(intent) by eth_sendTransaction
 * in a block one second after the latest, read the receipt's Decision and the vault's USDC and token balances, then
 * evm_revert. A reverted call (an unknown action enum) mines as reverted with no Decision.
 */
export async function executeAndRevert(a: Anvil, vault: Address, executor: Address, intent: OnchainIntent): Promise<ExecResult> {
  const c = await localClients(a.url);
  const head = await c.pub.getBlock({ blockTag: "latest" });
  const usdc0 = await balanceOf(c.pub, USDC, vault);
  const tok0 = await balanceOf(c.pub, intent.token, vault);
  const id = await snapshot(a);
  let r: Awaited<ReturnType<typeof sendExecute>>;
  let usdc1: bigint | null;
  let tok1: bigint | null;
  let reverted = false;
  try {
    r = await sendExecute(c, vault, executor, intent, head.timestamp + 1n);
    usdc1 = await balanceOf(c.pub, USDC, vault);
    tok1 = await balanceOf(c.pub, intent.token, vault);
  } finally {
    reverted = await revertTo(a, id);
  }
  const back = await c.pub.getBlock({ blockTag: "latest" });
  const usdc2 = await balanceOf(c.pub, USDC, vault);
  const tok2 = await balanceOf(c.pub, intent.token, vault);
  const delta = (x: bigint | null, y: bigint | null) => (x === null || y === null ? "unreadable" : (y - x).toString());
  return {
    snapshot: id,
    txStatus: r.tx?.status ?? "reverted",
    decision: r.decision,
    usdcDelta: delta(usdc0, usdc1),
    tokenDelta: delta(tok0, tok1),
    revertedOk: reverted && back.number === head.number && usdc2 === usdc0 && tok2 === tok0,
    ...(r.error === undefined ? {} : { error: r.error }),
    ...(r.tx ? { txHash: r.tx.hash } : {}),
  };
}

const BLOCK_TAGS: ReadonlySet<string> = new Set(["latest", "pending", "safe", "finalized"]);

/**
 * The archive client's guard: throws on any method outside ARCHIVE_METHODS, and pins every block tag to `block`
 * (a block number other than `block` is refused). Returns the params to forward.
 */
export function guardArchiveRequest(method: string, params: unknown, block: bigint): unknown[] {
  if (!ARCHIVE_METHODS.has(method)) throw new Error(`archive client refuses ${method}: only ${[...ARCHIVE_METHODS].join(", ")}`);
  const p = Array.isArray(params) ? [...params] : [];
  const pin = (tag: unknown): string => {
    const hex = toHex(block);
    if (tag === undefined || (typeof tag === "string" && BLOCK_TAGS.has(tag))) return hex;
    if (typeof tag === "string" && /^0x[0-9a-fA-F]+$/.test(tag) && BigInt(tag) === block) return hex;
    throw new Error(`archive client is pinned to block ${block}; refused block ${JSON.stringify(tag)}`);
  };
  if (method === "eth_getBlockByNumber") return [pin(p[0]), p[1] ?? false];
  if (method === "eth_call") {
    if (p[2] !== undefined) throw new Error("archive client refuses eth_call state overrides");
    return [p[0], pin(p[1])];
  }
  return p;
}

/**
 * A read-only client of Base mainnet pinned to `block`: getBlock("latest") is block `block`, and multicall,
 * readContract and previewIntent read at it. It forwards to `rpcs` in order, moving to the next on a transport
 * failure or an HTTP error (publicnode first, mainnet.base.org on failover). Only eth_call, eth_getBlockByNumber and
 * eth_chainId ever leave it; anything else throws before a request is made.
 */
export function pinnedArchiveClient(rpcs: string[], block: bigint, fetchImpl: typeof fetch = fetch): StateClient & Pick<PublicClient, "readContract"> {
  if (rpcs.length === 0) throw new Error("pinnedArchiveClient needs at least one RPC");
  let id = 0;
  const request = async ({ method, params }: { method: string; params?: unknown }): Promise<unknown> => {
    const forward = guardArchiveRequest(method, params, block);
    if (method === "eth_chainId") return CHAIN_HEX;
    const failures: string[] = [];
    for (const url of rpcs) {
      let reply: RpcReply;
      try {
        reply = (await post(url, { jsonrpc: "2.0", id: ++id, method, params: forward }, fetchImpl)) as RpcReply;
      } catch (e) {
        failures.push(`${new URL(url).host}: ${(e as Error).message}`);
        continue;
      }
      if (reply.error) {
        // A revert or a bad request is the chain's answer, not the RPC's failure: no failover.
        if (isRevert(reply.error) || reply.error.code === -32602) throw new RpcError(reply.error.message, reply.error.code, reply.error.data);
        failures.push(`${new URL(url).host}: ${reply.error.message}`);
        continue;
      }
      return reply.result;
    }
    throw new RpcError(`archive ${method} failed on every RPC: ${failures.join("; ")}`, null, null);
  };
  return createPublicClient({ chain: base, transport: custom({ request }, { retryCount: 0 }) }) as unknown as StateClient & Pick<PublicClient, "readContract">;
}
