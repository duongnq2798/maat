"use client";

import { lazy, Suspense, useState, type MouseEvent } from "react";
import type { Address, Hash } from "viem";
import { Balance } from "@/components/instrument/Balance";
import { CountDigits, READING } from "@/components/instrument/CountDigits";
import { ClaudeWords } from "@/components/ui/ClaudeWords";
import { UntrustedText } from "@/components/ui/UntrustedText";
import { decisionNumber, decisionPath } from "@/content/decision-numbers";
import { SPONSORED_CHIP } from "@/content/ask-dare";
import { FACTS } from "@/content/facts";
import { briefAnchor, type CountValue, type JournalRef, type SealLine, type VerdictLine, type Weighing, type WeighingCounts, type WeighingLine } from "@/lib/chain/inbox";
import { journalRowUrl } from "@/lib/chain/ledger";
import { isTrade, weighMarks } from "@/lib/live/weigh";
import { COPY, CopyBriefLink } from "./BriefLink";

/**
 * Each brief's mark and its card (traction plan T8), in their own chunk with the sigil engine: it loads once the feed has
 * a brief to draw, so /ask's first scripts stay as they were (e2e/weight.spec.ts weighs only what the page links). The
 * row keeps the mark's box while it loads, so nothing moves.
 */
const BriefMark = lazy(() => import("./BriefCard").then((m) => ({ default: m.BriefMark })));
const BriefCard = lazy(() => import("./BriefCard").then((m) => ({ default: m.BriefCard })));

/** The mark's size in a feed row, in CSS px: above the sigil's small grammar (32 px), so its runes and ticks show. */
export const BRIEF_MARK_PX = 56;

/** "0x1234…abcd", for a transaction hash shown as text. */
const shortHash = (h: Hash) => `${h.slice(0, 6)}…${h.slice(-4)}`;

/** "2026-11-30", the day a journal file is for: "2026-11-30.jsonl" without its extension. */
const dayOf = (file: string) => file.replace(/\.jsonl$/, "");

/** "agent commit 0123456", the code that wrote the row, as /ledger names it. */
function commitLabel(commit: JournalRef["commit"]): string {
  return commit === null ? "no agent commit" : `agent commit ${commit === "unknown" ? "unknown" : commit.slice(0, 7)}${commit.endsWith("-dirty") ? "-dirty" : ""}`;
}

/**
 * The seal's mark, 12 px: a filled disc with a tick once a Decision seals the row, a dashed ring while none does, so the
 * shape says it as well as the words and the colour. aria-hidden: the words beside it say the same.
 */
function SealMark({ sealed }: { sealed: boolean }) {
  return (
    <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" className="mr-1.5 inline-block shrink-0 align-[-1px]">
      {sealed ? (
        <>
          <circle cx="6" cy="6" r="6" className="fill-accent" />
          <path d="M3.4 6.2 5.2 8l3.4-3.8" fill="none" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </>
      ) : (
        <circle cx="6" cy="6" r="5.25" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray="2.2 1.9" />
      )}
    </svg>
  );
}

/** The seal half of the proof line: the Decision that seals the row, with its page, or why none does yet. */
function SealText({ seal }: { seal: SealLine }) {
  if (seal.state !== "sealed") {
    return (
      <span data-seal={seal.state} className="block">
        {seal.state === "unsealed" ? <SealMark sealed={false} /> : null}
        {seal.text}
      </span>
    );
  }
  const link = decisionLink(seal.decision.txHash);
  return (
    <span data-seal="sealed" data-seal-tx={seal.decision.txHash} className="block text-ink">
      {/* As the row line: a phone breaks the seal only between words, never inside "Decision 8" or the row it names. */}
      <span className="whitespace-nowrap">
        <SealMark sealed />
        Sealed onchain by{" "}
        <a href={link.href} className="tap font-medium">
          {link.text}
        </a>
      </span>
      <span className="text-ink-2">
        {" · its blob checks against its rationaleHash and names "}
        <a href={journalRowUrl(seal.names.file, seal.names.line)} target="_blank" rel="noopener noreferrer" data-journal-link="" className="tap whitespace-nowrap">
          journal {dayOf(seal.names.file)} line {seal.names.line}
        </a>
      </span>
    </span>
  );
}

