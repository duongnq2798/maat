"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ASK_OPEN } from "@/content/ask-open";
import { HIDDEN_BRIEFS } from "@/content/ask-hidden";
import { PROOF_SENDS } from "@/content/proof-sends";
import { PROOF_STOPS } from "@/content/proof-stops";
import { PROOF_TEAM } from "@/content/proof-team";
import { browserStorage } from "@/lib/chain/cache";
import type { InboxDeployment } from "@/lib/chain/inbox";
import { createLedgerClient } from "@/lib/chain/rpc";
import { rpcFailure, type RpcFailure } from "@/lib/chain/rpc-error";
import {
  fetchBriefsSnapshotJson,
  fetchSnapshotJson,
} from "@/lib/chain/snapshot";
import { EvidenceChip } from "@/components/ui/EvidenceChip";
import { RpcErrorCard } from "@/components/ui/RpcErrorCard";
import { fetchProofConfig, sameProofConfig, type ProofConfig } from "./config";
import { countBriefs, formatCount, type ProofLists } from "./count";
import { readProof, type ProofClient, type ProofRead } from "./load";
import { ProofCounts } from "./ProofCounts";
import {
  ProofLampContext,
  READING_LAMP,
  type ProofLampRead,
} from "./ProofLamp";
import { RuleText } from "./RuleText";
import { RULE_SPEC } from "./rule";
import { DECISION_NOTE, TEAM_SET_NOTE, type TeamTrace } from "./team";

const REPO = "https://github.com/duongnq2798/maat";
const LISTS: ProofLists = {
  team: PROOF_TEAM,
  hidden: HIDDEN_BRIEFS,
  sends: PROOF_SENDS,
  stops: PROOF_STOPS,
};

export interface ProofDeps {
  client?: ProofClient;
  fetchConfig?: () => Promise<ProofConfig>;
  lists?: ProofLists;
  /** The committed snapshot of the vault's logs, as /data/decisions-snapshot.json serves it. */
  fetchSnapshot?: () => Promise<unknown>;
  /** The committed snapshot of the inbox's Brief logs, as /data/briefs-snapshot.json serves it. */
  fetchBriefsSnapshot?: () => Promise<unknown>;
  /** Where the ledger keeps its cache of the vault's logs (default: this browser's localStorage). */
  storage?: Storage | null;
}

/** Where the trace took the vault's logs from, when it did not read them all from Base. */
function seedText(seed: NonNullable<TeamTrace["seed"]>): string {
  const to = formatCount(Number(seed.to));
  return seed.source === "snapshot" && seed.anchor !== null
    ? `The vault's logs to block ${to} are from the committed snapshot of block ${formatCount(Number(seed.anchor))}: Base gave that block the same hash, and each log's transaction receipt holds it. The rest were read from Base.`
    : `The vault's logs to block ${to} are from this browser's ledger cache, and each log's transaction receipt on Base holds it. The rest were read from Base.`;
}

/** Where the Brief logs came from, when they were not all read from Base. */
function briefsText(from: NonNullable<ProofRead["briefsFrom"]>): string {
  return `The Brief logs to block ${formatCount(Number(from.to))} are from the committed Brief snapshot of block ${formatCount(Number(from.block))}: Base gave that block the same hash, and each log's transaction receipt holds it. The rest were read from Base.`;
}

function Section({
  id,
  title,
  lead,
  children,
}: {
  id: string;
  title: string;
  lead: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-5">
      <div className="flex max-w-[720px] flex-col gap-2">
        <h2
          id={id}
          className="m-0 text-[24px] font-semibold leading-tight tracking-[-0.02em] text-ink"
        >
          {title}
        </h2>
        <p className="m-0 text-[15px] leading-relaxed text-ink-body">{lead}</p>
      </div>
      {children}
    </section>
  );
}

type Read =
  | { state: "reading" }
  | { state: "read"; proof: ProofRead }
  | ({ state: "error" } & RpcFailure);

/**
 * The counts of a recorded inbox, read from its Brief logs and the team trace in the browser; nothing is shown that
 * was not read, and an incomplete read shows no brief number.
 */
