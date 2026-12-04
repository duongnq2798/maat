import type { ReactNode } from "react";
import type { Address } from "viem";
import { Digits } from "@/components/instrument/Digits";
import { Lamp, type LampState } from "@/components/instrument/Lamp";
import { RpcErrorCard, upstreamText } from "@/components/ui/RpcErrorCard";
import { formatInt } from "@/content/format";
import { basescanAddress } from "@/lib/chain/basescan";
import type { LedgerSnapshot } from "@/lib/chain/load";
import type { RpcErrorCode } from "@/lib/chain/rpc-error";
import { SNAPSHOT_REORG_WINDOW, SNAPSHOT_URL } from "@/lib/chain/snapshot";
import { shortAddress } from "@/lib/chain/tokens";
import { repoFileUrl } from "@/lib/site";
import { filler } from "./filler";
import { etClock, hostOf } from "./format";
import { Shim } from "./Shim";

const card = "rounded-xl border px-5 py-4";

export function WaitingStrip() {
  return (
    <div className={`${card} border-line bg-surface-soft`}>
      <p className="flex items-center gap-2 text-sm font-semibold text-ink">
        <span aria-hidden="true" className="h-2 w-2 rounded-full bg-ink-3" />
        Waiting for the mainnet deploy
      </p>
      <p className="mt-2 max-w-[760px] text-sm leading-relaxed text-ink-2">
        The MandateVault is not on Base mainnet yet. Once the owner deploys it and the{" "}
        <a href={repoFileUrl("deployments/README.md")} className="underline underline-offset-2">deployments table</a> records its address, this page reads the
        vault&apos;s decisions, balances and rules straight from Base, in your browser. Until then the charts below are
        empty and the mandate shows the configured values.
      </p>
    </div>
  );
}

/**
 * What the build knows of the vault before Base is read (app/(site)/ledger/page.tsx reads it from the deployments table
 * and the committed snapshot), so the static HTML draws the strip with every line it keeps once Base answers.
 */
export interface LedgerFacts {
  vault: Address;
  /** The block the vault's history starts at, its deploy block, as the snapshot records it; null without one. */
  floor: number | null;
  /** The committed snapshot's block N, or null when the build serves none for this vault. */
  snapshotBlock: number | null;
}

/**
 * Why the read of Base did not finish, on the one RPC error card of /ask, /proof and /ledger (components/ui/RpcErrorCard):
 * the title, what the page shows instead, what to do for the failure's code, the code and its docs link, the upstream
 * message in the machine's voice, Retry, and the vault's events on Basescan. As the strip's place's `sizer` it carries
 * no data attribute, announces nothing and takes no focus, and its words are filler of the same width (filler.ts) with
 * no link to follow: the static HTML lays it out before any read of Base, so its words must not say one failed.
 */
export function ErrorStrip({
  message,
  code,
  vault,
  recordedBlock = null,
  onRetry,
  focusRef,
  sizer = false,
}: {
  message: string;
  code?: RpcErrorCode;
  vault?: Address;
  /** The block the Decisions below were recorded at, when the page shows them in the read's place. */
  recordedBlock?: number | null;
  onRetry: () => void;
  /** Takes focus when a Retry brings this strip back (LedgerApp), so a keyboard is not left on a button that is gone. */
  focusRef?: (el: HTMLElement | null) => void;
  sizer?: boolean;
}) {
  const note = `This page reads Base from your browser, and this read did not finish.${
    recordedBlock === null ? "" : ` Below are the Decisions this build recorded, up to block ${formatInt(recordedBlock)}, each marked as recorded.`
  }`;
  const events = "See the vault's events on Basescan";
  return (
    <RpcErrorCard
      {...(sizer ? {} : { "data-ledger-error": "" })}
      title="Base could not be read."
      note={sizer ? filler(note) : note}
      say={sizer ? filler : undefined}
      message={message}
      code={code}
      onRetry={onRetry}
      announce={!sizer}
      focusRef={sizer ? undefined : focusRef}
      links={
        vault ? (
          <a href={sizer ? undefined : `${basescanAddress(vault)}#events`} className="tap">
            {sizer ? filler(events) : events}
            <span aria-hidden="true"> ↗</span>
          </a>
        ) : null
      }
    />
  );
}

