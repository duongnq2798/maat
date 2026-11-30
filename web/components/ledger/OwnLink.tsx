import { decisionNumber, decisionPath } from "@/content/decision-numbers";
import { formatInt } from "@/content/format";
import type { MainnetDecision } from "@/lib/chain/ledger";

/**
 * Where a Decision links for a page of its own: the page of a Decision this build records (/ledger/<n>), or, for one
 * read from Base after the record, its row on /ledger, by its transaction hash in the fragment (never a query string).
 * The rows and the latest card both draw it.
 */
export function OwnLink({ d }: { d: MainnetDecision }) {
  const n = decisionNumber(d.txHash);
  return n === null ? (
    <a href={`#${d.txHash}`} aria-label={`Link to this Decision, transaction ${d.txHash.slice(0, 10)}…`} className="tap">
      Link<span aria-hidden="true"> #</span>
    </a>
  ) : (
    <a href={decisionPath(n)} aria-label={`Recorded Decision ${formatInt(n)}, its own page`} className="tap">
      Decision {formatInt(n)}
      <span aria-hidden="true"> →</span>
    </a>
  );
}
