"use client";

import { useEffect, useRef, useState } from "react";
import type { Address } from "viem";
import { formatCount } from "@/app/(site)/proof/count";
import type { ProofClient } from "@/app/(site)/proof/load";
import type { TeamInputs } from "@/app/(site)/proof/team";
import { HIDDEN_BRIEFS } from "@/content/ask-hidden";
import { useJournal, type JournalView } from "@/components/ledger/useJournal";
import { RpcErrorCard } from "@/components/ui/RpcErrorCard";
import {
  briefAnchor,
  briefAnswers,
  briefIdFromFragment,
  readBriefs,
  readBriefVerdicts,
  weighingCounts,
  weighings,
  type Brief,
  type BriefRead,
  type InboxDeployment,
  type JournalSource,
  type TeamSource,
  type VerdictSource,
  type WeighingSources,
} from "@/lib/chain/inbox";
import { readJournal, type JournalRead } from "@/lib/chain/ledger";
import type { LedgerClient } from "@/lib/chain/load";
import { rpcFailure, type RpcFailure } from "@/lib/chain/rpc-error";
import { fetchBriefsSnapshotJson, fetchSnapshotJson } from "@/lib/chain/snapshot";
import { BriefCounters, BriefFeed } from "./BriefFeed";
import { CountNotice, countNotice } from "./CountNotice";
import { OutsideHeader } from "./OutsideHeader";
import { traceTeamReader, type TeamReader } from "./team-set";

type Read =
  | { state: "reading" }
  | { state: "read"; briefs: Brief[]; complete: boolean; head: bigint; fromSnapshot: BriefRead["fromSnapshot"] }
  | ({ state: "error" } & RpcFailure);

/** The journal as the feed reads it: the agent's answer to each brief once the branch is read. */
function journalSource(view: JournalView, briefs: readonly Brief[]): JournalSource {
  if (view.state === "idle" || view.state === "loading") return { state: "reading" };
  if (view.state !== "read") return view;
  return { state: "read", answers: briefAnswers(view.rows, briefs), complete: view.failure === null, chain: view.rows };
}

/**
 * The brief the address's fragment names, /ask#b-N, read when the page opens and on every hashchange; `n` counts the
 * reads, so the same brief named again is gone to again. A #brief= prefill names none (briefIdFromFragment).
 */
