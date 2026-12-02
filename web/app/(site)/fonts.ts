import localFont from "next/font/local";

// The geist package's own Geist files, as geist/font/sans and geist/font/mono load them (same family names, the same
// metric-matched fallback for the sans), but with font-display: optional, as app/(docs)/layout.tsx has them. The
// package's exports use swap, so a font that arrived after the first paint rewrapped bold rows (the Weighbook's 600 at
// -0.02em) and moved what was under them: /proof's CLS reached 0.11 at 360 px with the fonts 1.2 s late (review of PR
// #208, 2026-12-02). With optional, a font that is not ready in time is not swapped in on that page.
export const GeistSans = localFont({
  src: "../../node_modules/geist/dist/fonts/geist-sans/Geist-Variable.woff2",
  variable: "--font-geist-sans",
  weight: "100 900",
  display: "optional",
});

export const GeistMono = localFont({
  src: "../../node_modules/geist/dist/fonts/geist-mono/GeistMono-Variable.woff2",
  variable: "--font-geist-mono",
  weight: "100 900",
  display: "optional",
  // As geist/font/mono: no metric-matched fallback, and these monospace faces in its place.
  adjustFontFallback: false,
  fallback: [
    "ui-monospace",
    "SFMono-Regular",
    "Roboto Mono",
    "Menlo",
    "Monaco",
    "Liberation Mono",
    "DejaVu Sans Mono",
    "Courier New",
    "monospace",
  ],
});
