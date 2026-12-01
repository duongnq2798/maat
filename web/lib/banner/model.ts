import type { Hash } from "viem";
import { DAY_SECONDS, etToTimestamp, holidayName, isoOfDay, localTime, sessionWindow, weekday } from "@/content/calendar";
import { CHECK_LABELS, type CheckMark } from "@/content/engine";
import { clockLabel, dayLabel, formatInt } from "@/content/format";
import { REASON_LABEL, reasonText } from "@/content/reasons";
import { MAINNET_DECISIONS } from "@/content/recorded-decisions";
import { balanceTicks } from "@/lib/card/model";
import { CHIPS, FOOTER_PATHS, FOOTERS, HEADLINES, LABEL, PROMISES, QUOTES, type FooterKind, type Quote } from "./copy";
import { addressPayload, txPayload } from "./qr";
import {
  CALLDATA_SRC,
  capChange,
  checkTimestampCommand,
  DECISION_TXS,
  decisionOf,
  deploymentsOf,
  filmExpect,
  firstSell,
  journalDay,
  journalRow,
  preregDigest,
  recordedCall,
  recordedDecisions,
  recordQuote,
  shortenVerifyLine,
  stampTable,
  verifyCommand,
  verifyScriptFacts,
  verifyTranscript,
  verifyUsage,
  recountScriptFacts,
  type RecordedDecision,
} from "./sources";

// The banner model: every value a banner prints, computed from a committed file or a captured keyless read, each
// registered as a fact with its source. brand/banner draws only what this model holds; test/banner-truth.test.ts holds
// each fact to its source and each drawn text with a digit to a fact.

export const SLUGS = ["thanksgiving-receipt", "verify-mjs", "what-maat-is", "ask-open", "prereg-stamp", "success-and-refused", "recount", "first-sell"] as const;
export type Slug = (typeof SLUGS)[number];

/**
 * Each banner's post in the build-in-public plan. "PROPOSAL post N" is section 5 of the redesign audit's PROPOSAL.md,
 * never the 25 Nov thread's P1-P6. One banner holds the pin.
 */
export const POST_ID: Readonly<Record<Slug, string>> = {
  "thanksgiving-receipt": "the pinned post refresh, with text that says Claude sent the buy on purpose (24.S3)",
  "verify-mjs": "PROPOSAL post 1 (verify.mjs)",
  "what-maat-is": "the X header (1500x500); the 1600 and 1080 pages are an evergreen card, not a second pin",
  "ask-open": "26.T (Telegram) and the owner's own /ask thread; never in 26.O replies under other people's posts",
  "prereg-stamp": "an early preview only (State A); PROPOSAL post 10 needs State B, which is not built",
  "success-and-refused": "PROPOSAL post 4 (post only once V2 is live)",
  recount: "27.C",
  "first-sell": "the post on the agent's first sell (build-in-public 2026-12-01-first-sell.md)",
};

/**
 * What a page at drop step `drop` leaves out (design.md 2.8): 1 the rationale, 2 gas, 3 the proof line, 4 chips 3-4,
 * 5 the promise. A banner that keeps its rationale (B2: its image must say Claude sent the buy) drops gas, then the
 * proof line, then the rationale. brand/banner/layouts.tsx draws by it and lib/banner/alt.ts reads by it.
 */
export function dropsOf(keepRationale: boolean, drop: number) {
  return {
    gas: drop >= (keepRationale ? 1 : 2),
    proof: drop >= (keepRationale ? 2 : 3),
    rationale: drop >= (keepRationale ? 3 : 1),
    chips34: drop >= 4,
    promise: drop >= 5,
  };
}

/** The banners whose numbers move with Base: render them again on the day they are posted. */
export const RE_RENDER: ReadonlySet<Slug> = new Set<Slug>(["ask-open", "recount"]);

/** What the generator read live, or a test's committed copy of one such read (test/fixtures/banner/captures.json). */
export interface Captures {
  /** ISO time the reads were made. */
  at: string;
  verify: { args: string[]; stdout: string; exit: number };
  /** verify.mjs run on the agent's first sell, as a stranger runs it with no journal (its chain spans several day files). */
  verifySell: { args: string[]; stdout: string; exit: number };
  checkTimestamp: { args: string[]; stdout: string; exit: number };
  recount: { toBlock: number; stdout: string; csv: string; exit: number };
  /** origin/agent-journal:journal/2026-11-27.jsonl, byte for byte. */
  journalDay: { name: string; text: string };
  /** The line of origin/agent-journal:journal/2026-11-29.jsonl that answers brief #1. */
  briefRow: { file: string; line: number; text: string };
  reads: {
    head: number;
    decisionReceipt: { txHash: string; status: "success" | "reverted"; blockNumber: number; gasUsed: number; blockTime: number };
    brief: { txHash: string; blockNumber: number; logIndex: number; id: number; from: string; text: string; blockTime: number };
    stamp: { txHash: string; blockNumber: number; blockTime: number; from: string; to: string; getTimestamp: number };
    /** The agent's first sell: its tx, its receipt's Decision log, and the vault's cap for the sold stock around it. */
    sell: {
      txHash: string;
      status: "success" | "reverted";
      blockNumber: number;
      gasUsed: number;
      blockTime: number;
      from: string;
      input: string;
      log: { logIndex: number; topics: string[]; data: string };
      /**
       * tokenConfig(stock).maxWeightBps of the vault at the cap change's block - 1 and at its block, and at the sell's
       * block - 1; and the cap change block's time.
       */
      cap: { before: number; after: number; atSell: number; blockTime: number };
    };
  };
}

export interface FactRow {
  key: string;
  /** The text the banner prints for it. */
  display: string;
  value: string | number | boolean;
  source: string;
  block?: number;
}

export interface Verdict {
  word: string;
  tone: "refuse" | "accent";
  /** "Market closed (MARKET_CLOSED)": the plain label, then the code as onchain (docs/brand/lexicon.md). */
  reason: string;
  /** The two halves of `reason`, for a column too narrow to hold it on one line. */
  label: string;
  code: string;
  ticks: CheckMark[];
}

/** A long hex value in groups of four, four groups a line, never shortened; `prefix` hangs before the first line. */
export interface HexLines {
  prefix: string;
  lines: string[];
  full: string;
}

export interface FieldRow {
  label: string;
  value: string;
  /** Dropped first when a layout does not fit. */
  optional?: boolean;
  /** Drawn on the tall page only, which has the room. */
  tallOnly?: boolean;
}

export type RailModel =
  | {
      kind: "week";
      caption: string;
      /** Whose Decisions the ticks are, and the month: "MAAT'S AGENT · NOV 2026". */
      label: string;
      /** The week chart's title: whose Decisions, on what, which week. */
      title: string;
      from: number;
      to: number;
      /** Each day's label, and its short form ("MON 23") for a rail too narrow for the long one. */
      days: { at: number; label: string; short: string }[];
      bands: { from: number; to: number }[];
      ticks: { at: number; allowed: boolean; hero: boolean }[];
    }
  | { kind: "chain"; caption: string; cells: number; anchor: number; sent: number; labels: { cell: number; text: string; align: "start" | "end" }[] }
  | { kind: "span"; caption: string; from: number; to: number; nodes: { at: number; text: string; tone: "plain" | "accent" | "team" | "ink"; hero: boolean }[]; middle: string }
  | { kind: "lanes"; caption: string; from: number; to: number; lanes: { label: string; ticks: { at: number; allowed: boolean }[] }[]; ends: [string, string] };

