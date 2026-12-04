import { describe, expect, it } from "vitest";
import { CHECK_LABELS } from "@/content/engine";
import { DECISION_PAGES } from "@/content/decision-pages";
import { FINDING_CAPTION, FINDING_PAIR } from "@/content/hero-finding";
import {
  dayLine,
  STAGE,
  STAGE_PAIR,
  STAGE_POSED,
  stageDecision,
  stageLine,
  stageWords,
  tapeName,
} from "@/content/hero-stage";
import { RECORDED_SIGILS } from "@/lib/sigil/record";

// The hero's stage (paper redesign, PLAN sections 1 and 2): every word it prints is computed from the record, the
// calendar and the reason codes. These pins recount them from the same sources, and hold the record's own words where
// the plan quotes them.

describe("the stage's record", () => {
  it("holds one row per recorded Decision, in order, each with its own mark and page", () => {
    expect(STAGE.map((d) => d.n)).toEqual(DECISION_PAGES.map((p) => p.n));
    for (const d of STAGE) {
      expect(d.sigil).toBe(RECORDED_SIGILS.find((s) => s.n === d.n));
      expect(d.href).toBe(`/ledger/${d.n}`);
      expect(d.word).toBe(
        { refused: "No", allowed: "Yes", bill: "Paid" }[d.kind],
      );
      expect(d.tone).toBe(
        { refused: "no", allowed: "yes", bill: "bill" }[d.kind],
      );
      expect(d.lamps).toHaveLength(CHECK_LABELS.length);
    }
  });

  it("replays the finding's pair and poses the first paint on its refusal", () => {
    expect(STAGE_PAIR).toEqual([FINDING_PAIR[0].n, FINDING_PAIR[1].n]);
    expect(STAGE_PAIR).toEqual([3, 4]);
    expect(STAGE_POSED.n).toBe(3);
    expect(STAGE_POSED.kind).toBe("refused");
    expect(stageDecision(4).kind).toBe("allowed");
    // The pair line under the stage is the finding's caption, verbatim.
    expect(FINDING_CAPTION).toBe(
      "Same stock, nearly the same amount. Market closed: no. Market open: yes.",
    );
  });

  it("words Decision 3 as the plan does: the order, the caption line, the reason, the refusal sentence and where it stopped", () => {
    const d = stageDecision(3);
    expect(d.chip).toBe("BUY GOOGLc $4.68");
    expect(d.chipShort).toBe("GOOGLc $4.68");
    expect(stageLine(d)).toBe(
      "№ 3 · Thu 26 Nov, 9:14 pm New York · proposed by Claude",
    );
    expect(d.lamps).toBe("PPPFSSSSS");
    expect(stageWords(d)).toEqual({
      a: "Market closed: NYSE closed for Thanksgiving.",
      b: "No trade happened, and no dollars (USDC) left the vault.",
      s: "Stopped at check 4 of 9 · checks 5–9 never ran",
    });
    expect(dayLine(d)).toEqual({
      label: "Thanksgiving: closed all day",
      band: null,
      pin: (21 * 60 + 14) / 1440,
      time: "9:14 pm",
    });
  });

  it("words Decision 4 as allowed: all nine checks, the market, what it bought, and the early close on the day line", () => {
    const d = stageDecision(4);
    expect(d.chip).toBe("BUY GOOGLc $4.64");
    expect(stageWords(d)).toEqual({
      a: "All 9 checks passed: NYSE open.",
      b: "Buy $4.64 of Alphabet (GOOGLc).",
      s: "Checks 1–9 passed",
    });
    const day = dayLine(d);
    expect(day.label).toBe("NYSE open 9:30 am–1:00 pm, early close");
    expect(day.band).toEqual({ from: 570 / 1440, width: (780 - 570) / 1440 });
    expect(day.time).toBe("10:15 am");
  });

  it("says a probe is the owner's test trade, never Claude's proposal, and a bill is a payment", () => {
    const probes = STAGE.filter((d) => d.sigil.sender === "probe");
    expect(probes.map((d) => d.n)).toEqual([6, 7]);
    for (const d of probes)
      expect(d.who).toBe(
        "a $1.00 test trade the owner scheduled, not a Claude proposal",
      );
    expect(stageWords(stageDecision(7)).a).toBe(
      "Market closed: 1 min after the 1:00 pm early close.",
    );
    for (const d of STAGE)
      expect(d.who.startsWith("proposed by Claude"), `Decision ${d.n}`).toBe(
        d.sigil.sender === "claude",
      );
    const bill = stageDecision(9);
    expect(bill.kind).toBe("bill");
    expect(bill.chipShort).toBe("Bill $1.00");
    expect(bill.lamps).toBe("SSSSSSSSS");
    expect(stageWords(bill)).toEqual({
      a: "Compute bill paid: $1.00, to the owner's allowlisted address.",
      b: "A payment, not a trade, so no trade check lights.",
      s: "No trade checks: a payment",
    });
    expect(stageDecision(8).what).toBe("Sell 0.0039 AAPLc (Apple)");
  });

  it("names each tape button with the whole label: number, time, what, verdict and sender", () => {
    expect(tapeName(stageDecision(7))).toBe(
      "Decision 7, Fri 27 Nov, 1:01 pm New York. Buy $1.00 of Alphabet (GOOGLc). Refused · Market closed (MARKET_CLOSED), a $1.00 test trade the owner scheduled, not a Claude proposal.",
    );
  });
});