/**
 * The words the error card's place holds for the RPC's own: no RPC said them. At least as long as the line a public
 * RPC's HTTP 503 prints (test/rpc-error-card.test.tsx), so the place holds as many lines.
 */
export const PLACE_WORDS = "the RPC's own words, cut to their first line, print here";

/**
 * The codes a read of Base fails with, each with its own hint and its own "What CODE means" link, so each lays its card
 * out at its own height. DATA_ERROR is not Base's: it is a file this site serves, or a check of this page, that failed.
 */
export const BASE_CODES = ["RATE_LIMITED", "TIMEOUT", "UNREACHABLE", "RPC_ERROR"] as const satisfies readonly RpcErrorCode[];

const noop = () => {};
const stack = { gridArea: "1 / 1" } as const;

/**
 * The strip's place on /ledger, the same size from the first paint on (redesign "One Balance", L2), as LatestSlot holds
 * the card's: the strip while Base is read, and the RPC error card when it cannot be. Under what is shown, invisible,
 * never announced and never focused, one error card per code of BASE_CODES (with PLACE_WORDS for the RPC's words) is
 * laid out in both states, and the strip too while the card is shown. The place is as tall as the tallest, so it never
 * shrinks to the card shown or grows to it: nothing under it moves when the read fails with any of those codes, at any
 * width, or when Retry brings the strip back (run 4: the card grew over the strip by 44 px at 390 and 36 px at 1440,
 * CLS 0.0089 and 0.0066). What is shown sits at the top of the place, as tall as its own lines.
 */
export function StripPlace({
  failed,
  facts,
  endpoints,
  recordedBlock,
  children,
}: {
  /** Whether the card is shown, so the strip is laid out under it too (while the strip is shown, it holds its own). */
  failed: boolean;
  facts: LedgerFacts | null;
  endpoints: readonly string[];
  recordedBlock: number | null;
  children: ReactNode;
}) {
  return (
    <div data-strip-place="" className="grid">
      <div aria-hidden="true" inert data-nosnippet="" className="grid" style={{ ...stack, visibility: "hidden" }}>
        {failed ? (
          <div style={stack}>
            <LedgerStrip facts={facts} endpoints={endpoints} read={null} loading={false} refreshError={null} onRetry={noop} sizer />
          </div>
        ) : null}
        {BASE_CODES.map((code) => (
          <div key={code} data-sizer-code={code} style={stack}>
            <ErrorStrip message={PLACE_WORDS} code={code} vault={facts?.vault} recordedBlock={recordedBlock} onRetry={noop} sizer />
          </div>
        ))}
      </div>
      <div className="grid" style={{ ...stack, alignSelf: "start" }}>
        {children}
      </div>
    </div>
  );
}

function blocksRead(scan: LedgerSnapshot["scan"]): bigint {
  const total = scan.head - scan.floor + 1n;
  return total - scan.gaps.reduce((n, g) => n + (g.to - g.from + 1n), 0n);
}

/** How many unread ranges the note names; it counts the rest. */
const NAMED_GAPS = 3;

/**
 * Which blocks a finished read could not read, newest range first, and, when every block from some block to the head
 * was read, from where: the scan reads the newest chunks first, so a scan that stopped still shows the newest decisions.
 */
