import { decisionPath } from "./decision-numbers";
import { CHECK_LABELS } from "./engine";
import { FACTS } from "./facts";
import { numberWord } from "./format";
import { FINDING_HOLIDAY, FINDING_PAGES, FINDING_PAIR, type FindingSide } from "./hero-finding";
import { heroReason, HERO_REASON_TX, reasonGloss } from "./hero-reason";
import { RECORD_MOMENTS } from "./record";
import { REASON_AT } from "./reasons";

/**
 * 04 #how, how the vault weighs one trade (paper redesign, PLAN section 2, "04 #how"; Night Hall amendment 1, section 4
 * L5, kept): the nine checks worked twice on the record's own pair, Decision 3 on Thanksgiving night and Decision 4
 * the next morning, the pair the hero's stage replays (content/hero-finding.ts), with Claude's words for each from its
 * transaction. Every number and name is read from DECISION_PAGES, the calendar, CHECK_LABELS and REASON_AT, never
 * typed. If the record ever held a pair these words do not fit (a refusal that none of the nine checks returns, two
 * amounts far apart, a quote its transaction does not carry), the build fails here. test/how-it-weighs.test.tsx
 * recounts it.
 */

const CHECKS = FACTS.checksPerTrade.value;
if (CHECKS !== CHECK_LABELS.length) throw new Error("content/how-it-weighs.ts: FACTS.checksPerTrade and CHECK_LABELS disagree");

/** The section's number and kicker, and its path link on the right: the rulebook in full, on /docs. */
export const HOW_NUMBER = "04";
export const HOW_KICKER = "How it weighs";
export const HOW_PATH = { label: "The rulebook, in full", href: "/docs/concepts/mandate#rulebook", arrow: "→" } as const;

/** "Nine checks." + "The first that fails says no.": the second clause is literally a no, so it is set in ember. */
export const HOW_H2 = { lead: `${numberWord(CHECKS)} checks.`, no: "The first that fails says no." } as const;

/**
 * The lede keeps the mechanism line word for word (docs/brand/lexicon.md) and the page's first gloss of "mandate"
 * (test/page.test.tsx); the vault "writes down" its Decision, and Claude writes "trade requests" (story plan 5.1).
 */
export const HOW_LEAD =
  "Claude proposes. The vault decides. Claude writes trade requests. The vault checks each one against the mandate (the vault's public rule set), which Claude cannot change, then writes down a Decision either way.";

/** A check's answer for one trade: passed, the one that failed, or never run because an earlier one failed. */
export type CheckState = "pass" | "fail" | "skip";
export const CHECK_WORD: Readonly<Record<CheckState, string>> = { pass: "yes", fail: "no", skip: "never ran" };

/** Claude's words for one trade, as its transaction carries them, and the line under them. */
export interface TradeQuote {
  text: string;
  /** The pp gloss under a quote that writes pp, or what part of the reason the quote is. */
  gloss: string | null;
}

/** One worked trade: the toggle's words, how each of the nine checks answered, the line under them and Claude's words. */
export interface WeighedTrade {
  n: number;
  /** The toggle's words before the Decision's number: "Thanksgiving night", "Next morning". */
  pick: string;
  checks: readonly { label: string; state: CheckState }[];
  /** How many checks ran: up to the failing one, or all. */
  lit: number;
  /** What the checks came to, and what the page does not claim about those a refusal never ran. */
  note: string;
  verdict: FindingSide["verdict"];
  href: string;
  quote: TradeQuote;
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

/**
 * Claude's words for each side. The refusal's is the sentence of its reason that the record's first moment quotes
 * (content/record.ts RECORD_MOMENTS[0]), held to that Decision's own calldata; the yes's is the whole reason, decoded
 * from its transaction (content/hero-reason.ts), with the pp gloss under it.
 */
function quoteOf(i: 0 | 1): TradeQuote {
  const page = FINDING_PAGES[i];
  const claude = page.claude;
  if (claude === null) throw new Error(`content/how-it-weighs.ts: Decision ${page.n} carries no words of Claude's`);
  if (i === 0) {
    const moment = RECORD_MOMENTS[0];
    if (moment.quote === undefined || !claude.text.includes(moment.quote) || moment.txHash.toLowerCase() !== page.row.txHash.toLowerCase()) {
      throw new Error(`content/how-it-weighs.ts: Decision ${page.n}'s transaction does not carry the record's quote`);
    }
    return { text: moment.quote, gloss: `One sentence of Claude's reason for Decision ${page.n}; the ledger has all of it.` };
  }
  const reason = heroReason();
  if (HERO_REASON_TX.txHash.toLowerCase() !== page.row.txHash.toLowerCase() || reason.text !== claude.text) {
    throw new Error(`content/how-it-weighs.ts: the hero's reason is not Decision ${page.n}'s`);
  }
  return { text: reason.text, gloss: reasonGloss(reason.text) };
}

function trade(i: 0 | 1): WeighedTrade {
  const page = FINDING_PAGES[i];
  const side = FINDING_PAIR[i];
  const { checks, stopAt } = checksOf(side, page.row.reason);
  if (side.verdict.word === "Refused" && stopAt === null) throw new Error("content/how-it-weighs.ts: a refusal with no failing check");
  return {
    n: side.n,
    pick: i === 0 ? `${FINDING_HOLIDAY} night` : "Next morning",
    checks,
    lit: stopAt ?? CHECKS,
    note:
      stopAt === null
        ? `Decision ${side.n} passed all ${CHECKS} checks, the next morning, with NYSE open.`
        : stopAt < CHECKS
          ? `Decision ${side.n} stopped at check ${stopAt}. Checks ${stopAt + 1} to ${CHECKS} never ran, so this page does not say they passed.`
          : `Decision ${side.n} stopped at check ${stopAt}, the last.`,
    verdict: side.verdict,
    href: decisionPath(side.n),
    quote: quoteOf(i),
  };
}

/** The refusal first, then the next morning's yes. */
export const HOW_TRADES: readonly [WeighedTrade, WeighedTrade] = [trade(0), trade(1)];

// "the next morning": hold the record to the pair it names, a refusal and then a yes, within 2% of the larger amount.
const [a, b] = FINDING_PAGES.map((p) => Number(p.row.amount));
if (Math.abs(a! - b!) / Math.max(a!, b!) >= 0.02) throw new Error("content/how-it-weighs.ts: the pair's amounts are not nearly the same");
if (HOW_TRADES[0].verdict.word !== "Refused" || HOW_TRADES[1].verdict.word !== "Allowed") throw new Error("content/how-it-weighs.ts: the pair is not a no, then a yes");

/** The quote card's kicker. */
export const QUOTE_KICKER = "Claude's words, in the transaction";

/** The check lamps' rhythm: one lamp lights every 160 ms, the Weighing's tick (PLAN section 5, "Second layer"). */
export { HW_TICK_MS } from "@/lib/motion/check-bar";
