import { RpcErrorCard } from "@/components/ui/RpcErrorCard";
import type { TeamShortfall, TeamSource, WeighingCounts } from "@/lib/chain/inbox";
import type { RpcErrorCode } from "@/lib/chain/rpc-error";
import { LogTotals } from "./BriefFeed";

/** Where /proof explains a count that is not complete: its counts, which list what is missing, one sentence each. */
export const PROOF_WHY = "/proof#counts-title";
/** The "why →" link's accessible name. */
export const WHY_LABEL = "Why it is not counted yet, on /proof";

/**
 * Why /ask shows one notice in place of its ten counters: /proof's team set, which splits outside briefs from the
 * team's, is not complete at the block the briefs were read to, or could not be read at all.
 */
export type CountNoticeState = { kind: "incomplete"; shortfall?: TeamShortfall } | { kind: "unread"; message: string; code?: RpcErrorCode };

/** The notice for `team`, or null when the counters can show their numbers. With no brief every counter is 0 anyway. */
export function countNotice(team: TeamSource, briefs: number): CountNoticeState | null {
  if (briefs === 0) return null;
  if (team.state === "error") return { kind: "unread", message: team.message, ...(team.code ? { code: team.code } : {}) };
  if (team.state === "read" && !team.complete) return { kind: "incomplete", ...(team.shortfall ? { shortfall: team.shortfall } : {}) };
  return null;
}

/**
 * The notice's first line: how many team transactions /proof's list is missing, by role ("1 owner transaction"), and
 * whether the team set has a gap of another kind beside them, or, when every gap is of another kind, that the team set
 * is not complete. Never "paused": nothing paused.
 */
export function notCountedText(shortfall: TeamShortfall | undefined): string {
  const missing = shortfall?.missing ?? [];
  const total = missing.reduce((n, m) => n + m.count, 0);
  if (total === 0) return "Not counted yet: /proof's team set is not complete at this block";
  const roles = new Set(missing.map((m) => m.role));
  const role = roles.size === 1 ? [...roles][0]! : "team";
  const sends = `${total.toLocaleString("en-US")} ${role} ${total === 1 ? "transaction is" : "transactions are"} missing from /proof's list`;
  // The missing sends are not the whole reason when another gap stands beside them, such as a deployer not known.
  return `Not counted yet: ${sends}${shortfall?.other ? ", and its team set has another gap" : ""}`;
}

/**
 * One notice in place of the ten counters, while /proof's team set is not complete or could not be read: what is
 * missing and a link to /proof's explanation, or the failed read on the RPC error card, bare (its code, docs link, the
 * RPC's own words in mono and Retry). Under it, what the inbox's logs give with no other source. `verdictsUnread` says in
 * the same notice that the vault's Decisions could not be read either, so one failure has one card and one Retry.
 */
export function CountNotice({
  notice,
  counts,
  onRetry,
  verdictsUnread = false,
}: {
  notice: CountNoticeState;
  counts: WeighingCounts | null;
  onRetry: () => void;
  verdictsUnread?: boolean;
}) {
  return (
    <div data-count-notice={notice.kind} className="flex max-w-[720px] flex-col gap-3 rounded-[14px] border border-dashed border-line-strong p-5 sm:p-6">
      {notice.kind === "incomplete" ? (
        <p className="m-0 text-[15px] font-medium leading-relaxed text-ink">
          {notCountedText(notice.shortfall)} <span aria-hidden="true">·</span>{" "}
          {/* The name starts with the word shown, as WCAG 2.5.3 asks, and says where the link goes. */}
          <a href={PROOF_WHY} aria-label={WHY_LABEL} className="tap whitespace-nowrap">
            why<span aria-hidden="true"> →</span>
          </a>
        </p>
      ) : (
        <div className="flex flex-col gap-1">
          <p className="m-0 text-[15px] font-medium leading-relaxed text-ink">
            Not counted yet: /proof&apos;s team set could not be read from Base.
            {verdictsUnread ? " The vault's Decisions could not be read either, so no verdict is shown." : null}
          </p>
          {/* The notice says what failed, so the card adds only its code, docs link, the RPC's own words and Retry. */}
          <RpcErrorCard bare data-count-upstream="" message={notice.message} code={notice.code} onRetry={onRetry} />
        </div>
      )}
      <div className="flex flex-col gap-1.5 text-[13px] leading-normal text-ink-2">
        <p className="m-0">
          Outside and team briefs are split by /proof&apos;s team set, so until it is {notice.kind === "incomplete" ? "complete" : "read"} neither
          line has a number and no brief below is marked team.
        </p>
        <LogTotals counts={counts} />
      </div>
    </div>
  );
}
