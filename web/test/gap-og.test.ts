// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { SatoriNode } from "satori";
import { describe, expect, it } from "vitest";
import { GET } from "@/app/og/gap-index.png/route";
import { GAP_OG_CHART, gapOgChartSvg, gapOgSvg, renderGapIndexOg } from "@/brand/gap-og";
import { pngSize, renderPageOg } from "@/brand/render";
import { chartGeometry } from "@/components/gap/GapChart";
import { NAV_TOKENS } from "@/content/b20-nav";
import { civilFromDays, localTime } from "@/content/calendar";
import { formatInt } from "@/content/format";
import { etDateTime, LEAD_GAP, largestGap, NOT_A_TRADE_IDEA, PUBLISHED, TAB_ORDER } from "@/content/gap-index";
import { EDITIONS, editionWindows } from "@/content/gap-index/editions";
import { pageOgImage } from "@/content/page-cards";
import { GAP_OG, GAP_OG_KEYS, gapIndexOgImage, gapOgAlt, gapOgModel } from "@/lib/card/gap-og";
import { EditionFileSchema, type EditionFile } from "@/lib/gap/schema";

// /gap-index's link preview (proposal 2026-11-30 "One Balance", X5): the largest gap of the current edition, its
// window's chart, the edition's dates and the line that a gap is not a trade idea. Every value on it is held here to the
// committed edition files, read from disk and worked out again without the page's selection.

const DIR = fileURLToPath(new URL("../content/gap-index/", import.meta.url));
const FILES: EditionFile[] = readdirSync(DIR)
  .filter((f) => /^edition-\d+\.json$/.test(f))
  .map((f) => EditionFileSchema.parse(JSON.parse(readFileSync(join(DIR, f), "utf8"))));

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** Two instants as days in New York, written as an edition's title writes them: "6 to 23 November 2026". */
function dayRange(fromTs: number, toTs: number): string {
  const [y1, m1, d1] = civilFromDays(localTime(fromTs).etDay);
  const [y2, m2, d2] = civilFromDays(localTime(toTs).etDay);
  const name = (m: number) => MONTHS[m - 1]!;
  if (y1 !== y2) return `${d1} ${name(m1)} ${y1} to ${d2} ${name(m2)} ${y2}`;
  if (m1 !== m2) return `${d1} ${name(m1)} to ${d2} ${name(m2)} ${y2}`;
  return `${d1} to ${d2} ${name(m2)} ${y2}`;
}

type Win = EditionFile["windows"][number];
type Complete = Extract<Win, { status: "complete" }>;
const MINUS = "−";

/** The largest gap of the latest edition file with one, worked out from the files alone: page order breaks a tie. */
function expectedLargest() {
  for (const e of [...FILES].sort((a, b) => b.edition - a.edition)) {
    const gaps = e.windows.flatMap((w, wi) =>
      w.status === "complete" ? w.tokens.filter((t) => t.largestGap).map((t) => ({ w, wi, t, g: t.largestGap! })) : [],
    );
    if (gaps.length === 0) continue;
    const max = Math.max(...gaps.map((x) => x.g.bps));
    const first = gaps.filter((x) => x.g.bps === max).sort((a, b) => a.wi - b.wi || TAB_ORDER.indexOf(a.t.symbol) - TAB_ORDER.indexOf(b.t.symbol))[0]!;
    return { e, ...first };
  }
  return null;
}

/** An edition built from another, with each complete window's gaps set by `bps` (null removes a gap). */
function withGaps(base: EditionFile, edition: number, bps: (w: Complete, symbol: string) => number | null): EditionFile {
  const copy = structuredClone(base);
  copy.edition = edition;
  for (const w of copy.windows) {
    if (w.status !== "complete") continue;
    for (const t of w.tokens) {
      if (!t.largestGap) continue;
      const n = bps(w, t.symbol);
      t.largestGap = n === null ? null : { ...t.largestGap, bps: n };
    }
  }
  return copy;
}

