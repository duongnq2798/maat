import type { RailModel } from "./model";

// The rail: the top data line of a banner, the record's real timeline drawn from the model. It is shapes only, every
// one a rect on whole pixels (no paths), plus text labels the layout sets as satori text nodes on masks, so a test sees
// every word. Positions are computed: a time or a block maps linearly onto the rail's width.

export interface RailPalette {
  baseline: string;
  band: string;
  allowed: string;
  refused: string;
  plain: string;
  hero: string;
  cell: string;
  cellLine: string;
  team: string;
  text: string;
  caption: string;
  mask: string;
}

export interface RailRect {
  x: number;
  y: number;
  w: number;
  h: number;
  fill: string;
}

export interface RailText {
  /** The left edge of the label's box ("start"), its right edge ("end") or its centre ("middle"). */
  x: number;
  y: number;
  text: string;
  color: string;
  align: "start" | "middle" | "end";
  /** A caption row is set in ink-2; a labelled node in ink. */
  role: "caption" | "label" | "axis";
}

export interface RailDrawing {
  width: number;
  height: number;
  rects: RailRect[];
  texts: RailText[];
}

/** Geist Mono caps at the L tier: a 0.6 em advance plus the 0.08 em tracking. */
export const capsWidth = (text: string, size: number) => Math.ceil(text.length * size * 0.68);
/** The ground a rail label's mask shows each side of its text. */
export const MASK = 4;
/** A rail label's box: its text and its mask. Every x in a RailText is of this box. */
export const labelBox = (text: string, size: number) => capsWidth(text, size) + 2 * MASK;

const ROW = (size: number) => Math.round(size * 1.25);

/**
 * Decision ticks 4 x 32, plain ticks 2 x 16, the hero's 12 px square: design.md 2.4. The hero's tick is 6 px wide and
 * keeps its verdict colour whole: its square sits just above it, at the foot of the leader (visual review).
 */
const TICK = { w: 4, h: 32 };
const HERO_TICK = 6;
const PLAIN = { w: 2, h: 16 };
const HERO = 12;
/** A label at the right end of the rail's top row stays this far in: the canvas's corner square reaches past the safe box. */
const CORNER_INSET = 16;
/** The gap between the hero's square and the top of its tick. */
const HERO_GAP = 4;

/** The hero's mark over a tick at `x` whose top is `tickTop`: its square, left edge and top. */
export const heroSquare = (x: number, tickTop: number, size = HERO, gap = HERO_GAP) => ({ x: Math.round(x - size / 2), y: tickTop - gap - size, size });
/** The least space between two Decision ticks; closer ones are set side by side, in time order. */
const DODGE = 8;
/** A label keeps this clear of any stroke (design.md 2.4). */
const CLEAR = 8;

function dodge(xs: number[]): number[] {
  const out: number[] = [];
  for (const x of xs) out.push(out.length > 0 && x - out.at(-1)! < DODGE ? out.at(-1)! + DODGE : x);
  return out;
}

/**
 * Labels set along one row at their wanted centres (or edges), moved apart as little as needed so none overlap and
 * all stay on the rail. Throws when they cannot all fit: a label is never dropped or shrunk.
 */
export function packRow(items: { want: number; width: number; align: RailText["align"] }[], width: number, gap = 16): number[] {
  const boxes = items.map((it) => {
    const left = it.align === "start" ? it.want : it.align === "end" ? it.want - it.width : it.want - it.width / 2;
    return { left: Math.min(Math.max(0, left), width - it.width), width: it.width };
  });
  const order = boxes.map((_, i) => i).sort((a, b) => boxes[a]!.left - boxes[b]!.left);
  for (let k = 1; k < order.length; k++) {
    const prev = boxes[order[k - 1]!]!;
    const cur = boxes[order[k]!]!;
    if (cur.left < prev.left + prev.width + gap) cur.left = prev.left + prev.width + gap;
  }
  for (let k = order.length - 1; k >= 0; k--) {
    const cur = boxes[order[k]!]!;
    const limit = k === order.length - 1 ? width : boxes[order[k + 1]!]!.left - gap;
    if (cur.left + cur.width > limit) cur.left = limit - cur.width;
    if (cur.left < 0) throw new Error(`the rail labels do not fit ${width} px: ${items.map((i) => i.width).join(" + ")}`);
  }
  return boxes.map((b) => Math.round(b.left));
}

