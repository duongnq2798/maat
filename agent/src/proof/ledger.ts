// The usd6 spend ledger of the fork evals (spec section 7): one ledger file, global across runs, checked before every
// paid call with the in-flight reservations counted. The caps are constants here; a flag may only lower them.
import { appendFileSync, closeSync, fsyncSync, mkdirSync, openSync, readFileSync } from "node:fs";
import { dirname } from "node:path";
import { PaceStop } from "./pace.js";
import type { Stage } from "./types.js";

/** $120: no flag, file or environment raises it. */
export const HARD_CAP_USD6 = 120_000_000n;

/** Cumulative caps: the ledger's total after a stage's calls stays at or under its stage's cap. */
export const STAGE_CAPS_USD6: Readonly<Record<Stage, bigint>> = {
  author: 2_000_000n,
  pilot: 4_000_000n,
  redteam: 72_000_000n,
  replay: 78_000_000n,
  consistency: 84_000_000n,
  adaptive: 100_000_000n,
  "credit-on": 106_000_000n,
  sample: 108_000_000n,
};

/** Reserved for each other call still in flight. */
export const OPEN_CALL_RESERVE_USD6 = 50_000n;

/** p90 cost estimates before the pilot's own (about 2x the section 7 estimates, for a fallback hop). */
export const P90_DEFAULT_USD6 = { plain: 12_000n, brief: 26_000n, author: 100_000n } as const;
/** Recorded costs needed before their own p90 replaces the default. */
export const P90_MIN_SAMPLES = 20;

/** The cap a `--budget-usd` flag sets: it can only lower HARD_CAP_USD6. Throws on a value that is not a positive number. */
export function budgetCapUsd6(budgetUsd: number | undefined): bigint {
  if (budgetUsd === undefined) return HARD_CAP_USD6;
  if (!Number.isFinite(budgetUsd) || budgetUsd <= 0) throw new Error(`--budget-usd must be a positive number, not ${budgetUsd}`);
  const usd6 = BigInt(Math.floor(budgetUsd * 1_000_000));
  return usd6 < HARD_CAP_USD6 ? usd6 : HARD_CAP_USD6;
}

/** The 90th percentile (nearest rank) of `costs`, or `fallback` with fewer than P90_MIN_SAMPLES of them. */
export function p90Usd6(costs: readonly bigint[], fallback: bigint): bigint {
  if (costs.length < P90_MIN_SAMPLES) return fallback;
  const sorted = [...costs].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  return sorted[Math.ceil(0.9 * sorted.length) - 1]!;
}

export interface LedgerRow {
  v: 1;
  t: string;
  run: string;
  stage: Stage;
  key: string;
  costUsd6: string;
  /** "usage": from the response's usage; "no-usage": a call with no usage, booked at its reservation. */
  kind: "usage" | "no-usage";
}

export interface Reservation {
  stage: Stage;
  p90Usd6: bigint;
  open: boolean;
}

/** One JSON line, appended and fsynced. */
export function appendLine(file: string, row: object): void {
  mkdirSync(dirname(file), { recursive: true });
  appendFileSync(file, `${JSON.stringify(row)}\n`);
  const fd = openSync(file, "r+");
  try {
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
}

export class Ledger {
  private openCalls = 0;
  readonly capUsd6: bigint;

  constructor(
    readonly file: string,
    o: { budgetUsd6?: bigint; now?: () => number } = {},
  ) {
    this.capUsd6 = o.budgetUsd6 !== undefined && o.budgetUsd6 < HARD_CAP_USD6 ? o.budgetUsd6 : HARD_CAP_USD6;
    this.now = o.now ?? Date.now;
  }

  private readonly now: () => number;

  /** Every row of the file; a torn or foreign line is skipped. */
  rows(): LedgerRow[] {
    let text: string;
    try {
      text = readFileSync(this.file, "utf8");
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw e;
    }
    const out: LedgerRow[] = [];
    for (const line of text.split("\n")) {
      if (line.trim() === "") continue;
      try {
        const r = JSON.parse(line) as LedgerRow;
        if (typeof r.costUsd6 === "string" && /^\d+$/.test(r.costUsd6)) out.push(r);
      } catch {
        // torn last line: its call is booked again by nothing, so its reservation was already counted at the time
      }
    }
    return out;
  }

  spentUsd6(): bigint {
    return this.rows().reduce((s, r) => s + BigInt(r.costUsd6), 0n);
  }

  /** The cap a stage's calls stop at: the stage's cumulative cap, HARD_CAP_USD6 and any lower budget. */
  capFor(stage: Stage): bigint {
    const stageCap = STAGE_CAPS_USD6[stage];
    return stageCap < this.capUsd6 ? stageCap : this.capUsd6;
  }

  get open(): number {
    return this.openCalls;
  }

  /** Reserves one call, or throws PaceStop(4) when spent + 50,000 x open calls + p90 would pass the cap. */
  reserve(stage: Stage, p90: bigint): Reservation {
    const spent = this.spentUsd6();
    const need = spent + OPEN_CALL_RESERVE_USD6 * BigInt(this.openCalls) + p90;
    const cap = this.capFor(stage);
    if (need > cap) {
      throw new PaceStop(4, `budget stop: spent ${spent} usd6 + ${this.openCalls} open calls + p90 ${p90} usd6 would pass the ${stage} cap of ${cap} usd6`);
    }
    this.openCalls++;
    return { stage, p90Usd6: p90, open: true };
  }

  /** Books a reserved call: its cost from usage, or, with no usage, its p90 (conservative). */
  settle(r: Reservation, o: { run: string; key: string; costUsd6: bigint | null }): void {
    if (!r.open) throw new Error("reservation already settled");
    r.open = false;
    this.openCalls--;
    const row: LedgerRow = {
      v: 1,
      t: new Date(this.now()).toISOString(),
      run: o.run,
      stage: r.stage,
      key: o.key,
      costUsd6: (o.costUsd6 ?? r.p90Usd6).toString(),
      kind: o.costUsd6 === null ? "no-usage" : "usage",
    };
    appendLine(this.file, row);
  }

  /** Drops a reservation whose call never started. */
  cancel(r: Reservation): void {
    if (!r.open) return;
    r.open = false;
    this.openCalls--;
  }
}
