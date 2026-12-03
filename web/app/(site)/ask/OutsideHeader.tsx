import { formatCount } from "@/app/(site)/proof/count";
import type { CountValue, WeighingCounts } from "@/lib/chain/inbox";

const num = (v: CountValue): number | null => ("value" in v ? v.value : null);
const plural = (n: number, one: string, many: string) => `${formatCount(n)} ${n === 1 ? one : many}`;

/**
 * The header's one line (traction plan S7): "2 outside wallets · 3 outside briefs · 1 from our team", each brief counted
 * once by /proof's team set (weighingCounts), the team's briefs beside the outside ones and never added to them. Null
 * while any of the three has no number: the briefs are being read, a read failed, or the team set is not complete.
 */
export function outsideHeadline(counts: WeighingCounts | null): string | null {
  if (counts === null) return null;
  const wallets = num(counts.outside.wallets);
  const briefs = num(counts.outside.briefs);
  const team = num(counts.team.briefs);
  if (wallets === null || briefs === null || team === null) return null;
  return `${plural(wallets, "outside wallet", "outside wallets")} · ${plural(briefs, "outside brief", "outside briefs")} · ${formatCount(team)} from our team`;
}

/**
 * The "every attempt" header over /ask's counters: how many wallets outside the team have sent a brief, read live from
 * the inbox's Brief logs, the block they were read to, and the rule that splits them. `failed` is true when the Brief
 * logs' read failed or came back partial; the error card or the notice under the header says why.
 */
export function OutsideHeader({ counts, head, failed }: { counts: WeighingCounts | null; head: bigint | null; failed: boolean }) {
  const line = failed ? null : outsideHeadline(counts);
  // Still counting while the briefs or the team set are being read; a failed or partial source is "not counted yet".
  const busy =
    !failed && line === null && (counts === null || [counts.outside.wallets, counts.outside.briefs, counts.team.briefs].some((v) => "reading" in v));
  return (
    <div data-outside-header="" aria-busy={busy ? "true" : undefined} className="flex max-w-[720px] flex-col gap-1">
      {line !== null && head !== null ? (
        <>
          <p className="m-0 text-[17px] font-medium leading-snug text-ink sm:text-[19px]">{line}</p>
          <p className="m-0 text-[13px] leading-normal text-ink-2">
            Counted from Base logs by the rule on{" "}
            <a href="/proof" className="tap">
              /proof
            </a>
            , as of block {formatCount(Number(head))}. A wallet on the team list there never counts as outside.
          </p>
        </>
      ) : busy ? (
        <p className="m-0 text-[15px] text-ink-2">Counting outside wallets from Base…</p>
      ) : (
        <p className="m-0 text-[15px] font-medium text-ink">Outside wallets: not counted yet. The reason is just below.</p>
      )}
    </div>
  );
}
