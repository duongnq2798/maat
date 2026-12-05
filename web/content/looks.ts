import { holidayName, isoOfDay, localTime, sessionWindow } from "./calendar";
import { DECISION_PAGES, type DecisionPage, decisionPath } from "./decision-pages";
import { andList, dayLabel, formatInt } from "./format";
import tally from "./generated/journal-tally.json" with { type: "json" };
import { clock12, etWhen } from "./hero-finding";
import { senderKind } from "./weighbook";

/**
 * 03 #looks, the agent's journal (paper redesign, PLAN section 2, "03 #looks"; Night's sky clock graft): every round of
 * Maat's agent, from the journal tally's per-round array (content/generated/journal-tally.json, `rounds`) and the site's
 * calendar (content/calendar.ts). The sky clock draws a 24 h dial with midnight at the top and one ring per New York
 * day, the journal's first day at the centre; each round is one dot at its New York minute on its day's ring: hollow
 * where the agent held, ember where the rebalance rule said trade while NYSE was closed and it waited, Base Blue where
 * Claude proposed. Beside it, the moments: each night it waited, and each round whose proposals the vault weighed, with
 * the Decisions they became, matched to the round by block time.
 *
 * Every count, day and minute is computed, never typed: the tally keeps growing, so the clock, the moments and the
 * table follow it. If the record and the journal ever disagree (a Decision of Claude's with no proposing round before
 * it, moments whose sends or waits do not add up to the tally's), the build fails here rather than draw a round the
 * record does not hold. test/looks.test.tsx recounts every part.
 */

/** One round of the journal: its unix second, the trades Claude proposed in it, and 1 where it waited on a closed NYSE. */
export type Round = readonly [tsSec: number, proposed: number, declinedClosed: number];
const ROUNDS = tally.rounds as unknown as readonly Round[];
const { runs } = tally;
const AS_OF = Math.floor(Date.parse(tally.asOf) / 1000);

if (ROUNDS.length !== runs.n) throw new Error("content/looks.ts: the tally's rounds array and runs.n disagree");

/** What a round's dot says: the agent held, it waited on a closed NYSE when the rule said trade, or Claude proposed. */
export type RoundKind = "hold" | "wait" | "ask";
export const roundKind = (r: Round): RoundKind => (r[1] > 0 ? "ask" : r[2] ? "wait" : "hold");

/** Claude's own Decisions, oldest first: the ones a proposing round can become. */
const CLAUDE_PAGES: readonly DecisionPage[] = DECISION_PAGES.filter((p) => senderKind(p) === "claude");

/** The longest a proposal waits between its round and its Decision's block: one session tick. */
const SEND_WINDOW_SEC = (runs.cadence.sessionMin ?? 15) * 60;

/** The proposing round each of Claude's Decisions came from: the latest one at or before its block, within a tick. */
function sources(rounds: readonly Round[]): ReadonlyMap<number, readonly DecisionPage[]> {
  const out = new Map<number, DecisionPage[]>();
  for (const p of CLAUDE_PAGES) {
    const t = p.log.blockTime;
    const round = rounds.filter((r) => r[1] > 0 && r[0] <= t).at(-1);
    if (round === undefined || t - round[0] > SEND_WINDOW_SEC)
      throw new Error(`content/looks.ts: Decision ${p.n} of Claude's has no proposing round in the ${SEND_WINDOW_SEC} s before its block`);
    out.set(round[0], [...(out.get(round[0]) ?? []), p]);
  }
  return out;
}
if (CLAUDE_PAGES.length !== tally.sent.round)
  throw new Error(`content/looks.ts: the journal sent ${tally.sent.round} round intents; the record holds ${CLAUDE_PAGES.length} Decisions of Claude's`);

/** One New York day of rounds: one ring of the clock and one row of its table. */
export interface LookDay {
  /** "2026-11-26". */
  iso: string;
  /** "Thu 26 Nov". */
  label: string;
  /** The holiday NYSE keeps that day ("Thanksgiving"), if any. */
  holiday: string | null;
  /** NYSE's regular session that day, in minutes of the day, or null when it is closed all day. */
  session: { openMin: number; closeMin: number } | null;
  /** "from 8:14 pm" on the journal's first day, "to 11:02 am" on the asOf day, else null. */
  edge: string | null;
  looks: number;
  /** Rounds with no proposal: Claude chose not to trade. The waits are among them. */
  holds: number;
  /** Rounds where the rebalance rule said trade, NYSE was closed and Claude waited. */
  waits: number;
  /** Rounds where Claude proposed. */
  proposing: number;
}

