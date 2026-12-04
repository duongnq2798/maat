import { PALETTE } from "@/brand/mark";
import type { SigilKind, SigilLine, SigilShape } from "./shape";
import { SIGIL } from "./shape";

/** Night tone for the night ground and hall bands; paper tone for the light pages (spec 3.3, colours by tone). */
export type SigilTone = "night" | "paper";

export interface SigilPart {
  part: "ring" | "ticks" | "runes" | "cracks" | "heart";
  tag: "circle" | "path" | "rect";
  /** SVG attribute names as written in markup (kebab case). Sigil.tsx converts them for React. */
  attrs: Record<string, string | number>;
}

type Colours = { ring: string; ticks: string; runes: string; heart: string; cracks: string };

const all = (c: string): Colours => ({ ring: c, ticks: c, runes: c, heart: c, cracks: c });

export function sigilColours(kind: SigilKind, tone: SigilTone): Colours {
  const night = tone === "night";
  const pass = night ? { line: PALETTE.lampPass, ink: PALETTE.passLit } : { line: PALETTE.accent, ink: PALETTE.accent };
  const refuse = night ? { line: PALETTE.lampRefuse, ink: PALETTE.refuseLit } : { line: PALETTE.refuse, ink: PALETTE.refuse };
  const quiet = night ? PALETTE.lcd2 : PALETTE.ink3;
  switch (kind) {
    case "allowed":
      return { ring: pass.line, ticks: pass.line, runes: pass.ink, heart: pass.ink, cracks: pass.line };
    case "refused":
      return { ring: refuse.line, ticks: refuse.line, runes: refuse.ink, heart: refuse.ink, cracks: refuse.line };
    case "bill":
      return all(quiet);
    case "simulated-allowed":
      return { ...all(quiet), heart: pass.ink, cracks: pass.ink };
    case "simulated-refused":
      return { ...all(quiet), heart: refuse.ink, cracks: refuse.ink };
    case "brief": {
      // A brief is the sender's words, not a verdict: quiet dots and ticks, its runes and heart in plain ink.
      const ink = night ? PALETTE.paper : PALETTE.ink;
      return { ring: quiet, ticks: quiet, runes: ink, heart: ink, cracks: quiet };
    }
  }
}

/** A group of lines as one SVG path's d string ("" for none). */
export const linesPath = (lines: readonly SigilLine[]) => lines.map((l) => `M${l.x1} ${l.y1}L${l.x2} ${l.y2}`).join("");
const d = linesPath;

/** The parts in paint order: ring, ticks, runes, cracks, heart. Empty groups are left out. */
export function sigilParts(shape: SigilShape, tone: SigilTone): SigilPart[] {
  const c = sigilColours(shape.kind, tone);
  const C = SIGIL.centre;
  // 3 on 3 at the 1.5-unit stroke, scaled with the stroke (12 on 12 at the reduced 6): round caps grow each dash by
  // one stroke, so a fixed 3 on 3 would close every gap of the thick small-size ring and pass for a recorded one.
  const step = 2 * shape.ring.width;
  // A brief's ring of dots: zero-length dashes, which round caps draw as dots one stroke wide, spaced evenly round it.
  const dots = Math.round(((2 * Math.PI * shape.ring.r) / (shape.reduced ? SIGIL.reducedBriefDots : SIGIL.briefDots)) * 100) / 100;
  const dash: Record<string, string> = shape.ring.dashed
    ? { "stroke-dasharray": `${step} ${step}` }
    : shape.ring.dotted
      ? { "stroke-dasharray": `0 ${dots}` }
      : {};
  const parts: SigilPart[] = [
    shape.ring.path === null
      ? { part: "ring", tag: "circle", attrs: { cx: C, cy: C, r: shape.ring.r, stroke: c.ring, "stroke-width": shape.ring.width, ...dash } }
      : { part: "ring", tag: "path", attrs: { d: shape.ring.path, stroke: c.ring, "stroke-width": shape.ring.width, ...dash } },
  ];
  if (shape.ticks.length) parts.push({ part: "ticks", tag: "path", attrs: { d: d(shape.ticks), stroke: c.ticks, "stroke-width": SIGIL.stroke.tick } });
  if (shape.runes.length) parts.push({ part: "runes", tag: "path", attrs: { d: d(shape.runes), stroke: c.runes, "stroke-width": SIGIL.stroke.rune } });
  if (shape.cracks.length) parts.push({ part: "cracks", tag: "path", attrs: { d: d(shape.cracks), stroke: c.cracks, "stroke-width": SIGIL.stroke.crack } });
  const h = shape.heart;
  if (h.kind === "disc") parts.push({ part: "heart", tag: "circle", attrs: { cx: C, cy: C, r: h.r, fill: c.heart } });
  else if (h.kind === "ring") parts.push({ part: "heart", tag: "circle", attrs: { cx: C, cy: C, r: h.r, stroke: c.heart, "stroke-width": SIGIL.stroke.ring } });
  else if (h.kind === "lozenge") parts.push({ part: "heart", tag: "path", attrs: { d: `M${C} ${C - h.r}L${C + h.r} ${C}L${C} ${C + h.r}L${C - h.r} ${C}Z`, fill: c.heart } });
  else parts.push({ part: "heart", tag: "rect", attrs: { x: C - h.size / 2, y: C - h.size / 2, width: h.size, height: h.size, rx: h.radius, fill: c.heart } });
  return parts;
}

const attr = (a: Record<string, string | number>) =>
  Object.entries(a)
    .map(([k, v]) => ` ${k}="${v}"`)
    .join("");

/** The sigil as one standalone SVG string: no text node, no title, hidden from assistive technology. */
export function sigilSvg(shape: SigilShape, tone: SigilTone, size: number): string {
  const inner = sigilParts(shape, tone)
    .map((p) => `<${p.tag} data-part="${p.part}"${attr(p.attrs)}/>`)
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SIGIL.box} ${SIGIL.box}" width="${size}" height="${size}" fill="none" stroke-linecap="round" aria-hidden="true" focusable="false" data-sigil-kind="${shape.kind}">${inner}</svg>`;
}
