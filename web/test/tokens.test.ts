// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");

// Spec §2.1, verbatim, except accent: Base Blue since the Night Hall amendment 1, A2 (spec 2026-12-03 amendment 1,
// section 2.1), which retunes the token's value and adds none.
const SPEC_TOKENS: Record<string, string> = {
  bg: "#FFFFFF",
  "surface-soft": "#F6F7F9",
  "surface-head": "#FBFBFC",
  line: "#E6E8EC",
  "line-soft": "#F1F2F5",
  "line-strong": "#D5D8DF",
  ink: "#0B0D12",
  "ink-2": "#5A6170",
  "ink-3": "#8A90A0",
  "ink-body": "#3D4350",
  accent: "#0000FF",
  "accent-tint": "#EEF1FF",
  "accent-soft": "#DCE2FF",
  refuse: "#C2410C",
  "refuse-tint": "#FFF1EA",
  "refuse-hatch": "#F3B79A",
  "code-key": "#8EA2FF",
  "code-type": "#7DD3C0",
};

describe("design tokens (spec §2.1)", () => {
  it.each(Object.entries(SPEC_TOKENS))("--color-%s is %s", (name, hex) => {
    const m = new RegExp(`--color-${name}:\\s*(#[0-9A-Fa-f]{6})\\s*;`).exec(css);
    expect(m?.[1]?.toUpperCase()).toBe(hex);
  });

  it("gives the docs' Fumadocs primary and focus ring the same accent (amendment 1, A2)", () => {
    const docs = readFileSync(new URL("../app/(docs)/docs.css", import.meta.url), "utf8");
    for (const name of ["primary", "ring"]) {
      const m = new RegExp(`--color-fd-${name}:\\s*(#[0-9A-Fa-f]{6})\\s*;`).exec(docs);
      expect(m?.[1]?.toUpperCase(), `--color-fd-${name}`).toBe(SPEC_TOKENS.accent);
    }
  });

  it("maps the fonts to Geist", () => {
    expect(css).toMatch(/--font-sans:\s*var\(--font-geist-sans\)/);
    expect(css).toMatch(/--font-mono:\s*var\(--font-geist-mono\)/);
  });

  it("uses a 16px gutter under 720px", () => {
    expect(css).toMatch(/@media \(max-width: 720px\)\s*\{\s*\.wrap\s*\{\s*padding-inline:\s*16px;/);
  });
});

describe("motion (spec §2.3)", () => {
  it("reduced motion switches every animation off", () => {
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{[\s\S]*animation:\s*none\s*!important/);
  });

  // Redesign "One balance", M5 (premium-product-ui: every transition becomes a 120 ms crossfade, nothing moves, colour
  // still changes, information is never removed). No animation runs, so each part shows its base style, its final frame,
  // at once (e2e/landing-weighing.spec.ts and e2e/ledger.spec.ts pin that); only colour and opacity transition, over the
  // 120 ms tick, where they used to cut.
  it("under reduced motion, crossfades colour and opacity over 120 ms and moves nothing", () => {
    const reduce = /@media \(prefers-reduced-motion: reduce\)\s*\{([\s\S]*?)\n\}/.exec(css)![1]!;
    const all = /\*,\s*\*::before,\s*\*::after\s*\{([^}]*)\}/.exec(reduce)![1]!;
    expect(all).toMatch(/animation:\s*none\s*!important;/);
    expect(all).toMatch(/transition-property:\s*color, background-color, border-color, opacity\s*!important;/);
    expect(all).toMatch(/transition-duration:\s*var\(--t-tick\)\s*!important;/);
    expect(all).not.toMatch(/transition:\s*none/);
    expect(css).toMatch(/--t-tick:\s*120ms;/);
    // Only the scroll and the rule above: no part gets a motion of its own back.
    expect(reduce.replace(/\/\*[\s\S]*?\*\//g, "").match(/\{/g)).toHaveLength(2);
  });

  it("never parks content at opacity 0 outside @keyframes", () => {
    const outsideKeyframes = css.replace(/@keyframes[^{]+\{(?:[^{}]*\{[^}]*\})*[^}]*\}/g, "");
    expect(outsideKeyframes).not.toMatch(/opacity:\s*0\s*[;}]/);
  });
});