export function missingBlocksText(scan: Pick<LedgerSnapshot["scan"], "gaps" | "scannedFrom" | "head">): string {
  const named = scan.gaps.slice(0, NAMED_GAPS).map((g) => `${formatInt(Number(g.from))} to ${formatInt(Number(g.to))}`);
  const more = scan.gaps.length - named.length;
  const items = more > 0 ? [...named, `${formatInt(more)} more ${more === 1 ? "range" : "ranges"}`] : named;
  const list = items.length > 1 ? `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}` : (items[0] ?? "");
  const read =
    scan.scannedFrom === null
      ? ""
      : ` Every block from ${formatInt(Number(scan.scannedFrom))} to the head, block ${formatInt(Number(scan.head))}, was read, so the newest decisions are shown.`;
  return `Blocks ${list} could not be read, so decisions in them are missing here.${read}`;
}

/** The check of the committed snapshot, as its lamp and word say it; the sentence beside them is the same in every state. */
function snapshotLamp(read: LedgerSnapshot | null): { state: LampState; word: string } {
  if (!read) return { state: "reading", word: "checking" };
  return read.scan.fromSnapshot ? { state: "pass", word: "matched" } : { state: "skip", word: "not used" };
}

/**
 * The history line: reading, read to the head, or stopped with blocks it could not read. The first three say the same
 * thing at about the same length, so the line keeps its height while the read moves through them. Each is one text
 * node: a line of several would move the later ones along when an earlier one changes (a layout shift), where one
 * node only rewraps in place.
 */
function HistoryLine({ read, floor, loading, onRetry }: { read: LedgerSnapshot | null; floor: number | null; loading: boolean; onRetry: () => void }) {
  if (!read) {
    return (
      <p className="mt-2 text-xs text-ink-2">
        {`Reading the vault's history since ${floor === null ? "its deploy" : `block ${formatInt(floor)}`}: checking which blocks to read…`}
      </p>
    );
  }
  const { scan } = read;
  if (scan.done) {
    return (
      <p data-history-read="" className="mt-2 text-xs text-ink-2">
        {`Read the vault's whole history, every block from block ${formatInt(Number(scan.floor))} to the head.`}
      </p>
    );
  }
  if (loading) {
    const total = scan.head - scan.floor + 1n;
    const pct = total > 0n ? Number((blocksRead(scan) * 1000n) / total) / 10 : 100;
    return (
      <p className="mt-2 text-xs text-ink-2">
        {`Reading the vault's history since block ${formatInt(Number(scan.floor))}: ${pct.toFixed(1)}% of blocks so far.`}
      </p>
    );
  }
  return (
    <p data-ledger-missing="" className="mt-2 text-xs text-refuse">
      {missingBlocksText(scan)}{" "}
      <button type="button" onClick={onRetry} className="font-semibold underline">
        Read again
      </button>
    </p>
  );
}

/**
 * Where the page reads Base and how far it got. Before Base answers (the static HTML included) it has every line it
 * keeps after: the lamp is unlit and the block and the clock are placeholders of their own width, so the first paint is
 * the strip's final size and nothing under it moves when the read lands (redesign "One Balance", L2). The lamp lights
 * when the first read returns, and the block number rolls when a refresh reads a newer head.
 */
