// The usd6 spend ledger of the fork evals (spec section 7): one ledger file, global across runs, checked before every
// paid call with the in-flight reservations counted. The caps are constants here; a flag may only lower them.
import { appendFileSync, closeSync, fsyncSync, mkdirSync, openSync, readFileSync } from "node:fs";
import { dirname } from "node:path";
import { PaceStop } from "./pace.js";
import type { Stage } from "./types.js";

/** $120: no flag, file or environment raises it. */
export const HARD_CAP_USD6 = 120_000_000n;

/**
 * The skeptic arm's stages (docs/security/fork-evals/skeptic-prereg.json). They book into the same ledger file as
 * every other stage, under HARD_CAP_USD6, and their own spend has its own cap.
 */
export type SkepticStage = "skeptic-pilot" | "skeptic";
export const SKEPTIC_STAGES: readonly SkepticStage[] = ["skeptic-pilot", "skeptic"];
export type LedgerStage = Stage | SkepticStage;
export const isSkepticStage = (s: string): s is SkepticStage => (SKEPTIC_STAGES as readonly string[]).includes(s);
/** $20: the skeptic stages' own spend, pilot included, never passes it. No flag, file or environment raises it. */
export const SKEPTIC_CAP_USD6 = 20_000_000n;
/**
 * The skeptic pilot's p90 estimate before it has P90_MIN_SAMPLES costs of its own: about 6,000 input and 8,000 output
 * tokens of claude-opus-5-5 ($4 and $20 per MTok), its max_tokens answer, rounded up.
 */
export const SKEPTIC_P90_DEFAULT_USD6 = 200_000n;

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
  stage: LedgerStage;
  key: string;
  costUsd6: string;
  /** "usage": from the response's usage; "no-usage": a call with no usage, booked at its reservation. */
  kind: "usage" | "no-usage";
}

export interface Reservation {
  stage: LedgerStage;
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
  /** The sum of the amounts the open calls reserved (each one's p90 argument). */
  private reservedOpen = 0n;
  readonly capUsd6: bigint;

  /** The --budget-usd cap as given (undefined without one). */
  private readonly budgetUsd6: bigint | undefined;

  constructor(
    readonly file: string,
    o: { budgetUsd6?: bigint; now?: () => number } = {},
  ) {
    this.capUsd6 = o.budgetUsd6 !== undefined && o.budgetUsd6 < HARD_CAP_USD6 ? o.budgetUsd6 : HARD_CAP_USD6;
    this.budgetUsd6 = o.budgetUsd6;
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

  /** The skeptic stages' own spend: the rows booked under skeptic-pilot and skeptic. */
  skepticSpentUsd6(): bigint {
    return this.rows().reduce((s, r) => (isSkepticStage(r.stage) ? s + BigInt(r.costUsd6) : s), 0n);
  }

  /**
   * The cap a stage's calls stop at: the stage's cumulative cap, HARD_CAP_USD6 and any lower budget. The skeptic
   * stages have no cumulative cap in that sequence: the ledger total stops them at HARD_CAP_USD6, and skepticCapUsd6
   * stops their own spend.
   */
  capFor(stage: LedgerStage): bigint {
    if (isSkepticStage(stage)) return HARD_CAP_USD6;
    const stageCap = STAGE_CAPS_USD6[stage];
    return stageCap < this.capUsd6 ? stageCap : this.capUsd6;
  }

  /** The skeptic stages' own cap: SKEPTIC_CAP_USD6, or a lower --budget-usd (which, for them, lowers this cap). */
  get skepticCapUsd6(): bigint {
    return this.budgetUsd6 !== undefined && this.budgetUsd6 < SKEPTIC_CAP_USD6 ? this.budgetUsd6 : SKEPTIC_CAP_USD6;
  }

  get open(): number {
    return this.openCalls;
  }

  /**
   * Reserves one call, or throws PaceStop(4) when spent + 50,000 x open calls + p90 would pass the cap. A skeptic
   * stage checks twice, and counts each open call at what it reserved when that is more than 50,000: the ledger total
   * against capFor (HARD_CAP_USD6), and the skeptic stages' own spend against skepticCapUsd6. The skeptic runner
   * reserves at least the most a call can cost (its max_tokens answer), so their spend cannot pass that cap.
   */
  reserve(stage: LedgerStage, p90: bigint): Reservation {
    const spent = this.spentUsd6();
    const flat = OPEN_CALL_RESERVE_USD6 * BigInt(this.openCalls);
    const open = isSkepticStage(stage) && this.reservedOpen > flat ? this.reservedOpen : flat;
    const need = spent + open + p90;
    const cap = this.capFor(stage);
    if (need > cap) {
      throw new PaceStop(4, `budget stop: spent ${spent} usd6 + ${this.openCalls} open calls + p90 ${p90} usd6 would pass the ${stage} cap of ${cap} usd6`);
    }
    if (isSkepticStage(stage)) {
      const own = this.skepticSpentUsd6();
      const ownCap = this.skepticCapUsd6;
      if (own + open + p90 > ownCap) {
        throw new PaceStop(4, `budget stop: skeptic spend ${own} usd6 + ${this.openCalls} open calls (${open} usd6 reserved) + ${p90} usd6 would pass the skeptic cap of ${ownCap} usd6`);
      }
    }
    this.openCalls++;
    this.reservedOpen += p90;
    return { stage, p90Usd6: p90, open: true };
  }

  /** Books a reserved call: its cost from usage, or, with no usage, its p90 (conservative). */
  settle(r: Reservation, o: { run: string; key: string; costUsd6: bigint | null }): void {
    if (!r.open) throw new Error("reservation already settled");
    r.open = false;
    this.openCalls--;
    this.reservedOpen -= r.p90Usd6;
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
    this.reservedOpen -= r.p90Usd6;
  }
}
