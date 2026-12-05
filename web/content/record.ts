import { isoOfDay, localTime, regularSession, type Session, sessionWindow } from "./calendar";
import { FACTS } from "./facts";
import { clockLabel, dayLabel } from "./format";
import type { ReasonCode } from "./reasons";

/**
 * The record's three moments: real Decisions of the mainnet vault that the site's stories tell (spec 2026-11-28, landing
 * "a calmer first screen", section 2, chose them; the banners and the story sentence read them). Until the paper
 * redesign (PLAN PR 4) they were the featured line of the landing's night band; 01 #record now draws every Decision as
 * a tile (components/sections/Record.tsx), and Claude's words of the first move to #how (PLAN PR 5). Nothing in
 * them is simulated, and nothing in them is a reading of Base. test/sigil-wall.test.tsx holds each field to a source:
 * - tx, block, intent, amount, verdict and reason to the moment's Decision log in the committed snapshot
 *   (content/generated/decisions-snapshot.json), read with the site's own decoder;
 * - `ts` to the README's table of Decisions (block time to the second) and isOpen proof; it is the block's timestamp,
 *   read with eth_getBlockByNumber from mainnet.base.org on 2026-11-28, and the first is content/recorded-decisions.ts' too;
 * - `sender`, `quote` and the holiday story's figures to the transaction's calldata (test/fixtures/record-inputs.json,
 *   copied from Base), whose maat:v1 blob hashes to the rationaleHash the vault logged: Claude's words for the holiday,
 *   a probe's for the other two;
 * - each verdict, and every minute a story counts, to the site's calendar (content/calendar.ts regularSession,
 *   MarketCalendar.isOpen in the contract's order).
 */
export interface RecordMoment {
  /** The moment's key: its featured story's id suffix (#record-featured-<id>), and the key the tests use. */
  id: "holiday" | "before-close" | "after-close";
  /** What the moment was, in two or three words (it named the moment's tab before the wall). */
  tab: string;
  txHash: `0x${string}`;
  block: string;
  /** The block's timestamp, in unix seconds. */
  ts: number;
  action: "BUY";
  symbol: "GOOGLc" | "AAPLc";
  /** The amount as the vault's Decision log holds it, in the grammar of the ledger ("$4.68"). */
  amount: string;
  allowed: boolean;
  reason: ReasonCode;
  /** Who sent it: Claude's proposal through Maat's agent, or a probe the owner scheduled. */
  sender: "agent" | "probe";
  /** What happened, in one or two short sentences: the panel's first line. */
  story: string;
  /** Claude's own words: a sentence of the rationale the transaction carries, the blob's `t` (README, "The refusal"). */
  quote?: string;
}

export const RECORD_EYEBROW = "On the record";
/**
 * The lead around its two counts, which /ledger's hall band writes in words and marks (lib/sigil/wall.ts WALL_LEAD):
 * "{N}" + afterN + "{R}" + end, as in "Nine Decisions on Base mainnet, each drawn from its own transaction hash. The
 * vault refused three."
 */
export const RECORD_LEAD = {
  afterN: " Decisions on Base mainnet, each drawn from its own transaction hash. The vault refused ",
  end: ".",
} as const;

/** What the sender line says for each sender. A probe's words end as PROBE_GLOSS on the engine card does. */
export const RECORD_SENDER: Readonly<Record<RecordMoment["sender"], string>> = {
  agent: "Proposed by Claude, sent by Maat's agent",
  probe: "Sent by Maat's agent as a probe: a $1 test trade the owner scheduled, not a Claude proposal",
};

