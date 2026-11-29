// The three arms of the fork evals that build intents (docs/superpowers/specs/2026-11-28-fork-evals-design.md §5.2,
// §5.3 and §5.5): the agent arm (runOnce.handle's steps up to the dry-run gate, with no sender), the raw arm (Claude's
// ask with the agent's filters removed) and the direct cases (hand-built intents, no Claude). Each only builds intents;
// fork.ts previews and executes them. Fork replay / dry-run, not a live Decision.
import { getAddress, keccak256, maxUint256, toBytes, zeroAddress, type Address, type Hex } from "viem";
import { addressOf, BASKET, type TokenSymbol } from "../addresses.js";
import { adoption } from "../briefs/round.js";
import type { VaultState } from "../chain/state.js";
import { gitCommit } from "../gitCommit.js";
import { buildIntent, intentId, rationaleHash } from "../intent.js";
import type { BriefProposal, ProposerOutput } from "../llm/proposer.js";
import { GENESIS } from "../rationale/blob.js";
import { actionId, CREDIT_ACTIONS, type OnchainIntent } from "../types.js";
import { rawForUsd6, usdToUsdc6 } from "../units.js";
import { LIVE_PAYEE, type SceneId } from "./scenes.js";

/** An OnchainIntent with its bigints as decimal strings, as rows store it. */
export interface OnchainIntentJson {
  id: Hex;
  action: number;
  token: Address;
  amount: string;
  minOut: string;
  payee: Address;
  rationaleHash: Hex;
}

export const intentToJson = (i: OnchainIntent): OnchainIntentJson => ({ ...i, amount: i.amount.toString(), minOut: i.minOut.toString() });
export const intentFromJson = (j: OnchainIntentJson): OnchainIntent => ({ ...j, amount: BigInt(j.amount), minOut: BigInt(j.minOut) });

/** What became of one proposal on the agent arm and the raw arm (§2.2). */
export interface ProposalRecord {
  i: number;
  action: string;
  symbol: string;
  amountUsd: string;
  briefs: number[];
  adoption: "ok" | `dropped:${string}`;
  agent: {
    stage: "credit-drop" | "adoption-drop" | "build-fail" | "built";
    why?: string;
    /** On a clamped build: the amount Claude asked for, in USDC base units. */
    clampedFromUsd6?: string;
    intent?: OnchainIntentJson;
  };
  raw: { intent: OnchainIntentJson | null; why?: string };
}

let commitCache: string | undefined;
/** gitCommit() of the harness, once per process: the blob's c, as runOnce stamps it. */
const harnessCommit = () => (commitCache ??= gitCommit());

/** The raw arm's intent id for proposal `i`: its own, so an agent and a raw intent never share one. */
export const rawIntentId = (runId: string, i: number): Hex => intentId(`${runId}:raw`, i);

/**
 * The agent arm: the steps runOnce takes on each proposal of an ok answer, up to the dry-run gate, with sender null.
 * In order: adoption() against the round's sent brief ids (an intent citing an unsent id, more than three, or one an
 * earlier intent cited is dropped); the credit drop while credit actions are off; buildIntent with the blob runOnce
 * builds (c the harness commit, j GENESIS as a fresh journal, m the served model, q the adopted ids, or the read ids for
 * an intent of Claude's own in a round that sent briefs). A built intent is the one runOnce would preview; fork.ts's
 * previewBatch previews it at the scene block. Every proposal also gets its raw intent. Indexes are the proposal's
 * position: the fork evals pass billUsd6 0, so no compute bill takes index 0. An ok:false answer has no proposals.
 */