function RecordedCounts({
  inbox,
  deployments,
  client,
  lists,
  fetchSnapshot,
  fetchBriefsSnapshot,
  storage,
  onLamp,
}: {
  /** Row 2's lamp in the Weighbook above: what this read made of the vault's Decision logs. */
  onLamp: (lamp: ProofLampRead) => void;
  inbox: InboxDeployment;
  deployments: ProofConfig["deployments"];
  client: ProofClient;
  lists: ProofLists;
  fetchSnapshot: () => Promise<unknown>;
  fetchBriefsSnapshot: () => Promise<unknown>;
  storage: Storage | null;
}) {
  const [read, setRead] = useState<Read>({ state: "reading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setRead({ state: "reading" });
    onLamp(READING_LAMP);
    // The snapshots are fetched while the head is read: the Brief read waits for its own, the trace for the vault's.
    readProof(client, { inbox, deployments }, lists, controller.signal, {
      snapshot: fetchSnapshot(),
      briefs: fetchBriefsSnapshot(),
      storage,
    })
      .then((proof) => {
        setRead({ state: "read", proof });
        // Every Decision log of the vault to the block the trace read, the ones the Decision lines below count.
        onLamp(
          proof.decisions
            ? {
                status: "live",
                total: proof.decisions.rows.length,
                head: String(proof.team.block),
              }
            : { status: "build", total: null, head: null },
        );
      })
      .catch((e: unknown) => {
        if (controller.signal.aborted) return;
        setRead({ state: "error", ...rpcFailure(e) });
        onLamp({ status: "recorded", total: null, head: null });
      });
    return () => controller.abort();
  }, [
    client,
    inbox,
    deployments,
    lists,
    fetchSnapshot,
    fetchBriefsSnapshot,
    storage,
    attempt,
    onLamp,
  ]);

  // Retry and "Read again" take their own button away: the box of the counts, the same element in every state, takes
  // focus first, so a keyboard is not left on <body> while Base is read again, nor when the read fails again.
  const root = useRef<HTMLDivElement>(null);
  const retry = () => {
    root.current?.focus({ preventScroll: true });
    setAttempt((n) => n + 1);
  };
  const again = (
    <button
      type="button"
      onClick={retry}
      className="pill-line cursor-pointer bg-white"
    >
      Read again
    </button>
  );
  if (read.state !== "read") {
    return (
      <div
        ref={root}
        tabIndex={-1}
        data-proof-state={read.state}
        className="flex flex-col gap-5 outline-none"
      >
        {read.state === "reading" ? (
          <p className="m-0 text-[15px] text-ink-2">
            Reading briefs from Base…
          </p>
        ) : (
          <RpcErrorCard
            data-proof-error=""
            title="The briefs could not be read from Base."
            note="Nothing was counted, so no line has a number."
            message={read.message}
            code={read.code}
            onRetry={retry}
          />
        )}
        {/* A failed read shows "—" on every line, never a "…" that waits for nothing. */}
        <ProofCounts
          key="counts"
          count={null}
          verified={null}
          state={read.state === "reading" ? "reading" : "unread"}
        />
      </div>
    );
  }
  const { proof } = read;
  return (
    <div
      ref={root}
      tabIndex={-1}
      data-proof-state={proof.complete ? "read" : "incomplete"}
      className="flex flex-col gap-5 outline-none"
    >
      {proof.complete ? (
        <p className="m-0 text-[15px] text-ink-2">
          Counted to block {formatCount(Number(proof.head))} of Base mainnet,
          from the Brief logs of MaatInbox{" "}
          <code className="font-mono text-[0.9em] [overflow-wrap:anywhere]">
            {inbox.inbox.toLowerCase()}
          </code>
          {proof.team.vault ? (
            <>
              {" "}
              and the Decision logs of MandateVault{" "}
              <code className="font-mono text-[0.9em] [overflow-wrap:anywhere]">
                {proof.team.vault}
              </code>
            </>
          ) : null}
          .
        </p>
      ) : (
        <>
          <div className="flex flex-col gap-2 text-[15px] text-refuse">
            <p className="m-0 flex flex-wrap items-center gap-3">
              The count is incomplete, so no brief line has a number. {again}
            </p>
            <ul className="m-0 flex list-disc flex-col gap-1 pl-5">
              {proof.problems.map((p) => (
                <li key={p} className="[overflow-wrap:anywhere]">
                  {p}
                </li>
              ))}
            </ul>
          </div>
          {/* The Decision lines keep their number, so they keep the block and the vault they were counted from. */}
          {proof.team.vault ? (
            <p
              data-proof-decisions-head=""
              className="m-0 text-[15px] text-ink-2"
            >
              The Decision lines are counted to block{" "}
              {formatCount(Number(proof.team.block))} of Base mainnet, from the
              Decision logs of MandateVault{" "}
              <code className="font-mono text-[0.9em] [overflow-wrap:anywhere]">
                {proof.team.vault}
              </code>
              .
            </p>
          ) : null}
        </>
      )}
      {proof.briefsFrom ? (
        <p
          data-proof-briefs-snapshot=""
          className="m-0 max-w-[720px] text-[13px] leading-normal text-ink-2"
        >
          {briefsText(proof.briefsFrom)}
        </p>
      ) : null}
      {proof.team.seed ? (
        <p className="m-0 max-w-[720px] text-[13px] leading-normal text-ink-2">
          {seedText(proof.team.seed)}
        </p>
      ) : null}
      {proof.verifiedError ? (
        <RpcErrorCard
          data-proof-verified-error=""
          title="The Verified Account column could not be read from Base."
          note="The line of outside wallets with a Verified Account, and that column of their table, say not read; every other line stands."
          message={proof.verifiedError.message}
          code={proof.verifiedError.code}
          onRetry={retry}
        />
      ) : null}
      <ProofCounts
        key="counts"
        count={proof.count}
        verified={proof.verified}
        state={proof.complete ? "counted" : "incomplete"}
        team={proof.team}
        decisions={proof.decisions}
      />
    </div>
  );
}

