import { companyName } from "@/content/b20-nav";
import { billLine } from "@/content/bill";
import { isoOfDay, localTime, regularSession, type Session } from "@/content/calendar";
import type { DecisionPage } from "@/content/decision-pages";
import { FACTS } from "@/content/facts";
import { dayLabel, formatInt } from "@/content/format";
import tally from "@/content/generated/journal-tally.json" with { type: "json" };
import { RECORD_SENDER } from "@/content/record";
import { REASON_LABEL, REASON_MEANING, type ReasonCode } from "@/content/reasons";
import { etDate, senderKind } from "@/content/weighbook";

/**
 * The plain receipt of a recorded Decision (story plan of 2026-12-03, P0-8): who asked, what, when in New York time,
 * the vault's answer and why, in words a newcomer reads, before any block, unit, gas or hash. Every word comes from the
 * Decision's own record: its row (content/decision-pages.ts), its sender (content/weighbook.ts senderKind, with the
 * landing's RECORD_SENDER words), the company its ticker stands for (content/b20-nav.ts), the vault's calendar for the
 * minute it was asked (content/calendar.ts), REASON_MEANING for any other refusal, and the approved bill line
 * (content/bill.ts). Nothing here is typed per Decision: test/story-sentence.test.ts snapshots each page's sentence.
 */

/** "9:14 pm", "12:58 pm", "9:28 am": a minute of the day on a 12-hour clock, as a newcomer reads the time. */
export function clock12(minuteOfDay: number): string {
  const h = Math.floor(minuteOfDay / 60);
  const m = String(minuteOfDay % 60).padStart(2, "0");
  return `${h % 12 === 0 ? 12 : h % 12}:${m} ${h < 12 ? "am" : "pm"}`;
}

/** From 6 pm the holiday's evening reads as its night: "Thanksgiving night". */
const NIGHT_FROM_MIN = 18 * 60;

/** When the Decision was asked: New York time first, then UTC for a reader anywhere else. */
export interface StoryWhen {
  /** "Thu 26 Nov, 9:14 pm New York time". */
  newYork: string;
  /** "Thanksgiving night, " on a holiday, else empty: the sentence opens with it. */
  holidayLead: string;
  /** "Fri 27 Nov 02:14 UTC". */
  utc: string;
  /** The block's time, as an ISO string, for a <time> element. */
  iso: string;
}

export function storyWhen(ts: number): StoryWhen {
  const { etDay, minuteOfDay } = localTime(ts);
  const session = regularSession(ts);
  const holidayLead = session.open || session.why !== "holiday" ? "" : `${session.holiday}${minuteOfDay >= NIGHT_FROM_MIN ? " night" : ""}, `;
  const d = new Date(ts * 1000);
  const utcMin = d.getUTCHours() * 60 + d.getUTCMinutes();
  const hhmm = `${String(Math.floor(utcMin / 60)).padStart(2, "0")}:${String(utcMin % 60).padStart(2, "0")}`;
  return {
    newYork: `${dayLabel(isoOfDay(etDay))}, ${clock12(minuteOfDay)} New York time`,
    holidayLead,
    utc: `${dayLabel(d.toISOString().slice(0, 10))} ${hhmm} UTC`,
    iso: d.toISOString().replace(".000Z", "Z"),
  };
}

/** The tail of RECORD_SENDER.probe after "as a probe: ": "a $1 test trade the owner scheduled, not a Claude proposal". */
const PROBE_GLOSS = RECORD_SENDER.probe.slice(RECORD_SENDER.probe.indexOf(": ") + 2);

/** Who sent the Decision, in the landing's words where it has them. */
export function storyWho(p: DecisionPage): string {
  switch (senderKind(p)) {
    case "claude":
      return RECORD_SENDER.agent;
    case "probe":
      return RECORD_SENDER.probe;
    case "owner":
      return "Sent by the vault's owner, by hand";
    case "bill":
      return "Sent by Maat's agent, to pay its own Claude bill";
    case "code":
      return "Sent by Maat's agent, with a note its code wrote";
  }
}

