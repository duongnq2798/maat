// The banner system "Receipts" (npm run banner): the Signal tokens it may draw with, its canvases and its type tiers.
// A PNG cannot read CSS variables, so the colours are copied here; test/banner-truth.test.ts holds each one equal to
// the token of the same name in app/globals.css, except the ones SIGNAL_KEPT names, and no other colour may appear on a
// banner.

/** The Signal tokens a banner uses, each the app/globals.css `--color-<name>` named beside it. */
export const SIGNAL = {
  /** --color-bg: the receipt's paper. */
  paper: "#FFFFFF",
  /** --color-surface-soft: the ground under the grid. */
  ground: "#F6F7F9",
  /** --color-grid. */
  grid: "#EEF0F4",
  /** --color-ink: text, QR modules and the order-block square. */
  ink: "#0B0D12",
  /** --color-ink-2: labels and the promise. */
  ink2: "#5A6170",
  /** --color-ink-3: hairline marks and the rail's baseline only. */
  ink3: "#8A90A0",
  /** --color-line. */
  line: "#E6E8EC",
  /** --color-line-strong: the receipt's frame and the chips' outline. */
  lineStrong: "#D5D8DF",
  /** --color-accent before Base Blue: the system, or allowed. The posted banners keep it (see SIGNAL_KEPT). */
  accent: "#1F3BFF",
  /** --color-accent-soft: NYSE session spans. */
  accentSoft: "#DCE2FF",
  /** --color-refuse: refused, and only refused. */
  refuse: "#C2410C",
  /** --color-feather: the Balance's feather, as the mark draws it. */
  feather: "#6E83FF",
} as const;
export type SignalName = keyof typeof SIGNAL;

/** The globals.css token each SIGNAL entry copies. */
export const SIGNAL_TOKEN: Readonly<Record<SignalName, string>> = {
  paper: "--color-bg",
  ground: "--color-surface-soft",
  grid: "--color-grid",
  ink: "--color-ink",
  ink2: "--color-ink-2",
  ink3: "--color-ink-3",
  line: "--color-line",
  lineStrong: "--color-line-strong",
  accent: "--color-accent",
  accentSoft: "--color-accent-soft",
  refuse: "--color-refuse",
  feather: "--color-feather",
};

/**
 * The Signal colours the banners keep after the site's token moved. The site's light accent became Base Blue #0000FF
 * (Night Hall amendment 1, A2, PR N1), and the amendment keeps the Receipts banners, already posted, as they were.
 */
export const SIGNAL_KEPT: Readonly<Partial<Record<SignalName, string>>> = { accent: "#1F3BFF" };

/** The canvases a banner is drawn at. `safe` is the box every text keeps inside; `corner` the square at each corner it keeps out of. */
export const CANVASES = {
  wide: { width: 1600, height: 900, safe: { left: 80, top: 80, right: 1520, bottom: 820 }, corner: 96 },
  tall: { width: 1080, height: 1350, safe: { left: 80, top: 80, right: 1000, bottom: 1270 }, corner: 96 },
  /**
   * The X profile header: the avatar covers x 0-420, y 260-500, so nothing but the grid goes there (AVATAR_BOX); above
   * it, the promise may start at the left margin.
   */
  header: { width: 1500, height: 500, safe: { left: 96, top: 72, right: 1420, bottom: 428 }, corner: 96 },
} as const;
export type CanvasName = keyof typeof CANVASES;

/**
 * The box a layout places its text in: the safe box, its left edge moved in past the corner squares. A layout keeps
 * its text out of the right-hand corners itself, and brand/banner/render.tsx checks every page for both rules.
 */
export const CONTENT: Readonly<Record<CanvasName, { left: number; top: number; right: number; bottom: number }>> = {
  wide: { left: 96, top: 80, right: 1520, bottom: 820 },
  tall: { left: 96, top: 80, right: 1000, bottom: 1270 },
  header: { left: 96, top: 72, right: 1420, bottom: 428 },
};

/** The least space between the footer and anything drawn above it (visual review: no paper touching the lockup). */
export const FOOTER_CLEARANCE = 20;

/** The X header's avatar box: no text and no mark inside it. */
export const AVATAR_BOX = { left: 0, top: 260, right: 420, bottom: 500 } as const;

export interface Tier {
  size: number;
  weight: 500 | 600;
  mono: boolean;
  tracking: string;
  lineHeight: number;
}

/** The six type tiers, at 1600 (wide and header) and at 1080 (tall). Nothing is set below the L tier. */
export const TIERS = {
  wide: {
    T1: { size: 112, weight: 600, mono: false, tracking: "-0.04em", lineHeight: 1 },
    H: { size: 68, weight: 600, mono: false, tracking: "-0.035em", lineHeight: 1.04 },
    P: { size: 36, weight: 500, mono: false, tracking: "-0.02em", lineHeight: 1.2 },
    D: { size: 28, weight: 500, mono: true, tracking: "0em", lineHeight: 1.25 },
    L: { size: 24, weight: 500, mono: true, tracking: "0.08em", lineHeight: 1.25 },
    F: { size: 24, weight: 500, mono: false, tracking: "0em", lineHeight: 1.3 },
  },
  tall: {
    T1: { size: 96, weight: 600, mono: false, tracking: "-0.04em", lineHeight: 1 },
    H: { size: 60, weight: 600, mono: false, tracking: "-0.035em", lineHeight: 1.04 },
    P: { size: 32, weight: 500, mono: false, tracking: "-0.02em", lineHeight: 1.2 },
    D: { size: 26, weight: 500, mono: true, tracking: "0em", lineHeight: 1.25 },
    L: { size: 22, weight: 500, mono: true, tracking: "0.08em", lineHeight: 1.25 },
    F: { size: 22, weight: 500, mono: false, tracking: "0em", lineHeight: 1.3 },
  },
  /**
   * The X header: the wide tiers, but X shows a header at about 390 px wide on a phone (a quarter of its size), so its
   * labels and its required line go up to 28 px (visual review).
   */
  header: {
    T1: { size: 112, weight: 600, mono: false, tracking: "-0.04em", lineHeight: 1 },
    H: { size: 68, weight: 600, mono: false, tracking: "-0.035em", lineHeight: 1.04 },
    P: { size: 36, weight: 500, mono: false, tracking: "-0.02em", lineHeight: 1.2 },
    D: { size: 28, weight: 500, mono: true, tracking: "0em", lineHeight: 1.25 },
    L: { size: 28, weight: 500, mono: true, tracking: "0.08em", lineHeight: 1.25 },
    F: { size: 28, weight: 500, mono: false, tracking: "0em", lineHeight: 1.3 },
  },
} as const satisfies Record<CanvasName, Record<string, Tier>>;
export type TierName = keyof (typeof TIERS)["wide"];

/** The smallest text a banner may draw at each canvas: the L tier. */
export const FLOOR: Readonly<Record<CanvasName, number>> = { wide: 24, tall: 22, header: 28 };

/** The tiers of a canvas. */
export const tiersOf = (canvas: CanvasName) => TIERS[canvas];

/** The QR drawing: integer modules, a 4-module quiet zone of paper. */
export const QR_MODULE = 6;
export const QR_QUIET = 4;