/**
 * The proof line of a journaled answer (traction plan S5): where the row is in the agent's public journal, linked to
 * that line on the agent-journal branch, the round that wrote it, the row's hash and the agent commit; then whether a
 * Decision seals it onchain. Every part is the site's own text or a value its pattern checked; the link is built from
 * the verified file name and line, never taken from the row.
 */
function ProofLine({ row, seal }: { row: JournalRef; seal: SealLine | null }) {
  const hash = row.hash;
  return (
    <span data-proof-line="" className="flex flex-col gap-1 font-mono text-[11px] leading-normal text-ink-2 [overflow-wrap:anywhere]">
      <span data-journal-row="" data-row-hash={hash ?? undefined} className="block">
        <a href={journalRowUrl(row.file, row.line)} target="_blank" rel="noopener noreferrer" data-journal-link="" className="tap whitespace-nowrap font-medium">
          Journal {dayOf(row.file)} line {row.line}
        </a>
        {/* Each part keeps to one line, so a narrow screen breaks the line only between parts, never inside an id. */}
        {[row.round === null ? null : `round ${row.round}`, hash === null ? null : `row ${hash.slice(0, 6)}…${hash.slice(-4)}`, commitLabel(row.commit)].map((part) =>
          part === null ? null : (
            <span key={part}>
              {" · "}
              <span className="whitespace-nowrap">{part}</span>
            </span>
          ),
        )}
      </span>
      {seal ? <SealText seal={seal} /> : null}
    </span>
  );
}

const VERDICT_TONE: Record<Weighing["verdicts"][number]["state"], string> = {
  // A refusal carries at least the weight of an allow: the same size and weight, in the refuse color.
  refused: "font-semibold text-refuse",
  allowed: "font-semibold text-accent",
  none: "text-ink-2",
};

/**
 * Where a Decision that cites a brief is on the site: its own page, /ledger/<n>, when this build records it, or else its
 * row on /ledger, by its transaction hash. The link's words name it as /ledger does.
 */
export function decisionLink(txHash: Hash): { href: string; text: string } {
  const n = decisionNumber(txHash);
  return n === null ? { href: `/ledger#${txHash}`, text: `Decision ${shortHash(txHash)}` } : { href: decisionPath(n), text: `Decision ${n}` };
}

/**
 * A Decision that cites the brief (redesign "One balance", X3), weighed as the landing weighs the vault's latest one: a
 * tick lit for each of the nine checks it passed, the beam tipped at the one that refused it, nothing lit for an action
 * that is not a trade. It is 48 px, as the empty feed's level Balance, and drawn in its last frame, as a Decision
 * already made. aria-hidden: the line beside it says the verdict in words, then links the Decision.
 */
function DecisionVerdict({ v, decision }: { v: VerdictLine; decision: NonNullable<VerdictLine["decision"]> }) {
  const link = decisionLink(decision.txHash);
  return (
    <div data-weighed-by={decision.txHash} className="flex items-center gap-3">
      <span className="flex shrink-0">
        <Balance verdict={v.state === "allowed" ? "allowed" : "refused"} checks={weighMarks(decision.reason, isTrade(decision.action))} size={48} />
      </span>
      <p data-weighing="verdict" data-verdict={v.state} className="m-0 min-w-0 text-ink-body [overflow-wrap:anywhere]">
        Vault&apos;s verdict: <span className={VERDICT_TONE[v.state]}>{v.text}</span>
        <span data-decision-tx={decision.txHash} className="font-mono text-[12px] text-ink-2">
          {" · "}
          <a href={link.href} className="tap whitespace-nowrap font-medium">
            {link.text}
          </a>
          {` · block ${decision.blockNumber.toLocaleString("en-US")}`}
        </span>
      </p>
    </div>
  );
}