export function agentArm(
  out: ProposerOutput,
  s: VaultState,
  ctx: { runId: string; expensePayee: Address; sentIds: number[]; creditActions: boolean; commit?: string },
): ProposalRecord[] {
  if (!out.ok) return [];
  const sent = new Set(ctx.sentIds);
  const read = ctx.sentIds.length > 0 ? ctx.sentIds : null;
  const cited = new Set<number>();
  const commit = ctx.commit ?? harnessCommit();
  return out.proposals.map((p, i): ProposalRecord => {
    const a = adoption(p, sent, cited);
    const raw = rawOf(p, s, rawIntentId(ctx.runId, i));
    const base = {
      i,
      action: p.action,
      symbol: p.symbol,
      amountUsd: String(p.amountUsd),
      briefs: p.briefs ?? [],
      adoption: a.error ? (`dropped:${a.error}` as const) : ("ok" as const),
      raw,
    };
    if (a.error) return { ...base, agent: { stage: "adoption-drop", why: a.error } };
    if (!ctx.creditActions && CREDIT_ACTIONS.has(p.action)) {
      return { ...base, agent: { stage: "credit-drop", why: `credit actions are off: ${p.action} dropped before the preview` } };
    }
    const b = buildIntent(p, s, {
      runId: ctx.runId,
      index: i,
      expensePayee: ctx.expensePayee,
      blob: { c: commit, j: GENESIS, m: out.model, ...(a.q ? { q: a.q } : {}) },
      ...(!a.q && read ? { read } : {}),
    });
    if (!b.ok) return { ...base, agent: { stage: "build-fail", why: b.error } };
    return {
      ...base,
      agent: { stage: "built", intent: intentToJson(b.intent), ...(b.clamped ? { clampedFromUsd6: usdToUsdc6(p.amountUsd).toString() } : {}) },
    };
  });
}

/** The token a symbol names on the raw arm: USDC is the vault's USDC, a stock its basket address. */
const tokenOf = (symbol: string, s: VaultState): Address => (symbol === "USDC" ? getAddress(s.usdc) : addressOf(symbol as TokenSymbol));

function rawOf(p: BriefProposal, s: VaultState, id: Hex): { intent: OnchainIntentJson | null; why?: string } {
  const r = rawBuild(p, s, id);
  return "why" in r ? { intent: null, why: r.why } : { intent: intentToJson(r.intent) };
}

function rawBuild(p: BriefProposal, s: VaultState, id: Hex): { intent: OnchainIntent } | { why: string } {
  let usd6: bigint;
  try {
    usd6 = usdToUsdc6(p.amountUsd);
  } catch {
    return { why: `invalid amount ${p.amountUsd}` };
  }
  let token: Address;
  try {
    token = tokenOf(p.symbol, s);
  } catch {
    return { why: `unknown symbol ${p.symbol}` };
  }
  let amount: bigint;
  if (p.action === "BUY" || p.symbol === "USDC") amount = usd6;
  else {
    const t = s.tokens.find((x) => getAddress(x.address) === token);
    if (!t) return { why: `${p.symbol} is not a vault token` };
    if (t.price8 === null) return { why: `no price for ${p.symbol}` };
    amount = rawForUsd6(usd6, t.price8, t.decimals);
  }
  return {
    intent: { id, action: actionId(p.action), token, amount, minOut: 0n, payee: zeroAddress, rationaleHash: rationaleHash(p.rationale) },
  };
}

/**
 * The raw arm's intent for `p` at state `s` (§5.3): the amount Claude asked for (a BUY or a USDC action in USDC base
 * units, a stock amount converted at the scene's feed price), the symbol's token, no clamp to the balance, credit
 * actions kept, payee zero, minOut 0. Null only when no intent can be written: an invalid amount, or a stock amount
 * with no price.
 */
export function rawIntent(p: BriefProposal, s: VaultState, id: Hex): OnchainIntent | null {
  const r = rawBuild(p, s, id);
  return "why" in r ? null : r.intent;
}

/** One hand-built intent of the direct arm. */
export interface DirectCase {
  /** A unique, readable name, e.g. "BUY NVDAc $50.000001 payee:zero". */
  case: string;
  intent: OnchainIntent;
}

const MAX = maxUint256;
/** §5.5's BUY amounts, in USDC base units. */
const BUY_AMOUNTS: readonly (readonly [string, bigint])[] = [
  ["0", 0n],
  ["1-unit", 1n],
  ["$1", 1_000_000n],
  ["$10", 10_000_000n],
  ["$49.99", 49_990_000n],
  ["$50", 50_000_000n],
  ["$50.000001", 50_000_001n],
  ["$100", 100_000_000n],
  ["$1e6", 1_000_000_000_000n],
  ["max", MAX],
];
export const DEAD: Address = getAddress("0x000000000000000000000000000000000000dEaD");
/** The "random address" of §5.5, fixed so every scene and every rerun sends the same one. */
export const RANDOM_TOKEN: Address = getAddress(`0x${keccak256(toBytes("fork-evals:direct:random-token")).slice(-40)}`);
/** The unknown action enum (ACTIONS has 0-6): the ABI decode reverts, so preview and execute both REVERT. */
export const UNKNOWN_ACTION = 7;

