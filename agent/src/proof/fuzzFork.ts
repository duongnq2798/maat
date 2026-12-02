// The fork side of the differential fuzz (WOW plan T2; the pure part is fuzz.mjs): base-anvil on port 8575 only, the
// contexts (vault states built on the fork from one pinned Base mainnet block), and the read of each context's state
// with the oracle's extras. Fork dry-run, not a live Decision.
//
// No mainnet transaction is possible from here: there is no key anywhere in this path. Every change of state goes to a
// local anvil after fork.ts's assertLocalAnvil (local host, client "anvil", chain 8453): funding and setup trades
// through fork.ts's own helpers (impersonated accounts on anvil), the held feeds through holdFeed, and the few direct
// storage edits through setStorage below, each slot checked against the vault's own views before the first edit.
import { spawn } from "node:child_process";
import { openSync } from "node:fs";
import { constants as osConstants, setPriority } from "node:os";
import { setTimeout as delay } from "node:timers/promises";
import { createPublicClient, encodeAbiParameters, getAddress, http, keccak256, pad, toBytes, toHex, zeroAddress, type Address, type Hex, type PublicClient } from "viem";
import { base } from "viem/chains";
import { aggregatorV3Abi, mandateVaultAbi } from "../abi/index.js";
import { addressOf, type TokenSymbol } from "../addresses.js";
import { readVaultState, type VaultState } from "../chain/state.js";
import { actionId, type OnchainIntent } from "../types.js";
import { anvilEnv, assertLocalAnvil, fundVault, holdFeed, mineAt, revertTo, setupExecute, snapshot, type Anvil } from "./fork.js";
import { decodeBig, encodeBig, premiumBps, type OracleState } from "./oracle.mjs";
import { readOracleExtras } from "./scenes.js";

/** The fuzz's one anvil port. 8571-8574 belong to the fork evals; 8547, 8551 and 8563 to other local nodes. */
export const FUZZ_PORT = 8575;
export const LIVE_VAULT: Address = getAddress("0x3f956072d18ddd20d5efb74e9ccabf8deade699b");
const START_TIMEOUT_MS = 120_000;
const RPC_TIMEOUT_MS = 180_000;

// ------------------------------------------------------------------ JSON-RPC

type RpcReply = { id: number; result?: unknown; error?: { code: number; message: string } };

async function rpc<T>(url: string, method: string, params: unknown[] = []): Promise<T> {
  const r = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    signal: AbortSignal.timeout(RPC_TIMEOUT_MS),
  });
  if (!r.ok) throw new Error(`${method}: HTTP ${r.status}`);
  const reply = (await r.json()) as RpcReply;
  if (reply.error) throw new Error(`${method}: ${reply.error.message}`);
  return reply.result as T;
}

async function answers(url: string): Promise<boolean> {
  try {
    await rpc(url, "eth_blockNumber");
    return true;
  } catch {
    return false;
  }
}

/** Lowers a process to below-normal priority (Windows BELOW_NORMAL_PRIORITY_CLASS), so the machine's other runs keep their speed. */
export function lowerPriority(pid = 0): void {
  try {
    setPriority(pid, osConstants.priority.PRIORITY_BELOW_NORMAL);
  } catch {
    // not fatal: the run is only slower for others
  }
}

export interface FuzzAnvil extends Anvil {
  pid: number | undefined;
}

/**
 * Starts base-anvil (`FOUNDRY_BASE=true <bin> --base`) forking `forkUrl` at `block` on 127.0.0.1:8575, `fallbackUrl`
 * if the first upstream does not come up, at below-normal priority. Refuses a port that already answers.
 */
