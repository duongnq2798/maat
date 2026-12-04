import { describe, expect, it } from "vitest";
import { REASON_AT } from "@/content/reasons";
import { decisionSeed, scenarioSeed } from "@/lib/sigil/seed";
import { gapAngle, polar, SIGIL, sigilShape, type SigilInput, type SigilShape } from "@/lib/sigil/shape";

const zero = () => new Uint8Array(32);
const base = (over: Partial<SigilInput> = {}): SigilInput => ({ seed: zero(), kind: "allowed", action: "BUY", size: 120, ...over });
const json = (s: SigilShape) => JSON.stringify(s);
const xy = ([x, y]: [number, number], end: 1 | 2) => (end === 1 ? { x1: x, y1: y } : { x2: x, y2: y });
const withByte = (i: number, v: number) => {
  const s = zero();
  s[i] = v;
  return s;
};

describe("sigil shape (spec 3.3)", () => {
  it("is deterministic", () => {
    const seed = decisionSeed(`0x${"ab".repeat(32)}`, 0);
    expect(json(sigilShape(base({ seed })))).toBe(json(sigilShape(base({ seed: seed.slice() }))));
  });

  it("places points clockwise from 12 o'clock, rounded to 2 decimals", () => {
    expect(polar(44, 0)).toEqual([60, 16]);
    expect(polar(44, 90)).toEqual([104, 60]);
    expect(polar(10, 45)).toEqual([67.07, 52.93]);
  });

  it("draws 12 ticks from r 50, lengths 2/4/6 by nibble mod 3", () => {
    const s = sigilShape(base({ seed: withByte(0, 0x12) }));
    expect(s.ticks).toHaveLength(12);
    // tick 0: high nibble 1 → length 4; tick 1: low nibble 2 → length 6; tick 2: nibble 0 → length 2
    expect(s.ticks[0]).toEqual({ x1: 60, y1: 10, x2: 60, y2: 6 });
    expect(s.ticks[1]!.x1).toBe(polar(50, 30)[0]);
    expect([s.ticks[1]!.x2, s.ticks[1]!.y2]).toEqual(polar(56, 30));
    expect([s.ticks[2]!.x2, s.ticks[2]!.y2]).toEqual(polar(52, 60));
  });

  it("changes with every byte the grammar reads, and not with bytes 21-31", () => {
    const plain = json(sigilShape(base()));
    for (let i = 0; i <= 5; i++) expect(json(sigilShape(base({ seed: withByte(i, 0x11) }))), `byte ${i}`).not.toBe(plain);
    for (let i = 6; i <= 20; i++) expect(json(sigilShape(base({ seed: withByte(i, 0x40) }))), `byte ${i}`).not.toBe(plain);
    for (let i = 21; i <= 31; i++) expect(json(sigilShape(base({ seed: withByte(i, 0xff) }))), `byte ${i}`).toBe(plain);
  });

  it("draws 5 mirrored rune chords, never of zero length", () => {
    const s = sigilShape(base());
    expect(s.runes).toHaveLength(10);
    for (let k = 0; k < 5; k++) {
      const [p, m] = [s.runes[2 * k]!, s.runes[2 * k + 1]!];
      expect(m.x1).toBeCloseTo(120 - p.x1, 2);
      expect(m.y1).toBe(p.y1);
      expect(Math.hypot(p.x2 - p.x1, p.y2 - p.y1)).toBeGreaterThan(1);
    }
  });

  it("chooses the rune radius from the top two bits of b2", () => {
    const r = (b2: number) => {
      const l = sigilShape(base({ seed: withByte(8, b2) })).runes[0]!;
      return Math.round(Math.hypot(l.x1 - 60, l.y1 - 60));
    };
    expect([r(0x00), r(0x40), r(0x80), r(0xc0)]).toEqual([18, 26, 34, 40]);
  });

  it("closes allowed and bill rings; dashes simulated ones", () => {
    for (const kind of ["allowed", "bill"] as const) {
      const s = sigilShape(base({ kind }));
      expect(s.ring).toMatchObject({ r: 44, width: 1.5, dashed: false, gapCentre: null, path: null });
      expect(s.cracks).toHaveLength(0);
    }
    expect(sigilShape(base({ kind: "simulated-allowed" })).ring.dashed).toBe(true);
  });

  it("breaks a refused ring once, at its check's angle, with two cracks and the centre tick left out", () => {
    const s = sigilShape(base({ kind: "refused", at: { check: 4 } }));
    expect(s.ring.gapCentre).toBe(120);
    expect(s.ring.path).toMatch(/^M[\d.]+ [\d.]+A44 44 0 1 1 [\d.]+ [\d.]+$/);
    expect(s.cracks).toHaveLength(2);
    expect(s.ticks).toHaveLength(11);
    expect(s.ticks.some((t) => t.x1 === polar(50, 120)[0] && t.y1 === polar(50, 120)[1])).toBe(false);
  });

  it("breaks a simulated-refused ring too, dashed", () => {
    const s = sigilShape(base({ kind: "simulated-refused", at: { check: 8 } }));
    expect(s.ring).toMatchObject({ dashed: true, gapCentre: 240 });
    expect(s.cracks).toHaveLength(2);
  });

  it("gives every distinct REASON_AT position its own angle", () => {
    const byPos = new Map<string, number>();
    for (const at of Object.values(REASON_AT)) byPos.set(JSON.stringify(at), gapAngle(at));
    expect(new Set(byPos.values()).size).toBe(byPos.size);
    expect(gapAngle({ after: 0 })).toBe(0);
    expect(gapAngle({ after: 7 })).toBe(225);
    expect(gapAngle({ after: 9 })).toBe(300);
    expect(gapAngle({ check: 9 })).toBe(270);
  });

  it("refuses a refused kind without a position, and a position with no angle", () => {
    expect(() => sigilShape(base({ kind: "refused" }))).toThrow(/position/);
    expect(() => gapAngle({ after: 3 })).toThrow(/after 3/);
    expect(() => gapAngle({ check: 10 })).toThrow(/check 10/);
  });

  it("draws the heart by action", () => {
    expect(sigilShape(base({ action: "BUY" })).heart).toEqual({ kind: "disc", r: 5 });
    expect(sigilShape(base({ action: "SELL" })).heart).toEqual({ kind: "ring", r: 5 });
    expect(sigilShape(base({ action: "PAY_EXPENSE" })).heart).toEqual({ kind: "block", size: 5, radius: 1 });
    expect(sigilShape(base({ action: "BORROW" })).heart).toEqual({ kind: "disc", r: 3 });
  });

  it("uses the reduced grammar at 32 px and under", () => {
    const s = sigilShape(base({ size: 32, kind: "refused", at: { check: 4 } }));
    expect(s.reduced).toBe(true);
    expect(s.ticks).toHaveLength(0);
    expect(s.runes).toHaveLength(0);
    expect(s.ring.width).toBe(SIGIL.stroke.reducedRing);
    expect(s.cracks).toHaveLength(2);
    expect(sigilShape(base({ size: 33 })).reduced).toBe(false);
  });

  // Night Hall amendment 1 section 2.2 (N6): the thick reduced ring's round caps take 6 of a 24 degree gap's 18.4 units.
  const gapEnds = (s: SigilShape) => {
    const m = /^M([\d.-]+) ([\d.-]+)A44 44 0 1 1 ([\d.-]+) ([\d.-]+)$/.exec(s.ring.path ?? "");
    expect(m, "a broken ring's arc").not.toBeNull();
    return { from: [Number(m![1]), Number(m![2])], to: [Number(m![3]), Number(m![4])] };
  };
  const positions = Object.values(REASON_AT);

  it("widens a refusal's gap to 40 degrees at 32 px and under, centred at its position's angle, cracks at its ends", () => {
    expect(SIGIL.reducedGapDeg).toBe(40);
    for (const size of [32, 28, 24, 20])
      for (const kind of ["refused", "simulated-refused"] as const)
        for (const at of positions) {
          const s = sigilShape(base({ size, kind, at }));
          const c = gapAngle(at);
          expect(s.ring.gapCentre).toBe(c);
          expect(gapEnds(s), `${kind} at ${size} px`).toEqual({ from: polar(44, c + 20), to: polar(44, c - 20) });
          expect(s.cracks).toEqual([c - 20, c + 20].map((a) => ({ ...xy(polar(44, a), 1), ...xy(polar(SIGIL.crackTo, a), 2) })));
        }
  });

  it("keeps the 24 degree gap above 32 px", () => {
    expect(SIGIL.gapDeg).toBe(24);
    for (const size of [33, 72, 96, 120])
      for (const at of positions) {
        const s = sigilShape(base({ size, kind: "refused", at }));
        const c = gapAngle(at);
        expect(gapEnds(s), `${size} px`).toEqual({ from: polar(44, c + 12), to: polar(44, c - 12) });
        expect(s.cracks.map((l) => [l.x1, l.y1])).toEqual([polar(44, c - 12), polar(44, c + 12)]);
      }
  });

  it("leaves a reduced break of at least 4 px between the round caps, even at the strip's 20 px", () => {
    // Arc length of the gap minus one ring stroke (half a stroke of cap at each end), in CSS px at the drawn size.
    const visible = (size: number) => (((SIGIL.ringR * SIGIL.reducedGapDeg * Math.PI) / 180 - SIGIL.stroke.reducedRing) * size) / SIGIL.box;
    expect(visible(20)).toBeGreaterThanOrEqual(4);
    expect(visible(24)).toBeGreaterThanOrEqual(4.8);
  });

  it("keeps every stroke inside r 59 (nothing clips at the viewBox)", () => {
    const kinds = ["allowed", "refused", "bill", "simulated-allowed", "simulated-refused"] as const;
    let worst = 0;
    for (let i = 0; i < 200; i++) {
      const seed = scenarioSeed(`bound-${i}`);
      for (const kind of kinds) {
        const s = sigilShape(base({ seed, kind, at: { check: (i % 9) + 1 } }));
        for (const [lines, w] of [[s.ticks, SIGIL.stroke.tick], [s.runes, SIGIL.stroke.rune], [s.cracks, SIGIL.stroke.crack]] as const)
          for (const l of lines) worst = Math.max(worst, Math.hypot(l.x1 - 60, l.y1 - 60) + w / 2, Math.hypot(l.x2 - 60, l.y2 - 60) + w / 2);
      }
    }
    expect(worst).toBeLessThanOrEqual(59);
  });
});
