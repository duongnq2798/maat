import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { WEIGH_LABEL } from "@/components/live/Weighing";
import { Hero } from "@/components/sections/Hero";
import { HeroReason } from "@/components/sections/HeroReason";
import { Weighbook } from "@/components/sections/Weighbook";
import { companyGloss, companyName, tickerCompany } from "@/content/b20-nav";
import { parseIsoDay } from "@/content/calendar";
import { DECISION_PAGES, decisionHeading } from "@/content/decision-pages";
import { CHECK_LABELS, MOMENTS } from "@/content/engine";
import { FACTS } from "@/content/facts";
import { bpsText, durationText } from "@/content/format";
import tally from "@/content/generated/journal-tally.json";
import { HERO_SUB } from "@/content/hero";
import { HERO_REASON_NEXT, HERO_REASON_TX } from "@/content/hero-reason";
import { LIVE_CAP, mandateRows } from "@/content/mandate";
import { REASON_MEANING_DOCS } from "@/content/reason-docs";
import { REASON_LABEL, REASON_MEANING, REASONS } from "@/content/reasons";
import {
  evaluate,
  pickerLabel,
  replay,
  SIM_MAX_WEIGHT_BPS,
  tokenLabel,
  type SimToken,
} from "@/content/simulator";
import { basescanRefusalNote } from "@/lib/live/basescan";

// Story plan of 2026-12-03, P0-3 and P0-4, with its section 5 lexicon and rulings R2, R4, R5 and R7: the plain half of
// every verdict is plain words, the checks have plain names, numbers carry human units, and a stock's company is named
// where the page first names its ticker. The verdict grammar keeps its shape: the plain word first, the code after it.

/** The fork's day, Thu 5 Nov, in session at 10:30 ET (minute 630). */
const FORK_DAY = parseIsoDay(FACTS.forkDay.value)!;

const text = (el: Element) =>
  (el.textContent ?? "").replace(/ /g, " ").replace(/\s+/g, " ").trim();

describe("REASON_LABEL in plain words (story plan 5.1)", () => {
  it("names each changed reason as the plan's table does, and keeps Market closed word for word", () => {
    expect(REASON_LABEL).toMatchObject({
      PREMIUM_TOO_HIGH: "Trading price too far from the official price",
      MULTIPLIER_COOLDOWN: "Paused after a stock split",
      PAYEE_NOT_ALLOWED: "Recipient not approved",
      POLICY_BLOCKED: "Blocked by the token's own rules",
      HEALTH_FACTOR_LOW: "Loan too close to its limit",
      DERISK_WINDOW: "Extra safety before a weekend or holiday",
      CREDIT_FAILED: "Lending call failed",
      MARKET_CLOSED: "Market closed",
    });
  });

  it("uses none of the words a newcomer has not met", () => {
    for (const [code, label] of Object.entries(REASON_LABEL)) {
      expect(label, code).not.toMatch(
        /\b(?:oracle|pool|TWAP|Aave|health factor|payee|corporate action|multiplier|policy)\b/i,
      );
    }
  });
});

describe("REASON_MEANING, the sentence after a verdict, in plain words", () => {
  it("puts every term after its plain words, in brackets, never bare", () => {
    for (const code of REASONS) {
      const bare = REASON_MEANING[code].replace(/\([^)]*\)/g, "");
      expect(bare, code).not.toMatch(
        /\b(?:oracle|TWAP|pool|Chainlink|Aave|health factor|multiplier|allowlist|mandate|payees?)\b/i,
      );
    }
  });

  it("names both halves of DERISK_WINDOW: the extra safety, and the target health factor it means", () => {
    expect(REASON_MEANING.DERISK_WINDOW).toMatch(/weekend or holiday/);
    expect(REASON_MEANING.DERISK_WINDOW).toContain(
      "target margin (health factor)",
    );
  });

  it("keeps the docs' lines as the docs, the skill and /reasons.json print them", () => {
    expect(REASON_MEANING_DOCS.PREMIUM_TOO_HIGH).toBe(
      "The pool price is too far above or below Chainlink.",
    );
    expect(REASON_MEANING_DOCS.FEED_STALE).toBe(
      "The Chainlink price is older than the mandate allows.",
    );
    expect(REASON_MEANING_DOCS.CREDIT_FAILED).toBe(
      "An Aave call failed, or its account data couldn't be read.",
    );
  });
});