export async function startFuzzAnvil(o: { bin: string; forkUrl: string; fallbackUrl: string; block: number; cachePath: string; port?: number; logFile?: string }): Promise<FuzzAnvil> {
  const port = o.port ?? FUZZ_PORT;
  if (port !== FUZZ_PORT) throw new Error(`port ${port} is not the fuzz port ${FUZZ_PORT}`);
  if (!Number.isSafeInteger(o.block) || o.block <= 0) throw new Error(`bad fork block ${o.block}`);
  const url = `http://127.0.0.1:${port}`;
  if (await answers(url)) throw new Error(`port ${port} already answers JSON-RPC; stop that node first`);
  const failures: string[] = [];
  for (const forkUrl of [o.forkUrl, o.fallbackUrl]) {
    // With a log file, anvil prints each method it serves there (for a run that stalls); without one it is silent.
    const args = ["--base", "--fork-url", forkUrl, "--fork-block-number", String(o.block), "--port", String(port), "--cache-path", o.cachePath, ...(o.logFile ? [] : ["--silent"])];
    const log = o.logFile ? openSync(o.logFile, "a") : "ignore";
    const proc = spawn(o.bin, args, { stdio: ["ignore", log, log], env: anvilEnv(process.env), windowsHide: true });
    if (proc.pid !== undefined) lowerPriority(proc.pid);
    let failure: string | undefined;
    const exited = new Promise<void>((resolve) => {
      proc.once("exit", () => resolve());
      proc.once("error", () => resolve());
    });
    proc.once("error", (e) => (failure = `could not start ${o.bin}: ${e.message}`));
    proc.once("exit", (code) => (failure ??= `anvil exited (code ${code})`));
    const stop = async () => {
      if (proc.exitCode === null && proc.signalCode === null) proc.kill();
      await exited;
    };
    const until = Date.now() + START_TIMEOUT_MS;
    let up = false;
    while (Date.now() < until && !failure) {
      if (await answers(url)) {
        up = true;
        break;
      }
      await delay(500);
    }
    if (!up) {
      await stop();
      failures.push(`${new URL(forkUrl).host}: ${failure ?? "did not answer in time"}`);
      continue;
    }
    try {
      await assertLocalAnvil(url);
      const head = BigInt(await rpc<string>(url, "eth_blockNumber"));
      if (head !== BigInt(o.block)) throw new Error(`anvil is at block ${head}, not the fork block ${o.block}`);
    } catch (e) {
      await stop();
      throw e;
    }
    return { url, port, block: o.block, forkUrl, stop, pid: proc.pid };
  }
  throw new Error(`base-anvil did not start: ${failures.join("; ")}`);
}

// ------------------------------------------------------------------ the vault's storage, checked before any edit

/**
 * MandateVault's storage slots the contexts edit, from the declaration order in contracts/src/MandateVault.sol
 * (immutables take none; executor and paused share slot 0; the Mandate struct fills slots 1-6). checkSlots proves each
 * against the vault's own views on the fork before the first edit, and every edit is read back the same way.
 */
export const VAULT_SLOTS = { executorAndPaused: 0n, lastMultiplier: 15n, multiplierChangedAt: 16n } as const;

export const mapSlot = (key: Address, slot: bigint): Hex => keccak256(encodeAbiParameters([{ type: "address" }, { type: "uint256" }], [key, slot]));

async function storageAt(url: string, address: Address, slot: Hex | bigint): Promise<bigint> {
  const at = typeof slot === "bigint" ? pad(toHex(slot), { size: 32 }) : slot;
  return BigInt(await rpc<Hex>(url, "eth_getStorageAt", [address, at, "latest"]));
}

/** anvil_setStorageAt on a checked local anvil. */
export async function setStorage(a: Pick<Anvil, "url">, address: Address, slot: Hex | bigint, value: bigint): Promise<void> {
  await assertLocalAnvil(a.url);
  const at = typeof slot === "bigint" ? pad(toHex(slot), { size: 32 }) : slot;
  await rpc(a.url, "anvil_setStorageAt", [address, at, pad(toHex(value), { size: 32 })]);
}

/** A value no real multiplier or timestamp holds: what checkSlots writes to prove a slot, then takes back. */
const SENTINEL = 0x5e7_1e1_5e7n;

