import type { Hash } from "viem";
import { etOffsetSeconds, regularSession } from "@/content/calendar";
import type { JournalRow } from "@/lib/chain/ledger";

/**
 * The tally of Maat's public agent journal (the agent-journal branch) that content/generated/journal-tally.json holds:
 * how many rounds the agent ran, how many proposed nothing, at what cadence, and what Claude cost per round. Pure: it
 * reads only the rows it is given, which scripts/journal-tally.ts passes after verifyJournal checked the whole hash
 * chain. No clock, no network.
 *
 * Every field counts rows of the journal as published. A round is a `run` row; the counts never say anything about
 * users, money made or market results.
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
  runs: {
    /** Rows of kind `run`: rounds in which Claude weighed the market. */
    n: number;
    /** Rounds whose `ok` is true. */
    ok: number;
    /** Rounds with `proposals` 0: Claude proposed no trade. */
    holds: number;
    /** Rounds with `proposals` above 0. */
    proposing: number;
    /** The sum of `proposals` over every round. */
    proposals: number;
    /** Rounds with `suggestions` above 0 and `proposals` 0: the policy suggested a trade and Claude declined. */
    declined: number;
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
    /** Claude API cost the rounds logged, in millionths of a US dollar: the sum, and the mean per round, rounded. */
    costUsd6: { sum: number; mean: number };
  };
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
  return { ms: Date.parse(f.ts), ts: f.ts, ok: f.ok, proposals: count(row, "proposals"), suggestions: count(row, "suggestions"), costUsd6: BigInt(f.costUsd6) };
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

  const rounds = rows.filter((r) => r.fields.kind === "run").map(roundOf);
  if (rounds.length === 0) throw new Error("the journal has no run row");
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
    (regularSession(Math.floor(prev.ms / 1000)).open ? sessionGaps : offGaps).push(Math.round(gapMs / 60_000));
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
    runs: {
      n: rounds.length,
      ok: rounds.filter((r) => r.ok).length,
      holds: rounds.filter((r) => r.proposals === 0).length,
      proposing: rounds.filter((r) => r.proposals > 0).length,
      proposals: rounds.reduce((s, r) => s + r.proposals, 0),
      declined: rounds.filter((r) => r.suggestions > 0 && r.proposals === 0).length,
      first: timed[0]!.ts,
      last: timed.at(-1)!.ts,
      maxGapSec: Math.round(maxGapMs / 1000),
      cadence: {
        sessionMin: mode(sessionGaps),
        offMin: mode(offGaps),
        sessionRounds: timed.filter((r) => regularSession(Math.floor(r.ms / 1000)).open).length,
      },
      costUsd6: { sum, mean: Math.round(sum / rounds.length) },
    },
    perHour,
    hour0,
  };
}
