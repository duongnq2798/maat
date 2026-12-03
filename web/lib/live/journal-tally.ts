import type { Hash } from "viem";
import { etOffsetSeconds, regularSession } from "@/content/calendar";
import { PROOF_TEAM } from "@/content/proof-team";
import type { JournalRow } from "@/lib/chain/ledger";
import { BLOB_PREFIX } from "@/lib/chain/rationale";

/**
 * The tally of Maat's public agent journal (the agent-journal branch) that content/generated/journal-tally.json holds:
 * how many rounds the agent ran, how many proposed nothing, at what cadence, and what Claude cost per round. Pure: it
 * reads only the rows it is given, which scripts/journal-tally.ts passes after verifyJournal checked the whole hash
 * chain. No clock, no network.
 *
 * Every field counts rows of the journal as published. A round is a `run` row; the counts never say anything about
 * users, money made or market results. `byKind` is raw row kinds: a page shows sends and briefs from `sent` and
 * `briefs`, which say who they came from, never from a bare `byKind` count.
 */
export interface JournalTally {
  /** The hash of the last row tallied: the chain head the counts stand on. */
  head: Hash;
  /** Rows tallied, of every kind. */
  rows: number;
  /** The `ts` of the last row tallied. */
  asOf: string;
  /** Rows by `kind`, keys sorted. */
  byKind: Record<string, number>;
  /** Rows of kind `sent` by who wrote the intent, from the `k` of the blob the row sent (rationale blob spec §2.1). */
  sent: {
    /** No `k`: an intent from an agent round (Claude's proposal, or a brief it adopted). */
    round: number;
    /** `k` "probe": the owner-scheduled $1 probe, not a Claude proposal. */
    probe: number;
    /** `k` "bill": the agent paying its compute bill, text written by the agent's code. */
    bill: number;
  };
  /** Rows of kind `brief`: MaatInbox briefs the agent read, by sender. */
  briefs: {
    /** From a wallet on the owner-approved team list (content/proof-team.ts): team activity, never outside use. */
    team: number;
    /** From any other wallet. Not by itself proof of outside use: /proof's rule also traces team wallets from Base. */
    unlisted: number;
  };
  runs: {
    /** Rows of kind `run`: rounds the agent started. */
    n: number;
    /** Rounds whose `ok` is true: Claude weighed the market and answered. */
    ok: number;
    /** Rounds whose `ok` is false (Claude errored, or was not called): never counted as a hold or a proposal. */
    failed: number;
    /** Ok rounds with `proposals` 0: Claude proposed no trade. */
    holds: number;
    /** Ok rounds with `proposals` above 0. */
    proposing: number;
    /** The sum of `proposals` over the ok rounds. */
    proposals: number;
    /**
     * Ok rounds with `suggestions` above 0 and `proposals` 0: the policy suggested a trade and Claude proposed none,
     * split by whether NYSE's regular session was open at the round. While it is closed the vault refuses any trade,
     * so a closed-market decline is a wait, not a judgment against the policy: a page never shows the two summed.
     */
    declined: { session: number; closed: number };
    /** The earliest round's `ts`. */
    first: string;
    /** The latest round's `ts`. */
    last: string;
    /** The longest time between two consecutive rounds, in whole seconds (rounded). */
    maxGapSec: number;
    cadence: {
      /** The most common gap, in whole minutes, after a round held while NYSE's regular session was open. */
      sessionMin: number | null;
      /** The most common gap, in whole minutes, after a round held while it was closed. */
      offMin: number | null;
      /** Rounds held while NYSE's regular session was open (content/calendar.ts, the port of MarketCalendar). */
      sessionRounds: number;
    };
    /**
     * The Claude cost the agent computed per round from token usage at list prices (agent/src/llm/pricing.ts, rounded
     * up per call), in millionths of a US dollar: the sum, and the mean per round, rounded. Not an Anthropic invoice.
     */
    costUsd6: { sum: number; mean: number };
  };
  /**
   * Every round, in time order (ties keep journal order): `[tsSec, proposed, declinedClosed]`. `tsSec` is the round's
   * `ts` in unix seconds, floored; `proposed` its `proposals` when ok, else 0; `declinedClosed` 1 when it is one of
   * `runs.declined.closed` (ok, the policy suggested, Claude proposed none, NYSE's regular session closed), else 0.
   * The length is `runs.n`; the sums match `runs.proposals` and `runs.declined.closed`.
   */
  rounds: [tsSec: number, proposed: number, declinedClosed: 0 | 1][];
  /** `perHour[i]` = ok rounds in the New York wall-clock hour `hour0 + i`; an hour without one is 0. */
  perHour: number[];
  /** The New York wall-clock hour of the first ok round, counted in hours from 1970-01-01 00:00 ET (see etHour). */
  hour0: number;
}

