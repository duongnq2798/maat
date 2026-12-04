import { companyName } from "./b20-nav";
import { billLine } from "./bill";
import { holidayName, localTime, sessionWindow } from "./calendar";
import {
  DECISION_PAGES,
  type DecisionPage,
  decisionLine,
  decisionPath,
} from "./decision-pages";
import { CHECK_LABELS } from "./engine";
import { clock12, etWhen, FINDING_PAIR } from "./hero-finding";
import { REASON_AT, REASON_LABEL, type RefusalCode } from "./reasons";
import {
  type RecordedSigil,
  RECORDED_SIGILS,
  SENDER_PHRASE,
} from "@/lib/sigil/record";
import { marketPhrase, ticksOf } from "@/lib/sigil/scale";

/**
 * The hero's stage (paper redesign, PLAN sections 1 and 2; amendment 2): Maat's scale drawn in ink, weighing the record.
 * One row per recorded Decision, mapped over DECISION_PAGES and never typed, with every word the stage, its caption, its
 * day line and the tape under it print. The first paint poses the scale on the pair's refusal (FINDING_PAIR, Decision 3
 * on Thanksgiving night); the pair's allowed Decision (Decision 4 the next morning) is the one it weighs next.
 * Everything here is computed at build time from the committed record, the calendar and the reason codes, and the
 * module throws rather than ship a sentence the record does not say.
 */

export type StageTone = "no" | "yes" | "bill";

export interface StageDecision {
  n: number;
  /** The Decision's own page, /ledger/<n>. */
  href: string;
  sigil: RecordedSigil;
  kind: RecordedSigil["kind"];
  /** Ember for a refusal, Base Blue for an allowed trade, silver for a paid bill. */
  tone: StageTone;
  /** The verdict word the stage and the tape print: "No", "Yes" or "Paid". */
  word: "No" | "Yes" | "Paid";
  /** The order in the pan, as the ledger writes it (decisionLine): "BUY GOOGLc $4.68", "Compute bill $1.00". */
  chip: string;
  /** The pan's order on a phone, without its verb: "GOOGLc $4.68", "SELL 0.0039 AAPLc", "Bill $1.00". */
  chipShort: string;
  /** "Thu 26 Nov, 9:14 pm": the block's time in New York. */
  when: string;
  /** Who sent it: "proposed by Claude", or a probe's gloss, which never reads as Claude's proposal. */
  who: string;
  /** "Buy $4.68 of Alphabet (GOOGLc)", "Sell 0.0039 AAPLc (Apple)", "Compute bill $1.00". */
  what: string;
  /** The verdict in the site's grammar: "Refused · Market closed (MARKET_CLOSED)". */
  verdict: string;
  /** The nine check lamps as the vault ran them: P passed, F the check that refused, S not reached. */
  lamps: string;
  /** The minute of the New York day the block was made. */
  minute: number;
  /** That day's regular NYSE session in minutes, or null when NYSE was closed all day. */
  session: readonly [number, number] | null;
  /** The vault's reason code, "MARKET_CLOSED" or "OK". */
  reason: string;
  /** For a bill: where it went, "to the owner's allowlisted address". Null for a trade. */
  billTo: string | null;
  /** The market at that minute, "NYSE closed for Thanksgiving", "1 min after the 1:00 pm early close"; "" for a bill. */
  market: string;
  holiday: string | undefined;
}

const TONE: Readonly<Record<RecordedSigil["kind"], StageTone>> = {
  refused: "no",
  allowed: "yes",
  bill: "bill",
};
const WORD: Readonly<Record<StageTone, StageDecision["word"]>> = {
  no: "No",
  yes: "Yes",
  bill: "Paid",
};
const VERB: Readonly<Record<string, string>> = { BUY: "Buy", SELL: "Sell" };

/** What a Decision did, in plain words, as the record's other surfaces write it. */
function whatOf(p: DecisionPage): string {
  const label = p.row.amountLabel;
  if (p.bill !== null) return decisionLine(p);
  const verb = VERB[p.row.action];
  if (verb === undefined)
    throw new Error(
      `content/hero-stage.ts: Decision ${p.n} is a ${p.row.action}, which the stage cannot word`,
    );
  const company = companyName(p.row.symbol);
  // An amount in the stock's own units already names it: "Sell 0.0039 AAPLc (Apple)".
  if (label.endsWith(` ${p.row.symbol}`))
    return `${verb} ${label}${company ? ` (${company})` : ""}`;
  return `${verb} ${label} of ${company ?? p.row.symbol}${company ? ` (${p.row.symbol})` : ""}`;
}

