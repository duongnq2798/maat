import { formatInt } from "@/content/format";

/**
 * Row 2's lamp, as words and a face, shared by the landing's lamp (WeighbookLive, which reads the landing's vault read)
 * and /proof's (ProofLamp, which reads the Decision logs /proof's own count reads). No hooks and no client directive:
 * each page's lamp module brings it into its own chunk.
 *
 * - "reading": the read is under way (or JavaScript has not run yet), and the counts are the ones this build records;
 * - "live": Base was read to `head`, and `total` Decisions are on it;
 * - "recorded": the read failed, so the counts are the recorded ones;
 * - "build": the page reads no vault (nothing to read yet), so the counts are this build's, and nothing is under way.
 */
export interface LampView {
  status: "reading" | "live" | "recorded" | "build";
  /** How many Decisions the read found on Base (live), or the recorded count. */
  total: number;
  /** The block the live read reached, decimal, or null before one lands. */
  head: string | null;
}

/**
 * The lamp's words. The counts in the row never move: they are the recorded Decisions, split by sender, which a live
 * read of the totals cannot split again; a Decision on Base after this build shows here as "+k since build".
 */
export function lampWords(view: LampView, recorded: number): string {
  if (view.status === "build") return "Base · recorded in this build";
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
export function LampFace({ view, recorded, retry }: { view: LampView; recorded: number; retry?: (() => void) | null }) {
  return (
    <span data-wb-lamp={view.status} className="wb-lamp">
      <span className="[grid-area:1/1]">
        <span aria-hidden="true" className="wb-dot" />
        {lampWords(view, recorded)}
        {view.status === "recorded" && retry ? (
          <>
            {" "}
            <button type="button" onClick={retry} className="wb-retry">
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