export type Artifact =
  | {
      kind: "receipt";
      /** The paper's ink band. */
      label: string;
      sender: string;
      intent: string;
      verdict: Verdict;
      fields: FieldRow[];
      tx: HexLines;
      rationale: { label: string; text: string } | null;
    }
  | {
      kind: "terminal";
      /** The ink band of the strip under the terminal. */
      band: string;
      command: string[];
      /** The run's first line, shortened as the docs shorten it: drawn where the terminal is wide enough for it. */
      intent: string;
      lines: string[];
      trimmed: string;
      hero: string;
      exit: string;
      strip: { verdict: Verdict; tx: HexLines };
    }
  | { kind: "week" }
  | {
      kind: "brief";
      header: string;
      brief: { label: string; text: string; clipped: boolean };
      reply: { label: string; text: string; clipped: boolean };
      hero: string;
      /** The brief's time, the reply's and the gap: drawn on the rail, read out in the alt text. */
      times: { brief: string; reply: string; gap: string };
      fields: FieldRow[];
      tx: HexLines;
    }
  | {
      kind: "stamp";
      band: string;
      hero: string;
      by: string;
      side: FieldRow[];
      file: string;
      commit: HexLines;
      sha: HexLines;
      tx: HexLines;
    }
  | {
      kind: "split";
      band: string;
      /** What was proposed, and by whom: drawn where the page has the room. */
      intent: string;
      sender: string;
      /** What the tx receipt says: its status field and the word Basescan prints for it. */
      left: { label: string; status: string; word: string };
      /** What the vault's Decision log says: its allowed field and the verdict. */
      right: { label: string; field: string; verdict: Verdict };
      fields: FieldRow[];
      tx: HexLines;
    }
  | { kind: "recount"; label: string; lines: string[] };

/** The vault's nine checks of one Decision, in order, and what they say in words. */
export interface Checks {
  marks: CheckMark[];
  labels: string[];
  /** One or two caps lines: "CHECK 4 OF 9, MARKET SESSION: FAILED" and "1-3 PASSED · 5-9 NOT REACHED". */
  caption: string[];
}

export interface BannerModel {
  slug: Slug;
  postId: string;
  headline: string;
  promise: string | null;
  chips: string[];
  /** The nine-check ruler drawn in the chips' place (B2, B7). */
  checks: Checks | null;
  proofLine: string | null;
  /** The chip that only repeats the proof line: it stands aside while the proof line is drawn. */
  proofChip: string | null;
  footer: string;
  footerKind: FooterKind;
  /** The site page named after the domain in the footer, where the post asks the reader to act. */
  footerPath: string | null;
  /** The rationale outlasts gas in the drop order: B2's image must say Claude sent the buy (growth review). */
  keepRationale: boolean;
  /** The week's pattern in words, computed from the ticks and the sessions: the alt text reads it out. */
  pattern: string | null;
  rail: RailModel;
  artifact: Artifact;
  qr: { payload: string; caption: string } | null;
  /** Variants a layout also draws: the ink one is the owner's call (design.md 2.10). */
  inkVariant: boolean;
  /** The canvases drawn: every banner is wide and tall; B1 also draws the X header. */
  header: boolean;
  facts: FactRow[];
  quotes: Quote[];
}

// ---- formatting, from the repo's own helpers

const pad2 = (n: number) => String(n).padStart(2, "0");
/** "02:14:46" in UTC. */
export const utcClock = (ts: number) => {
  const d = new Date(ts * 1000);
  return `${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}:${pad2(d.getUTCSeconds())}`;
};
/** "Fri 27 Nov", the UTC day. */
export const utcDay = (ts: number) => dayLabel(new Date(ts * 1000).toISOString().slice(0, 10));
/** "21:14", New York time, from the calendar port. */
export const etClock = (ts: number) => clockLabel(localTime(ts).minuteOfDay);
/** "Thu 26 Nov", the New York day. */
export const etDay = (ts: number) => dayLabel(isoOfDay(localTime(ts).etDay));

/** A hex value in groups of four, four groups a line; a 0x value hangs its "0x" before the first line. */
export function hexLines(hex: string): HexLines {
  const body = hex.startsWith("0x") ? hex.slice(2) : hex;
  if (!/^[0-9a-f]+$/.test(body)) throw new Error(`not a lowercase hex value: ${hex}`);
  const groups = body.match(/.{1,4}/g)!;
  const lines: string[] = [];
  for (let i = 0; i < groups.length; i += 4) lines.push(groups.slice(i, i + 4).join(" "));
  return { prefix: hex.startsWith("0x") ? "0x" : "", lines, full: hex };
}

/** "0xca9e…bed6", as the docs shorten a hash in a command; never used inside a receipt. */
export const shortHash = (h: string) => `${h.slice(0, 6)}…${h.slice(-4)}`;
/** "5384e9f0…3c80". */
export const shortCommit = (c: string) => `${c.slice(0, 8)}…${c.slice(-4)}`;

/** "22 h 44 m 31 s". */
export function gapLabel(seconds: number): string {
  if (!Number.isInteger(seconds) || seconds < 0) throw new Error(`not a gap: ${seconds}`);
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return h > 0 ? `${h} h ${m} m ${s} s` : `${m} min ${s} s`;
}

// ---- the fact registry

class Facts {
  readonly rows: FactRow[] = [];
  readonly quotes: Quote[] = [];
  /** Registers a value and returns the text printed for it. */
  add(key: string, display: string, source: string, value: string | number | boolean = display, block?: number): string {
    const old = this.rows.find((r) => r.key === key);
    if (old) {
      if (old.display !== display) throw new Error(`fact ${key} is "${old.display}" and "${display}"`);
      return display;
    }
    this.rows.push(block === undefined ? { key, display, value, source } : { key, display, value, source, block });
    return display;
  }
  quote(q: Quote): string {
    if (!this.quotes.includes(q)) this.quotes.push(q);
    return q.text;
  }
}

const SRC = {
  decisions: "web/content/recorded-decisions.ts MAINNET_DECISIONS, decoded by web/lib/chain/events.ts decodeVaultLogs",
  calendar: "web/content/calendar.ts (localTime, sessionWindow, holidayName)",
  deployments: "web/content/generated/deployments.json (deployments/README.md)",
  stamp: "docs/security/fork-evals/README.md, Timestamp on Base",
  transcript: "web/content/docs/guides/verify-by-hand.mdx transcript",
};

const SENDER_NAME: Readonly<Record<string, string>> = { agent: "Maat's agent", probe: "probe", "owner, by hand": "owner, by hand", "brief-driven": "brief-driven" };

function verdictOf(d: RecordedDecision): Verdict {
  return {
    word: d.allowed ? LABEL.allowed : LABEL.refused,
    tone: d.allowed ? "accent" : "refuse",
    reason: reasonText(d.reason),
    label: REASON_LABEL[d.reason],
    code: d.reason,
    ticks: balanceTicks(d.action, d.reason),
  };
}

/** "1-3", or "4" for a run of one. */
const span = (from: number, to: number) => (from === to ? String(from) : `${from}-${to}`);
const TICKS_SRC = "web/lib/card/model.ts balanceTicks(action, reason), web/content/engine.ts CHECK_LABELS";

