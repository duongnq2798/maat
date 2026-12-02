"use client";

import { formatInt } from "@/content/format";
import { useVault, type VaultView } from "./VaultDecisions";

/**
 * Row 2's plate, its lamp: whether the row's counts are the ones this build records, read from Base now, or kept because
 * Base could not be read. It reads the landing's one vault read (VaultDecisionsProvider), so it adds no request. The
 * counts in the row never move: they are the recorded Decisions, split by sender, which a live read cannot split again;
 * a Decision on Base after this build shows here as "+k since build".
 */
export function lampWords(view: VaultView, recorded: number): string {
  if (view.status === "reading") return "Base · recorded in this build, reading…";
  if (view.status === "recorded") return "Base unreachable · recorded counts";
  const more = view.total - recorded;
  const block = view.head === null ? "" : ` to block ${formatInt(Number(view.head))}`;
  return `Base · live${block}${more > 0 ? ` · +${formatInt(more)} since build` : ""}`;
}

/** The longest words the lamp can show, which the plate keeps room for. */
const ROOM = "Base · live to block 99,999,999 · +99 since build";

/**
 * The lamp. Every state's words sit in one grid cell, the longest one's unseen under the current one (drawn from an
 * attribute, aria-hidden), so the plate is as tall as its longest state at any width and nothing under it moves when the
 * read lands or fails (CLS 0). The dot is hollow while the counts are the recorded ones, solid once Base is read.
 */
export function WeighbookLive({ recorded }: { recorded: number }) {
  const view = useVault();
  return (
    <span data-wb-lamp={view.status} className="wb-lamp">
      <span className="[grid-area:1/1]">
        <span aria-hidden="true" className="wb-dot" />
        {lampWords(view, recorded)}
        {view.status === "recorded" && view.retry ? (
          <>
            {" "}
            <button type="button" onClick={view.retry} className="wb-retry">
              Read again
            </button>
          </>
        ) : null}
      </span>
      <span
        aria-hidden="true"
        data-room={ROOM}
        className="invisible [grid-area:1/1] before:content-[attr(data-room)]"
      />
    </span>
  );
}
