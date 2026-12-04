import { holidayName, isoOfDay, localTime, sessionWindow } from "./calendar";
import { DECISION_PAGES, type DecisionPage, decisionPath } from "./decision-pages";
import { andList, dayLabel, formatInt } from "./format";
import tally from "./generated/journal-tally.json" with { type: "json" };
import { clock12, etWhen } from "./hero-finding";
import { senderKind } from "./weighbook";
import { type RecordedSigil, sigilOf } from "@/lib/sigil/record";

/**
 * The looks (Night Hall amendment 1, section 4 L4; chart C1 of section 5): every round of Maat's agent, one row per New
 * York day, from the journal tally's per-round array (content/generated/journal-tally.json, `rounds`, PR #221) and the
 * site's calendar (content/calendar.ts). A look the agent waited on is a tick; a look where the rebalance rule said
 * trade while NYSE was closed is a ring; a look where Claude proposed is the mark of each Decision it became, matched
 * to the round by block time. Every count, day and minute here is computed, never typed: the tally keeps growing, so
 * the rows, the notes and the table follow it. If the record and the journal ever disagree (a Decision of Claude's with
 * no proposing round before it, or sends that do not add up), the build fails here rather than draw a look the record
 * does not hold. test/looks.test.tsx recounts every part.
 */

type Round = readonly [tsSec: number, proposed: number, declinedClosed: number];
const ROUNDS = tally.rounds as unknown as readonly Round[];
const { runs } = tally;

if (ROUNDS.length !== runs.n) throw new Error("content/looks.ts: the tally's rounds array and runs.n disagree");

const MINUTES = 24 * 60;

/** A proposing look and what it became: the trades Claude asked for, and the Decisions of Claude's the vault wrote. */
export interface Proposal {
  /** The look's minute of its New York day. */
  minute: number;
  /** "9:14 pm". */
  clock: string;
  /** Trades Claude proposed in this look. */
  asked: number;
  /** The Decisions it became, oldest first, each with its mark. */
  decisions: readonly { n: number; href: string; sigil: RecordedSigil }[];
}

/** One New York day of looks: one row of chart C1 and one row of its table. */
export interface LookDay {
  /** "2026-11-26". */
  iso: string;
  /** "Thu 26 Nov". */
  label: string;
  /** The holiday NYSE keeps that day ("Thanksgiving"), if any. */
  holiday: string | null;
  /** NYSE's regular session that day, in minutes of the day, or null when it is closed all day. */
  session: { openMin: number; closeMin: number } | null;
  /** The part of the day the journal covers: from the first look on its first day, to the asOf minute on its last. */
  from: number;
  to: number;
  /** "from 8:14 pm" on the journal's first day, "to 7:05 am" on the asOf day, else null. */
  edge: string | null;
  looks: number;
  /** Looks with no proposal: Claude chose not to trade. The rings are among them. */
  holds: number;
  /** Minutes of the looks Claude waited on where the rule did not say trade. */
  ticks: readonly number[];
  /** Minutes of the looks where the rebalance rule said trade, NYSE was closed and Claude waited. */
  rings: readonly number[];
  proposals: readonly Proposal[];
}

/** Claude's own Decisions, oldest first: the ones a proposing look can become (amendment 1, L4). */
const CLAUDE_PAGES: readonly DecisionPage[] = DECISION_PAGES.filter((p) => senderKind(p) === "claude");

/** The longest a proposal waits between its look and its Decision's block: one session tick. */
const SEND_WINDOW_SEC = (runs.cadence.sessionMin ?? 15) * 60;

/** The proposing look each of Claude's Decisions came from: the latest one at or before its block, within a tick. */
const SOURCE = new Map<number, DecisionPage[]>();
for (const p of CLAUDE_PAGES) {
  const t = p.log.blockTime;
  const round = ROUNDS.filter((r) => r[1] > 0 && r[0] <= t).at(-1);
  if (round === undefined || t - round[0] > SEND_WINDOW_SEC)
    throw new Error(`content/looks.ts: Decision ${p.n} of Claude's has no proposing look in the ${SEND_WINDOW_SEC} s before its block`);
  SOURCE.set(round[0], [...(SOURCE.get(round[0]) ?? []), p]);
}
if (CLAUDE_PAGES.length !== tally.sent.round)
  throw new Error(`content/looks.ts: the journal sent ${tally.sent.round} round intents; the record holds ${CLAUDE_PAGES.length} Decisions of Claude's`);