function build(): readonly LookDay[] {
  const first = localTime(ROUNDS[0]![0]);
  const last = localTime(AS_OF);
  const days: LookDay[] = [];
  for (let d = first.etDay; d <= last.etDay; d++) {
    const iso = isoOfDay(d);
    const edge = d === first.etDay ? `from ${clock12(first.minuteOfDay)}` : d === last.etDay ? `to ${clock12(last.minuteOfDay)}` : null;
    const s = sessionWindow(d);
    days.push({ iso, label: dayLabel(iso), holiday: holidayName(d) ?? null, session: s ?? null, edge, looks: 0, holds: 0, waits: 0, proposing: 0 });
  }
  for (const r of ROUNDS) {
    const day = days[localTime(r[0]).etDay - first.etDay];
    if (day === undefined) throw new Error(`content/looks.ts: the round at ${r[0]} falls outside the journal's days`);
    const kind = roundKind(r);
    day.looks += 1;
    if (kind === "ask") day.proposing += 1;
    else day.holds += 1;
    if (kind === "wait") day.waits += 1;
  }
  return days;
}

/** One entry per New York day, the journal's first round's day to the asOf day, none missing. */
export const LOOK_DAYS: readonly LookDay[] = build();

const sum = (f: (d: LookDay) => number) => LOOK_DAYS.reduce((s, d) => s + f(d), 0);
if (sum((d) => d.looks) !== runs.n) throw new Error("content/looks.ts: the days' rounds do not sum to runs.n");
if (sum((d) => d.holds) !== runs.holds) throw new Error("content/looks.ts: the days' holds do not sum to runs.holds");
if (sum((d) => d.waits) !== runs.declined.closed) throw new Error("content/looks.ts: the days' waits do not sum to declined.closed");
if (sum((d) => d.proposing) !== runs.proposing) throw new Error("content/looks.ts: the proposing rounds do not sum to runs.proposing");

/* ---------------- the sky clock ---------------- */

/** The dial's geometry, in the SVG's own units: its centre, the first day's ring and the last's, and the viewBox. */
export const CLOCK = { c: 280, r0: 86, r1: 246, viewBox: "-34 -6 628 572" } as const;

/** A point on the dial: `r` from the centre at a minute of the day, midnight at the top, running clockwise. */
export function dialPoint(r: number, minute: number): readonly [number, number] {
  const a = (minute / 1440) * 2 * Math.PI - Math.PI / 2;
  return [CLOCK.c + r * Math.cos(a), CLOCK.c + r * Math.sin(a)];
}

/** One day's ring: its radius, and NYSE's session that day as minutes of the day, or null when it is closed all day. */
export interface ClockRing {
  iso: string;
  label: string;
  r: number;
  session: { openMin: number; closeMin: number } | null;
}

/** One round's dot: its place among the rounds (oldest first), what it says, its ring and minute, and where it sits. */
export interface ClockDot {
  i: number;
  ts: number;
  kind: RoundKind;
  /** Its day's ring, as an index into Clock.rings. */
  ring: number;
  /** Its New York minute of the day. */
  minute: number;
  x: number;
  y: number;
}

/** The clock's rings, one per New York day, and its dots, one per round in time order, each on its day's ring. */
export interface Clock {
  rings: readonly ClockRing[];
  /** The gap between two rings, which the session band's width stays under. */
  step: number;
  dots: readonly ClockDot[];
}

/**
 * The sky clock, from the rounds and the asOf time: one ring per New York day from the first round's day (at the
 * centre) to the asOf day (at the edge), none missing, with NYSE's session on each trading day from the calendar, and
 * one dot per round on its day's ring at its minute, in time order. It throws if a round falls outside those days.
 */
export function clockRings(rounds: readonly Round[], asOf: number): Clock {
  if (rounds.length === 0) throw new Error("content/looks.ts: no rounds to draw");
  const first = localTime(rounds[0]![0]).etDay;
  const last = localTime(asOf).etDay;
  const days = last - first + 1;
  const step = days > 1 ? (CLOCK.r1 - CLOCK.r0) / (days - 1) : 0;
  const rings: ClockRing[] = [];
  for (let d = first; d <= last; d++) {
    const iso = isoOfDay(d);
    rings.push({ iso, label: dayLabel(iso), r: CLOCK.r0 + (d - first) * step, session: sessionWindow(d) ?? null });
  }
  const dots = rounds.map((r, i): ClockDot => {
    const at = localTime(r[0]);
    const k = at.etDay - first;
    const ring = rings[k];
    if (ring === undefined) throw new Error(`content/looks.ts: the round at ${r[0]} falls outside the clock's days`);
    const [x, y] = dialPoint(ring.r, at.minuteOfDay);
    return { i, ts: r[0], kind: roundKind(r), ring: k, minute: at.minuteOfDay, x, y };
  });
  return { rings, step, dots };
}

