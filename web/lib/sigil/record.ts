import { DECISION_PAGES, type DecisionPage } from "@/content/decision-pages";
import type { ActionName } from "@/content/decisions";
import { REASON_AT, type ReasonAt, type RefusalCode } from "@/content/reasons";
import { senderKind, type SenderKind } from "@/content/weighbook";
import { verdictText } from "@/lib/docs/fork-evals-table";
import { decisionSeed } from "./seed";
import { sigilShape } from "./shape";
import { sigilSvg, type SigilTone } from "./svg";

/** One recorded Decision as its sigil draws it and its link names it (spec 3.4). */
export interface RecordedSigil {
  n: number;
  hash: `0x${string}`;
  logIndex: number;
  kind: "allowed" | "refused" | "bill";
  action: ActionName;
  /** Where a refusal failed; null for an allowed Decision or a bill. */
  at: ReasonAt | null;
  sender: SenderKind;
  /** The verdict in the site's grammar: "Refused · Market closed (MARKET_CLOSED)", a bill "Paid · All checks passed (OK)". */
  verdict: string;
  /**
   * The accessible name of a mark that shows no words of its own (spec 3.4), such as the first-screen strip's and the
   * bands': "Decision 7 · Refused · Market closed (MARKET_CLOSED) · a probe". A wall tile shows its words, so its name
   * uses the tile's sender word instead (lib/sigil/wall.ts, WCAG 2.5.3).
   */
  name: string;
}

/** Who sent a Decision, as the end of a mark's accessible name. */
export const SENDER_PHRASE: Readonly<Record<SenderKind, string>> = {
  claude: "proposed by Claude",
  owner: "sent by the owner, by hand",
  probe: "a probe",
  bill: "the compute bill",
  code: "sent by the agent's code",
};

export function sigilOf(p: DecisionPage): RecordedSigil {
  const kind = !p.row.allowed ? "refused" : p.bill !== null ? "bill" : "allowed";
  const at = kind === "refused" ? REASON_AT[p.row.reason as RefusalCode] : null;
  if (kind === "refused" && !at) throw new Error(`lib/sigil/record.ts: Decision ${p.n}'s reason ${p.row.reason} has no place on the path`);
  const verdict = kind === "bill" ? verdictText("OK").replace(/^Allowed/, "Paid") : verdictText(p.row.reason);
  const sender = senderKind(p);
  return {
    n: p.n,
    hash: p.log.transactionHash,
    logIndex: p.log.logIndex,
    kind,
    action: p.row.action,
    at,
    sender,
    verdict,
    name: `Decision ${p.n} · ${verdict} · ${SENDER_PHRASE[sender]}`,
  };
}

/** Every recorded Decision's sigil, n = 1 first: maps over DECISION_PAGES, never a typed count. */
export const RECORDED_SIGILS: readonly RecordedSigil[] = DECISION_PAGES.map(sigilOf);

export function recordedSigilSvg(s: RecordedSigil, tone: SigilTone, size: number): string {
  const shape = sigilShape({ seed: decisionSeed(s.hash, s.logIndex), kind: s.kind, action: s.action, ...(s.at ? { at: s.at } : {}), size });
  return sigilSvg(shape, tone, size);
}