function build(): readonly LookDay[] {
  const asOf = Math.floor(Date.parse(tally.asOf) / 1000);
  const first = localTime(ROUNDS[0]![0]);
  const last = localTime(asOf);
  const days: LookDay[] = [];
  for (let d = first.etDay; d <= last.etDay; d++) {
    const iso = isoOfDay(d);
    const from = d === first.etDay ? first.minuteOfDay : 0;
    const to = d === last.etDay ? last.minuteOfDay + 1 : MINUTES;
    const edge = d === first.etDay ? `from ${clock12(from)}` : d === last.etDay ? `to ${clock12(last.minuteOfDay)}` : null;
    const s = sessionWindow(d);
    days.push({
      iso,
      label: dayLabel(iso),
      holiday: holidayName(d) ?? null,
      session: s ?? null,
      from,
      to,
      edge,
      looks: 0,
      holds: 0,
      ticks: [],
      rings: [],
      proposals: [],
    });
  }
  for (const [ts, asked, ring] of ROUNDS) {
    const at = localTime(ts);
    const day = days[at.etDay - first.etDay];
    if (day === undefined) throw new Error(`content/looks.ts: the look at ${ts} falls outside the journal's days`);
    day.looks += 1;
    if (asked > 0) {
      const pages = SOURCE.get(ts) ?? [];
      (day.proposals as Proposal[]).push({
        minute: at.minuteOfDay,
        clock: clock12(at.minuteOfDay),
        asked,
        decisions: pages.map((p) => ({ n: p.n, href: decisionPath(p.n), sigil: sigilOf(p) })),
      });
    } else {
      day.holds += 1;
      (ring ? (day.rings as number[]) : (day.ticks as number[])).push(at.minuteOfDay);
    }
  }
  return days;
}

/** One row per New York day, the journal's first look's day to the asOf day, none missing. */
export const LOOK_DAYS: readonly LookDay[] = build();

const sum = (f: (d: LookDay) => number) => LOOK_DAYS.reduce((s, d) => s + f(d), 0);
if (sum((d) => d.looks) !== runs.n) throw new Error("content/looks.ts: the days' looks do not sum to runs.n");
if (sum((d) => d.holds) !== runs.holds) throw new Error("content/looks.ts: the days' holds do not sum to runs.holds");
if (sum((d) => d.rings.length) !== runs.declined.closed) throw new Error("content/looks.ts: the rings do not sum to declined.closed");
if (sum((d) => d.proposals.length) !== runs.proposing) throw new Error("content/looks.ts: the proposing looks do not sum to runs.proposing");

/** Every Decision a look became, oldest first. */
export const LOOK_DECISIONS = LOOK_DAYS.flatMap((d) => d.proposals.flatMap((p) => p.decisions));

const n = formatInt;
/** A clock with a no-break space before am or pm, so a line never ends on "7:05" with "am" below it. */
const nb = (clock: string) => clock.replace(/ ([ap]m)$/, " $1");
/** "every hour" for 60 minutes, else "every 30 minutes". */
const every = (min: number | null) => (min === 60 ? "every hour" : `every ${min} minutes`);

export const LOOKS_ID = "looks";

/** The headline (amendment 1, L4). */
export const LOOKS_TITLE = `Maat's agent looked ${n(runs.n)} times. It chose not to trade ${n(runs.holds)}.`;

/** The sub, the section's lead. */
export const LOOKS_LEAD = `It looks ${every(runs.cadence.offMin)}, and every ${runs.cadence.sessionMin} minutes while NYSE (the New York Stock Exchange) is open. Each tick is one look, New York time, as of ${nb(etWhen(Math.floor(Date.parse(tally.asOf) / 1000)))}.`;