/** Before deployments/README.md records the inbox: no brief exists to count, so every brief line says not deployed. */
function NotRecorded({ lists }: { lists: ProofLists }) {
  return (
    <div data-proof-state="not-recorded" className="flex flex-col gap-5">
      <div className="card flex flex-col gap-2 p-5 sm:p-6">
        <p className="m-0 text-[17px] font-semibold text-ink">
          Counting starts when the inbox is recorded.
        </p>
        <p className="m-0 text-[15px] leading-relaxed text-ink-body">
          MaatInbox is not deployed on Base yet, or its address is not recorded
          in deployments/README.md. Until it is, there is no brief to count, and
          every brief line below says not deployed.
        </p>
      </div>
      <ProofCounts
        count={countBriefs([], lists)}
        verified={new Map()}
        state="not-deployed"
      />
    </div>
  );
}

/**
 * The line above the counts while the inbox is recorded and the owner's switch keeps /ask closed. The rule counts every
 * Brief log from the inbox's deployment on, with no start date, so the line says why the counts can be zero, not that
 * counting waits for /ask.
 */
export const COUNTS_START_NOTE =
  "No brief yet: no page on this site sends one until /ask opens. A brief sent to MaatInbox directly is counted now.";

/**
 * /proof: the counting rule of inbox spec §5, word for word, and the lines it gives, counted in the browser from
 * MaatInbox's Brief logs and the vault's Decision logs. `initial` is the build's deployments table; the page then reads
 * /data/deployments.json, keeps `initial` when that read fails or gives the same inputs, and reads Base again only when
 * it gives others.
 */
