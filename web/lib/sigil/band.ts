import { isoOfDay, localTime } from "@/content/calendar";
import { DECISION_PAGES, type DecisionPage, decisionPath } from "@/content/decision-pages";
import { dayLabel, formatInt } from "@/content/format";
import { type RecordedSigil, SENDER_PHRASE, sigilOf } from "./record";
import { splitVerdict, type VerdictParts } from "./wall";

/**
 * The hall bands of the light pages (spec 2026-12-03, the Night Hall, section 5; amendment 1, section 1.2): a full-width
 * night strip on /ledger/<n> holding that Decision's mark, and one on /ledger holding every recorded mark. Everything
 * here maps over DECISION_PAGES and the sigils drawn from them (lib/sigil/record.ts), never a typed count, so the band,
 * the wall on `/` and each mark's accessible name never disagree.
 */

/** One Decision's band, on its own page: its mark and, beside it, where it sits in the record, its verdict and sender. */
export interface DecisionBand {
  n: number;
  sigil: RecordedSigil;
  /** "Recorded Decision 3 of 9", the spaces after "Recorded" no-break. */
  recorded: string;
  /** The verdict as the wall's tile cuts it (section 4.2): "Refused", "Market closed", "(MARKET_CLOSED)". */
  verdict: VerdictParts;
  /** Who sent it, as a mark's accessible name ends (spec 3.4), with a capital: "Proposed by Claude", "A probe". */
  sender: string;
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function decisionBand(p: DecisionPage): DecisionBand {
  const sigil = sigilOf(p);
  return {
    n: p.n,
    sigil,
    // No-break spaces hold "Decision n of N" together, so a narrow column breaks after "Recorded", never before the count.
    recorded: `Recorded Decision\u00a0${formatInt(p.n)}\u00a0of\u00a0${formatInt(DECISION_PAGES.length)}`,
    verdict: splitVerdict(sigil.verdict),
    sender: capital(SENDER_PHRASE[sigil.sender]),
  };
}

/** One mark of /ledger's band: a link to its Decision's page, named as spec 3.4 names a mark that shows no words. */
export interface BandMark {
  n: number;
  href: string;
  /** "Decision 3 · Refused · Market closed (MARKET_CLOSED) · proposed by Claude". */
  name: string;
  sigil: RecordedSigil;
}

/** The New York day a group of marks was recorded on: "Tue 24 Nov", its ISO date, and its marks in Decision order. */
export interface BandDay {
  iso: string;
  label: string;
  marks: readonly BandMark[];
}

/**
 * Every recorded Decision, grouped by the New York day its block was made (the story plan's "first week" journey, P1-11,
 * as dates and marks): in Decision order, which is block order, so the days come oldest first.
 */
export const RECORD_BAND_DAYS: readonly BandDay[] = DECISION_PAGES.reduce<BandDay[]>((days, p) => {
  const iso = isoOfDay(localTime(Number(p.log.blockTime)).etDay);
  const sigil = sigilOf(p);
  const mark: BandMark = { n: p.n, href: decisionPath(p.n), name: sigil.name, sigil };
  const last = days.at(-1);
  if (last?.iso === iso) days[days.length - 1] = { ...last, marks: [...last.marks, mark] };
  else days.push({ iso, label: dayLabel(iso), marks: [mark] });
  return days;
}, []);

/**
 * The band's legend: how to read a ring, in words, so colour is never the only signal (amendment 1, section 2.1: a
 * whole ring is yes, a broken ring is no, a square heart is a bill). The band's lead, before it, says what a mark is.
 */
export const BAND_LEGEND = "Whole blue ring: allowed. Broken ember ring: refused. Silver, with a square heart: a bill paid.";
