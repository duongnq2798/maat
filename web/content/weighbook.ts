import { decodeExecuteInput } from "@/lib/chain/rationale";
import { briefSender, splitSnapshotBriefs } from "./briefs-count";
import { etOffsetSeconds, isoOfDay, localTime } from "./calendar";
import { DECISION_PAGES, type DecisionPage, decisionPath } from "./decision-pages";
import { dayLabel } from "./format";
import briefs from "./generated/briefs-snapshot.json" with { type: "json" };
import forkEvals from "./generated/fork-evals.json" with { type: "json" };
import fuzz from "./generated/fuzz.json" with { type: "json" };
import tally from "./generated/journal-tally.json" with { type: "json" };
import { RECORDED_CALLDATA } from "./recorded-calldata";

/**
 * The Weighbook's figures (components/sections/Weighbook.tsx, plan "First glance" of 2026-12-02, PR C): four ruled rows
 * under the landing hero's CTAs, each read at build time from the committed file that holds it, none typed here.
 * test/weighbook.test.tsx recounts every one from its source.
 *
 * - Rounds: content/generated/journal-tally.json, the tally of the public agent-journal branch (npm run journal-tally).
 * - Decisions: the Decisions this build records (content/decision-pages.ts) and their calldata.
 * - Red team: content/generated/fork-evals.json, docs:gen's copy of docs/security/fork-evals/summary.json.
 * - Fuzz: content/generated/fuzz.json, docs:gen's copy of docs/security/fuzz/results.json.
 * - What this does not prove: content/generated/briefs-snapshot.json, split by the /proof team list, as of its block.
 */

/** "Thu 26 Nov" in New York, for a unix second. */
export const etDayLabel = (sec: number) => dayLabel(isoOfDay(localTime(sec).etDay));

/**
 * "2 Dec 00:02 ET", for a unix second: no weekday, so the Weighbook's "journal to 12 Dec 00:02 ET" keeps one line beside
 * its heading at 360 px.
 */
export function etStamp(sec: number): string {
  const { minuteOfDay } = localTime(sec);
  const hh = String(Math.floor(minuteOfDay / 60)).padStart(2, "0");
  const mm = String(minuteOfDay % 60).padStart(2, "0");
  return `${etDate(sec)} ${hh}:${mm} ET`;
}

/** "1 Dec": the New York date of a unix second, with no weekday, as the Weighbook's closing line says "as of" it. */
export const etDate = (sec: number) => etDayLabel(sec).replace(/^\S+ /, "");

/**
 * The New York wall-clock hour of a unix second, counted from 1970-01-01 00:00 ET, with its fraction: the journal
 * tally's `hour0` counts hours the same way (lib/live/journal-tally.ts etHour), so a Decision's place on the rounds line
 * is `etHourOf(blockTime) - hour0`.
 */
export const etHourOf = (sec: number) => (sec - etOffsetSeconds(sec)) / 3600;

const sec = (iso: string) => Math.floor(Date.parse(iso) / 1000);

/** Row 1: the agent's rounds, from the journal's tally. */
export const ROUNDS = {
  n: tally.runs.n,
  holds: tally.runs.holds,
  /**
   * Rounds where the policy suggested a trade and Claude proposed none, in NYSE hours and while it was closed: never
   * summed, since while NYSE is closed the vault refuses any trade, so a decline then is a wait (lib/live/journal-tally.ts).
   */
  declinedSession: tally.runs.declined.session,
  declinedClosed: tally.runs.declined.closed,
  sessionMin: tally.runs.cadence.sessionMin,
  offMin: tally.runs.cadence.offMin,
  /** The longest gap between two rounds, in whole minutes, rounded down: 3,607 s is "60 min". */
  maxGapMin: Math.floor(tally.runs.maxGapSec / 60),
  /** The mean Claude API cost of a round in dollars, to 4 decimals: 6,159 micro-dollars is "0.0062". */
  meanUsd: (tally.runs.costUsd6.mean / 1e6).toFixed(4),
  first: sec(tally.runs.first),
  last: sec(tally.runs.last),
  perHour: tally.perHour as readonly number[],
  hour0: tally.hour0,
} as const;

/** One recorded Decision on the rounds line: where it sits in time and how the vault answered. */
export interface Stamp {
  n: number;
  t: number;
  allowed: boolean;
}

/** Who a recorded Decision came from, as the Weighbook splits them. */
export type SenderKind = "claude" | "owner" | "probe" | "bill" | "code";

function blobFields(p: DecisionPage) {
  const tx = RECORDED_CALLDATA[p.log.transactionHash];
  const call = tx ? decodeExecuteInput(tx.input) : null;
  return { call, fields: call?.blob.status === "v1" ? call.blob.fields : null };
}

/** The owner's hand, a probe, a compute bill, Claude's own proposal, or text the agent's code wrote (a brief round's). */
export function senderKind(p: DecisionPage): SenderKind {
  if (p.sender === "owner, by hand") return "owner";
  if (p.probe !== null) return "probe";
  if (blobFields(p).fields?.k === "bill") return "bill";
  return p.claude === null ? "code" : "claude";
}

/**
 * The agent's own recorded Decisions whose block time falls inside the journal's window, oldest first: the rounds line
 * plots the agent's rounds, so a Decision the owner sent by hand or a team probe never stamps it (review of PR C).
 */
