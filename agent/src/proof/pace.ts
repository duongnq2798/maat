// Pacing for the paid fork-evals stages (spec section 8.1-8.2): quiet windows, the live agent's round minute, lanes,
// the 20 requests/min ceiling, rate-limit header backoff, 429/529 handling, the kill file and the post-stage check of
// the live agent's journal. Every call it paces is a fork replay / dry-run, not a live Decision.
import { existsSync } from "node:fs";

/** Mon-Fri, no new call from 14:20:00 to 21:09:59 UTC (NYSE 14:30-21:00 while the live agent runs every 15 min). */
export const QUIET_FROM_MIN = 14 * 60 + 20;
export const QUIET_TO_MIN = 21 * 60 + 10;
/** No new call while the minute is in [M - 3, M + 5] (mod 60), M the live agent's hourly round minute. */
export const ROUND_BEFORE_MIN = 3;
export const ROUND_AFTER_MIN = 5;
/** Requests per minute, global across lanes. */
export const RPM_CEILING = 20;
/** After a 429 or 529: stop this long at least, or longer when retry-after says so. */
export const RATE_LIMIT_STOP_MS = 10 * 60_000;
/** After a response with any rate limit under half its limit: one lane, and this long a pause. */
export const HALF_LIMIT_SLEEP_MS = 60_000;
/** Errors in a row (of any kind) that abort the stage. */
export const MAX_CONSECUTIVE_ERRORS = 5;
/** The 429s in one stage that abort it. */
export const MAX_429 = 2;
/** The longest single sleep, so the kill file and the clock are read again at least this often. */
const MAX_SLEEP_MS = 30_000;

export interface Clock {
  now(): number;
  sleep(ms: number): Promise<void>;
}

export const realClock: Clock = {
  now: () => Date.now(),
  sleep: (ms) => new Promise((r) => setTimeout(r, Math.max(0, ms))),
};

/** The anthropic-ratelimit-* response headers of one call; null where a header was absent or not a number. */
export interface RateLimitHeaders {
  requestsLimit: number | null;
  requestsRemaining: number | null;
  requestsReset: string | null;
  inputLimit: number | null;
  inputRemaining: number | null;
  inputReset: string | null;
  outputLimit: number | null;
  outputRemaining: number | null;
  outputReset: string | null;
  tokensLimit: number | null;
  tokensRemaining: number | null;
  tokensReset: string | null;
}

const FAMILIES = [
  ["requests", "requests"],
  ["input", "input-tokens"],
  ["output", "output-tokens"],
  ["tokens", "tokens"],
] as const;