describe("the gap /gap-index opens on", () => {
  it("is the largest gap of the latest edition file that measured one, the first in page order on a tie", () => {
    const want = expectedLargest();
    expect(FILES.map((e) => e.edition).sort()).toEqual(PUBLISHED.map((e) => e.edition).sort());
    expect(want).not.toBeNull();
    expect(LEAD_GAP!.edition.edition).toBe(want!.e.edition);
    expect(LEAD_GAP!.window.id).toBe(want!.w.id);
    expect(LEAD_GAP!.row.symbol).toBe(want!.t.symbol);
    expect(LEAD_GAP!.row.largestGap).toEqual(want!.g);
  });

  it("is, for edition 0, MSTRc's gap in the window of 13 November, as the file holds it", () => {
    const e0 = PUBLISHED.find((e) => e.edition === 0)!;
    const lead = largestGap([e0])!;
    expect([lead.window.id, lead.row.symbol, lead.row.largestGap.bps, lead.row.largestGap.above]).toEqual(["2026-11-13", "MSTRc", 1411, false]);
    expect(gapOgModel(lead).value).toBe(`${MINUS}1,411 bps`);
  });

  it("prefers a later edition's smaller gap, skips an edition with none, and is null without any", () => {
    const e0 = PUBLISHED.find((e) => e.edition === 0)!;
    const small = withGaps(e0, 1, () => 1);
    expect(largestGap([e0, small])!.edition.edition).toBe(1);
    expect(largestGap([e0, small])!.row.largestGap.bps).toBe(1);
    const none = withGaps(e0, 1, () => null);
    expect(largestGap([e0, none])!.edition.edition).toBe(0);
    const pending = { ...structuredClone(e0), edition: 2, windows: e0.windows.map((w) => ({ status: "pending" as const, id: w.id, closeTs: w.closeTs, openTs: w.openTs, closeLabel: w.closeLabel, openLabel: w.openLabel })) } as EditionFile;
    expect(largestGap([pending, e0])!.edition.edition).toBe(0);
    expect(largestGap([none, pending])).toBeNull();
    expect(largestGap([])).toBeNull();
  });

  it("keeps the first gap in page order on a tie: the first window, then the basket's order", () => {
    const e0 = PUBLISHED.find((e) => e.edition === 0)!;
    const tie = largestGap([withGaps(e0, 0, () => 7)])!;
    const first = e0.windows.find((w): w is Complete => w.status === "complete")!;
    expect(tie.window.id).toBe(first.id);
    expect(tie.row.symbol).toBe(TAB_ORDER.find((s) => first.tokens.find((t) => t.symbol === s)?.largestGap)!);
  });
});

