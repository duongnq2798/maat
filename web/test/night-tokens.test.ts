import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(join(__dirname, "../app/globals.css"), "utf8");

const NIGHT = { night: "#080B18", "night-2": "#0F1427", "night-line": "#1F2744" } as const;
const tok = (name: string) => new RegExp(`--color-${name}:\\s*(#[0-9A-Fa-f]{6})\\s*;`).exec(css)?.[1]?.toUpperCase();

// WCAG 2.2 relative luminance and contrast.
const lum = (hex: string) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
};
const ratio = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x! + 0.05) / (y! + 0.05);
};

describe("Night Hall tokens (spec 2026-12-03 section 2.1)", () => {
  it.each(Object.entries(NIGHT))("declares --color-%s: %s once, after the instrument block", (name, hex) => {
    const all = [...css.matchAll(new RegExp(`--color-${name}:\\s*(#[0-9A-Fa-f]{6})\\s*;`, "g"))];
    expect(all).toHaveLength(1);
    expect(all[0]![1]).toBe(hex);
    expect(all[0]!.index).toBeGreaterThan(css.indexOf("--ease-instrument:"));
    expect(all[0]!.index).toBeLessThan(css.indexOf("/* springs:start"));
  });

  // Text pairs need 7:1 (12 px or less, the strictest use); lamp colours are graphics only and need 3:1.
  const TEXT = ["lcd", "lcd-2", "pass-lit", "refuse-lit"] as const;
  const GRAPHIC = ["lamp-pass", "lamp-refuse"] as const;
  const PINNED: Record<string, Record<string, number>> = {
    night: { lcd: 17.81, "lcd-2": 10.06, "pass-lit": 9.27, "refuse-lit": 9.46, "lamp-pass": 4.54, "lamp-refuse": 6.29 },
    "night-2": { lcd: 16.6, "lcd-2": 9.38, "pass-lit": 8.64, "refuse-lit": 8.81, "lamp-pass": 4.23, "lamp-refuse": 5.86 },
  };
  it.each(["night", "night-2"])("holds the spec's contrast on %s", (ground) => {
    const bg = tok(ground)!;
    for (const fg of TEXT) {
      const r = ratio(tok(fg)!, bg);
      expect(r, `${fg} on ${ground}`).toBeGreaterThanOrEqual(7);
      expect(r).toBeCloseTo(PINNED[ground]![fg]!, 1);
    }
    for (const fg of GRAPHIC) {
      const r = ratio(tok(fg)!, bg);
      expect(r, `${fg} on ${ground}`).toBeGreaterThanOrEqual(3);
      expect(r).toBeCloseTo(PINNED[ground]![fg]!, 1);
    }
  });
});