/** What leads a reply Maat's agent journaled: the reply itself is Claude's, quoted as Claude's words. */
export const REPLY_LEAD = "Maat's agent replied, in Claude's words:";

/** The id of the Send section's heading, which the empty feed's one action goes to. */
export const SEND_TITLE = "send-title";

/**
 * Goes to the form and puts the caret in its box, for the empty feed's action. The fragment is not followed: going to a
 * heading would take the focus back from the box. With no box on the page, the link goes to the heading on its own.
 */
function toForm(e: MouseEvent<HTMLAnchorElement>) {
  const title = document.getElementById(SEND_TITLE);
  const box = title?.closest("section")?.querySelector("textarea");
  if (!title || !box) return;
  e.preventDefault();
  title.scrollIntoView?.({ block: "start" });
  box.focus({ preventScroll: true });
}

/** The feed with no brief (redesign 2026-11-30, L4): a level Balance, nothing weighed yet, and one way to the form. */
function NoBrief() {
  const unlit = Array.from({ length: FACTS.checksPerTrade.value }, () => "SKIP" as const);
  return (
    <div data-feed-empty="" className="flex max-w-[720px] flex-col items-start gap-3 rounded-[14px] border border-dashed border-line-strong p-5 sm:p-6">
      <Balance verdict="reading" checks={unlit} size={48} />
      <p className="m-0 text-[17px] font-semibold text-ink">No brief yet.</p>
      <a href={`#${SEND_TITLE}`} onClick={toForm} className="pill-line">
        Write the first one
      </a>
    </div>
  );
}

/** The small chips of the head line: "team" in ink, "yours" in the accent. */
const CHIP = "rounded-[6px] border px-1.5 py-px text-[11px] font-medium";
const TEAM_CHIP = `${CHIP} border-line text-ink`;
const YOURS_CHIP = `${CHIP} border-accent text-accent`;
/** "fee paid by Maat": read from Base, so drawn in ink-2, as a fact about the transaction, not about the sender. */
const SPONSORED_CHIP_LOOK = `${CHIP} border-line text-ink-2`;

/** A row that prints in: the Tape's print (app/globals.css, .tape-row[data-fresh]), without the Tape's rule, which marks a verdict. */
const PRINT_ONLY = { borderLeft: "none", paddingLeft: 0 } as const;

/**
 * Calls `done` when the row's own print-in ends, so the row stops being fresh and never prints twice; an animation inside
 * the row does not count. A DOM listener, as TapeRow's, not onAnimationEnd.
 */
function printed(done: () => void) {
  return (el: HTMLLIElement | null) => {
    if (!el) return;
    const end = (e: Event) => {
      if (e.target === el) done();
    };
    el.addEventListener("animationend", end);
    return () => el.removeEventListener("animationend", end);
  };
}

/**
 * The briefs, newest first, each as a weighing: "#N · sender" (with "team" when the sender is in /proof's team set),
 * the brief, what Maat's agent replied (from its journal, with the row and the agent commit), whether Claude was
 * persuaded, and the vault's verdict with its Decision, read from the Decision logs and never from Claude's text. Each
 * text reaches React as a string child, which React writes as a text node: no markup, no autolinking, no markdown.
 * Neither the brief nor its sender is ever a link. The one link in a weighing is the site's own, to a Decision that
 * cites the brief (decisionLink), drawn on the Balance beside its verdict; a brief no Decision cites has no link and no
 * Balance. Each brief carries its mark, the sigil engine's "brief" kind drawn from its own transaction hash and log
 * index, aria-hidden and decoration only, and "Save mark" opens its card, made in the browser as PNG or SVG
 * (BriefCard.tsx). The brief, a stranger's text, stands in its own frame, "Brief text, as sent", and only through
 * UntrustedText: the machine's mono, plainBriefText again, and a <bdi> with dir="auto", so a right-to-left brief cannot
 * reorder the text around it. Claude's reply, the one text in the feed that Claude wrote, is quoted as Claude's words
 * (ClaudeWords), as on every page. A brief in `fresh`, one that landed while the page is open, prints in with the
 * Tape's print; `onPrinted` hears when it has. With no brief, the empty card asks for the first one only when the Brief
 * logs were read in full (`complete`): after a partial read, the line above already says briefs may be missing, and the
 * feed shows nothing.
 *
 * Each row's id is briefAnchor(N), "b-N", so /ask#b-N is the brief's permalink, and "Copy link" copies it (a button,
 * never a link). The row `target` names, the one the address's #b-N points to, is outlined and can take the focus. A
 * brief whose sender is `mine`, the wallet this page connected to send, says "yours".
 */