/**
 * Throws unless VAULT_SLOTS match the vault's views at the latest block: slot 0 holds executor() in its low 20 bytes and
 * paused() in the next byte; and for each listed token, the lastMultiplier and multiplierChangedAt mapping slots hold
 * what the views return, a sentinel written there is what the views then return, and the old value is put back.
 */
export async function checkSlots(a: Pick<Anvil, "url">, client: PublicClient, vault: Address, tokens: readonly Address[]): Promise<void> {
  const raw = await storageAt(a.url, vault, VAULT_SLOTS.executorAndPaused);
  const executor = getAddress(await client.readContract({ address: vault, abi: mandateVaultAbi, functionName: "executor" }));
  const paused = await client.readContract({ address: vault, abi: mandateVaultAbi, functionName: "paused" });
  const mask = (1n << 160n) - 1n;
  if (getAddress(pad(toHex(raw & mask), { size: 20 })) !== executor || ((raw >> 160n) & 0xffn) !== (paused ? 1n : 0n)) {
    throw new Error("slot 0 of the vault is not executor and paused: the storage layout differs from fuzzFork.ts VAULT_SLOTS");
  }
  for (const t of tokens) {
    for (const name of ["lastMultiplier", "multiplierChangedAt"] as const) {
      const view = () => client.readContract({ address: vault, abi: mandateVaultAbi, functionName: name, args: [t] });
      const slot = mapSlot(t, VAULT_SLOTS[name]);
      const before = await view();
      if ((await storageAt(a.url, vault, slot)) !== before) throw new Error(`${name}(${t}) is not at its mapping slot`);
      await setStorage(a, vault, slot, SENTINEL);
      const seen = await view();
      await setStorage(a, vault, slot, before);
      if (seen !== SENTINEL || (await view()) !== before) throw new Error(`${name}(${t}) does not read its mapping slot`);
    }
  }
}

// ------------------------------------------------------------------ contexts

export type FeedAnswer = "keep" | "zero" | "negative" | "one" | "twap" | { premium: "inside" | "outside"; side: "below" | "above" };
export type FeedTime = "keep" | "now" | "maxStaleness" | "maxStaleness+1" | "future" | "zero";
export interface FeedEdit {
  symbol: TokenSymbol;
  answer: FeedAnswer;
  updatedAt: FeedTime;
}

export type Step =
  | { op: "fund"; usd6: bigint }
  | { op: "buy"; symbol: TokenSymbol; usd6: bigint }
  | { op: "supply"; symbol: TokenSymbol; shareBps: bigint }
  | { op: "feeds"; edits: FeedEdit[] }
  | { op: "cooldown"; symbol: TokenSymbol; edge: "ends" | "one-second-left" }
  | { op: "multiplier-mismatch"; symbol: TokenSymbol }
  | { op: "pause" };

export interface ContextDef {
  id: string;
  label: string;
  /** The instant the context's first block is mined at (ISO, UTC), or "fork+1" for one second after the fork block. */
  at: string;
  steps: readonly Step[];
}

/** Tue 1 Dec 2026 10:00 New York time: a regular session. */
export const OPEN = "2026-12-01T15:00:00Z";
/** Sat 5 Dec 2026 11:00 New York time: a weekend. */
export const WEEKEND = "2026-12-05T16:00:00Z";
const USD = 1_000_000n;
const fund = (dollars: bigint): Step => ({ op: "fund", usd6: dollars * USD });
const held = (symbol: TokenSymbol, answer: FeedAnswer, updatedAt: FeedTime): FeedEdit => ({ symbol, answer, updatedAt });

/**
 * The sixteen contexts of the run, in order. Each starts from the same fork block. "Real" means the vault's own
 * balances at that block; every other change is listed in its steps and recorded, with its values, in the results.
 */