/** The subject of the sentence: who asked. */
function asker(p: DecisionPage): string {
  switch (senderKind(p)) {
    case "claude":
      return "Claude";
    case "owner":
      return "the vault's owner, by hand,";
    default:
      return "Maat's agent";
  }
}

/** "Alphabet (GOOGLc)", or the ticker alone when the site knows no company for it. */
const stock = (symbol: string) => {
  const company = companyName(symbol);
  return company === null ? symbol : `${company} (${symbol})`;
};

/**
 * Claude's own estimate of a sell's dollar value, "$1.36", taken from its words ("selling about $1.36 of it"): the log
 * holds the stock's units only, so the sentence says "about", by Claude's estimate, or says no dollar figure at all.
 */
export function claudeEstimate(p: DecisionPage): string | null {
  if (p.claude === null || p.row.action !== "SELL") return null;
  return /\babout (\$\d+(?:\.\d+)?)/.exec(p.claude.text)?.[1] ?? null;
}

/** The bill's subject from its note, "Claude API usage", or null when the note does not say it. */
const billSubject = (p: DecisionPage) => (p.bill === null ? null : (/ of (Claude API usage)\b/.exec(p.bill)?.[1] ?? null));

/**
 * What was asked, as a verb phrase after "asked to": "buy $4.68 of Alphabet (GOOGLc)". The bill is the agent's own:
 * "its" in the sentence, whose subject is the agent, and "the agent's" on the receipt's line.
 */
function askedFor(p: DecisionPage, whose = "its"): string {
  const { row } = p;
  if (p.bill !== null) {
    const subject = billSubject(p);
    return `pay ${whose} compute bill, ${row.amountLabel}${subject ? ` of ${subject}` : ""}`;
  }
  if (row.action === "BUY") return `buy ${row.amountLabel} of ${stock(row.symbol)}`;
  if (row.action === "SELL") {
    const units = p.amount.text.replace(` ${row.symbol}`, "");
    const company = companyName(row.symbol);
    const estimate = claudeEstimate(p);
    return `sell ${units} ${company === null ? row.symbol : `${company} tokens (${row.symbol})`}${estimate ? `, about ${estimate} by its own estimate` : ""}`;
  }
  return `${row.action.toLowerCase().replace(/_/g, " ")} ${row.amountLabel} of ${stock(row.symbol)}`;
}

/** The receipt's "What" line: the ask, capitalised. */
export const storyWhat = (p: DecisionPage) => {
  const what = askedFor(p, "the agent's");
  return what.charAt(0).toUpperCase() + what.slice(1);
};

/** Why the calendar had the market shut at that minute, in a clause after "the stock market". */
function closedClause(s: Exclude<Session, { open: true }>, holidayNamed: boolean): string {
  switch (s.why) {
    case "holiday":
      return holidayNamed ? "was closed for the holiday" : `was closed for ${s.holiday}`;
    case "weekend":
      return "was closed for the weekend";
    case "before-open":
      return `had not opened yet (NYSE opens at ${clock12(s.openMin)})`;
    case "after-close":
      return s.closeMin === FACTS.nyseSessionMin.value.close
        ? `had closed for the day at ${clock12(s.closeMin)}`
        : `had closed for the day, early, at ${clock12(s.closeMin)}`;
  }
}

/**
 * Why the vault said no, as a sentence. For a closed market it is the calendar's own answer for that minute, which must
 * agree with the code the vault logged (it throws if it does not); any other refusal is its REASON_MEANING.
 */
export function storyWhy(p: DecisionPage): string {
  const { row } = p;
  if (row.allowed) {
    if (p.bill !== null) return "The payee is on the vault's allowlist, the vault held the dollars (USDC), and the amount was within its caps.";
    const s = regularSession(p.log.blockTime);
    if (!s.open) throw new Error(`lib/story/sentence.ts: Decision ${p.n} was allowed at a minute the calendar holds closed`);
    const early = s.closeMin !== FACTS.nyseSessionMin.value.close ? ", an early close" : "";
    return `NYSE was open until ${clock12(s.closeMin)}${early}, and all ${FACTS.checksPerTrade.value} checks passed, so the trade went through.`;
  }
  return row.reason === "MARKET_CLOSED" ? `The stock market ${closedClause(closedAt(p), false)}.` : REASON_MEANING[row.reason as Exclude<ReasonCode, "OK">];
}

