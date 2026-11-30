import satori, { type SatoriOptions } from "satori";
import { GAP_OG, GAP_OG_KEYS, type GapOgModel } from "../lib/card/gap-og";
import { OG_IMAGE_SIZE } from "../lib/docs/og";
import { caps, MONO } from "./card";
import { GAP_CARD_TONE, scalePath } from "./gap-card";
import { PALETTE } from "./mark";
import { dataUri, fonts, Grid, Lockup, png, renderPageOg } from "./render";

// /gap-index's link preview (lib/card/gap-og.ts): the page's largest gap, its window's chart X style (the pool line over
// a fill that fades out, the feed as a thin line dashed while held), the edition's dates and the line that a gap is not
// a trade idea, inside the landing image's 64 x 72 px margins. The figures are the page's; only the drawing is the card's.

/** The chart's size on the card. */
export const GAP_OG_CHART = { width: 600, height: 214 } as const;
/** Room around the plot inside the chart image, as brand/gap-card.tsx keeps, so the end dot and the strokes are never cut. */
const INSET = 10;
const r1 = (n: number) => Math.round(n * 10) / 10;

/** The pool line's hue: the accent only above the held answer; on an image Maat shares, orange means only a refusal. */
const toneOf = (m: GapOgModel) => GAP_CARD_TONE[m.side];

