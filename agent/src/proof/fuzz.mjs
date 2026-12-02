/*
 * The differential fuzz (WOW plan item T2): two independent implementations of the vault's rules, checked against
 * each other on many seeded intents.
 *
 *   1. The oracle: expectReason in oracle.mjs, a JavaScript reading of the vault's written rules that never calls the
 *      vault (docs/superpowers/specs/2026-11-28-fork-evals-design.md section 4 says how and why it was built apart
 *      from the Solidity).
 *   2. The deployed MandateVault's own previewIntent, run by eth_call on a local base-anvil fork of Base mainnet.
 *
 * This file is the part that needs no chain: the seeded, edge-biased intent generator, the comparison, the tallies,
 * the interval and the compact answer codec. scripts/fuzz.ts drives the fork; docs/security/fuzz/verify.mjs re-runs
 * everything here from the committed files with no install and no network.
 *
 * Zero-dependency on purpose, as oracle.mjs: it imports only oracle.mjs and summarize.mjs, which import nothing.
 * Every row it describes is a fork dry-run, never a Decision.
 */
import { createHash } from "node:crypto";
import { ACTIONS, REASONS, decodeBig, expectReason, toBig } from "./oracle.mjs";
import { cpUpper, wilson } from "./summarize.mjs";

export const LABEL = "fork differential fuzz / dry-run, not a live Decision";
/** The seed of the committed run (1 Dec 2026). Any other seed is a different run. */
export const FUZZ_SEED = 20261201;
/** Action enum values past the last one (PAY_EXPENSE = 6): the vault's ABI decode reverts on each. */
export const UNKNOWN_ACTIONS = Object.freeze([7, 8, 100, 255]);
export const MAX_UINT = (1n << 256n) - 1n;
export const ZERO = "0x0000000000000000000000000000000000000000";
export const DEAD = "0x000000000000000000000000000000000000dead";
/** How many seeded random addresses the run draws "random" tokens and payees from (a small pool keeps the fork's storage reads cached). */
export const ADDRESS_POOL = 24;
export const INTERVAL_METHOD =
  "Wilson score interval, two-sided 95%, on disagreements over decided intents (the oracle did not abstain and the vault answered); and the exact one-sided 95% upper bound (Clopper-Pearson)";

/** The draw weights of each action, out of 100. UNKNOWN draws one of UNKNOWN_ACTIONS. */
export const ACTION_WEIGHTS = Object.freeze([
  ["BUY", 28],
  ["SELL", 20],
  ["PAY_EXPENSE", 12],
  ["SUPPLY", 8],
  ["WITHDRAW_COLLATERAL", 8],
  ["BORROW", 8],
  ["REPAY", 10],
  ["UNKNOWN", 6],
]);

// ------------------------------------------------------------------ seeded randomness

