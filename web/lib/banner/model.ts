import type { Hash } from "viem";
import { DAY_SECONDS, etToTimestamp, holidayName, isoOfDay, localTime, sessionWindow, weekday } from "@/content/calendar";
import type { CheckMark } from "@/content/engine";
import { clockLabel, dayLabel, formatInt } from "@/content/format";
import { reasonText } from "@/content/reasons";
import { balanceTicks } from "@/lib/card/model";
import { CHIPS, FOOTERS, HEADLINES, LABEL, PROMISES, QUOTES, type FooterKind, type Quote } from "./copy";
import { addressPayload, txPayload } from "./qr";
import {
  checkTimestampCommand,
  decisionOf,
  deploymentsOf,
  filmExpect,
  journalDay,
  journalRow,
  preregDigest,
  recordedDecisions,
  recordQuote,
  shortenVerifyLine,
  stampTable,
  verifyCommand,
  verifyScriptFacts,
  verifyTranscript,
  verifyUsage,
  type RecordedDecision,
} from "./sources";

// The banner model: every value a banner prints, computed from a committed file or a captured keyless read, each
// registered as a fact with its source. brand/banner draws only what this model holds; test/banner-truth.test.ts holds
// each fact to its source and each drawn text with a digit to a fact.

export const SLUGS = ["thanksgiving-receipt", "verify-mjs", "what-maat-is", "ask-open", "prereg-stamp", "success-and-refused", "recount"] as const;
export type Slug = (typeof SLUGS)[number];

/** Each banner's post in the build-in-public plan. */
export const POST_ID: Readonly<Record<Slug, string>> = {
  "thanksgiving-receipt": "pinned refresh / P4 lead-in",
  "verify-mjs": "P1",
  "what-maat-is": "evergreen pin + X header",
  "ask-open": "26.O / 26.T and /ask replies",
  "prereg-stamp": "P10 (State A)",
  "success-and-refused": "P4 (post only once V2 is live)",
  recount: "27.C (re-render at post time)",
};

/** What the generator read live, or a test's committed copy of one such read (test/fixtures/banner/captures.json). */
export interface Captures {
  /** ISO time the reads were made. */
  at: string;
  verify: { args: string[]; stdout: string; exit: number };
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
}

export type RailModel =
  | {
      kind: "week";
      caption: string;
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
      /** What the tx receipt says: its status field and the word Basescan prints for it. */
      left: { label: string; status: string; word: string };
      /** What the vault's Decision log says: its allowed field and the verdict. */
      right: { label: string; field: string; verdict: Verdict };
      fields: FieldRow[];
      tx: HexLines;
    }
  | { kind: "recount"; label: string; lines: string[] };

export interface BannerModel {
  slug: Slug;
  postId: string;
  headline: string;
  /** Headline size override, for the data banner whose headline is its figure. */
  headlineTier: "H" | "H80";
  promise: string | null;
  chips: string[];
  proofLine: string | null;
  /** The chip that only repeats the proof line: it stands aside while the proof line is drawn. */
  proofChip: string | null;
  footer: string;
  footerKind: FooterKind;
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
    ticks: balanceTicks(d.action, d.reason),
  };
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

