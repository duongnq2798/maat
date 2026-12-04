import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SigilFigure } from "@/components/docs/SigilFigure";
import { componentText } from "@/lib/docs/component-text";
import { DATA_COMPONENTS } from "@/lib/docs/data-components";
import { RECORDED_SIGILS } from "@/lib/sigil/record";
import { SIGIL } from "@/lib/sigil/shape";

describe("docs: How a sigil is drawn (spec 3.5)", () => {
  it("is registered as a data component", () => {
    expect(DATA_COMPONENTS).toContain("SigilFigure");
  });

  it("draws every recorded Decision with its name and a link to its page", () => {
    const html = renderToStaticMarkup(<SigilFigure />);
    for (const s of RECORDED_SIGILS) {
      expect(html).toContain(`href="/ledger/${s.n}"`);
      expect(html).toContain(s.verdict.replace(/&/g, "&amp;"));
    }
    expect((html.match(/data-sigil-kind=/g) ?? []).length).toBe(RECORDED_SIGILS.length);
  });

  it("gives the Markdown copies a table of every recorded Decision's inputs", () => {
    const md = componentText("SigilFigure", {}, { exists: () => true });
    const rows = md.split("\n").filter((l) => l.startsWith("| [Decision "));
    expect(rows).toHaveLength(RECORDED_SIGILS.length);
    RECORDED_SIGILS.forEach((s, i) => {
      const row = rows[i] ?? "";
      for (const cell of [`[Decision ${s.n}](/ledger/${s.n})`, `\`${s.hash}\``, ` ${s.logIndex} `, ` ${s.kind} `, `\`${s.action}\``, s.verdict]) expect(row).toContain(cell);
      if (s.at !== null) expect(row).toContain("check" in s.at ? `check ${s.at.check}` : `after ${s.at.after}`);
    });
  });

  it("publishes the grammar's numbers on the page", () => {
    const mdx = readFileSync(join(__dirname, "../content/docs/concepts/sigils.mdx"), "utf8");
    // Degrees are written out: the docs allow no other symbol than the ones in ALLOWED_SYMBOLS (docs spec §8 gate 6).
    const numbers = ["r = 44", "r = 50", "24 degrees", "k · 30 degrees", "225 degrees", "300 degrees", "18, 26, 34, 40", "bytes 21 to 31", "<SigilFigure />"];
    for (const s of numbers) expect(mdx).toContain(s);
  });

  it("states both gap widths from the engine's own constants (amendment 1 section 2.2)", () => {
    const mdx = readFileSync(join(__dirname, "../content/docs/concepts/sigils.mdx"), "utf8");
    expect(mdx).toContain(`A refused ring has a gap of ${SIGIL.gapDeg} degrees`);
    expect(mdx).toContain(`At ${SIGIL.reducedMaxPx} px and under`);
    expect(mdx).toContain(`the gap widens to ${SIGIL.reducedGapDeg} degrees`);
    // The reason, in px at 24 px: the gap's arc length at r 44 less one reduced stroke (a round cap of half a stroke at
    // each end). 24 degrees leaves 2.5 px, 40 degrees 4.9 px. The caps take a third of a 24 degree gap, not "most".
    const px = (deg: number) => ((((SIGIL.ringR * deg * Math.PI) / 180 - SIGIL.stroke.reducedRing) * 24) / SIGIL.box).toFixed(1);
    expect(mdx).toContain(`${SIGIL.stroke.reducedRing} units wide`);
    expect(mdx).toContain(`${SIGIL.stroke.reducedRing / 2} units from each side`);
    expect(mdx).toContain(`a ${SIGIL.gapDeg} degree gap would leave a break of ${px(SIGIL.gapDeg)} px at 24 px`);
    expect(mdx).toContain(`${SIGIL.reducedGapDeg} degrees leave ${px(SIGIL.reducedGapDeg)} px`);
    expect(mdx).not.toMatch(/close most of/);
  });

  it("states the near-equal rune rule and the block heart as spec 3.3 does", () => {
    const mdx = readFileSync(join(__dirname, "../content/docs/concepts/sigils.mdx"), "utf8");
    // b starts from a and wraps: b = (a + 90) mod 180, never b + 90 (Decision 7's rune stroke 2 hits this rule).
    expect(mdx).toContain("b becomes (a + 90) mod 180");
    expect(mdx).not.toContain("b moves 90 degrees on");
    expect(mdx).toContain("a 5 by 5 block with corners of radius 1");
  });
});
