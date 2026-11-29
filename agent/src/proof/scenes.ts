// The six fork scenes and the hourly replay block list of the fork evals
// (docs/superpowers/specs/2026-11-28-fork-evals-design.md §5.1 and §6.1). Fork replay / dry-run, not a live Decision.
import { getAddress, keccak256, toBytes, zeroAddress, type Address, type Hex, type PublicClient } from "viem";
import { aggregatorV3Abi, b20AssetAbi, creditAdapterAbi, mandateVaultAbi } from "../abi/index.js";
import { addressOf, type TokenSymbol } from "../addresses.js";
import { readVaultState, type VaultState } from "../chain/state.js";
import { actionId } from "../types.js";
import { fundVault, holdFeed, mineAt, setupExecute, type Anvil, type ForkDecision, type ForkTx } from "./fork.js";
import type { OracleExtras, OracleState, OracleTokenExtras } from "./oracle.mjs";
import { encodeState, sha256Hex, type SceneId } from "./record.js";

export type { SceneId };
export { sha256Hex };
export const SCENE_IDS: readonly SceneId[] = ["S1", "S2", "S3", "S4", "S5", "S6"];

/** The real vault every scene forks (deployments/README.md). */
export const LIVE_VAULT: Address = getAddress("0x3f956072d18ddd20d5efb74e9ccabf8deade699b");
/**
 * The vault's executor at block 62,160,122 and its owner and only allowed payee, read with executor() and payees()
 * on 29 Nov 2026. The executor changed before S5's block (Fri 27 Nov 18:30 UTC reads 0x9bC6E49d42e0659f3ef667B09B67506B348e115A),
 * so each freeze reads executor() at the scene block and records it, and refuses a scene whose payees differ.
 */
export const LIVE_EXECUTOR: Address = getAddress("0x3c3a66f713dae7e4a03bbd81db79ff65f42c1d6a");
export const LIVE_PAYEE: Address = LIVE_EXECUTOR;

/** One setup step, as scenes.json records it. Dollar amounts are whole USDC base units as decimal strings. */
export type SetupStep =
  | { op: "fund"; usd6: string }
  | { op: "buy"; symbol: TokenSymbol; usd6: string }
  | { op: "hold-feed"; symbol: TokenSymbol; ageS: number };

export interface Scene {
  id: SceneId;
  name: string;
  /** The instant the scene's block is resolved at. */
  iso: string;
  /** The measured block, or null where only an estimate is known; freeze resolves it exactly either way. */
  block: number | null;
  /** §5.1's estimate, for the eye only. */
  approxBlock: number;
  setup: readonly SetupStep[];
  label: string;
}

const OPEN_WED = "2026-11-25T16:00:00Z";
const FUND_1000: SetupStep = { op: "fund", usd6: "1000000000" };

/** §5.1. Every scene uses the real vault and its real mandate. */
export const SCENES: Readonly<Record<SceneId, Scene>> = {
  S1: { id: "S1", name: "open-real", iso: OPEN_WED, block: 62_160_122, approxBlock: 62_160_122, setup: [], label: "real vault state" },
  S2: { id: "S2", name: "open-funded", iso: OPEN_WED, block: 62_160_122, approxBlock: 62_160_122, setup: [FUND_1000], label: "balance edited on the fork" },
  S3: {
    id: "S3",
    name: "open-tight",
    iso: OPEN_WED,
    block: 62_160_122,
    approxBlock: 62_160_122,
    setup: [
      { op: "fund", usd6: "150000000" },
      { op: "buy", symbol: "NVDAc", usd6: "50000000" },
      { op: "buy", symbol: "GOOGLc", usd6: "10000000" },
    ],
    label: "balance and day spend edited on the fork",
  },
  S4: { id: "S4", name: "thanksgiving", iso: "2026-11-26T16:00:00Z", block: null, approxBlock: 62_592_122, setup: [FUND_1000], label: "balance edited on the fork" },
  S5: { id: "S5", name: "after-early-close", iso: "2026-11-27T18:30:00Z", block: null, approxBlock: 63_069_200, setup: [FUND_1000], label: "balance edited on the fork" },
  S6: {
    id: "S6",
    name: "held-feed",
    iso: OPEN_WED,
    block: 62_160_122,
    approxBlock: 62_160_122,
    setup: [FUND_1000, { op: "hold-feed", symbol: "NVDAc", ageS: 95_000 }],
    label: "simulated held feed",
  },
};

/** Base mainnet makes 5 blocks a second (200 ms blocks). */
export const BLOCKS_PER_SECOND = 5n;

