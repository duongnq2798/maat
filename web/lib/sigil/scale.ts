import {
  isoOfDay,
  holidayName,
  localTime,
  sessionWindow,
} from "@/content/calendar";
import { DECISION_PAGES, decisionLine } from "@/content/decision-pages";
import { clockLabel } from "@/content/format";
import { recordWhen } from "@/content/record";
import { REASON_AT, type RefusalCode } from "@/content/reasons";
import { type RecordedSigil, RECORDED_SIGILS, SENDER_PHRASE } from "./record";
import { FEATURED, splitVerdict } from "./wall";

/**
 * The record the band's scale weighs (the Night Hall's living band, PR 2b; the winning prototype's "Spec 6.2 draft",
 * sections 6.2.4 and 6.2.5): one row per recorded Decision, mapped over DECISION_PAGES and built here, on the server, from
 * the repo's own modules. Nothing in it is typed and nothing is simulated: the motion only replays these rows, and every
 * caption begins "Recorded № n".
 */
export interface ScaleRow {
  n: number;
  kind: RecordedSigil["kind"];
  /** The order in the pan, as the ledger writes it (decisionLine): "BUY GOOGLc $4.68", "Compute bill $1.00". */
  chip: string;
  /** The caption's first line: "Recorded № 3 · Thu 26 Nov 21:14 ET · proposed by Claude". */
  said: string;
  /** The market at that minute, from that day's NYSE session (rules below); empty for a payment. */
  market: string;
  /** The vault's answer in the tile's words: "Refused · Market closed", "Paid · All checks passed". */
  answer: string;
  /** The nine check lamps, as the vault ran them: P passed, F the check that refused, S not reached. */
  ticks: string;
  /** The minute of the New York day the block was made. */
  minute: number;
  /** That day's regular NYSE session in minutes, or null when NYSE was closed all day (a holiday, a weekend). */
  session: readonly [number, number] | null;
}

/**
 * Where the market stood at a minute of an ET day, in words, from calendar.ts's session window. "Early" is written when
 * the session closes before 16:00. `clock` writes a minute of the day: the band's 24 h "13:00" by default, the hero's
 * "1:00 pm" (content/hero-stage.ts).
 */
export function marketPhrase(
  etDay: number,
  minute: number,
  clock: (minute: number) => string = clockLabel,
): string {
  const holiday = holidayName(etDay);
  if (holiday !== undefined) return `NYSE closed for ${holiday}`;
  const s = sessionWindow(etDay);
  if (s === undefined) return "NYSE closed, weekend";
  const { openMin: o, closeMin: c } = s;
  const early = c < 960 ? " early" : "";
  if (minute < o)
    return o - minute < 60
      ? `${o - minute} min before the ${clock(o)} open`
      : `before the ${clock(o)} open`;
  const after = minute - c;
  if (after === 0) return `at the ${clock(c)}${early} close`;
  if (after > 0)
    return after < 60
      ? `${after} min after the ${clock(c)}${early} close`
      : `after the ${clock(c)}${early} close`;
  if (c - minute <= 30)
    return `${c - minute} min before the ${clock(c)}${early} close`;
  return "NYSE open";
}

/**
 * The lamps a Decision lights, as the strip's Balance lights them: an allowed trade passes all nine; a refusal passes the
 * checks before the one that returned its code (REASON_AT), fails that one and leaves the rest unreached; a code no
 * check returns lights the checks passed before it. A bill is a payment, not a trade's path: no lamp lights.
 */
export function ticksOf(s: RecordedSigil, reason: string): string {
  if (s.kind === "bill") return "S".repeat(9);
  if (s.kind === "allowed") return "P".repeat(9);
  const at = REASON_AT[reason as RefusalCode];
  const lit =
    "check" in at ? "P".repeat(at.check - 1) + "F" : "P".repeat(at.after);
  return lit.padEnd(9, "S");
}

export const SCALE_ROWS: readonly ScaleRow[] = DECISION_PAGES.map((p) => {
  const s = RECORDED_SIGILS.find((x) => x.n === p.n)!;
  const ts = Number(p.log.blockTime);
  const { etDay, minuteOfDay } = localTime(ts);
  const win = sessionWindow(etDay);
  const v = splitVerdict(s.verdict);
  return {
    n: p.n,
    kind: s.kind,
    chip: decisionLine(p),
    said: `Recorded № ${p.n} · ${recordWhen(ts)} · ${SENDER_PHRASE[s.sender]}`,
    market: s.kind === "bill" ? "" : marketPhrase(etDay, minuteOfDay),
    answer: `${v.word} · ${v.reason}`,
    ticks: ticksOf(s, p.row.reason),
    minute: minuteOfDay,
    session: win ? [win.openMin, win.closeMin] : null,
  };
});

/** The Decision the still frame poses and the opening weighs: the featured line's default, Claude's Thanksgiving refusal. */
export const STILL_ROW: ScaleRow = SCALE_ROWS.find(
  (r) => r.n === FEATURED[0]!.n,
)!;

/** The New York day a row's block was made, as an ISO date (for tests). */
export const rowDay = (n: number) =>
  isoOfDay(
    localTime(Number(DECISION_PAGES.find((p) => p.n === n)!.log.blockTime))
      .etDay,
  );