const ISO_MS_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;
const USD6_RE = /^(?:0|[1-9]\d*)$/;

/**
 * The New York wall-clock hour that holds unix second `ts`, counted in hours from 1970-01-01 00:00 ET: the hours of
 * one ET day are 24 consecutive numbers, so `etHour(ts) - hour0` is a round's place in `perHour`. Uses the DST rule of
 * content/calendar.ts (MarketCalendar's), the same one /now draws its week with.
 */
export function etHour(ts: number): number {
  return Math.floor((ts - etOffsetSeconds(ts)) / 3600);
}

/** The most common value; a tie goes to the smallest, so the answer never depends on row order. Null when empty. */
export function mode(values: readonly number[]): number | null {
  const count = new Map<number, number>();
  for (const v of values) count.set(v, (count.get(v) ?? 0) + 1);
  let best: number | null = null;
  for (const [v, c] of count) {
    const b = best === null ? 0 : count.get(best)!;
    if (c > b || (c === b && best !== null && v < best)) best = v;
  }
  return best;
}

interface Round {
  ms: number;
  /** Whether NYSE's regular session was open at the round. */
  open: boolean;
  ts: string;
  ok: boolean;
  proposals: number;
  suggestions: number;
  costUsd6: bigint;
}

function count(row: JournalRow, field: string): number {
  const v = row.fields[field];
  if (typeof v !== "number" || !Number.isSafeInteger(v) || v < 0) throw new Error(`journal/${row.file} line ${row.line}: ${field} is not a whole number`);
  return v;
}

function roundOf(row: JournalRow): Round {
  const where = `journal/${row.file} line ${row.line}`;
  const f = row.fields;
  // The public branch carries live rounds only; a dry-run round would need its own rule before it is counted.
  if (f.mode !== "live") throw new Error(`${where}: a run row whose mode is ${JSON.stringify(f.mode)}, not "live"`);
  if (typeof f.ts !== "string" || !ISO_MS_RE.test(f.ts) || Number.isNaN(Date.parse(f.ts))) throw new Error(`${where}: ts is not a UTC ISO time`);
  if (typeof f.ok !== "boolean") throw new Error(`${where}: ok is not true or false`);
  if (typeof f.costUsd6 !== "string" || !USD6_RE.test(f.costUsd6)) throw new Error(`${where}: costUsd6 is not a whole number of millionths`);
  const ms = Date.parse(f.ts);
  return { ms, open: regularSession(Math.floor(ms / 1000)).open, ts: f.ts, ok: f.ok, proposals: count(row, "proposals"), suggestions: count(row, "suggestions"), costUsd6: BigInt(f.costUsd6) };
}

/** Who wrote a `sent` row's intent: the `k` of the maat:v1 blob it sent, or "round" when it has none. */
function sentKind(row: JournalRow): "round" | "probe" | "bill" {
  const where = `journal/${row.file} line ${row.line}`;
  const blob = row.fields.blob;
  if (typeof blob !== "string" || !blob.startsWith(BLOB_PREFIX)) throw new Error(`${where}: a sent row without a maat:v1 blob`);
  let k: unknown;
  try {
    k = (JSON.parse(blob.slice(BLOB_PREFIX.length)) as { k?: unknown }).k;
  } catch {
    throw new Error(`${where}: a sent row whose blob is not JSON`);
  }
  if (k === undefined) return "round";
  if (k === "probe" || k === "bill") return k;
  throw new Error(`${where}: a sent row whose blob k is ${JSON.stringify(k)}`);
}