function closedAt(p: DecisionPage): Exclude<Session, { open: true }> {
  const s = regularSession(p.log.blockTime);
  if (s.open) throw new Error(`lib/story/sentence.ts: Decision ${p.n} was refused MARKET_CLOSED in a session the calendar holds open`);
  return s;
}

/** What did not happen on a refusal: no trade, and nothing left the vault (the agent still paid the network fee). */
function nothingLeft(p: DecisionPage): string {
  const { row } = p;
  if (p.bill !== null || row.action === "PAY_EXPENSE") return "Nothing was paid, and no dollars (USDC) left the vault.";
  if (row.action === "SELL") return `No trade happened, and no ${companyName(row.symbol) ?? row.symbol} tokens left the vault.`;
  return "No trade happened, and no dollars (USDC) left the vault.";
}

/** The answer in two or three words, as the receipt's verdict reads: "Refused · Market closed". */
export const storyAnswer = (p: DecisionPage) =>
  p.bill !== null
    ? billLine({ name: "Compute bill", amount: p.row.amountLabel, allowed: p.row.allowed, payee: p.log.bill?.payee ?? null, owner: p.log.bill?.owner ?? null })
    : `${p.row.allowed ? "Allowed" : "Refused"} · ${REASON_LABEL[p.row.reason]}`;

/**
 * The Decision in one paragraph: when, who asked for what, and the vault's answer with its reason. D3 reads
 * "Thanksgiving night, Thu 26 Nov, 9:14 pm New York time: Claude asked to buy $4.68 of Alphabet (GOOGLc). The vault
 * said no: the stock market was closed for the holiday. No trade happened, and no dollars (USDC) left the vault."
 */
export function storySentence(p: DecisionPage): string {
  const when = storyWhen(p.log.blockTime);
  const probe = senderKind(p) === "probe" ? `, as a probe: ${PROBE_GLOSS}` : "";
  const ask = `${when.holidayLead}${when.newYork}: ${asker(p)} asked ${p.bill !== null ? "the vault to " : "to "}${askedFor(p)}${probe}.`;
  let answer: string;
  if (p.row.allowed) answer = p.bill !== null ? "The vault paid it." : "The vault said yes: every check passed, and the trade went through.";
  else if (p.row.reason === "MARKET_CLOSED") answer = `The vault said no: the stock market ${closedClause(closedAt(p), when.holidayLead !== "")}. ${nothingLeft(p)}`;
  else answer = `The vault said no: ${REASON_LABEL[p.row.reason].toLowerCase()}. ${nothingLeft(p)}`;
  return `${ask.charAt(0).toUpperCase()}${ask.slice(1)} ${answer}`;
}

/**
 * What Claude cost the agent, beside its compute bill (story plan P2-6): the mean Claude API cost of one look at the
 * market and the sum over every look, from the public journal's tally (content/generated/journal-tally.json), as of
 * its last row. Never income: it is a cost the vault pays back.
 */
export const LOOK_COST = {
  mean: `$${(tally.runs.costUsd6.mean / 1e6).toFixed(3)}`,
  sum: `$${(tally.runs.costUsd6.sum / 1e6).toFixed(2)}`,
  looks: formatInt(tally.runs.n),
  asOf: etDate(Math.floor(Date.parse(tally.runs.last) / 1000)),
} as const;

export const lookCostLine = () =>
  `Claude cost about ${LOOK_COST.mean} a look at the market: ${LOOK_COST.sum} over ${LOOK_COST.looks} looks, as of ${LOOK_COST.asOf}.`;

/**
 * The same words for a page, with the units a line must never split bound by no-break spaces: "9:14 pm" and "New York
 * time", so a narrow column never leaves "New" at a line's end.
 */
export const glue = (text: string) => text.replace(/(\d:\d\d) (am|pm)\b/g, "$1\u00a0$2").replace(/New York time/g, "New\u00a0York\u00a0time");
