import type { ReactNode } from "react";
import { decisionNumber } from "@/content/decision-numbers";
import { MAINNET_DECISIONS } from "@/content/recorded-decisions";
import { formatInt } from "@/content/format";
import { REASON_LABEL, REASONS, type RefusalCode } from "@/content/reasons";
import { basescanDecision } from "@/lib/chain/basescan";
import { decisionIntent, type DecisionTrail, type MainnetDecision, type SenderLabel } from "@/lib/chain/ledger";
import { basescanRefusalNote } from "@/lib/live/basescan";
import { SENDER_LABELS, SenderSlot } from "./AgentTrail";
import { filler } from "./filler";
import { OwnLink } from "./OwnLink";
import { Shim, ShimLine } from "./Shim";

/** Where the Decisions list starts on /ledger; the card's jump link points at it. */
export const DECISIONS_ID = "decisions";

/**
 * What the card adds to the Basescan line every refusal carries (lib/live/basescan.ts basescanRefusalNote): why the
 * vault does not revert. A reverted transaction keeps no logs, so the refusal would leave no Decision log to read
 * (README, "a failed check does not revert"). One more sentence in the same note, never a second note (redesign "One
 * Balance", X4); the rows, the Decision pages and the landing keep the line as it is.
 */
export const REVERT_WHY = "Cancelling it would leave no Decision log.";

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
 * draws the same card with no link, for the invisible copy that holds the card's place (LatestSlot): every word that
 * would say something of a Decision (its source line, intent, verdict, reason, code, sender, time, links and note) is
 * neutral filler of the same width (filler.ts), so the static HTML claims no Decision the vault never logged.
 */
export function LatestDecision({
  decision: d,
  trail,
  count,
  status,
  block = null,
  template = false,
  widest,
}: {
  decision: MainnetDecision;
  trail?: DecisionTrail;
  /** How many Decisions the list below holds. */
  count: number;
  status: LatestStatus;
  /** The head block of the read, for the "read" line. */
  block?: bigint | null;
  template?: boolean;
  /** What the template draws in place of the Decision's own reason, code, note and sender: the longest of each. */
  widest?: Widest;
}) {
  // The card shows the label and the code only, so it reads REASON_LABEL itself: the ledger's meanings stay off the
  // landing's bundle (its gzip budget, e2e/weight.spec.ts).
  const reason = { label: REASON_LABEL[d.reason], code: d.reason };
  const sender = widest?.sender ?? senderOf(d, trail);
  const name = status === "recorded" ? "Newest recorded" : "Latest Decision";
  // The template's words: filler as wide as the card's, never a Decision's.
  const say = (text: string) => (template ? filler(text) : text);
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
        {say(sourceLine(status, block))}
      </p>
      <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="text-base font-medium text-ink">{say(decisionIntent(d))}</span>
        <span className={`inline-block rounded-lg px-2.5 py-1 text-xs font-semibold ${d.allowed ? "bg-accent-tint text-accent" : "bg-refuse-tint text-refuse"}`}>
          {say(`${d.allowed ? "Allowed" : "Refused"} · ${widest?.label ?? reason.label}`)}
        </span>
        <code className="font-mono text-[11px] text-ink-2">{say(widest?.code ?? reason.code)}</code>
        {/* The slot alone holds the widest sender label's place; the template names no sender. */}
        <SenderSlot label={template ? null : sender} />
      </p>
      {/* The time is one text node as wide as the longest time ("Fri 27 Nov 13:01 ET", 19 characters of a mono face),
          and the links sit at the line's end, so the line wraps the same and the links stay put when "block N" turns
          into the block's time as Base gives it (a layout shift otherwise). The line spans the card, so the links end
          on the card's right edge under the jump link "All N Decisions", the column the rows keep their links in, at
          every width (a cap of 36rem left them mid-card on a wide screen, review V2). The Decision's own page (or its
          row) is the card's link to share. */}
      <p data-latest-links-line="" className="mt-1.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 font-mono text-[12px] text-ink-2">
        <span style={{ minWidth: "19ch" }}>{say(d.timestamp !== null ? `${d.timeLabel} ET` : d.timeLabel)}</span>
        {template ? (
          <span className="flex gap-x-4">
            <span>
              {filler(`Decision ${formatInt(decisionNumber(d.txHash) ?? count)}`)}
              <span aria-hidden="true"> →</span>
            </span>
            <span>
              {filler("Basescan")}
              <span aria-hidden="true"> ↗</span>
            </span>
          </span>
        ) : (
          <span className="flex gap-x-4">
            <OwnLink d={d} />
            <a href={basescanDecision(d.txHash)} aria-label={`${name}, transaction ${d.txHash.slice(0, 10)}… on Basescan`}>
              Basescan<span aria-hidden="true"> ↗</span>
            </a>
          </span>
        )}
      </p>
      {d.allowed || d.reason === "OK" ? null : (
        // The added sentence starts a line of its own: it fits one line at any width in Geist and in the fallback face,
        // so the line wraps where it did before and a font swap moves the card exactly as much as it did (measured at
        // 141 widths from 320 to 1440 px, PR #168).
        <p data-latest-basescan-note="" className="mt-1.5 text-xs text-ink-2">
          {`${say(basescanRefusalNote(widest?.noteReason ?? d.reason))} `}
          <br />
          {say(REVERT_WHY)}
        </p>
      )}
    </div>
  );
}

