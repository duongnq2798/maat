import type { RecordedLog } from "./facts";
import { MAINNET_DECISIONS } from "./recorded-decisions";

/**
 * The number of each recorded Decision's page, /ledger/<n>: its place among the recorded Decisions, oldest first by
 * block, then by log index. A sort, so the record's own order cannot move a page. Kept apart from
 * content/decision-pages.ts, which decodes each page, so /ledger's rows can link a page without that weight.
 */
export const DECISION_ORDER: readonly RecordedLog[] = [...MAINNET_DECISIONS.value].sort((a, b) =>
  a.blockNumber === b.blockNumber ? a.logIndex - b.logIndex : BigInt(a.blockNumber) < BigInt(b.blockNumber) ? -1 : 1,
);

/** A page's path on the site. */
export const decisionPath = (n: number) => `/ledger/${n}`;

/** The number of the page of a Decision's transaction, or null when the build does not record it. */
export function decisionNumber(txHash: string): number | null {
  const i = DECISION_ORDER.findIndex((l) => l.transactionHash.toLowerCase() === txHash.toLowerCase());
  return i === -1 ? null : i + 1;
}
