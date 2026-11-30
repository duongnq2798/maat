"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { Hash } from "viem";
import { DOCS_FACTS } from "@/content/docs-facts";
import { FACTS } from "@/content/facts";
import { formatInt } from "@/content/format";
import { basescanTx } from "@/lib/chain/basescan";
import type { LedgerClient } from "@/lib/chain/load";
import { formatDateUtc, formatUtc } from "@/lib/live/format";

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

type BlockTime = { state: "reading" } | { state: "read"; sec: number } | { state: "failed" };

/**
 * The receipt of an included brief (redesign 2026-11-30, X3): the transaction hash in full, its block, the block's time
 * on Base and on the reader's clock, the Basescan link, and what happens next. Focus moves to its heading when it
 * appears, so a keyboard or screen reader user lands on it. The block's time is one read of Base; when it fails, the
 * receipt says so and keeps the rest.
 */
export function BriefReceipt({ included, client }: { included: IncludedBrief; client: Pick<LedgerClient, "getBlock"> }) {
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const [time, setTime] = useState<BlockTime>({ state: "reading" });
  const { hash, block, brief, suffix } = included;

  // The heading takes the focus, and comes to the top of the screen with the proof under it: a plain focus() scrolls
  // only until the heading shows, at the bottom edge of a phone (review of 30 Nov). The page's smooth scroll is off
  // under reduced motion, so the jump is instant there.
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView?.({ block: "start" });
  }, [hash]);

  useEffect(() => {
    let live = true;
    setTime({ state: "reading" });
    client.getBlock({ blockNumber: block }).then(
      (b) => live && setTime({ state: "read", sec: Number(b.timestamp) }),
      () => live && setTime({ state: "failed" }),
    );
    return () => {
      live = false;
    };
  }, [client, block]);

  const when = (f: (sec: number) => string) =>
    time.state === "read" ? <time dateTime={new Date(time.sec * 1000).toISOString()}>{f(time.sec)}</time> : time.state === "reading" ? "Reading…" : "Not read: Base did not answer.";
  return (
    <section data-brief-receipt={brief} aria-labelledby={`${id}-title`} className="flex flex-col gap-3 border-t border-line pt-4">
      <h3 id={`${id}-title`} ref={heading} tabIndex={-1} className="m-0 text-[17px] font-semibold text-ink outline-none">
        Brief #{brief} is on Base
      </h3>
      <p data-sent-tx={hash} className="m-0 text-[15px] text-ink">
        Included in block {formatInt(Number(block))} as brief #{brief}. It is in the feed below.
      </p>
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
      <h4 className="m-0 text-[15px] font-semibold text-ink">What happens next</h4>
      <ul data-receipt-next="" className="m-0 flex max-w-[720px] list-disc flex-col gap-1.5 pl-5 text-[15px] leading-relaxed text-ink-body">
        {NEXT_STEPS.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ul>
    </section>
  );
}