/**
 * The card's shape while Base is read: the card's border, and a placeholder on each of its lines, spaced as the card
 * spaces them (the jump link, the source line, the Decision with its verdict, code and sender, the time with the
 * Decision's own link and Basescan's, the note).
 */
function LatestShim() {
  return (
    <div aria-hidden="true" data-latest-placeholder="" className="rounded-xl border border-line bg-bg px-5 py-4">
      <span className="flex items-center justify-between text-sm">
        <Shim ch={14} />
        <Shim ch={12} />
      </span>
      <ShimLine lineClass="mt-1 text-xs" width="16rem" />
      <span className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-base">
        <Shim ch={16} />
        <Shim ch={18} />
        <Shim ch={13} />
        <Shim ch={6} />
      </span>
      <span className="mt-1.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[12px]">
        <Shim ch={19} />
        <Shim ch={24} />
      </span>
      <ShimLine lineClass="mt-1.5 text-xs" width="85%" />
    </div>
  );
}

/** The longest of each part of a card that differs from one Decision to the next, for the template (LatestSlot). */
interface Widest {
  label: string;
  code: string;
  noteReason: RefusalCode;
  sender: SenderLabel;
}

const longest = <T extends string>(items: readonly T[], size: (t: T) => number = (t) => t.length) => items.reduce((a, b) => (size(b) > size(a) ? b : a));
const WIDEST: Widest = {
  // The longest reason label and the longest code, each on its own: the template is never seen, so it may pair them.
  label: longest(REASONS.map((r) => REASON_LABEL[r])),
  code: longest(REASONS),
  noteReason: longest(REASONS, (r) => basescanRefusalNote(r).length),
  sender: longest(SENDER_LABELS),
};

/**
 * The card's place on /ledger, the same size from the first paint on. `template` (the newest Decision this build
 * records) is laid out under the card, invisible, never announced and never focused, as a refusal with the longest
 * reason label, code, note and sender label, so the place is as tall as any card with every line: a newer Decision read from Base,
 * a refusal of another reason sent by another sender included, moves nothing under it. Its words are filler of their
 * width (LatestDecision's `template`), never a refusal the vault did not log. The card, or its placeholder before Base
 * answers, sits at the top of the place, as tall as its own lines.
 */
export function LatestSlot({ template, count, children }: { template: MainnetDecision; count: number; children: ReactNode | null }) {
  return (
    <div data-latest-slot="" className="grid">
      <div aria-hidden="true" inert style={{ gridArea: "1 / 1", visibility: "hidden" }}>
        <LatestDecision decision={{ ...template, allowed: false, reason: WIDEST.noteReason }} count={count} status="confirming" template widest={WIDEST} />
      </div>
      <div className="grid" style={{ gridArea: "1 / 1", alignSelf: "start" }}>
        {children ?? <LatestShim />}
      </div>
    </div>
  );
}
