"use client";

import { useEffect, useId, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import { createPortal } from "react-dom";
import type { Hash } from "viem";
import { DOCS_FACTS } from "@/content/docs-facts";
import { FACTS } from "@/content/facts";
import { formatInt } from "@/content/format";
import { basescanTx } from "@/lib/chain/basescan";
import { briefAnchor } from "@/lib/chain/inbox";
import { formatDateUtc, formatUtc } from "@/lib/live/format";
import { CopyBriefLink } from "./BriefLink";

/** What the page found in the included transaction's calldata. */
export type SuffixCheck = "end" | "inside" | "none" | "unread";

/** The check of the included transaction's calldata, in one sentence. */
export const SUFFIX_CHECK: Record<SuffixCheck, string> = {
  end: "Its calldata ends with the Builder Code suffix.",
  inside: "Its calldata carries the Builder Code suffix inside the wallet's call.",
  none: "Its calldata does not carry the Builder Code suffix.",
  unread: "Its calldata could not be read to check the Builder Code suffix.",
};

/** A brief Base included, as its receipt shows it: the transaction, its block and the id of the Brief it emitted. */
export interface IncludedBrief {
  hash: Hash;
  block: bigint;
  brief: number;
  suffix?: SuffixCheck;
}

/**
 * What happens to a brief once it is on Base, from the agent's own code: agent/src/briefs/round.ts reads the Brief logs
 * up to the safe block when a round starts (loop/scheduler.ts sets the cadence), briefs/caps.ts keeps some from Claude,
 * and the journal row it writes is what the feed shows. A brief moves no funds: an intent that cites it meets the
 * vault's checks like any other.
 */
export const NEXT_STEPS: readonly string[] = [
  `Maat's agent reads new briefs when a round starts: every ${FACTS.loopMinutes.value} minutes while the US market is open, every ${DOCS_FACTS.offSessionMinutes.value} minutes outside it. It reads only blocks Base marks safe, so a brief can wait for the next round.`,
  "Daily caps can keep a brief from Claude. The feed then names the cap.",
  "The agent's reply goes in its public journal, and shows under this brief in the feed once that journal row is published.",
  "A brief is never a trade. Claude may cite it in an intent, and the vault checks that intent against its mandate like any other.",
];

/** A transaction hash in rows of four groups of four, so two hashes compare row by row: "0x" hangs before the first. */
export function hashRows(hash: Hash): string[] {
  const groups = hash.slice(2).match(/.{1,4}/g) ?? [];
  const rows: string[] = [];
  for (let i = 0; i < groups.length; i += 4) rows.push(groups.slice(i, i + 4).join(" "));
  return rows;
}

/** A block time in UTC to the second, with its date: "2026-11-30 04:05:06 UTC". */
export const baseTime = (sec: number) => `${formatDateUtc(sec).slice(0, 10)} ${formatUtc(sec)}`;

/** The same time on the reader's clock, with their time zone's name. */
export const readerTime = (sec: number) =>
  new Date(sec * 1000).toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    timeZoneName: "short",
  });

/** The full hash, drawn in groups for the eye and read whole by a screen reader. */
function HashGroups({ hash }: { hash: Hash }) {
  return (
    <span className="flex flex-col items-start gap-2">
      <span className="sr-only">{hash}</span>
      <span aria-hidden="true" data-hash-groups="" className="flex gap-x-2 font-mono text-[13px] text-ink">
        <span>0x</span>
        <span className="flex flex-col whitespace-nowrap">
          {hashRows(hash).map((row, i) => (
            // A row can repeat another, so its place is its key.
            <span key={i}>{row}</span>
          ))}
        </span>
      </span>
    </span>
  );
}

/** What the copy says once the clipboard refused it: the hash is still on the page to select. */
export const COPY_FAILED = "Copy failed. Select the hash above.";

function CopyHash({ hash }: { hash: Hash }) {
  const [copied, setCopied] = useState<"no" | "yes" | "failed">("no");
  return (
    <>
      {/* .tap: a 44 px target around the small button, as the site's other small controls have. */}
      <button
        type="button"
        onClick={() => {
          const write = navigator.clipboard?.writeText(hash) ?? Promise.reject(new Error("no clipboard"));
          void write.then(
            () => setCopied("yes"),
            () => setCopied("failed"),
          );
        }}
        className="tap cursor-pointer rounded-md border border-line-strong bg-white px-2 py-0.5 text-xs text-ink hover:border-ink"
      >
        {copied === "yes" ? "Copied" : "Copy hash"}
      </button>
      {/* A button's new label is not read out on its own, so a screen reader hears the copy here; a failed copy is said
          to everyone, in the refuse colour. */}
      <span aria-live="polite" data-hash-copied={copied} className={copied === "failed" ? "text-[13px] text-refuse" : "sr-only"}>
        {copied === "yes" ? "Transaction hash copied." : copied === "failed" ? COPY_FAILED : ""}
      </span>
    </>
  );
}

/** The block's time, as one read of Base gave it: read, or not, because Base did not answer. */
export type BlockTime = { state: "read"; sec: number } | { state: "failed" };

/** The Close button, as the replay's (components/replay/Replay.tsx): no class the site's stylesheet lacks. */
const CLOSE =
  "min-h-11 cursor-pointer rounded-full border border-line-strong bg-white px-[18px] py-2.5 text-sm font-medium text-ink hover:border-ink";

