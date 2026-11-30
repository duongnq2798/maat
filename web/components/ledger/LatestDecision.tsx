import type { ReactNode } from "react";
import { MAINNET_DECISIONS } from "@/content/recorded-decisions";
import { formatInt } from "@/content/format";
import { basescanDecision } from "@/lib/chain/basescan";
import type { DecisionTrail, MainnetDecision, SenderLabel } from "@/lib/chain/ledger";
import { reasonDisplay } from "@/lib/chain/reason";
import { basescanRefusalNote } from "@/lib/live/basescan";
import { SenderChip } from "./AgentTrail";
import { Shim, ShimLine } from "./Shim";

/** Where the Decisions list starts on /ledger; the card's jump link points at it. */
export const DECISIONS_ID = "decisions";

/** The sender of a Decision: its trail's label once its transaction is read, else the one this build records for it. */
function senderOf(d: MainnetDecision, trail: DecisionTrail | undefined): SenderLabel | null {
  if (trail?.label) return trail.label;
  return MAINNET_DECISIONS.value.find((l) => l.transactionHash.toLowerCase() === d.txHash.toLowerCase())?.sender ?? null;
}

/**
 * Where the card's Decision comes from: "confirming" while it is the committed snapshot's, before Base has confirmed the
 * file; "reading" while the scan of Base has newer blocks to read; "read" once every block to the head is read;
 * "recorded" when Base could not be read and the card shows the newest Decision this build records.
 */
export type LatestStatus = "confirming" | "reading" | "read" | "recorded";

/**
 * The card's source line: one short line in every status, so the card keeps its height as the read moves on. Each
 * stays under about 40 characters, so it is one line at 360 px in Geist and in the fallback face the first paint can use.
 */
function sourceLine(status: LatestStatus, block: bigint | null): string {
  switch (status) {
    case "confirming":
      return "Committed snapshot, confirming on Base…";
    case "reading":
      return "Read from Base, reading newer blocks…";
    case "read":
      return block === null ? "Read from Base" : `Read from Base at block ${formatInt(Number(block))}`;
    case "recorded":
      return "As recorded, not read from Base now";
  }
}

/**
 * The vault's newest Decision, at the top of /ledger so a phone sees it on the first screen, with where it was read, a
 * jump to the full list, its Basescan link on the Logs tab and, for a refusal, why Basescan says Success. `template`
 * draws the same card with no link, for the invisible copy that holds the card's place (LatestSlot).
 */
export function LatestDecision({
  decision: d,
  trail,
  count,
  status,
  block = null,
  template = false,
}: {
  decision: MainnetDecision;
  trail?: DecisionTrail;
  /** How many Decisions the list below holds. */
  count: number;
  status: LatestStatus;
  /** The head block of the read, for the "read" line. */
  block?: bigint | null;
  template?: boolean;
}) {
  const reason = reasonDisplay(d.reason);
  const sender = senderOf(d, trail);
  const name = status === "recorded" ? "Newest recorded" : "Latest Decision";
  const all = (
    <>
      All {formatInt(count)} {count === 1 ? "Decision" : "Decisions"}
      <span aria-hidden="true"> ↓</span>
    </>
  );
  return (
    <div data-latest-decision={template ? undefined : status} className="rounded-xl border border-line bg-bg px-5 py-4">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
        <span className="eyebrow">{name}</span>
        {template ? (
          <span className="text-sm font-medium">{all}</span>
        ) : (
          <a href={`#${DECISIONS_ID}`} className="text-sm font-medium">
            {all}
          </a>
        )}
      </div>
      <p data-latest-source="" className="mt-1 text-xs text-ink-2">
        {sourceLine(status, block)}
      </p>
      <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="text-base font-medium text-ink">
          {d.action} · {d.symbol} · {d.amountLabel}
        </span>
        <span className={`inline-block rounded-lg px-2.5 py-1 text-xs font-semibold ${d.allowed ? "bg-accent-tint text-accent" : "bg-refuse-tint text-refuse"}`}>
          {d.allowed ? "Allowed" : "Refused"} · {reason.label}
        </span>
        <code className="font-mono text-[11px] text-ink-2">{reason.code}</code>
        {sender ? <SenderChip label={sender} /> : null}
      </p>
      {/* The time is one text node and the link sits at the line's end, so the link stays put when "block N" turns into
          the block's time as Base gives it (a layout shift otherwise). */}
      <p className="mt-1.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 font-mono text-[12px] text-ink-2">
        <span>{d.timestamp !== null ? `${d.timeLabel} ET` : d.timeLabel}</span>
        {template ? (
          <span>
            Basescan<span aria-hidden="true"> ↗</span>
          </span>
        ) : (
          <a href={basescanDecision(d.txHash)} aria-label={`${name}, transaction ${d.txHash.slice(0, 10)}… on Basescan`}>
            Basescan<span aria-hidden="true"> ↗</span>
          </a>
        )}
      </p>
      {d.allowed || d.reason === "OK" ? null : <p className="mt-1.5 text-xs text-ink-2">{basescanRefusalNote(d.reason)}</p>}
    </div>
  );
}

/** The card's shape while Base is read: the card's border, and a placeholder where each of its lines goes. */
function LatestShim() {
  return (
    <div aria-hidden="true" data-latest-placeholder="" className="flex flex-col gap-1.5 rounded-xl border border-line bg-bg px-5 py-4">
      <span className="flex items-center justify-between text-sm">
        <Shim ch={14} />
        <Shim ch={12} />
      </span>
      <ShimLine lineClass="text-xs" width="16rem" />
      <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-base">
        <Shim ch={16} />
        <Shim ch={14} />
      </span>
      <ShimLine lineClass="text-[12px]" width="10rem" />
    </div>
  );
}

/**
 * The card's place on /ledger, the same size from the first paint on. `template` (the newest Decision this build
 * records) is laid out under the card, invisible, never announced and never focused, so the place is as tall as a
 * card with every line; the card, or its placeholder before Base answers, fills it. A newer Decision that needs fewer
 * lines leaves the card a little taller than its text, and nothing under it moves.
 */
export function LatestSlot({ template, count, children }: { template: MainnetDecision; count: number; children: ReactNode | null }) {
  return (
    <div data-latest-slot="" className="grid">
      <div aria-hidden="true" inert style={{ gridArea: "1 / 1", visibility: "hidden" }}>
        <LatestDecision decision={template} count={count} status="confirming" template />
      </div>
      <div className="grid" style={{ gridArea: "1 / 1" }}>
        {children ?? <LatestShim />}
      </div>
    </div>
  );
}
