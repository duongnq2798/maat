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
  /* The last paper section, followed by none, keeps a foot of its own, so its last hairline never sits on the next
     band's edge. */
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
  .ps[data-armed] [data-dots]:not([data-shown]) .lc-r>g {
    opacity: 0;
  }

  /* 03 #looks: the moments and the source line in the text column, the sky clock with its key in the figure. */
  .lk-moments {
    width: 100%;
    margin: 0;
    padding: 0;
    list-style: none;
    border-top: 1px solid var(--color-line);
  }
  .lk-moments > li {
    display: grid;
    grid-template-columns: 13.5em minmax(0, 1fr);
    gap: 14px;
    padding: 10px 0;
    border-bottom: 1px solid var(--color-line);
    font-size: 14.5px;
    line-height: 1.4;
    color: var(--color-ink-body);
  }
  .lk-mt {
    padding-top: 2px;
    font-family: var(--font-mono);
    font-size: 12px;
    font-variant-numeric: tabular-nums;
    color: var(--color-ink-2);
  }
  .lk-mx a {
    color: var(--color-ink);
    text-decoration: underline;
    text-decoration-color: var(--color-line-strong);
    text-underline-offset: 3px;
  }
  .lk-mx a:hover {
    color: var(--color-accent);
    text-decoration-color: currentColor;
  }
  .lk-mx b {
    font-weight: 620;
  }
  .lk-asked {
    font-size: 13px;
    color: var(--color-ink-2);
  }
  .lk-src,
  .fm-src {
    margin: 0;
    max-width: 56em;
    font-family: var(--font-mono);
    font-size: 11.5px;
    line-height: 1.6;
    color: var(--color-ink-2);
  }
  .lk-fig {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 14px;
    min-width: 0;
    margin: 0;
  }
  .lk-clock {
    width: 100%;
    max-width: 560px;
  }
  .lc-svg {
    display: block;
    width: 100%;
    height: auto;
    overflow: visible;
  }
  .lc-grid line {
    stroke: var(--color-line);
    stroke-width: 1;
  }
  .lc-grid .mj {
    stroke: var(--color-line-strong);
  }
  .lc-ring {
    fill: none;
    stroke: var(--color-line);
    stroke-width: 1;
  }
  .lc-sess {
    fill: none;
    stroke: var(--color-accent-tint);
    stroke-linecap: round;
  }
  .lc-lab text,
  .lc-day {
    font-family: var(--font-mono);
    font-size: 12px;
    text-anchor: middle;
    fill: var(--color-ink-2);
  }
  .lc-lab text {
    dominant-baseline: middle;
  }
  .lc-day {
    font-size: 11.5px;
    fill: var(--color-ink);
  }
  /* A day's dots are zero-length dashes with round caps on its ring (looks-clock.ts): each stroke's width is a dot's
     diameter. A held round is a hollow ring (an ink-3 cap under a paper one), a wait an ember dot, a proposal a Base Blue
     dot on a paper rim. A day scales in about the dial's centre. */
  .lc-r circle {
    fill: none;
    stroke-linecap: round;
  }
  .lc-r > g {
    transform-origin: 280px 280px;
  }
  .lc-r .ho {
    stroke: var(--color-ink-3);
    stroke-width: 6.5;
  }
  .lc-r .hi {
    stroke: var(--color-bg);
    stroke-width: 4.3;
  }
  .lc-r .w {
    stroke: var(--color-refuse);
    stroke-width: 7.2;
  }
  .lc-r .ao {
    stroke: var(--color-bg);
    stroke-width: 14.8;
  }
  .lc-r .ai {
    stroke: var(--color-accent);
    stroke-width: 10.8;
  }
  .lk-cap {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 6px 18px;
    max-width: 560px;
    font-size: 13px;
    line-height: 1.45;
    text-align: center;
    color: var(--color-ink-2);
  }
  .lk-ckey {
    display: contents;
  }
  .lk-ckey > li {
    display: inline-flex;
    align-items: center;
    gap: 7px;
  }
  .lk-ckey i {
    box-sizing: border-box;
    width: 10px;
    height: 10px;
    border-radius: 50%;
  }
  .lk-ckey [data-k="hold"] {
    border: 1.25px solid var(--color-ink-3);
  }
  .lk-ckey [data-k="wait"] {
    background: var(--color-refuse);
  }
  .lk-ckey [data-k="ask"] {
    background: var(--color-accent);
  }
  .lk-ckey [data-k="session"] {
    width: 18px;
    height: 8px;
    border-radius: 999px;
    background: var(--color-accent-tint);
    box-shadow: inset 0 0 0 1px #d6dcff;
  }
  #looks-caption {
    flex-basis: 100%;
  }
  /* From 961 to 1279 px the text column is narrow: each moment stands its time over its words, so no verdict wraps
     alone, and the source line runs under both columns, so the heading, the lede and the moments end with the clock. */
  @media (min-width: 961px) and (max-width: 1279.98px) {
    .lk-grid {
      grid-template-rows: auto auto 1fr auto;
      row-gap: 18px;
    }
    .lk-grid > .ps-text {
      display: contents;
    }
    .lk-grid .ps-h2 {
      grid-area: 1 / 1;
    }
    .lk-grid .ps-lede {
      grid-area: 2 / 1;
    }
    .lk-grid .lk-moments {
      grid-area: 3 / 1;
      align-self: start;
    }
    .lk-grid .lk-src {
      grid-area: 4 / 1 / 5 / 3;
      margin-top: 14px;
    }
    .lk-grid .lk-fig {
      grid-area: 1 / 2 / 4 / 3;
    }
    /* Five moments stand taller than the clock and its key: the clock takes the spare height above and below it, so the
       key ends with the moments. */
    .lk-grid .lk-clock {
      margin-block: auto;
    }
    .lk-moments > li {
      grid-template-columns: minmax(0, 1fr);
      gap: 2px;
      padding: 5px 0;
    }
  }
  /* From 1280 px the moments set beside the clock: a moment's row is tighter there, so the text column still ends with
     the clock's key as the moments grow (the second sell made five, the fourth and fifth sells, one round, six). */
  @media (min-width: 1280px) {
    .lk-moments > li {
      padding: 5px 0;
    }
  }
  /* From 1600 px the lede and the moments set wider than the clock grows: the rows take 2 px more each, and the clock may
     grow to 600 px, so the two columns still end together. */
  @media (min-width: 1600px) {
    .lk-moments > li {
      padding: 7px 0;
    }
    .lk-clock {
      max-width: 600px;
    }
  }

  /* 02 #film: the heading, the lede, the film's Decision and the disclosure at the text column's foot; the player,
     which keeps its 16:9 box, on the right. The player's column is the wider one, so it stands as tall as the words. */
  .fm-grid {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.5fr);
  }
  .fm-video {
    align-self: start;
  }
  .fm-src a {
    color: var(--color-accent);
  }
  /* From 961 to 1279 px the text column is narrow and the player short: the readout runs under both columns, four
     across, so the heading, the lede and the disclosure end with the player. */
  @media (min-width: 961px) and (max-width: 1279.98px) {
    .fm-grid {
      grid-template-columns: minmax(0, 1fr) minmax(0, 1.04fr);
      grid-template-rows: auto auto 1fr auto;
      row-gap: 18px;
    }
    .fm-grid > .ps-text {
      display: contents;
    }
    .fm-grid .ps-h2 {
      grid-area: 1 / 1;
    }
    .fm-grid .ps-lede {
      grid-area: 2 / 1;
    }
    .fm-src {
      grid-area: 3 / 1;
      align-self: end;
    }
    .fm-video {
      grid-area: 1 / 2 / 4 / 3;
    }
    .fm-readout {
      grid-area: 4 / 1 / 5 / 3;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      margin-top: 14px;
    }
    .fm-readout > div + div {
      padding-left: 14px;
      border-left: 1px solid var(--color-line);
    }
  }

  /* 01 #record */
  .rc-grid {
    grid-template-columns: minmax(0, 34fr) minmax(0, 66fr);
  }
  /* Twelve tiles stand taller than the text column beside them: its spare height goes evenly between its parts, so no
     one gap opens into a blank band. */
  .rc-grid > .ps-text {
    justify-content: space-between;
  }
  .rc-grid > .ps-text > .ps-push {
    margin-top: 0;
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
      gap: 8px;
      padding: 14px;
    }
    .rc-tile svg {
      width: 48px;
      height: 48px;
    }
  }
  /* From 961 to 1279 px twelve tiles stand four rows of stacked marks, taller than the text column beside them: a
     stacked tile there is tighter still (44 px mark, 12 px padding), so the text column keeps no blank band. */
  @media (min-width: 961px) and (max-width: 1279.98px) {
    @container (max-width: 259.98px) {
      .rc-tile {
        gap: 6px;
        padding: 12px;
      }
      .rc-tile svg {
        width: 44px;
        height: 44px;
      }
    }
  }
  /* Three a row leave a last row the record may not fill: its last tile spans the cells left, so the grid keeps no empty
     cell, and a lone tile, as wide as the row, lays its mark beside its words and keeps the row short. */
  @media (min-width: 641px) {
    .rc-tiles > li:last-child:nth-child(3n + 1) {
      grid-column: 1 / -1;
    }
    /* Its row is as short as its mark: thirteen tiles put one alone in a fifth row at 1440 px, which left an 82 px gap
       between the parts of the text column beside them. */
    .rc-tiles > li:last-child:nth-child(3n + 1) > .rc-tile {
      min-height: 0;
      padding-block: 12px;
    }
    .rc-tiles > li:last-child:nth-child(3n + 2) {
      grid-column: span 2;
    }
  }

  /* From 961 to 1599 px the tiles grow taller than the text: the readout then lists its four counts one under another,
     and the tiles take a wider share of the row, so they wrap less and the text more (fifteen tiles in five rows left a
     90 px gap between the text column's parts at 1024 px and 73 px at 1440). The text column ends with the tiles and
     leaves no blank band. */
  @media (min-width: 961px) and (max-width: 1599.98px) {
    .rc-grid {
      grid-template-columns: minmax(0, 28fr) minmax(0, 72fr);
    }
    .rc-grid .ps-readout {
      grid-template-columns: minmax(0, 1fr);
    }
    .rc-grid .ps-readout > div:nth-child(even) {
      padding-left: 0;
      border-left: 0;
    }
  }

  /* 04 #how: Claude's words at the text column's foot, the toggle and the nine lamps, the mandate's eight cells. */
  .hw-quote {
    box-sizing: border-box;
    width: 100%;
    margin: 0;
    padding: 18px 20px;
    border-left: 3px solid var(--color-ink);
    background: var(--color-surface-soft);
  }
  .hw-quote-k {
    font-family: var(--font-mono);
    font-size: 10.5px;
    line-height: 1.35;
    letter-spacing: 0.07em;
    text-transform: uppercase;
    color: var(--color-ink-2);
  }
  .hw-quote blockquote {
    margin: 8px 0 0;
    font-size: 18px;
    line-height: 1.45;
    letter-spacing: -0.012em;
    color: var(--color-ink);
    text-wrap: pretty;
  }
  .hw-quote-g {
    margin: 6px 0 0;
    font-size: 13px;
    line-height: 1.45;
    color: var(--color-ink-2);
  }
  .hw-fig {
    display: flex;
    flex-direction: column;
    gap: 16px;
    min-width: 0;
    margin: 0;
  }
  .hw-toggle {
    display: inline-flex;
    align-self: flex-start;
    gap: 2px;
    min-width: 0;
    margin: 0;
    padding: 3px;
    border: 1px solid var(--color-line-strong);
    border-radius: 999px;
  }
  .hw-opt {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    padding: 0 18px;
    border-radius: 999px;
    font-size: 14.5px;
    font-weight: 560;
    white-space: nowrap;
    background: var(--color-bg);
    color: var(--color-ink-2);
    cursor: pointer;
    transition:
      background-color 280ms cubic-bezier(0.16, 1, 0.3, 1),
      color 280ms cubic-bezier(0.16, 1, 0.3, 1);
  }
  .hw-opt:hover {
    color: var(--color-ink);
  }
  .hw-opt-n {
    margin-left: 6px;
    font-family: var(--font-mono);
    font-size: 11px;
    font-weight: 400;
  }
  .hw-opt:has(:checked) {
    background: var(--color-ink);
    color: var(--color-bg);
  }
  .hw-opt:has(:focus-visible) {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
  }
  /* Two columns: the shown trade fills the figure, which stretches to the text column, and its three rows share the
     extra height, so the note under the lamps ends level with Claude's words and no white band opens under it. */
  .hw-panel {
    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
    gap: 14px;
  }
  .hw-checks {
    display: grid;
    flex: 1 1 auto;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    grid-auto-rows: 1fr;
    margin: 0;
    padding: 0;
    list-style: none;
    border-top: 1px solid var(--color-line);
  }
  .hw-checks > li {
    display: grid;
    grid-template-columns: 22px minmax(0, 1fr);
    gap: 10px;
    align-items: center;
    min-height: 64px;
    padding: 12px 10px 12px 0;
    border-bottom: 1px solid var(--color-line);
  }
  .hw-lamp {
    position: relative;
    box-sizing: border-box;
    width: 18px;
    height: 18px;
    border: 1.5px solid var(--color-line-strong);
    border-radius: 50%;
  }
  .hw-dot {
    position: absolute;
    inset: 2.5px;
    border-radius: 50%;
    background: var(--color-ink);
  }
  [data-verdict="yes"] .hw-lamp {
    border-color: var(--color-accent);
  }
  [data-verdict="yes"] .hw-dot {
    background: var(--color-accent);
  }
  .hw-checks > li[data-c="fail"] .hw-lamp {
    border-color: var(--color-refuse);
  }
  .hw-checks > li[data-c="fail"] .hw-dot {
    background: var(--color-refuse);
  }
  .hw-l {
    display: block;
    font-size: 14px;
    line-height: 1.5;
    color: var(--color-ink);
  }
  .hw-n {
    margin-right: 6px;
    font-family: var(--font-mono);
    font-size: 11px;
    color: var(--color-ink-2);
  }
  .hw-st {
    display: block;
    margin-top: 2px;
    font-family: var(--font-mono);
    font-size: 11px;
    color: var(--color-ink-2);
  }
  .hw-checks > li[data-c="fail"] .hw-st {
    font-weight: 600;
    color: var(--color-refuse);
  }
  .hw-checks > li[data-c="skip"] .hw-l {
    color: var(--color-ink-2);
  }
  .hw-note {
    margin: 0;
    font-size: 13.5px;
    line-height: 1.45;
    color: var(--color-ink-2);
    text-wrap: pretty;
  }
  .hw-note a {
    font-weight: 500;
    white-space: nowrap;
  }
  [data-hw][data-hw-armed] [data-lamp-dot] {
    opacity: 0;
  }
  .hw-rules {
    margin-top: clamp(28px, 4vh, 44px);
  }
  .hw-rules-k {
    margin: 0 0 10px;
    font-family: var(--font-mono);
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--color-ink);
  }
  .hw-rules dl {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    margin: 0;
    border-top: 1px solid var(--color-line);
  }
  .hw-rules dl > div {
    display: flex;
    flex-direction: column-reverse;
    justify-content: flex-end;
    gap: 4px;
    padding: 12px 14px 12px 0;
    border-bottom: 1px solid var(--color-line);
  }
  .hw-rules dl > div:not(:nth-child(4n + 1)) {
    padding-left: 14px;
    border-left: 1px solid var(--color-line);
  }
  .hw-rules dt {
    font-size: 13px;
    line-height: 1.35;
    color: var(--color-ink-body);
    /* Each line now carries its value, so the longest wraps; no last word alone on its line. */
    text-wrap: pretty;
  }
  .hw-rules dt a {
    color: inherit;
    text-decoration: underline;
    text-decoration-color: var(--color-line-strong);
    text-underline-offset: 3px;
  }
  .hw-rules dt a:hover {
    color: var(--color-accent);
    text-decoration-color: currentColor;
  }
  .hw-rules dd {
    margin: 0;
    font-family: var(--font-mono);
    font-size: 24px;
    font-weight: 500;
    line-height: 1.1;
    letter-spacing: -0.03em;
    font-variant-numeric: tabular-nums;
    color: var(--color-ink);
  }
  .hw-rc {
    display: block;
    margin-bottom: 2px;
    font-family: var(--font-mono);
    font-size: 10.5px;
    letter-spacing: 0.07em;
    text-transform: uppercase;
    color: var(--color-accent);
  }
  .hw-rc[data-none] {
    color: var(--color-ink-2);
  }

  /* Readouts whose value carries a small unit line under it ("1,136" / "bad trades"). */
  .ps-readout dd small {
    display: block;
    margin-top: 3px;
    font-size: 11px;
    font-weight: 400;
    letter-spacing: 0;
    color: var(--color-ink-2);
  }
  .rh-readout,
  .yt-readout {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
  .rh-readout > div + div,
  .yt-readout > div + div {
    padding-left: 14px;
    border-left: 1px solid var(--color-line);
  }

  /* 05 #rehearsal: the source line at the text column's foot; the readout, the sieve on the vault's line and its key. */
  .rh-src {
    margin: 0;
    max-width: 56em;
    font-family: var(--font-mono);
    font-size: 11.5px;
    line-height: 1.6;
    color: var(--color-ink-2);
  }
  .rh-fig {
    display: flex;
    flex-direction: column;
    gap: 18px;
    min-width: 0;
    margin: 0;
  }
  .rh-sv {
    margin-top: auto;
    padding-top: 22px;
  }
  .rh-sieve {
    display: block;
    width: 100%;
    height: auto;
  }
  .rh-e,
  .rh-g {
    fill: none;
    stroke-width: 2;
    stroke-linecap: round;
  }
  .rh-e {
    stroke: var(--color-refuse);
  }
  .rh-g {
    stroke: var(--color-ink-3);
  }
  .rh-line {
    stroke: var(--color-accent);
    stroke-width: 4;
  }
  .rh-key {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 18px;
    font-size: 13.5px;
    line-height: 1.45;
    color: var(--color-ink-2);
  }
  .rh-key > span {
    display: inline-flex;
    align-items: center;
    gap: 7px;
  }
  .rh-key i {
    width: 3px;
    height: 12px;
    border-radius: 2px;
  }
  .rh-key [data-k="reasoned"] {
    background: var(--color-refuse);
  }
  .rh-key [data-k="reverted"] {
    background: var(--color-ink-3);
  }
  .rh-key [data-k="vault"] {
    width: 16px;
    height: 4px;
    background: var(--color-accent);
  }
  .ps[data-armed] [data-drop]:not([data-shown]) .rh-marks {
    opacity: 0;
  }

  /* 06 #ask: one centred column, so no column stands half empty. */
  .yt {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 26px;
    margin-top: clamp(28px, 4vh, 48px);
    text-align: center;
  }
  .yt-h2 {
    max-width: 15em;
    font-size: clamp(38px, 5vw, 88px);
  }
  .yt-briefs {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 8px;
    max-width: 980px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .yt-briefs a {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    padding: 0 16px;
    border: 1px solid var(--color-line-strong);
    border-radius: 999px;
    font-size: 14.5px;
    color: var(--color-ink);
    text-decoration: none;
    transition:
      border-color 280ms cubic-bezier(0.16, 1, 0.3, 1),
      color 280ms cubic-bezier(0.16, 1, 0.3, 1);
  }
  .yt-briefs a::before {
    content: "\201C";
    margin-right: 2px;
    color: var(--color-ink-3);
  }
  .yt-briefs a::after {
    content: "\201D";
    margin-left: 2px;
    color: var(--color-ink-3);
  }
  .yt-briefs a:hover {
    border-color: var(--color-accent);
    color: var(--color-accent);
  }
  .yt-ctas {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 10px;
  }
  .yt-fine {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    align-items: center;
    gap: 10px;
    margin: 0;
    font-size: 14px;
    color: var(--color-ink-2);
  }
  .yt-limits {
    width: 100%;
    max-width: 980px;
    text-align: left;
  }
  .yt-limits-k {
    margin: 0 0 10px;
    font-family: var(--font-mono);
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }
  .yt-limits-k a {
    color: var(--color-ink);
    text-decoration: underline;
    text-decoration-color: var(--color-line-strong);
    text-underline-offset: 3px;
  }
  .yt-readout dd {
    font-size: 22px;
  }

  /* The landing's footer: the tagline and the project links side by side, the disclosure and disclaimer under both. */
  .lf {
    box-sizing: border-box;
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.04fr);
    column-gap: clamp(32px, 4vw, 72px);
    row-gap: 18px;
    width: 100%;
    max-width: 1568px;
    margin: clamp(24px, 5vh, 48px) auto 0;
    padding: 22px clamp(16px, 4.45vw, 64px) 72px;
    border-top: 1px solid var(--color-line);
  }
  .lf-tag {
    margin: 0;
    font-size: clamp(28px, 2.6vw, 42px);
    font-weight: 650;
    line-height: 1;
    letter-spacing: -0.045em;
    color: var(--color-ink);
  }
  .lf-links {
    display: flex;
    flex-wrap: wrap;
    align-content: center;
    column-gap: 22px;
    margin: 0;
    padding: 0;
    list-style: none;
    font-size: 14px;
  }
  .lf-links a {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 44px;
    min-height: 44px;
    color: var(--color-ink-2);
    text-decoration: none;
  }
  .lf-links a:hover {
    color: var(--color-ink);
  }
  .lf-fine {
    grid-column: 1 / -1;
    max-width: 76em;
    margin: 0;
    font-size: 13px;
    line-height: 1.5;
    color: var(--color-ink-2);
  }
  .lf-fine b {
    font-weight: 560;
    color: var(--color-ink);
  }

  @media (max-width: 960px) {
    .ps-grid {
      grid-template-columns: minmax(0, 1fr);
      row-gap: 32px;
    }
    .rh-readout,
    .yt-readout {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .rh-readout > div:nth-child(odd),
    .yt-readout > div:nth-child(odd) {
      padding-left: 0;
      border-left: 0;
    }
    .lf {
      grid-template-columns: minmax(0, 1fr);
      padding-bottom: 120px;
    }
    /* One column: the heading, then the player, then the lede and the disclosure. The readout fills the text column
       beside the player from 961 px; with no column beside it there is nothing to fill, and the lede and the poster
       already say what it does. */
    .fm-grid {
      row-gap: 18px;
    }
    .fm-grid > .ps-text {
      display: contents;
    }
    .fm-grid .ps-h2 {
      order: 1;
    }
    .fm-video {
      order: 2;
    }
    .fm-grid > .ps-text > :not(.ps-h2) {
      order: 3;
    }
    .fm-readout {
      display: none;
    }
    /* One column: the heading and the lede, then the checks, then Claude's words under them. */
    .hw-grid {
      row-gap: 18px;
    }
    .hw-grid > .ps-text {
      display: contents;
    }
    .hw-grid > .ps-text > .ps-h2 {
      order: 1;
    }
    .hw-grid > .ps-text > .ps-lede {
      order: 2;
    }
    .hw-grid > .hw-fig {
      order: 3;
      margin-top: 14px;
    }
    .hw-checks {
      grid-auto-rows: auto;
    }
    .hw-grid > .ps-text > .hw-quote {
      order: 4;
      margin-top: 14px;
    }
    .hw-rules dl {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .hw-rules dl > div:not(:nth-child(4n + 1)) {
      padding-left: 0;
      border-left: 0;
    }
    .hw-rules dl > div:nth-child(even) {
      padding-left: 14px;
      border-left: 1px solid var(--color-line);
    }
  }
  @media (max-width: 640px) {
    .hw-checks {
      grid-template-columns: minmax(0, 1fr);
    }
    .hw-checks > li {
      min-height: 48px;
      padding: 8px 0;
    }
    .hw-opt {
      padding: 0 12px;
      font-size: 13.5px;
    }
  }
  /* Where both picks with their numbers would not fit one row, the numbers go; each pick's name still says it. */
  @media (max-width: 379.98px) {
    .hw-opt-n {
      display: none;
    }
  }
  @media (max-width: 640px) {
    .lk-moments>li {
      grid-template-columns: minmax(0, 1fr);
      gap: 2px;
    }
    /* The dial draws at about half its own size on a phone: its labels double to stay 11 px or more on screen. */
    .lc-lab text,
    .lc-day {
      font-size: 20px;
    }
    .lc-day {
      transform: translateY(-4px);
    }
    .lc-day + .lc-day {
      transform: translateY(5px);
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
/* 04 #how's toggle, outside the layers so no display rule of a part wins over it: the second radio's :checked hides the
   first trade's checks and words, its absence hides the second's. */
#how:has([data-hw-pick="1"]:checked) [data-hw-show="0"],
#how:not(:has([data-hw-pick="1"]:checked)) [data-hw-show="1"] {
  display: none;
}
`;

/** The second layer's rules as the page ships them (packCss). */
export const SECTION_CSS = packCss(RULES);