describe("the nine checks' plain names (story plan 5.1, content/engine.ts)", () => {
  it("are the plan's names, in the vault's order", () => {
    expect([...CHECK_LABELS]).toEqual([
      "Token allowed",
      "Token not paused",
      "Token transfer allowed",
      "NYSE is open",
      "Official price is fresh",
      "No stock split under way",
      "Trading price near official",
      "Within size limits",
      "Not too much in one stock",
    ]);
  });
});

describe("human units", () => {
  it("durationText says hours, minutes or seconds, whichever is whole", () => {
    expect([
      durationText(90_000),
      durationText(3600),
      durationText(1800),
      durationText(14),
    ]).toEqual(["25 h", "1 h", "30 min", "14 s"]);
  });

  it("bpsText puts the percent first and the bps after it", () => {
    expect([bpsText(100), bpsText(150), bpsText(2500)]).toEqual([
      "1% (100 bps)",
      "1.5% (150 bps)",
      "25% (2500 bps)",
    ]);
  });

  it("the fork replay's details say the feed's age and the gap in percent, against the replayed run's limits", () => {
    const details = MOMENTS.thu.checks.map((c) => c.detail);
    expect(details[4]).toBe(
      `${FACTS.feedAgeSec.value} s old · limit ${durationText(FACTS.forkRunMaxStalenessSec.value)}`,
    );
    expect(details[4]).toBe("14 s old · limit 1 h");
    expect(details[5]).toBe("no change in 24 h");
    expect(details[6]).toBe("0.53% · limit 1%");
  });

  it("the simulator's details say the feed's age, the split pause and the gap in human units", () => {
    const day = replay(FORK_DAY, []);
    const at = (token: SimToken) =>
      evaluate(day, { token, usd6: 10_000_000, minute: 630 }).checks.map(
        (c) => c.detail,
      );
    expect(at("NVDAc")[4]).toBe("14 s old · limit 25 h");
    expect(at("GOOGLc")[4]).toBe("assumed fresh · limit 25 h");
    expect(at("NVDAc")[5]).toBe("no change in 24 h");
    expect([at("NVDAc")[6], at("GOOGLc")[6], at("AAPLc")[6]]).toEqual([
      "0.53% · limit 1%",
      "0.49% · limit 1%",
      "0.29% · limit 1%",
    ]);
  });

  it("the mandate sheet gives hours, minutes and percent first", () => {
    const rows = Object.fromEntries(
      mandateRows(FACTS.mandate.value).map((r) => [r.k, [r.label, r.v]]),
    );
    expect(rows.maxStaleness).toEqual([
      "Oldest official price it will use",
      "25 h",
    ]);
    expect(rows.maxPremiumBps).toEqual([
      "Trading price vs official price",
      "1% (100 bps)",
    ]);
    expect(rows.twapWindow).toEqual(["Trading price averaged over", "30 min"]);
    expect(rows.maxSlippageBps).toEqual([
      "Slippage per swap",
      "1.5% (150 bps)",
    ]);
    expect(rows.maxWeightBps).toEqual(["Weight per stock", "40% (4000 bps)"]);
  });
});

describe("the simulator runs the live vault's 25% cap (ruling R2)", () => {
  const day = (before: { token: SimToken; usd: number }[]) =>
    replay(
      FORK_DAY,
      before.map((b) => ({
        token: b.token,
        usd6: b.usd * 1_000_000,
        minute: 630,
      })),
    );

  it("takes its cap from LIVE_CAP, not the default mandate's 40%", () => {
    expect(SIM_MAX_WEIGHT_BPS).toBe(LIVE_CAP.bps);
    expect(SIM_MAX_WEIGHT_BPS).not.toBe(FACTS.mandate.value.maxWeightBps);
  });

  it("allows exactly 25% and refuses past it", () => {
    const yes = evaluate(day([{ token: "NVDAc", usd: 20 }]), {
      token: "NVDAc",
      usd6: 30_000_000,
      minute: 630,
    });
    expect([yes.reason, yes.checks[8]?.detail]).toEqual([
      "OK",
      "NVDAc 25% ≤ 25%",
    ]);
    const no = evaluate(day([{ token: "NVDAc", usd: 50 }]), {
      token: "NVDAc",
      usd6: 30_000_000,
      minute: 630,
    });
    expect([no.reason, no.checks[8]?.detail]).toEqual([
      "CONCENTRATION",
      "NVDAc 40% > 25%",
    ]);
  });
});