/**
 * Who sent it, as the caption ends: the mark's own sender phrase (lib/sigil/record.ts), except a probe, which says what
 * it is in full (amendment 1, section 7, "always say"): a fixed-amount test trade the owner scheduled, not a Claude
 * proposal. Its amount is the record's.
 */
function whoOf(p: DecisionPage, s: RecordedSigil): string {
  const who =
    s.sender === "probe"
      ? `a ${p.row.amountLabel} test trade the owner scheduled, not a Claude proposal`
      : SENDER_PHRASE[s.sender];
  // Only Claude's own proposals may read as Claude's.
  if ((s.sender === "claude") !== /^proposed by Claude$/.test(who)) {
    throw new Error(
      `content/hero-stage.ts: Decision ${p.n}, sent by ${s.sender}, would read "${who}"`,
    );
  }
  return who;
}

function rowOf(p: DecisionPage): StageDecision {
  const sigil = RECORDED_SIGILS.find((s) => s.n === p.n)!;
  const { etDay, minuteOfDay } = localTime(Number(p.log.blockTime));
  const win = sessionWindow(etDay);
  const tone = TONE[sigil.kind];
  const chip = decisionLine(p);
  const bill =
    sigil.kind === "bill"
      ? billLine({
          name: "Compute bill",
          amount: p.row.amountLabel,
          allowed: true,
          payee: p.log.bill?.payee ?? null,
          owner: p.log.bill?.owner ?? null,
        })
      : null;
  return {
    n: p.n,
    href: decisionPath(p.n),
    sigil,
    kind: sigil.kind,
    tone,
    word: WORD[tone],
    chip,
    chipShort:
      sigil.kind === "bill"
        ? `Bill ${p.row.amountLabel}`
        : chip.replace(/^BUY /, ""),
    when: etWhen(Number(p.log.blockTime)),
    who: whoOf(p, sigil),
    what: whatOf(p),
    verdict: sigil.verdict,
    lamps: ticksOf(sigil, p.row.reason),
    minute: minuteOfDay,
    session: win ? [win.openMin, win.closeMin] : null,
    reason: p.row.reason,
    billTo: bill === null ? null : bill.split(" · ")[2]!,
    market:
      sigil.kind === "bill" ? "" : marketPhrase(etDay, minuteOfDay, clock12),
    holiday: holidayName(etDay),
  };
}

/** Every recorded Decision as the stage weighs it, n = 1 first. */
export const STAGE: readonly StageDecision[] = DECISION_PAGES.map(rowOf);

/** The Decision of number `n`. */
export function stageDecision(n: number): StageDecision {
  const d = STAGE.find((x) => x.n === n);
  if (d === undefined)
    throw new Error(`content/hero-stage.ts: the record holds no Decision ${n}`);
  return d;
}

/** The pair the hero replays, refused first (content/hero-finding.ts picks it from the record): [3, 4]. */
export const STAGE_PAIR: readonly [number, number] = [
  FINDING_PAIR[0].n,
  FINDING_PAIR[1].n,
];
/** The Decision the first paint is posed on: the pair's refusal. */
export const STAGE_POSED: StageDecision = stageDecision(STAGE_PAIR[0]);

const CHECKS = CHECK_LABELS.length;

/** The caption's words for a Decision: the verdict's reason with the market (a), what it means (b), and the status line (s). */
export interface StageWords {
  a: string;
  b: string;
  s: string;
}

/**
 * The caption under the verdict word. A refusal names its reason and the market at that minute, says no trade happened,
 * and its status line says which check stopped it and that the rest never ran (never that they passed). An allowed
 * trade says all the checks passed, the market, and what it did. A bill says it is a payment, so no trade check lights.
 */