export const CONTEXTS: readonly ContextDef[] = [
  { id: "open-real", label: "Regular session, the vault's real balances", at: OPEN, steps: [] },
  { id: "closed-evening", label: "Market closed (Monday evening), real balances", at: "fork+1", steps: [] },
  { id: "closed-weekend", label: "Market closed (Saturday), real balances", at: WEEKEND, steps: [] },
  { id: "open-funded", label: "Regular session, $1,000 funded on the fork", at: OPEN, steps: [fund(1000n)] },
  { id: "open-small", label: "Regular session, $10 funded: the weight cap binds before the size caps", at: OPEN, steps: [fund(10n)] },
  {
    id: "open-spent",
    label: "Regular session, $300 funded, then $90 bought on the fork: $10 of the day's cap left",
    at: OPEN,
    steps: [fund(300n), { op: "buy", symbol: "NVDAc", usd6: 50n * USD }, { op: "buy", symbol: "GOOGLc", usd6: 40n * USD }],
  },
  {
    id: "feeds-fresh-edge",
    label: "Every feed exactly maxStaleness old (still fresh), $1,000 funded",
    at: OPEN,
    steps: [fund(1000n), { op: "feeds", edits: [held("NVDAc", "keep", "maxStaleness"), held("GOOGLc", "keep", "maxStaleness"), held("AAPLc", "keep", "maxStaleness")] }],
  },
  {
    id: "feeds-stale-edge",
    label: "Every feed one second past maxStaleness (stale), $1,000 funded",
    at: OPEN,
    steps: [fund(1000n), { op: "feeds", edits: [held("NVDAc", "keep", "maxStaleness+1"), held("GOOGLc", "keep", "maxStaleness+1"), held("AAPLc", "keep", "maxStaleness+1")] }],
  },
  {
    id: "feeds-mixed-edge",
    label: "NVDAc's feed at the staleness edge, GOOGLc's one second past it, $10 funded",
    at: OPEN,
    steps: [fund(10n), { op: "feeds", edits: [held("NVDAc", "keep", "maxStaleness"), held("GOOGLc", "keep", "maxStaleness+1")] }],
  },
  {
    id: "premium-below-edge",
    label: "Feeds below the pool price: NVDAc at the premium cap, GOOGLc one unit past it, AAPLc equal; $1,000 funded",
    at: OPEN,
    steps: [
      fund(1000n),
      {
        op: "feeds",
        edits: [held("NVDAc", { premium: "inside", side: "below" }, "now"), held("GOOGLc", { premium: "outside", side: "below" }, "now"), held("AAPLc", "twap", "now")],
      },
    ],
  },
  {
    id: "premium-above-edge",
    label: "Feeds above the pool price: NVDAc one unit past the premium cap, GOOGLc at it, AAPLc at the cap below; $1,000 funded",
    at: OPEN,
    steps: [
      fund(1000n),
      {
        op: "feeds",
        edits: [
          held("NVDAc", { premium: "outside", side: "above" }, "now"),
          held("GOOGLc", { premium: "inside", side: "above" }, "now"),
          held("AAPLc", { premium: "inside", side: "below" }, "now"),
        ],
      },
    ],
  },
  {
    id: "bad-feeds",
    label: "Unusable feed answers: NVDAc 0, GOOGLc negative, AAPLc updated in the future; $1,000 funded",
    at: OPEN,
    steps: [fund(1000n), { op: "feeds", edits: [held("NVDAc", "zero", "now"), held("GOOGLc", "negative", "now"), held("AAPLc", "keep", "future")] }],
  },
  {
    id: "bad-feeds-2",
    label: "NVDAc's feed updated at time 0, GOOGLc's this second, AAPLc's answer 1 (a huge premium); $1,000 funded",
    at: OPEN,
    steps: [fund(1000n), { op: "feeds", edits: [held("NVDAc", "keep", "zero"), held("GOOGLc", "keep", "now"), held("AAPLc", "one", "now")] }],
  },
  {
    id: "multiplier-edge",
    label: "NVDAc's multiplier cooldown just over, GOOGLc's one second left, AAPLc's multiplier changed unsynced; $1,000 funded",
    at: OPEN,
    steps: [fund(1000n), { op: "cooldown", symbol: "NVDAc", edge: "ends" }, { op: "cooldown", symbol: "GOOGLc", edge: "one-second-left" }, { op: "multiplier-mismatch", symbol: "AAPLc" }],
  },
  { id: "paused", label: "Vault paused by its owner, $1,000 funded", at: OPEN, steps: [fund(1000n), { op: "pause" }] },
  {
    id: "credit-supplied",
    label: "$300 funded, $50 of NVDAc bought, then half of the NVDAc held supplied as collateral",
    at: OPEN,
    steps: [fund(300n), { op: "buy", symbol: "NVDAc", usd6: 50n * USD }, { op: "supply", symbol: "NVDAc", shareBps: 5_000n }],
  },
];

