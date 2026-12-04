import { PALETTE } from "@/brand/mark";
import { runesOf, SIGIL, ticksOf, type SigilLine } from "./shape";
import { linesPath, partsSvg, type SigilPart, type SigilTone } from "./svg";

/**
 * A brief's mark, SigilKind "brief" (traction plan T8). It is seeded as a Decision's is, by decisionSeed(txHash, logIndex)
 * of its Brief log, and carries the same feather ticks and runes a Decision in that log would. Three parts differ, so it
 * never passes for a Decision's mark or a simulation's:
 * - its ring is a closed ring of round dots, never solid as a recorded Decision's nor dashed as a simulation's;
 * - its heart is a filled lozenge, since a brief is a message to the agent and never a vault action;
 * - it is grey and ink, never a verdict's blue or ember.
 * It is decoration: nothing is minted, and it proves nothing about the brief. Its code lives here, apart from the
 * Decisions' grammar (shape.ts, svg.ts), so the pages that draw only Decisions carry none of it.
 */
export const BRIEF_SIGIL = {
  /** The ring's stroke: each dot's diameter. The small grammar's ring stays SIGIL.stroke.reducedRing. */
  ringWidth: 2,
  /** 48 dots at full size, four in each feather sector; 16 on the small ring. */
  dots: 48,
  reducedDots: 16,
  /** The lozenge's reach from the centre to each corner. */
  heartR: 6,
} as const;

export interface BriefShape {
  kind: "brief";
  reduced: boolean;
  ring: { r: number; width: number; dots: number };
  ticks: SigilLine[];
  runes: SigilLine[];
  heart: { kind: "lozenge"; r: number };
}

/** A brief's mark at `size` CSS px; at SIGIL.reducedMaxPx or less, the ticks and runes are dropped, as a Decision's. */
export function briefShape(seed: Uint8Array, size: number): BriefShape {
  if (seed.length !== 32) throw new Error("sigil: the seed must be 32 bytes");
  const reduced = size <= SIGIL.reducedMaxPx;
  return {
    kind: "brief",
    reduced,
    ring: { r: SIGIL.ringR, width: reduced ? SIGIL.stroke.reducedRing : BRIEF_SIGIL.ringWidth, dots: reduced ? BRIEF_SIGIL.reducedDots : BRIEF_SIGIL.dots },
    ticks: reduced ? [] : ticksOf(seed, null),
    runes: reduced ? [] : runesOf(seed),
    heart: { kind: "lozenge", r: BRIEF_SIGIL.heartR },
  };
}

/** Quiet dots and ticks; runes and heart in plain ink, white on the night. */
export function briefColours(tone: SigilTone) {
  const quiet = tone === "night" ? PALETTE.lcd2 : PALETTE.ink3;
  const ink = tone === "night" ? PALETTE.paper : PALETTE.ink;
  return { ring: quiet, ticks: quiet, runes: ink, heart: ink };
}

/** The parts in paint order, as sigilParts gives a Decision's: ring, ticks, runes, heart. */
export function briefParts(shape: BriefShape, tone: SigilTone): SigilPart[] {
  const c = briefColours(tone);
  const C = SIGIL.centre;
  const { r, width, dots } = shape.ring;
  // Zero-length dashes, which round caps draw as dots one stroke wide, evenly round the ring.
  const gap = Math.round(((2 * Math.PI * r) / dots) * 100) / 100;
  const parts: SigilPart[] = [{ part: "ring", tag: "circle", attrs: { cx: C, cy: C, r, stroke: c.ring, "stroke-width": width, "stroke-dasharray": `0 ${gap}` } }];
  if (shape.ticks.length) parts.push({ part: "ticks", tag: "path", attrs: { d: linesPath(shape.ticks), stroke: c.ticks, "stroke-width": SIGIL.stroke.tick } });
  if (shape.runes.length) parts.push({ part: "runes", tag: "path", attrs: { d: linesPath(shape.runes), stroke: c.runes, "stroke-width": SIGIL.stroke.rune } });
  const h = shape.heart.r;
  parts.push({ part: "heart", tag: "path", attrs: { d: `M${C} ${C - h}L${C + h} ${C}L${C} ${C + h}L${C - h} ${C}Z`, fill: c.heart } });
  return parts;
}

/** A brief's mark as one standalone SVG string: no text node, hidden from assistive technology. */
export function briefSvg(shape: BriefShape, tone: SigilTone, size: number): string {
  return partsSvg("brief", briefParts(shape, tone), size);
}
