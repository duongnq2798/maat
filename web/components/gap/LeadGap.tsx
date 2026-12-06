import { etDateTime, gapBps, gapSide, type LargestGap, NOT_A_TRADE_IDEA, SPOT_NOT_TWAP } from "@/content/gap-index";
import { GAP_TONE, GapPlot, gapPrices } from "./GapChart";
import { gapPanelId } from "./ids";
import { INLINE_LINK } from "./WindowTable";

/**
 * /gap-index's lead figure, under its h1, above the list of what the index measures on a phone and beside it from
 * 1024 px: the largest gap of the latest
 * edition that measured one (content/gap-index LEAD_GAP), drawn as its window's chart draws it, X style, then a caption
 * with the line that a gap is not a trade idea and the edition's number and dates. Its link opens that token's tab in
 * its window. The page's link preview (lib/card/gap-og.ts) shows the same gap, so a shared link opens on what its card
 * showed.
 */
export function LeadGap({ lead }: { lead: LargestGap }) {
  const { edition: e, window: w, row } = lead;
  const g = row.largestGap;
  const side = gapSide(g);
  return (
    <figure data-lead-gap className="card m-0 flex min-w-0 max-w-[820px] flex-col gap-5 p-5 sm:p-7 lg:max-w-none">
      {/* Every line above the plot keeps its line count whichever face draws it, so the plot does not move when Geist
          arrives after the first paint: the free-text edition line closes the caption, the figure's last line, and on a
          phone the time takes its own line, with the dot only where it shares one. */}
      <div className="flex flex-col gap-1">
        <span className="font-mono text-[11px] uppercase tracking-[0.06em] text-ink-2">Largest gap</span>
        <p data-gap-value className={`m-0 text-[clamp(40px,7vw,56px)] font-semibold leading-none tracking-[-0.04em] ${GAP_TONE[side]}`}>
          {gapBps(g)}
        </p>
        <p className="m-0 mt-1 text-[14px] text-ink-body">
          <strong className="font-semibold text-ink">{row.symbol}</strong> pool {side} the held answer{" "}
          <br className="sm:hidden" />
          <span className="whitespace-nowrap text-ink-2">
            <span className="max-sm:hidden">· </span>
            {etDateTime(g.ts)}
          </span>
        </p>
        <p data-gap-prices className="m-0 font-mono text-[12px] text-ink-2">
          {gapPrices(g)}
        </p>
      </div>
      <GapPlot row={row} window={w} gradient="gap-fill-lead" grow />
      <figcaption className="m-0 flex flex-col gap-2 text-[13px] leading-relaxed text-ink-2">
        <p className="m-0">
          <strong className="font-semibold text-ink">{NOT_A_TRADE_IDEA}</strong> No token in any window of edition{" "}
          {e.edition} had a larger one. The gap compares {SPOT_NOT_TWAP}, with the answer the feed held.{" "}
          <a href={`#${gapPanelId(w.id, row.symbol)}`} className={INLINE_LINK}>
            {row.symbol} in its window, with its blocks
          </a>
        </p>
        {/* On a phone the number and the title take a line each, so the title alone is what may wrap. */}
        <p data-lead-edition className="m-0 text-balance">
          Edition {e.edition}
          <span className="max-sm:hidden"> · </span>
          <br className="sm:hidden" />
          {e.title}
        </p>
      </figcaption>
    </figure>
  );
}