describe("the card's model", () => {
  const want = expectedLargest()!;
  const m = GAP_OG!;

  it("carries every value from the edition file: its number, title, window, token, gap, time and head block", () => {
    const { e, w, t, g } = want;
    const side = g.bps === 0 ? "at" : g.above ? "above" : "below";
    expect(m.heading).toBe("Weekend Gap Index");
    expect(m.edition).toBe(`Edition ${e.edition} · ${e.title}`);
    expect(m.value).toBe(g.bps === 0 ? "0 bps" : `${g.above ? "+" : MINUS}${formatInt(g.bps)} bps`);
    expect(m.side).toBe(side);
    expect(m.symbol).toBe(t.symbol);
    expect(m.name).toBe(NAV_TOKENS.find((x) => x.symbol === t.symbol)?.name ?? null);
    expect(m.sideText).toBe(`pool ${side} the held answer`);
    expect(m.at).toBe(etDateTime(g.ts));
    expect(m.ends).toEqual([w.closeLabel, w.openLabel]);
    expect(m.chart).toEqual(chartGeometry(t, w as Complete));
    expect(m.recorded).toBe(`Recorded from Base mainnet through block ${formatInt(e.head.block)}`);
  });

  // The card and the page's figure print the edition's dates from its title, a free text: each title is held to the
  // edition's windows, so it cannot give other dates, or none (test/gap-page.test.tsx holds the figure to the same title).
  it("gives, in the edition's title, its dates: from its first window's close to its last window's open, in New York", () => {
    const defs = EDITIONS.map((d) => ({ edition: d.edition, title: d.title, windows: editionWindows(d) }));
    for (const e of [...FILES, ...defs]) {
      expect(e.windows.length, `edition ${e.edition}`).toBeGreaterThan(0);
      expect(e.title, `edition ${e.edition}`).toMatch(new RegExp(`, ${dayRange(e.windows[0]!.closeTs, e.windows.at(-1)!.openTs)}$`));
    }
    expect(m.edition.endsWith(dayRange(want.e.windows[0]!.closeTs, want.e.windows.at(-1)!.openTs))).toBe(true);
    expect(dayRange(Date.UTC(2026, 11, 31, 21) / 1000, Date.UTC(2027, 0, 4, 14, 30) / 1000)).toBe("31 December 2026 to 4 January 2027");
  });

  it("carries the two lines voice.md requires on a data image of a stock token", () => {
    expect(m.line).toBe("A gap is not a trade idea.");
    expect(NOT_A_TRADE_IDEA).toBe("A gap is not a trade idea.");
    expect(m.footer).toBe("Data, not a signal. Not offered to US persons.");
  });

  it("is named in /gap-index's metadata with alt text that reads the card in order", () => {
    const image = gapIndexOgImage();
    expect(image).toEqual({ ...pageOgImage("/gap-index"), alt: gapOgAlt(m) });
    const parts = [m.heading, m.edition, m.value, m.sideText, m.at, m.ends[0], m.ends[1], m.line, m.recorded, m.footer];
    const at = parts.map((p) => image.alt.indexOf(p));
    expect(at.every((i) => i >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });
});

describe("the card", () => {
  const m = GAP_OG!;

  it("draws every value inside the landing image's margins, and no path, URL or claim of safety", async () => {
    const texts: { text: string; left: number; top: number; right: number; bottom: number }[] = [];
    const images: { width: number; height: number }[] = [];
    const svg = await gapOgSvg(m, (n: SatoriNode) => {
      if (n.textContent) texts.push({ text: n.textContent, left: n.left, top: n.top, right: n.left + n.width, bottom: n.top + n.height });
      if (n.type === "img") images.push({ width: n.width, height: n.height });
    });
    expect(svg.startsWith("<svg")).toBe(true);
    const drawn = texts.map((t) => t.text);
    for (const part of ["maat", m.heading, m.edition, "LARGEST GAP", m.value, m.symbol, m.sideText, m.at, m.ends[0], m.ends[1], GAP_OG_KEYS.pool, GAP_OG_KEYS.feed, m.line, m.recorded, m.footer]) {
      expect(drawn, part).toContain(part);
    }
    if (m.name) expect(drawn).toContain(m.name);
    for (const t of texts) {
      expect(t.left, t.text).toBeGreaterThanOrEqual(72);
      expect(t.right, t.text).toBeLessThanOrEqual(1200 - 72);
      expect(t.top, t.text).toBeGreaterThanOrEqual(64);
      expect(t.bottom, t.text).toBeLessThanOrEqual(630 - 64);
    }
    // No two lines of text overlap.
    for (const [i, a] of texts.entries()) {
      for (const b of texts.slice(i + 1)) {
        const apart = a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top;
        expect(apart, `${a.text} / ${b.text}`).toBe(true);
      }
    }
    // The lockup's mark, the chart and its two keys.
    expect(images).toContainEqual(GAP_OG_CHART);
    expect(images).toHaveLength(4);
    // voice.md: no file path or RPC URL in an image.
    const all = drawn.join(" ");
    expect(all).not.toMatch(/https?:|\.json|web\/|rpc/i);
    expect(all).not.toMatch(/safe/i);
  }, 30_000);

  it("draws the window's chart X style: the pool line over a fading fill, the feed dashed while held, a dot at the end", () => {
    const svg = gapOgChartSvg(m);
    const geo = m.chart!;
    expect(svg).toContain(`width="${GAP_OG_CHART.width}" height="${GAP_OG_CHART.height}"`);
    expect(svg).toMatch(/<linearGradient id="fade"[^>]*>.*stop-opacity="0\.18".*stop-opacity="0"/);
    expect(svg).toContain('fill="url(#fade)"');
    expect(svg).toContain("stroke-dasharray");
    expect((svg.match(/<circle /g) ?? []).length).toBe(geo.last ? 2 : 0);
    // One drawn point for each point the page's pool line has.
    const pool = /<path d="([^"]+)" fill="none" stroke="[^"]+" stroke-width="3"/.exec(svg)![1]!;
    expect((pool.match(/[ML]/g) ?? []).length).toBe((geo.line.match(/[ML]/g) ?? []).length);
    expect((geo.line.match(/[ML]/g) ?? []).length).toBe(want().t.series.pool.length);
  });

  it("is what /og/gap-index.png serves: a 1200 x 630 PNG drawn at build time", async () => {
    const png = await renderGapIndexOg();
    expect(pngSize(png)).toEqual({ width: 1200, height: 630 });
    const res = await GET();
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(Buffer.from(await res.arrayBuffer()).equals(png)).toBe(true);
  }, 30_000);

  it("falls back to the page's text card while no published edition has measured a gap", async () => {
    expect((await renderGapIndexOg(null)).equals(await renderPageOg("/gap-index"))).toBe(true);
  }, 30_000);
});

const want = () => expectedLargest()!;
