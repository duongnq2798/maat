import { formatCount, STATE_TEXT, type LinesState, type ProofLists } from "./count";
import { clientRpc, readProof, type ProofClient, type ProofRead, type ProofSeeds } from "./load";
import type { PaidCount } from "./sponsored";

// The /proof fee line (gasless plan PR-5): of the outside briefs and of the team's, how many had their network fee paid
// by a paymaster. It is not a line of the counting rule and is never added to one; the rule's nine lines and the frozen
// §5 text do not change. Only /proof imports this module: count.ts and load.ts are shared with /ask, whose scripts must
// not carry it. The receipts are read by sponsored.ts, loaded with import() only when there is a brief to check.

/** The fee line's name, which it gives in place of its sentences while it has no numbers. */
export const PAID_LABEL = "Briefs whose network fee a paymaster paid";

/**
 * Printed under the fee line, on /proof and by the recount, while content/ask-open.ts sets ASK_PAYMASTER: who pays the
 * fee of the briefs /ask sends (gasless plan, "Honest copy on /ask"). The line itself says "a paymaster", since a
 * receipt names the paymaster contract that paid, which is the provider's, not Maat's own. Nothing prints it while
 * ASK_PAYMASTER is null, as no brief is sponsored then.
 */
export const SPONSOR_NOTE = "Maat sponsors briefs sent from /ask through Coinbase Developer Platform.";

/** What the fee line says in place of its sentences: the state's word, "not read", or null when it has its numbers. */
export function paidWord(paid: PaidCount | null, state: LinesState): string | null {
  if (state !== "counted") return STATE_TEXT[state];
  return paid === null ? "not read" : null;
}

/** "Of 4 outside briefs, 1 had its network fee paid by a paymaster." */
const paidSentence = (kind: string, n: number, paid: number) =>
  `Of ${formatCount(n)} ${kind} ${n === 1 ? "brief" : "briefs"}, ${formatCount(paid)} had ${paid === 1 ? "its" : "their"} network fee paid by a paymaster.`;

/**
 * The fee line: one sentence for the outside briefs and one for the team's, from the same split as the Outside briefs
 * and Team briefs lines; while the brief lines have no number, the state's word; and "not read" when the receipts could
 * not be read. scripts/recount.mjs prints the same words.
 */
export function paidLines(paid: PaidCount | null, state: LinesState): string[] {
  const word = paidWord(paid, state);
  if (word !== null || paid === null) return [`${PAID_LABEL}: ${word ?? "not read"}`];
  return [paidSentence("outside", paid.outside, paid.outsidePaid), paidSentence("team", paid.team, paid.teamPaid)];
}

/** The fee line and `note` under it (SPONSOR_NOTE, while Maat sponsors briefs), as count.ts reportLines takes them. */
export const feeLines = (paid: PaidCount | null, state: LinesState, note: string | null = null): string[] => [
  ...paidLines(paid, state),
  ...(note ? [note] : []),
];

/** What /proof reads: readProof's read, and the fee line's numbers. */
export interface PaidProofRead extends ProofRead {
  /** Null while the read is not complete, so the line has no number, or when a receipt could not be read. */
  paid: PaidCount | null;
}

/**
 * readProof, then the fee line from each brief's receipt at the same read, split by the same team set. A receipt that
 * cannot be read leaves the fee line not read; the rule's nine lines stand either way.
 */
export async function readProofPaid(
  client: ProofClient,
  config: Parameters<typeof readProof>[1],
  lists: ProofLists,
  signal?: AbortSignal,
  seeds: ProofSeeds = {},
): Promise<PaidProofRead> {
  const proof = await readProof(client, config, lists, signal, seeds);
  if (!proof.complete) return { ...proof, paid: null };
  if (proof.briefs.length === 0) return { ...proof, paid: { outside: 0, outsidePaid: 0, team: 0, teamPaid: 0 } };
  try {
    const { countPaid, readPaid } = await import("./sponsored");
    return { ...proof, paid: countPaid(proof.briefs, proof.team.members, await readPaid(clientRpc(client), proof.briefs, signal)) };
  } catch (e) {
    if (signal?.aborted) throw e;
    return { ...proof, paid: null };
  }
}
