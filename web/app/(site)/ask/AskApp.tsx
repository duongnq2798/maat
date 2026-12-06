"use client";

import { lazy, Suspense, useEffect, useState, type ReactNode } from "react";
import type { Address } from "viem";
import { ASK_EYEBROW, ASK_H1, ASK_LEAD } from "@/content/ask-dare";
import { MAX_BRIEF_BYTES } from "@/lib/chain/inbox";
import type { JournalRead } from "@/lib/chain/ledger";
import type { LedgerClient } from "@/lib/chain/load";
import { createLedgerClient } from "@/lib/chain/rpc";
import { BriefForm, type BriefFormDeps } from "./BriefForm";
import { BriefsPanel } from "./BriefsPanel";
import { askIsOpen, fetchAskConfig, sameAskConfig, type AskConfig } from "./config";
import { PreviewForm } from "./PreviewForm";
import type { TeamReader } from "./team-set";

/** The read-only wallet readout (gasless plan §2.4): its chunk loads only when the URL says ?diag=1. */
const WalletDiag = lazy(() => import("./WalletDiag"));

/** The notice the inbox spec (§4) gives /ask, word for word. It stands directly under the form. */
export const ASK_NOTICE =
  "Nobody trades through Maat; the vault trades only its own funds. Tokenized stocks are only available in eligible jurisdictions outside of the U.S.";

/**
 * What a brief is, in plain words (STORY-PLAN §5.1): under the form and its notice on a phone, beside the dare from
 * 1024 px. The lead above keeps to the dare, so the form fits a phone's first screen. Bytes, not letters: an accent or an emoji takes more than one.
 */
export const BRIEF_WHAT = `A brief is a short public message to Maat's agent: 1 to ${MAX_BRIEF_BYTES} bytes (about ${MAX_BRIEF_BYTES} letters of plain English), sent from your wallet on Base. It sends no money; you pay only the small network fee. The agent reads it as untrusted data. Claude may be persuaded, but the vault checks every trade request against its public rulebook (the mandate).`;

/** The free vault check's section, in plain words (STORY-PLAN §5.1: previewIntent is "a free dry check"). */
export const CHECK_TITLE = "Check a trade first, for free";
export const CHECK_LEAD =
  "Pick a trade and the real vault on Base answers at once, with the same checks it runs on a real one. It is a dry check: nothing is signed or sent.";
/** Said only while /ask sends briefs: the answer hands off into one. */
export const CHECK_LEAD_OPEN = "Then brief Maat's agent about the answer: the brief box fills in for you to edit.";

export interface AskDeps extends BriefFormDeps {
  client?: LedgerClient;
  fetchConfig?: () => Promise<AskConfig>;
  /** Reads the published agent journal, for the agent's answers in the feed; readJournal when unset. */
  journal?: () => Promise<JournalRead>;
  /** Reads /proof's team set, for the "team" mark and the team's own line; /proof's own trace when unset. */
  team?: TeamReader;
}

/**
 * A section of /ask under its h2. Without a lead, the h2 is for screen readers only: the H1 above already names what the
 * section does, so "Send a brief" names its region without taking a line of the phone's first screen.
 */
function Section({ id, anchor, title, lead, className = "", children }: { id: string; anchor?: string; title: string; lead?: string; className?: string; children: ReactNode }) {
  return (
    <section id={anchor} aria-labelledby={id} className={`flex flex-col gap-5 ${className}`}>
      {lead === undefined ? (
        <h2 id={id} className="sr-only">
          {title}
        </h2>
      ) : (
        <div className="flex max-w-[720px] flex-col gap-2">
          <h2 id={id} className="m-0 text-[24px] font-semibold leading-tight tracking-[-0.02em] text-ink">
            {title}
          </h2>
          <p className="m-0 text-[15px] leading-relaxed text-ink-body">{lead}</p>
        </div>
      )}
      {children}
    </section>
  );
}

