import { describe, expect, it } from "vitest";
import { PALETTE } from "@/brand/mark";
import { sigilFromArgs } from "@/lib/sigil/cli";
import { decisionSeed, scenarioSeed } from "@/lib/sigil/seed";
import { SIGIL, sigilShape } from "@/lib/sigil/shape";
import { sigilColours, sigilParts, sigilSvg } from "@/lib/sigil/svg";

const TX = `0x${"5a".repeat(16)}${"c3".repeat(16)}`;
const brief = (hash = TX, logIndex = 0, size = 120) => sigilShape({ seed: decisionSeed(hash, logIndex), kind: "brief", size });
const ring = (size: number) => sigilParts(brief(TX, 0, size), "paper").find((p) => p.part === "ring")!;

describe("a brief's mark (traction plan T8): SigilKind \"brief\"", () => {
  it("is drawn from the brief's transaction hash and log index, with the Decision seed rule", () => {
    const seed = decisionSeed(TX, 3);
    const s = sigilShape({ seed, kind: "brief", size: 120 });
    // The same feather ticks and runes a Decision in that log would carry: the grammar's bytes 0-20, unchanged.
    const asDecision = sigilShape({ seed, kind: "allowed", action: "BUY", size: 120 });
    expect(s.ticks).toEqual(asDecision.ticks);
    expect(s.runes).toEqual(asDecision.runes);
    expect(JSON.stringify(brief(TX, 0))).not.toBe(JSON.stringify(brief(TX, 1)));
    expect(JSON.stringify(brief(TX.toUpperCase().replace("0X", "0x"), 0))).toBe(JSON.stringify(brief(TX, 0)));
  });

  it("needs no action: a brief is a message to the agent, never a vault action", () => {
    expect(brief().heart).toEqual({ kind: "lozenge", r: 6 });
    expect(() => sigilShape({ seed: scenarioSeed("x"), kind: "allowed", size: 120 })).toThrow(/action/);
  });

  it("has a closed ring of dots, never solid as a Decision's nor dashed as a simulation's", () => {
    const s = brief();
    expect(s.ring).toMatchObject({ dotted: true, dashed: false, gapCentre: null, path: null });
    expect(s.cracks).toEqual([]);
    for (const kind of ["allowed", "refused", "bill", "simulated-allowed", "simulated-refused"] as const) {
      const other = sigilShape({ seed: decisionSeed(TX, 0), kind, action: "BUY", ...(kind.endsWith("refused") ? { at: { check: 4 } } : {}), size: 120 });
      expect(other.ring.dotted, kind).toBe(false);
    }
  });

  it("puts 48 round dots on the full ring (4 per feather sector) and 16 on the small one", () => {
    const C = 2 * Math.PI * SIGIL.ringR;
    for (const [size, n] of [[120, 48], [56, 48], [32, 16], [24, 16]] as const) {
      const r = ring(size);
      const [on, off] = String(r.attrs["stroke-dasharray"]).split(" ").map(Number) as [number, number];
      expect(on, `${size} px`).toBe(0);
      expect(Math.round(C / off), `${size} px`).toBe(n);
      // A dot is one stroke wide; the space between two dots is wider than a dot.
      expect(off - Number(r.attrs["stroke-width"]), `${size} px`).toBeGreaterThan(Number(r.attrs["stroke-width"]));
    }
  });

  it("is coloured in ink, never in a verdict's blue or ember, in both tones", () => {
    expect(sigilColours("brief", "paper")).toEqual({ ring: PALETTE.ink3, ticks: PALETTE.ink3, runes: PALETTE.ink, heart: PALETTE.ink, cracks: PALETTE.ink3 });
    expect(sigilColours("brief", "night")).toEqual({ ring: PALETTE.lcd2, ticks: PALETTE.lcd2, runes: PALETTE.paper, heart: PALETTE.paper, cracks: PALETTE.lcd2 });
    const verdict = [PALETTE.accent, PALETTE.refuse, PALETTE.lampPass, PALETTE.passLit, PALETTE.lampRefuse, PALETTE.refuseLit] as string[];
    for (const tone of ["paper", "night"] as const) for (const c of Object.values(sigilColours("brief", tone))) expect(verdict).not.toContain(c);
  });

  it("draws its heart as a filled lozenge, and keeps it and the dots at small sizes", () => {
    const heart = sigilParts(brief(), "paper").find((p) => p.part === "heart")!;
    expect(heart).toMatchObject({ tag: "path", attrs: { d: "M60 54L66 60L60 66L54 60Z", fill: PALETTE.ink } });
    const small = brief(TX, 0, 28);
    expect(small.reduced).toBe(true);
    expect(sigilParts(small, "paper").map((p) => p.part)).toEqual(["ring", "heart"]);
  });

  it("writes a hidden, text-free svg that keeps inside the viewBox", () => {
    const svg = sigilSvg(brief(), "paper", 96);
    expect(svg).toContain('data-sigil-kind="brief"');
    expect(svg).toContain('aria-hidden="true"');
    expect(svg.replace(/<[^>]*>/g, "").trim()).toBe("");
    let worst = 0;
    for (let i = 0; i < 200; i++) {
      const s = sigilShape({ seed: scenarioSeed(`brief-${i}`), kind: "brief", size: 120 });
      for (const l of [...s.ticks, ...s.runes]) worst = Math.max(worst, Math.hypot(l.x1 - 60, l.y1 - 60), Math.hypot(l.x2 - 60, l.y2 - 60));
    }
    expect(worst + SIGIL.stroke.rune / 2).toBeLessThanOrEqual(59);
    expect(SIGIL.ringR + SIGIL.stroke.briefRing / 2).toBeLessThanOrEqual(59);
  });

  it("can be redrawn by the script, with no action", () => {
    expect(sigilFromArgs(["--hash", TX, "--log-index", "3", "--kind", "brief", "--tone", "paper", "--size", "96"])).toBe(
      sigilSvg(sigilShape({ seed: decisionSeed(TX, 3), kind: "brief", size: 96 }), "paper", 96),
    );
  });
});