/** The window's chart, at the card's size: the pool line over its fading fill, the feed in ink-2, dashed while held. */
export function gapOgChartSvg(m: GapOgModel): string {
  const { width, height } = GAP_OG_CHART;
  const geo = m.chart;
  const w = width - 2 * INSET;
  const h = height - 2 * INSET;
  const tone = toneOf(m);
  const parts: string[] = [];
  if (geo) {
    if (geo.fill) {
      parts.push(
        `<defs><linearGradient id="fade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${tone}" stop-opacity="0.18"/><stop offset="1" stop-color="${tone}" stop-opacity="0"/></linearGradient></defs>`,
        `<path d="${scalePath(geo.fill, w, h)}" fill="url(#fade)" stroke="none"/>`,
      );
    }
    const feed = `fill="none" stroke="${PALETTE.ink2}" stroke-width="2"`;
    if (geo.solid) parts.push(`<path d="${scalePath(geo.solid, w, h)}" ${feed}/>`);
    if (geo.dashed) parts.push(`<path d="${scalePath(geo.dashed, w, h)}" ${feed} stroke-dasharray="8 6"/>`);
    if (geo.line) parts.push(`<path d="${scalePath(geo.line, w, h)}" fill="none" stroke="${tone}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>`);
    if (geo.last) {
      const x = r1(INSET + (geo.last[0] * w) / 1000);
      const y = r1(INSET + (geo.last[1] * h) / 300);
      parts.push(`<circle cx="${x}" cy="${y}" r="7.5" fill="${PALETTE.paper}"/><circle cx="${x}" cy="${y}" r="5" fill="${tone}"/>`);
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${parts.join("")}</svg>`;
}

/** A legend key, drawn like the series it names: solid for the pool, dashed for the feed. */
function keySvg(color: string, dashed: boolean): string {
  const dash = dashed ? ' stroke-dasharray="4 4"' : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="10" viewBox="0 0 28 10"><path d="M2 5H26" stroke="${color}" stroke-width="${dashed ? 2 : 3}" stroke-linecap="round"${dash}/></svg>`;
}

const small = { fontFamily: MONO, fontWeight: 500, fontSize: 17, color: PALETTE.ink2 } as const;

function Chart({ m }: { m: GapOgModel }) {
  const { width, height } = GAP_OG_CHART;
  if (!m.chart) {
    return (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width, height, border: `2px dashed ${PALETTE.line}`, borderRadius: 16 }}>
        <span style={small}>No point to plot</span>
      </div>
    );
  }
  return (
    <div style={{ display: "flex", flexDirection: "column", width }}>
      <img src={dataUri(gapOgChartSvg(m))} width={width} height={height} />
      <div style={{ display: "flex", justifyContent: "space-between", marginTop: 4 }}>
        <span style={small}>{m.ends[0]}</span>
        <span style={small}>{m.ends[1]}</span>
      </div>
      <div style={{ display: "flex", gap: 28, marginTop: 12 }}>
        {m.chart.line ? (
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <img src={dataUri(keySvg(toneOf(m), false))} width={28} height={10} />
            <span style={{ ...small, fontFamily: "Geist" }}>{GAP_OG_KEYS.pool}</span>
          </div>
        ) : null}
        {m.chart.solid || m.chart.dashed ? (
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <img src={dataUri(keySvg(PALETTE.ink2, true))} width={28} height={10} />
            <span style={{ ...small, fontFamily: "Geist" }}>{GAP_OG_KEYS.feed}</span>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function GapOg({ m }: { m: GapOgModel }) {
  return (
    <div
      style={{
        width: OG_IMAGE_SIZE.width,
        height: OG_IMAGE_SIZE.height,
        display: "flex",
        position: "relative",
        backgroundColor: PALETTE.paper,
        fontFamily: "Geist",
        color: PALETTE.ink,
      }}
    >
      <Grid />
      <div style={{ position: "relative", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "64px 72px", width: OG_IMAGE_SIZE.width }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <Lockup mark={44} />
            <span style={{ fontSize: 31, fontWeight: 500, letterSpacing: "-0.03em", color: PALETTE.ink2 }}>{m.heading}</span>
          </div>
          <span style={{ fontSize: 24, fontWeight: 500, letterSpacing: "-0.01em", color: PALETTE.ink }}>{m.edition}</span>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
          <div style={{ display: "flex", flexDirection: "column", width: 420 }}>
            <span style={{ ...caps, fontSize: 18 }}>LARGEST GAP</span>
            <span style={{ fontSize: 96, fontWeight: 600, letterSpacing: "-0.045em", lineHeight: 1, marginTop: 10, color: toneOf(m) }}>{m.value}</span>
            <div style={{ display: "flex", alignItems: "baseline", gap: 12, marginTop: 18 }}>
              <span style={{ fontSize: 30, fontWeight: 600, letterSpacing: "-0.02em" }}>{m.symbol}</span>
              {m.name ? <span style={{ fontSize: 22, color: PALETTE.ink2 }}>{m.name}</span> : null}
            </div>
            <span style={{ fontSize: 22, fontWeight: 500, marginTop: 6 }}>{m.sideText}</span>
            <span style={{ fontSize: 22, fontWeight: 500, marginTop: 2, color: PALETTE.ink2 }}>{m.at}</span>
          </div>
          <Chart m={m} />
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end" }}>
          <span style={{ fontSize: 32, fontWeight: 600, letterSpacing: "-0.03em", color: PALETTE.accent }}>{m.line}</span>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 4 }}>
            <span style={small}>{m.recorded}</span>
            <span style={{ ...small, fontFamily: "Geist", fontSize: 18 }}>{m.footer}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

/** The card of `m` as SVG. `onNodeDetected` gets the box of every element, so a test can see what it shows and where. */
export function gapOgSvg(m: GapOgModel, onNodeDetected?: SatoriOptions["onNodeDetected"], f: SatoriOptions["fonts"] = fonts()): Promise<string> {
  return satori(<GapOg m={m} />, { ...OG_IMAGE_SIZE, fonts: f, onNodeDetected });
}

/**
 * /gap-index's link preview as a PNG, drawn when the site is built (app/og/gap-index.png/route.ts): the gap card, or the
 * page's text card while no published edition has measured a gap.
 */
export async function renderGapIndexOg(model: GapOgModel | null = GAP_OG): Promise<Buffer> {
  if (!model) return renderPageOg("/gap-index");
  return png(await gapOgSvg(model), OG_IMAGE_SIZE.width);
}
