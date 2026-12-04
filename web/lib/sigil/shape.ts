import type { ActionName } from "@/content/decisions";
import type { ReasonAt } from "@/content/reasons";

/**
 * A sigil's geometry (spec 2026-12-03 section 3.3, normative): pure data that the React component, the satori cards,
 * the CLI and the docs figure all draw, so every surface draws the same lines. Every part is a fact (verdict, action,
 * the check that failed) or a pure function of the seed's bytes 0-20; bytes 21-31 are never read.
 *
 * "brief" (traction plan T8) is a brief's mark, not a Decision's: seeded by decisionSeed(txHash, logIndex) of its Brief
 * log, with a ring of dots, never solid as a recorded Decision's nor dashed as a simulation's, a lozenge for a heart,
 * since a brief is a message to the agent and never a vault action, and no verdict colour. It is decoration: nothing
 * is minted, and it proves nothing about the brief.
 */
export type SigilKind = "allowed" | "refused" | "bill" | "simulated-allowed" | "simulated-refused" | "brief";

export interface SigilInput {
  /** 32 bytes: decisionSeed(hash, logIndex) or scenarioSeed(text) (lib/sigil/seed.ts). */
  seed: Uint8Array;
  kind: SigilKind;
  /** The Decision's action. Required for every kind but "brief", which draws no action. */
  action?: ActionName;
  /** Where a refusal failed (content/reasons.ts REASON_AT). Required for refused kinds, ignored otherwise. */
  at?: ReasonAt;
  /** The drawn size in CSS px. At SIGIL.reducedMaxPx or less, ticks and runes are dropped. */
  size: number;
}

