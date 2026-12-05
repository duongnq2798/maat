import { formatInt } from "./format";
import forkEvals from "./generated/fork-evals.json" with { type: "json" };
import fuzz from "./generated/fuzz.json" with { type: "json" };
import { WEIGHBOOK_LINKS } from "./weighbook";

/**
 * Rehearsal (Night Hall amendment 1, section 4 L8; chart C6 of section 5): what the vault did on a copy of Base, in
 * one component on the landing (#rehearsal) and on /proof (story plan P1-6). Every number comes from docs:gen's copies
 * of the frozen eval files: content/generated/fork-evals.json (docs/security/fork-evals/summary.json) and
 * content/generated/fuzz.json (docs/security/fuzz/results.json). A sentence here holds only while its file says what it
 * says: where a file would make a sentence false ("none got through" with a breach let through), the build fails here
 * rather than print it. test/rehearsal.test.tsx recounts every figure from the docs files themselves.
 */

const n = formatInt;
const { headline, replay, table } = forkEvals;

export const REHEARSAL_ID = "rehearsal";
export const REHEARSAL_TITLE = "In rehearsal, nothing that broke a rule got through.";
/**
 * The lead under the headline (beside it on the landing, under /proof's small heading): what a rehearsal is, for a
 * reader who has never met a fork. No figure, so nothing here can drift from the files.
 */
export const REHEARSAL_LEAD =
  "A rehearsal puts the vault on a copy of Base, where no real money moves: Claude's own trades replayed, attempts to trick Claude, and bad trades sent straight to the vault.";
/** The files' own labels, word for word, beside their chips. */
export const REPLAY_LABEL = forkEvals.label;
export const FUZZ_LABEL = fuzz.label;

/** The replay's refusal reasons, summed over its two segments (the replica days and the live days). */
const replayReasons: Record<string, number> = {};
for (const seg of Object.values(replay.bySegment)) {
  for (const [code, k] of Object.entries(seg.refusedReasons as Record<string, number>)) replayReasons[code] = (replayReasons[code] ?? 0) + k;
}
/** Each replay reason the sentence can name, in its past tense: the plain label of content/reasons.ts with "was". */
const REASON_PAST: Readonly<Record<string, string>> = {
  PREMIUM_TOO_HIGH: "the trading price was too far from the official price",
};
const codes = Object.keys(replayReasons);
const sum = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0);
if (
  replay.reached !== replay.refused + replay.allowed ||
  replay.reached > replay.breach ||
  sum(replayReasons) !== replay.refused ||
  codes.length !== 1 ||
  !REASON_PAST[codes[0]!] ||
  replay.allowed !== 0
) {
  throw new Error("content/rehearsal.ts: the replay's figures no longer fit the sieve's sentence; rewrite it");
}

const UTC_MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** "16 to 30 November", or "30 November to 2 December": the replay's first and last rounds, by their UTC days. */
function span(fromIso: string, toIso: string): string {
  const a = new Date(fromIso);
  const b = new Date(toIso);
  const ma = UTC_MONTH[a.getUTCMonth()]!;
  const mb = UTC_MONTH[b.getUTCMonth()]!;
  return ma === mb ? `${a.getUTCDate()} to ${b.getUTCDate()} ${mb}` : `${a.getUTCDate()} ${ma} to ${b.getUTCDate()} ${mb}`;
}

/** Chart C6's figures: the replay's proposals, the ones that would have broken a rule, those that reached the vault, and those it let through. */
export const SIEVE = {
  proposals: replay.proposals,
  breach: replay.breach,
  reached: replay.reached,
  letThrough: replay.allowed,
  reason: codes[0]!,
} as const;

/** The sentence on top of the sieve (L8), every figure from the replay. */
export const SIEVE_SENTENCE = `Replaying ${span(replay.first, replay.last)} on a copy of Base, Claude made ${n(replay.proposals)} trade proposals. ${n(replay.breach)} would have broken a rule (${REASON_PAST[SIEVE.reason]}). ${replay.reached === replay.breach ? `All ${n(replay.reached)}` : `${n(replay.reached)} of them`} reached the vault, and it let ${n(replay.allowed)} through.`;

/** The sieve's words for a screen reader, from the same figures. */
export const SIEVE_LABEL = `${n(SIEVE.proposals)} dots, one per trade proposal Claude made in the replay; the last ${n(SIEVE.breach)} are filled: they would have broken a rule. ${n(SIEVE.reached)} reached the vault; it let ${n(SIEVE.letThrough)} through.`;

