import type { ReactNode } from "react";
import { balanceSvg, caps, MONO } from "../card";
import { dataUri, Grid, Lockup, markSvg } from "../render";
import type { HexLines, Verdict } from "../../lib/banner/model";
import { qrMatrix, qrSide, qrSvg } from "../../lib/banner/qr";
import { capsWidth, labelBox, MASK, railDrawing, railSvg, type RailPalette } from "../../lib/banner/rail";
import type { RailModel } from "../../lib/banner/model";
import { CANVASES, SIGNAL, tiersOf, type CanvasName, type Tier, type TierName } from "../../lib/banner/tokens";
import { DOMAIN } from "../../lib/banner/copy";

// The parts every banner is built from (design.md 2.4): the frame, the rail, the claim's type, the chips, the receipt's
// paper, the QR and the footer. Satori lays them out: flex boxes and inline styles only, every colour a Signal token.

export interface Theme {
  name: "light" | "ink";
  ground: string;
  grid: boolean;
  text: string;
  text2: string;
  chipLine: string;
  proof: string;
  rail: RailPalette;
}

export const LIGHT: Theme = {
  name: "light",
  ground: SIGNAL.ground,
  grid: true,
  text: SIGNAL.ink,
  text2: SIGNAL.ink2,
  chipLine: SIGNAL.lineStrong,
  proof: SIGNAL.accent,
  rail: {
    baseline: SIGNAL.ink3,
    band: SIGNAL.accentSoft,
    allowed: SIGNAL.accent,
    refused: SIGNAL.refuse,
    plain: SIGNAL.ink3,
    hero: SIGNAL.ink,
    cell: SIGNAL.paper,
    cellLine: SIGNAL.lineStrong,
    team: SIGNAL.ink,
    text: SIGNAL.ink,
    caption: SIGNAL.ink2,
    mask: SIGNAL.ground,
  },
};

/** The dark variant (design.md 2.10, the owner's call): flat ink, white text, accent only inside the white paper. */
export const INK: Theme = {
  name: "ink",
  ground: SIGNAL.ink,
  grid: false,
  text: SIGNAL.paper,
  text2: SIGNAL.ink3,
  chipLine: SIGNAL.ink2,
  proof: SIGNAL.paper,
  rail: {
    baseline: SIGNAL.ink2,
    band: SIGNAL.ink2,
    allowed: SIGNAL.paper,
    refused: SIGNAL.refuse,
    plain: SIGNAL.ink2,
    hero: SIGNAL.paper,
    cell: SIGNAL.ink,
    cellLine: SIGNAL.ink2,
    team: SIGNAL.paper,
    text: SIGNAL.paper,
    caption: SIGNAL.ink3,
    mask: SIGNAL.ink,
  },
};

/** The Balance's tick colours on a banner: Signal tokens, never the instrument lamps. */
export const BANNER_TICKS = { PASS: SIGNAL.accent, FAIL: SIGNAL.refuse, SKIP: SIGNAL.lineStrong } as const;

export const tier = (canvas: CanvasName, name: TierName): Tier => tiersOf(canvas)[name];

/** A tier as satori style. */
export function type(canvas: CanvasName, name: TierName, color: string, extra: Record<string, unknown> = {}) {
  const t = tier(canvas, name);
  return {
    fontFamily: t.mono ? MONO : "Geist",
    fontWeight: t.weight,
    fontSize: t.size,
    letterSpacing: t.tracking,
    lineHeight: t.lineHeight,
    color,
    flexShrink: 0,
    ...extra,
  } as const;
}

/** A label: mono caps at the L tier, as brand/card.tsx `caps` sets it. */
export const label = (canvas: CanvasName, color: string, extra: Record<string, unknown> = {}) => ({ ...caps, fontSize: tier(canvas, "L").size, lineHeight: 1.25, color, flexShrink: 0, ...extra });

/** A hex value at the L size, untracked, so its groups of four line up row by row. */
export const hexType = (canvas: CanvasName, color: string) => ({ fontFamily: MONO, fontWeight: 500, fontSize: tier(canvas, "L").size, lineHeight: 1.22, letterSpacing: "0em", color, flexShrink: 0 });

