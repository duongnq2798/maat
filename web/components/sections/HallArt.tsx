/**
 * The hall behind the wall of marks (spec 2026-12-03, the Night Hall, section 2.3; amendment 1, section 1.2: moved from
 * behind the hero into the night band, #record). Light, not ornament. Two parts, each aria-hidden and absolutely placed
 * with -z-10 in SigilWall's hall box (the heading and the wall), which is `isolate`, so they paint behind the band's
 * content, never behind the page, take no space and move nothing (CLS 0).
 *
 * HallArt reaches from the band's top edge (the hall box's top, less the band's top padding, 28 px and 80 px from md) to
 * 10 px under the wall, halfway to the featured line on a phone.
 * It holds:
 * - the room (svg[data-hall-room]), which bleeds edge to edge (the band clips it, so the page never scrolls sideways):
 *   a faint 56 px grid in the hall's line, fading out downward, and a floor of light 10 px under the wall, lamp-pass at
 *   its middle, fading out at both ends, so it reads as the hall's floor and never as one of the page's dividers;
 * - an arch of two thin lines, the hall's line and an inner one in lamp-pass at 0.45 (1.8:1 on night). Each stands in
 *   its own box anchored to the wall's content edges, 14 px and 8 px outside them, so the pillars stand in the gutter
 *   (16 px at the least) and never cross the text, at any width. The pillars are drawn on whole pixels, so each is one
 *   crisp pixel wide. The crown is a half ellipse as wide as the box. It starts 8 px under the band's top rule (16 px
 *   from md), so it never touches the seam, and meets its pillars 4 px into the eyebrow's line box, above its capitals
 *   (ARCH_RISE), so it rises over the band's heading and lead, never through them (amendment 1, section 1.2).
 *
 * HallGlow is a neutral radial glow centred behind the wall. Its colour and opacity are the hooks --hall-glow and
 * --hall-glow-opacity (app/globals.css). PR 3's crossfade sets them when the live answer lands, so the static HTML
 * never claims a verdict.
 *
 * Not used: gold, papyrus, hieroglyphs, drawn gods, serif display type, twinkling stars, particles.
 */

/** The crown, a half ellipse across its box, which is stretched to the arch's width and the rise's height. */
const CROWN = "M0 100A500 100 0 0 1 1000 100";
/**
 * The crown's rise, as the crown's box height and the pillars' top. The art starts at the band's top edge, the band's
 * top padding (28 px, 80 px from md) above the hall box; the outer line's box starts 8 px lower (16 px from md), so its
 * rise is that padding less that start plus 4 px of the eyebrow's line box, where no glyph is drawn. The inner line's
 * box starts 6 px lower, so its rise is 6 px less: both lines meet their pillars at the same height.
 */
const ARCH_RISE = {
  outer: { crown: "h-6 md:h-[68px]", pillars: "top-6 md:top-[68px]" },
  inner: { crown: "h-[18px] md:h-[62px]", pillars: "top-[18px] md:top-[62px]" },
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
      className="pointer-events-none absolute inset-x-0 -top-7 -bottom-2.5 -z-10 md:-top-20"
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
      <ArchLine line="outer" box="top-2 -left-3.5 w-[calc(100%_+_28px)] md:top-4" stroke="stroke-night-line" />
      <ArchLine line="inner" box="top-3.5 -left-2 w-[calc(100%_+_16px)] md:top-[22px]" stroke="stroke-lamp-pass" opacity={0.45} />
    </div>
  );
}

/**
 * The glow behind the wall: 560 px, centred on the wall's box (SigilWall wraps the wall in a relative box for it), so it
 * shows between the tiles and around them. The band clips what passes its edges.
 */
export function HallGlow() {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      data-hall-glow=""
      width="560"
      height="560"
      viewBox="0 0 320 320"
      className="hall-glow pointer-events-none absolute left-1/2 top-1/2 -z-10 -translate-x-1/2 -translate-y-1/2"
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