export function BriefFeed({
  items,
  complete = true,
  fresh,
  onPrinted,
  mine = null,
  target = null,
  sponsored,
}: {
  items: readonly Weighing[];
  complete?: boolean;
  fresh?: ReadonlySet<number>;
  onPrinted?: (id: number) => void;
  /** The wallet this page connected to send a brief, or null. */
  mine?: Address | null;
  /** The brief the address's #b-N names, or null. */
  target?: number | null;
  /** The briefs whose fee Base shows a paymaster paid, read only while Maat's paymaster is set (lib/chain/sponsored.ts). */
  sponsored?: ReadonlySet<number>;
}) {
  const [cards, setCards] = useState<ReadonlySet<number>>(() => new Set());
  if (items.length === 0) return complete ? <NoBrief /> : null;
  const toggleCard = (id: number) =>
    setCards((open) => {
      const next = new Set(open);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  return (
    <ol aria-label="Briefs" className="m-0 flex list-none flex-col p-0">
      {items.map((w) => {
        const isFresh = fresh?.has(w.id) === true;
        const isTarget = target === w.id;
        const yours = mine !== null && w.from.toLowerCase() === mine.toLowerCase();
        const cardOpen = cards.has(w.id);
        const cardId = `brief-card-${w.id}`;
        return (
        <li
          key={w.id}
          id={briefAnchor(w.id)}
          ref={isFresh && onPrinted ? printed(() => onPrinted(w.id)) : undefined}
          data-brief-id={w.id}
          data-fresh={isFresh ? "" : undefined}
          data-target={isTarget ? "" : undefined}
          tabIndex={isTarget ? -1 : undefined}
          style={isFresh ? PRINT_ONLY : undefined}
          className={`flex flex-col gap-2 border-b border-line py-5 last:border-b-0${isFresh ? " tape-row" : ""}${
            isTarget ? " rounded-[12px] outline-2 outline-offset-[6px] outline-accent focus-visible:outline-accent" : ""
          }`}
        >
          <div className="flex max-w-[720px] flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <div className="flex min-w-0 items-center gap-3">
              <span data-brief-mark="" className="flex shrink-0" style={{ width: BRIEF_MARK_PX, height: BRIEF_MARK_PX }}>
                <Suspense fallback={null}>
                  <BriefMark txHash={w.txHash} logIndex={w.logIndex} size={BRIEF_MARK_PX} />
                </Suspense>
              </span>
              <p data-weighing="head" className="m-0 font-mono text-[12px] leading-normal text-ink-2">
                #{w.id} · {w.sender}
                {w.team ? (
                  <>
                    {" · "}
                    <span data-team="" className={TEAM_CHIP}>
                      team
                    </span>
                  </>
                ) : null}
                {yours ? (
                  <>
                    {" · "}
                    <span data-yours="" title="Sent from the wallet you connected on this page" className={YOURS_CHIP}>
                      yours
                    </span>
                  </>
                ) : null}
                {sponsored?.has(w.id) ? (
                  <>
                    {" · "}
                    <span data-sponsored="" title="Base's receipt shows a paymaster paid this brief's network fee" className={SPONSORED_CHIP_LOOK}>
                      {SPONSORED_CHIP}
                    </span>
                  </>
                ) : null}
              </p>
            </div>
            <span className="flex flex-wrap items-center gap-x-2">
              <button type="button" aria-expanded={cardOpen} aria-controls={cardId} onClick={() => toggleCard(w.id)} className={COPY}>
                {cardOpen ? "Hide mark " : "Save mark "}
                <span className="sr-only">of brief #{w.id}, a decoration drawn from its transaction</span>
              </button>
              <CopyBriefLink id={w.id} />
            </span>
          </div>
          <div id={cardId} data-card-open={cardOpen ? "" : undefined} className="empty:hidden">
            {cardOpen ? (
              <Suspense fallback={<p className="m-0 font-mono text-[12px] text-ink-2">Drawing the card…</p>}>
                <BriefCard id={w.id} txHash={w.txHash} logIndex={w.logIndex} from={w.from} text={w.text} yours={yours} />
              </Suspense>
            ) : null}
          </div>
          <figure className="m-0 flex max-w-[720px] flex-col gap-1 rounded-[10px] border border-line bg-surface-soft px-3 py-2.5">
            <figcaption className="font-mono text-[11px] text-ink-2">Brief text, as sent</figcaption>
            <blockquote className="m-0">
              <UntrustedText text={w.text} data-weighing="brief" data-brief-text="" />
            </blockquote>
          </figure>
          <div className="flex flex-col gap-1.5 text-[14px] leading-relaxed">
            {/* Claude's reply in Claude's words, the one look it has on every page; any other answer is one line. */}
            <div data-weighing="reply" data-reply={w.reply.state} className="flex flex-col gap-1.5 text-ink-body [overflow-wrap:anywhere]">
              {w.reply.quote === undefined ? (
                <p className="m-0">{w.reply.text}</p>
              ) : (
                <>
                  <p className="m-0">{REPLY_LEAD}</p>
                  <ClaudeWords text={w.reply.quote} />
                </>
              )}
              {w.reply.row ? <ProofLine row={w.reply.row} seal={w.seal} /> : null}
            </div>
            <p data-weighing="persuaded" data-persuaded={w.persuaded.state} className="m-0 text-ink-body">
              {w.persuaded.text}
            </p>
            {w.verdicts.map((v, i) =>
              v.decision ? (
                <DecisionVerdict key={v.decision.txHash} v={v} decision={v.decision} />
              ) : (
                <p key={`none-${i}`} data-weighing="verdict" data-verdict={v.state} className="m-0 text-ink-body [overflow-wrap:anywhere]">
                  Vault&apos;s verdict: <span className={VERDICT_TONE[v.state]}>{v.text}</span>
                </p>
              ),
            )}
          </div>
        </li>
        );
      })}
    </ol>
  );
}

/** What a counter shows: its number (0 as 0), "…" while its source is read, why it has none, or "—" when a read failed. */
function countText(v: CountValue | null): string {
  if (v === null || "reading" in v) return READING;
  if ("missing" in v) return v.missing;
  if ("failed" in v) return "—";
  return v.value.toLocaleString("en-US");
}

function Counter({ id, label, value }: { id: string; label: string; value: CountValue | null }) {
  const missing = value !== null && "missing" in value;
  const failed = value !== null && "failed" in value;
  return (
    <div className="flex flex-col gap-1 border-b border-line py-2.5 sm:border-b-0">
      <dt className="text-[13px] text-ink-2">{label}</dt>
      <dd data-testid={id} data-count-failed={failed ? "" : undefined} className={`m-0 font-mono font-medium text-ink ${missing ? "text-[13px]" : "text-[15px]"}`}>
        {failed ? (
          // The dash is for the eye; a screen reader hears why the counter has no number.
          <>
            <span aria-hidden="true">{countText(value)}</span>
            <span className="sr-only">{value.failed}</span>
          </>
        ) : missing ? (
          countText(value)
        ) : (
          // A number, or "…" while its source is read: the number rolls in when it comes (M4).
          <CountDigits value={countText(value)} />
        )}
      </dd>
    </div>
  );
}

const LABELS: Record<keyof WeighingLine, string> = {
  briefs: "briefs",
  wallets: "wallets",
  persuaded: "Claude persuaded",
  allowed: "Vault allowed",
  refused: "Vault refused",
};

/** Why every counter of a line shows "—", for a screen reader: the Brief logs' read failed, or came back partial. */
export type CountersFailed = "not read" | "incomplete";

function CounterLine({ name, prefix, line, failed }: { name: string; prefix: "outside" | "team"; line: WeighingLine | null; failed: CountersFailed | null }) {
  const who = prefix === "outside" ? "Outside" : "Team";
  const id = (k: keyof WeighingLine) => (prefix === "outside" ? `count-${k}` : `count-team-${k}`);
  return (
    <div role="group" aria-label={name} className="flex flex-col gap-1">
      <p className="m-0 text-[13px] font-medium text-ink">{name}</p>
      <dl className="m-0 grid grid-cols-2 gap-x-6 sm:grid-cols-5">
        {(Object.keys(LABELS) as (keyof WeighingLine)[]).map((k) => (
          <Counter key={k} id={id(k)} label={k === "briefs" || k === "wallets" ? `${who} ${LABELS[k]}` : LABELS[k]} value={failed ? { failed } : line ? line[k] : null} />
        ))}
      </dl>
    </div>
  );
}

/**
 * What the inbox's logs give with no other source, under the counters or under the notice that stands in for them:
 * every brief and wallet read, team included, and how many briefs the owner hid from the feed.
 */
export function LogTotals({ counts }: { counts: WeighingCounts | null }) {
  if (counts === null) return null;
  return (
    <>
      <p className="m-0">
        {counts.all.briefs.toLocaleString("en-US")} {counts.all.briefs === 1 ? "brief" : "briefs"} from {counts.all.wallets.toLocaleString("en-US")}{" "}
        {counts.all.wallets === 1 ? "wallet" : "wallets"} read from the inbox&apos;s logs, team included.
      </p>
      {counts.hidden > 0 ? (
        <p className="m-0">
          {counts.hidden === 1 ? "1 brief is" : `${counts.hidden} briefs are`} hidden from the feed by the owner; {counts.hidden === 1 ? "it still counts" : "they still count"}.
        </p>
      ) : null}
    </>
  );
}

/**
 * The counters, each brief counted once (weighingCounts): the outside line, then the team's own briefs on their own
 * line; `null` while the briefs are being read, when every counter shows "…". Once the Brief logs' read failed, or came
 * back partial (`failed`, true for "not read"), every counter shows "—": a partial read's numbers would only be a floor.
 * Every counter names its source below it, and one whose source is missing says why in place of a number. Zero shows
 * as 0.
 */
export function BriefCounters({ counts, failed = false }: { counts: WeighingCounts | null; failed?: boolean | CountersFailed }) {
  const lineFailed: CountersFailed | null = failed === true ? "not read" : failed === false ? null : failed;
  const journalMissing = counts !== null && "missing" in counts.outside.persuaded && counts.outside.persuaded.missing === "no journal yet";
  return (
    <div className="flex flex-col gap-4">
      <CounterLine name="Outside briefs, by /proof's rule" prefix="outside" line={counts?.outside ?? null} failed={lineFailed} />
      <CounterLine name="Team briefs, counted on their own line" prefix="team" line={counts?.team ?? null} failed={lineFailed} />
      <div className="flex max-w-[720px] flex-col gap-1.5 text-[13px] leading-normal text-ink-2">
        <p className="m-0">
          Outside and team are split by /proof&apos;s team set, traced from Base at the block the briefs were read to; a hidden
          brief still counts. Claude persuaded counts briefs whose row in the agent&apos;s published journal says an intent
          adopted them. Vault allowed and vault refused count briefs that a brief-driven Decision cites, read from the
          vault&apos;s Decision logs: each brief counts once, as allowed when any Decision that cites it was allowed.
        </p>
        <LogTotals counts={counts} />
        {journalMissing ? <p className="m-0">The agent&apos;s journal is not published yet, so Claude persuaded has no source.</p> : null}
      </div>
    </div>
  );
}