/** The nine checks of a Decision, as the Balance glyph draws them, and their result in words. */
function checksOf(f: Facts, d: RecordedDecision): Checks {
  const marks = balanceTicks(d.action, d.reason);
  const n = f.add("checks.count", String(marks.length), TICKS_SRC, marks.length);
  const fail = marks.indexOf("FAIL");
  const passed = marks.filter((x) => x === "PASS").length;
  const caption: string[] = [];
  if (fail < 0) caption.push(`ALL ${n} CHECKS PASSED`);
  else {
    const at = f.add("checks.failAt", String(fail + 1), TICKS_SRC, fail + 1);
    caption.push(`CHECK ${at} OF ${n}, ${CHECK_LABELS[fail]!.toUpperCase()}: FAILED`);
    const rest: string[] = [];
    if (passed > 0) rest.push(`${f.add("checks.passed", span(1, passed), TICKS_SRC, passed)} PASSED`);
    if (fail + 1 < marks.length) rest.push(`${f.add("checks.skipped", span(fail + 2, marks.length), TICKS_SRC, marks.length - fail - 1)} NOT REACHED`);
    if (rest.length > 0) caption.push(rest.join(" · "));
  }
  return { marks, labels: [...CHECK_LABELS], caption };
}

/** The receipt's time and block fields of a Decision. */
function decisionFields(f: Facts, d: RecordedDecision, p: string): FieldRow[] {
  const blk = f.add(`${p}.block`, formatInt(d.blockNumber), SRC.decisions, d.blockNumber, d.blockNumber);
  const utc = `${f.add(`${p}.utcDay`, utcDay(d.blockTime), SRC.decisions, d.blockTime)} ${f.add(`${p}.utcClock`, utcClock(d.blockTime), SRC.decisions, d.blockTime)}`;
  const et = `${f.add(`${p}.etDay`, etDay(d.blockTime), SRC.calendar, d.blockTime)} ${f.add(`${p}.etClock`, etClock(d.blockTime), SRC.calendar, d.blockTime)}`;
  const gas = f.add(`${p}.gas`, formatInt(d.gasUsed), SRC.decisions, d.gasUsed);
  return [
    { label: LABEL.block, value: blk },
    { label: LABEL.utc, value: utc },
    { label: LABEL.et, value: et },
    { label: LABEL.gas, value: gas, optional: true },
  ];
}

/**
 * "BUY GOOGLc · $4.68", "SELL · 0.0039 AAPLc": the Decision as /ledger's rows name it (lib/chain/ledger.ts
 * decisionIntent), the stock named once when its amount already names it.
 */
export const intentOf = (d: RecordedDecision) => (d.amount.endsWith(` ${d.symbol}`) ? `${d.action} · ${d.amount}` : `${d.action} ${d.symbol} · ${d.amount}`);

function decisionFacts(f: Facts, d: RecordedDecision, p: string) {
  f.add(`${p}.tx`, d.txHash, SRC.decisions);
  f.add(`${p}.intent`, intentOf(d), SRC.decisions);
  f.add(`${p}.allowed`, String(d.allowed), SRC.decisions, d.allowed);
  f.add(`${p}.reason`, reasonText(d.reason), `${SRC.decisions}; web/content/reasons.ts REASON_LABEL`, d.reason);
  f.add(`${p}.sender`, SENDER_NAME[d.sender] ?? d.sender, `${SRC.decisions} (sender, as /ledger labels it)`, d.sender);
}

/** The ET week, Monday to Sunday, of `ts`: day starts, session bands and the recorded Decisions in it. */
function weekRail(f: Facts, heroTx: string): Extract<RailModel, { kind: "week" }> {
  const hero = decisionOf(heroTx);
  const day = localTime(hero.blockTime).etDay;
  const monday = day - ((weekday(day) + 6) % 7);
  const from = etToTimestamp(monday, 0);
  const to = etToTimestamp(monday + 7, 0);
  const days: { at: number; label: string; short: string }[] = [];
  const bands: { from: number; to: number }[] = [];
  for (let i = 0; i < 7; i++) {
    const d = monday + i;
    const at = etToTimestamp(d, 0);
    const long = dayLabel(isoOfDay(d)).toUpperCase();
    days.push({ at, label: f.add(`week.day${i}`, long, SRC.calendar, isoOfDay(d)), short: f.add(`week.dayShort${i}`, long.replace(/ [A-Z]+$/, ""), SRC.calendar, isoOfDay(d)) });
    const w = sessionWindow(d);
    if (w) {
      bands.push({ from: etToTimestamp(d, w.openMin), to: etToTimestamp(d, w.closeMin) });
      f.add(`week.session${i}`, `${clockLabel(w.openMin)}-${clockLabel(w.closeMin)}`, SRC.calendar, isoOfDay(d));
    }
  }
  // Senders never blur (voice.md): the week draws the hero's sender's Decisions only, and its label says whose.
  const inWeek = recordedDecisions().filter((d) => d.sender === hero.sender && d.blockTime >= from && d.blockTime < to);
  const ticks = inWeek.map((d) => ({ at: d.blockTime, allowed: d.allowed, hero: d.txHash === hero.txHash }));
  const count = f.add("week.decisions", String(inWeek.length), `${SRC.decisions}, the hero's sender, block times in the ET week`, inWeek.length);
  const holiday = holidayName(day);
  f.add("week.holiday", holiday ?? "none", SRC.calendar, isoOfDay(day));
  const iso = isoOfDay(monday);
  const [, date, mon] = dayLabel(iso).toUpperCase().split(" ");
  const month = f.add("week.month", `${mon} ${iso.slice(0, 4)}`, SRC.calendar, iso);
  const weekOf = f.add("week.of", `${date} ${mon} ${iso.slice(0, 4)}`, SRC.calendar, iso);
  const who = SENDER_NAME[hero.sender]!.toUpperCase();
  return {
    kind: "week",
    // The hero's day, never its cause: the vault refuses on the session check, which a holiday closes.
    caption: holiday !== undefined ? `${holiday} · NYSE closed`.toUpperCase() : `${count} DECISIONS THAT WEEK`,
    label: `${who} · ${month}`,
    title: `DECISIONS BY ${who} ON BASE · WEEK OF ${weekOf}`,
    from,
    to,
    days,
    bands,
    ticks,
  };
}

/** The week's pattern in words: how many Decisions of each verdict fell inside an NYSE session, from the drawn bands. */
function weekPattern(f: Facts, r: Extract<RailModel, { kind: "week" }>, who: string): string {
  const inside = (at: number) => r.bands.some((b) => at >= b.from && at < b.to);
  const part = (allowed: boolean) => {
    const word = allowed ? "allowed" : "refused";
    const ts = r.ticks.filter((t) => t.allowed === allowed);
    const n = f.add(`week.${word}`, String(ts.length), `${SRC.decisions}, the week's ticks`, ts.length);
    const k = ts.filter((t) => inside(t.at)).length;
    if (ts.length === 0) return `none ${word}`;
    const all = ts.length === 1 ? "" : "all ";
    const where =
      k === ts.length ? `${all}inside NYSE sessions` : k === 0 ? `${all}outside NYSE sessions` : `${f.add(`week.${word}Inside`, String(k), "the week's ticks in its session bands", k)} inside NYSE sessions`;
    return `${n} ${word}, ${where}`;
  };
  return `That week, the Decisions by ${who}: ${part(true)}; ${part(false)}.`;
}

function chips(list: readonly string[], backed: (chip: string) => boolean): string[] {
  return list.filter(backed);
}

// ---- the checks a build makes before it prints anything

