/**
 * The hall behind the hero (spec 2026-12-03, the Night Hall, section 2.3): light, not ornament. Two parts, each
 * aria-hidden, absolutely placed in the hero grid's own areas with -z-10, so they take no space and nothing moves
 * (CLS 0). The grid is `isolate`, so they paint behind its content and never behind the page.
 *
 * HallArt fills the hero grid's own area, from the header's top to the live strip's block: below xl the grid's rows 1-3
 * (the H1's block, the Weighbook, the strip), from xl rows 1-2. It holds:
 * - the room (svg[data-hall-room]), which bleeds edge to edge (#top clips it, so the page never scrolls sideways):
 *   a faint 56 px grid in the hall's line, fading out downward, in place of the light tick ruler (hidden on night),
 *   and a floor of light under the strip's block, lamp-pass at its middle, fading out at both ends, so it reads as the
 *   hall's floor and never as one of the page's dividers;
 * - an arch of two thin lines, the hall's line and an inner one in lamp-pass at 0.45 (1.8:1 on night). Each stands in its own box anchored to
 *   the grid's content edges, 14 px and 8 px outside them, so the pillars stand in the gutter (16 px at the least) and
 *   never cross the text, at any width. The pillars are drawn on whole pixels, so each is one crisp pixel wide. The
 *   crown is a half ellipse as wide as the box and as tall as the room above the text (ARCH_RISE), so it rises over the
 *   H1 and the Weighbook, never through them, and keeps its shape at every height of the hero.
 *
 * HallGlow is a neutral radial glow centred behind the live strip's Balance, in the strip block's own grid area. Its
 * colour and opacity are the hooks --hall-glow and --hall-glow-opacity (app/globals.css). PR 3's crossfade sets them
 * when the live answer lands, so the static HTML never claims a verdict.
 *
 * Not used: gold, papyrus, hieroglyphs, drawn gods, serif display type, twinkling stars, particles.
 */

/** The crown, a half ellipse across its box, which is stretched to the arch's width and the rise's height. */
const CROWN = "M0 100A500 100 0 0 1 1000 100";
/**
 * The crown's rise, as the crown's box height and the pillars' top: the space above the grid's first row (the grid's
 * top padding, which HallArt's negative top reaches) plus 12 px of the H1's own leading, where no glyph is drawn. The
 * inner line's box starts 6 px lower, so its rise is 6 px less: both lines meet their pillars at the same height.
 */
const ARCH_RISE = {
  outer: { crown: "h-11 sm:h-[52px] xl:h-9", pillars: "top-11 sm:top-[52px] xl:top-9" },
  inner: { crown: "h-[38px] sm:h-[46px] xl:h-[30px]", pillars: "top-[38px] sm:top-[46px] xl:top-[30px]" },
} as const;

/** One line of the arch: a crown in its own box, then two pillars, each centred on a whole pixel. */
function ArchLine({ line, box, stroke, opacity }: { line: "outer" | "inner"; box: string; stroke: string; opacity?: number }) {
  const rise = ARCH_RISE[line];
  const paint = { fill: "none", strokeWidth: 1, strokeOpacity: opacity, className: stroke } as const;
  return (
    <div data-hall-arch={line} className={`absolute bottom-0 ${box}`}>
      <svg focusable="false" viewBox="0 0 1000 100" preserveAspectRatio="none" overflow="visible" className={`absolute inset-x-0 top-0 w-full ${rise.crown}`}>
        <path d={CROWN} vectorEffect="non-scaling-stroke" {...paint} />
      </svg>
      <div className={`absolute inset-x-0 bottom-0 ${rise.pillars}`}>
        <svg focusable="false" className="block h-full w-full">
          <line data-hall-pillar="" x1="0.5" x2="0.5" y1="0" y2="100%" {...paint} />
          <line data-hall-pillar="" x1="100%" x2="100%" y1="0" y2="100%" transform="translate(-0.5 0)" {...paint} />
        </svg>
      </div>
    </div>
  );
}

export function HallArt() {
  return (
    <div
      aria-hidden="true"
      data-hall-art=""
      className="pointer-events-none absolute inset-x-0 -top-8 bottom-0 -z-10 [grid-column:1/-1] [grid-row:1/4] sm:-top-10 xl:-top-6 xl:[grid-row:1/3]"
    >
      <svg focusable="false" data-hall-room="" className="absolute inset-y-0 left-[calc(50%_-_50vw)] h-full w-screen">
        <defs>
          <pattern id="hall-grid" width="56" height="56" patternUnits="userSpaceOnUse">
            <path d="M0.5 0V56M0 0.5H56" fill="none" strokeWidth="1" className="stroke-night-line" />
          </pattern>
          <linearGradient id="hall-fade-ramp" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="white" stopOpacity="0.9" />
            <stop offset="0.85" stopColor="white" stopOpacity="0" />
          </linearGradient>
          <mask id="hall-fade" maskContentUnits="objectBoundingBox">
            <rect width="1" height="1" fill="url(#hall-fade-ramp)" />
          </mask>
          {/* Across the room's width: a line has no height, so its gradient is laid in the room's own units. */}
          <linearGradient id="hall-floor-light" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="100%" y2="0">
            <stop offset="0.04" stopOpacity="0" className="[stop-color:var(--color-lamp-pass)]" />
            <stop offset="0.5" stopOpacity="0.7" className="[stop-color:var(--color-lamp-pass)]" />
            <stop offset="0.96" stopOpacity="0" className="[stop-color:var(--color-lamp-pass)]" />
          </linearGradient>
        </defs>
        <rect width="100%" height="100%" fill="url(#hall-grid)" mask="url(#hall-fade)" />
        {/* The floor, on the room's last whole pixel row. */}
        <line data-hall-floor="" x1="0" x2="100%" y1="100%" y2="100%" transform="translate(0 -0.5)" stroke="url(#hall-floor-light)" strokeWidth="1" />
      </svg>
      <ArchLine line="outer" box="top-0 -left-3.5 w-[calc(100%_+_28px)]" stroke="stroke-night-line" />
      <ArchLine line="inner" box="top-1.5 -left-2 w-[calc(100%_+_16px)]" stroke="stroke-lamp-pass" opacity={0.45} />
    </div>
  );
}

/**
 * The glow behind the Balance: 320 px, centred 160 px in, so its offsets put the centre where the live strip draws the
 * Balance in its block. That is (59, 41) px below sm, where the strip's label column pushes the figure right, and
 * (49, 41) px from sm. e2e/night-world.spec.ts holds the centre within 12 px of the Balance's at 320, 390, 768 and 1440.
 */
export function HallGlow() {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      data-hall-glow=""
      width="320"
      height="320"
      viewBox="0 0 320 320"
      className="hall-glow pointer-events-none absolute -z-10 left-[-101px] top-[-119px] [grid-column:1/2] [grid-row:3/4] sm:left-[-111px] xl:[grid-row:2/3]"
    >
      <defs>
        <radialGradient id="hall-glow-fill">
          <stop offset="0" />
          <stop offset="1" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="160" cy="160" r="160" fill="url(#hall-glow-fill)" />
    </svg>
  );
}