export function stageWords(d: StageDecision): StageWords {
  if (d.kind === "bill") {
    if (d.billTo === null)
      throw new Error(
        `content/hero-stage.ts: Decision ${d.n} is a bill with no payee line`,
      );
    const amount = d.chip.replace(/^Compute bill /, "");
    return {
      a: `Compute bill paid: ${amount}, ${d.billTo}.`,
      b: "A payment, not a trade, so no trade check lights.",
      s: "No trade checks: a payment",
    };
  }
  if (d.kind === "allowed") {
    if (d.lamps !== "P".repeat(CHECKS))
      throw new Error(
        `content/hero-stage.ts: Decision ${d.n} is allowed with lamps ${d.lamps}`,
      );
    return {
      a: `All ${CHECKS} checks passed: ${d.market}.`,
      b: `${d.what}.`,
      s: `Checks 1–${CHECKS} passed`,
    };
  }
  const label = REASON_LABEL[d.reason as RefusalCode];
  if (label === undefined)
    throw new Error(
      `content/hero-stage.ts: Decision ${d.n}'s reason ${d.reason} has no label`,
    );
  const at = REASON_AT[d.reason as RefusalCode];
  const stop = "check" in at ? at.check : at.after;
  const s =
    "check" in at
      ? `Stopped at check ${stop} of ${CHECKS}${stop < CHECKS ? ` · checks ${stop + 1}–${CHECKS} never ran` : ""}`
      : `Stopped after check ${stop} of ${CHECKS} · checks ${stop + 1}–${CHECKS} never ran`;
  return {
    a: `${label}: ${d.market}.`,
    b: "No trade happened, and no dollars (USDC) left the vault.",
    s,
  };
}

/** The day line under the caption: that New York day's session as a band on 24 hours, and the Decision's minute as a pin. */
export interface DayLine {
  /** "Thanksgiving: closed all day", "Weekend: closed", "NYSE open 9:30 am–1:00 pm, early close". */
  label: string;
  /** The session's start and length as fractions of the day, or null when NYSE was closed all day. */
  band: { from: number; width: number } | null;
  /** The pin's place, a fraction of the day. */
  pin: number;
  /** The time under the pin, "9:14 pm". */
  time: string;
}

export function dayLine(d: StageDecision): DayLine {
  const label =
    d.holiday !== undefined
      ? `${d.holiday}: closed all day`
      : d.session === null
        ? "Weekend: closed"
        : `NYSE open ${clock12(d.session[0])}–${clock12(d.session[1])}${d.session[1] < 960 ? ", early close" : ""}`;
  return {
    label,
    band:
      d.session === null
        ? null
        : {
            from: d.session[0] / 1440,
            width: (d.session[1] - d.session[0]) / 1440,
          },
    pin: d.minute / 1440,
    time: clock12(d.minute),
  };
}

/** "№ 3 · Thu 26 Nov, 9:14 pm New York · proposed by Claude": the caption's mono line, a link to the Decision's page. */
export const stageLine = (d: StageDecision) =>
  `№ ${d.n} · ${d.when} New York · ${d.who}`;

/**
 * A tape button's accessible name, the whole label a hover shows (PLAN section 2, the tape): the number, the time, what
 * it did, the verdict and who sent it, so the button names everything its mark and word stand for.
 */
export const tapeName = (d: StageDecision) =>
  `Decision ${d.n}, ${d.when} New York. ${d.what}. ${d.verdict}, ${d.who}.`;

/**
 * The scene's geometry (PLAN section 2, the stage), in the SVG's own units (a 640 x 372 box): the pivot, the beam's
 * half length, the crown's centre, the lamps' arc and the stamp. The motion island (PR 3) moves these same parts.
 */
export const SCENE = {
  w: 640,
  h: 372,
  px: 320,
  py: 196,
  b: 240,
  cx: 320,
  cy: 102,
  lampR: 88,
  stamp: 150,
} as const;
/** How far the beam tips back for a refusal, in radians: the order thrown up, the feather down. */
export const REFUSED_TILT = -0.1;

/** The beam's tilt for a Decision at rest: tipped back for a refusal, level for an allowed trade or a bill. */
export const restTilt = (d: StageDecision) =>
  d.kind === "refused" ? REFUSED_TILT : 0;

/** A pan hangs plumb from its hook: translate it with the beam's end, so it stays level while the beam tips. */
export function panTransform(tilt: number, side: 0 | 1): string {
  const sd = side ? 1 : -1;
  const dx = sd * SCENE.b * (Math.cos(tilt) - 1);
  const dy = sd * SCENE.b * Math.sin(tilt);
  return `translate(${dx.toFixed(2)}px,${dy.toFixed(2)}px)`;
}

/** Lamp i's centre on the arc concentric with the stamp, 15.5 degrees apart, centred on the crown's top. */
export function lampAt(i: number): [number, number] {
  const a = ((-90 + (i - (CHECKS - 1) / 2) * 15.5) * Math.PI) / 180;
  return [
    SCENE.cx + SCENE.lampR * Math.cos(a),
    SCENE.cy + SCENE.lampR * Math.sin(a),
  ];
}

/** The order chip's width for `label` in a mono face of `fs` px: 0.62 em a character and 13 px each side. */
export const chipWidth = (label: string, fs: number) =>
  label.length * fs * 0.62 + 26;
