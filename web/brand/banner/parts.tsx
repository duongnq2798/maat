import type { ReactNode } from "react";
import { balanceSvg, caps, MONO } from "../card";
import { dataUri, Grid, Lockup, markSvg } from "../render";
import type { CheckMark } from "../../content/engine";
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
  /** The nine-check ruler's cells: filled for PASS and FAIL, outlined for a check not reached. */
  ruler: Readonly<Record<CheckMark, string>>;
}

export const LIGHT: Theme = {
  name: "light",
  ground: SIGNAL.ground,
  grid: true,
  text: SIGNAL.ink,
  text2: SIGNAL.ink2,
  chipLine: SIGNAL.lineStrong,
  proof: SIGNAL.accent,
  ruler: { PASS: SIGNAL.accent, FAIL: SIGNAL.refuse, SKIP: SIGNAL.ink2 },
  rail: {
    baseline: SIGNAL.ink3,
    // NYSE sessions are a meaningful mark: ink-2 holds 5.8:1 on the ground (accent-soft held 1.2:1). Visual review.
    band: SIGNAL.ink2,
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
  ruler: { PASS: SIGNAL.paper, FAIL: SIGNAL.refuse, SKIP: SIGNAL.ink3 },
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

/**
 * The lockup at 40 and the domain (with the page the post sends the reader to, when it has one), then the required
 * line: under them, or on the same row (`inline`).
 */
export function Footer({ canvas, theme, line, path = null, inline = false }: { canvas: CanvasName; theme: Theme; line: string; path?: string | null; inline?: boolean }) {
  const mark = 40;
  return (
    <div
      style={{
        display: "flex",
        flexDirection: inline ? "row" : "column",
        alignItems: inline ? "center" : "flex-start",
        // Inline (the tall page), the longest line and a path still end clear of the bottom-right corner.
        gap: inline ? 20 : 12,
        flexShrink: 0,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: inline ? 16 : 20 }}>
        {/* The Receipts banners keep the mark before the Night Hall (its section 8): the ink tile, without the ring. */}
        {theme.name === "light" ? (
          <Lockup mark={mark} tile="ink" />
        ) : (
          <div style={{ display: "flex", alignItems: "center", gap: Math.round(mark * 0.33) }}>
            <img src={dataUri(markSvg("light", SIGNAL.accent, "ink"))} width={mark} height={mark} />
            <span style={{ fontSize: Math.round(mark * 0.7), fontWeight: 600, letterSpacing: "-0.03em", color: theme.text }}>maat</span>
          </div>
        )}
        <span style={label(canvas, theme.text2, { textTransform: "none", letterSpacing: "0.02em" })}>{`${DOMAIN}${path ?? ""}`}</span>
      </div>
      <span style={type(canvas, "F", theme.text2)}>{line}</span>
    </div>
  );
}

/** The ink band's height: the L tier's line and its padding. */
export const BAND_H: Readonly<Record<CanvasName, number>> = { wide: 44, tall: 44, header: 40 };

/**
 * The receipt's paper: white, a 2 px line-strong frame, radius 10, and an ink band across its top that names what
 * it is. The band is the paper's hard edge on a light ground and in a white feed (visual review): white on ink, 19:1.
 */
export function Paper({ children, canvas, band, bandRight, pad = 28, style = {} }: { children: ReactNode; canvas: CanvasName; band?: string; bandRight?: string; pad?: number; style?: Record<string, unknown> }) {
  return (
    <div
      key="paper"
      style={{
        display: "flex",
        flexDirection: "column",
        position: "relative",
        backgroundColor: SIGNAL.paper,
        border: `${PAPER_BORDER}px solid ${SIGNAL.lineStrong}`,
        borderRadius: 10,
        overflow: "hidden",
        boxSizing: "border-box",
        ...style,
      }}
    >
      {band ? (
        <div key="band" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", height: BAND_H[canvas], padding: `0 ${pad}px`, backgroundColor: SIGNAL.ink, flexShrink: 0 }}>
          <span style={label(canvas, SIGNAL.paper, { fontWeight: 600 })}>{band}</span>
          {bandRight ? <span style={label(canvas, SIGNAL.ink3, { fontWeight: 600 })}>{bandRight}</span> : null}
        </div>
      ) : null}
      <div style={{ display: "flex", flexDirection: "column", padding: pad, paddingTop: band ? Math.round(pad * 0.75) : pad }}>{children}</div>
    </div>
  );
}

/** The paper's frame: 2 px each side, so everything inside it, the QR first, sits on whole pixels. */
export const PAPER_BORDER = 2;

/** The perforation's notch radius: large enough to bite at phone width (visual review). */
export const NOTCH_R: Readonly<Record<CanvasName, number>> = { wide: 20, tall: 18, header: 18 };

/**
 * The perforation as SVG, `width` the paper's outer width: a dashed ink-3 rule (3.2:1 on paper) and a half-round
 * notch cut into each edge, outlined in ink-3.
 */
export function perforationSvg(width: number, ground: string, r = 20): string {
  const h = 2 * r;
  const dash = 8;
  const gapW = 6;
  const from = r + 10;
  const to = width - r - 10;
  let rects = "";
  for (let x = from; x + dash <= to; x += dash + gapW) rects += `<rect x="${x}" y="${r - 1}" width="${dash}" height="2" fill="${SIGNAL.ink3}"/>`;
  const notch = (cx: number) => `<circle cx="${cx}" cy="${r}" r="${r - 0.75}" fill="${ground}" stroke="${SIGNAL.ink3}" stroke-width="1.5"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${h}" viewBox="0 0 ${width} ${h}">${rects}${notch(0)}${notch(width)}</svg>`;
}

/** A dashed perforation across a paper `width` px wide (outer), with a notch cut into each edge over its frame. */
export function Perforation({ pad, ground, width, canvas }: { pad: number; ground: string; width: number; canvas: CanvasName }) {
  const r = NOTCH_R[canvas];
  return <img src={dataUri(perforationSvg(width, ground, r))} width={width} height={2 * r} style={{ marginLeft: -(pad + PAPER_BORDER), flexShrink: 0 }} />;
}

export function Qr({ payload }: { payload: string }) {
  const m = qrMatrix(payload);
  const side = qrSide(m);
  return <img key="qr" src={dataUri(qrSvg(m))} width={side} height={side} style={{ flexShrink: 0 }} />;
}

export const qrSize = (payload: string) => qrSide(qrMatrix(payload));

/**
 * A QR standing on the ground, outside a paper: a whole-pixel 2 px frame drawn outside its quiet zone, and 4 px of
 * paper inside the frame, so the frame's rounded corners never clip a corner of the quiet zone.
 */
export const QR_FRAME = 2 + 4;
export function QrFramed({ payload }: { payload: string }) {
  return (
    <div style={{ display: "flex", border: `2px solid ${SIGNAL.lineStrong}`, borderRadius: 10, padding: 4, backgroundColor: SIGNAL.paper, flexShrink: 0 }}>
      <Qr payload={payload} />
    </div>
  );
}

/** The ruler's cell and gap, per canvas. */
const RULER: Readonly<Record<CanvasName, { cell: number; gap: number }>> = { wide: { cell: 28, gap: 6 }, tall: { cell: 28, gap: 6 }, header: { cell: 24, gap: 6 } };

/**
 * The vault's nine checks of one Decision, in order: filled for a check passed or failed, outlined for one the vault
 * never reached. It is the mechanism drawn from the Decision's reason code (balanceTicks), the same marks as the
 * Balance glyph's, large enough to read at phone width. Its caption says it in words.
 */
export function CheckRuler({ marks, caption, canvas, theme, inline = false }: { marks: readonly CheckMark[]; caption: readonly string[]; canvas: CanvasName; theme: Theme; inline?: boolean }) {
  const { cell, gap } = RULER[canvas];
  return (
    <div key="checks" style={{ display: "flex", flexDirection: inline ? "row" : "column", alignItems: inline ? "center" : "flex-start", gap: inline ? 24 : 12, flexShrink: 0 }}>
      <div style={{ display: "flex", gap }}>
        {marks.map((mark, i) => (
          <div
            key={i}
            style={{
              display: "flex",
              width: cell,
              height: cell,
              borderRadius: 4,
              ...(mark === "SKIP" ? { border: `2px solid ${theme.ruler.SKIP}` } : { backgroundColor: theme.ruler[mark] }),
            }}
          />
        ))}
      </div>
      <div style={{ display: "flex", flexDirection: "column" }}>
        {caption.map((l) => (
          <span key={l} style={label(canvas, theme.text2)}>
            {l}
          </span>
        ))}
      </div>
    </div>
  );
}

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