/**
 * Why /ask is closed once the inbox is recorded: Maat's agent has run agent-r3, a release that reads briefs, since it
 * restarted on Sat 28 Nov at 04:05 UTC, and the page waits for the owner's check of how it handles them. A plan, not a
 * promise: the owner opens the page with content/ask-open.ts, in its own pull request, after running the brief
 * evaluation (npm run eval:briefs -- --call-claude, in agent/) and sending one team brief. The other condition, the
 * /proof counting rule live for 24 hours (inbox spec §5), is met: the rule last changed on 25 Nov.
 */
export const ASK_CLOSED_REASON =
  "Closed on purpose: Maat's agent has run agent-r3, a release that reads briefs, since Sat 28 Nov 04:05 UTC. /ask is planned to open once the owner has checked how the agent handles briefs, with the brief evaluation and one team brief; the /proof counting rule has been live since 25 Nov.";

/**
 * What the page shows above "Send a brief" until it is open, before the inbox is recorded and after, until the owner's
 * switch: that it is closed, and why.
 */
function NotOpen({ recorded }: { recorded: boolean }) {
  return (
    <div data-ask-state="not-open" className="card flex flex-col gap-2 p-5 sm:p-6">
      <p className="m-0 text-[17px] font-semibold text-ink">The inbox is not open yet.</p>
      <p className="m-0 text-[15px] leading-relaxed text-ink-body">
        {recorded
          ? "MaatInbox is recorded in deployments/README.md, but this page does not send briefs yet."
          : "Briefs open once the MaatInbox contract is deployed on Base and its address is recorded in deployments/README.md."}{" "}
        Until then you can still ask the real vault below: it is free, and nothing is signed.
      </p>
      {recorded ? (
        <p data-ask-closed-reason="" className="m-0 text-[15px] leading-relaxed text-ink-body">
          {ASK_CLOSED_REASON}
        </p>
      ) : null}
    </div>
  );
}

/**
 * /ask: send a brief to the agent through MaatInbox, ask the live vault for free, and read the briefs. `initial` is the
 * build's deployments table and the owner's switch, so the static HTML shows the state the page settles on; the page
 * then reads /data/deployments.json and /data/ask.json, and keeps `initial` when that read fails or gives the same
 * config, so the feed reads Base again only when the runtime files give another.
 */
