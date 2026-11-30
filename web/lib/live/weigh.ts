import { localTime, nextOpen, WEEKDAY_NAMES } from "@/content/calendar";
import type { CheckMark } from "@/content/engine";
import { FACTS } from "@/content/facts";
import { clockLabel } from "@/content/format";
import type { ReasonCode, RefusalCode } from "@/content/reasons";

/**
 * Where a trade meets a refusal on its way through the vault's nine checks (CHECK_LABELS, in MandateVault._check's
 * order). `check` is the check, 1 to 9, that returns the reason. A reason that none of the nine returns has `after`
 * instead: how many of the nine a trade has passed when the vault returns it (WOW plan V1).
 */
export type ReasonAt = { readonly check: number } | { readonly after: number };

/**
 * Every refusal code, placed on a BUY's or SELL's path through MandateVault._check and GuardLib.checkMarket
 * (contracts/src). The rules:
 * - One of the nine checks returns it: that check. A code two checks can return takes the earlier one, so the Balance
 *   never lights a check the trade may not have reached: BAD_PRICE is check 5's when the feed cannot be read and check
 *   7's when the pool's TWAP cannot, and previewIntent's answer does not say which.
 * - The vault returns it before check 1 (VAULT_PAUSED): after 0.
 * - It is the balance test between checks 7 and 8, which is not one of the nine (INSUFFICIENT_BALANCE, as the
 *   simulator's spec places it): after 7.
 * - It comes from execution, after all nine passed (SWAP_FAILED, and TRANSFER_FAILED when a trade's approve fails):
 *   after 9.
 * - Only a payment or a credit action can return it (ACTION_NOT_SUPPORTED, PAYEE_NOT_ALLOWED, CREDIT_FAILED,
 *   HEALTH_FACTOR_LOW, DERISK_WINDOW): those actions run none of the nine, so after 0.
 */
export const REASON_AT: Readonly<Record<RefusalCode, ReasonAt>> = {
  VAULT_PAUSED: { after: 0 },
  ACTION_NOT_SUPPORTED: { after: 0 },
  TOKEN_NOT_ALLOWED: { check: 1 },
  TOKEN_PAUSED: { check: 2 },
  POLICY_BLOCKED: { check: 3 },
  MARKET_CLOSED: { check: 4 },
  FEED_STALE: { check: 5 },
  BAD_PRICE: { check: 5 },
  MULTIPLIER_COOLDOWN: { check: 6 },
  PREMIUM_TOO_HIGH: { check: 7 },
  SIZE_LIMIT: { check: 8 },
  CONCENTRATION: { check: 9 },
  PAYEE_NOT_ALLOWED: { after: 0 },
  INSUFFICIENT_BALANCE: { after: 7 },
  SWAP_FAILED: { after: 9 },
  TRANSFER_FAILED: { after: 9 },
  CREDIT_FAILED: { after: 0 },
  HEALTH_FACTOR_LOW: { after: 0 },
  DERISK_WINDOW: { after: 0 },
};

/**
 * The nine ticks for a Decision or a preview: PASS for each check the trade passed, FAIL at the check that refused it,
 * SKIP (unlit) for every check after it or never run. OK lights all nine. An action other than BUY or SELL (`trade`
 * false) runs none of the nine, so its ticks stay unlit whatever the vault answered.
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