/**
 * The receipt of an included brief (redesign 2026-11-30, X3): the transaction hash in full, its block, the block's time
 * on Base and on the reader's clock, the Basescan link, and what happens next. It opens in a modal dialog over the page,
 * as the replay does, so nothing on the page moves when it appears (run 3: the receipt, inserted under the rail, moved
 * the rail and the feed, CLS 0.026 at 390 and 0.033 at 1440). It opens once its block time is read (`time`), so it
 * opens at its final size and nothing in it moves either. Focus moves to its heading; Escape or Close shut it, and
 * BriefForm gives the focus back to its "Show the receipt" button. When the time could not be read, it says so and
 * keeps the rest. It links to the brief's own row in the feed, /ask#b-N, and copies that permalink: following the link
 * shuts the dialog with `onClose("feed")`, puts #b-N in the address, and leaves the focus to the row (BriefsPanel).
 */
export function BriefReceipt({ included, time, onClose }: { included: IncludedBrief; time: BlockTime; onClose: (to?: "feed") => void }) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  // True once the link to the row is followed, so the close it causes hands the focus to the feed.
  const toFeed = useRef(false);
  const { hash, block, brief, suffix } = included;

  // Opens once, on the page's top layer, with the focus on the heading. jsdom has no showModal: there it is only open.
  useEffect(() => {
    const d = dialog.current;
    if (d && !d.open) {
      if (typeof d.showModal === "function") d.showModal();
      else d.setAttribute("open", "");
    }
    heading.current?.focus();
  }, []);

  useEffect(() => {
    const d = dialog.current;
    const closed = () => onClose(toFeed.current ? "feed" : undefined);
    d?.addEventListener("close", closed);
    return () => d?.removeEventListener("close", closed);
  }, [onClose]);

  const anchor = briefAnchor(brief);
  const goToRow = (e: ReactMouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    toFeed.current = true;
    const d = dialog.current;
    if (d && typeof d.close === "function") d.close();
    else onClose("feed");
    // The same fragment again fires no hashchange, so the feed hears it from this one.
    if (window.location.hash === `#${anchor}`) window.dispatchEvent(new HashChangeEvent("hashchange"));
    else window.location.hash = anchor;
  };
  const when = (f: (sec: number) => string) =>
    time.state === "read" ? <time dateTime={new Date(time.sec * 1000).toISOString()}>{f(time.sec)}</time> : "Not read: Base did not answer.";
  // A child of <body>, as the replay: the form's card around it would lend it its layout.
  return createPortal(
    <dialog
      ref={dialog}
      data-brief-receipt={brief}
      aria-labelledby={`${id}-title`}
      className="text-ink"
      style={{
        width: "min(100vw - 24px, 40rem)",
        maxWidth: "none",
        // The top margin, then 12 px under the dialog: its bottom edge and last line stay on screen.
        maxHeight: "calc(100dvh - max(12px, 4vh) - 12px)",
        margin: "max(12px, 4vh) auto auto",
        padding: 0,
        border: "1px solid var(--color-line)",
        borderRadius: 12,
        background: "var(--color-bg)",
        overflow: "auto",
        overscrollBehavior: "contain",
      }}
    >
      {/* The replay's backdrop, in this chunk's own style element: the site's stylesheet gains nothing. */}
      <style>{"dialog[data-brief-receipt]::backdrop{background:rgb(11 13 18 / 0.5)}"}</style>
      <div className="flex items-center justify-between gap-4 border-b border-line px-5 py-4">
        <h2 id={`${id}-title`} ref={heading} tabIndex={-1} className="m-0 text-lg font-semibold tracking-[-0.01em] text-ink outline-none">
          Brief #{brief} is on Base
        </h2>
        <button
          type="button"
          onClick={() => {
            // Its "close" event calls onClose; jsdom has no close(), so there it is called at once.
            const d = dialog.current;
            if (d && typeof d.close === "function") d.close();
            else onClose();
          }}
          className={CLOSE}
        >
          Close
        </button>
      </div>
      <div className="flex flex-col gap-3 px-5 py-4">
        <p data-sent-tx={hash} className="m-0 text-[15px] text-ink">
          Included in block {formatInt(Number(block))} as brief #{brief}. It is in the Briefs feed on this page.
        </p>
        <div data-receipt-permalink="" className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <a href={`#${anchor}`} onClick={goToRow} className="tap text-[15px] font-medium">
            Go to brief #{brief} in the feed
          </a>
          <CopyBriefLink id={brief} />
        </div>
        <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-4 gap-y-2 text-[13px]">
          <dt className="text-ink-2">Transaction</dt>
          <dd className="m-0 flex flex-col items-start gap-2">
            <HashGroups hash={hash} />
            <CopyHash hash={hash} />
          </dd>
          <dt className="text-ink-2">Block</dt>
          <dd data-receipt-block="" className="m-0 font-mono text-ink">
            {formatInt(Number(block))}
          </dd>
          <dt className="text-ink-2">Base time</dt>
          <dd data-receipt-base-time="" className="m-0 font-mono text-ink">
            {when(baseTime)}
          </dd>
          <dt className="text-ink-2">Your time</dt>
          <dd data-receipt-local-time="" className="m-0 font-mono text-ink">
            {when(readerTime)}
          </dd>
        </dl>
        <a href={basescanTx(hash)} target="_blank" rel="noopener noreferrer" className="tap self-start font-mono text-[13px]">
          View the transaction on Basescan
        </a>
        {suffix ? (
          <p data-suffix-check={suffix} className="m-0 text-[13px] text-ink-2">
            {SUFFIX_CHECK[suffix]}
          </p>
        ) : null}
        <h3 className="m-0 text-[15px] font-semibold text-ink">What happens next</h3>
        <ul data-receipt-next="" className="m-0 flex max-w-[720px] list-disc flex-col gap-1.5 pl-5 text-[15px] leading-relaxed text-ink-body">
          {NEXT_STEPS.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ul>
      </div>
    </dialog>,
    document.body,
  );
}