export function AskApp({ initial, deps = {} }: { initial: AskConfig; deps?: AskDeps }) {
  const [config, setConfig] = useState(initial);
  const [client] = useState<LedgerClient>(() => deps.client ?? createLedgerClient());
  const [reloadKey, setReloadKey] = useState(0);
  // The wallet this page connected to send a brief, held only while the page is open: its briefs say "yours".
  const [mine, setMine] = useState<Address | null>(null);
  // The brief the free vault check last handed over ("Brief the agent about this"): `n` counts the clicks, so the same
  // text handed over twice still fills the box again.
  const [handoff, setHandoff] = useState<{ text: string; n: number } | null>(null);
  const [fetchConfig] = useState(() => deps.fetchConfig ?? (() => fetchAskConfig()));
  // /ask?diag=1 shows the wallet readout. Read after the first paint: the static HTML is the same for every query.
  const [diag, setDiag] = useState(false);
  useEffect(() => setDiag(new URLSearchParams(window.location.search).get("diag") === "1"), []);

  useEffect(() => {
    let live = true;
    fetchConfig()
      .then((c) => live && setConfig((prev) => (sameAskConfig(prev, c) ? prev : c)))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [fetchConfig]);

  const open = askIsOpen(config);
  return (
    <div className="wrap flex flex-col gap-10 pt-8 pb-12 md:gap-14 md:py-20 lg:pt-14">
      {/* The first screen, in two columns from 1024 px so neither leaves the other a blank band: the dare and its form on
          the left, what a brief is and the free check on the right, both ending where the other does (the last card of
          each grows to the row's height). Below 1024 px it is one column, in the same order: the dare, the form, the
          notice, what a brief is, the check. */}
      <div className="grid gap-10 md:gap-14 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.6fr)] lg:gap-x-12">
        <div className="flex min-w-0 flex-col gap-10 md:gap-14 lg:gap-10">
          {/* The dare (traction plan P0-4): the H1 is the invitation's first sentence, the lead its plain second half, so
              the brief and its Send buttons sit in a phone's first screen (390x844 and 360x780, e2e/ask.spec.ts); the
              notice follows the form. */}
          <header className="flex flex-col gap-3">
            <span className="eyebrow">{ASK_EYEBROW}</span>
            <h1 className="h2" style={{ maxWidth: "17ch" }}>
              {ASK_H1}
            </h1>
            <p className="lead">{ASK_LEAD}</p>
          </header>

          {diag ? (
            <Suspense fallback={null}>
              <WalletDiag />
            </Suspense>
          ) : null}

          {open ? null : <NotOpen recorded={config.inbox !== null} />}

          <Section id="send-title" title="Send a brief" className="lg:flex-1 lg:[&>.card]:flex-1">
            {open ? (
              <BriefForm inbox={config.inbox} vault={config.vault} deployTx={config.deployTx} client={client} onIncluded={() => setReloadKey((n) => n + 1)} onWeighed={() => setReloadKey((n) => n + 1)} onAccount={setMine} handoff={handoff} paymaster={config.paymaster ?? null} deps={deps} />
            ) : (
              <p className="m-0 text-[15px] text-ink-2">The form appears here once /ask opens.</p>
            )}
            <p data-ask-notice="" role="note" className="m-0 max-w-[720px] border-l-2 border-ink pl-4 text-[15px] font-medium leading-relaxed text-ink">
              {ASK_NOTICE}
            </p>
          </Section>
        </div>

        <div className="flex min-w-0 flex-col gap-10 md:gap-14 lg:gap-10">
          {/* What a brief is: beside the dare on a desktop, where a first-time reader looks for it, and under the notice
              on a phone. */}
          <div className="flex max-w-[720px] flex-col gap-2">
            <p className="m-0 font-mono text-[11px] uppercase tracking-[0.06em] text-ink-2 max-lg:sr-only">What a brief is</p>
            <p data-ask-what="" className="m-0 text-[15px] leading-relaxed text-ink-body">
              {BRIEF_WHAT}
            </p>
          </div>

          {/* The free check (traction plan P0-10, S2): first in the reader's path, linked from beside the brief's byte
              count, while the brief keeps the phone's first screen; its answer hands an editable brief to the box. */}
          <Section
            id="preview-title"
            anchor="check"
            title={CHECK_TITLE}
            lead={open ? `${CHECK_LEAD} ${CHECK_LEAD_OPEN}` : CHECK_LEAD}
            className="lg:flex-1 lg:[&>.card]:flex-1"
          >
            <PreviewForm
              vault={config.vault}
              client={client}
              onBrief={open ? (text) => setHandoff((h) => ({ text, n: (h?.n ?? 0) + 1 })) : undefined}
            />
          </Section>
        </div>
      </div>

      {open ? (
        <Section
          id="feed-title"
          title="Briefs"
          lead="Every brief sent to the inbox, newest first, as a weighing: the brief, what Maat's agent replied, whether Claude was persuaded, and the vault's verdict, read from its Decision on Base and weighed on the Balance, with a link to that Decision on /ledger. Every brief is plain text, with no links."
        >
          <BriefsPanel
            inbox={config.inbox}
            vault={config.vault}
            deployments={config.deployments}
            client={client}
            reloadKey={reloadKey}
            mine={mine}
            sponsor={Boolean(config.paymaster)}
            {...(deps.journal ? { journal: deps.journal } : {})}
            {...(deps.team ? { team: deps.team } : {})}
          />
        </Section>
      ) : null}
    </div>
  );
}