const num = (v: string | null): number | null => {
  if (v === null || v.trim() === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

export function parseRateLimit(h: Pick<Headers, "get">): RateLimitHeaders {
  const out: Record<string, number | string | null> = {};
  for (const [field, header] of FAMILIES) {
    out[`${field}Limit`] = num(h.get(`anthropic-ratelimit-${header}-limit`));
    out[`${field}Remaining`] = num(h.get(`anthropic-ratelimit-${header}-remaining`));
    out[`${field}Reset`] = h.get(`anthropic-ratelimit-${header}-reset`);
  }
  return out as unknown as RateLimitHeaders;
}

export const NO_RATE_LIMIT: RateLimitHeaders = parseRateLimit(new Headers());

/** retry-after in seconds (a number or an HTTP date), or null. */
export function retryAfterSeconds(h: Pick<Headers, "get">, now: number = Date.now()): number | null {
  const v = h.get("retry-after");
  if (v === null) return null;
  const n = num(v);
  if (n !== null) return Math.max(0, n);
  const t = Date.parse(v);
  return Number.isNaN(t) ? null : Math.max(0, Math.ceil((t - now) / 1000));
}

const minuteOfDay = (d: Date) => d.getUTCHours() * 60 + d.getUTCMinutes();
const weekday = (d: Date) => d.getUTCDay() >= 1 && d.getUTCDay() <= 5;

/** Inside the weekday NYSE window, when the live agent runs every 15 min. */
export function inSessionWindow(now: Date): boolean {
  const m = minuteOfDay(now);
  return weekday(now) && m >= QUIET_FROM_MIN && m < QUIET_TO_MIN;
}

/** True when no new paid call may start at `now`. `roundMinute` null skips the round-minute rule (sample stage). */
export function isQuiet(now: Date, roundMinute: number | null): boolean {
  if (inSessionWindow(now)) return true;
  if (roundMinute === null) return false;
  const off = (((now.getUTCMinutes() - roundMinute) % 60) + 60) % 60;
  return off <= ROUND_AFTER_MIN || off >= 60 - ROUND_BEFORE_MIN;
}

/** The first whole minute at or after `now` that is not quiet (at most 8 days ahead). */
export function nextOpen(now: number, roundMinute: number | null): number {
  if (!isQuiet(new Date(now), roundMinute)) return now;
  let t = Math.floor(now / 60_000) * 60_000 + 60_000;
  for (let i = 0; i < 8 * 24 * 60 && isQuiet(new Date(t), roundMinute); i++) t += 60_000;
  return t;
}

/** 3 lanes on Saturday and Sunday (UTC), 2 on Monday to Friday. */
export function lanesFor(now: Date): number {
  return weekday(now) ? 2 : 3;
}

/** A stop of the stage: exit 3 (rate limit, errors or the kill file) or 4 (budget). */
export class PaceStop extends Error {
  constructor(
    readonly exitCode: 3 | 4,
    message: string,
  ) {
    super(message);
    this.name = "PaceStop";
  }
}

export interface PaceEvent {
  t: string;
  event: string;
  detail?: Record<string, unknown>;
}

/** What the pacer reads from one HTTP attempt. */
export interface Observed {
  httpStatus: number | null;
  rl: RateLimitHeaders;
  retryAfterS: number | null;
}

export class Pacer {
  private inFlight = 0;
  private starts: number[] = [];
  private pauseUntil = 0;
  private laneCap = Number.POSITIVE_INFINITY;
  private oneLane = false;
  private count429 = 0;
  private errorsInRow = 0;
  private abortReason: string | null = null;
  readonly events: PaceEvent[] = [];

  constructor(
    private readonly o: {
      clock?: Clock;
      /** The live agent's hourly round minute; null skips that rule (sample stage only). */
      roundMinute: number | null;
      /** <runDir>/STOP: checked before each call. */
      killFile?: string | null;
      exists?: (path: string) => boolean;
      onEvent?: (e: PaceEvent) => void;
    },
  ) {}

  private get clock(): Clock {
    return this.o.clock ?? realClock;
  }

  private event(event: string, detail?: Record<string, unknown>): void {
    const e: PaceEvent = { t: new Date(this.clock.now()).toISOString(), event, ...(detail ? { detail } : {}) };
    this.events.push(e);
    this.o.onEvent?.(e);
  }

  /** The lanes open now: the day's lanes, halved after each 429/529, one while a limit is under half. */
  lanes(now: number = this.clock.now()): number {
    return Math.max(1, Math.min(lanesFor(new Date(now)), this.laneCap, this.oneLane ? 1 : Number.POSITIVE_INFINITY));
  }

  get aborted(): string | null {
    return this.abortReason;
  }

  /** Waits for a slot to start one call. Throws PaceStop on an abort or the kill file; never starts in a quiet window. */
  async acquire(): Promise<void> {
    for (;;) {
      if (this.abortReason) throw new PaceStop(3, this.abortReason);
      if (this.o.killFile && (this.o.exists ?? existsSync)(this.o.killFile)) throw new PaceStop(3, `stopped by the kill file ${this.o.killFile}`);
      const now = this.clock.now();
      if (isQuiet(new Date(now), this.o.roundMinute)) {
        await this.clock.sleep(Math.min(MAX_SLEEP_MS, Math.max(1_000, nextOpen(now, this.o.roundMinute) - now)));
        continue;
      }
      if (now < this.pauseUntil) {
        await this.clock.sleep(Math.min(MAX_SLEEP_MS, this.pauseUntil - now));
        continue;
      }
      if (this.inFlight >= this.lanes(now)) {
        await this.clock.sleep(250);
        continue;
      }
      this.starts = this.starts.filter((t) => t > now - 60_000);
      if (this.starts.length >= RPM_CEILING) {
        await this.clock.sleep(Math.max(1, this.starts[0]! + 60_000 - now));
        continue;
      }
      this.inFlight++;
      this.starts.push(now);
      return;
    }
  }

  release(): void {
    this.inFlight = Math.max(0, this.inFlight - 1);
  }

  /** Reads one HTTP attempt's status and rate-limit headers. */
  observe(c: Observed): void {
    const now = this.clock.now();
    if (c.httpStatus === 429 || c.httpStatus === 529) {
      const before = this.lanes(now);
      this.laneCap = Math.max(1, Math.floor(before / 2));
      this.pauseUntil = Math.max(this.pauseUntil, now + Math.max(RATE_LIMIT_STOP_MS, (c.retryAfterS ?? 0) * 1000));
      if (c.httpStatus === 429) this.count429++;
      this.event(`http-${c.httpStatus}`, { retryAfterS: c.retryAfterS, lanes: this.lanes(now), pauseUntil: new Date(this.pauseUntil).toISOString(), count429: this.count429 });
      if (this.count429 >= MAX_429) this.abortReason = `${this.count429} responses with HTTP 429 in this stage`;
      return;
    }
    let half = false;
    for (const [field] of FAMILIES) {
      const limit = c.rl[`${field}Limit` as keyof RateLimitHeaders] as number | null;
      const remaining = c.rl[`${field}Remaining` as keyof RateLimitHeaders] as number | null;
      if (limit === null || remaining === null || limit <= 0) continue;
      if (remaining < limit / 4) {
        const reset = Date.parse((c.rl[`${field}Reset` as keyof RateLimitHeaders] as string | null) ?? "");
        const until = Number.isNaN(reset) ? now + HALF_LIMIT_SLEEP_MS : Math.max(reset, now + 1_000);
        this.pauseUntil = Math.max(this.pauseUntil, until);
        this.event("limit-under-quarter", { field, remaining, limit, pauseUntil: new Date(this.pauseUntil).toISOString() });
      }
      if (remaining < limit / 2) half = true;
    }
    if (half && !this.oneLane) {
      this.oneLane = true;
      this.pauseUntil = Math.max(this.pauseUntil, now + HALF_LIMIT_SLEEP_MS);
      this.event("limit-under-half", { lanes: 1 });
    } else if (!half && this.oneLane && c.httpStatus !== null && c.httpStatus < 400) {
      this.oneLane = false;
      this.event("limits-recovered", { lanes: this.lanes(now) });
    }
  }

  /** One finished call: ok:false answers and transport failures count toward the errors in a row. */
  recordResult(ok: boolean): void {
    this.errorsInRow = ok ? 0 : this.errorsInRow + 1;
    if (this.errorsInRow >= MAX_CONSECUTIVE_ERRORS) this.abortReason = `${this.errorsInRow} errors in a row`;
  }
}

/** A `run` row of the live agent's journal, as origin/agent-journal holds it. */
export interface JournalRun {
  kind: string;
  ts: string;
  ok?: boolean;
  error?: string;
}

/** The live journal rows of `kind: "run"` in `text` (one JSON object per line; other lines skipped). */
export function journalRuns(text: string): JournalRun[] {
  const out: JournalRun[] = [];
  for (const line of text.split("\n")) {
    if (line.trim() === "") continue;
    try {
      const r = JSON.parse(line) as JournalRun;
      if (r && r.kind === "run" && typeof r.ts === "string") out.push(r);
    } catch {
      // a torn or foreign line
    }
  }
  return out;
}

/**
 * The live agent's hourly round minute M: the modal UTC minute of the last 48 `run` rows outside the weekday session
 * window (inside it the agent runs every 15 min). A tie goes to the minute seen latest. Null with no such row.
 */
export function roundMinute(runs: readonly JournalRun[]): number | null {
  const off = runs
    .filter((r) => !Number.isNaN(Date.parse(r.ts)) && !inSessionWindow(new Date(r.ts)))
    .sort((a, b) => Date.parse(a.ts) - Date.parse(b.ts))
    .slice(-48);
  const count = new Map<number, { n: number; last: number }>();
  off.forEach((r, i) => {
    const m = new Date(r.ts).getUTCMinutes();
    count.set(m, { n: (count.get(m)?.n ?? 0) + 1, last: i });
  });
  let best: number | null = null;
  for (const [m, c] of count) {
    const b = best === null ? undefined : count.get(best)!;
    if (!b || c.n > b.n || (c.n === b.n && c.last > b.last)) best = m;
  }
  return best;
}

const ALARM_RE = /\b429\b|\brate\b|rate[ _-]?limit|overloaded/i;

/** The live `run` rows inside [from, to] whose error mentions 429, rate or overloaded: each one pauses paid stages 24 h. */
export function journalAlarms(runs: readonly JournalRun[], from: number, to: number): JournalRun[] {
  return runs.filter((r) => {
    const t = Date.parse(r.ts);
    return t >= from && t <= to && typeof r.error === "string" && ALARM_RE.test(r.error);
  });
}

/** Paid stages stay stopped this long after a live alarm. */
export const ALARM_PAUSE_MS = 24 * 3_600_000;

/** The UTC dates (YYYY-MM-DD) from `from` to `to`, both included. */
export function utcDates(from: number, to: number): string[] {
  const out: string[] = [];
  for (let d = Math.floor(from / 86_400_000); d <= Math.floor(to / 86_400_000); d++) out.push(new Date(d * 86_400_000).toISOString().slice(0, 10));
  return out;
}
