import { localTime, nextOpen, WEEKDAY_NAMES } from "@/content/calendar";
import type { ActionName } from "@/content/decisions";
import type { CheckMark } from "@/content/engine";
import { FACTS } from "@/content/facts";
import { clockLabel } from "@/content/format";
import { REASON_AT, type ReasonAt, type ReasonCode } from "@/content/reasons";

/** Whether `action` is a trade, a BUY or a SELL: the only actions the nine checks weigh (weighMarks' `trade`). */
export const isTrade = (action: ActionName) => action === "BUY" || action === "SELL";

/**
 * The nine ticks for a Decision or a preview: PASS for each check the trade passed, FAIL at the check that refused it,
 * SKIP (unlit) for every check after it or never run. OK lights all nine. The ticks draw a trade's path only, so for
 * an action other than BUY or SELL (`trade` false), which the vault checks by its own list, they stay unlit whatever
 * the vault answered.
 */
export function weighMarks(reason: ReasonCode, trade = true): CheckMark[] {
  const n = FACTS.checksPerTrade.value;
  const at: ReasonAt = !trade ? { after: 0 } : reason === "OK" ? { after: n } : REASON_AT[reason];
  const passed = "check" in at ? at.check - 1 : at.after;
  return Array.from({ length: n }, (_, i): CheckMark => (i < passed ? "PASS" : "check" in at && i === passed ? "FAIL" : "SKIP"));
}

/**
 * When the beam tips, in ms from the class flip that starts a weighing (app/globals.css, .weighing): as the tick of the
 * failing check lights, or right after the last tick a reason outside the nine leaves lit. Each tick lights 160 ms after
 * the one before it, the first at 120 ms, and the beam follows its tick by 20 ms.
 */
export function tipAtMs(marks: readonly CheckMark[]): number {
  const lit = marks.filter((m) => m === "PASS").length;
  return 140 + 160 * lit;
}

/** "opens Mon 09:30 ET": the first NYSE open after `ts`, from the repo's copy of the contract's calendar. */
export function opensText(ts: number): string {
  const open = localTime(nextOpen(ts));
  return `opens ${(WEEKDAY_NAMES[open.weekday] ?? "").slice(0, 3)} ${clockLabel(open.minuteOfDay)} ET`;
}
