import { describe, expect, it } from "vitest";
import { PALETTE } from "@/brand/mark";
import { scenarioSeed } from "@/lib/sigil/seed";
import { sigilShape } from "@/lib/sigil/shape";
import { sigilColours, sigilParts, sigilSvg } from "@/lib/sigil/svg";

const seed = scenarioSeed("svg");
const refused = sigilShape({ seed, kind: "refused", action: "BUY", at: { check: 4 }, size: 120 });
const allowed = sigilShape({ seed, kind: "allowed", action: "BUY", size: 120 });

describe("sigil SVG (spec 3.3, 3.4)", () => {
  it("colours each kind in each tone from PALETTE only", () => {
    expect(sigilColours("allowed", "night")).toEqual({ ring: PALETTE.lampPass, ticks: PALETTE.lampPass, runes: PALETTE.passLit, heart: PALETTE.passLit, cracks: PALETTE.lampPass });
    expect(sigilColours("refused", "night")).toEqual({ ring: PALETTE.lampRefuse, ticks: PALETTE.lampRefuse, runes: PALETTE.refuseLit, heart: PALETTE.refuseLit, cracks: PALETTE.lampRefuse });
    expect(sigilColours("bill", "night")).toEqual({ ring: PALETTE.lcd2, ticks: PALETTE.lcd2, runes: PALETTE.lcd2, heart: PALETTE.lcd2, cracks: PALETTE.lcd2 });
    expect(sigilColours("simulated-refused", "night")).toEqual({ ring: PALETTE.lcd2, ticks: PALETTE.lcd2, runes: PALETTE.lcd2, heart: PALETTE.refuseLit, cracks: PALETTE.refuseLit });
    expect(sigilColours("allowed", "paper").ring).toBe(PALETTE.accent);
    expect(sigilColours("refused", "paper").ring).toBe(PALETTE.refuse);
    expect(sigilColours("bill", "paper").ring).toBe(PALETTE.ink3);
    expect(sigilColours("simulated-allowed", "paper")).toMatchObject({ ring: PALETTE.ink3, heart: PALETTE.accent });
  });

  it("draws a closed ring as a circle and a broken one as its arc", () => {
    expect(sigilParts(allowed, "night").find((p) => p.part === "ring")).toMatchObject({ tag: "circle", attrs: { r: 44 } });
    expect(sigilParts(refused, "night").find((p) => p.part === "ring")).toMatchObject({ tag: "path", attrs: { d: refused.ring.path } });
  });

  it("dashes a simulated ring", () => {
    const s = sigilShape({ seed, kind: "simulated-allowed", action: "BUY", size: 120 });
    expect(sigilParts(s, "night").find((p) => p.part === "ring")!.attrs["stroke-dasharray"]).toBe("3 3");
  });

  it("keeps a simulated ring's gaps visible at small sizes, where the ring is 6 units thick", () => {
    // Round caps add half the stroke to each end of a dash, so a gap shows only where it is longer than the stroke.
    // At full size, 3 on 3 at 1.5 leaves a 1.5-unit gap (one stroke); the reduced ring keeps that proportion.
    for (const kind of ["simulated-allowed", "simulated-refused"] as const) {
      for (const size of [120, 32, 28]) {
        const s = sigilShape({ seed, kind, action: "BUY", ...(kind === "simulated-refused" ? { at: { check: 4 } } : {}), size });
        const ring = sigilParts(s, "night").find((p) => p.part === "ring")!.attrs;
        const [on, off] = String(ring["stroke-dasharray"]).split(" ").map(Number) as [number, number];
        const w = Number(ring["stroke-width"]);
        expect(off - w, `${kind} at ${size} px`).toBeGreaterThanOrEqual(w);
        expect(on, `${kind} at ${size} px`).toBe(off);
      }
    }
  });

  it("writes a hidden, text-free svg of the asked size", () => {
    const svg = sigilSvg(refused, "night", 96);
    expect(svg).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 120 120" width="96" height="96"/);
    expect(svg).toContain('aria-hidden="true"');
    expect(svg).toContain('data-sigil-kind="refused"');
    expect(svg).not.toMatch(/<title|<text|<desc/);
    expect(svg.replace(/<[^>]*>/g, "").trim()).toBe("");
    expect(svg).not.toMatch(/0x[0-9a-f]{40,}/i);
  });

  it("leaves out empty groups (the reduced grammar has no ticks or runes)", () => {
    const small = sigilShape({ seed, kind: "allowed", action: "BUY", size: 20 });
    const parts = sigilParts(small, "night").map((p) => p.part);
    expect(parts).toEqual(["ring", "heart"]);
  });
});
