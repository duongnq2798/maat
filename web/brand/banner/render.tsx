import satori, { type SatoriNode } from "satori";
import { cardFontSet } from "../card";
import type { BannerModel } from "../../lib/banner/model";
import { AVATAR_BOX, CANVASES, FLOOR, FOOTER_CLEARANCE, type CanvasName } from "../../lib/banner/tokens";
import { BannerPage, type Page } from "./layouts";
import { INK, LIGHT, PAPER_BORDER, type Theme } from "./parts";

// Draws a banner: satori lays the page out from the repo's Geist files, then the layout is checked from the box of
// every element it drew. A page that breaks a rule is drawn again one step further down the drop order (design.md
// 2.8); when even the last step breaks one, nothing is drawn and the problems are thrown.

export const THEMES = { light: LIGHT, ink: INK } as const;
export type ThemeName = keyof typeof THEMES;

/** How far down the drop order a page may go: 1 the rationale, 2 gas, 3 the proof line, 4 chips 3-4, 5 the promise. */
export const MAX_DROP = 5;

/** A page that did not fit: the problems, and the last drawing, so a run can write it out to look at. */
export class FitError extends Error {
  constructor(
    message: string,
    readonly drawn: Drawn,
  ) {
    super(message);
  }
}

export interface Drawn {
  svg: string;
  nodes: SatoriNode[];
  drop: number;
  /** Whether the headline went up a size (layouts.tsx Fit.big). */
  big: boolean;
  page: Page;
  width: number;
  height: number;
}

interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

const E = 0.5;
const right = (b: Box) => b.left + b.width;
const bottom = (b: Box) => b.top + b.height;
/** True when two boxes share more than a pixel each way. */
const overlaps = (a: Box, b: Box) => Math.min(right(a), right(b)) - Math.max(a.left, b.left) > 1 && Math.min(bottom(a), bottom(b)) - Math.max(a.top, b.top) > 1;
const inside = (a: Box, b: Box) => a.left >= b.left - E && a.top >= b.top - E && right(a) <= right(b) + E && bottom(a) <= bottom(b) + E;
const boxOf = (r: { left: number; top: number; right: number; bottom: number }): Box => ({ left: r.left, top: r.top, width: r.right - r.left, height: r.bottom - r.top });

export const isText = (n: SatoriNode) => typeof n.textContent === "string" && n.textContent.trim() !== "";
const fontSizeOf = (n: SatoriNode): number | undefined => {
  const s = (n.props as { style?: { fontSize?: unknown } }).style?.fontSize;
  return typeof s === "number" ? s : undefined;
};
const name = (n: SatoriNode) => JSON.stringify((n.textContent ?? String(n.key ?? n.type)).slice(0, 40));
/** The least space between the rail and the artifact under it. */
const RAIL_CLEARANCE = 16;

/**
 * The width a one-line Geist Mono text needs: every glyph advances 0.6 em, plus its tracking. Satori gives a text node
 * the box its parent allows, so a label wider than its column shows only here.
 */
function monoOverflow(n: SatoriNode): number {
  const st = (n.props as { style?: { fontFamily?: unknown; fontSize?: unknown; letterSpacing?: unknown; lineHeight?: unknown } }).style ?? {};
  if (st.fontFamily !== "Geist Mono" || typeof st.fontSize !== "number") return 0;
  const tracking = typeof st.letterSpacing === "string" ? Number.parseFloat(st.letterSpacing) : 0;
  const lh = typeof st.lineHeight === "number" ? st.lineHeight : 1.25;
  if (n.height > st.fontSize * lh * 1.5) return 0;
  return n.textContent!.length * st.fontSize * (0.6 + tracking) - n.width;
}