/** The chart's one sentence on top, which its role="img" is labelled by. */
export const LOOKS_CAPTION = "One row per New York day, midnight to midnight: grey while NYSE is closed, white while it is open.";

/**
 * The ring note (L4): dated to the one night all the rings fell on, while they did. A refresh that adds a closed-market
 * decline on another night turns it into the undated line (STORY-PLAN section 7).
 */
function ringNote(): string {
  const rings = LOOK_DAYS.flatMap((d) => d.rings.map((minute) => ({ day: d, minute })));
  const count = n(rings.length);
  const undated = `${count} times the rebalance rule said trade while the market was closed; Claude waited.`;
  if (rings.length === 0) return "";
  const night = rings[0]!.day;
  const nightAt = LOOK_DAYS.indexOf(night);
  const next = LOOK_DAYS[nightAt + 1];
  // The night runs from 20:00 ET to the next day's open (amendment 1, section 11, truth N2).
  const onNight = (r: (typeof rings)[number]) =>
    (r.day === night && r.minute >= 20 * 60) || (next !== undefined && r.day === next && next.session !== null && r.minute < next.session.openMin);
  if (night.holiday === null || !rings.every(onNight)) return undated;
  const firstAt = nb(clock12(rings[0]!.minute));
  const lastAt = nb(clock12(rings.at(-1)!.minute));
  return `${count} times the rebalance rule said trade while NYSE was closed; Claude waited. All ${count} fell on ${night.holiday} night, from ${firstAt} to ${lastAt}.`;
}
export const LOOKS_RING_NOTE = ringNote();

/**
 * What the vault said to the Decisions the looks became, from the record: it names the one ember mark in the chart
 * (a refusal) for a reader who skipped the hero. It never says why a proposal was not sent.
 */
function verdict(): string {
  const said = (allowed: boolean) => CLAUDE_PAGES.filter((p) => p.row.allowed === allowed).map((p) => String(p.n));
  const [refused, allowed] = [said(false), said(true)];
  if (refused.length === 0) return "The vault allowed every one.";
  if (allowed.length === 0) return "The vault refused every one.";
  return `The vault refused ${andList(refused)} and allowed ${andList(allowed)}.`;
}

/** The proposal note (L4), with the Decisions it names; it never says why a proposal was not sent. */
export const LOOKS_PROPOSAL_NOTE = {
  lead: `${n(runs.proposing)} looks proposed ${n(runs.proposals)} trades; ${n(tally.sent.round)} were sent to the vault and became `,
  decisions: LOOK_DECISIONS.map(({ n: k, href }) => ({ n: k, href })),
  verdict: verdict(),
} as const;
if (LOOK_DECISIONS.length !== tally.sent.round) throw new Error("content/looks.ts: the looks' Decisions do not match the journal's sends");

/** The footnote (L4): the Decisions before the journal starts, and what is not a look. */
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
  parts.push("The probes and the bill are not looks; they are on the record above.");
  return parts.join(" ");
}
export const LOOKS_FOOTNOTE = footnote();

/** Where a reader checks the looks: the agent's public journal, live on /now. */
export const LOOKS_SOURCE = { text: "From the agent's public journal, read when this page was built.", href: "/now", link: "The journal, live" } as const;

/** Axis labels, a quarter-day apart. The phone writes midnight as "12 am" so the end labels fit beside "6 am". */
export const LOOKS_AXIS = [
  { minute: 0, wide: "midnight", narrow: "12 am" },
  { minute: 360, wide: "6 am", narrow: "6 am" },
  { minute: 720, wide: "noon", narrow: "noon" },
  { minute: 1080, wide: "6 pm", narrow: "6 pm" },
  { minute: 1440, wide: "midnight", narrow: "12 am" },
] as const;

/** "asked for 2, sent 1" beside a proposing look's mark where not every trade it asked for was sent. */
export const askedLabel = (p: Proposal) => (p.decisions.length < p.asked ? `asked for ${n(p.asked)}, sent ${n(p.decisions.length)}` : null);

/** A minute of the day as a share of the row's width, in percent. */
export const pct = (minute: number) => `${+((minute / MINUTES) * 100).toFixed(3)}%`;