export interface SigilLine {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export type SigilHeart =
  | { kind: "disc"; r: number }
  | { kind: "ring"; r: number }
  | { kind: "block"; size: number; radius: number }
  /** A brief's heart: a filled square on its point, r from the centre to each corner. */
  | { kind: "lozenge"; r: number };

export interface SigilShape {
  kind: SigilKind;
  reduced: boolean;
  /** `path` is the broken ring's arc when there is a gap; a closed ring is a circle and has no path. */
  ring: { r: number; width: number; dashed: boolean; dotted: boolean; gapCentre: number | null; path: string | null };
  ticks: SigilLine[];
  runes: SigilLine[];
  cracks: SigilLine[];
  heart: SigilHeart;
}

export const SIGIL = {
  box: 120,
  centre: 60,
  ringR: 44,
  tickFrom: 50,
  tickLengths: [2, 4, 6],
  runeRadii: [18, 26, 34, 40],
  gapDeg: 24,
  /**
   * The refusal gap at reducedMaxPx or less (Night Hall amendment 1 section 2.2). The 6-unit ring's round caps eat
   * 3 units at each end, so 24 degrees left 12.4 units (2.5 px at 24 px); 40 degrees leaves 24.7 (4.9 px at 24 px).
   */
  reducedGapDeg: 40,
  crackTo: 46.5,
  stroke: { ring: 1.5, tick: 1.25, rune: 1.5, crack: 1.5, reducedRing: 6, briefRing: 2 },
  /** A brief's ring of dots: 48 round dots at full size, 4 in each feather sector, and 16 on the small ring. */
  briefDots: 48,
  reducedBriefDots: 16,
  reducedMaxPx: 32,
} as const;

/** Rounds to 2 decimals; `+ 0` turns -0 into 0 so equal shapes serialise equally. */
const round2 = (v: number) => Math.round(v * 100) / 100 + 0;

/** (r, θ) with θ in degrees clockwise from 12 o'clock, to viewBox coordinates rounded to 2 decimals. */
export function polar(r: number, deg: number): [number, number] {
  const t = (deg * Math.PI) / 180;
  return [round2(SIGIL.centre + r * Math.sin(t)), round2(SIGIL.centre - r * Math.cos(t))];
}

const line = ([x1, y1]: [number, number], [x2, y2]: [number, number]): SigilLine => ({ x1, y1, x2, y2 });
const mirror = (l: SigilLine): SigilLine => ({ x1: round2(SIGIL.box - l.x1), y1: l.y1, x2: round2(SIGIL.box - l.x2), y2: l.y2 });

/** The centre of a refusal's gap: after 0 at 0°, check k at k × 30°, after 7 at 225°, after 9 at 300°. */
export function gapAngle(at: ReasonAt): number {
  if ("check" in at) {
    if (!Number.isInteger(at.check) || at.check < 1 || at.check > 9) throw new Error(`sigil: no gap angle for check ${at.check}`);
    return at.check * 30;
  }
  switch (at.after) {
    case 0:
      return 0;
    case 7:
      return 225;
    case 9:
      return 300;
    default:
      throw new Error(`sigil: no gap angle for after ${at.after}`);
  }
}

const refusedKind = (k: SigilKind) => k === "refused" || k === "simulated-refused";
const simulatedKind = (k: SigilKind) => k === "simulated-allowed" || k === "simulated-refused";

/** Nibble i: the high nibble of byte ⌊i/2⌋ for even i, the low nibble for odd i. */
function nibble(seed: Uint8Array, i: number): number {
  const b = seed[i >> 1]!;
  return i % 2 === 0 ? b >> 4 : b & 0x0f;
}

function ticksOf(seed: Uint8Array, gap: number | null): SigilLine[] {
  const out: SigilLine[] = [];
  for (let i = 0; i < 12; i++) {
    const a = i * 30;
    if (gap !== null && a === gap % 360) continue;
    const len = SIGIL.tickLengths[nibble(seed, i) % 3]!;
    out.push(line(polar(SIGIL.tickFrom, a), polar(SIGIL.tickFrom + len, a)));
  }
  return out;
}

function runesOf(seed: Uint8Array): SigilLine[] {
  const out: SigilLine[] = [];
  for (let k = 0; k < 5; k++) {
    const [b0, b1, b2] = [seed[6 + 3 * k]!, seed[7 + 3 * k]!, seed[8 + 3 * k]!];
    const a = (b0 * 180) / 256;
    let b = (b1 * 180) / 256;
    if (Math.abs(a - b) < 1) b = (a + 90) % 180;
    const r = SIGIL.runeRadii[b2 >> 6]!;
    const chord = line(polar(r, a), polar(r, b));
    out.push(chord, mirror(chord));
  }
  return out;
}

function heartOf(kind: SigilKind, action: ActionName | undefined): SigilHeart {
  if (kind === "brief") return { kind: "lozenge", r: 6 };
  if (action === undefined) throw new Error(`sigil: a ${kind} sigil needs its Decision's action`);
  if (action === "BUY") return { kind: "disc", r: 5 };
  if (action === "SELL") return { kind: "ring", r: 5 };
  if (action === "PAY_EXPENSE") return { kind: "block", size: 5, radius: 1 };
  return { kind: "disc", r: 3 };
}

export function sigilShape(input: SigilInput): SigilShape {
  const { seed, kind, action, size } = input;
  if (seed.length !== 32) throw new Error("sigil: the seed must be 32 bytes");
  const reduced = size <= SIGIL.reducedMaxPx;
  const heart = heartOf(kind, action);
  const dotted = kind === "brief";
  let gapCentre: number | null = null;
  if (refusedKind(kind)) {
    if (!input.at) throw new Error(`sigil: a ${kind} sigil needs the position its check failed at`);
    gapCentre = gapAngle(input.at);
  }
  const half = (reduced ? SIGIL.reducedGapDeg : SIGIL.gapDeg) / 2;
  const R = SIGIL.ringR;
  let path: string | null = null;
  let cracks: SigilLine[] = [];
  if (gapCentre !== null) {
    const [x1, y1] = polar(R, gapCentre + half);
    const [x2, y2] = polar(R, gapCentre - half);
    path = `M${x1} ${y1}A${R} ${R} 0 1 1 ${x2} ${y2}`;
    cracks = [gapCentre - half, gapCentre + half].map((a) => line(polar(R, a), polar(SIGIL.crackTo, a)));
  }
  return {
    kind,
    reduced,
    ring: {
      r: R,
      width: reduced ? SIGIL.stroke.reducedRing : dotted ? SIGIL.stroke.briefRing : SIGIL.stroke.ring,
      dashed: simulatedKind(kind),
      dotted,
      gapCentre,
      path,
    },
    ticks: reduced ? [] : ticksOf(seed, gapCentre),
    runes: reduced ? [] : runesOf(seed),
    cracks,
    heart,
  };
}