/** Every way a drawn page breaks the layout rules of design.md 2.2 and 5: an empty list when it keeps them all. */
export function layoutProblems(nodes: readonly SatoriNode[], canvas: CanvasName): string[] {
  const c = CANVASES[canvas];
  const safe = boxOf(c.safe);
  const corners: Box[] = [
    { left: 0, top: 0, width: c.corner, height: c.corner },
    { left: c.width - c.corner, top: 0, width: c.corner, height: c.corner },
    { left: 0, top: c.height - c.corner, width: c.corner, height: c.corner },
    { left: c.width - c.corner, top: c.height - c.corner, width: c.corner, height: c.corner },
  ];
  const texts = nodes.filter(isText);
  const papers = nodes.filter((n) => n.key === "paper");
  const rails = nodes.filter((n) => n.key === "rail");
  const qrs = nodes.filter((n) => n.key === "qr");
  const footers = nodes.filter((n) => n.key === "footer");
  const out: string[] = [];
  // The footer's room: the footer and the band above it that nothing else may enter.
  for (const f of footers) {
    const room: Box = { left: f.left, top: f.top - FOOTER_CLEARANCE, width: f.width, height: f.height + FOOTER_CLEARANCE };
    for (const n of [...papers, ...qrs, ...texts.filter((t) => !inside(t, f))]) {
      if (overlaps(n, room)) out.push(`${name(n)} comes within ${FOOTER_CLEARANCE} px of the footer (${Math.round(bottom(n) + FOOTER_CLEARANCE - f.top)} px too close)`);
    }
  }
  for (const t of texts) {
    if (!inside(t, safe)) out.push(`${name(t)} leaves the safe box (${Math.round(t.left)},${Math.round(t.top)} ${Math.round(t.width)}x${Math.round(t.height)})`);
    if (corners.some((k) => overlaps(t, k))) out.push(`${name(t)} reaches a corner`);
    if (canvas === "header" && overlaps(t, boxOf(AVATAR_BOX))) out.push(`${name(t)} is under the avatar`);
    if (monoOverflow(t) > 2) out.push(`${name(t)} is ${Math.round(monoOverflow(t))} px wider than its box`);
    const size = fontSizeOf(t);
    if (size !== undefined && size < FLOOR[canvas]) out.push(`${name(t)} is set at ${size} px, under the ${FLOOR[canvas]} px floor`);
    for (const p of papers) if (overlaps(t, p) && !inside(t, p)) out.push(`${name(t)} runs off the paper`);
    for (const r of rails) if (overlaps(t, r) && !inside(t, r)) out.push(`${name(t)} runs into the rail`);
    for (const q of qrs) if (overlaps(t, q)) out.push(`${name(t)} is over the QR`);
  }
  for (let i = 0; i < texts.length; i++) {
    for (let j = i + 1; j < texts.length; j++) if (overlaps(texts[i]!, texts[j]!)) out.push(`${name(texts[i]!)} overlaps ${name(texts[j]!)}`);
  }
  for (const p of papers) {
    for (const r of rails) if (overlaps(p, { ...r, height: r.height + RAIL_CLEARANCE })) out.push(`the artifact comes within ${RAIL_CLEARANCE} px of the rail (${Math.round(r.top + r.height + RAIL_CLEARANCE - p.top)} px too close)`);
    if (!inside(p, safe)) out.push(`the artifact leaves the safe box (${Math.round(p.left)},${Math.round(p.top)} ${Math.round(p.width)}x${Math.round(p.height)})`);
  }
  for (const q of qrs) if (!inside(q, { left: 0, top: 0, width: c.width, height: c.height })) out.push("the QR leaves the canvas");
  // A QR on a paper stays inside the paper's frame, so no frame line enters its quiet zone.
  for (const q of qrs) {
    for (const p of papers) {
      const frame: Box = { left: p.left + PAPER_BORDER, top: p.top + PAPER_BORDER, width: p.width - 2 * PAPER_BORDER, height: p.height - 2 * PAPER_BORDER };
      if (overlaps(q, p) && !inside(q, frame)) out.push(`the QR runs over its paper's frame (${Math.round(q.left)},${Math.round(q.top)} ${Math.round(q.width)}x${Math.round(q.height)})`);
    }
  }
  return [...new Set(out)];
}

const CANVAS_OF: Readonly<Record<Page, CanvasName>> = { wide: "wide", tall: "tall", header: "header" };

async function draw(m: BannerModel, page: Page, theme: Theme, drop: number, big: boolean): Promise<Drawn> {
  const { width, height } = CANVASES[CANVAS_OF[page]];
  const nodes: SatoriNode[] = [];
  const svg = await satori(<BannerPage m={m} page={page} theme={theme} fit={{ drop, big }} />, {
    width,
    height,
    fonts: cardFontSet(),
    embedFont: true,
    onNodeDetected: (n) => nodes.push(n),
  });
  return { svg, nodes, drop, big, page, width, height };
}

/** The least room a page keeps under its claim (wide) or above and below its body (tall) when its headline goes up a size. */
export const BIG_ROOM = { wide: 40, tall: 24 } as const;

/**
 * True when a page drawn with the larger headline still keeps its rhythm: on the tall page, each of the two slack
 * boxes keeps BIG_ROOM.tall; on the wide page, the claim ends BIG_ROOM.wide clear of whatever sits under it.
 */
export function bigFits(nodes: readonly SatoriNode[], page: Page): boolean {
  if (page === "header") return false;
  if (page === "tall") {
    const slack = nodes.filter((n) => n.key === "slack-top" || n.key === "slack-bottom");
    return slack.length === 2 && slack.every((n) => n.height >= BIG_ROOM.tall);
  }
  const claim = nodes.find((n) => n.key === "claim");
  if (!claim) return false;
  const under = nodes.filter((n) => (n.key === "footer" || n.key === "paper") && n.top >= claim.top + claim.height - 1 && Math.min(n.left + n.width, claim.left + claim.width) - Math.max(n.left, claim.left) > 1);
  return under.every((n) => n.top - (claim.top + claim.height) >= BIG_ROOM.wide);
}

/**
 * The banner's page as SVG, at the first step of the drop order whose layout keeps every rule, with the larger
 * headline when the page keeps its rhythm with it. Throws, listing what broke, when even the last step does not: the
 * never-cut items (the verdict and its reason, the full hash, the QR, the required line, every label) are never dropped.
 */
export async function bannerSvg(m: BannerModel, page: Page, themeName: ThemeName = "light"): Promise<Drawn> {
  const theme = THEMES[themeName];
  let problems: string[] = [];
  let last: Drawn | undefined;
  for (let drop = 0; drop <= (page === "header" ? 0 : MAX_DROP); drop++) {
    if (page !== "header") {
      const big = await draw(m, page, theme, drop, true);
      if (layoutProblems(big.nodes, CANVAS_OF[page]).length === 0 && bigFits(big.nodes, page)) return big;
    }
    last = await draw(m, page, theme, drop, false);
    problems = layoutProblems(last.nodes, CANVAS_OF[page]);
    if (problems.length === 0) return last;
  }
  throw new FitError(`the ${page} ${themeName} banner ${m.slug} does not fit, even at the last drop:\n  ${problems.join("\n  ")}`, last!);
}

/** The pages a banner draws, with the variants its model allows. */
export function pagesOf(m: BannerModel): { page: Page; theme: ThemeName }[] {
  const out: { page: Page; theme: ThemeName }[] = [
    { page: "wide", theme: "light" },
    { page: "tall", theme: "light" },
  ];
  if (m.header) out.push({ page: "header", theme: "light" });
  if (m.inkVariant) {
    out.push({ page: "wide", theme: "ink" });
    if (m.header) out.push({ page: "header", theme: "ink" });
  }
  return out;
}