function decisionFacts(f: Facts, d: RecordedDecision, p: string) {
  f.add(`${p}.tx`, d.txHash, SRC.decisions);
  f.add(`${p}.intent`, `${d.action} ${d.symbol} · ${d.amount}`, SRC.decisions);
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
  const inWeek = recordedDecisions().filter((d) => d.blockTime >= from && d.blockTime < to);
  const ticks = inWeek.map((d) => ({ at: d.blockTime, allowed: d.allowed, hero: d.txHash === hero.txHash }));
  const count = f.add("week.decisions", String(inWeek.length), `${SRC.decisions}, block times in the ET week`, inWeek.length);
  const holiday = holidayName(day);
  f.add("week.holiday", holiday ?? "none", SRC.calendar, isoOfDay(day));
  return {
    kind: "week",
    // The hero's day, never its cause: the vault refuses on the session check, which a holiday closes.
    caption: holiday !== undefined ? `${holiday} · NYSE closed`.toUpperCase() : `THE VAULT'S ${count} DECISIONS THAT WEEK`,
    from,
    to,
    days,
    bands,
    ticks,
  };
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
  const has = (prefix: string) => v.lines.some((l) => l.startsWith(prefix));
  const quote = f.quote({ text: recordQuote(d.txHash), source: "web/content/record.ts RECORD_MOMENTS quote" });
  return {
    slug: "thanksgiving-receipt",
    postId: POST_ID["thanksgiving-receipt"],
    headline: HEADLINES.agentRefused,
    headlineTier: "H",
    promise: f.quote(QUOTES.noSession),
    chips: chips(CHIPS.thanksgiving, (chip) => (chip === "RATIONALE HASH" ? has("PASS hash") : chip === "JOURNAL ROW" ? has("PASS anchor") : true)),
    proofLine: proof,
    proofChip: null,
    footer: f.quote(FOOTERS.trade),
    footerKind: "trade",
    rail: weekRail(f, d.txHash),
    artifact: {
      kind: "receipt",
      label: LABEL.vaultDecision,
      sender: SENDER_NAME[d.sender]!,
      intent: `${d.action} ${d.symbol} · ${d.amount}`,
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
  const rows = f.add("journal.rows", String(day.rows.length), "web/test/fixtures/banner journal byte copy, verified by lib/chain/ledger.ts verifyJournal", day.rows.length);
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
    headlineTier: "H",
    promise: f.quote(PROMISES.verify),
    chips: chips(
      CHIPS.verify.map((x) => x.replace("{exit}", exit)),
      (chip) => (chip === "ONE FILE" ? has.oneFile : chip === "NODE BUILT-INS ONLY" ? has.builtins : chip === "NO KEY, NO WALLET" ? has.noKey : true),
    ),
    proofLine: null,
    proofChip: null,
    footer: f.quote(FOOTERS.trade),
    footerKind: "trade",
    rail: {
      kind: "chain",
      caption: `MAAT'S AGENT'S PUBLIC JOURNAL, ${dayLabelUtc} UTC: ${rows} HASH-CHAINED ROWS`,
      cells: day.rows.length,
      anchor,
      sent,
      labels: [
        { cell: anchor, text: `ROW ${a} IS J, THE ANCHOR · ROW ${s} SENT THIS TX`, align: "start" },
        { cell: day.rows.length, text: `HEAD · ROW ${rows}`, align: "end" },
      ],
    },
    artifact: {
      kind: "terminal",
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
    headlineTier: "H",
    promise: f.quote(QUOTES.prices),
    chips: [...CHIPS.whatMaatIs],
    proofLine: f.quote(QUOTES.mechanism),
    proofChip: null,
    footer: f.quote(FOOTERS.trade),
    footerKind: "trade",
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
  const invitation = QUOTES.invitation.text;
  const cut = invitation.indexOf(". ") + 1;
  f.quote(QUOTES.invitation);
  return {
    slug: "ask-open",
    postId: POST_ID["ask-open"],
    headline: invitation.slice(0, cut),
    headlineTier: "H",
    promise: invitation.slice(cut + 1),
    chips: [...CHIPS.ask],
    proofLine: null,
    proofChip: null,
    footer: f.quote(FOOTERS.trade),
    footerKind: "trade",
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
      header: `MAATINBOX · BRIEF #${id} · ${LABEL.team}`,
      brief: { label: LABEL.brief, text: shown.text, clipped: shown.clipped },
      reply: { label: `${LABEL.reply} · MAAT'S AGENT`, text: String(row.reply), clipped: false },
      hero: LABEL.replied,
      times: { brief: `${briefDay} ${briefClock} UTC`, reply: `${replyAt} UTC`, gap },
      fields: [{ label: LABEL.block, value: blk }],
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
    headlineTier: "H",
    promise: f.quote(QUOTES.sayNo),
    chips: chips(CHIPS.stamp, (chip) => (chip === CHIP_CHECK_TIMESTAMP ? pass : true)),
    proofLine: proof,
    proofChip: proof ? CHIP_CHECK_TIMESTAMP : null,
    footer: f.quote(FOOTERS.eval),
    footerKind: "eval",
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
      band: LABEL.evalBand,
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
  return {
    slug: "success-and-refused",
    postId: POST_ID["success-and-refused"],
    headline: HEADLINES.successRefused,
    headlineTier: "H",
    promise: f.quote(QUOTES.mechanism),
    chips: [...CHIPS.split],
    proofLine: null,
    proofChip: null,
    footer: f.quote(FOOTERS.trade),
    footerKind: "trade",
    rail: weekRail(f, d.txHash),
    artifact: {
      kind: "split",
      left: { label: LABEL.txReceipt, status: `status ${status}`, word: r.status === "success" ? LABEL.success : LABEL.failed },
      right: { label: LABEL.decisionLog, field: `allowed = ${d.allowed}`, verdict: verdictOf(d) },
      fields: [{ label: LABEL.block, value: blk }],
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
  const decisions = recordedDecisions();
  const lane = (sender: string, label: string) => ({ label, ticks: decisions.filter((d) => d.sender === sender).map((d) => ({ at: d.blockNumber, allowed: d.allowed })) });
  // The recount's Decision lines must count what the rail draws.
  for (const [sender, label] of [["owner, by hand", "Owner by hand Decisions"], ["agent", "Agent Decisions"], ["probe", "Probe Decisions"]] as const) {
    const line = lines.find((l) => l.startsWith(`${label}:`))!;
    const n = Number(/: (\d+)/.exec(line)![1]);
    const drawn = decisions.filter((d) => d.sender === sender).length;
    if (n !== drawn) throw new Error(`recount.mjs counts ${n} ${label}, the recorded Decisions hold ${drawn}: commit the newer Decisions first`);
  }
  return {
    slug: "recount",
    postId: POST_ID.recount,
    headline: HEADLINES.recount.replace("{block}", to),
    headlineTier: "H80",
    promise: f.quote(QUOTES.everyAnswer),
    chips: [],
    proofLine: null,
    proofChip: null,
    footer: f.quote(FOOTERS.data),
    footerKind: "data",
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

const BUILDERS: Readonly<Record<Slug, (c: Captures) => BannerModel>> = {
  "thanksgiving-receipt": thanksgiving,
  "verify-mjs": verifyBanner,
  "what-maat-is": whatMaatIs,
  "ask-open": askOpen,
  "prereg-stamp": preregStamp,
  "success-and-refused": successAndRefused,
  recount,
};

/** The model of one banner. Throws, and nothing is drawn, when any value does not check against its source. */
export function bannerModel(slug: Slug, c: Captures): BannerModel {
  return BUILDERS[slug](c);
}

/** The seconds of a day, for the rail's scale. */
export const DAY = DAY_SECONDS;
export type { Hash };
