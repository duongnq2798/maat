import { companyName } from "./b20-nav";
import { holidayName, isoOfDay, localTime, sessionWindow } from "./calendar";
import {
  DECISION_PAGES,
  type DecisionPage,
  decisionPath,
} from "./decision-pages";
import { dayLabel } from "./format";
import { senderKind } from "./weighbook";
import { type RecordedSigil, SENDER_PHRASE, sigilOf } from "@/lib/sigil/record";

/**
 * The hero's finding (Night Hall amendment 1, ruling A3 and section 4 L1; chart C2 of section 5): the pair of Decisions
 * that shows what the vault is for. Claude's first refused proposal, and the next proposal of Claude's for the same
 * stock and action that the vault allowed: Decision 3 on Thanksgiving night and Decision 4 the next morning, as the
 * record holds them. Both are picked by that rule from DECISION_PAGES, and every word and number here is read from
 * them and from the site's calendar (content/calendar.ts), never typed. If a record ever held no such pair, or a pair
 * the sentence's words do not fit (not a holiday night, not the next morning), the build fails here rather than ship a
 * sentence the record does not say. test/hero-finding.test.tsx recounts each part.
 */

/** "9:14 pm", "10:15 am", "12:00 pm": a minute of the day on a 12-hour clock, as the hero writes New York times. */
export function clock12(minute: number): string {
  if (!Number.isInteger(minute) || minute < 0 || minute > 1439)
    throw new Error(`not a minute of the day (0-1439): ${minute}`);
  const h = Math.floor(minute / 60);
  return `${h % 12 === 0 ? 12 : h % 12}:${String(minute % 60).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
}

/** "Thu 26 Nov": the New York day of a unix second. */
const etDay = (sec: number) => dayLabel(isoOfDay(localTime(sec).etDay));

/** "Thu 26 Nov, 9:14 pm": a unix second in New York, as the pair's labels and the "as of" line write it. */
export const etWhen = (sec: number) =>
  `${etDay(sec)}, ${clock12(localTime(sec).minuteOfDay)}`;

function pick(): readonly [DecisionPage, DecisionPage] {
  const refused = DECISION_PAGES.find(
    (p) => !p.row.allowed && senderKind(p) === "claude",
  );
  const allowed =
    refused &&
    DECISION_PAGES.find(
      (p) =>
        p.n > refused.n &&
        p.row.allowed &&
        senderKind(p) === "claude" &&
        p.row.symbol === refused.row.symbol &&
        p.row.action === refused.row.action,
    );
  if (!refused || !allowed)
    throw new Error(
      "content/hero-finding.ts: the record holds no refused-then-allowed pair of Claude's",
    );
  return [refused, allowed];
}

const [NO, YES] = pick();

/** The pair's own pages, refused first: How it works weighs the same two (amendment 1, section 4 L5). */
export const FINDING_PAGES: readonly [DecisionPage, DecisionPage] = [NO, YES];
const noAt = localTime(NO.log.blockTime);
const yesAt = localTime(YES.log.blockTime);
const HOLIDAY = holidayName(noAt.etDay);
const OPEN = sessionWindow(yesAt.etDay);
// The sentence says "On Thanksgiving night" and "The next morning": hold the record to both.
if (HOLIDAY === undefined || noAt.minuteOfDay < 18 * 60)
  throw new Error(
    "content/hero-finding.ts: the refusal is not on a holiday night",
  );
if (
  yesAt.etDay !== noAt.etDay + 1 ||
  yesAt.minuteOfDay >= 12 * 60 ||
  OPEN === undefined ||
  yesAt.minuteOfDay < OPEN.openMin
)
  throw new Error(
    "content/hero-finding.ts: the allowed Decision is not the next morning's, in session",
  );

/** The holiday the refusal fell on, as the calendar names it ("Thanksgiving"). */
export const FINDING_HOLIDAY: string = HOLIDAY;
/** Each Decision's minute on a 12-hour New York clock, refused first: "9:14 pm", "10:15 am". */
export const FINDING_CLOCKS: readonly [string, string] = [
  clock12(noAt.minuteOfDay),
  clock12(yesAt.minuteOfDay),
];

/** The verdict in the site's grammar, cut where the label colours it: "Refused", "Market closed", "(MARKET_CLOSED)". */
function verdictParts(s: RecordedSigil) {
  const m = /^(Refused|Allowed) · (.+) \(([A-Z_]+)\)$/.exec(s.verdict);
  if (m === null)
    throw new Error(
      `content/hero-finding.ts: "${s.verdict}" is not a trade's verdict`,
    );
  return {
    word: m[1] as "Refused" | "Allowed",
    reason: m[2]!,
    code: `(${m[3]!})`,
  };
}

/** One Decision of the pair, as its niche and its label show it. */
export interface FindingSide {
  n: number;
  href: string;
  sigil: RecordedSigil;
  /** The mark's link name, spec 3.4: "Decision 3 · Refused · Market closed (MARKET_CLOSED) · proposed by Claude". */
  name: string;
  /** "Thu 26 Nov, 9:14 pm New York" for the first, "Fri 27 Nov, 10:15 am" for the second. */
  when: string;
  /** "Buy $4.68 of Alphabet (GOOGLc)". */
  what: string;
  verdict: ReturnType<typeof verdictParts>;
  /** "proposed by Claude". */
  sender: string;
  /** The amount as the ledger writes it, "$4.68". */
  amount: string;
}

function side(p: DecisionPage, first: boolean): FindingSide {
  const sigil = sigilOf(p);
  const company = companyName(p.row.symbol);
  if (company === null || p.row.action !== "BUY")
    throw new Error(
      `content/hero-finding.ts: Decision ${p.n} is not a buy of a NAV stock`,
    );
  return {
    n: p.n,
    href: decisionPath(p.n),
    sigil,
    name: sigil.name,
    // A no-break space binds the city, so a narrow label never leaves "York" alone on a line (review of PR #229).
    when: `${etWhen(p.log.blockTime)}${first ? " New York" : ""}`,
    what: `Buy ${p.row.amountLabel} of ${company} (${p.row.symbol})`,
    verdict: verdictParts(sigil),
    sender: SENDER_PHRASE[sigil.sender],
    amount: p.row.amountLabel,
  };
}

export const FINDING_PAIR: readonly [FindingSide, FindingSide] = [
  side(NO, true),
  side(YES, false),
];

const company = companyName(NO.row.symbol)!;

/** The finding, in three plain sentences (amendment 1, section 4 L1). */
export const FINDING_SENTENCE = `On ${HOLIDAY} night, Claude asked to buy ${NO.row.amountLabel} of ${company}. The vault said no. The next morning it asked for ${YES.row.amountLabel}, and the vault said yes.`;

/** The pair line under the hero stage. "Nearly the same amount" is the spec's word for D3/D4, never "the same". */
export const FINDING_CAPTION =
  "Same stock, nearly the same amount. Market closed: no. Market open: yes.";
