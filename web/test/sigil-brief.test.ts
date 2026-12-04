import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PALETTE } from "@/brand/mark";
import { BRIEF_PALETTE, BRIEF_SIGIL, briefColours, briefParts, briefShape, type BriefShape } from "@/lib/sigil/brief";
import { sigilFromArgs } from "@/lib/sigil/cli";
import { decisionSeed, scenarioSeed } from "@/lib/sigil/seed";
import { SIGIL, sigilShape } from "@/lib/sigil/shape";
import { partsSvg, sigilParts, type SigilTone } from "@/lib/sigil/svg";

const TX = `0x${"5a".repeat(16)}${"c3".repeat(16)}`;
const briefSvg = (s: BriefShape, tone: SigilTone, size: number) => partsSvg("brief", briefParts(s, tone, PALETTE), size);
const brief = (hash = TX, logIndex = 0, size = 120) => briefShape(decisionSeed(hash, logIndex), size);
const ring = (size: number) => briefParts(brief(TX, 0, size), "paper", PALETTE).find((p) => p.part === "ring")!;

describe("a brief's mark (traction plan T8): SigilKind \"brief\"", () => {
  it("is drawn from the brief's transaction hash and log index, with the Decision seed rule", () => {
    const seed = decisionSeed(TX, 3);
    const s = briefShape(seed, 120);
    // The same feather ticks and runes a Decision in that log would carry: the grammar's bytes 0-20, unchanged.
    const asDecision = sigilShape({ seed, kind: "allowed", action: "BUY", size: 120 });
    expect(s.ticks).toEqual(asDecision.ticks);
    expect(s.runes).toEqual(asDecision.runes);
    expect(JSON.stringify(brief(TX, 0))).not.toBe(JSON.stringify(brief(TX, 1)));
    expect(JSON.stringify(brief(TX.toUpperCase().replace("0X", "0x"), 0))).toBe(JSON.stringify(brief(TX, 0)));
    expect(() => briefShape(new Uint8Array(31), 120)).toThrow(/32 bytes/);
  });

  it("draws no action: its heart is a filled lozenge, never a Decision's disc, ring or block", () => {
    const heart = briefParts(brief(), "paper", PALETTE).find((p) => p.part === "heart")!;
    expect(heart).toMatchObject({ tag: "path", attrs: { d: "M60 54L66 60L60 66L54 60Z", fill: PALETTE.ink } });
  });

  it("has a closed ring of round dots, never solid as a Decision's nor dashed as a simulation's", () => {
    const r = ring(120);
    expect(r.tag).toBe("circle");
    expect(String(r.attrs["stroke-dasharray"]).startsWith("0 ")).toBe(true);
    for (const kind of ["allowed", "refused", "bill", "simulated-allowed", "simulated-refused"] as const) {
      const other = sigilShape({ seed: decisionSeed(TX, 0), kind, action: "BUY", ...(kind.endsWith("refused") ? { at: { check: 4 } } : {}), size: 120 });
      const dash = sigilParts(other, "paper").find((p) => p.part === "ring")!.attrs["stroke-dasharray"];
      expect(dash === undefined || !String(dash).startsWith("0 "), kind).toBe(true);
    }
  });

  it("puts 48 round dots on the full ring (4 per feather sector) and 16 on the small one", () => {
    const C = 2 * Math.PI * SIGIL.ringR;
    for (const [size, n] of [[120, BRIEF_SIGIL.dots], [56, BRIEF_SIGIL.dots], [32, BRIEF_SIGIL.reducedDots], [24, BRIEF_SIGIL.reducedDots]] as const) {
      const r = ring(size);
      const [on, off] = String(r.attrs["stroke-dasharray"]).split(" ").map(Number) as [number, number];
      expect(on, `${size} px`).toBe(0);
      expect(Math.round(C / off), `${size} px`).toBe(n);
      // A dot is one stroke wide; the space between two dots is wider than a dot.
      expect(off - Number(r.attrs["stroke-width"]), `${size} px`).toBeGreaterThan(Number(r.attrs["stroke-width"]));
    }
    expect([BRIEF_SIGIL.dots, BRIEF_SIGIL.reducedDots]).toEqual([48, 16]);
  });

  it("is coloured in ink, never in a verdict's blue or ember, in both tones", () => {
    expect(briefColours("paper", PALETTE)).toEqual({ ring: PALETTE.ink3, ticks: PALETTE.ink3, runes: PALETTE.ink, heart: PALETTE.ink });
    expect(briefColours("night", PALETTE)).toEqual({ ring: PALETTE.lcd2, ticks: PALETTE.lcd2, runes: PALETTE.paper, heart: PALETTE.paper });
    const verdict = [PALETTE.accent, PALETTE.refuse, PALETTE.lampPass, PALETTE.passLit, PALETTE.lampRefuse, PALETTE.refuseLit] as string[];
    for (const tone of ["paper", "night"] as const) for (const c of Object.values(briefColours(tone, PALETTE))) expect(verdict).not.toContain(c);
  });

  it("keeps its dots and heart at small sizes, as the small grammar keeps a Decision's ring and heart", () => {
    const small = brief(TX, 0, 28);
    expect(small.reduced).toBe(true);
    expect(briefParts(small, "paper", PALETTE).map((p) => p.part)).toEqual(["ring", "heart"]);
    expect(briefParts(brief(), "paper", PALETTE).map((p) => p.part)).toEqual(["ring", "ticks", "runes", "heart"]);
  });

  it("writes a hidden, text-free svg that keeps inside the viewBox", () => {
    const svg = briefSvg(brief(), "paper", 96);
    expect(svg).toContain('data-sigil-kind="brief"');
    expect(svg).toContain('aria-hidden="true"');
    expect(svg.replace(/<[^>]*>/g, "").trim()).toBe("");
    let worst = 0;
    for (let i = 0; i < 200; i++) {
      const s = briefShape(scenarioSeed(`brief-${i}`), 120);
      for (const l of [...s.ticks, ...s.runes]) worst = Math.max(worst, Math.hypot(l.x1 - 60, l.y1 - 60), Math.hypot(l.x2 - 60, l.y2 - 60));
    }
    expect(worst + SIGIL.stroke.rune / 2).toBeLessThanOrEqual(59);
    expect(SIGIL.ringR + BRIEF_SIGIL.ringWidth / 2).toBeLessThanOrEqual(59);
  });

  it("can be redrawn by the script, with no action", () => {
    expect(sigilFromArgs(["--hash", TX, "--log-index", "3", "--kind", "brief", "--tone", "paper", "--size", "96"])).toBe(
      briefSvg(briefShape(decisionSeed(TX, 3), 96), "paper", 96),
    );
  });

  it("lives apart from the Decisions' grammar, so the pages that draw only Decisions carry none of it", () => {
    for (const file of ["lib/sigil/shape.ts", "lib/sigil/svg.ts", "components/ui/Sigil.tsx"]) {
      const src = readFileSync(file, "utf8");
      expect(src, file).not.toMatch(/from "\.\/brief"|from "@\/lib\/sigil\/brief"/);
      expect(src, file).not.toMatch(/lozenge/);
    }
  });

  it("copies each colour it takes from PALETTE, unchanged", () => {
    for (const [k, v] of Object.entries(BRIEF_PALETTE)) expect(v, k).toBe(PALETTE[k as keyof typeof PALETTE]);
  });

  it("keeps brand/mark.ts away from /ask's client code, so the landing's Balance stays its one client importer", () => {
    // A second client importer of PALETTE (or of svg.ts, which imports it) stops webpack inlining brand/mark.ts into the
    // Balance and ships the whole module with the landing: CI weighed that at +266 B of its JS. `import type` is erased.
    for (const file of ["lib/sigil/brief.ts", "lib/sigil/card.ts", "app/(site)/ask/BriefCard.tsx", "app/(site)/ask/BriefFeed.tsx"]) {
      const runtime = readFileSync(file, "utf8")
        .split("\n")
        .filter((l) => /^import (?!type )/.test(l));
      expect(runtime.filter((l) => /brand\/mark|sigil\/svg"|"\.\/svg"/.test(l)), file).toEqual([]);
    }
  });
});