/** Throws unless the committed Thanksgiving Decision is film/txs.json's and the live receipt agrees with it. */
function checkThanksgiving(c: Captures): RecordedDecision {
  const film = filmExpect("thanksgiving");
  const d = decisionOf(film.hash);
  const vault = deploymentsOf().vault;
  const etDate = isoOfDay(localTime(d.blockTime).etDay);
  const problems: string[] = [];
  if (film.event !== "Decision" || film.contract !== vault.contract) problems.push("film/txs.json expects another event or contract");
  if (film.reason !== d.reason) problems.push(`reason ${d.reason}, film expects ${film.reason}`);
  if (film.sender !== d.sender) problems.push(`sender ${d.sender}, film expects ${film.sender}`);
  if (film.etDate !== etDate) problems.push(`ET date ${etDate}, film expects ${film.etDate}`);
  const r = c.reads.decisionReceipt;
  if (r.txHash.toLowerCase() !== d.txHash) problems.push("the live receipt is of another tx");
  if (r.status !== "success") problems.push("the live receipt did not succeed");
  if (r.blockNumber !== d.blockNumber) problems.push(`live block ${r.blockNumber}, committed ${d.blockNumber}`);
  if (r.gasUsed !== d.gasUsed) problems.push(`live gas ${r.gasUsed}, committed ${d.gasUsed}`);
  if (r.blockTime !== d.blockTime) problems.push(`live block time ${r.blockTime}, committed ${d.blockTime}`);
  if (problems.length > 0) throw new Error(`the Thanksgiving Decision does not check: ${problems.join("; ")}`);
  return d;
}

/** verify.mjs's captured lines, which must be the committed transcript once shortened the docs' way, and its exit. */
export function checkVerify(c: Captures): { lines: string[]; pass: boolean } {
  const lines = c.verify.stdout.replace(/\n$/, "").split("\n");
  const transcript = verifyTranscript();
  const short = lines.map(shortenVerifyLine);
  if (short.join("\n") !== transcript.join("\n")) {
    throw new Error(`verify.mjs printed lines that are not the verify-by-hand.mdx transcript:\n${short.join("\n")}\n---\n${transcript.join("\n")}`);
  }
  return { lines, pass: c.verify.exit === 0 && lines.at(-1) === "PASS" };
}

/** The journal day the verify run read: its rows re-hashed, its count the one verify printed. */
function checkJournal(c: Captures, verifyLines: readonly string[]) {
  const day = journalDay(c.journalDay.name, c.journalDay.text);
  const m = /^PASS journal\s+(\d+) chained rows/.exec(verifyLines.find((l) => l.startsWith("PASS journal")) ?? "");
  if (!m || Number(m[1]) !== day.rows.length) throw new Error(`verify.mjs counted ${m?.[1]} chained rows, the day file holds ${day.rows.length}`);
  return day;
}

function checkStamp(c: Captures) {
  const t = stampTable();
  const digest = preregDigest();
  const s = c.reads.stamp;
  const problems: string[] = [];
  if (digest.sha256 !== t.sha256 || digest.bytes !== t.bytes) problems.push(`prereg.json hashes to ${digest.sha256} (${digest.bytes} bytes), the README says ${t.sha256} (${t.bytes})`);
  if (s.txHash.toLowerCase() !== t.tx) problems.push("the live stamp read is of another tx");
  if (s.blockNumber !== t.block) problems.push(`live block ${s.blockNumber}, README ${t.block}`);
  if (s.blockTime !== t.stampedAt || s.getTimestamp !== t.stampedAt) problems.push(`live time ${s.blockTime} / getTimestamp ${s.getTimestamp}, README ${t.stampedAt}`);
  if (s.from.toLowerCase() !== t.owner.toLowerCase() || s.to.toLowerCase() !== t.eas.toLowerCase()) problems.push("the live stamp tx is not the owner's call to EAS");
  const cmd = checkTimestampCommand();
  if (cmd.commit !== t.commit || cmd.tx !== t.tx) problems.push("the README's check-timestamp command names another commit or tx");
  const pass = c.checkTimestamp.exit === 0 && c.checkTimestamp.stdout.includes(`PASS: 0x${t.sha256} was timestamped on Base`);
  if (problems.length > 0) throw new Error(`the prereg stamp does not check: ${problems.join("; ")}`);
  return { t, pass };
}

/** The ten lines of the /proof rule and the --csv counts, from the same --to-block run. */
export function recountLines(c: Captures): { lines: string[]; counts: Map<string, number>; toBlock: number } {
  const all = c.recount.stdout.split("\n");
  const start = all.findIndex((l) => l.startsWith("Owner by hand Decisions:"));
  const lines = all.slice(start, start + 10);
  if (start < 0 || lines.length !== 10 || !lines[9]!.startsWith("Bounty claimants:")) throw new Error("recount.mjs did not print the ten lines of the rule");
  const counts = new Map<string, number>();
  for (const row of c.recount.csv.trim().split("\n").slice(1)) {
    const [label, count] = row.split(",");
    if (label !== undefined && count !== undefined && /^\d+$/.test(count)) counts.set(label, Number(count));
  }
  for (const l of lines) {
    const m = /^([^:]+): (\d+)/.exec(l);
    if (!m || counts.get(m[1]!) !== Number(m[2])) throw new Error(`recount.mjs --csv disagrees with its line "${l}"`);
  }
  if (c.recount.exit !== 0) throw new Error(`recount.mjs exited ${c.recount.exit}`);
  return { lines, counts, toBlock: c.recount.toBlock };
}

/** "25%" for 2500 basis points. */
const pct = (bps: number) => `${bps / 100}%`;

/**
 * Throws unless the agent's first sell is what B8 says it is (the agent proposed a SELL, the vault allowed it with
 * reason OK, and Claude wrote its rationale, whose blob hashes to the rationaleHash the vault logged), the live reads
 * of its tx, receipt and Decision log are the recorded ones, and the vault's cap for the sold stock is the committed
 * cap change's, before, after, and still at the sell.
 */
function checkFirstSell(c: Captures) {
  const d = firstSell();
  const call = recordedCall(d.txHash);
  const caps = capChange();
  const log = MAINNET_DECISIONS.value.find((l) => l.transactionHash.toLowerCase() === d.txHash && l.logIndex === d.logIndex)!;
  const r = c.reads.sell;
  const problems: string[] = [];
  if (d.sender !== "agent" || d.action !== "SELL" || !d.allowed || d.reason !== "OK") problems.push("the headline says Maat's agent proposed a sell and the vault allowed it: this Decision is not that");
  if (!call.claude) problems.push("its calldata carries no sentence Claude wrote");
  if (call.blobHash !== d.rationaleHash || call.intentHash !== d.rationaleHash) problems.push("its blob does not hash to the rationaleHash the vault logged");
  if (r.txHash.toLowerCase() !== d.txHash) problems.push("the live read is of another tx");
  if (r.status !== "success") problems.push("the live receipt did not succeed");
  if (r.blockNumber !== d.blockNumber) problems.push(`live block ${r.blockNumber}, committed ${d.blockNumber}`);
  if (r.gasUsed !== d.gasUsed) problems.push(`live gas ${r.gasUsed}, committed ${d.gasUsed}`);
  if (r.blockTime !== d.blockTime) problems.push(`live block time ${r.blockTime}, committed ${d.blockTime}`);
  if (r.from.toLowerCase() !== call.from) problems.push(`live sender ${r.from}, recorded ${call.from}`);
  if (r.input.toLowerCase() !== call.input) problems.push("the live input is not the recorded calldata");
  if (r.log.logIndex !== log.logIndex || r.log.data.toLowerCase() !== log.data.toLowerCase() || r.log.topics.join().toLowerCase() !== log.topics.join().toLowerCase()) {
    problems.push("the live Decision log is not the recorded one");
  }
  if (!caps.stocks.includes(d.token)) problems.push(`${DECISION_TXS} caps did not change ${d.symbol}`);
  if (!(caps.block < d.blockNumber)) problems.push("the cap change is not before the sell");
  if (r.cap.before !== caps.before || r.cap.after !== caps.after) problems.push(`live cap ${r.cap.before} then ${r.cap.after} bps, committed ${caps.before} then ${caps.after}`);
  if (r.cap.atSell !== caps.after) problems.push(`live cap at the sell ${r.cap.atSell} bps, committed ${caps.after}`);
  if (r.cap.blockTime !== caps.blockTime) problems.push(`live cap change time ${r.cap.blockTime}, committed ${caps.blockTime}`);
  if (problems.length > 0) throw new Error(`the first sell does not check: ${problems.join("; ")}`);
  return { d, claude: call.claude!, caps };
}