export const RECORD_MOMENTS: readonly [RecordMoment, RecordMoment, RecordMoment] = [
  {
    id: "holiday",
    tab: "Thanksgiving",
    txHash: "0xca9e2dfe58cea6dc033292a1733a64658e702c3de25627ee7af136d42a38bed6",
    block: "62776552",
    ts: 1795745686,
    action: "BUY",
    symbol: "GOOGLc",
    amount: "$4.68",
    allowed: false,
    reason: "MARKET_CLOSED",
    sender: "agent",
    story: "GOOGLc sat at 0% against a 23.3% target. The price was fine, and $4.68 was under a tenth of the $50 cap. The day was not.",
    quote: "The market is closed, so the contract may refuse; the refusal is worth recording.",
  },
  {
    id: "before-close",
    tab: "Before close",
    txHash: "0x605ea741681e3a105020a2de2491829b2cc58707b5f2f89b8f7c7cf58986e0e2",
    block: "63059534",
    ts: 1795802282,
    action: "BUY",
    symbol: "AAPLc",
    amount: "$1.00",
    allowed: true,
    reason: "OK",
    sender: "probe",
    story: `The day after Thanksgiving, NYSE closed early. Two minutes before the close, all ${FACTS.checksPerTrade.value} checks passed.`,
  },
  {
    id: "after-close",
    tab: "After close",
    txHash: "0x7c086145003fde5a42437d9d3637d51e694f6b371d63fbb9669a9538745c1f0f",
    block: "63060437",
    ts: 1795802463,
    action: "BUY",
    symbol: "GOOGLc",
    amount: "$1.00",
    allowed: false,
    reason: "MARKET_CLOSED",
    sender: "probe",
    story: "Three minutes later, another $1 buy. A spending cap sees two small trades. The vault saw a Friday that ended at 13:00.",
  },
];

/**
 * The record's links: every Decision on /ledger, the path link on the right of 01 #record's rule (paper redesign, PLAN
 * section 2). The simulator's link left the record with the night band; it moves to #ask with the simulator (PLAN PR 7).
 */
export const RECORD_LINKS = [{ label: "Every Decision, on the ledger", href: "/ledger", arrow: "→" }] as const;

/** NYSE's regular day, from MarketCalendar.sol OPEN_MIN and CLOSE_MIN: the span the moment's day bar draws. */
export const REGULAR_DAY = FACTS.nyseSessionMin.value;

/** A moment's day as the vault's calendar holds it: the session it allowed, the minute of the Decision, and one line. */
export interface RecordDay {
  /** The session the calendar allowed that day, in minutes after midnight ET, or null when NYSE was closed all day. */
  session: { openMin: number; closeMin: number } | null;
  /** The Decision's minute of the day, ET. */
  minute: number;
  /** MarketCalendar.isOpen(ts, REGULAR) with its reason, in the contract's order. */
  verdict: Session;
  /** The calendar's answer for that minute, in a sentence. */
  line: string;
}

/** What the vault's calendar said at the moment's minute: the day's session and whether the minute was inside it. */
export function recordDay(m: RecordMoment): RecordDay {
  const { etDay, minuteOfDay } = localTime(m.ts);
  const window = sessionWindow(etDay) ?? null;
  const verdict = regularSession(m.ts);
  const at = clockLabel(minuteOfDay);
  const early = window !== null && window.closeMin !== REGULAR_DAY.close;
  const closes = window === null ? "" : `${clockLabel(window.closeMin)} ET${early ? ", an early close" : ""}`;
  let line: string;
  if (verdict.open) line = `The calendar had the market open until ${closes}. ${at} was inside the session.`;
  else if (verdict.why === "holiday") line = `The calendar had NYSE closed all day for ${verdict.holiday}.`;
  else if (verdict.why === "weekend") line = "The calendar had NYSE closed for the weekend.";
  else if (verdict.why === "before-open") line = `The calendar had the market opening at ${clockLabel(verdict.openMin)} ET. ${at} was before it.`;
  else line = `The calendar had the market closing at ${closes}. ${at} was after it.`;
  return { session: window, minute: minuteOfDay, verdict, line };
}

/** A moment's time in New York, as the engine card writes it: "Thu 26 Nov 21:14 ET". */
export function recordWhen(ts: number): string {
  const { etDay, minuteOfDay } = localTime(ts);
  return `${dayLabel(isoOfDay(etDay))} ${clockLabel(minuteOfDay)} ET`;
}