function useFragmentBrief(): { id: number | null; n: number } {
  const [target, setTarget] = useState<{ id: number | null; n: number }>({ id: null, n: 0 });
  useEffect(() => {
    const read = () => setTarget((t) => ({ id: briefIdFromFragment(window.location.hash), n: t.n + 1 }));
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  return target;
}

/**
 * The counters and the feed of weighings. The Brief logs come first, read again whenever `reloadKey` changes, from the
 * committed Brief snapshot once Base confirms it and from Base after it; once they are read, three sources are read
 * beside them, each for its own piece of every weighing: the published agent journal (the reply and the adopted flag),
 * the vault's brief-keyed Decision logs (the verdict), and /proof's team set (the "team" mark and the team's own line).
 * With no brief none of the three is needed. The brief a permalink names (/ask#b-N) is outlined, scrolled to and given
 * the focus once its row is in the feed, which can be after a few reads; `mine` marks the connected wallet's briefs.
 */
export function BriefsPanel({
  inbox,
  vault,
  deployments,
  client,
  reloadKey,
  hidden = HIDDEN_BRIEFS,
  journal: readAnswers = readJournal,
  team: readTeam,
  briefsSnapshot = fetchBriefsSnapshotJson,
  decisionsSnapshot = fetchSnapshotJson,
  mine = null,
  sponsor = false,
}: {
  inbox: InboxDeployment;
  vault: Address;
  /** The Base mainnet rows of deployments/README.md, where the team trace starts. */
  deployments: TeamInputs["deployments"];
  client: LedgerClient;
  reloadKey: number;
  hidden?: readonly number[];
  journal?: () => Promise<JournalRead>;
  /** Reads /proof's team set; the page's own trace (traceTeamReader) when unset. */
  team?: TeamReader;
  /** The committed Brief snapshot, as /data/briefs-snapshot.json serves it; fetched once, when the panel mounts. */
  briefsSnapshot?: () => Promise<unknown>;
  /**
   * The committed decisions snapshot, as /data/decisions-snapshot.json serves it: the verdicts take the Decision logs it
   * holds once Base confirms it, and read only the blocks after it. Fetched once, when the verdicts are first read.
   */
  decisionsSnapshot?: () => Promise<unknown>;
  /** The wallet this page connected to send a brief, whose briefs say "yours". */
  mine?: Address | null;
  /** Whether Maat's paymaster is set: only then are the briefs' receipts read for a paymaster (lib/chain/sponsored.ts). */
  sponsor?: boolean;
}) {
  const [read, setRead] = useState<Read>({ state: "reading" });
  const [attempt, setAttempt] = useState(0);
  const [verdicts, setVerdicts] = useState<VerdictSource>({ state: "reading" });
  const [team, setTeam] = useState<TeamSource>({ state: "reading" });
  // The file does not change while the page is open, so every read of the Brief logs starts from the same fetch. The
  // fetch starts in the effect, not during render, so neither the static prerender nor a second render fetches it.
  const committed = useRef<Promise<unknown> | null>(null);
  const decisionsFile = useRef<Promise<unknown> | null>(null);
  // Every brief id read so far, and the briefs new since, which print into the feed (M3). The first complete read prints
  // none: those briefs were there before the page opened. A partial read sets no baseline, or a brief it missed would
  // print in once read in full, as if it had just landed.
  const seen = useRef<ReadonlySet<number> | null>(null);
  const [fresh, setFresh] = useState<ReadonlySet<number>>(new Set());

  useEffect(() => {
    const controller = new AbortController();
    committed.current ??= briefsSnapshot().catch(() => null);
    readBriefs(client, { inbox: inbox.inbox, deployTx: inbox.deployTx, signal: controller.signal, snapshot: committed.current })
      .then((r) => setRead({ state: "read", briefs: r.briefs, complete: r.complete, head: r.head, fromSnapshot: r.fromSnapshot }))
      .catch((e: unknown) => {
        if (!controller.signal.aborted) setRead({ state: "error", ...rpcFailure(e) });
      });
    return () => controller.abort();
    // briefsSnapshot is called once, on the first run: a new function does not fetch the file again.
  }, [client, inbox, reloadKey, attempt]);

  useEffect(() => {
    if (read.state !== "read") return;
    const ids = read.briefs.map((b) => b.id);
    const before = seen.current;
    if (before === null) {
      if (read.complete) seen.current = new Set(ids);
      return;
    }
    // A brief once read stays seen, so one a later partial read misses does not print in again when it is read back.
    seen.current = new Set([...before, ...ids]);
    const added = ids.filter((id) => !before.has(id));
    if (added.length > 0) setFresh((f) => new Set([...f, ...added]));
  }, [read]);
  const printed = (id: number) =>
    setFresh((f) => {
      const next = new Set(f);
      next.delete(id);
      return next;
    });

  // The verdicts and the team set, for the briefs just read, at the block they were read to.
  useEffect(() => {
    if (read.state !== "read") return;
    const controller = new AbortController();
    const { briefs, head, complete } = read;
    const fail = (set: (s: { state: "error" } & RpcFailure) => void) => (e: unknown) => {
      if (!controller.signal.aborted) set({ state: "error", ...rpcFailure(e) });
    };
    if (briefs.length === 0) {
      setVerdicts({ state: "read", byBrief: new Map(), complete: true });
      setTeam({ state: "read", members: new Set(), complete: true });
      return () => controller.abort();
    }
    setVerdicts({ state: "reading" });
    setTeam({ state: "reading" });
    const from = briefs.reduce((lo, b) => (b.blockNumber < lo ? b.blockNumber : lo), briefs[0]!.blockNumber);
    decisionsFile.current ??= decisionsSnapshot().catch(() => null);
    readBriefVerdicts(client, { vault, from, head, signal: controller.signal, snapshot: decisionsFile.current })
      .then((r) => !controller.signal.aborted && setVerdicts({ state: "read", ...r }))
      .catch(fail(setVerdicts));
    (readTeam ?? traceTeamReader(client as ProofClient, deployments))(briefs, { head, complete, signal: controller.signal })
      .then((t) => !controller.signal.aborted && setTeam({ state: "read", ...t }))
      .catch(fail(setTeam));
    return () => controller.abort();
    // decisionsSnapshot is called once, on the first read of the verdicts: a new function does not fetch the file again.
  }, [read, client, vault, deployments, readTeam]);

  // The briefs a paymaster paid for, from their receipts, in a chunk loaded only while Maat's paymaster is set.
  const [sponsored, setSponsored] = useState<ReadonlySet<number> | undefined>(undefined);
  useEffect(() => {
    if (!sponsor || read.state !== "read" || read.briefs.length === 0) return;
    let live = true;
    import("@/lib/chain/sponsored")
      .then((m) => m.sponsoredBriefs(client, read.briefs))
      .then((ids) => live && setSponsored(ids), () => {});
    return () => {
      live = false;
    };
  }, [sponsor, read, client]);

  const briefs = read.state === "read" ? read.briefs : null;
  const journal = useJournal(briefs !== null, reloadKey, readAnswers);
  const sources: WeighingSources | null = briefs ? { briefs, hidden, journal: journalSource(journal, briefs), verdicts, team } : null;
  const counts = sources ? weighingCounts(sources) : null;
  const notice = briefs ? countNotice(team, briefs.length) : null;
  const verdictsFailed = verdicts.state === "error" || (verdicts.state === "read" && !verdicts.complete);
  // One way to read again, for every read that failed: the journal on its own, and Base from the Brief logs on, since
  // the verdicts and the team set are read for the briefs just read. A failed read shows as reading again at once, so
  // the press is seen.
  // Every Retry and "Read again" takes its own button away: the panel, the same element in every state, takes focus
  // first, so a keyboard is not left on <body> while Base is read again, nor when the read fails again.
  const panel = useRef<HTMLDivElement>(null);
  // Goes to the row a permalink names once it is in the feed, once for each time the address names it.
  const target = useFragmentBrief();
  const went = useRef(0);
  useEffect(() => {
    if (target.id === null || went.current === target.n) return;
    const row = document.getElementById(briefAnchor(target.id));
    if (row === null || row.getAttribute("data-brief-id") !== String(target.id)) return;
    went.current = target.n;
    row.scrollIntoView?.({ block: "start" });
    row.focus({ preventScroll: true });
  });
  // A permalink to a brief the complete feed does not show: hidden by the owner, or not on Base (yet).
  const targetMissing =
    target.id !== null && read.state === "read" && read.complete && !read.briefs.some((b) => b.id === target.id && !hidden.includes(b.id))
      ? hidden.includes(target.id) && read.briefs.some((b) => b.id === target.id)
        ? `Brief #${target.id} is hidden from the feed by the owner.`
        : `No brief #${target.id} in the feed yet.`
      : null;
  const retry = () => {
    panel.current?.focus({ preventScroll: true });
    if (journal.state === "error") journal.reload();
    if (!(read.state === "error" || (read.state === "read" && !read.complete) || verdictsFailed || team.state === "error")) return;
    setRead((r) => (r.state === "error" ? { state: "reading" } : r));
    if (verdictsFailed) setVerdicts({ state: "reading" });
    if (team.state === "error") setTeam({ state: "reading" });
    setAttempt((n) => n + 1);
  };
  const again = (
    <button type="button" onClick={retry} className="pill-line cursor-pointer bg-white">
      Read again
    </button>
  );
  // A failed verdicts read has its own card and Retry; a partial one, or a failed journal, takes "Read again" here.
  const sourceFailed = journal.state === "error" || (verdicts.state === "read" && !verdicts.complete);
  // When the team set and the verdicts both failed (a rate limit, most often), the count notice says both: one card.
  const verdictsInNotice = notice?.kind === "unread" && verdicts.state === "error";
  return (
    <div ref={panel} tabIndex={-1} className="flex flex-col gap-8 outline-none">
      {/* The plain count first (traction plan S7): outside wallets and briefs, live from the Brief logs, by /proof's rule. */}
      <OutsideHeader counts={counts} head={read.state === "read" ? read.head : null} failed={read.state === "error" || (read.state === "read" && !read.complete)} />
      {/* Why every counter below shows "—": said first, so a phone reads the reason before ten dashes. */}
      {read.state === "error" ? (
        <RpcErrorCard
          data-briefs-error=""
          title="The briefs could not be read from Base."
          note="No counter below has a number and no brief is shown."
          message={read.message}
          code={read.code}
          onRetry={retry}
        />
      ) : null}
      {notice ? <CountNotice notice={notice} counts={counts} onRetry={retry} verdictsUnread={verdictsInNotice} /> : <BriefCounters counts={counts} failed={read.state === "error" ? "not read" : read.state === "read" && !read.complete ? "incomplete" : false} />}
      {read.state === "reading" ? <p className="m-0 text-[15px] text-ink-2">Reading briefs from Base…</p> : null}
      {read.state === "read" && !read.complete ? (
        <p className="m-0 flex flex-wrap items-center gap-3 text-[15px] text-refuse">
          Some blocks could not be read, so briefs may be missing.
          {again}
        </p>
      ) : null}
      {sources ? (
        <div className="flex flex-col gap-1.5 text-[13px] leading-normal text-ink-2 empty:hidden">
          {read.state === "read" && read.fromSnapshot ? (
            <p data-briefs-snapshot="" className="m-0">
              Brief logs to block {formatCount(Number(read.fromSnapshot.to))} are from the committed Brief snapshot of block{" "}
              {formatCount(Number(read.fromSnapshot.block))}, which Base confirmed; the rest were read from Base.
            </p>
          ) : null}
          {journal.state === "error" ? <p className="m-0">The agent&apos;s answers could not be read from its journal: {journal.message}</p> : null}
          {journal.state === "read" && journal.failure ? (
            <p className="m-0">
              The agent&apos;s journal stops verifying at {journal.failure.file} line {journal.failure.line}, so Claude persuaded has no number.
            </p>
          ) : null}
          {verdicts.state === "read" && !verdicts.complete ? (
            <p className="m-0">Some of the vault&apos;s Decisions could not be read, so vault allowed and vault refused have no number.</p>
          ) : null}
          {sourceFailed && read.state === "read" && read.complete ? <p className="m-0 mt-1.5">{again}</p> : null}
        </div>
      ) : null}
      {verdicts.state === "error" && !verdictsInNotice ? (
        <RpcErrorCard
          data-verdicts-error=""
          title="The vault's Decisions could not be read from Base."
          note="No verdict is shown, and vault allowed and vault refused have no number."
          message={verdicts.message}
          code={verdicts.code}
          onRetry={retry}
        />
      ) : null}
      {targetMissing ? (
        <p data-target-missing="" className="m-0 text-[15px] text-ink-2">
          {targetMissing}
        </p>
      ) : null}
      {sources ? (
        <BriefFeed items={weighings(sources)} complete={read.state === "read" && read.complete} fresh={fresh} onPrinted={printed} mine={mine} target={target.id} sponsored={sponsored} />
      ) : null}
    </div>
  );
}