export function LedgerStrip({
  facts,
  endpoints,
  read,
  loading,
  refreshError,
  onRetry,
  focusRef,
  sizer = false,
}: {
  facts: LedgerFacts | null;
  endpoints: readonly string[];
  /** The page's read of Base, or null before the first one returns. */
  read: LedgerSnapshot | null;
  loading: boolean;
  refreshError: string | null;
  onRetry: () => void;
  /** Takes focus after a Retry or a "Read again", whose button the read takes away (LedgerApp). */
  focusRef?: (el: HTMLElement | null) => void;
  /** Laid out under the error card in the strip's place (StripPlace): no data attribute, no live line, no focus. */
  sizer?: boolean;
}) {
  const vault = read?.vault ?? facts?.vault ?? null;
  // The build's snapshot is of the vault it records: a read of another vault (a test's) says nothing of it.
  const ownVault = !read || !facts || read.vault.toLowerCase() === facts.vault.toLowerCase();
  const snapshotBlock = read?.scan.fromSnapshot ? Number(read.scan.fromSnapshot.block) : ownVault ? (facts?.snapshotBlock ?? null) : null;
  const lamp = snapshotLamp(read);
  return (
    <div
      {...(sizer ? {} : { ref: focusRef, tabIndex: -1, "data-ledger-strip": read ? "read" : "connecting" })}
      className={`${card} border-line bg-bg outline-none`}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        {/* The words that change sit alone on their line, so a longer word moves nothing beside it; a screen reader
            hears them change. */}
        <p role={sizer ? undefined : "status"} className="flex items-center gap-2 text-sm font-medium text-ink">
          <Lamp state={read ? "pass" : "reading"} word="" />
          {read ? "Reading Base mainnet" : "Connecting to Base…"}
        </p>
        {vault ? (
          <a href={basescanAddress(vault)} className="tap text-sm font-medium">
            View the vault on Basescan<span aria-hidden="true"> ↗</span>
          </a>
        ) : null}
      </div>
      {/* Two facts on two lines on a phone and one line from sm, in either font: a line that fits only in Geist would
          wrap in the fallback face the static HTML can paint first, and move everything under it when Geist lands.
          Each fact is a flex row, so its mono number sits in a box of the line's height in either face. */}
      <p data-strip-head="" className="mt-1 flex flex-col text-sm text-ink-2 sm:flex-row">
        <span className="flex">
          {"Head block\u00a0"}
          {read ? <Digits value={formatInt(Number(read.scan.head))} /> : <Shim ch={10} font="digits" />}
        </span>
        <span aria-hidden="true" className="hidden sm:block">
          {"\u00a0·\u00a0"}
        </span>
        <span className="flex">
          {"Read at\u00a0"}
          {read ? <span className="font-mono">{etClock(read.updatedAt)}</span> : <Shim ch={11} />}
        </span>
      </p>
      {vault ? (
        <p className="mt-1 font-mono text-xs text-ink-2 [overflow-wrap:anywhere]">
          Vault {shortAddress(vault)} · via {endpoints.map(hostOf).join(", then ")}
          {read?.treasury?.paused ? <span className="ml-2 rounded bg-refuse-tint px-1.5 py-0.5 font-semibold text-refuse">paused by the owner</span> : null}
        </p>
      ) : null}
      {snapshotBlock === null ? null : (
        <p data-snapshot-line={lamp.word} className="mt-2 max-w-[760px] text-xs text-ink-2">
          <span className="inline-block font-mono text-xs" style={{ width: "11ch" }}>
            <Lamp state={lamp.state} word={lamp.word} />
          </span>{" "}
          Logs up to block {formatInt(snapshotBlock - Number(SNAPSHOT_REORG_WINDOW) - 1)} can come from the{" "}
          <a href={SNAPSHOT_URL} className="underline underline-offset-2">
            committed snapshot
          </a>{" "}
          of block {formatInt(snapshotBlock)}, only when Base gives the same hash for that block and the same logs in their transaction receipts.
        </p>
      )}
      <HistoryLine read={read} floor={facts?.floor ?? null} loading={loading} onRetry={onRetry} />
      {/* The RPC's own words, as on the RPC error card: one cleaned line, in the machine's voice, isolated by <bdi>. */}
      {read?.treasuryError ? (
        <p className="mt-2 text-xs text-refuse">
          Balances could not be read:{" "}
          <bdi dir="auto" data-rpc-words="" className="font-mono [overflow-wrap:anywhere]">
            {upstreamText(read.treasuryError)}
          </bdi>
        </p>
      ) : null}
      {read && refreshError ? (
        <p className="mt-2 text-xs text-refuse">
          The last refresh failed (
          <bdi dir="auto" data-rpc-words="" className="font-mono [overflow-wrap:anywhere]">
            {upstreamText(refreshError)}
          </bdi>
          ). Showing the read from {etClock(read.updatedAt)}.
        </p>
      ) : null}
    </div>
  );
}
