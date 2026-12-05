import { packCss } from "./hero-css";

/**
 * The landing's second layer (paper redesign, PLAN sections 2 and 4, "Second layer: one skeleton"): six numbered
 * sections on one skeleton, each in the 1568 px frame, under a 1 px ink rule like the day card's, with a mono kicker and
 * a number on the left and a blue path link on the right, a Geist 650 H2 whose second clause carries a colour, and a
 * two-column grid whose columns end together (the text column is a flex column that puts its last part at its foot).
 * Below 961 px one column. Mono only for labels and values; every tone is a word too, so colour is never the only
 * signal. Then 01 #record's own parts: the sender readout, the loop's note and the 3 x 3 tiles of every Decision.
 *
 * Only the landing draws these sections, so, like the hero's (./hero-css.ts), the rules ship in a <style> React hoists
 * into the landing's <head> (components/sections/PaperSection.tsx), not in the shared stylesheet every page downloads.
 *
 * Motion (PLAN section 5, "Second layer"): PaperSectionMotion arms a section that has parts wholly below the screen at
 * hydration; each such [data-reveal] part then rises 18 px and fades in over 720 ms, 80 ms apart, the first time it is
 * seen, each such tile's mark waits unshown until its tile is seen and stamps it in, and parts already on screen are
 * shown at once. Without JS, under reduced motion, or for a section wholly on
 * screen, nothing is armed: the base style is the final frame. Transform and opacity only, one easing.
 */
