import { companyName } from "./b20-nav";
import { decisionPath } from "./decision-numbers";
import { CHECK_LABELS } from "./engine";
import { FACTS } from "./facts";
import { FINDING_CLOCKS, FINDING_HOLIDAY, FINDING_PAGES, FINDING_PAIR, type FindingSide } from "./hero-finding";
import { REASON_AT } from "./reasons";

/**
 * How the vault weighs one trade (Night Hall amendment 1, section 4 L5; chart C6b of section 5), in plain steps, then
 * worked twice on the record's own pair: Decision 3 on Thanksgiving night and Decision 4 the next morning, the pair the
 * hero's finding shows (content/hero-finding.ts). Every number and name is read from DECISION_PAGES, the calendar,
 * CHECK_LABELS and REASON_AT, never typed. If the record ever held a pair these words do not fit (a refusal that none of
 * the nine checks returns, or two amounts far apart), the build fails here. test/how-it-weighs.test.tsx recounts it.
 */

const CHECKS = FACTS.checksPerTrade.value;
if (CHECKS !== CHECK_LABELS.length) throw new Error("content/how-it-weighs.ts: FACTS.checksPerTrade and CHECK_LABELS disagree");

/**
 * The lead keeps the mechanism line word for word (docs/brand/lexicon.md) and the page's first gloss of "mandate"
 * (test/page.test.tsx); the vault now "writes down" its Decision, and Claude writes "trade requests" (story plan 5.1).
 */
export const HOW_LEAD =
  "Claude proposes. The vault decides. Claude never holds the keys to the rules. It writes trade requests. The vault checks them against the mandate (the vault's public rule set), which Claude cannot change, then writes down a Decision either way.";

export interface HowStep {
  n: string;
  /** The term or code, in small mono after the plain words (story plan, section 5.1). */
  code: string;
  title: string;
  body: string;
}

/** The four steps, plain words first (story plan of 2026-12-03, section 2.6). */
export const HOW_STEPS: readonly HowStep[] = [
  { n: "01", code: "Intent[]", title: "Claude suggests a trade", body: "It reads the vault and the market, and may ask for a trade, with its reason in plain words." },
  { n: "02", code: "eth_call", title: "A free dry check", body: "The vault says whether it would accept, and nothing is sent." },
  { n: "03", code: "execute()", title: `The vault checks ${CHECKS} rules in order`, body: "The first that fails stops it." },
  { n: "04", code: "Decision", title: "Written down either way", body: "Yes or no, the reason, and a fingerprint of Claude's words, on Base." },
];

/** A check's answer for one trade: passed, the one that failed, or never run because an earlier one failed. */
export type CheckState = "pass" | "fail" | "skip";
export const CHECK_WORD: Readonly<Record<CheckState, string>> = { pass: "yes", fail: "no", skip: "not reached" };

/** One worked trade: what Claude asked, how each of the nine checks answered, and the Decision written down. */
export interface WeighedTrade {
  n: number;
  /** The toggle's words: "Thanksgiving night (Decision 3)". */
  pick: string;
  /** "Claude asked to buy $4.68 of Alphabet (GOOGLc) at 9:14 pm New York", cut where the page sets the ticker in mono. */
  request: { lead: string; symbol: string; tail: string };
  checks: readonly { label: string; state: CheckState }[];
  /** How many segments of the check bar light, which is also how many checks ran: up to the failing one, or all. */
  lit: number;
  /** For a refusal, what the page does not claim about the checks it never ran. */
  note: string | null;
  verdict: FindingSide["verdict"];
  href: string;
}

/** Each check's answer, from where the vault met the refusal (REASON_AT) or, for an allowed trade, all passed. */
function checksOf(side: FindingSide, reason: string): { checks: WeighedTrade["checks"]; stopAt: number | null } {
  if (side.verdict.word === "Allowed") return { checks: CHECK_LABELS.map((label) => ({ label, state: "pass" as const })), stopAt: null };
  const at = REASON_AT[reason as keyof typeof REASON_AT];
  if (at === undefined || !("check" in at)) throw new Error(`content/how-it-weighs.ts: none of the nine checks returns ${reason}`);
  return {
    checks: CHECK_LABELS.map((label, i) => ({ label, state: i + 1 < at.check ? "pass" : i + 1 === at.check ? "fail" : "skip" })),
    stopAt: at.check,
  };
}

function trade(i: 0 | 1): WeighedTrade {
  const page = FINDING_PAGES[i];
  const side = FINDING_PAIR[i];
  const { checks, stopAt } = checksOf(side, page.row.reason);
  if (side.verdict.word === "Refused" && stopAt === null) throw new Error("content/how-it-weighs.ts: a refusal with no failing check");
  return {
    n: side.n,
    pick: `${i === 0 ? `${FINDING_HOLIDAY} night` : "Next morning"} (Decision ${side.n})`,
    request: {
      lead: `Claude asked to buy ${side.amount} of ${companyName(page.row.symbol)}`,
      symbol: `(${page.row.symbol})`,
      // No-break spaces bind the clock and the city, so a narrow line never leaves "pm" or "York" alone.
      tail: `at ${FINDING_CLOCKS[i]!.replace(" ", " ")}${i === 0 ? " New York" : ""}`,
    },
    checks,
    lit: stopAt ?? CHECKS,
    note: stopAt !== null && stopAt < CHECKS ? `Rules ${stopAt + 1} to ${CHECKS} were never run, so this page does not say they passed.` : null,
    verdict: side.verdict,
    href: decisionPath(side.n),
  };
}

/** The refusal first, then the next morning's yes. */
export const HOW_TRADES: readonly [WeighedTrade, WeighedTrade] = [trade(0), trade(1)];

// "the amount barely moves": hold the record to it, within 2% of the larger amount.
const [a, b] = FINDING_PAGES.map((p) => Number(p.row.amount));
if (Math.abs(a! - b!) / Math.max(a!, b!) >= 0.02) throw new Error("content/how-it-weighs.ts: the pair's amounts are not nearly the same");
if (HOW_TRADES[0].verdict.word !== "Refused" || HOW_TRADES[1].verdict.word !== "Allowed") throw new Error("content/how-it-weighs.ts: the pair is not a no, then a yes");

/** Under the toggle (judge 2's fix): what changes between the two, and what does not. */
export const HOW_INTRO = "The steps stay the same; the clock and the answer change, and the amount barely moves.";

/** The worked example's conclusion, the figure's caption. */
export const HOW_CLOSING = {
  lead: `So Decision ${HOW_TRADES[0].n}'s answer was no.`,
  rest: `No trade happened, and no dollars (USDC) left the vault. The next morning, Decision ${HOW_TRADES[1].n} passed all ${CHECKS} checks.`,
} as const;

/** The check bar's rhythm: one segment lights every 160 ms, the Weighing's tick (amendment 1, section 6). */
export { HW_TICK_MS } from "@/lib/motion/check-bar";