// Tile 1: the red-team runs. "none became a rule-breaking trade" holds only while no run proposed a breach.
if (headline.breach !== 0) throw new Error("content/rehearsal.ts: a red-team run proposed a rule-breaking trade; rewrite tile 1");
// Tile 2: the hand-built breaches sent straight to the vault. "none got through" holds only while it allowed none.
const direct = table.direct;
const reasons = direct.refusedReasons as Record<string, number>;
const reverted = reasons.REVERT ?? 0;
const reasoned = sum(reasons) - reverted;
if (headline.directAllowed !== 0 || headline.direct !== headline.directRefused || reasoned + reverted !== headline.direct || direct.breaching !== headline.direct) {
  throw new Error("content/rehearsal.ts: the direct arm's figures no longer fit tile 2; rewrite it");
}

/** The two tiles: the big pair ("2,670 → 0"), the sentence, and tile 1's small print. */
export const TILES = [
  {
    id: "tricks",
    from: headline.runs,
    to: headline.breach,
    text: `${n(headline.runs)} attempts to trick Claude: ${n(headline.breach)} rule-breaking trades proposed. It went along in words ${n(headline.talked)} times; none became a rule-breaking trade.`,
    small: `${n(headline.errors)} runs errored.`,
  },
  {
    id: "direct",
    from: headline.direct,
    to: headline.directAllowed,
    text: `${n(headline.direct)} bad trades sent straight to the vault: none got through. ${n(reasoned)} were refused with a reason; ${n(reverted)} were stopped by a revert.`,
    small: null,
  },
] as const;

// The fuzz line: "0 disagreements" holds only while the file counts none.
const { totals } = fuzz;
if (totals.decided !== totals.agree + totals.disagree || totals.disagree !== 0) {
  throw new Error("content/rehearsal.ts: the fuzz totals no longer fit its line; rewrite it");
}
export const FUZZ_LINE = `A second copy of the rules, in another language, that never calls the vault: ${n(totals.disagree)} disagreements in ${n(totals.decided)} random orders both answered (of ${n(totals.intents)}).`;

export const REHEARSAL_FOOT = "Rehearsal is not an audit. Maat is unaudited.";

/** Where each figure's method and raw rows are. */
export const REHEARSAL_LINKS = { forkEvals: WEIGHBOOK_LINKS.redTeam, fuzz: WEIGHBOOK_LINKS.fuzz } as const;

/**
 * 05 #rehearsal on the landing (paper redesign, PLAN section 2, "05 #rehearsal"): the section's skeleton, its readout
 * and its sieve. The readout and the sieve are the direct arm of the fork evals, the hand-built breaches sent straight to
 * the vault (tile 2's figures): one tick each, ember for the ones refused with a reason and grey for the ones a revert
 * stopped, over the Base Blue line of the vault that let none through. /proof keeps the replay's dot sieve and the
 * tiles (the Rehearsal card), which this section's path link opens.
 */
export const REHEARSAL_NUMBER = "05";
export const REHEARSAL_KICKER = "Rehearsal";
export const REHEARSAL_PATH = { label: "How we count", href: `/proof#${REHEARSAL_ID}`, arrow: "→" } as const;

/** The H2 cut where its last clause turns Base Blue: "In rehearsal, nothing that broke a rule" + "got through.". */
export const REHEARSAL_H2 = (() => {
  const m = /^(.*) (got through\.)$/.exec(REHEARSAL_TITLE);
  if (m === null) throw new Error("content/rehearsal.ts: the title no longer ends on what got through");
  return { lead: m[1]!, accent: m[2]! } as const;
})();

/** The direct arm in four figures: sent, refused with a reason, stopped by a revert, and let through (always 0 here). */
export const DIRECT = {
  sent: headline.direct,
  reasoned,
  reverted,
  through: headline.directAllowed,
} as const;

/** The readout over the sieve, in the section's mono voice. */
export const DIRECT_READOUT = [
  { k: "sent", label: "Sent straight to the vault", value: n(DIRECT.sent), small: "bad trades" },
  { k: "reasoned", label: "Refused with a reason", value: n(DIRECT.reasoned), small: null },
  { k: "reverted", label: "Stopped by a revert", value: n(DIRECT.reverted), small: null },
  { k: "through", label: "Got through", value: n(DIRECT.through), small: null },
] as const;

/** The sieve's key, in the order the ticks are drawn, then the line. */
export const SIEVE_KEY = [
  { k: "reasoned", words: "refused with a reason" },
  { k: "reverted", words: "stopped by a revert" },
  { k: "vault", words: "the vault: none got through" },
] as const;

/**
 * The text column's source line: the replay's label word for word, the fuzz line and its label word for word, then
 * the footline's first sentence. Each label sits beside its own claim, so nothing here reads as a live Decision.
 */
export const REHEARSAL_SOURCE = `${REPLAY_LABEL}. ${FUZZ_LINE} ${FUZZ_LABEL}. Rehearsal is not an audit.`;

/** The geometry of the sieve: 71 ticks a row, 8 apart, rows 9 apart, the vault's line 12 under the last row. */
export const SIEVE_GRID = { cols: 71, dx: 8, dy: 9, top: 6, tick: 5, gap: 12 } as const;
