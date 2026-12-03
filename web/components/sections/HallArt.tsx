/**
 * The hall behind the hero (spec 2026-12-03, the Night Hall, section 2.3): light, not ornament. Two parts, each
 * aria-hidden, absolutely placed in the hero grid's own areas with -z-10, so they take no space and nothing moves
 * (CLS 0). The grid is `isolate`, so they paint behind its content and never behind the page.
 *
 * HallArt fills the hero grid's own area, from the header's top to the live strip's block: below xl the grid's rows 1-3
 * (the H1's block, the Weighbook, the strip), from xl rows 1-2. It holds:
 * - the room (svg[data-hall-room]), which bleeds edge to edge (#top clips it, so the page never scrolls sideways):
 *   a faint 56 px grid in the hall's line, fading out downward, in place of the light tick ruler (hidden on night),
 *   and a floor line under the strip's block;
 * - an arch of two thin lines, the hall's line and an inner one in lamp-pass at 0.35. Each is drawn in its own
 *   1000-unit box anchored to the grid's content edges, 14 px and 8 px outside them, so the pillars stand in the
 *   gutter (16 px at the least) and never cross the text, at any width.
 * Every line is drawn in a stretched box and stays 1 px at any size.
 *
 * HallGlow is a neutral radial glow centred behind the live strip's Balance, in the strip block's own grid area. Its
 * colour and opacity are the hooks --hall-glow and --hall-glow-opacity (app/globals.css). PR 3's crossfade sets them
 * when the live answer lands, so the static HTML never claims a verdict.
 *
 * Not used: gold, papyrus, hieroglyphs, drawn gods, serif display type, twinkling stars, particles.
 */

/** One arch line in its own stretched box: pillars down the box's edges, a crown from y 30 to y 220 of 1000. */
const ARCH = "M0 1000V220A500 190 0 0 1 1000 220V1000";
/** The floor, along the bottom of the room. */
const FLOOR = "M0 999H1000";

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
        </defs>
        <rect width="100%" height="100%" fill="url(#hall-grid)" mask="url(#hall-fade)" />
        <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" overflow="visible" width="100%" height="100%">
          <path data-hall-floor="" d={FLOOR} fill="none" strokeWidth="1" vectorEffect="non-scaling-stroke" className="stroke-night-line" />
        </svg>
      </svg>
      <svg
        focusable="false"
        data-hall-arch="outer"
        viewBox="0 0 1000 1000"
        preserveAspectRatio="none"
        overflow="visible"
        className="absolute inset-y-0 -left-3.5 h-full w-[calc(100%_+_28px)]"
      >
        <path d={ARCH} fill="none" strokeWidth="1" vectorEffect="non-scaling-stroke" className="stroke-night-line" />
      </svg>
      <svg
        focusable="false"
        data-hall-arch="inner"
        viewBox="0 0 1000 1000"
        preserveAspectRatio="none"
        overflow="visible"
        className="absolute inset-y-0 -left-2 h-full w-[calc(100%_+_16px)]"
      >
        <path d={ARCH} fill="none" strokeWidth="1" strokeOpacity="0.35" vectorEffect="non-scaling-stroke" className="stroke-lamp-pass" />
      </svg>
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