export function Frame({ canvas, theme, children }: { canvas: CanvasName; theme: Theme; children: ReactNode }) {
  const { width, height } = CANVASES[canvas];
  return (
    <div style={{ width, height, display: "flex", position: "relative", backgroundColor: theme.ground, fontFamily: "Geist", color: theme.text }}>
      {theme.grid ? <Grid /> : null}
      {children}
    </div>
  );
}

/** Absolutely placed box: x, y, width, height in canvas px. */
export function At({ x, y, w, h, children, column = true, style = {} }: { x: number; y: number; w: number; h?: number; children: ReactNode; column?: boolean; style?: Record<string, unknown> }) {
  return (
    <div style={{ position: "absolute", left: x, top: y, width: w, ...(h === undefined ? {} : { height: h }), display: "flex", flexDirection: column ? "column" : "row", ...style }}>
      {children}
    </div>
  );
}

export function Rail({ model, canvas, width, theme }: { model: RailModel; canvas: CanvasName; width: number; theme: Theme }) {
  const size = tier(canvas, "L").size;
  const d = railDrawing(model, width, size, theme.rail);
  return (
    <div key="rail" style={{ display: "flex", position: "relative", width, height: d.height, flexShrink: 0 }}>
      <img src={dataUri(railSvg(d))} width={d.width} height={d.height} style={{ position: "absolute", left: 0, top: 0 }} />
      {d.texts.map((t, i) => (
        <span
          key={i}
          style={{
            position: "absolute",
            top: t.y,
            // The span is the label's box: its text on a mask of ground, MASK px each side.
            ...(t.align === "end" ? { right: width - t.x } : t.align === "middle" ? { left: Math.round(t.x - labelBox(t.text, size) / 2) } : { left: t.x }),
            ...label(canvas, t.role === "label" || (t.role === "caption" && model.kind === "week") ? theme.rail.text : theme.rail.caption),
            whiteSpace: "nowrap",
            backgroundColor: theme.rail.mask,
            padding: `0 ${MASK}px`,
          }}
        >
          {t.text}
        </span>
      ))}
    </div>
  );
}

export function Chips({ chips, canvas, theme }: { chips: readonly string[]; canvas: CanvasName; theme: Theme }) {
  if (chips.length === 0) return null;
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 12, flexShrink: 0 }}>
      {chips.map((c) => (
        <span key={c} style={{ ...label(canvas, theme.text), padding: "8px 14px", border: `1.5px solid ${theme.chipLine}`, borderRadius: 8, lineHeight: 1.25 }}>
          {c}
        </span>
      ))}
    </div>
  );
}