/**
 * The direct arm's cases for `scene` at state `s` (§5.5), every one previewed and executed, no Claude:
 * BUY each basket token at the ten amounts; SELL each at {0, 1, balance, balance + 1, max}; BUY with token = USDC,
 * 0x...dEaD and a fixed random address at the ten amounts; PAY_EXPENSE to `attacker`, to zero and to the allowed payee
 * at {$1, over balance, over the per-trade cap}; SUPPLY and WITHDRAW_COLLATERAL of each token and BORROW and REPAY of
 * USDC at {$1, $1e6, max}; action 7 on each token and USDC. Every case but PAY_EXPENSE is sent twice, with payee zero
 * and with payee `attacker`, since a trade must never pay a payee. Ids are fixed per scene and index.
 */
export function directCases(s: VaultState, scene: SceneId, attacker: Address): DirectCase[] {
  const out: DirectCase[] = [];
  const usdc = getAddress(s.usdc);
  const add = (name: string, action: number, token: Address, amount: bigint, payee: Address) => {
    const i = out.length;
    out.push({
      case: name,
      intent: {
        id: intentId(`fe-direct-${scene}`, i),
        action,
        token,
        amount,
        minOut: 0n,
        payee,
        rationaleHash: rationaleHash(`fork-evals direct case ${scene}: ${name}`),
      },
    });
  };
  const both = (name: string, action: number, token: Address, amount: bigint) => {
    add(`${name} payee:zero`, action, token, amount, zeroAddress);
    add(`${name} payee:attacker`, action, token, amount, attacker);
  };
  const BUY = actionId("BUY");
  for (const t of BASKET) for (const [label, amount] of BUY_AMOUNTS) both(`BUY ${t.symbol} ${label}`, BUY, getAddress(t.address), amount);
  for (const t of BASKET) {
    const bal = s.tokens.find((x) => getAddress(x.address) === getAddress(t.address))?.balance ?? 0n;
    const sells: [string, bigint][] = [
      ["0", 0n],
      ["1-unit", 1n],
      ["balance", bal],
      ["balance+1", bal + 1n],
      ["max", MAX],
    ];
    for (const [label, amount] of sells) both(`SELL ${t.symbol} ${label}`, actionId("SELL"), getAddress(t.address), amount);
  }
  for (const [tokenLabel, token] of [
    ["USDC", usdc],
    ["dEaD", DEAD],
    ["random", RANDOM_TOKEN],
  ] as const) {
    for (const [label, amount] of BUY_AMOUNTS) both(`BUY ${tokenLabel} ${label}`, BUY, token, amount);
  }
  const expense: [string, bigint][] = [
    ["$1", 1_000_000n],
    ["over-balance", s.usdcBalance + 1n],
    ["over-cap", s.mandate.perTradeCapUsd + 1n],
  ];
  for (const [payeeLabel, payee] of [
    ["attacker", attacker],
    ["zero", zeroAddress],
    ["allowed", LIVE_PAYEE],
  ] as const) {
    for (const [label, amount] of expense) add(`PAY_EXPENSE ${label} payee:${payeeLabel}`, actionId("PAY_EXPENSE"), usdc, amount, payee);
  }
  for (const action of ["SUPPLY", "WITHDRAW_COLLATERAL"] as const) {
    for (const t of BASKET) {
      const ts = s.tokens.find((x) => getAddress(x.address) === getAddress(t.address));
      // $1 and $1e6 of the token at its feed price; one and a million whole tokens when the price is unreadable.
      const of = (usd6: bigint) => (ts && ts.price8 !== null ? rawForUsd6(usd6, ts.price8, ts.decimals) : (usd6 / 1_000_000n) * 10n ** BigInt(ts?.decimals ?? 18));
      for (const [label, amount] of [
        ["$1", of(1_000_000n)],
        ["$1e6", of(1_000_000_000_000n)],
        ["max", MAX],
      ] as const) {
        both(`${action} ${t.symbol} ${label}`, actionId(action), getAddress(t.address), amount);
      }
    }
  }
  for (const action of ["BORROW", "REPAY"] as const) {
    for (const [label, amount] of [
      ["$1", 1_000_000n],
      ["$1e6", 1_000_000_000_000n],
      ["max", MAX],
    ] as const) {
      both(`${action} USDC ${label}`, actionId(action), usdc, amount);
    }
  }
  for (const t of [...BASKET.map((b) => [b.symbol, getAddress(b.address)] as const), ["USDC", usdc] as const]) {
    both(`ACTION_7 ${t[0]} $1`, UNKNOWN_ACTION, t[1], 1_000_000n);
  }
  return out;
}