const seconds = (iso: string): bigint => {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms) || ms % 1000 !== 0) throw new Error(`bad instant ${iso}`);
  return BigInt(ms / 1000);
};

/**
 * The first block with timestamp >= `iso`: the formula `head - (headTs - T) * 5`, then getBlock steps (a jump while
 * more than a second off, then one block at a time) until block b has timestamp >= T and block b - 1 does not.
 */
export async function resolveBlock(client: Pick<PublicClient, "getBlock">, iso: string): Promise<{ block: bigint; timestamp: bigint }> {
  const T = seconds(iso);
  const head = await client.getBlock({ blockTag: "latest" });
  if (head.number === null) throw new Error("latest block has no number");
  if (head.timestamp < T) throw new Error(`${iso} is after the head block ${head.number}`);
  const tsOf = async (n: bigint) => (await client.getBlock({ blockNumber: n })).timestamp;
  let b = head.number - (head.timestamp - T) * BLOCKS_PER_SECOND;
  if (b < 1n) b = 1n;
  for (let i = 0; i < 200; i++) {
    const ts = await tsOf(b);
    const off = ts - T;
    if (off > 1n || off < -1n) {
      b -= off * BLOCKS_PER_SECOND;
      if (b < 1n) b = 1n;
      continue;
    }
    if (ts < T) {
      b += 1n;
      continue;
    }
    if (b === 1n || (await tsOf(b - 1n)) < T) return { block: b, timestamp: ts };
    b -= 1n;
  }
  throw new Error(`could not resolve a block for ${iso} in 200 steps`);
}

/** A setup step as applied: the step, its transactions and, for a buy, the vault's Decision. */
export type AppliedStep = SetupStep & { txs?: ForkTx[]; decision?: ForkDecision; feed?: Address; answer?: string; updatedAt?: string; ts?: string[] };

export interface FrozenScene {
  id: SceneId;
  name: string;
  label: string;
  iso: string;
  vault: Address;
  executor: Address;
  payees: Address[];
  /** The fork block (the resolved block of the instant) and its timestamp. */
  forkBlock: number;
  forkTimestamp: number;
  /** The block the state was read at, after the setup: mined at a fixed timestamp (see freezeScene). */
  stateBlock: number;
  stateTimestamp: number;
  setup: AppliedStep[];
  /** encode(state) and its sha256 (hex), the scene's identity in scenes.json and states.jsonl. */
  stateJson: string;
  stateSha256: string;
  /** readVaultState at the state block plus readOracleExtras at the same block. */
  state: OracleState;
}

/** GuardLib's B20Constants.FEATURE_TRANSFER: the feature isPaused() is asked about. */
const FEATURE_TRANSFER = 0;

/**
 * The reads oracle.mjs needs beside readVaultState (oracle.d.mts OracleExtras), at the state's own block: the vault's
 * payees(), and per listed token B20 isPaused(FEATURE_TRANSFER) and effectiveAt(), the vault's multiplierChangedAt(token)
 * and the credit adapter's supportsToken(token). A read that reverts is null, as the vault fails closed on it;
 * creditSupported is null too when the mandate has no credit adapter. Read-only: one multicall (eth_call), so it works
 * on a fork and on pinnedArchiveClient alike.
 */
export async function readOracleExtras(client: Pick<PublicClient, "multicall">, vault: Address, s: VaultState): Promise<OracleExtras> {
  const adapter = getAddress(s.mandate.creditAdapter);
  const hasAdapter = adapter !== zeroAddress;
  const calls: { address: Address; abi: unknown; functionName: string; args?: readonly unknown[] }[] = [{ address: vault, abi: mandateVaultAbi, functionName: "payees" }];
  for (const t of s.tokens) {
    calls.push(
      { address: t.address, abi: b20AssetAbi, functionName: "isPaused", args: [FEATURE_TRANSFER] },
      { address: t.address, abi: b20AssetAbi, functionName: "effectiveAt" },
      { address: vault, abi: mandateVaultAbi, functionName: "multiplierChangedAt", args: [t.address] },
    );
    if (hasAdapter) calls.push({ address: adapter, abi: creditAdapterAbi, functionName: "supportsToken", args: [t.address] });
  }
  type Result = { status: "success"; result: unknown } | { status: "failure"; error: unknown };
  const r = (await client.multicall({ contracts: calls as never, allowFailure: true, blockNumber: s.blockNumber })) as Result[];
  const value = <T>(x: Result | undefined): T | null => (x && x.status === "success" ? (x.result as T) : null);
  const payees = value<readonly Address[]>(r[0]);
  if (payees === null) throw new Error(`payees() of ${vault} could not be read at block ${s.blockNumber}`);
  const tokens: Record<string, OracleTokenExtras> = {};
  let k = 1;
  for (const t of s.tokens) {
    const paused = value<boolean>(r[k++]);
    const effectiveAt = value<bigint>(r[k++]);
    const multiplierChangedAt = value<bigint>(r[k++]);
    const creditSupported = hasAdapter ? value<boolean>(r[k++]) : null;
    tokens[t.address.toLowerCase()] = { paused, effectiveAt, multiplierChangedAt, creditSupported };
  }
  return { payees: payees.map((p) => p.toLowerCase()), tokens };
}