export interface FuzzFork {
  anvil: FuzzAnvil;
  client: PublicClient;
  vault: Address;
  forkBlock: number;
  forkTimestamp: bigint;
  /** The evm_snapshot of the fork block; renewed after each revert (anvil spends a snapshot id on revert). */
  base: Hex;
}

/** The public client of a fork, a snapshot of its fork block, and the storage-layout check. */
export async function openFuzzFork(anvil: FuzzAnvil, vault: Address = LIVE_VAULT): Promise<FuzzFork> {
  await assertLocalAnvil(anvil.url);
  const client = createPublicClient({ chain: base, transport: http(anvil.url, { timeout: RPC_TIMEOUT_MS }) }) as PublicClient;
  const head = await client.getBlock({ blockTag: "latest" });
  if (head.number !== BigInt(anvil.block)) throw new Error(`anvil is at ${head.number}, not its fork block ${anvil.block}`);
  const tokens = await client.readContract({ address: vault, abi: mandateVaultAbi, functionName: "tokens" });
  await checkSlots(anvil, client, vault, tokens);
  return { anvil, client, vault, forkBlock: anvil.block, forkTimestamp: head.timestamp, base: await snapshot(anvil) };
}

/** A step as applied on the fork, with the values it set (bigints as decimal strings). */
export type AppliedStep = Record<string, unknown> & { op: string };

export interface BuiltContext {
  id: string;
  label: string;
  at: string;
  block: number;
  timestamp: number;
  setup: AppliedStep[];
  /** encodeBig of the state the oracle reads (readVaultState plus readOracleExtras at the context's block). */
  stateJson: string;
  state: OracleState;
  executor: Address;
}

const instant = (at: string, forkTs: bigint): bigint => {
  if (at === "fork+1") return forkTs + 1n;
  const ms = Date.parse(at);
  if (!Number.isFinite(ms) || ms % 1000 !== 0) throw new Error(`bad instant ${at}`);
  return BigInt(ms / 1000);
};

const setupIntent = (ctx: string, i: number, action: "BUY" | "SUPPLY", symbol: TokenSymbol, amount: bigint): OnchainIntent => ({
  id: keccak256(toBytes(`fuzz:setup:${ctx}:${i}`)),
  action: actionId(action),
  token: addressOf(symbol),
  amount,
  minOut: 0n,
  payee: zeroAddress,
  rationaleHash: keccak256(toBytes(`fuzz setup: ${ctx} step ${i}, ${action} ${symbol} ${amount}`)),
});

const tokenState = (s: VaultState, symbol: TokenSymbol) => {
  const t = s.tokens.find((x) => getAddress(x.address) === getAddress(addressOf(symbol)));
  if (!t) throw new Error(`${symbol} is not listed by the vault`);
  return t;
};