describe("company names at first use (P0-4)", () => {
  it("tickerCompany pairs a ticker with its company", () => {
    expect(tickerCompany("GOOGLc")).toBe("GOOGLc (Alphabet)");
    expect(tickerCompany("NVDAc")).toBe("NVDAc (NVIDIA)");
    expect(tickerCompany("USDC")).toBe("USDC");
  });

  // The Weighing's intent keeps the fork card's short words: the strip's line right under it names the company
  // ("(NVIDIA, a B20 token on Base)", lib/live/verdict.ts), and a longer intent would grow the Readout past its reserve.
  it("the live strip's intent stays short, its line names the company", () => {
    expect(WEIGH_LABEL).toBe("BUY NVDAc · $1");
    expect(companyGloss("NVDAc")).toBe("(NVIDIA, a B20 token on Base)");
  });

  it("the simulator's picker names the company first, the ticker after it", () => {
    expect(pickerLabel("NVDAc")).toBe("NVIDIA · NVDAc");
    expect(pickerLabel("GOOGLc")).toBe("Alphabet · GOOGLc");
    expect(pickerLabel("AAPLc")).toBe("Apple · AAPLc");
    expect(pickerLabel("OTHER")).toBe(tokenLabel("OTHER"));
  });

  it("HeroReason names both buys' companies", () => {
    const { container } = render(<HeroReason />);
    const fig = container.querySelector("[data-hero-reason]")!;
    expect(text(fig)).toContain(
      `BUY ${HERO_REASON_TX.symbol} (${companyName(HERO_REASON_TX.symbol)}) ·`,
    );
    expect(text(fig)).toContain(
      `BUY ${HERO_REASON_NEXT.symbol} (${companyName(HERO_REASON_NEXT.symbol)}) ·`,
    );
  });

  it("HeroReason calls the hash a fingerprint first, the code after it", () => {
    const { container } = render(<HeroReason />);
    const fig = text(container.querySelector("[data-hero-reason]")!);
    expect(fig).toContain("fingerprint (keccak256)");
    expect(fig).not.toMatch(/Their keccak256/);
  });

  it("each /ledger/n heading names the stock's company", () => {
    const d3 = DECISION_PAGES[2]!;
    expect(decisionHeading(d3)).toBe("Refused: BUY GOOGLc (Alphabet) $4.68");
    for (const p of DECISION_PAGES) {
      const company = companyName(p.row.symbol);
      if (p.bill === null && company !== null)
        expect(decisionHeading(p), String(p.n)).toContain(
          `${p.row.symbol} (${company})`,
        );
    }
  });
});

describe("the Basescan note (lib/live/basescan.ts)", () => {
  it("says why Success shows for a no, in plain words, with the code after", () => {
    expect(basescanRefusalNote("MARKET_CLOSED")).toBe(
      "Basescan says 'Success' even though the answer was no: the vault wrote its refusal down on purpose instead of cancelling the transaction (allowed=false, reason 6 = MARKET_CLOSED).",
    );
  });
});

describe("the hero's plain line (ruling R4; amendment 2, ruling M4)", () => {
  it("is the ruling's text without its prefix, in three sentences, right under the H1 at every width", () => {
    expect(HERO_SUB).toBe(
      "Claude suggests stock trades. A public rulebook it can't change says yes or no. Every answer stays on Base for anyone to check.",
    );
    const { container } = render(<Hero />);
    const sub = container.querySelector("[data-hero-sub]")!;
    expect(text(sub)).toBe(HERO_SUB);
    // The H1, then the block that opens with the subline.
    expect(
      container.querySelector("h1")!.nextElementSibling!.firstElementChild,
    ).toBe(sub);
    expect(container.querySelector("[data-hero-definition]")).toBeNull();
  });
});

describe("Weighbook row 1 counts the agent's looks (ruling R5)", () => {
  it("says Looked, and names Maat's agent in its label", () => {
    const { container } = render(<Weighbook />);
    const r = container.querySelector('[data-wb-row="rounds"]')!;
    const int = (v: number) => v.toLocaleString("en-US");
    expect(text(r.querySelector(".wb-big")!)).toBe(
      `Looked ${int(tally.runs.n)} times. Chose not to trade ${int(tally.runs.holds)}.`,
    );
    expect(text(r.querySelector("[data-wb-plate]")!)).toContain("Maat's agent");
  });
});
