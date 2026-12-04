/** Brand colours for exported files (PNG/SVG cannot read CSS variables). brand.test.ts keeps them equal to app/globals.css. */
export const PALETTE = {
  paper: "#FFFFFF",
  ink: "#0B0D12",
  ink2: "#5A6170",
  line: "#E6E8EC",
  lineSoft: "#F1F2F5",
  grid: "#EEF0F4",
  accent: "#0000FF",
  accentTint: "#EEF1FF",
  refuse: "#C2410C",
  refuseTint: "#FFF1EA",
  feather: "#6E83FF",
  ink3: "#8A90A0",
  lcd2: "#B4BAC6",
  passLit: "#9DAEFF",
  lampPass: "#4D6BFF",
  refuseLit: "#FF9B66",
  lampRefuse: "#FF5A1F",
  night: "#080B18",
  night2: "#0F1427",
  nightLine: "#1F2744",
} as const;

/**
 * The mark on a 30×30 grid (spec §2.4): a balance, Ma'at's feather on the left, an order block on the right. The Night
 * Hall (spec 2026-12-03, section 8) keeps the beam, the feather and the order block byte for byte and sets them on the
 * night tile inside a feather ring: 12 ticks at i × 30°, drawn inward from r = ring.from, each 0.8, 1.4 or 2 long as the
 * sigil grammar reads its feather ticks (nibble i of bytes 0-5, mod 3), from the seed of Decision 2, the vault's first
 * Yes. test/brand.test.ts redraws the ring from that Decision and holds `ring.d` to it.
 */
export const MARK = {
  size: 30,
  radius: 9,
  beam: "M15 7v15M11 22h8M7 10h16",
  beamWidth: 1.8,
  feather: "M9 11.5c-2 2.6-2 5.4 0 7.5 2-2.1 2-4.9 0-7.5z",
  order: { x: 19, y: 12.5, size: 5, radius: 1 },
  ring: {
    decision: 2,
    from: 13.5,
    lengths: [0.8, 1.4, 2],
    width: 0.8,
    // Each tick as an absolute move and a relative line: the site's nav draws this path on every page, twice with its
    // RSC payload, so its shortest form saves bytes on each.
    d: "M15 1.5v1.4M21.75 3.31l-.4.69M26.69 8.25l-.69.4M28.5 15h-2M26.69 21.75l-1.73-1M21.75 26.69l-.4-.69M15 28.5v-1.4M8.25 26.69l.4-.69M3.31 21.75l1.21-.7M1.5 15h1.4M3.31 8.25l1.73 1M8.25 3.31l.7 1.21",
  },
} as const;

/**
 * The tile a mark stands on. night: the Night Hall's mark, the night tile with the feather ring (the site, its icons
 * and its cards). ink: the mark before it, without the ring, which the Receipts post banners keep (brand/banner).
 */
export type MarkTile = "night" | "ink";