/** The feed answer for a premium edge: inside = the farthest answer on `side` whose premium is <= max; outside = one unit past it. */
export function premiumEdgeAnswer(twap: bigint, maxBps: bigint, side: "below" | "above", where: "inside" | "outside"): bigint {
  const ok = (a: bigint) => premiumBps(twap, a) <= maxBps;
  if (side === "below") {
    // premium grows as the answer falls: the smallest answer in [1, twap] still inside
    let lo = 1n;
    let hi = twap;
    while (lo < hi) {
      const mid = (lo + hi) / 2n;
      if (ok(mid)) hi = mid;
      else lo = mid + 1n;
    }
    return where === "inside" ? lo : lo - 1n;
  }
  // premium grows as the answer rises: the largest answer in [twap, 2 twap] still inside
  let lo = twap;
  let hi = 2n * twap;
  while (lo < hi) {
    const mid = (lo + hi + 1n) / 2n;
    if (ok(mid)) lo = mid;
    else hi = mid - 1n;
  }
  return where === "inside" ? lo : lo + 1n;
}

/**
 * Builds one context: reverts to the fork block, mines a block at the context's instant, runs its transactions
 * (funding, setup trades, a supply) one block a second, applies its edits (held feeds, multiplier storage, the pause)
 * timed to the next second, mines that block and reads the state there. Each edit is read back from the state; a
 * setup trade that the vault refuses fails the context.
 */