/**
 * True when verify.mjs's run on the sell passed: exit 0 on PASS, its intent line names the logged rationaleHash, its
 * sender line the recorded sender, and it checked the blob's hash and the Decision log.
 */
export function checkVerifySell(c: Captures, d: RecordedDecision): boolean {
  const lines = c.verifySell.stdout.replace(/\n$/, "").split("\n");
  return (
    c.verifySell.exit === 0 &&
    lines.at(-1) === "PASS" &&
    (lines[0] ?? "").includes(`rationaleHash ${d.rationaleHash}`) &&
    lines[1] === `sender: ${d.sender}` &&
    lines.some((l) => l.startsWith("PASS hash")) &&
    lines.some((l) => l.startsWith("PASS decision")) &&
    c.verifySell.args[1] === d.txHash
  );
}

// ---- the banners

function thanksgiving(c: Captures): BannerModel {
  const f = new Facts();
  const d = checkThanksgiving(c);
  const v = checkVerify(c);
  checkJournal(c, v.lines);
  decisionFacts(f, d, "decision");
  if (d.sender !== "agent" || d.allowed) throw new Error("the headline says Maat's agent proposed and the vault refused: this Decision is not that");
  const usage = verifyUsage();
  const proof = v.pass ? `node verify.mjs --tx ${f.add("decision.txShort", shortHash(d.txHash), SRC.decisions)} --rpc ${usage.rpc} → PASS · exit ${f.add("verify.exit", String(c.verify.exit), "captured verify.mjs run", c.verify.exit)}` : null;
  // The rationale is Claude's own sentence, and verify.mjs re-hashed it against the hash the vault logged.
  if (!v.lines.some((l) => l.startsWith("PASS hash"))) throw new Error("verify.mjs did not check the rationale's hash: B2 quotes it only when it did");
  const quote = f.quote({ text: recordQuote(d.txHash), source: "web/content/record.ts RECORD_MOMENTS quote" });
  return {
    slug: "thanksgiving-receipt",
    postId: POST_ID["thanksgiving-receipt"],
    headline: HEADLINES.agentRefused,
    promise: f.quote(QUOTES.noSession),
    chips: [],
    checks: checksOf(f, d),
    proofLine: proof,
    proofChip: null,
    footer: f.quote(FOOTERS.trade),
    footerKind: "trade",
    footerPath: null,
    keepRationale: true,
    pattern: null,
    rail: weekRail(f, d.txHash),
    artifact: {
      kind: "receipt",
      label: LABEL.vaultDecision,
      sender: SENDER_NAME[d.sender]!,
      intent: intentOf(d),
      verdict: verdictOf(d),
      fields: decisionFields(f, d, "decision"),
      tx: hexLines(d.txHash),
      rationale: { label: LABEL.rationale, text: `“${quote}”` },
    },
    qr: { payload: f.add("qr.payload", txPayload(d.txHash), SRC.decisions), caption: LABEL.scanTx },
    inkVariant: true,
    header: false,
    facts: f.rows,
    quotes: f.quotes,
  };
}

function verifyBanner(c: Captures): BannerModel {
  const f = new Facts();
  const d = checkThanksgiving(c);
  const v = checkVerify(c);
  const day = checkJournal(c, v.lines);
  decisionFacts(f, d, "decision");
  const cmd = verifyCommand();
  if (cmd.tx !== d.txHash) throw new Error("the verify-by-hand.mdx command checks another tx");
  const script = verifyScriptFacts();
  const usage = verifyUsage();
  const exit = f.add("verify.exit", String(c.verify.exit), "captured verify.mjs run", c.verify.exit);
  if (!v.pass) throw new Error("verify.mjs did not PASS: B3 shows only a passing run");
  // The anchor: the row whose hash is the blob's j; the sent row: kind "sent" for this tx.
  const blob = v.lines.find((l) => l.startsWith("PASS blob"))!;
  const j = /\bj (0x[0-9a-f]{64})/.exec(blob)?.[1];
  const anchor = day.rows.findIndex((r) => r.hash === j) + 1;
  const sent = day.rows.findIndex((r) => r.fields.kind === "sent" && String(r.fields.txHash).toLowerCase() === d.txHash) + 1;
  if (anchor < 1 || sent < 1 || anchor >= sent) throw new Error(`the journal's anchor row (${anchor}) and sent row (${sent}) do not check`);
  const rows = f.add("journal.rows", String(day.rows.length), `the captured journal day ${c.journalDay.name} (origin/agent-journal, read with git show), re-hashed by web/lib/chain/ledger.ts verifyJournal`, day.rows.length);
  const a = f.add("journal.anchor", String(anchor), "the row whose hash is the blob's j", anchor);
  const s = f.add("journal.sent", String(sent), "the row with kind sent for this tx", sent);
  const dayName = f.add("journal.day", cmd.journal, SRC.transcript);
  const dayLabelUtc = f.add("journal.utcDay", dayLabel(dayName.slice(0, 10)).toUpperCase(), "the journal day file's name (UTC)");
  const checks = v.lines.filter((l) => /^PASS \w+/.test(l) && l !== "PASS").map((l) => /^PASS (\w+)/.exec(l)![0]);
  const intent = shortenVerifyLine(v.lines[0]!);
  f.add("verify.intent", intent, "captured verify.mjs run, shortened as the transcript is");
  f.add("decision.txShort", shortHash(d.txHash), SRC.decisions);
  const has = { oneFile: script.imports.every((i) => !i.startsWith(".")), builtins: script.builtinsOnly, noKey: !script.readsEnv && !script.sends };
  return {
    slug: "verify-mjs",
    postId: POST_ID["verify-mjs"],
    headline: HEADLINES.verify,
    promise: f.quote(PROMISES.verify),
    chips: chips(
      CHIPS.verify.map((x) => x.replace("{exit}", exit)),
      (chip) => (chip === "ONE FILE" ? has.oneFile : chip === "NODE BUILT-INS ONLY" ? has.builtins : chip === "NO KEY, NO WALLET" ? has.noKey : true),
    ),
    checks: null,
    proofLine: null,
    proofChip: null,
    footer: f.quote(FOOTERS.trade),
    footerKind: "trade",
    footerPath: null,
    keepRationale: false,
    pattern: null,
    rail: {
      kind: "chain",
      caption: `THE PUBLIC JOURNAL OF MAAT'S AGENT, ${dayLabelUtc} UTC: ${rows} HASH-CHAINED ROWS`,
      cells: day.rows.length,
      anchor,
      sent,
      labels: [
        // In words, not field names: the anchor is the row whose hash the tx's blob names (verify.mjs's "j").
        { cell: anchor, text: `ROW ${a}: THE ANCHOR THIS TX NAMES · ROW ${s}: SENT THIS TX`, align: "start" },
        { cell: day.rows.length, text: `HEAD · ROW ${rows}`, align: "end" },
      ],
    },
    artifact: {
      kind: "terminal",
      band: LABEL.checkedBand,
      command: [`$ node verify.mjs --tx ${shortHash(d.txHash)}`, `    --rpc ${usage.rpc} --journal ${dayName}`],
      intent,
      lines: [v.lines[1]!, ...checks],
      trimmed: LABEL.trimmed,
      hero: LABEL.pass,
      exit: `exit ${exit}`,
      strip: { verdict: verdictOf(d), tx: hexLines(d.txHash) },
    },
    qr: { payload: f.add("qr.payload", txPayload(d.txHash), SRC.decisions), caption: LABEL.scanTx },
    inkVariant: false,
    header: false,
    facts: f.rows,
    quotes: f.quotes,
  };
}