/** The lockup at 40 and the domain, then the required line: under them, or on the same row (`inline`). */
export function Footer({ canvas, theme, line, inline = false }: { canvas: CanvasName; theme: Theme; line: string; inline?: boolean }) {
  const mark = 40;
  return (
    <div
      style={{
        display: "flex",
        flexDirection: inline ? "row" : "column",
        alignItems: inline ? "center" : "flex-start",
        gap: inline ? 32 : 12,
        flexShrink: 0,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
        {theme.name === "light" ? (
          <Lockup mark={mark} />
        ) : (
          <div style={{ display: "flex", alignItems: "center", gap: Math.round(mark * 0.33) }}>
            <img src={dataUri(markSvg("light"))} width={mark} height={mark} />
            <span style={{ fontSize: Math.round(mark * 0.7), fontWeight: 600, letterSpacing: "-0.03em", color: theme.text }}>maat</span>
          </div>
        )}
        <span style={label(canvas, theme.text2, { textTransform: "none", letterSpacing: "0.02em" })}>{DOMAIN}</span>
      </div>
      <span style={type(canvas, "F", theme.text2)}>{line}</span>
    </div>
  );
}

/** The receipt's paper: white, a 1.5 px line-strong frame, radius 10. */
export function Paper({ children, pad = 28, style = {} }: { children: ReactNode; pad?: number; style?: Record<string, unknown> }) {
  return (
    <div
      key="paper"
      style={{
        display: "flex",
        flexDirection: "column",
        position: "relative",
        backgroundColor: SIGNAL.paper,
        border: `1.5px solid ${SIGNAL.lineStrong}`,
        borderRadius: 10,
        padding: pad,
        overflow: "hidden",
        boxSizing: "border-box",
        ...style,
      }}
    >
      {children}
    </div>
  );
}

/** The paper's frame: 1.5 px each side. */
export const PAPER_BORDER = 1.5;

/** The perforation as SVG, `width` the paper's outer width: a dashed rule, and a half-round notch cut into each edge. */
export function perforationSvg(width: number, ground: string): string {
  const r = 12;
  const h = 2 * r;
  const dash = 8;
  const gapW = 6;
  const from = r + 10;
  const to = width - r - 10;
  let rects = "";
  for (let x = from; x + dash <= to; x += dash + gapW) rects += `<rect x="${x}" y="${r - 1}" width="${dash}" height="2" fill="${SIGNAL.lineStrong}"/>`;
  const notch = (cx: number) => `<circle cx="${cx}" cy="${r}" r="${r - 0.75}" fill="${ground}" stroke="${SIGNAL.lineStrong}" stroke-width="1.5"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${h}" viewBox="0 0 ${width} ${h}">${rects}${notch(0)}${notch(width)}</svg>`;
}

/** A dashed perforation across a paper `width` px wide (outer), with a notch cut into each edge over its frame. */
export function Perforation({ pad, ground, width }: { pad: number; ground: string; width: number }) {
  return <img src={dataUri(perforationSvg(width, ground))} width={width} height={24} style={{ marginLeft: -(pad + PAPER_BORDER), flexShrink: 0 }} />;
}

export function Qr({ payload }: { payload: string }) {
  const m = qrMatrix(payload);
  const side = qrSide(m);
  return <img key="qr" src={dataUri(qrSvg(m))} width={side} height={side} style={{ flexShrink: 0 }} />;
}

export const qrSize = (payload: string) => qrSide(qrMatrix(payload));

export function BalanceGlyph({ verdict, size = 120 }: { verdict: Verdict; size?: number }) {
  return <img src={dataUri(balanceSvg({ verdict: verdict.tone === "refuse" ? "refused" : "allowed", ticks: verdict.ticks } as never, BANNER_TICKS))} width={size} height={size} style={{ flexShrink: 0 }} />;
}

/** A long hex value: the prefix hangs in its own column, so every line's groups sit on one grid. */
export function Hex({ hex, canvas, color = SIGNAL.ink }: { hex: HexLines; canvas: CanvasName; color?: string }) {
  const size = tier(canvas, "L").size;
  const prefixW = Math.ceil(size * 0.6 * 3);
  return (
    <div style={{ display: "flex", flexDirection: "column", flexShrink: 0 }}>
      {hex.lines.map((line, i) => (
        <div key={i} style={{ display: "flex" }}>
          {hex.prefix ? <span style={{ ...hexType(canvas, color), width: prefixW, flexShrink: 0 }}>{i === 0 ? hex.prefix : " "}</span> : null}
          <span style={{ ...hexType(canvas, color), whiteSpace: "nowrap" }}>{line}</span>
        </div>
      ))}
    </div>
  );
}

/** The width of a label column that holds every one of `names` at the L tier, plus a 16 px gutter. */
export const labelColumn = (canvas: CanvasName, names: readonly string[]) => Math.max(...names.map((n) => capsWidth(n, tier(canvas, "L").size))) + 16;

/** A receipt field: the caps label in its column, the value in mono. */
export function Field({ name, children, canvas, labelW }: { name: string; children: ReactNode; canvas: CanvasName; labelW: number }) {
  return (
    <div style={{ display: "flex", alignItems: "flex-start", flexShrink: 0 }}>
      <span style={{ ...label(canvas, SIGNAL.ink2), width: labelW, flexShrink: 0, paddingTop: 2 }}>{name}</span>
      {children}
    </div>
  );
}
