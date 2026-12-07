import { STAGE, type StageDecision, type StageTone } from "./hero-stage";
import { RECORD_LINKS } from "./record";
import { REASON_LABEL, type RefusalCode } from "./reasons";
import { DECISIONS, type SenderKind } from "./weighbook";
import { countWords } from "@/lib/sigil/wall";

/**
 * 01 #record, the landing's first second-layer section (paper redesign, PLAN section 2, "01 #record"; amendment 2,
 * ruling M1): the record on paper. Every word and count here is computed at build time from the committed record
 * (DECISION_PAGES through content/hero-stage.ts STAGE and content/weighbook.ts DECISIONS), never typed, and the module
 * throws rather than ship a sentence the record does not say. test/record.test.tsx holds each line to its source.
 */

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The section's number and kicker, and its path link on the right: every Decision on /ledger (RECORD_LINKS). */
export const RECORD_NUMBER = "01";
export const RECORD_KICKER = "The record";
export const RECORD_PATH = RECORD_LINKS[0];

/** "Nine answers so far." + "Three were no.": the second clause is literally a no, so it is the one set in ember. */
export const RECORD_H2 = {
  lead: `${capital(countWords(DECISIONS.total))} ${DECISIONS.total === 1 ? "answer" : "answers"} so far.`,
  no: `${capital(countWords(DECISIONS.refused))} ${DECISIONS.refused === 1 ? "was" : "were"} no.`,
} as const;

/** The legend of the marks, around its three coloured words: blue for yes, ember for no, silver for a bill paid. */
export const RECORD_LEGEND = {
  before: "Each mark is drawn from its own transaction hash. A whole ",
  yes: "blue",
  mid: " ring is yes, a broken ",
  no: "ember",
  after: " ring is no, ",
  bill: "silver",
  end: " is a bill paid.",
} as const;

/** Each sender kind's readout label, by its count. */
const SENDER_LABEL: Readonly<Record<SenderKind, (n: number) => string>> = {
  claude: () => "By Claude",
  owner: () => "By the owner",
  probe: (n) => (n === 1 ? "Probe" : "Probes"),
  bill: (n) => (n === 1 ? "Compute bill" : "Compute bills"),
  code: () => "By the agent's code",
};

/** Who sent the record's Decisions: every sender kind with at least one, in DECISIONS.senders' order. */
export const RECORD_SENDERS: readonly { kind: SenderKind; label: string; n: number }[] = DECISIONS.senders.map((s) => ({
  kind: s.kind,
  label: SENDER_LABEL[s.kind](s.n),
  n: s.n,
}));

const bills = STAGE.filter((d) => d.kind === "bill");
const buys = STAGE.filter((d) => d.kind === "allowed" && d.chip.startsWith("BUY "));
if (bills.length === 0 || buys.length === 0) {
  throw new Error("content/record-section.ts: the record holds no paid bill or no allowed buy, so the loop's heading would not hold");
}
const firstBill = bills[0]!;
if (firstBill.billTo === null) throw new Error(`content/record-section.ts: Decision ${firstBill.n} is a bill with no payee line`);
const strayBill = bills.find((d) => d.billTo !== firstBill.billTo);
if (strayBill) throw new Error(`content/record-section.ts: Decision ${strayBill.n} paid another payee, so one payee line would not hold`);

/** "$1.00", or "$1.00 and $1.01": each paid bill's amount, as the ledger writes it, oldest first. */
const billAmounts = (() => {
  const amounts = bills.map((d) => d.chip.replace(/^Compute bill /, ""));
  return amounts.length === 1 ? amounts[0]! : `${amounts.slice(0, -1).join(", ")} and ${amounts[amounts.length - 1]!}`;
})();

/**
 * The treasury loop's heading, folded into the record (story plan P0-2, ruling R1, kept by amendment 2): buying is
 * live, since the vault allowed a buy, and its bills are paid, since it paid each one it recorded ("its first bill"
 * while there is one). The note under it gives those bills as the ledger writes them, and how many of Claude's sealed
 * reasons still hash to the fingerprint the vault logged.
 */
export const RECORD_LOOP = {
  title: bills.length === 1 ? "Buying is live. Its first bill is paid." : "Buying is live. Its bills are paid.",
  bill:
    bills.length === 1
      ? `Compute bill paid · ${billAmounts} · ${firstBill.billTo}.`
      : `${capital(countWords(bills.length))} compute bills paid · ${billAmounts} · ${firstBill.billTo}.`,
  sealed: `Claude's reasons, sealed on Base: ${DECISIONS.hashMatched} of ${DECISIONS.claude} still match their fingerprint.`,
} as const;

/** A tile's coloured line: "No: market closed", "Yes: allowed", "Paid: compute bill". */
export function tileLine(d: StageDecision): string {
  if (d.kind === "bill") return "Paid: compute bill";
  if (d.kind === "allowed") return "Yes: allowed";
  const label = REASON_LABEL[d.reason as RefusalCode];
  if (label === undefined) throw new Error(`content/record-section.ts: Decision ${d.n}'s reason ${d.reason} has no label`);
  // "Market closed" reads "market closed" after the colon; a label that opens on an acronym ("NAV ...") keeps it.
  const lower = /^[A-Z][a-z]/.test(label) ? label.charAt(0).toLowerCase() + label.slice(1) : label;
  return `No: ${lower}`;
}

/** One tile of the record: a Decision's mark, its number and New York time, its answer, what it did and who sent it. */
export interface RecordTile {
  n: number;
  href: string;
  kind: StageDecision["kind"];
  tone: StageTone;
  sigil: StageDecision["sigil"];
  /** "26 Nov, 9:14 pm": the block's time in New York, without the weekday the stage's caption gives it. */
  when: string;
  line: string;
  /** "Buy $4.68 of Alphabet (GOOGLc)". */
  what: string;
  /** "proposed by Claude"; a probe says in full that it is a test trade the owner scheduled, not a Claude proposal. */
  who: string;
}

/** Every recorded Decision as a tile, oldest first: the stage's own rows, so the tape, the stage and the record agree. */
export const RECORD_TILES: readonly RecordTile[] = STAGE.map((d) => ({
  n: d.n,
  href: d.href,
  kind: d.kind,
  tone: d.tone,
  sigil: d.sigil,
  when: d.when.replace(/^[A-Z][a-z]{2} /, ""),
  line: tileLine(d),
  what: d.what,
  who: d.who,
}));