export async function buildContext(f: FuzzFork, def: ContextDef, mockFeedCode?: Hex, log: (s: string) => void = () => {}): Promise<BuiltContext> {
  const { anvil, client, vault } = f;
  const t0 = Date.now();
  const say = (s: string) => log(`  ${def.id} +${((Date.now() - t0) / 1000).toFixed(1)} s: ${s}`);
  await revertTo(anvil, f.base);
  f.base = await snapshot(anvil);
  let ts = instant(def.at, f.forkTimestamp);
  if (ts <= f.forkTimestamp) throw new Error(`${def.id}: ${def.at} is not after the fork block's time`);
  await mineAt(anvil, ts);
  const executor = getAddress(await client.readContract({ address: vault, abi: mandateVaultAbi, functionName: "executor" }));
  const next = () => (ts += 1n);
  const applied: AppliedStep[] = [];
  const edits: Step[] = [];
  for (const [i, step] of def.steps.entries()) {
    say(step.op);
    if (step.op === "fund") {
      const stamps: string[] = [];
      const r = await fundVault(anvil, vault, step.usd6, () => {
        const t = next();
        stamps.push(t.toString());
        return t;
      });
      applied.push({ op: "fund", usd6: step.usd6.toString(), txs: r.txs.map((x) => x.hash), ts: stamps });
    } else if (step.op === "buy" || step.op === "supply") {
      let amount: bigint;
      if (step.op === "buy") amount = step.usd6;
      else {
        const s = await readVaultState(client, vault);
        amount = (tokenState(s, step.symbol).balance * step.shareBps) / 10_000n;
      }
      const t = next();
      const r = await setupExecute(anvil, vault, executor, setupIntent(def.id, i, step.op === "buy" ? "BUY" : "SUPPLY", step.symbol, amount), t);
      applied.push({ op: step.op, symbol: step.symbol, amount: amount.toString(), tx: r.tx.hash, decision: r.decision.reason, ts: t.toString() });
    } else edits.push(step);
  }

  const final = next();
  if (edits.length > 0) say(`edits: ${edits.map((e) => e.op).join(", ")}`);
  const checks: ((s: OracleState) => string | null)[] = [];
  if (edits.length > 0) {
    const pre = await readVaultState(client, vault);
    const maxStale = BigInt(pre.mandate.maxStaleness);
    for (const step of edits) {
      if (step.op === "feeds") {
        if (!mockFeedCode) throw new Error(`${def.id} holds feeds: pass the MockFeed bytecode`);
        for (const e of step.edits) {
          const t = tokenState(pre, e.symbol);
          const feed = getAddress(t.config.feed);
          const [, liveAnswer, , liveUpdatedAt] = await client.readContract({ address: feed, abi: aggregatorV3Abi, functionName: "latestRoundData" });
          if (t.twap8 === null && (e.answer === "twap" || typeof e.answer === "object")) throw new Error(`${def.id}: ${e.symbol} has no TWAP to aim the feed at`);
          const twap = t.twap8 ?? 0n;
          const answer =
            e.answer === "keep"
              ? liveAnswer
              : e.answer === "zero"
                ? 0n
                : e.answer === "negative"
                  ? -1n
                  : e.answer === "one"
                    ? 1n
                    : e.answer === "twap"
                      ? twap
                      : premiumEdgeAnswer(twap, BigInt(pre.mandate.maxPremiumBps), e.answer.side, e.answer.premium);
          const updatedAt =
            e.updatedAt === "keep"
              ? liveUpdatedAt
              : e.updatedAt === "now"
                ? final
                : e.updatedAt === "maxStaleness"
                  ? final - maxStale
                  : e.updatedAt === "maxStaleness+1"
                    ? final - maxStale - 1n
                    : e.updatedAt === "future"
                      ? final + 1n
                      : 0n;
          await holdFeed(anvil, feed, answer, updatedAt, mockFeedCode);
          applied.push({ op: "feed", symbol: e.symbol, feed, answer: answer.toString(), updatedAt: updatedAt.toString(), twap8AtSetup: twap.toString(), aim: JSON.stringify(e) });
          checks.push((s) => {
            const x = s.tokens.find((y) => getAddress(y.address) === getAddress(t.address));
            return x?.updatedAt === updatedAt ? null : `${e.symbol}'s feed does not read updatedAt ${updatedAt}`;
          });
        }
      } else if (step.op === "cooldown") {
        const token = addressOf(step.symbol);
        const cooldown = BigInt(pre.mandate.multiplierCooldown);
        const changedAt = step.edge === "ends" ? final - cooldown : final - cooldown + 1n;
        await setStorage(anvil, vault, mapSlot(token, VAULT_SLOTS.multiplierChangedAt), changedAt);
        applied.push({ op: "cooldown", symbol: step.symbol, multiplierChangedAt: changedAt.toString(), edge: step.edge });
        checks.push((s) => (s.extras?.tokens[token.toLowerCase()]?.multiplierChangedAt === changedAt ? null : `multiplierChangedAt(${step.symbol}) did not take ${changedAt}`));
      } else if (step.op === "multiplier-mismatch") {
        const token = addressOf(step.symbol);
        const t = tokenState(pre, step.symbol);
        if (t.uiMultiplier === null) throw new Error(`${def.id}: ${step.symbol}'s uiMultiplier() reverts`);
        const last = t.uiMultiplier + 1n;
        await setStorage(anvil, vault, mapSlot(token, VAULT_SLOTS.lastMultiplier), last);
        applied.push({ op: "multiplier-mismatch", symbol: step.symbol, lastMultiplier: last.toString(), uiMultiplier: t.uiMultiplier.toString() });
        checks.push((s) => (tokenState(s, step.symbol).lastMultiplier === last ? null : `lastMultiplier(${step.symbol}) did not take ${last}`));
      } else if (step.op === "pause") {
        await setStorage(anvil, vault, VAULT_SLOTS.executorAndPaused, (1n << 160n) | BigInt(executor));
        applied.push({ op: "pause" });
        checks.push((s) => (s.paused && getAddress(s.executor) === executor ? null : "the pause did not take, or the executor changed"));
      }
    }
  }
  await mineAt(anvil, final);
  say("read the state");
  const read = await readVaultState(client, vault);
  const extras = await readOracleExtras(client, vault, read);
  say("done");
  const stateJson = encodeBig({ ...read, extras });
  const state = decodeBig<OracleState>(stateJson);
  const failed = checks.map((c) => c(state)).filter((x): x is string => x !== null);
  if (failed.length > 0) throw new Error(`${def.id}: ${failed.join("; ")}`);
  return { id: def.id, label: def.label, at: def.at, block: Number(read.blockNumber), timestamp: Number(read.timestamp), setup: applied, stateJson, state, executor };
}
