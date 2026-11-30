import { etDateTime, gapBps, gapSide, type LargestGap, NOT_A_TRADE_IDEA, SPOT_NOT_TWAP } from "@/content/gap-index";
import { GAP_TONE, GapPlot, gapPrices } from "./GapChart";
import { gapPanelId } from "./ids";
import { INLINE_LINK } from "./WindowTable";

/**
 * /gap-index's lead figure, under its h1 and above the list of what the index measures: the largest gap of the latest
 * edition that measured one (content/gap-index LEAD_GAP), drawn as its window's chart draws it, X style, with the
 * edition's dates and the line that a gap is not a trade idea. Its link opens that token's tab in its window. The page's
 * link preview (lib/card/gap-og.ts) shows the same gap, so a shared link opens on what its card showed.
 */
export function LeadGap({ lead }: { lead: LargestGap }) {
  const { edition: e, window: w, row } = lead;
  const g = row.largestGap;
  const side = gapSide(g);
  return (
    <figure data-lead-gap className="card m-0 flex min-w-0 max-w-[820px] flex-col gap-5 p-5 sm:p-7">
      <div className="flex flex-col gap-1">
        <p data-lead-edition className="m-0 text-balance text-[13px] text-ink-2">
          Edition {e.edition} · {e.title}
        </p>
        <span className="mt-2 font-mono text-[11px] uppercase tracking-[0.06em] text-ink-2">Largest gap</span>
        <p data-gap-value className={`m-0 text-[clamp(40px,7vw,56px)] font-semibold leading-none tracking-[-0.04em] ${GAP_TONE[side]}`}>
          {gapBps(g)}
        </p>
        <p className="m-0 mt-1 text-[14px] text-ink-body">
          <strong className="font-semibold text-ink">{row.symbol}</strong> pool {side} the held answer
          <span className="text-ink-2">
            {" · "}
            <span className="whitespace-nowrap">{etDateTime(g.ts)}</span>
          </span>
        </p>
        <p data-gap-prices className="m-0 font-mono text-[12px] text-ink-2">
          {gapPrices(g)}
        </p>
      </div>
      <GapPlot row={row} window={w} gradient="gap-fill-lead" />
      <figcaption className="m-0 text-[13px] leading-relaxed text-ink-2">
        <strong className="font-semibold text-ink">{NOT_A_TRADE_IDEA}</strong> No token in any window of edition {e.edition}{" "}
        had a larger one. The gap compares {SPOT_NOT_TWAP}, with the answer the feed held.{" "}
        <a href={`#${gapPanelId(w.id, row.symbol)}`} className={INLINE_LINK}>
          {row.symbol} in its window, with its blocks
        </a>
      </figcaption>
    </figure>
  );
}