const RULES = String.raw`
@layer components {
  .ps {
    box-sizing: border-box;
    width: 100%;
    max-width: 1568px;
    margin-inline: auto;
    padding-inline: clamp(16px, 4.45vw, 64px);
    padding-top: clamp(64px, 10vh, 112px);
  }
  #record.ps {
    padding-top: clamp(48px, 6vh, 72px);
  }
  /* A paper section followed by one that is not (the film band, until it is redrawn) keeps a foot of its own, so its
     last hairline never sits on the next band's edge. */
  .ps:not(:has(+ .ps)) {
    padding-bottom: clamp(48px, 6vh, 72px);
  }
  .ps-meta {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 16px;
    padding-top: 14px;
    border-top: 1px solid var(--color-ink);
    font-family: var(--font-mono);
    font-size: 12px;
    letter-spacing: 0.02em;
    text-transform: uppercase;
    color: var(--color-ink-2);
  }
  .ps-meta b {
    margin-right: 5px;
    font-weight: 600;
    color: var(--color-ink);
  }
  .ps-meta a {
    font-family: var(--font-sans);
    font-size: 14px;
    font-weight: 500;
    letter-spacing: 0;
    text-transform: none;
    text-align: right;
  }
  .ps-meta a:hover {
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .ps-grid {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.04fr);
    column-gap: clamp(32px, 4vw, 72px);
    margin-top: clamp(24px, 3.4vh, 40px);
    align-items: stretch;
  }
  .ps-text {
    display: flex;
    flex-direction: column;
    gap: 18px;
    align-items: flex-start;
    min-width: 0;
  }
  .ps-text > .ps-push {
    margin-top: auto;
  }
  .ps-h2 {
    margin: 0;
    font-size: clamp(36px, 4.4vw, 76px);
    font-weight: 650;
    line-height: 0.95;
    letter-spacing: -0.05em;
    text-wrap: balance;
    color: var(--color-ink);
  }
  .ps-lede {
    margin: 0;
    max-width: 34em;
    font-size: 17px;
    line-height: 1.5;
    color: var(--color-ink-body);
    text-wrap: pretty;
  }
  .ps [data-tone="no"] {
    color: var(--color-refuse);
  }
  .ps [data-tone="yes"] {
    color: var(--color-accent);
  }
  .ps [data-tone="bill"] {
    color: #646b79;
  }
  .ps-lede [data-tone] {
    font-weight: 600;
  }
  .ps-readout {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    width: 100%;
    margin: 0;
    border-top: 1px solid var(--color-line);
  }
  .ps-readout > div {
    padding: 12px 12px 12px 0;
    border-bottom: 1px solid var(--color-line);
  }
  .ps-readout > div:nth-child(even) {
    padding-left: 14px;
    border-left: 1px solid var(--color-line);
  }
  .ps-readout dt {
    font-family: var(--font-mono);
    font-size: 10.5px;
    line-height: 1.35;
    letter-spacing: 0.07em;
    text-transform: uppercase;
    color: var(--color-ink-2);
  }
  .ps-readout dd {
    margin: 6px 0 0;
    font-family: var(--font-mono);
    font-size: 26px;
    font-weight: 500;
    line-height: 1.1;
    letter-spacing: -0.03em;
    font-variant-numeric: tabular-nums;
    color: var(--color-ink);
  }
  .ps[data-armed] [data-reveal] {
    transition:
      opacity 720ms cubic-bezier(0.16, 1, 0.3, 1),
      transform 720ms cubic-bezier(0.16, 1, 0.3, 1);
    transition-delay: var(--d, 0ms);
  }
  .ps[data-armed] [data-reveal]:not([data-shown]) {
    opacity: 0;
    transform: translateY(18px);
  }
  .ps[data-armed] [data-stamps] > li:not([data-shown]) svg {
    opacity: 0;
  }

  /* 01 #record */
  .rc-grid {
    grid-template-columns: minmax(0, 34fr) minmax(0, 66fr);
  }
  .rc-loop {
    width: 100%;
    padding-top: 14px;
    border-top: 1px solid var(--color-line);
  }
  .rc-h3 {
    margin: 0;
    font-size: 20px;
    font-weight: 620;
    line-height: 1.2;
    letter-spacing: -0.025em;
    color: var(--color-ink);
  }
  .rc-note {
    margin: 6px 0 0;
    font-size: 14.5px;
    line-height: 1.5;
    color: var(--color-ink-body);
  }
  .rc-tiles {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    margin: 0;
    padding: 0;
    list-style: none;
    border-top: 1px solid var(--color-line);
    border-left: 1px solid var(--color-line);
  }
  .rc-tiles > li {
    display: flex;
    container-type: inline-size;
  }
  .rc-tile {
    flex: 1;
    display: grid;
    grid-template-columns: 76px minmax(0, 1fr);
    gap: 14px;
    align-items: center;
    min-height: 124px;
    padding: 16px;
    border-right: 1px solid var(--color-line);
    border-bottom: 1px solid var(--color-line);
    color: var(--color-ink);
    transition: background-color 280ms cubic-bezier(0.16, 1, 0.3, 1);
  }
  .rc-tile:hover {
    background: var(--color-surface-soft);
  }
  .rc-tile:focus-visible {
    outline-offset: -2px;
  }
  .rc-tile svg {
    display: block;
    width: 76px;
    height: 76px;
  }
  .rc-k {
    display: block;
    font-family: var(--font-mono);
    font-size: 11px;
    color: var(--color-ink-2);
  }
  .rc-v {
    display: block;
    margin-top: 3px;
    font-size: 17px;
    font-weight: 640;
    line-height: 1.15;
    letter-spacing: -0.025em;
  }
  .rc-what {
    display: block;
    margin-top: 4px;
    font-size: 14px;
    line-height: 1.3;
  }
  .rc-who {
    display: block;
    margin-top: 2px;
    font-size: 12.5px;
    line-height: 1.3;
    color: var(--color-ink-2);
  }
  /* A tile narrower than its mark and the record's longest line side by side (a 1024 to 1300 px desktop, a tablet)
     stands its mark over its words, so "No: market closed" never breaks. The marks of a row share one top line. */
  @container (max-width: 259.98px) {
    .rc-tile {
      grid-template-columns: minmax(0, 1fr);
      align-content: start;
      gap: 10px;
    }
    .rc-tile svg {
      width: 56px;
      height: 56px;
    }
  }

  /* From 961 to 1359 px the tiles stand their marks over their words and grow taller than the text: the readout then
     lists its four counts one under another, so the text column ends with the tiles and leaves no blank band. */
  @media (min-width: 961px) and (max-width: 1359.98px) {
    .rc-grid .ps-readout {
      grid-template-columns: minmax(0, 1fr);
    }
    .rc-grid .ps-readout > div:nth-child(even) {
      padding-left: 0;
      border-left: 0;
    }
  }
  @media (max-width: 960px) {
    .ps-grid {
      grid-template-columns: minmax(0, 1fr);
      row-gap: 32px;
    }
  }
  @media (max-width: 640px) {
    .rc-tiles {
      grid-template-columns: minmax(0, 1fr);
    }
    .rc-tile {
      grid-template-columns: 60px minmax(0, 1fr);
      min-height: 0;
    }
    .rc-tile svg {
      width: 60px;
      height: 60px;
    }
  }
}
`;

/** The second layer's rules as the page ships them (packCss). */
export const SECTION_CSS = packCss(RULES);
