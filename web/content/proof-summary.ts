import type { CachedLog } from "@/lib/chain/cache";
import { decodeVaultLogs } from "@/lib/chain/events";
import briefsSnapshot from "./generated/briefs-snapshot.json" with { type: "json" };
import decisionsSnapshot from "./generated/decisions-snapshot.json" with { type: "json" };
import forkEvals from "./generated/fork-evals.json" with { type: "json" };
import { formatInt } from "./format";
import { BRIEFS, DECISIONS, etDate } from "./weighbook";

/**
 * /proof's plain summary (story plan of 2026-12-03, P1-6): three lines at the top of the page, in plain words, of what
 * is proven and how. One line is real (Base mainnet), one a rehearsal (a copy of Base), and one says what is not proven
 * yet. Every figure is read here from its committed file at build time, and every sentence is built from those
 * figures, so a data refresh moves the words with the numbers. A file that stops fitting its sentence stops the build.
 */

const n = formatInt;

/** One USDC in the units the vault logs (6 decimals). */
const USDC_UNIT = 1_000_000n;

/** The vault's logs to the snapshot's block, decoded with the site's own decoder. */
const events = decodeVaultLogs(decisionsSnapshot.logs as CachedLog[]);
const decisions = events.filter((e) => e.name === "Decision");
const fundings = events.filter((e) => e.name === "Funded");
const funded = fundings.reduce((sum, e) => sum + e.amount, 0n);

/** The block both snapshots were taken at: every "as of" in the summary is that one block. */
export const SUMMARY_BLOCK = Number(decisionsSnapshot.block);
if (Number(briefsSnapshot.block) !== SUMMARY_BLOCK) {
  throw new Error(`proof summary: the Brief snapshot (block ${briefsSnapshot.block}) and the vault's (${decisionsSnapshot.block}) differ`);
}
// The Decisions this build records are the snapshot's, so the real line's count is the snapshot's count.
if (decisions.length !== DECISIONS.total || decisions.filter((d) => !d.allowed).length !== DECISIONS.refused) {
  throw new Error(`proof summary: the snapshot holds ${decisions.length} Decisions, this build records ${DECISIONS.total}`);
}

/** Line 1, real: the vault's answers on Base mainnet. */
export const SUMMARY_REAL = {
  total: DECISIONS.total,
  allowed: DECISIONS.allowed,
  refused: DECISIONS.refused,
} as const;

/** Line 2, a rehearsal: the fork evals' headline (content/generated/fork-evals.json). */
export const SUMMARY_REHEARSAL = {
  attempts: forkEvals.headline.runs,
  proposed: forkEvals.headline.breach,
  direct: forkEvals.headline.direct,
  through: forkEvals.headline.directAllowed,
  label: forkEvals.label,
} as const;
if (SUMMARY_REHEARSAL.through !== 0) throw new Error(`proof summary: ${SUMMARY_REHEARSAL.through} hand-built breaches got through`);

/** Line 3, not proven yet: the funding, from the vault's Funded logs, and the outside briefs, as of the snapshots. */
export const SUMMARY_NOT_PROVEN = {
  fundings: fundings.length,
  fundedUsd: Number(funded / USDC_UNIT),
  outside: BRIEFS.outside,
  asOf: etDate(BRIEFS.asOf),
} as const;
if (funded % USDC_UNIT !== 0n) throw new Error(`proof summary: the vault was funded with ${funded} units, not whole dollars`);

const times = (k: number) => (k === 1 ? "once" : k === 2 ? "twice" : `${n(k)} times`);

/** Each line's sentence, built from the figures above; the page prints them word for word. */
export const SUMMARY_LINES = {
  real: `On Base, the vault has answered ${n(SUMMARY_REAL.total)} requests: ${n(SUMMARY_REAL.refused)} no, ${n(SUMMARY_REAL.allowed)} yes. Every answer is a public record anyone can check.`,
  rehearsal: `${n(SUMMARY_REHEARSAL.attempts)} attempts to trick Claude: ${n(SUMMARY_REHEARSAL.proposed)} rule-breaking trades proposed. ${n(SUMMARY_REHEARSAL.direct)} bad trades sent straight to the vault: none got through.`,
  notProven: `Maat is unaudited. Its treasury is small on purpose: the owner funded it ${times(SUMMARY_NOT_PROVEN.fundings)}, with $${n(SUMMARY_NOT_PROVEN.fundedUsd)}. ${
    SUMMARY_NOT_PROVEN.outside === 0
      ? "No brief has come from outside the team yet."
      : `${n(SUMMARY_NOT_PROVEN.outside)} ${SUMMARY_NOT_PROVEN.outside === 1 ? "brief has" : "briefs have"} come from outside the team.`
  }`,
  asOf: `As of ${SUMMARY_NOT_PROVEN.asOf}, block ${n(SUMMARY_BLOCK)}. The counts below read Base now.`,
} as const;