export const LOOKS_CLOCK: Clock = clockRings(ROUNDS, AS_OF);
const count = (k: RoundKind) => LOOKS_CLOCK.dots.filter((d) => d.kind === k).length;
if (count("wait") !== runs.declined.closed || count("ask") !== runs.proposing || count("hold") + count("wait") !== runs.holds)
  throw new Error("content/looks.ts: the clock's dots do not match the tally's holds, waits and proposing rounds");

/* ---------------- the moments ---------------- */

/** A Decision a proposing round became, with the vault's answer as a word and a tone. */
export interface MomentDecision {
  n: number;
  href: string;
  word: "Yes" | "No";
  tone: "yes" | "no";
}

/** A run of rounds that waited on a closed NYSE. */
export interface WaitsMoment {
  kind: "waits";
  at: number;
  when: string;
  waits: number;
}

/** A proposing round, with the Decisions of Claude's its proposals became. */
export interface SentMoment {
  kind: "sent";
  at: number;
  when: string;
  asked: number;
  decisions: readonly MomentDecision[];
}

/** One line of the moments list. */
export type Moment = WaitsMoment | SentMoment;

/** "Thu 8:14 pm": a round's weekday and clock in New York, for a run's two ends. */
const short = (sec: number) => `${dayLabel(isoOfDay(localTime(sec).etDay)).split(" ")[0]} ${clock12(localTime(sec).minuteOfDay)}`;

/**
 * The journal's moments, oldest first: each run of rounds that waited on a closed NYSE (a run is broken only by a round
 * that held for another reason, so a proposal sent in the night stays inside its night), and each proposing round with
 * the Decisions of Claude's it became and the vault's answer to each. It throws if the moments' sends or waits disagree
 * with the tally's, so the list never says more or less than the journal and the record hold.
 */
export function moments(rounds: readonly Round[], sends: number, waits: number): readonly Moment[] {
  const src = sources(rounds);
  const out: Moment[] = [];
  let run: Round[] = [];
  const close = () => {
    const w = run.filter((r) => roundKind(r) === "wait");
    if (w.length > 0) {
      const [a, b] = [w[0]![0], w.at(-1)![0]];
      out.push({ kind: "waits", at: a, when: a === b ? etWhen(a) : `${short(a)} → ${short(b)}`, waits: w.length });
    }
    run = [];
  };
  for (const r of rounds) {
    const kind = roundKind(r);
    if (kind === "hold") close();
    else run.push(r);
    if (kind === "ask") {
      const decisions = (src.get(r[0]) ?? []).map(
        (p): MomentDecision => ({ n: p.n, href: decisionPath(p.n), word: p.row.allowed ? "Yes" : "No", tone: p.row.allowed ? "yes" : "no" }),
      );
      out.push({ kind: "sent", at: r[0], when: etWhen(r[0]), asked: r[1], decisions });
    }
  }
  close();
  out.sort((a, b) => a.at - b.at);
  const sent = out.reduce((s, m) => s + (m.kind === "sent" ? m.decisions.length : 0), 0);
  const waited = out.reduce((s, m) => s + (m.kind === "waits" ? m.waits : 0), 0);
  if (sent !== sends) throw new Error(`content/looks.ts: the moments send ${sent} Decisions; the journal sent ${sends}`);
  if (waited !== waits) throw new Error(`content/looks.ts: the moments wait ${waited} rounds; the journal waited ${waits}`);
  return out;
}

export const LOOKS_MOMENTS: readonly Moment[] = moments(ROUNDS, tally.sent.round, runs.declined.closed);

/** Every Decision a round became, oldest first. */
export const LOOK_DECISIONS: readonly MomentDecision[] = LOOKS_MOMENTS.flatMap((m) => (m.kind === "sent" ? m.decisions : []));

/* ---------------- the words ---------------- */

const n = formatInt;
/** A clock with a no-break space before am or pm, so a line never ends on "7:05" with "am" below it. */
const nb = (s: string) => s.replace(/ ([ap]m)\b/g, " $1");
/** "every hour" for 60 minutes, else "every 30 minutes". */
const every = (min: number | null) => (min === 60 ? "every hour" : `every ${min} minutes`);