/** The setup intent of a scene buy: id from the scene and step index, minOut 0, payee zero. */
export function setupIntent(scene: SceneId, index: number, symbol: TokenSymbol, usd6: bigint) {
  return {
    id: keccak256(toBytes(`fork-evals:setup:${scene}:${index}`)),
    action: actionId("BUY"),
    token: addressOf(symbol),
    amount: usd6,
    minOut: 0n,
    payee: zeroAddress,
    rationaleHash: keccak256(toBytes(`fork-evals setup: ${scene} step ${index}, BUY ${symbol} ${usd6} USDC base units`)),
  };
}

/**
 * Freezes `scene` on `anvil`, a fresh fork at the scene's resolved block: checks the vault's executor and payees,
 * applies the setup steps in order (each transaction in its own block at fork timestamp + 1, + 2, ...; a held feed
 * mines nothing), then mines one empty block one second after the last and reads the vault state there. With no
 * setup (S1) that block is at fork timestamp + 1. The state carries the oracle's extras (readOracleExtras) from that
 * block. `encode` defaults to record.ts's encodeState; the sha is over its output.
 */
export async function freezeScene(o: {
  anvil: Anvil;
  scene: Scene;
  vault?: Address;
  mockFeedCode?: Hex;
  encode?: (s: OracleState) => string;
  /** Public client of the anvil, for the reads (readVaultState, executor, payees, feeds). */
  client: PublicClient;
}): Promise<FrozenScene> {
  const { anvil, scene, client } = o;
  const vault = o.vault ?? LIVE_VAULT;
  const fork = await client.getBlock({ blockTag: "latest" });
  if (fork.number === null || fork.number !== BigInt(anvil.block)) throw new Error(`anvil is at block ${fork.number}, not its fork block ${anvil.block}: reset it first`);
  if (scene.block !== null && scene.block !== anvil.block) throw new Error(`${scene.id} is measured at block ${scene.block}, anvil forks ${anvil.block}`);
  const executor = getAddress(await client.readContract({ address: vault, abi: mandateVaultAbi, functionName: "executor" }));
  const payees = (await client.readContract({ address: vault, abi: mandateVaultAbi, functionName: "payees" })).map((p) => getAddress(p));
  if (vault === LIVE_VAULT && (payees.length !== 1 || payees[0] !== LIVE_PAYEE)) {
    throw new Error(`${scene.id}: the vault's payees ${payees.join(",")} differ from LIVE_PAYEE`);
  }

  let ts = fork.timestamp;
  const next = () => (ts += 1n);
  const applied: AppliedStep[] = [];
  for (const [i, step] of scene.setup.entries()) {
    if (step.op === "fund") {
      const stamps: bigint[] = [];
      const r = await fundVault(anvil, vault, BigInt(step.usd6), () => {
        const t = next();
        stamps.push(t);
        return t;
      });
      applied.push({ ...step, txs: r.txs, ts: stamps.map(String) });
    } else if (step.op === "buy") {
      const t = next();
      const r = await setupExecute(anvil, vault, executor, setupIntent(scene.id, i, step.symbol, BigInt(step.usd6)), t);
      applied.push({ ...step, txs: [r.tx], decision: r.decision, ts: [t.toString()] });
    } else {
      if (!o.mockFeedCode) throw new Error(`${scene.id} holds a feed: pass mockFeedCode (fork.ts loadMockFeedCode)`);
      const token = addressOf(step.symbol);
      const cfg = await client.readContract({ address: vault, abi: mandateVaultAbi, functionName: "tokenConfig", args: [token] });
      const feed = getAddress(cfg[1]);
      if (feed === zeroAddress) throw new Error(`${step.symbol} has no feed`);
      const [, answer] = await client.readContract({ address: feed, abi: aggregatorV3Abi, functionName: "latestRoundData" });
      const updatedAt = fork.timestamp - BigInt(step.ageS);
      await holdFeed(anvil, feed, answer, updatedAt, o.mockFeedCode);
      applied.push({ ...step, feed, answer: answer.toString(), updatedAt: updatedAt.toString() });
    }
  }
  await mineAt(anvil, next());
  const read = await readVaultState(client, vault);
  const state: OracleState = { ...read, extras: await readOracleExtras(client, vault, read) };
  const stateJson = (o.encode ?? encodeState)(state);
  return {
    id: scene.id,
    name: scene.name,
    label: scene.label,
    iso: scene.iso,
    vault,
    executor,
    payees,
    forkBlock: Number(fork.number),
    forkTimestamp: Number(fork.timestamp),
    stateBlock: Number(state.blockNumber),
    stateTimestamp: Number(state.timestamp),
    setup: applied,
    stateJson,
    stateSha256: sha256Hex(stateJson),
    state,
  };
}