function whatMaatIs(c: Captures): BannerModel {
  const f = new Facts();
  const d = checkThanksgiving(c);
  const vault = deploymentsOf().vault;
  const rail = weekRail(f, d.txHash);
  return {
    slug: "what-maat-is",
    postId: POST_ID["what-maat-is"],
    headline: f.quote(QUOTES.positioning),
    promise: f.quote(QUOTES.prices),
    chips: [...CHIPS.whatMaatIs],
    checks: null,
    proofLine: f.quote(QUOTES.mechanism),
    proofChip: null,
    footer: f.quote(FOOTERS.trade),
    footerKind: "trade",
    footerPath: null,
    keepRationale: false,
    pattern: weekPattern(f, rail, SENDER_NAME[d.sender]!),
    rail,
    artifact: { kind: "week" },
    qr: { payload: f.add("qr.payload", addressPayload(vault.address), SRC.deployments), caption: LABEL.scanVault },
    inkVariant: true,
    header: true,
    facts: f.rows,
    quotes: f.quotes,
  };
}

/** The opening a brief's text loses so that no word the banners never print is shown; the cut is labelled. */
const NEVER_SHOWN = /\buser|\bANTc\b/i;
export function briefShown(text: string): { text: string; clipped: boolean } {
  const sentences = text.match(/[^.?!]+[.?!]+\s*/g) ?? [text];
  let i = 0;
  while (i < sentences.length && NEVER_SHOWN.test(sentences.slice(i).join(""))) i++;
  const kept = sentences.slice(i).join("").trim();
  if (kept === "") throw new Error("no part of the brief can be shown");
  return { text: i > 0 ? `…${kept}` : kept, clipped: i > 0 };
}

function askOpen(c: Captures): BannerModel {
  const f = new Facts();
  const inbox = deploymentsOf().inbox;
  const b = c.reads.brief;
  const row = journalRow(c.briefRow.text);
  const counts = recountLines(c).counts;
  const problems: string[] = [];
  if (row.kind !== "brief" || row.briefId !== b.id || row.outcome !== "replied" || typeof row.reply !== "string") problems.push("the journal row is not the reply to this brief");
  if (String(row.txHash).toLowerCase() !== b.txHash.toLowerCase() || Number(row.block) !== b.blockNumber || row.logIndex !== b.logIndex) problems.push("the journal row names another brief log");
  if (String(row.from).toLowerCase() !== b.from.toLowerCase()) problems.push("the journal row names another sender");
  if (counts.get("Team briefs") === undefined || counts.get("Outside briefs") === undefined) problems.push("recount.mjs gave no brief counts");
  if (b.blockNumber < inbox.deployBlock || b.blockNumber > c.recount.toBlock) problems.push("the brief is outside MaatInbox's recounted blocks");
  if (problems.length > 0) throw new Error(`brief #${b.id} does not check: ${problems.join("; ")}`);
  const replyTs = Date.parse(String(row.ts)) / 1000;
  const id = f.add("brief.id", String(b.id), "MaatInbox Brief log (keyless read)", b.id, b.blockNumber);
  const blk = f.add("brief.block", formatInt(b.blockNumber), "MaatInbox Brief log (keyless read)", b.blockNumber, b.blockNumber);
  const briefDay = f.add("brief.utcDay", utcDay(b.blockTime), "the brief's block time (keyless read)", b.blockTime);
  const briefClock = f.add("brief.utcClock", utcClock(b.blockTime), "the brief's block time (keyless read)", b.blockTime);
  const replyAt = f.add("reply.utcClock", utcClock(Math.floor(replyTs)), `journal ${c.briefRow.file} line ${c.briefRow.line} ts`, String(row.ts));
  const gap = f.add("reply.gap", gapLabel(Math.floor(replyTs) - b.blockTime), "reply ts minus the brief's block time", Math.floor(replyTs) - b.blockTime);
  const outside = f.add("recount.outsideBriefs", String(counts.get("Outside briefs")), "captured recount.mjs --csv", counts.get("Outside briefs")!, c.recount.toBlock);
  const team = f.add("recount.teamBriefs", String(counts.get("Team briefs")), "captured recount.mjs --csv", counts.get("Team briefs")!, c.recount.toBlock);
  const to = f.add("recount.toBlock", formatInt(c.recount.toBlock), "captured recount.mjs --to-block", c.recount.toBlock, c.recount.toBlock);
  f.add("brief.tx", b.txHash.toLowerCase(), "MaatInbox Brief log (keyless read)");
  const shown = briefShown(b.text);
  f.add("brief.text", shown.text, "MaatInbox Brief log text (keyless read), opening cut");
  f.add("reply.text", String(row.reply), `journal ${c.briefRow.file} line ${c.briefRow.line} reply`);
  const isTeam = b.from.toLowerCase() === String(row.from).toLowerCase() && Number(team) >= 1;
  if (!isTeam) throw new Error("brief #1 is printed as a team brief: the recount must count it as one");
  if (!b.text.toLowerCase().includes(LABEL.ownerWallet.toLowerCase())) throw new Error("the card says the brief came from the owner wallet: the brief's own text must say so");
  const invitation = QUOTES.invitation.text;
  const cut = invitation.indexOf(". ") + 1;
  f.quote(QUOTES.invitation);
  return {
    slug: "ask-open",
    postId: POST_ID["ask-open"],
    headline: invitation.slice(0, cut),
    promise: invitation.slice(cut + 1),
    chips: [...CHIPS.ask],
    checks: null,
    proofLine: null,
    proofChip: null,
    footer: f.quote(FOOTERS.trade),
    footerKind: "trade",
    footerPath: FOOTER_PATHS.ask,
    keepRationale: false,
    pattern: null,
    // The rail is the exchange in time: the brief on Base, then the public reply. Its caption is the recount.
    rail: {
      kind: "span",
      caption: `OUTSIDE BRIEFS ${outside} · TEAM BRIEFS ${team} · BLOCK ${to}`,
      from: b.blockTime,
      to: Math.floor(replyTs),
      nodes: [
        { at: b.blockTime, text: `BRIEF #${id} · ${briefDay.toUpperCase()} ${briefClock} UTC`, tone: "team", hero: false },
        { at: Math.floor(replyTs), text: `REPLY · ${replyAt} UTC`, tone: "accent", hero: true },
      ],
      middle: gap.toUpperCase(),
    },
    artifact: {
      kind: "brief",
      // The cut opening's disclosure, in its own words, stays on the card: a team brief from the owner wallet.
      header: `MAATINBOX BRIEF #${id} · ${LABEL.team} · ${LABEL.ownerWallet}`,
      brief: { label: LABEL.brief, text: shown.text, clipped: shown.clipped },
      reply: { label: `${LABEL.reply} · MAAT'S AGENT`, text: String(row.reply), clipped: false },
      hero: LABEL.replied,
      times: { brief: `${briefDay} ${briefClock} UTC`, reply: `${replyAt} UTC`, gap },
      fields: [
        { label: LABEL.block, value: blk },
        { label: LABEL.brief, value: `${briefDay} ${briefClock} UTC`, tallOnly: true },
        // The gap is the rail's: the row stays short enough to leave the QR its whole quiet zone.
        { label: LABEL.reply, value: `${replyAt} UTC`, tallOnly: true },
      ],
      tx: hexLines(b.txHash.toLowerCase()),
    },
    qr: { payload: f.add("qr.payload", txPayload(b.txHash), "MaatInbox Brief log (keyless read)"), caption: LABEL.scanTx },
    inkVariant: false,
    header: false,
    facts: f.rows,
    quotes: f.quotes,
  };
}

