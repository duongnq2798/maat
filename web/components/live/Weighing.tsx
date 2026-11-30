import type { CSSProperties } from "react";
import { Balance } from "@/components/instrument/Balance";
import type { LiveState } from "@/lib/live/freshness";
import { formatBlock } from "@/lib/live/format";
import { WEIGH_INTENT } from "@/lib/live/snapshot";
import { opensText, tipAtMs, weighMarks } from "@/lib/live/weigh";

/** The intent the Balance weighs, in the fork card's words: "BUY NVDAc · $1". */
export const WEIGH_LABEL = `${WEIGH_INTENT.action} ${WEIGH_INTENT.symbol} · $${WEIGH_INTENT.usd}`;
/** What the Weighing says while no answer of the vault is on screen: no verdict, ever. */
export const WEIGH_READING = "reading Base…";
export const WEIGH_FAILED = "the vault did not answer";

/** Nine unlit ticks: the frame before the vault answers. */
const UNLIT = weighMarks("OK", false);

/**
 * The Weighing (WOW plan V1): the landing's Readout weighs one intent, WEIGH_INTENT, on the vault itself. Each reading
 * of the page's snapshot asks MandateVault.previewIntent at the reading's block, and the Balance draws the answer: the
 * ticks of the checks it passed light 01 to k, the beam tips at the check that refused it, then the plate stamps the
 * answer, on one CSS schedule that the `weighing` class starts (app/globals.css), so a film capture can step it.
 *
 * It is two direct children of the Readout, which places them (.weigh-grid): the figure, aria-hidden, and the caption,
 * which says it all in words. The intent leads the caption from sm; below sm, where the caption is narrow, it sits
 * under the Balance and the caption keeps it for screen readers. Until an answer is on screen (the first read, a read
 * the visitor asked for with "Weigh again", or no answer at all) the beam is level, every tick is unlit, and the caption
 * names no verdict. A new answer with another reason replays the weighing; a new block with the same answer moves only
 * the block number. The base style is the final frame, so reduced motion shows it at once.
 */
export function Weighing({ state, refreshing }: { state: LiveState; refreshing: boolean }) {
  const shown = state.status === "reading" || state.status === "error" || refreshing ? null : state.reading.snapshot;
  const reason = shown?.preview ?? null;
  const marks = reason === null ? UNLIT : weighMarks(reason);
  const tip = { "--tip-at": `${tipAtMs(marks)}ms` } as CSSProperties;
  // A read in flight is reading Base, never a failure: Retry after a failed first read says "reading Base…" too.
  const failed = !refreshing && (shown !== null || state.status === "error");
  return (
    <>
      <div
        key={reason ?? "none"}
        aria-hidden="true"
        data-weigh-figure=""
        style={reason === null ? undefined : tip}
        className={reason === null ? "flex flex-col items-center gap-1" : "weighing flex flex-col items-center gap-1"}
      >
        <Balance verdict={reason === null ? "reading" : reason === "OK" ? "allowed" : "refused"} checks={marks} tone="inverse" size={64} />
        <span data-label={WEIGH_LABEL} className="balance-label font-mono text-[10px] leading-3 text-lcd-2 sm:hidden" />
      </div>
      <div
        data-weigh-caption=""
        data-weigh={reason ?? (failed ? "failed" : "reading")}
        className="flex min-w-0 flex-col items-start gap-1 font-mono text-[11px] leading-4 text-lcd-2 sm:min-h-[34px] sm:flex-row sm:flex-wrap sm:content-start sm:items-center sm:gap-x-3 sm:gap-y-0"
      >
        <span data-weigh-intent="" className="max-sm:sr-only">
          {WEIGH_LABEL}
        </span>
        {reason === null ? (
          <span>{failed ? WEIGH_FAILED : WEIGH_READING}</span>
        ) : (
          <>
            <span
              data-weigh-verdict={reason === "OK" ? "allowed" : "refused"}
              style={tip}
              className={`weigh-stamp rounded-md border px-1.5 text-[12px] font-semibold leading-4 ${
                reason === "OK" ? "border-pass-lit text-pass-lit" : "border-refuse-lit text-refuse-lit"
              }`}
            >
              {reason === "OK" ? "Allowed" : "Refused"} · {reason}
            </span>
            {reason === "MARKET_CLOSED" ? (
              <span data-weigh-opens="" className="inline-flex items-center gap-1.5">
                <span aria-hidden="true" className="weigh-hatch h-2 w-4 rounded-[2px]" />
                {opensText(shown!.timestamp)}
              </span>
            ) : null}
            {/* The label wraps only between its parts, never inside the block number or "not a Decision". */}
            <span data-weigh-plate="" className="sm:basis-full">
              PREVIEW · eth_call at <span className="whitespace-nowrap">block {formatBlock(shown!.block)}</span> ·{" "}
              <span className="whitespace-nowrap">not a Decision</span>
            </span>
          </>
        )}
      </div>
    </>
  );
}