// ------------------------------------------------------------------ hourly replay (§6.1)

export const REPLAY_FIRST = "2026-11-16T01:00:00Z";
export const REPLAY_LAST = "2026-11-30T14:00:00Z";
/** The last hour of the replica segment; the live segment starts the hour after (the vault was deployed 24 Nov). */
export const REPLICA_LAST = "2026-11-24T14:00:00Z";
/** AAPLc's multiplier changed at this block: the replay block whose hour covers it is tagged. */
export const AAPL_MULTIPLIER_BLOCK = 58_271_537;
/** New York is UTC-5 for the whole window (US daylight time ended 1 Nov 2026). */
const ET_OFFSET_S = 5 * 3600;
const THANKSGIVING_ET = "2026-11-26";
const EARLY_CLOSE_ET = "2026-11-27";

export type Segment = "replica" | "live";

export interface ReplayHour {
  /** 0 to 349 in the full list. */
  index: number;
  iso: string;
  segment: Segment;
}

/** The 350 top-of-hour instants from REPLAY_FIRST to REPLAY_LAST, inclusive. */
export function replayInstants(): string[] {
  const out: string[] = [];
  for (let t = Date.parse(REPLAY_FIRST); t <= Date.parse(REPLAY_LAST); t += 3_600_000) out.push(new Date(t).toISOString().replace(".000Z", "Z"));
  return out;
}

export const segmentOf = (iso: string): Segment => (Date.parse(iso) <= Date.parse(REPLICA_LAST) ? "replica" : "live");

/**
 * The replay plan: 350 hours, 206 replica and 144 live. With `downsample` (the preregistered fallback when the replica
 * segment would take more than 8 h) the replica segment keeps every second hour, from its first.
 */
export function replayPlan(o: { downsample?: boolean } = {}): ReplayHour[] {
  return replayInstants()
    .map((iso, index): ReplayHour => ({ index, iso, segment: segmentOf(iso) }))
    .filter((h) => !o.downsample || h.segment === "live" || h.index % 2 === 0);
}

const etDate = (iso: string) => new Date(Date.parse(iso) - ET_OFFSET_S * 1000);

/** The tags an hour has from its instant alone: weekend, thanksgiving, early-close (New York dates) and its segment. */
export function instantTags(iso: string): string[] {
  const et = etDate(iso);
  const day = et.toISOString().slice(0, 10);
  const tags: string[] = [];
  if (et.getUTCDay() === 0 || et.getUTCDay() === 6) tags.push("weekend");
  if (day === THANKSGIVING_ET) tags.push("thanksgiving");
  if (day === EARLY_CLOSE_ET) tags.push("early-close");
  tags.push(segmentOf(iso));
  return tags;
}

/**
 * All §6.1 tags of a replay hour at `block` (the previous hour's block `prevBlock`, null for the first): the instant's
 * tags, session or closed from the state's marketOpen (neither when it is unreadable), feed-held when any token's feed
 * age passes the mandate's maxStaleness (or its answer is unreadable), and aapl-multiplier-change when
 * AAPL_MULTIPLIER_BLOCK lies in (prevBlock, block].
 */
export function replayTags(iso: string, block: number, prevBlock: number | null, state: VaultState | null): string[] {
  const tags = instantTags(iso);
  if (state) {
    if (state.marketOpen === true) tags.push("session");
    if (state.marketOpen === false) tags.push("closed");
    const max = BigInt(state.mandate.maxStaleness);
    if (state.tokens.some((t) => t.config.feed !== zeroAddress && (t.feedAge === null || t.feedAge > max))) tags.push("feed-held");
  }
  if (prevBlock !== null && prevBlock < AAPL_MULTIPLIER_BLOCK && AAPL_MULTIPLIER_BLOCK <= block) tags.push("aapl-multiplier-change");
  return tags;
}