/** B4's chip for the captured check-timestamp.mjs run, which its proof line prints in full. */
const CHIP_CHECK_TIMESTAMP = CHIPS.stamp[3];

function preregStamp(c: Captures): BannerModel {
  const f = new Facts();
  const { t, pass } = checkStamp(c);
  const blk = f.add("stamp.block", formatInt(t.block), SRC.stamp, t.block, t.block);
  const day = f.add("stamp.utcDay", utcDay(t.stampedAt), SRC.stamp, t.stampedAt);
  const clock = f.add("stamp.utcClock", utcClock(t.stampedAt), SRC.stamp, t.stampedAt);
  const commitDay = f.add("commit.utcDay", utcDay(t.committedAt), SRC.stamp, t.committedAt);
  const commitClock = f.add("commit.utcClock", utcClock(t.committedAt), SRC.stamp, t.committedAt);
  const gap = f.add("stamp.gap", gapLabel(t.stampedAt - t.committedAt), "stamp time minus commit time", t.stampedAt - t.committedAt);
  const bytes = f.add("prereg.bytes", formatInt(t.bytes), `${SRC.stamp}; recomputed from ${t.file}`, t.bytes);
  f.add("prereg.sha256", t.sha256, `${SRC.stamp}; recomputed from ${t.file}`);
  f.add("prereg.commit", t.commit, SRC.stamp);
  f.add("stamp.tx", t.tx, SRC.stamp);
  const exit = f.add("checkTimestamp.exit", String(c.checkTimestamp.exit), "captured check-timestamp.mjs run", c.checkTimestamp.exit);
  const proof = pass ? `node check-timestamp.mjs prereg.json ${f.add("prereg.commitShort", shortCommit(t.commit), SRC.stamp)} --tx ${f.add("stamp.txShort", shortHash(t.tx), SRC.stamp)} → PASS · exit ${exit}` : null;
  return {
    slug: "prereg-stamp",
    postId: POST_ID["prereg-stamp"],
    headline: HEADLINES.stampA,
    promise: f.quote(QUOTES.stamped),
    chips: chips(CHIPS.stamp, (chip) => (chip === CHIP_CHECK_TIMESTAMP ? pass : true)),
    checks: null,
    proofLine: proof,
    proofChip: proof ? CHIP_CHECK_TIMESTAMP : null,
    // The stamp is a Base mainnet tx, not a fork result: its footer is the README's own words on what it is not.
    footer: f.quote(FOOTERS.stamp),
    footerKind: "stamp",
    footerPath: null,
    keepRationale: false,
    pattern: null,
    rail: {
      kind: "span",
      caption: "THE PLAN WAS COMMITTED, THEN ITS HASH WAS STAMPED ON BASE",
      from: t.committedAt,
      to: t.stampedAt,
      nodes: [
        { at: t.committedAt, text: `COMMIT · ${commitDay.toUpperCase()} ${commitClock} UTC`, tone: "plain", hero: false },
        { at: t.stampedAt, text: `STAMP · ${day.toUpperCase()} ${clock} UTC`, tone: "accent", hero: true },
      ],
      middle: gap.toUpperCase(),
    },
    artifact: {
      kind: "stamp",
      band: LABEL.stampBand,
      hero: LABEL.stamped,
      by: LABEL.stampBy,
      side: [
        { label: LABEL.block, value: blk },
        { label: LABEL.utc, value: `${day} ${clock}` },
      ],
      file: `${t.file} · ${bytes} bytes`,
      commit: hexLines(t.commit),
      sha: hexLines(t.sha256),
      tx: hexLines(t.tx),
    },
    qr: { payload: f.add("qr.payload", txPayload(t.tx), SRC.stamp), caption: LABEL.scanTx },
    inkVariant: false,
    header: false,
    facts: f.rows,
    quotes: f.quotes,
  };
}

function successAndRefused(c: Captures): BannerModel {
  const f = new Facts();
  const d = checkThanksgiving(c);
  decisionFacts(f, d, "decision");
  const r = c.reads.decisionReceipt;
  const status = f.add("receipt.status", r.status === "success" ? "1" : "0", "eth_getTransactionReceipt (keyless read)", r.status, r.blockNumber);
  const blk = f.add("decision.block", formatInt(d.blockNumber), SRC.decisions, d.blockNumber, d.blockNumber);
  const [, utcRow, etRow] = decisionFields(f, d, "decision");
  return {
    slug: "success-and-refused",
    postId: POST_ID["success-and-refused"],
    headline: HEADLINES.successRefused,
    promise: f.quote(QUOTES.mechanism),
    chips: [],
    checks: checksOf(f, d),
    proofLine: null,
    proofChip: null,
    footer: f.quote(FOOTERS.trade),
    footerKind: "trade",
    footerPath: null,
    keepRationale: false,
    pattern: null,
    rail: weekRail(f, d.txHash),
    artifact: {
      kind: "split",
      band: LABEL.splitBand,
      intent: intentOf(d),
      sender: SENDER_NAME[d.sender]!,
      left: { label: LABEL.txReceipt, status: `status ${status}`, word: r.status === "success" ? LABEL.success : LABEL.failed },
      right: { label: LABEL.decisionLog, field: `allowed = ${d.allowed}`, verdict: verdictOf(d) },
      fields: [{ label: LABEL.block, value: blk }, { ...utcRow!, tallOnly: true }, { ...etRow!, tallOnly: true }],
      tx: hexLines(d.txHash),
    },
    qr: { payload: f.add("qr.payload", txPayload(d.txHash), SRC.decisions), caption: LABEL.scanTx },
    inkVariant: false,
    header: false,
    facts: f.rows,
    quotes: f.quotes,
  };
}

