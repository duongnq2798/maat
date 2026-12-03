// @vitest-environment node
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
const PARTS = new URL("../components/instrument/", import.meta.url);
/**
 * The folders whose class lists the dark-surface scan reads (spec 2026-12-03 section 9): "." is components' own root
 * files (the Simulator, the fork engine, the real vault), and charts and live hold the landing's chart and live strip.
 */
const SCANNED = [".", "charts", "instrument", "live", "sections", "ui"] as const;

/** Every --color-* token in app/globals.css, by name: the first declaration wins, as in the pinned tests. */
const TOKENS = new Map<string, string>();
for (const [, name, hex] of css.matchAll(/--color-([a-z0-9-]+):\s*(#[0-9A-Fa-f]{6})\s*;/g)) {
  if (!TOKENS.has(name!)) TOKENS.set(name!, hex!.toUpperCase());
}

function hex(name: string): string {
  const value = TOKENS.get(name);
  if (value === undefined) throw new Error(`no --color-${name} in app/globals.css`);
  return value;
}

/** WCAG 2.2 relative luminance of an sRGB colour "#RRGGBB". */
function luminance(colour: string): number {
  const n = Number.parseInt(colour.slice(1), 16);
  const channel = (c: number) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
}

/** WCAG contrast ratio of two colours, 1 to 21. */
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** A ratio rounded as the spec's tables give it. */
const ratio = (fg: string, bg: string) => Number(contrast(hex(fg), hex(bg)).toFixed(2));

/** "small": text at 12 px or less, 7:1 or more. "text": any larger text, 4.5:1 or more (spec section 9.2). */
type Size = "small" | "text";
const MIN: Readonly<Record<Size, number>> = { small: 7, text: 4.5 };

interface Pair {
  fg: string;
  bg: string;
  size: Size;
  use: string;
}

// Every text pair the instrument parts declare (spec section 9.2), by token name.
const PAIRS: readonly Pair[] = [
  { fg: "lcd", bg: "ink", size: "small", use: "readout text on the ink chassis" },
  { fg: "lcd", bg: "chassis-2", size: "small", use: "readout text in a raised window" },
  { fg: "lcd-2", bg: "ink", size: "small", use: "bezel keys, lamp words and plates on the chassis" },
  { fg: "lcd-2", bg: "chassis-2", size: "small", use: "the same in a raised window" },
  { fg: "pass-lit", bg: "ink", size: "small", use: "a lit pass word on the chassis" },
  { fg: "pass-lit", bg: "chassis-2", size: "small", use: "a lit pass word in a raised window" },
  { fg: "refuse-lit", bg: "ink", size: "small", use: "a lit refusal word on the chassis" },
  { fg: "refuse-lit", bg: "chassis-2", size: "small", use: "a lit refusal word in a raised window" },
  { fg: "label", bg: "bg", size: "small", use: "engraved labels, lamp words, plates and meter numbers on the white faceplate" },
  { fg: "label", bg: "surface-soft", size: "small", use: "the same on the surface-soft faceplate of #reasons" },
  { fg: "refuse-ink", bg: "refuse-tint", size: "text", use: "refusal text above 12 px on the refuse tint" },
  { fg: "ink", bg: "bg", size: "text", use: "a lamp's 13 px label words, the ThumbBar's verdict, on the white bar (review of PR #120)" },
  // The night landing (spec 2026-12-03 sections 2.1 and 2.2): the remap's text colours on its three grounds.
  { fg: "lcd", bg: "night", size: "small", use: "the night landing's body text and headings" },
  { fg: "lcd", bg: "night-2", size: "small", use: "text on the night landing's plates, chips and tiles" },
  { fg: "lcd", bg: "night-line", size: "small", use: "a quiet reason chip's words on night-line" },
  { fg: "lcd-2", bg: "night", size: "small", use: "secondary text, labels and codes on the night landing" },
  { fg: "lcd-2", bg: "night-2", size: "small", use: "the same on a night-2 plate or tile" },
  { fg: "lcd-2", bg: "night-line", size: "small", use: "a skipped check's mark on night-line" },
  { fg: "pass-lit", bg: "night", size: "small", use: "links, the H1's accent and an allowed word on night" },
  { fg: "pass-lit", bg: "night-2", size: "small", use: "an allowed word or a pass mark on a night-2 plate" },
  { fg: "refuse-lit", bg: "night", size: "small", use: "a refused word on night" },
  { fg: "refuse-lit", bg: "night-2", size: "small", use: "a refused word, a FAIL mark and the hot refusal chip on night-2" },
  { fg: "night", bg: "lcd", size: "text", use: "the first CTA's words on its lcd pill (.pill-dark)" },
  { fg: "night", bg: "pass-lit", size: "text", use: "the same pill under the pointer" },
];

/** Lamps, borders and rings that carry meaning on the night landing: 3:1 or more (WCAG 2.2, 1.4.11). */
const GRAPHICS: readonly { fg: string; bg: string; use: string }[] = [
  { fg: "lamp-pass", bg: "night", use: "an allowed lamp and border" },
  { fg: "lamp-pass", bg: "night-2", use: "an allowed plate's border" },
  { fg: "lamp-refuse", bg: "night", use: "a refused lamp, and the wall's featured outline" },
  { fg: "lamp-refuse", bg: "night-2", use: "a refused plate's border and the hot chip's ring" },
  { fg: "pass-lit", bg: "night", use: "the focus ring" },
  { fg: "pass-lit", bg: "night-2", use: "the focus ring on a plate or tile" },
  // Review Focus 6: the parts the remap alone would have collapsed onto their ground.
  { fg: "pass-lit", bg: "night-line", use: "the engine card's selected tab's ring on its night-line track" },
  { fg: "lamp-pass", bg: "night-line", use: "the time slider's NYSE session band on its night-line track" },
  { fg: "lamp-pass", bg: "night-2", use: "the market-hours chart's feed bars on a night-2 card" },
];

// The pinned exception: the ReasonTag code keeps ink-2, which e2e/smoke.spec.ts:159 pins, at 11 px: 4.5:1 or more.
const EXCEPTIONS: readonly Pair[] = [
  { fg: "ink-2", bg: "bg", size: "small", use: "the ReasonTag code on white" },
  { fg: "ink-2", bg: "surface-soft", size: "small", use: "the ReasonTag code on surface-soft" },
];
const EXCEPTION_MIN = 4.5;

/** The dark surfaces, and the colours never used as text on them (spec section 9.2; spec 2026-12-03 section 9). */
const DARK = ["ink", "chassis-2", "night", "night-2"];
const NEVER_ON_DARK = ["accent", "refuse", "ink-2", "ink", "ink-body", "ink-3", "label"];
/** A class list that sets a dark surface, and one that sets a never-on-dark text. `(?![\w-])` keeps text-refuse-lit apart from text-refuse. */
const DARK_SURFACE = new RegExp(`\\bbg-(${DARK.join("|")})(?![\\w-])`);
const LIGHT_TEXT = new RegExp(`\\btext-(${NEVER_ON_DARK.join("|")})(?![\\w-])`);
/** The class lists the scan flags: a dark surface and a light-ground text in one string. */
const flagged = (list: string) => DARK_SURFACE.test(list) && LIGHT_TEXT.test(list);

/**
 * The class lists in a source, as elements get them. A "..." string is one list. A one-line template is one list per
 * quoted branch: its literal text (every `${...}` taken out) plus that branch, since an element gets the literal classes
 * and one branch, never both branches. So `px-2 ${hot ? "bg-night-2 text-refuse-lit" : "bg-line-soft text-ink"}` is
 * two lists, and neither is flagged; `bg-night-2 ${on ? "text-ink" : "text-lcd"}` is flagged.
 */
function classLists(text: string): string[] {
  return [...text.matchAll(/"[^"\n]*"|`[^`\n]*`/g)].flatMap(([m]) => {
    if (!m.startsWith("`")) return [m];
    const literal = m.replace(/\$\{[^}]*\}/g, " ");
    const branches = [...m.matchAll(/"[^"\n]*"/g)].map(([q]) => q);
    return branches.length === 0 ? [literal] : branches.map((q) => `${literal} ${q}`);
  });
}

/** `a` mixed into `b` at `p` (0 to 1), as CSS color-mix(in srgb, a p, b) composites it: "#RRGGBB". */
function mixHex(a: string, b: string, p: number): string {
  const [x, y] = [Number.parseInt(a.slice(1), 16), Number.parseInt(b.slice(1), 16)];
  const channel = (shift: number) => Math.round(p * ((x >> shift) & 255) + (1 - p) * ((y >> shift) & 255));
  return `#${[16, 8, 0].map((s) => channel(s).toString(16).padStart(2, "0")).join("")}`.toUpperCase();
}

const name = (p: Pair) => `${p.fg} on ${p.bg} (${p.use})`;

/** The source of every file in the scanned folders, named "folder/File.tsx" ("./File.tsx" for components' root). */
function scannedSources(): { file: string; text: string }[] {
  return SCANNED.flatMap((dir) => {
    const url = new URL(`../components/${dir}/`, import.meta.url);
    if (!existsSync(url)) return [];
    return readdirSync(url)
      .filter((f) => /\.tsx?$/.test(f))
      .map((f) => ({ file: `${dir}/${f}`, text: readFileSync(new URL(f, url), "utf8") }));
  });
}

/** The source of every part in components/instrument (none yet is fine: the folder fills up task by task). */
function partSources(): { file: string; text: string }[] {
  if (!existsSync(PARTS)) return [];
  return readdirSync(PARTS)
    .filter((f) => /\.tsx?$/.test(f))
    .map((file) => ({ file, text: readFileSync(new URL(file, PARTS), "utf8") }));
}

describe("instrument contrast (spec 2026-11-23 section 9.2)", () => {
  it("computes the ratios the spec gives", () => {
    expect(contrast("#FFFFFF", "#000000")).toBeCloseTo(21, 10);
    expect(ratio("lcd", "ink")).toBe(17.66);
    expect(ratio("lcd-2", "ink")).toBe(9.98);
    expect(ratio("lcd-2", "chassis-2")).toBe(9.2);
    expect(ratio("pass-lit", "ink")).toBe(9.19);
    expect(ratio("refuse-lit", "ink")).toBe(9.38);
    expect(ratio("label", "bg")).toBe(7.96);
    expect(ratio("label", "surface-soft")).toBe(7.43);
    expect(ratio("refuse-ink", "refuse-tint")).toBe(6.62);
    expect(ratio("ink-2", "bg")).toBe(6.22);
    expect(ratio("ink-2", "surface-soft")).toBe(5.8);
    expect(ratio("ink-2", "ink")).toBe(3.13);
    expect(ratio("ink-3", "bg")).toBe(3.19);
    expect(ratio("refuse", "refuse-tint")).toBe(4.69);
  });

  it("names only tokens app/globals.css declares", () => {
    for (const p of [...PAIRS, ...EXCEPTIONS]) {
      expect(TOKENS.has(p.fg), `--color-${p.fg}`).toBe(true);
      expect(TOKENS.has(p.bg), `--color-${p.bg}`).toBe(true);
    }
  });

  it.each(PAIRS.map((p) => [name(p), p] as const))("%s meets its minimum", (_, p) => {
    expect(contrast(hex(p.fg), hex(p.bg))).toBeGreaterThanOrEqual(MIN[p.size]);
  });

  it.each(EXCEPTIONS.map((p) => [name(p), p] as const))("%s is the pinned exception: 4.5:1 or more, under 7:1", (_, p) => {
    const r = contrast(hex(p.fg), hex(p.bg));
    expect(r).toBeGreaterThanOrEqual(EXCEPTION_MIN);
    expect(r).toBeLessThan(MIN.small);
  });

  it("never declares accent or refuse as text on ink, nor ink-2 on ink", () => {
    for (const p of [...PAIRS, ...EXCEPTIONS]) {
      expect(DARK.includes(p.bg) && NEVER_ON_DARK.includes(p.fg), name(p)).toBe(false);
    }
  });

  it("gives every text colour an instrument part uses a declared pair", () => {
    const declared = new Set([...PAIRS, ...EXCEPTIONS].map((p) => p.fg));
    for (const { file, text } of partSources()) {
      for (const [, colour] of text.matchAll(/\btext-([a-z][a-z0-9-]*)/g)) {
        if (TOKENS.has(colour!)) expect(declared.has(colour!), `${file} uses text-${colour}`).toBe(true);
      }
    }
  });

  it("computes the night ratios spec 2026-12-03 section 2.1 gives", () => {
    expect(ratio("lcd", "night")).toBe(17.81);
    expect(ratio("lcd", "night-2")).toBe(16.6);
    expect(ratio("lcd-2", "night")).toBe(10.06);
    expect(ratio("lcd-2", "night-2")).toBe(9.38);
    expect(ratio("pass-lit", "night")).toBe(9.27);
    expect(ratio("pass-lit", "night-2")).toBe(8.64);
    expect(ratio("refuse-lit", "night")).toBe(9.46);
    expect(ratio("refuse-lit", "night-2")).toBe(8.81);
    expect(ratio("lamp-pass", "night")).toBe(4.54);
    expect(ratio("lamp-pass", "night-2")).toBe(4.23);
    expect(ratio("lamp-refuse", "night")).toBe(6.29);
    expect(ratio("lamp-refuse", "night-2")).toBe(5.86);
    expect(ratio("night", "lcd")).toBe(17.81);
    expect(ratio("night", "pass-lit")).toBe(9.27);
  });

  it.each(GRAPHICS.map((g) => [`${g.fg} on ${g.bg} (${g.use})`, g] as const))("%s reads as a graphic, 3:1 or more", (_, g) => {
    expect(contrast(hex(g.fg), hex(g.bg))).toBeGreaterThanOrEqual(3);
  });

  it("flags a light-ground text on a dark surface, and not a lit colour whose name starts like one", () => {
    expect(flagged('"bg-ink text-ink"')).toBe(true);
    expect(flagged('"bg-night-2 text-label"')).toBe(true);
    expect(flagged('"bg-night-2 text-refuse-lit ring-1"')).toBe(false);
    expect(flagged('"bg-ink-2 text-ink"')).toBe(false);
    expect(flagged('"border border-lamp-refuse bg-night-2 text-lcd"')).toBe(false);
  });

  it("judges a ternary template once per branch, as elements get it", () => {
    const hot = '`rounded-md px-2 ${hot ? "bg-night-2 text-refuse-lit ring-1 ring-inset ring-lamp-refuse" : "bg-line-soft text-ink"}`';
    expect(classLists(hot)).toHaveLength(2);
    expect(classLists(hot).some(flagged)).toBe(false);
    expect(classLists('`bg-night-2 ${on ? "text-ink" : "text-lcd"}`').some(flagged)).toBe(true);
    expect(classLists('`bg-night ${size} text-label`').some(flagged)).toBe(true);
    expect(classLists('"bg-night text-lcd"')).toEqual(['"bg-night text-lcd"']);
  });

  it("never puts a light-ground text colour in a class list that sets a dark or night surface", () => {
    const sources = scannedSources();
    // A scan that reads nothing passes nothing: every scanned folder holds files.
    for (const dir of SCANNED) expect(sources.some((s) => s.file.startsWith(`${dir}/`)), dir).toBe(true);
    for (const { file, text } of sources) {
      for (const list of classLists(text)) {
        expect(flagged(list), `${file}: ${list}`).toBe(false);
      }
    }
  });

  it("draws the night's control borders, line-strong, at 3:1 or more on night and night-2 (WCAG 1.4.11)", () => {
    const m = /\[data-world="night"\]\s*\{[^}]*--color-line-strong:\s*color-mix\(in srgb, var\(--color-lcd-2\) (\d+)%, var\(--color-night-2\)\);/.exec(css);
    expect(m, "the Night Hall remap's line-strong").not.toBeNull();
    const border = mixHex(hex("lcd-2"), hex("night-2"), Number(m![1]) / 100);
    expect(border).toBe("#626777");
    expect(contrast(border, hex("night"))).toBeGreaterThanOrEqual(3);
    expect(contrast(border, hex("night-2"))).toBeGreaterThanOrEqual(3);
    // night-line, which the spec's table gave it, would not: 1.34:1 and 1.25:1.
    expect(contrast(hex("night-line"), hex("night-2"))).toBeLessThan(3);
  });

  it("shades the time slider's session lighter than its closed hours on night, and 3:1 apart", () => {
    expect(luminance(hex("lamp-pass"))).toBeGreaterThan(luminance(hex("night-line")));
    expect(ratio("lamp-pass", "night-line")).toBe(3.4);
    // What the remap alone gave: a session in night-2, darker than the night-line hours around it.
    expect(luminance(hex("night-2"))).toBeLessThan(luminance(hex("night-line")));
  });
});

// Night Hall amendment 1, A2 and section 2.1 (spec 2026-12-03 amendment 1): Base Blue is the light accent, and only the
// light accent. It is retuned in place (no token is added), and the night world remaps it to its own tints.
describe("Base Blue on paper (amendment 1, section 2.1)", () => {
  it("is the paper accent, at the ratios the amendment gives", () => {
    expect(hex("accent")).toBe("#0000FF");
    expect(ratio("accent", "bg")).toBe(8.59);
    expect(ratio("accent", "surface-soft")).toBe(8.02);
    expect(ratio("accent", "accent-tint")).toBe(7.64);
    expect(contrast(hex("accent"), hex("bg"))).toBeGreaterThanOrEqual(8.5);
    expect(contrast(hex("accent"), hex("surface-soft"))).toBeGreaterThanOrEqual(8.0);
    expect(contrast(hex("accent"), hex("accent-tint"))).toBeGreaterThanOrEqual(7.6);
    expect(contrast(hex("refuse"), hex("bg"))).toBeGreaterThanOrEqual(5.1);
    expect(contrast(hex("ink-2"), hex("bg"))).toBeGreaterThanOrEqual(6.2);
  });

  it("fails on night, so the night world never draws it: 2.28:1 on night and 2.13:1 on night-2", () => {
    expect(ratio("accent", "night")).toBe(2.28);
    expect(ratio("accent", "night-2")).toBe(2.13);
    expect(NEVER_ON_DARK).toContain("accent");
  });

  it("is remapped inside [data-world=\"night\"] to pass-lit, and the night block names no hex of its own", () => {
    const night = /\n {2}\[data-world="night"\]\s*\{([^}]*)\}/.exec(css);
    expect(night, "the Night Hall remap").not.toBeNull();
    expect(night![1]).toMatch(/--color-accent:\s*var\(--color-pass-lit\);/);
    expect(night![1]).not.toMatch(/#0000FF|#00F\b/i);
  });

  it("never sets ink-3 as the colour of text under 24 px in the landing's sections and ui parts", () => {
    // ink-3 is 3.19:1 on white: large text only. A list is allowed only when it also sets a size of 24 px or more.
    const large = /\btext-(?:[2-9]xl|\[(?:2[4-9]|[3-9]\d|\d{3,})px\])(?![\w-])/;
    for (const { file, text } of scannedSources().filter((s) => /^(sections|ui)\//.test(s.file))) {
      for (const list of classLists(text)) {
        if (/\btext-ink-3(?![\w-])/.test(list)) expect(large.test(list), `${file}: ${list}`).toBe(true);
      }
    }
  });
});
