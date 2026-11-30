import { chartGeometry } from "@/components/gap/GapChart";
import { NAV_TOKENS } from "@/content/b20-nav";
import { formatInt } from "@/content/format";
import { etDateTime, gapBps, gapSide, LEAD_GAP, type LargestGap, NOT_A_TRADE_IDEA } from "@/content/gap-index";
import { PAGE_CARDS, pageOgAlt, pageOgImage } from "@/content/page-cards";
import { GAP_FOOTER } from "./gap";

// /gap-index's link preview (app/og/gap-index.png/route.ts, drawn by brand/gap-og.tsx): the gap the page opens on, the
// largest of the latest edition that measured one (content/gap-index LEAD_GAP), with the edition's dates, its window's
// chart and the line that a gap is not a trade idea. Every value is the page's own, from the committed edition file:
// test/gap-og.test.ts holds them to it. An edition is a closed date range, so the card cannot go stale until the next
// edition is published, and the build that publishes it draws the card again.

export interface GapOgModel {
  /** The page's h1, beside the lockup, as the other page cards name their page. */
  heading: string;
  /** "Edition 0 · Three weekends, 6 to 23 November 2026": the edition's number and its title, which gives its dates. */
  edition: string;
  /** "−1,411 bps", with a true minus. */
  value: string;
  side: "above" | "below" | "at";
  symbol: string;
  /** The token's name in content/b20-nav.ts, or null. */
  name: string | null;
  /** "pool below the held answer". */
  sideText: string;
  /** When the pool printed the gap: "Sat 14 Nov 17:49 ET". */
  at: string;
  /** The window's close and open, under the chart: "Fri 13 Nov 16:00 ET", "Mon 16 Nov 09:30 ET". */
  ends: readonly [string, string];
  /** The page's chart paths in its 1000x300 viewBox, or null when there is no point to plot. */
  chart: ReturnType<typeof chartGeometry>;
  line: typeof NOT_A_TRADE_IDEA;
  /** "Recorded from Base mainnet through block 61,273,559": the edition's head block. */
  recorded: string;
  /** voice.md's footer for a data image that shows a stock token. */
  footer: typeof GAP_FOOTER;
}

/** The legend's two keys, short enough for a link preview; the page's chart spells them out (GapChart POOL_KEY, FEED_KEY). */
export const GAP_OG_KEYS = { pool: "Pool price", feed: "Feed answer, dashed while held" } as const;

export function gapOgModel(lead: LargestGap): GapOgModel {
  const { edition: e, window: w, row } = lead;
  const g = row.largestGap;
  const side = gapSide(g);
  return {
    heading: PAGE_CARDS["/gap-index"].heading,
    edition: `Edition ${e.edition} · ${e.title}`,
    value: gapBps(g),
    side,
    symbol: row.symbol,
    name: NAV_TOKENS.find((t) => t.symbol === row.symbol)?.name ?? null,
    sideText: `pool ${side} the held answer`,
    at: etDateTime(g.ts),
    ends: [w.closeLabel, w.openLabel],
    chart: chartGeometry(row, w),
    line: NOT_A_TRADE_IDEA,
    recorded: `Recorded from Base mainnet through block ${formatInt(e.head.block)}`,
    footer: GAP_FOOTER,
  };
}

/** The card's alt text: what it shows, in reading order. */
export function gapOgAlt(m: GapOgModel): string {
  const token = m.name ? `${m.symbol} (${m.name})` : m.symbol;
  return (
    `Maat's mark and the page's name, ${m.heading}. ${m.edition}. Largest gap: ${token}, ${m.value}, ${m.sideText}, ` +
    `${m.at}, in the window ${m.ends[0]} → ${m.ends[1]}, with a line chart of the pool price over the feed's answer. ` +
    `${m.line} ${m.recorded}. ${m.footer}`
  );
}

/** The model of the card the site draws, or null when no published edition measured a gap: then the page's text card. */
export const GAP_OG = LEAD_GAP ? gapOgModel(LEAD_GAP) : null;

/** /gap-index's card as its metadata names it: /og/gap-index.png, with the alt text of what it draws. */
export function gapIndexOgImage() {
  return { ...pageOgImage("/gap-index"), alt: GAP_OG ? gapOgAlt(GAP_OG) : pageOgAlt("/gap-index") };
}