const TEAM: ReadonlySet<string> = new Set(PROOF_TEAM.map((w) => w.address.toLowerCase()));

function briefFromTeam(row: JournalRow): boolean {
  const from = row.fields.from;
  if (typeof from !== "string" || !/^0x[0-9a-fA-F]{40}$/.test(from)) throw new Error(`journal/${row.file} line ${row.line}: a brief row whose from is not an address`);
  return TEAM.has(from.toLowerCase());
}

/** Tallies verified journal rows, in journal order. Throws on an empty list, a run row it cannot read, or no round. */
export function tally(rows: readonly JournalRow[]): JournalTally {
  const last = rows.at(-1);
  if (last === undefined) throw new Error("the journal has no row");
  if (typeof last.fields.ts !== "string") throw new Error(`journal/${last.file} line ${last.line}: ts is not a string`);

  const byKind: Record<string, number> = {};
  for (const r of rows) {
    const kind = typeof r.fields.kind === "string" ? r.fields.kind : "(none)";
    byKind[kind] = (byKind[kind] ?? 0) + 1;
  }

  const sent = { round: 0, probe: 0, bill: 0 };
  for (const r of rows) if (r.fields.kind === "sent") sent[sentKind(r)] += 1;
  const briefRows = rows.filter((r) => r.fields.kind === "brief");
  const team = briefRows.filter(briefFromTeam).length;

  const rounds = rows.filter((r) => r.fields.kind === "run").map(roundOf);
  if (rounds.length === 0) throw new Error("the journal has no run row");
  const ok = rounds.filter((r) => r.ok);
  const declinedOf = (r: Round) => r.ok && r.suggestions > 0 && r.proposals === 0;
  const declined = ok.filter(declinedOf);
  // Journal order is the order the agent wrote; the gaps are taken in time order all the same.
  const timed = [...rounds].sort((a, b) => a.ms - b.ms);

  let maxGapMs = 0;
  const sessionGaps: number[] = [];
  const offGaps: number[] = [];
  for (let i = 1; i < timed.length; i++) {
    const prev = timed[i - 1]!;
    const gapMs = timed[i]!.ms - prev.ms;
    maxGapMs = Math.max(maxGapMs, gapMs);
    // The agent picks its next sleep from whether the market was open in the round it just ran (scheduler.ts).
    (prev.open ? sessionGaps : offGaps).push(Math.round(gapMs / 60_000));
  }

  const costSum = rounds.reduce((s, r) => s + r.costUsd6, 0n);
  if (costSum > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("the cost sum is not a safe integer");
  const sum = Number(costSum);

  const okHours = timed.filter((r) => r.ok).map((r) => etHour(Math.floor(r.ms / 1000)));
  const hour0 = okHours[0] ?? etHour(Math.floor(timed[0]!.ms / 1000));
  const perHour = okHours.length === 0 ? [] : new Array<number>(okHours.at(-1)! - hour0 + 1).fill(0);
  for (const h of okHours) perHour[h - hour0]! += 1;

  return {
    head: last.hash,
    rows: rows.length,
    asOf: last.fields.ts,
    byKind: Object.fromEntries(Object.entries(byKind).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))),
    sent,
    briefs: { team, unlisted: briefRows.length - team },
    runs: {
      n: rounds.length,
      ok: ok.length,
      failed: rounds.length - ok.length,
      holds: ok.filter((r) => r.proposals === 0).length,
      proposing: ok.filter((r) => r.proposals > 0).length,
      proposals: ok.reduce((s, r) => s + r.proposals, 0),
      declined: { session: declined.filter((r) => r.open).length, closed: declined.filter((r) => !r.open).length },
      first: timed[0]!.ts,
      last: timed.at(-1)!.ts,
      maxGapSec: Math.round(maxGapMs / 1000),
      cadence: {
        sessionMin: mode(sessionGaps),
        offMin: mode(offGaps),
        sessionRounds: timed.filter((r) => r.open).length,
      },
      costUsd6: { sum, mean: Math.round(sum / rounds.length) },
    },
    rounds: timed.map((r) => [Math.floor(r.ms / 1000), r.ok ? r.proposals : 0, declinedOf(r) && !r.open ? 1 : 0]),
    perHour,
    hour0,
  };
}