/** The rail of `m`, `width` px wide, its labels at `size` px (the L tier). */
export function railDrawing(m: RailModel, width: number, size: number, p: RailPalette): RailDrawing {
  const row = ROW(size);
  const rects: RailRect[] = [];
  const texts: RailText[] = [];
  /** The caption's lines: one, or two when it is wider than the rail, split after a comma or a colon. */
  const capLines = (() => {
    if (labelBox(m.caption, size) <= width) return [m.caption];
    const cuts = [...m.caption.matchAll(/[,:] /g)].map((x) => x.index! + 1).filter((i) => labelBox(m.caption.slice(0, i), size) <= width);
    const at = cuts.at(-1);
    if (at === undefined || labelBox(m.caption.slice(at + 1), size) > width) throw new Error(`the rail caption "${m.caption}" does not fit ${width} px in two rows`);
    return [m.caption.slice(0, at), m.caption.slice(at + 1)];
  })();
  const capH = capLines.length * row;
  const caption = () => capLines.forEach((text, i) => texts.push({ x: 0, y: i * row, text, color: p.caption, align: "start", role: "caption" }));
  /** The line's y when a row of labels sits above it. */
  const baseY = row + CLEAR + TICK.h / 2 - 4;

  if (m.kind === "week") {
    // The top row: the caption naming the hero's day, just past the hero's tick (or just before it when the row ends
    // first) with a hairline down to the hero's square; and the label saying whose Decisions the ticks are, at
    // whichever end of the row is clear. When neither end is, the label takes a row of its own above.
    const at = (v: number) => Math.round(((v - m.from) / (m.to - m.from)) * width);
    const sorted = [...m.ticks].sort((a, b) => a.at - b.at);
    const xs = dodge(sorted.map((t) => at(t.at)));
    const hi = sorted.findIndex((t) => t.hero);
    const hx = hi >= 0 ? xs[hi]! : 0;
    const cw = labelBox(m.caption, size);
    const after = hx + 14 + cw <= width;
    const cap = after ? { left: hx + 14, right: hx + 14 + cw } : { left: hx - 14 - cw, right: hx - 14 };
    const busy = { left: Math.min(cap.left, hx - 10), right: Math.max(cap.right, hx + 10) };
    const lw = labelBox(m.label, size);
    const label: RailText | null =
      lw + 16 <= busy.left
        ? { x: 0, y: 0, text: m.label, color: p.caption, align: "start", role: "axis" }
        : width - CORNER_INSET - lw - 16 >= busy.right
          ? { x: width - CORNER_INSET, y: 0, text: m.label, color: p.caption, align: "end", role: "axis" }
          : null;
    const off = label ? 0 : row;
    if (!label) texts.push({ x: 0, y: 0, text: m.label, color: p.caption, align: "start", role: "axis" });
    else texts.push(label);
    const y0 = baseY + off;
    for (const b of m.bands) rects.push({ x: at(b.from), y: y0 - 8, w: Math.max(2, at(b.to) - at(b.from)), h: 16, fill: p.band });
    rects.push({ x: 0, y: y0, w: width, h: 1, fill: p.baseline });
    for (const d of m.days.slice(1)) rects.push({ x: at(d.at) - 1, y: y0 - PLAIN.h / 2, w: PLAIN.w, h: PLAIN.h, fill: p.plain });
    sorted.forEach((t, i) => {
      const w = t.hero ? HERO_TICK : TICK.w;
      rects.push({ x: xs[i]! - w / 2, y: y0 - TICK.h / 2, w, h: TICK.h, fill: t.allowed ? p.allowed : p.refused });
    });
    const labelY = y0 + TICK.h / 2 + 4;
    const dayW = width / m.days.length;
    const long = m.days.every((d) => labelBox(d.label, size) + 8 <= dayW);
    m.days.forEach((d, i) => texts.push({ x: Math.round(dayW * (i + 0.5)), y: labelY, text: long ? d.label : d.short, color: p.caption, align: "middle", role: "axis" }));
    texts.push({ x: after ? cap.left : cap.right, y: off, text: m.caption, color: p.text, align: after ? "start" : "end", role: "caption" });
    if (hi >= 0) {
      const top = off + Math.round(row / 2);
      const sq = heroSquare(hx, y0 - TICK.h / 2);
      rects.push({ x: Math.round(hx - 0.5), y: top, w: 1, h: Math.max(0, sq.y - top), fill: p.baseline });
      rects.push({ x: after ? Math.round(hx - 0.5) : hx - 10, y: top, w: 10, h: 1, fill: p.baseline });
      rects.push({ x: sq.x, y: sq.y, w: sq.size, h: sq.size, fill: p.hero });
    }
    return { width, height: labelY + row, rects, texts };
  }

  if (m.kind === "span") {
    // The caption, then the line and its node ticks, each node's label on a mask along the line beside its tick. A
    // label the line has no room for goes under it, centred on its node, the labels there kept apart in one row, or
    // one row each when one row cannot hold them.
    const at = (v: number) => Math.round(((v - m.from) / (m.to - m.from)) * width);
    // A node at either end keeps its hero square whole on the rail.
    const xs = m.nodes.map((n) => Math.min(Math.max(at(n.at), HERO / 2), width - HERO / 2));
    const lineAt = capH + CLEAR + TICK.h / 2 - 4;
    rects.push({ x: xs[0]!, y: lineAt, w: xs.at(-1)! - xs[0]!, h: 1, fill: p.baseline });
    m.nodes.forEach((n, i) => {
      const x = xs[i]!;
      const fill = n.tone === "accent" ? p.allowed : n.tone === "team" ? p.team : n.tone === "ink" ? p.hero : p.plain;
      rects.push({ x: x - TICK.w / 2, y: lineAt - TICK.h / 2, w: TICK.w, h: TICK.h, fill });
      if (n.hero) rects.push({ x: x - HERO / 2, y: lineAt - HERO / 2, w: HERO, h: HERO, fill: p.hero });
    });
    const lineY = lineAt - Math.round(row / 2);
    const taken = xs.map((x) => ({ left: x - HERO / 2 - CLEAR, right: x + HERO / 2 + CLEAR }));
    const free = (left: number, w: number) => left >= 0 && left + w <= width && taken.every((t) => left + w <= t.left || left >= t.right);
    const under: { want: number; width: number; align: RailText["align"]; text: string; role: RailText["role"] }[] = [];
    const place = (text: string, options: number[], role: RailText["role"], want: number) => {
      const w = labelBox(text, size);
      const left = options.find((l) => free(l, w));
      if (left === undefined) {
        under.push({ want, width: w, align: "middle", text, role });
        return;
      }
      taken.push({ left: left - CLEAR, right: left + w + CLEAR });
      texts.push({ x: left, y: lineY, text, color: role === "label" ? p.text : p.caption, align: "start", role });
    };
    m.nodes.forEach((n, i) => {
      const x = xs[i]!;
      const w = labelBox(n.text, size);
      const after = x + HERO / 2 + CLEAR;
      const before = x - HERO / 2 - CLEAR - w;
      place(n.text, i === m.nodes.length - 1 ? [before] : i === 0 ? [after] : [after, before], "label", x);
    });
    if (m.middle) {
      const w = labelBox(m.middle, size);
      const mid = (xs[0]! + xs.at(-1)!) / 2;
      // The gap's label goes on the line between the nodes; when the node labels leave it no room there, it goes
      // under the line, centred on the longest stretch of line the labels leave showing, which is the span it measures.
      const shown = taken
        .slice()
        .sort((a, b) => a.left - b.left)
        .reduce<{ at: number; gaps: { left: number; right: number }[] }>(
          (acc, t) => ({ at: Math.max(acc.at, t.right), gaps: t.left > acc.at ? [...acc.gaps, { left: acc.at, right: t.left }] : acc.gaps }),
          { at: xs[0]!, gaps: [] },
        )
        .gaps.filter((g) => g.right <= xs.at(-1)! + 1)
        .sort((a, b) => b.right - b.left - (a.right - a.left))[0];
      place(m.middle, [Math.round(mid - w / 2)], "axis", shown ? (shown.left + shown.right) / 2 : mid);
    }
    caption();
    if (under.length === 0) return { width, height: lineAt + TICK.h / 2, rects, texts };
    // Labels under the line take a row each: two on one row read as one phrase ("22 H 44 M 31 S STAMP").
    // The gap's label comes first, nearest the line it measures.
    under.sort((a, b) => (a.role === "axis" ? 0 : 1) - (b.role === "axis" ? 0 : 1));
    const rows = under.map((u) => packRow([u], width));
    const underY = lineAt + TICK.h / 2 + 4;
    under.forEach((u, i) => {
      const r = rows.length === 1 ? 0 : i;
      texts.push({ x: rows[r]![rows.length === 1 ? i : 0]!, y: underY + r * row, text: u.text, color: u.role === "label" ? p.text : p.caption, align: "start", role: u.role });
    });
    return { width, height: underY + rows.length * row, rects, texts };
  }

  if (m.kind === "lanes") {
    // One row a lane, its label at left; the first and last blocks under the lanes, at their ends.
    const laneLeft = Math.max(...m.lanes.map((l) => labelBox(l.label, size))) + 16;
    const at = (v: number) => Math.round(laneLeft + ((v - m.from) / (m.to - m.from)) * (width - laneLeft));
    caption();
    let y = capH + 6;
    for (const lane of m.lanes) {
      const mid = y + Math.round(row / 2);
      texts.push({ x: 0, y, text: lane.label, color: p.caption, align: "start", role: "axis" });
      rects.push({ x: laneLeft, y: mid, w: width - laneLeft, h: 1, fill: p.baseline });
      const sorted = [...lane.ticks].sort((a, b) => a.at - b.at);
      const xs = dodge(sorted.map((t) => at(t.at)));
      sorted.forEach((t, i) => rects.push({ x: Math.min(xs[i]!, width - 2) - 2, y: mid - 12, w: 4, h: 24, fill: t.allowed ? p.allowed : p.refused }));
      y += row + 6;
    }
    texts.push({ x: laneLeft, y, text: m.ends[0], color: p.text, align: "start", role: "label" });
    texts.push({ x: width, y, text: m.ends[1], color: p.text, align: "end", role: "label" });
    return { width, height: y + row, rects, texts };
  }

  // chain: one cell per journal row, linked by a hairline, the labels under the cells they name
  caption();
  const cell = 24;
  const pitch = Math.floor((width - cell) / (m.cells - 1));
  const top = capH + CLEAR;
  rects.push({ x: cell / 2, y: top + cell / 2, w: pitch * (m.cells - 1), h: 1, fill: p.baseline });
  for (let i = 1; i <= m.cells; i++) {
    const x = (i - 1) * pitch;
    if (i === m.anchor) rects.push({ x, y: top, w: cell, h: cell, fill: p.allowed });
    else if (i === m.sent) rects.push({ x, y: top, w: cell, h: cell, fill: p.hero });
    else {
      rects.push({ x, y: top, w: cell, h: cell, fill: p.cellLine });
      rects.push({ x: x + 2, y: top + 2, w: cell - 4, h: cell - 4, fill: p.cell });
    }
  }
  // The labels share a row when they keep well apart; otherwise each takes its own row, under its cell. A label of a
  // cell near the start begins at the column's edge, where the caption begins (visual review).
  const items = m.labels.map((l) => ({ want: l.align === "end" ? (l.cell - 1) * pitch + cell : (l.cell - 1) * pitch < 4 * cell ? 0 : (l.cell - 1) * pitch, width: labelBox(l.text, size), align: l.align }));
  let rows: number[][];
  try {
    rows = [packRow(items, width, 48)];
  } catch {
    rows = items.map((it) => packRow([it], width));
  }
  const labelY = top + cell + CLEAR;
  if (rows.length === 1) m.labels.forEach((l, i) => texts.push({ x: rows[0]![i]!, y: labelY, text: l.text, color: p.text, align: "start", role: "label" }));
  else m.labels.forEach((l, i) => texts.push({ x: rows[i]![0]!, y: labelY + i * row, text: l.text, color: p.text, align: "start", role: "label" }));
  return { width, height: labelY + rows.length * row, rects, texts };
}

/** The rail's shapes as one SVG: rects only, on whole pixels. */
export function railSvg(d: RailDrawing): string {
  const r = d.rects.map((x) => `<rect x="${x.x}" y="${x.y}" width="${x.w}" height="${x.h}" fill="${x.fill}"/>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${d.width}" height="${d.height}" viewBox="0 0 ${d.width} ${d.height}" shape-rendering="crispEdges">${r}</svg>`;
}