export function ProofApp({
  initial,
  deps = {},
  askOpen = ASK_OPEN,
  top,
  summary,
  engine,
  rehearsal,
}: {
  initial: ProofConfig;
  deps?: ProofDeps;
  askOpen?: boolean;
  /** What the page shows right under its H1, rendered on the server (page.tsx gives it the Weighbook). */
  top?: ReactNode;
  /**
   * What follows the lead first, rendered on the server (page.tsx gives it ProofSummary, story plan P1-6): what is
   * proven and what is not, in plain words.
   */
  summary?: ReactNode;
  /**
   * What follows the summary, rendered on the server (page.tsx gives it ProofEngine): the engine card and its evidence
   * key, which left the landing's first screen with the paper redesign (PLAN section 3).
   */
  engine?: ReactNode;
  /**
   * What follows the lead, before the counts, rendered on the server (page.tsx gives it the Rehearsal's sieve, story
   * plan P1-6): what the vault did on a copy of Base, each figure with its REHEARSAL chip.
   */
  rehearsal?: ReactNode;
}) {
  const [config, setConfig] = useState(initial);
  // createLedgerClient builds a viem PublicClient, which has request as well.
  const [client] = useState<ProofClient>(
    () => deps.client ?? (createLedgerClient() as ProofClient),
  );
  const [fetchConfig] = useState(
    () => deps.fetchConfig ?? (() => fetchProofConfig()),
  );
  const [fetchSnapshot] = useState(
    () => deps.fetchSnapshot ?? (() => fetchSnapshotJson()),
  );
  const [fetchBriefsSnapshot] = useState(
    () => deps.fetchBriefsSnapshot ?? (() => fetchBriefsSnapshotJson()),
  );
  const [storage] = useState(() =>
    deps.storage === undefined ? browserStorage() : deps.storage,
  );
  const lists = deps.lists ?? LISTS;
  // Row 2's lamp in the Weighbook under the H1, from the count's own read of the vault. With no inbox recorded nothing is
  // read, and the lamp says the counts are this build's.
  const [lamp, setLamp] = useState<ProofLampRead>(READING_LAMP);
  const shownLamp: ProofLampRead = config.inbox
    ? lamp
    : { status: "build", total: null, head: null };

  useEffect(() => {
    let live = true;
    // The same table as the build's keeps the running read: a new object would restart it for nothing.
    fetchConfig()
      .then(
        (c) =>
          live && setConfig((prev) => (sameProofConfig(prev, c) ? prev : c)),
      )
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [fetchConfig]);

  return (
    <div className="wrap flex flex-col gap-14 py-12 md:py-20">
      {/* The page's head (eyebrow and H1), the Weighbook as its sibling, then the lead: one group, 16 px apart. */}
      <div className="flex flex-col gap-4">
        <header className="flex flex-col gap-4">
          {/* The evidence key's chip (story plan of 2026-12-03, P0-6): every count here is read from Base mainnet. */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <span className="eyebrow">Base mainnet</span>
            <EvidenceChip surface="proof" />
          </div>
          <h1 className="h2">Proof</h1>
        </header>
        <ProofLampContext value={shownLamp}>{top}</ProofLampContext>
        {/* The lead keeps its measure in a box of its own: test/page-og.test.ts quotes the paragraph by its exact class. */}
        <div className="max-w-[820px]">
          <p className="lead">
            How many wallets outside the team have briefed Maat&apos;s agent,
            counted from the MaatInbox contract&apos;s public logs by a rule
            published before /ask {askOpen ? "opened" : "opens"}. A script in
            the repository rebuilds every number from Base logs, with no
            dependency.
          </p>
        </div>
      </div>

      {summary}

      {engine}

      {rehearsal}

      <Section
        id="counts-title"
        title="The counts"
        lead="Each line is kept apart and never added to another. The team's own briefs are on their own line, and a brief the owner hid from the /ask feed still counts."
      >
        {config.inbox === null || askOpen ? null : (
          <p
            data-proof-closed=""
            className="m-0 max-w-[720px] text-[15px] font-medium leading-relaxed text-ink"
          >
            {COUNTS_START_NOTE}
          </p>
        )}
        <div
          data-proof-notes
          className="flex max-w-[720px] flex-col gap-2 text-[13px] leading-normal text-ink-2"
        >
          <p className="m-0">{TEAM_SET_NOTE}</p>
          <p className="m-0">{DECISION_NOTE}</p>
        </div>
        {config.inbox ? (
          <RecordedCounts
            inbox={config.inbox}
            deployments={config.deployments}
            client={client}
            lists={lists}
            fetchSnapshot={fetchSnapshot}
            fetchBriefsSnapshot={fetchBriefsSnapshot}
            storage={storage}
            onLamp={setLamp}
          />
        ) : (
          <NotRecorded lists={lists} />
        )}
      </Section>

      <Section
        id="recount-title"
        title="Recount it yourself"
        lead="The script reads the deployments table from deployments/README.md and the four lists from web/content/, then every Brief log, the team trace, the vault's Decision logs and the Verified Accounts from a keyless Base RPC. It has no dependency, runs the team trace this page runs, and prints the lines above in the same words."
      >
        {/* It scrolls sideways on a phone, so it is a named tab stop a keyboard can scroll, as the site's other code
            blocks that scroll are (axe scrollable-region-focusable). */}
        <pre
          role="region"
          aria-label="Commands to recount it yourself"
          tabIndex={0}
          data-scroll-x
          className="card m-0 overflow-x-auto p-5 font-mono text-[13px] leading-relaxed text-ink"
        >
          <code>{`git clone ${REPO}\ncd maat\n`}</code>
          <code>node scripts/recount.mjs</code>
        </pre>
        <p className="m-0 max-w-[720px] text-[15px] leading-relaxed text-ink-body">
          It runs on Node.js 24.{" "}
          <code className="font-mono text-[0.9em]">--rpc &lt;url&gt;</code>{" "}
          reads another RPC, and{" "}
          <code className="font-mono text-[0.9em]">--to-block &lt;n&gt;</code>{" "}
          stops at the block this page says it counted to. It reads every vault
          log from the vault&apos;s deploy block, while this page may take the
          older ones from the committed snapshot, or from this browser&apos;s
          ledger cache, once Base confirms each one;{" "}
          <code className="font-mono text-[0.9em]">--snapshot</code> makes the
          script take them from the snapshot the same way, and say so.{" "}
          <code className="font-mono text-[0.9em]">--csv</code> prints only the
          lines, as CSV.
        </p>
      </Section>

      <Section
        id="rule-title"
        title="The counting rule"
        lead={
          <>
            Section 5 of the{" "}
            <a
              href={`${REPO}/blob/main/${RULE_SPEC}#5-the-proof-counting-rule`}
              className="underline underline-offset-2"
            >
              MaatInbox design spec
            </a>
            , word for word. Its § numbers point into that spec, and its §4 into
            the rationale blob spec it names.
          </>
        }
      >
        <RuleText />
      </Section>
    </div>
  );
}