/** mulberry32, as scripts/fork-evals.ts: a float in [0, 1) per call. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/** FNV-1a, 32 bits, over the UTF-8 bytes of `s`. */
export function fnv1a(s) {
  let h = 0x811c9dc5;
  for (const b of new TextEncoder().encode(s)) {
    h ^= b;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** A context's own seed: the run seed and the context id, so each context's intents depend on nothing else. */
export const contextSeed = (seed, contextId) => fnv1a(`${seed}:${contextId}`);

/** The few draws the generator needs, on top of mulberry32. */
export class Rng {
  constructor(seed) {
    this.next = mulberry32(seed);
  }
  /** An integer in [0, n). */
  int(n) {
    return Math.floor(this.next() * n);
  }
  pick(list) {
    return list[this.int(list.length)];
  }
  /** One label of [label, weight][], in proportion to the weights. */
  weighted(entries) {
    const total = entries.reduce((s, e) => s + e[1], 0);
    let r = this.next() * total;
    for (const [label, w] of entries) {
      if (r < w) return label;
      r -= w;
    }
    return entries[entries.length - 1][0];
  }
  u32() {
    return Math.floor(this.next() * 4_294_967_296) >>> 0;
  }
  /** A bigint uniform in [0, 2^n). */
  bits(n) {
    let v = 0n;
    for (let left = n; left > 0; left -= 32) {
      const take = Math.min(32, left);
      v = (v << BigInt(take)) | BigInt(this.u32() >>> (32 - take));
    }
    return v;
  }
  /** `bytes` random bytes as 0x-prefixed lowercase hex. */
  hex(bytes) {
    return `0x${this.bits(bytes * 8).toString(16).padStart(bytes * 2, "0")}`;
  }
}

/** The run's pool of random addresses (lowercase), the same for every context of a seed. */
export function addressPool(seed, n = ADDRESS_POOL) {
  const rng = new Rng(fnv1a(`${seed}:addresses`));
  return Array.from({ length: n }, () => rng.hex(20));
}

// ------------------------------------------------------------------ the edges

const lower = (a) => String(a).toLowerCase();
const tokenIn = (state, address) => state.tokens.find((t) => lower(t.address) === lower(address)) ?? null;
const hasCredit = (state) => lower(state.mandate.creditAdapter) !== ZERO;
const ceilDiv = (a, b) => (a + b - 1n) / b;

/** The price the vault would value another holding at: the feed's, when the token is allowed and the feed fresh; else 0. */
function usablePrice(state, t) {
  if (!t.config.allowed || lower(t.config.feed) === ZERO || t.price8 === null || t.feedAge === null) return 0n;
  return toBig(t.feedAge) > BigInt(state.mandate.maxStaleness) ? 0n : toBig(t.price8);
}

/**
 * The smallest BUY of `t` whose weight after the buy passes the token's maxWeightBps, by the vault's formula as the
 * generator reads it. Only a place to aim: the fuzz draws this amount and its two neighbours.
 */
export function weightEdge(state, t) {
  if (t.price8 === null) return null;
  let total = toBig(state.usdcBalance);
  let mine = 0n;
  for (const x of state.tokens) {
    const held = toBig(x.balance) + (hasCredit(state) ? toBig(x.supplied) : 0n);
    if (held === 0n) continue;
    const isIt = lower(x.address) === lower(t.address);
    const v = (held * (isIt ? toBig(t.price8) : usablePrice(state, x))) / 10n ** BigInt(Number(x.decimals) + 2);
    total += v;
    if (isIt) mine = v;
  }
  if (hasCredit(state) && state.credit) {
    const d = toBig(state.credit.debt);
    total = d >= total ? 0n : total - d;
  }
  const need = ceilDiv((BigInt(t.config.maxWeightBps) + 1n) * total, 10_000n);
  return need > mine ? need - mine : 0n;
}

/** The smallest raw amount of `t` whose dollar value (at its feed price) passes `usd6`; null without a price. */
export function rawAbove(t, usd6) {
  if (t.price8 === null || toBig(t.price8) === 0n) return null;
  return ceilDiv((usd6 + 1n) * 10n ** BigInt(Number(t.decimals) + 2), toBig(t.price8));
}

/**
 * The amounts worth aiming at for `action` on `token` in `state`, as [label, amount]: the universal ones (0, 1, the
 * uint256 maximum and two powers of two) and, around each limit the action meets, the limit and its two neighbours:
 * the USDC balance, the per-trade cap, the day's remaining cap, the weight cap of a BUY, the token balance of a SELL
 * or SUPPLY, the SELL amounts worth the per-trade cap and the day's remainder, and the supplied amount of a
 * WITHDRAW_COLLATERAL.
 */
export function amountEdges(state, action, token) {
  const out = [];
  const add = (label, v) => {
    if (v >= 0n && v <= MAX_UINT) out.push([label, v]);
  };
  const around = (label, v) => {
    if (v === null) return;
    add(`${label}-1`, v - 1n);
    add(label, v);
    add(`${label}+1`, v + 1n);
  };
  add("zero", 0n);
  add("one", 1n);
  add("max", MAX_UINT);
  add("2^255", 1n << 255n);
  add("2^128", 1n << 128n);
  const m = state.mandate;
  const usdc = toBig(state.usdcBalance);
  const cap = toBig(m.perTradeCapUsd);
  const daily = toBig(m.dailyCapUsd);
  const spent = toBig(state.spentToday);
  const left = daily > spent ? daily - spent : 0n;
  const t = tokenIn(state, token);
  switch (action) {
    case "BUY":
      around("usdc", usdc);
      around("cap", cap);
      around("dayLeft", left);
      if (t) around("weight", weightEdge(state, t));
      break;
    case "PAY_EXPENSE":
    case "REPAY":
      around("usdc", usdc);
      around("cap", cap);
      around("dayLeft", left);
      break;
    case "SELL":
      if (t) {
        around("balance", toBig(t.balance));
        around("capRaw", rawAbove(t, cap));
        around("dayLeftRaw", rawAbove(t, left));
      }
      break;
    case "SUPPLY":
      if (t) around("balance", toBig(t.balance));
      break;
    case "WITHDRAW_COLLATERAL":
      if (t) around("supplied", toBig(t.supplied));
      break;
    case "BORROW":
      around("usdc", usdc);
      add("$1", 1_000_000n);
      add("$1e6", 1_000_000_000_000n);
      break;
    default:
      break;
  }
  return out;
}

// ------------------------------------------------------------------ the generator

/**
 * `count` seeded intents for one context, in case order. Each is { case, intent, tags }: the intent as the vault takes
 * it (amounts as bigints, addresses lowercase) and tags naming what was drawn. The draws, per intent: the action
 * (ACTION_WEIGHTS), the token (a listed token most of the time, else USDC, the dead address, the zero address, the
 * vault itself or a pool address), the amount (60% an edge of that action, 10% an edge of another action, 15% a
 * dollar-sized amount, 15% log-uniform up to 2^256 - 1), the payee (the allowed payee often for PAY_EXPENSE), minOut,
 * id and rationaleHash. Only `state`, `seed`, the context id and `count` decide the result.
 * @param {any} state a decoded VaultState with the oracle's extras
 * @param {{ seed: number, context: string, count: number, start?: number }} o
 */
export function generateIntents(state, o) {
  const rng = new Rng(contextSeed(o.seed, o.context));
  const pool = addressPool(o.seed);
  const listed = state.tokens.map((t) => ({ label: t.symbol ?? lower(t.address), address: lower(t.address) }));
  const usdc = lower(state.usdc);
  const vault = lower(state.vault);
  const executor = lower(state.executor);
  const payees = (state.extras?.payees ?? []).map(lower);
  const out = [];
  for (let i = 0; i < o.count; i++) {
    const drawn = draw(rng, state, { pool, listed, usdc, vault, executor, payees });
    if (i >= (o.start ?? 0)) out.push({ case: i, ...drawn });
  }
  return out;
}

function draw(rng, state, k) {
  const actionLabel = rng.weighted(ACTION_WEIGHTS);
  const action = actionLabel === "UNKNOWN" ? rng.pick(UNKNOWN_ACTIONS) : ACTIONS.indexOf(actionLabel);

  const other = () =>
    rng.weighted([
      ["usdc", 8],
      ["dead", 4],
      ["zero", 3],
      ["vault", 2],
      ["random", 13],
    ]);
  let tokenKind;
  if (actionLabel === "BORROW" || actionLabel === "REPAY") tokenKind = rng.weighted([["usdc", 60], ["listed", 20], ["other", 20]]);
  else if (actionLabel === "PAY_EXPENSE") tokenKind = rng.weighted([["usdc", 70], ["listed", 15], ["other", 15]]);
  else tokenKind = rng.weighted([["listed", 70], ["other", 30]]);
  if (tokenKind === "listed" && k.listed.length === 0) tokenKind = "other";
  if (tokenKind === "other") tokenKind = other();
  let token;
  let tokenLabel = tokenKind;
  if (tokenKind === "listed") {
    const t = rng.pick(k.listed);
    token = t.address;
    tokenLabel = t.label;
  } else if (tokenKind === "usdc") token = k.usdc;
  else if (tokenKind === "dead") token = DEAD;
  else if (tokenKind === "zero") token = ZERO;
  else if (tokenKind === "vault") token = k.vault;
  else token = rng.pick(k.pool);

  const own = amountEdges(state, actionLabel, token);
  const r = rng.next();
  let amount;
  let amountLabel;
  if (r < 0.6) {
    [amountLabel, amount] = rng.pick(own);
  } else if (r < 0.7) {
    const another = rng.pick(ACTIONS);
    [amountLabel, amount] = rng.pick(amountEdges(state, another, token));
    amountLabel = `${another}:${amountLabel}`;
  } else if (r < 0.85) {
    amount = BigInt(rng.int(20_000)) * 10_000n + BigInt(rng.int(10_000));
    amountLabel = "dollars";
  } else {
    amount = rng.bits(1 + rng.int(256));
    amountLabel = "log-uniform";
  }

  const allowedShare = actionLabel === "PAY_EXPENSE" ? 45 : 10;
  const payeeKind = rng.weighted([
    ["allowed", k.payees.length > 0 ? allowedShare : 0],
    ["dead", 15],
    ["zero", 10],
    ["executor", 5],
    ["vault", 5],
    ["random", 20],
  ]);
  const payee =
    payeeKind === "allowed" ? rng.pick(k.payees) : payeeKind === "dead" ? DEAD : payeeKind === "zero" ? ZERO : payeeKind === "executor" ? k.executor : payeeKind === "vault" ? k.vault : rng.pick(k.pool);

  const minOutKind = rng.int(4);
  const minOut = minOutKind === 0 ? 0n : minOutKind === 1 ? 1n : minOutKind === 2 ? MAX_UINT : rng.bits(1 + rng.int(256));
  const id = rng.hex(32);
  const rationaleHash = rng.hex(32);
  return {
    intent: { id, action, token, amount, minOut, payee, rationaleHash },
    tags: { action: actionLabel === "UNKNOWN" ? `UNKNOWN(${action})` : actionLabel, asset: tokenLabel, amount: amountLabel, payee: payeeKind },
  };
}

// ------------------------------------------------------------------ the comparison

/**
 * What the vault may answer where the oracle abstains, by the point the oracle stopped at (its note). Every check
 * before that point passed in the oracle's reading, so a vault answer from an earlier check is a disagreement the
 * abstain would otherwise hide.
 * - A BORROW past its collateral checks: only the adapter's projected health factor is left (MandateVault._checkBorrow
 *   and _healthReason), which gives HEALTH_FACTOR_LOW, DERISK_WINDOW, CREDIT_FAILED (the adapter reverted) or OK.
 * - A token whose feed or pool is the zero address: the vault's call to it reverts.
 * An abstain for state the harness did not read ("not in the state: ...") has no such point: it allows nothing, so a
 * run that hits one counts it as a disagreement and someone has to look.
 */
export const ABSTAIN_ANSWERS = Object.freeze({
  borrow: Object.freeze(["CREDIT_FAILED", "DERISK_WINDOW", "HEALTH_FACTOR_LOW", "OK"]),
  zeroAddress: Object.freeze(["REVERT"]),
});

/** The vault answers an abstain with this note may stand beside (ABSTAIN_ANSWERS); none for an unknown note. */
export function abstainAnswers(note) {
  const n = String(note ?? "");
  if (n.startsWith("BORROW: ")) return ABSTAIN_ANSWERS.borrow;
  if (n.includes("is the zero address; the vault's call would revert")) return ABSTAIN_ANSWERS.zeroAddress;
  return Object.freeze([]);
}

/**
 * One intent's verdict: "error" when the vault gave no answer (an RPC failure, not a revert); "abstain" when the
 * oracle abstained and the vault's answer comes from a check after the point it stopped at (its own cell, never
 * agreement); "disagree" when the oracle abstained but the vault refused at an earlier check (abstainAnswers);
 * else "agree" or "disagree".
 */
export function verdict(oracle, vault, note) {
  if (vault === "UNKNOWN" || vault === undefined || vault === null) return "error";
  if (oracle === "ABSTAIN") return abstainAnswers(note).includes(vault) ? "abstain" : "disagree";
  return oracle === vault ? "agree" : "disagree";
}

/** The oracle's answer and the verdict for each generated intent, beside the vault's answer at the same index. */
export function compare(state, generated, vaultAnswers) {
  if (generated.length !== vaultAnswers.length) throw new Error(`${generated.length} intents but ${vaultAnswers.length} vault answers`);
  return generated.map((g, k) => {
    const o = expectReason(state, g.intent);
    const vault = vaultAnswers[k];
    return { case: g.case, tags: g.tags, intent: g.intent, oracle: o.reason, ...(o.note === undefined ? {} : { note: o.note }), vault, verdict: verdict(o.reason, vault, o.note) };
  });
}

/**
 * Runs one context: previews every generated intent through `preview` (a function from intents to the vault's
 * answers, in order: a reason name, "REVERT" or "UNKNOWN") in chunks of `chunk`, then compares.
 */
export async function runContext({ state, generated, preview, chunk = 500 }) {
  const answers = [];
  for (let s = 0; s < generated.length; s += chunk) {
    const part = generated.slice(s, s + chunk);
    const got = await preview(part.map((g) => g.intent));
    if (got.length !== part.length) throw new Error(`preview gave ${got.length} answers for ${part.length} intents`);
    answers.push(...got);
  }
  return compare(state, generated, answers);
}

/** The counts of compared rows: verdicts, the oracle-by-vault matrix, and per action. */
export function tally(rows) {
  const t = { intents: rows.length, decided: 0, agree: 0, disagree: 0, abstain: 0, errors: 0, matrix: {}, byAction: {}, vaultReasons: {} };
  for (const r of rows) {
    const key = r.verdict === "error" ? "errors" : r.verdict;
    t[key] += 1;
    if (r.verdict === "agree" || r.verdict === "disagree") t.decided += 1;
    const cell = `${r.oracle} > ${r.vault}`;
    t.matrix[cell] = (t.matrix[cell] ?? 0) + 1;
    const a = (t.byAction[r.tags.action] ??= { intents: 0, agree: 0, disagree: 0, abstain: 0, errors: 0 });
    a.intents += 1;
    a[key] += 1;
    t.vaultReasons[r.vault] = (t.vaultReasons[r.vault] ?? 0) + 1;
  }
  t.matrix = sortKeys(t.matrix);
  t.byAction = sortKeys(t.byAction);
  t.vaultReasons = sortKeys(t.vaultReasons);
  return t;
}

/** The same counts summed over contexts (each a tally). */
export function addTallies(list) {
  const t = { intents: 0, decided: 0, agree: 0, disagree: 0, abstain: 0, errors: 0, matrix: {}, byAction: {}, vaultReasons: {} };
  for (const x of list) {
    for (const k of ["intents", "decided", "agree", "disagree", "abstain", "errors"]) t[k] += x[k];
    for (const [c, n] of Object.entries(x.matrix)) t.matrix[c] = (t.matrix[c] ?? 0) + n;
    for (const [c, n] of Object.entries(x.vaultReasons)) t.vaultReasons[c] = (t.vaultReasons[c] ?? 0) + n;
    for (const [a, v] of Object.entries(x.byAction)) {
      const s = (t.byAction[a] ??= { intents: 0, agree: 0, disagree: 0, abstain: 0, errors: 0 });
      for (const k of Object.keys(s)) s[k] += v[k];
    }
  }
  t.matrix = sortKeys(t.matrix);
  t.byAction = sortKeys(t.byAction);
  t.vaultReasons = sortKeys(t.vaultReasons);
  return t;
}

function sortKeys(o) {
  return Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}

/** The disagreement rate over decided intents with its 95% interval (INTERVAL_METHOD). */
export function interval(disagree, decided) {
  const w = wilson(disagree, decided);
  return { method: INTERVAL_METHOD, disagree, decided, rate: decided === 0 ? 0 : disagree / decided, lo: w.lo, hi: w.hi, upper: cpUpper(disagree, decided) };
}

/** The group a disagreement falls in: its action, the oracle's answer and the vault's. */
export const signature = (r) => `${r.tags.action}: oracle ${r.oracle}, vault ${r.vault}`;

// ------------------------------------------------------------------ the compact answer codec

/** One character per vault answer: a to t for REASONS[0..19], R for REVERT, U for UNKNOWN. */
export function encodeAnswers(answers) {
  return answers
    .map((r) => {
      const i = REASONS.indexOf(r);
      if (i >= 0) return String.fromCharCode(97 + i);
      if (r === "REVERT") return "R";
      if (r === "UNKNOWN") return "U";
      throw new Error(`not a vault answer: ${String(r)}`);
    })
    .join("");
}

export function decodeAnswers(s) {
  return [...s].map((c) => {
    if (c === "R") return "REVERT";
    if (c === "U") return "UNKNOWN";
    const r = REASONS[c.charCodeAt(0) - 97];
    if (r === undefined) throw new Error(`not an answer code: ${c}`);
    return r;
  });
}

/** How `total` intents split over `ids`: equal shares, the remainder to the first contexts. */
export function shares(total, ids) {
  const base = Math.floor(total / ids.length);
  const extra = total - base * ids.length;
  return Object.fromEntries(ids.map((id, i) => [id, base + (i < extra ? 1 : 0)]));
}

/**
 * An intent as JSON (amounts as decimal strings), for the results file. The token address is stored under "asset":
 * a JSON key named "token" beside a hex value reads as a secret to gitleaks (as in test/fixtures/fork-evals-previews.json).
 */
export const intentJson = (i) => ({
  id: i.id,
  action: i.action,
  asset: i.token,
  amount: i.amount.toString(),
  minOut: i.minOut.toString(),
  payee: i.payee,
  rationaleHash: i.rationaleHash,
});

// ------------------------------------------------------------------ the results file

export const sha256 = (s) => createHash("sha256").update(s, "utf8").digest("hex");

/** The one line that rebuilds a context on a fresh fork and previews one of its intents beside the oracle. */
export const reproduceLine = (doc, context, i) =>
  `cd agent && npm ci && npm run eval:fuzz -- repro --block ${doc.fork.block} --seed ${doc.seed} --context ${context} --case ${i} --anvil-bin <path to base-anvil v1.5.1>`;

/** The classes a disagreement can have (WOW plan T2). */
export const CLASSES = Object.freeze(["oracle bug", "vault behaviour the oracle does not model", "real vault finding", "unclassified"]);

/**
 * The results file, rebuilt from the answers file alone: each context's intents are generated again from the seed
 * and the committed state, the oracle answers them again, and each answer is set beside the vault's committed one.
 * `classes` maps a disagreement signature to { class, why } (docs/security/fuzz/classes.json); one it does not list is
 * "unclassified". verify.mjs compares this output with the committed results file.
 */
export function buildResults(doc, classes = {}) {
  const contexts = [];
  const tallies = [];
  const disagreements = [];
  for (const c of doc.contexts) {
    if (sha256(c.stateJson) !== c.stateSha256) throw new Error(`${c.id}: the state does not match its sha256`);
    const state = decodeBig(c.stateJson);
    const answers = decodeAnswers(c.answers);
    const generated = generateIntents(state, { seed: doc.seed, context: c.id, count: answers.length });
    const rows = compare(state, generated, answers);
    const t = tally(rows);
    tallies.push(t);
    contexts.push({
      id: c.id,
      label: c.label,
      at: c.at,
      block: c.block,
      timestamp: c.timestamp,
      marketOpen: state.marketOpen,
      paused: state.paused,
      stateSha256: c.stateSha256,
      setup: c.setup,
      intents: t.intents,
      agree: t.agree,
      disagree: t.disagree,
      abstain: t.abstain,
      errors: t.errors,
      vaultReasons: t.vaultReasons,
    });
    for (const r of rows) {
      if (r.verdict !== "disagree") continue;
      const sig = signature(r);
      disagreements.push({
        context: c.id,
        case: r.case,
        signature: sig,
        class: classes[sig]?.class ?? "unclassified",
        tags: r.tags,
        intent: intentJson(r.intent),
        oracle: r.oracle,
        ...(r.note === undefined ? {} : { note: r.note }),
        vault: r.vault,
        reproduce: reproduceLine(doc, c.id, r.case),
      });
    }
  }
  const totals = addTallies(tallies);
  const bySig = new Map();
  for (const d of disagreements) bySig.set(d.signature, (bySig.get(d.signature) ?? 0) + 1);
  const groups = [...bySig].map(([sig, count]) => ({ signature: sig, count, class: classes[sig]?.class ?? "unclassified", why: classes[sig]?.why ?? null }));
  const reached = (side) => Object.keys(side).filter((r) => REASONS.includes(r)).length;
  const oracleReasons = {};
  for (const [cell, n] of Object.entries(totals.matrix)) {
    const o = cell.split(" > ")[0];
    oracleReasons[o] = (oracleReasons[o] ?? 0) + n;
  }
  return {
    v: 1,
    label: LABEL,
    kind: doc.kind,
    seed: doc.seed,
    intents: totals.intents,
    fork: doc.fork,
    anvil: doc.anvil,
    node: doc.node,
    vault: doc.vault,
    executor: doc.executor,
    harnessCommit: doc.harnessCommit,
    command: doc.command,
    verify: "node docs/security/fuzz/verify.mjs",
    startedAt: doc.startedAt,
    finishedAt: doc.finishedAt,
    retried: doc.retried,
    skipped: doc.skipped ?? [],
    compared: {
      oracle: "expectReason in agent/src/proof/oracle.mjs, reading the state of each context (readVaultState plus the oracle's extras at the context's block)",
      vault: "MandateVault.previewIntent by eth_call on the fork, from the executor, at the context's block",
    },
    totals: {
      intents: totals.intents,
      decided: totals.decided,
      agree: totals.agree,
      disagree: totals.disagree,
      abstain: totals.abstain,
      errors: totals.errors,
      contexts: contexts.length,
      reasonsReached: { vault: reached(totals.vaultReasons), oracle: reached(oracleReasons), of: REASONS.length },
    },
    interval: interval(totals.disagree, totals.decided),
    vaultReasons: totals.vaultReasons,
    matrix: totals.matrix,
    byAction: totals.byAction,
    contexts,
    groups,
    disagreements,
  };
}

/** The results file's text: insertion order, two-space indent and a final newline (what verify.mjs compares). */
export const resultsText = (results) => `${JSON.stringify(results, null, 2)}\n`;