export const LOOKS_ID = "looks";
export const LOOKS_NUMBER = "03";
export const LOOKS_KICKER = "The agent's journal";
export const LOOKS_PATH = { label: "The live journal", href: "/now", arrow: "→" } as const;

/** The H2: the rounds, then in Base Blue the ones Claude chose not to trade on (PLAN section 2, "03 #looks"). */
export const LOOKS_H2 = { lead: `Looked ${n(runs.n)} times.`, accent: `Chose not to trade ${n(runs.holds)}.` } as const;
export const LOOKS_TITLE = `${LOOKS_H2.lead} ${LOOKS_H2.accent}`;

/**
 * The lede: how often the rule said trade while NYSE was closed and Claude waited, then, while the first run of waits
 * started on a night and the next proposing round fell in the next morning's session and the vault allowed all it sent,
 * that answer. A refresh that breaks any of those keeps only the first sentence.
 */
function lede(): string {
  const waits = `${n(runs.declined.closed)} times the rebalance rule said trade while NYSE was closed; Claude waited.`;
  const run = LOOKS_MOMENTS.find((m): m is WaitsMoment => m.kind === "waits");
  if (run === undefined) return "Claude never had to wait for NYSE to open.";
  const startDay = localTime(run.at).etDay;
  const next = LOOKS_MOMENTS.find((m): m is SentMoment => m.kind === "sent" && localTime(m.at).etDay > startDay);
  if (next === undefined) return waits;
  const at = localTime(next.at);
  const s = sessionWindow(at.etDay);
  const morning = at.etDay === startDay + 1 && at.minuteOfDay < 12 * 60 && s !== undefined && at.minuteOfDay >= s.openMin && at.minuteOfDay < s.closeMin;
  if (!morning || next.decisions.length === 0 || next.decisions.some((d) => d.tone !== "yes")) return waits;
  return `${waits} The next morning, with NYSE open, it proposed again, and the vault allowed ${andList(next.decisions.map((d) => `№ ${d.n}`))}.`;
}
export const LOOKS_LEDE = lede();

/** The source line, the text column's foot: where the rounds come from, as of when, and how often a round runs. */
export const LOOKS_SOURCE = nb(
  `Public agent journal, as of ${etWhen(AS_OF)} New York. ${n(runs.n)} rounds, ${n(runs.failed)} failed; ${n(runs.proposing)} of them proposed ${n(runs.proposals)} trades, ${n(tally.sent.round)} sent to the vault. A round ${every(runs.cadence.sessionMin)} while NYSE is open, ${every(runs.cadence.offMin)} otherwise.`,
);

/** The footnote: the Decisions before the journal starts, and what is not a round. */
function footnote(): string {
  const start = ROUNDS[0]![0];
  const before = DECISION_PAGES.filter((p) => p.log.blockTime < start);
  const owner = before.every((p) => senderKind(p) === "owner");
  const days = [...new Set(before.map((p) => dayLabel(isoOfDay(localTime(p.log.blockTime).etDay)).replace(/^\w+ /, "")))];
  const parts: string[] = [];
  if (before.length > 0)
    parts.push(
      `${before.length === 1 ? "Decision" : "Decisions"} ${andList(before.map((p) => String(p.n)))} (${andList(days)}${owner ? ", sent by the owner by hand" : ""}) came before the journal starts.`,
    );
  parts.push("The probes and the bill are not rounds; they are on the record above.");
  return parts.join(" ");
}
export const LOOKS_FOOTNOTE = footnote();

/** The clock's key: each dot and the band, in words, so colour is never the only signal. */
export const LOOKS_KEY = [
  { k: "hold", words: "held" },
  { k: "wait", words: "waited: NYSE closed" },
  { k: "ask", words: "proposed a trade" },
  { k: "session", words: "NYSE open" },
] as const;

/** The clock's one sentence, which its role="img" is labelled by. */
export const LOOKS_CAPTION = `One dot per round at its New York time, midnight at the top. One ring per day, ${LOOKS_CLOCK.rings[0]!.label} at the centre, ${LOOKS_CLOCK.rings.at(-1)!.label} at the edge.`;

/** "1 of 2 proposed" beside a sent moment whose round proposed more trades than it sent. */
export const askedLabel = (m: SentMoment) => (m.decisions.length < m.asked ? `${n(m.decisions.length)} of ${n(m.asked)} proposed` : null);