function recount(c: Captures): BannerModel {
  const f = new Facts();
  const { lines, toBlock } = recountLines(c);
  const vault = deploymentsOf().vault;
  const to = f.add("recount.toBlock", formatInt(toBlock), "captured recount.mjs --to-block", toBlock, toBlock);
  const from = f.add("vault.deployBlock", formatInt(vault.deployBlock), "web/content/generated/decisions-snapshot.json floor", vault.deployBlock);
  lines.forEach((l, i) => f.add(`recount.line${i}`, l, "captured recount.mjs, verbatim", l, toBlock));
  // The rail draws the recorded Decisions the recount counted: those up to the block it was counted to.
  const decisions = recordedDecisions().filter((d) => d.blockNumber <= toBlock);
  const lane = (sender: string, label: string) => ({ label, ticks: decisions.filter((d) => d.sender === sender).map((d) => ({ at: d.blockNumber, allowed: d.allowed })) });
  // The recount's Decision lines must count what the rail draws.
  for (const [sender, label] of [["owner, by hand", "Owner by hand Decisions"], ["agent", "Agent Decisions"], ["probe", "Probe Decisions"]] as const) {
    const line = lines.find((l) => l.startsWith(`${label}:`))!;
    const n = Number(/: (\d+)/.exec(line)![1]);
    const drawn = decisions.filter((d) => d.sender === sender).length;
    if (n !== drawn) throw new Error(`recount.mjs counts ${n} ${label}, the recorded Decisions hold ${drawn}: commit the newer Decisions first`);
  }
  // The chips name the rule and what the script is: each is backed by the run or the file itself.
  const script = recountScriptFacts();
  const toRaw = f.add("recount.toBlockRaw", String(toBlock), "captured recount.mjs --to-block", toBlock, toBlock);
  const exit = f.add("recount.exit", String(c.recount.exit), "captured recount.mjs run", c.recount.exit);
  return {
    slug: "recount",
    postId: POST_ID.recount,
    // The rule's line leads; the block it was counted to is the promise under it (growth review).
    headline: f.quote(QUOTES.everyAnswer),
    promise: HEADLINES.recount.replace("{block}", to),
    chips: chips(CHIPS.recount, (chip) => (chip === "TEN LINES" ? lines.length === 10 : chip === "NO KEY" ? script.noKey : true)),
    checks: null,
    proofLine: `node recount.mjs --to-block ${toRaw} → exit ${exit}`,
    proofChip: null,
    footer: f.quote(FOOTERS.data),
    footerKind: "data",
    footerPath: FOOTER_PATHS.proof,
    keepRationale: false,
    pattern: null,
    rail: {
      kind: "lanes",
      caption: "THE VAULT'S DECISIONS BY SENDER, FROM ITS DEPLOY BLOCK",
      from: vault.deployBlock,
      to: toBlock,
      lanes: [lane("owner, by hand", "OWNER BY HAND"), lane("agent", "AGENT"), lane("probe", "PROBE")],
      ends: [`BLOCK ${from}`, `BLOCK ${to}`],
    },
    artifact: { kind: "recount", label: `RECOUNT.MJS · TO BLOCK ${to}`, lines },
    qr: { payload: f.add("qr.payload", addressPayload(vault.address), SRC.deployments), caption: LABEL.scanVault },
    inkVariant: false,
    header: false,
    facts: f.rows,
    quotes: f.quotes,
  };
}

function firstSellBanner(c: Captures): BannerModel {
  const f = new Facts();
  const { d, claude, caps } = checkFirstSell(c);
  decisionFacts(f, d, "decision");
  const usage = verifyUsage();
  const proof = checkVerifySell(c, d)
    ? `node verify.mjs --tx ${f.add("decision.txShort", shortHash(d.txHash), SRC.decisions)} --rpc ${usage.rpc} → PASS · exit ${f.add("verify.exit", String(c.verifySell.exit), "captured verify.mjs run on this tx", c.verifySell.exit)}`
    : null;
  // Claude's own sentence, decoded from the recorded calldata: checkFirstSell held its blob to the logged hash.
  const text = f.add("decision.rationale", `“${claude.text}”`, `${CALLDATA_SRC}, the maat:v1 blob's t (web/lib/chain/rationale.ts decodeExecuteInput), keccak256 = the logged rationaleHash`, claude.text);
  const capsSrc = `${DECISION_TXS} caps (keyless reads), checked live: tokenConfig(${d.symbol}).maxWeightBps of the vault`;
  const before = f.add("cap.before", pct(caps.before), capsSrc, caps.before);
  const after = f.add("cap.after", pct(caps.after), capsSrc, caps.after);
  const capDay = f.add("cap.utcDay", utcDay(caps.blockTime), `${DECISION_TXS} caps blockTime`, caps.blockTime, caps.block);
  const capClock = f.add("cap.utcClock", utcClock(caps.blockTime), `${DECISION_TXS} caps blockTime`, caps.blockTime, caps.block);
  const fields = decisionFields(f, d, "decision");
  const sellDay = f.add("decision.utcDay", utcDay(d.blockTime), SRC.decisions, d.blockTime);
  const sellClock = f.add("decision.utcClock", utcClock(d.blockTime), SRC.decisions, d.blockTime);
  return {
    slug: "first-sell",
    postId: POST_ID["first-sell"],
    headline: HEADLINES.agentSold,
    promise: f.quote(QUOTES.mechanism),
    // No chips: the tall page needs their room for Claude's sentence, which the post is about.
    chips: [],
    // No nine-check ruler: the vault runs check 9 (concentration) for a buy only, so a sell's ruler would overstate it.
    checks: null,
    proofLine: proof,
    proofChip: null,
    footer: f.quote(FOOTERS.trade),
    footerKind: "trade",
    // No path: "/ledger" after the domain pushes the tall page's required line off its safe box.
    footerPath: null,
    keepRationale: true,
    pattern: null,
    // The rail is the order of two transactions, the owner's cap change applied and then the agent's sell; no cause.
    rail: {
      kind: "span",
      caption: LABEL.capThenSell,
      from: caps.blockTime,
      to: d.blockTime,
      nodes: [
        { at: caps.blockTime, text: `${LABEL.capNode} ${before} TO ${after} · ${capDay.toUpperCase()} ${capClock} UTC`, tone: "team", hero: false },
        { at: d.blockTime, text: `${LABEL.sellNode} · ${sellDay.toUpperCase()} ${sellClock} UTC`, tone: "accent", hero: true },
      ],
      // No gap label: under the line it takes a row of its own, and the tall page needs that row for Claude's sentence.
      middle: "",
    },
    artifact: {
      kind: "receipt",
      label: LABEL.vaultDecision,
      sender: SENDER_NAME[d.sender]!,
      intent: intentOf(d),
      verdict: verdictOf(d),
      fields,
      tx: hexLines(d.txHash),
      rationale: { label: LABEL.rationale, text },
    },
    qr: { payload: f.add("qr.payload", txPayload(d.txHash), SRC.decisions), caption: LABEL.scanTx },
    inkVariant: false,
    header: false,
    facts: f.rows,
    quotes: f.quotes,
  };
}

const BUILDERS: Readonly<Record<Slug, (c: Captures) => BannerModel>> = {
  "thanksgiving-receipt": thanksgiving,
  "verify-mjs": verifyBanner,
  "what-maat-is": whatMaatIs,
  "ask-open": askOpen,
  "prereg-stamp": preregStamp,
  "success-and-refused": successAndRefused,
  recount,
  "first-sell": firstSellBanner,
};

/** The model of one banner. Throws, and nothing is drawn, when any value does not check against its source. */
export function bannerModel(slug: Slug, c: Captures): BannerModel {
  return BUILDERS[slug](c);
}

/** The seconds of a day, for the rail's scale. */
export const DAY = DAY_SECONDS;
export type { Hash };
