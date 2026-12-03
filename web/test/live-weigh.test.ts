import { describe, expect, it } from "vitest";
import { CHECK_LABELS } from "@/content/engine";
import { FACTS } from "@/content/facts";
import { REASON_AT, REASONS, type RefusalCode } from "@/content/reasons";
import { opensText, tipAtMs, weighMarks } from "@/lib/live/weigh";

/** The check, by its label, that returns each code a BUY or SELL can meet inside the nine (MandateVault._check). */
const AT_CHECK: Partial<Record<RefusalCode, (typeof CHECK_LABELS)[number]>> = {
  TOKEN_NOT_ALLOWED: "Token allowed",
  TOKEN_PAUSED: "Token not paused",
  POLICY_BLOCKED: "Token transfer allowed",
  MARKET_CLOSED: "NYSE is open",
  FEED_STALE: "Official price is fresh",
  // The feed's (check 5) or the pool's (check 7): the earlier, so no tick lights that the trade may not have reached.
  BAD_PRICE: "Official price is fresh",
  MULTIPLIER_COOLDOWN: "No stock split under way",
  PREMIUM_TOO_HIGH: "Trading price near official",
  SIZE_LIMIT: "Within size limits",
  CONCENTRATION: "Not too much in one stock",
};

/** The rule for every code that none of the nine returns: how many of the nine a trade has passed when it comes. */
const AFTER: Partial<Record<RefusalCode, number>> = {
  // Before check 1.
  VAULT_PAUSED: 0,
  // Only a payment or a credit action returns these, and a trade never meets them, so the Balance (a trade's path) passes
  // none of the nine before them. Those actions run their own lists, which can share some of the nine
  // (lib/live/action-checks-table.ts ACTION_CHECKS).
  ACTION_NOT_SUPPORTED: 0,
  PAYEE_NOT_ALLOWED: 0,
  CREDIT_FAILED: 0,
  HEALTH_FACTOR_LOW: 0,
  DERISK_WINDOW: 0,
  // The balance test between checks 7 and 8, as the simulator's spec places it.
  INSUFFICIENT_BALANCE: 7,
  // Execution, after all nine passed.
  SWAP_FAILED: 9,
  TRANSFER_FAILED: 9,
};

const lit = (marks: readonly string[]) => marks.filter((m) => m === "PASS").length;

describe("where each refusal meets a trade on the nine checks (WOW plan V1)", () => {
  it("places all 19 refusal codes, each either at one of the nine checks or after a stated number of them", () => {
    expect(REASONS).toHaveLength(19);
    expect(Object.keys(REASON_AT).sort()).toEqual([...REASONS].sort());
    expect(Object.keys({ ...AT_CHECK, ...AFTER }).sort()).toEqual([...REASONS].sort());
    for (const code of REASONS) {
      const at = REASON_AT[code];
      if (code in AT_CHECK) expect(at, code).toEqual({ check: CHECK_LABELS.indexOf(AT_CHECK[code]!) + 1 });
      else expect(at, code).toEqual({ after: AFTER[code] });
    }
  });

  it("lights each check the trade passed, marks the one that refused it, and leaves the rest unlit", () => {
    const n = FACTS.checksPerTrade.value;
    expect(n).toBe(CHECK_LABELS.length);
    for (const code of REASONS) {
      const marks = weighMarks(code);
      expect(marks, code).toHaveLength(n);
      const at = REASON_AT[code];
      if ("check" in at) {
        expect(marks.indexOf("FAIL"), code).toBe(at.check - 1);
        expect(marks.filter((m) => m === "FAIL"), code).toHaveLength(1);
        expect(lit(marks), code).toBe(at.check - 1);
      } else {
        expect(marks, code).not.toContain("FAIL");
        expect(lit(marks), code).toBe(at.after);
      }
      // PASS, then FAIL or nothing, then SKIP: never a lit tick after an unlit one.
      expect(marks.join(" "), code).toMatch(/^(PASS ?)*(FAIL ?)?(SKIP ?)*$/);
    }
    expect(weighMarks("MARKET_CLOSED")).toEqual(["PASS", "PASS", "PASS", "FAIL", "SKIP", "SKIP", "SKIP", "SKIP", "SKIP"]);
  });

  it("lights all nine for OK, and none for an action other than a trade, whatever the vault answered", () => {
    expect(weighMarks("OK")).toEqual(Array(9).fill("PASS"));
    expect(weighMarks("OK", false)).toEqual(Array(9).fill("SKIP"));
    expect(weighMarks("MARKET_CLOSED", false)).toEqual(Array(9).fill("SKIP"));
  });

  it("tips the beam as the failing check's tick lights: 160 ms a tick from 120 ms, then 20 ms", () => {
    expect(tipAtMs(weighMarks("VAULT_PAUSED"))).toBe(140);
    expect(tipAtMs(weighMarks("TOKEN_NOT_ALLOWED"))).toBe(140);
    // Check 4: the moment the fork replay's engine tips at, 620 ms (app/globals.css, the --tip-at default).
    expect(tipAtMs(weighMarks("MARKET_CLOSED"))).toBe(620);
    expect(tipAtMs(weighMarks("INSUFFICIENT_BALANCE"))).toBe(1260);
    expect(tipAtMs(weighMarks("OK"))).toBe(1580);
  });
});

describe("the next open, in the Weighing's words", () => {
  const et = (y: number, m: number, d: number, h: number, min = 0) => Date.UTC(y, m - 1, d, h + 5, min) / 1000;

  it("names the weekday and the time in New York of the next regular open", () => {
    // Saturday noon: Monday's open.
    expect(opensText(et(2026, 11, 28, 12))).toBe("opens Mon 09:30 ET");
    // Thanksgiving: the market is shut all day, so Friday's open.
    expect(opensText(et(2026, 11, 26, 21, 14))).toBe("opens Fri 09:30 ET");
    // Friday evening: Monday's.
    expect(opensText(et(2026, 12, 4, 18))).toBe("opens Mon 09:30 ET");
  });
});