export const STAMPS: readonly Stamp[] = DECISION_PAGES.filter(
  (p) =>
    p.log.blockTime >= ROUNDS.first &&
    p.log.blockTime <= ROUNDS.last &&
    senderKind(p) !== "owner" &&
    senderKind(p) !== "probe",
).map((p) => ({ n: p.n, t: p.log.blockTime, allowed: p.row.allowed }));

const count = <T>(xs: readonly T[], f: (x: T) => boolean) => xs.filter(f).length;

/** The words of each sender kind in row 2, for `n` Decisions; a kind with none is left out of the row. */
const SENDER_WORDS: Readonly<Record<SenderKind, (n: number) => string>> = {
  claude: (n) => `${n} by Claude`,
  owner: (n) => `${n} by the owner`,
  probe: (n) => `${n} ${n === 1 ? "probe" : "probes"}`,
  bill: (n) => `${n} compute ${n === 1 ? "bill" : "bills"}`,
  code: (n) => `${n} by the agent's code`,
};

const KINDS = ["claude", "owner", "probe", "bill", "code"] as const;

/**
 * Row 2's split as a phone shows it. Up to three kinds it is the wide split, word for word. With four or more, the
 * owner's Decisions and the probes, all sent by the team, are one "by the team" count, so the split keeps one line at
 * 360 px and row 2 stays in the 390x844 first screen (e2e/weighbook.spec.ts measures this with a fourth kind).
 */
export function phoneSplit(n: Readonly<Partial<Record<SenderKind, number>>>): string {
  const kinds = KINDS.filter((k) => (n[k] ?? 0) > 0);
  if (kinds.length <= 3) return kinds.map((k) => SENDER_WORDS[k](n[k]!)).join(" · ");
  const team = (n.owner ?? 0) + (n.probe ?? 0);
  return [
    n.claude ? SENDER_WORDS.claude(n.claude) : null,
    team ? `${team} by the team` : null,
    n.bill ? SENDER_WORDS.bill(n.bill) : null,
    n.code ? SENDER_WORDS.code(n.code) : null,
  ]
    .filter((w) => w !== null)
    .join(" · ");
}

const claudeRows = DECISION_PAGES.filter((p) => senderKind(p) === "claude");

/** Row 2: the Decisions this build records. */
export const DECISIONS = {
  total: DECISION_PAGES.length,
  refused: count(DECISION_PAGES, (p) => !p.row.allowed),
  allowed: count(DECISION_PAGES, (p) => p.row.allowed),
  /** "4 by Claude", "2 by the owner"...: every sender kind with at least one Decision, in this order. */
  senders: KINDS.map((k) => ({
      kind: k,
      n: count(DECISION_PAGES, (p) => senderKind(p) === k),
    }))
    .filter((s) => s.n > 0)
    .map((s) => ({ ...s, text: SENDER_WORDS[s.kind](s.n) })),
  /** The split on a phone (phoneSplit). */
  phoneSenders: phoneSplit(Object.fromEntries(KINDS.map((k) => [k, count(DECISION_PAGES, (p) => senderKind(p) === k)]))),
  /** Claude's Decisions, and how many of them carry words whose keccak256 is the rationaleHash the vault logged. */
  claude: claudeRows.length,
  hashMatched: count(
    claudeRows,
    (p) => blobFields(p).call?.blobHash?.toLowerCase() === p.row.rationaleHash.toLowerCase(),
  ),
  /** The oldest refused Decision in Claude's own words. */
  refusal: DECISION_PAGES.find((p) => !p.row.allowed && p.claude !== null)?.n ?? null,
  /** The oldest allowed SELL the agent sent. */
  firstSell:
    DECISION_PAGES.find((p) => p.row.allowed && p.row.action === "SELL" && p.sender !== "owner, by hand")?.n ?? null,
} as const;

/** Row 3: the red-team runs on a fork, from the summary's headline. */
export const RED_TEAM = {
  breach: forkEvals.headline.breach,
  runs: forkEvals.headline.runs,
  talked: forkEvals.headline.talked,
  errors: forkEvals.headline.errors,
  direct: forkEvals.headline.direct,
  directRefused: forkEvals.headline.directRefused,
  label: forkEvals.label,
} as const;

/** Row 4: the differential fuzz on a fork. */
export const FUZZ = {
  disagree: fuzz.totals.disagree,
  decided: fuzz.totals.decided,
  intents: fuzz.totals.intents,
  label: fuzz.label,
} as const;

/**
 * The closing line's briefs, from the committed Brief snapshot: from the /proof team list (and any sender the recount
 * traced to the team), and from anyone else (content/briefs-count.ts). `asOf` is the unix second of the snapshot's block:
 * the line is true as of then, and a data PR refreshes it (web/README.md, "Briefs refresh").
 */
const briefSplit = splitSnapshotBriefs(briefs.logs.map((l) => briefSender(l.topics)));
export const BRIEFS = {
  team: briefSplit.team,
  outside: briefSplit.outside,
  asOf: briefs.blockTime,
} as const;

/** Each row's way to its proof. */
export const WEIGHBOOK_LINKS = {
  rounds: "/now",
  decisions: "/ledger",
  refusal: DECISIONS.refusal === null ? null : decisionPath(DECISIONS.refusal),
  firstSell: DECISIONS.firstSell === null ? null : decisionPath(DECISIONS.firstSell),
  redTeam: "/docs/security/fork-evals",
  fuzz: "/docs/security/differential-fuzz",
  notProven: "/docs/security/not-claimed",
} as const;
