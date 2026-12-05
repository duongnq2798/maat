/**
 * The paper hero's stylesheet (paper redesign, PLAN sections 2 and 4; components/sections/Hero.tsx, HeroStage.tsx,
 * RecordTape.tsx, and the landing's ThumbBar, whose one button wears the hero's first CTA): the owner's paper post
 * card brought to life. A 1568 px frame; the H1 in Geist 650, sized in container units of its column so "The AI agent"
 * always fits it; the stage drawn in ink (strokes 2.5, hairlines), the verdict word in its colour, mono only for labels
 * and values. Every tone is a word too ("No.", "Yes.", "Paid."), so colour is never the only signal. Below 961 px one
 * column; below 641 px the CTA row gives way to the ThumbBar and the order chip to its short form.
 *
 * Only the landing draws the hero, so these rules are not in the shared stylesheet (app/globals.css), which every page
 * downloads: Hero renders them in a <style> that React hoists into the landing's <head>, so they apply at first paint,
 * as the looks chart's marks left that stylesheet for the landing's HTML before them (e2e/weight.spec.ts). They sit in
 * the components layer, after a statement of the shared stylesheet's own layer order, so a utility class still wins.
 */
const RULES = String.raw`
@layer components {
  .frame {
    box-sizing: border-box;
    width: 100%;
    max-width: 1568px;
    margin-inline: auto;
    padding-inline: clamp(16px, 4.45vw, 64px);
  }
  .hero-paper [data-tone="no"] {
    color: var(--color-refuse);
  }
  .hero-paper [data-tone="yes"] {
    color: var(--color-accent);
  }
  .hero-paper [data-tone="bill"] {
    color: #646b79;
  }
  .hero {
    display: grid;
    grid-template-columns: minmax(0, 1.12fr) minmax(0, 1fr);
    column-gap: clamp(32px, 4vw, 72px);
    padding-top: clamp(20px, 3.4vh, 40px);
  }
  .hero-text {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    min-width: 0;
    container-type: inline-size;
  }
  .hero-h1 {
    margin: 0 0 0 -0.04em;
    font-weight: 650;
    font-size: clamp(44px, min(17.4cqi, 13.2vh), 150px);
    line-height: 0.92;
    letter-spacing: -0.055em;
  }
  .hero-h1 .ln {
    display: block;
    white-space: nowrap;
  }
  .hero-act {
    padding-top: clamp(20px, 3vh, 36px);
  }
  .hero-sub {
    margin: 0;
    max-width: 30em;
    font-size: clamp(17px, 1.4vw, 22px);
    line-height: 1.42;
    letter-spacing: -0.014em;
    color: var(--color-ink-body);
    text-wrap: pretty;
  }
  .hero-ctas {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    margin-top: clamp(22px, 3.6vh, 36px);
  }
  .hero-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.3em;
    box-sizing: border-box;
    min-height: 50px;
    padding: 0 22px;
    border: 1px solid transparent;
    border-radius: 999px;
    font-size: 16px;
    font-weight: 560;
    letter-spacing: -0.012em;
    white-space: nowrap;
    color: var(--color-ink);
    transition: background-color 280ms, border-color 280ms;
  }
  .hero-btn > span {
    transition: translate 280ms var(--ease-instrument);
  }
  .hero-btn:hover > span {
    translate: 3px 0;
  }
  .hero-btn-quiet:hover > span {
    translate: 0 2px;
  }
  .hero-btn-primary {
    background: var(--color-accent);
    color: #fff;
  }
  .hero-btn-primary:hover {
    background: #0000cc;
  }
  .hero-btn-quiet {
    border-color: var(--color-line-strong);
  }
  .hero-btn-quiet:hover {
    border-color: var(--color-ink);
  }
  .hero-fine {
    margin: 18px 0 0;
    font-size: 13px;
    color: var(--color-ink-2);
  }

  .stage {
    display: flex;
    flex-direction: column;
    min-width: 0;
    margin: 0;
  }
  .st-top {
    display: flex;
    align-items: center;
    min-height: 32px;
  }
  .st-pause {
    margin-left: auto;
    min-height: 32px;
    padding: 0 14px;
    border: 1px solid var(--color-line-strong);
    border-radius: 999px;
    background: none;
    font-size: 13px;
    font-weight: 520;
    color: var(--color-ink-2);
    cursor: pointer;
    transition: color 280ms, border-color 280ms;
  }
  .st-pause:hover {
    border-color: var(--color-ink);
    color: var(--color-ink);
  }
  .st-chip .ev {
    padding: 0 10px;
    border-color: var(--color-line-strong);
    font-size: 11.5px;
    line-height: 22px;
    letter-spacing: 0.01em;
    text-transform: none;
  }
  .st-scene {
    position: relative;
    margin-top: 2px;
  }
  .st-wash {
    position: absolute;
    inset: -4% 0 0;
    pointer-events: none;
    transition: opacity 640ms cubic-bezier(0.16, 1, 0.3, 1);
    background: radial-gradient(ellipse 52% 58% at 50% 38%, rgb(194 65 12 / 0.075), transparent 72%);
  }
  .st-wash[data-tone="yes"] {
    background: radial-gradient(ellipse 52% 58% at 50% 38%, rgb(0 0 255 / 0.06), transparent 72%);
  }
  .st-wash[data-tone="bill"],
  .stage[data-weigh="reading"] .st-wash {
    opacity: 0;
  }
  .st-scale {
    position: relative;
    display: block;
    width: 100%;
    height: auto;
    overflow: visible;
  }
  .st-scale * {
    transform-box: view-box;
  }
  .st-ink,
  .st-chain,
  .st-rib,
  .st-arc {
    fill: none;
    stroke: var(--color-ink);
    stroke-width: 2.5;
  }
  .st-fill {
    fill: var(--color-bg);
    stroke: var(--color-ink);
    stroke-width: 2.5;
    stroke-linejoin: round;
  }
  .st-knuckle {
    stroke-width: 3;
  }
  .st-chain {
    stroke-width: 1.5;
  }
  .st-feather .st-fill {
    stroke-width: 1.9;
  }
  .st-rib {
    stroke-width: 1.3;
    stroke-linecap: round;
  }
  .st-ground {
    stroke: var(--color-line-strong);
    stroke-width: 1.25;
  }
  .st-bar {
    fill: var(--color-ink);
  }
  .st-beam {
    transform-origin: 320px 196px;
  }
  .st-pan[data-stage-pan="0"] {
    transform-origin: 80px 196px;
  }
  .st-pan[data-stage-pan="1"] {
    transform-origin: 560px 196px;
  }
  .st-box {
    fill: var(--color-bg);
    stroke: currentColor;
    stroke-width: 2;
  }
  .st-t {
    font: 600 14px var(--font-mono);
    letter-spacing: 0.01em;
    fill: currentColor;
  }
  .st-short {
    display: none;
  }
  .st-arc {
    stroke: var(--color-line);
    stroke-width: 1.5;
  }
  .st-lamp {
    color: var(--color-ink);
  }
  .st-lamp[data-t="F"] {
    color: var(--color-refuse);
  }
  [data-tone="yes"] > .st-lamp[data-t="P"] {
    color: inherit;
  }
  .st-ring {
    fill: var(--color-bg);
    stroke: var(--color-line-strong);
    stroke-width: 1.5;
  }
  .st-lamp[data-t="F"] .st-ring,
  [data-tone="yes"] > [data-t="P"] .st-ring {
    stroke: currentColor;
  }
  .st-dot {
    fill: currentColor;
    transform-box: fill-box;
    transform-origin: center;
  }
  .st-lamp[data-t="S"] .st-dot {
    fill: none;
  }
  .st-stamp {
    transform-origin: 320px 102px;
  }
  .st-blank {
    fill: none;
    stroke: var(--color-line-strong);
    stroke-width: 1.5;
    stroke-dasharray: 2 5;
    opacity: 0;
  }
  .st-stamp :is([data-part="ring"], [data-part="runes"], [data-part="cracks"]) {
    stroke-width: 2.2;
  }
  .st-stamp [data-part="ticks"] {
    stroke-width: 1.8;
  }
  .st-cap {
    margin-top: 6px;
  }
  .st-k {
    display: flex;
    align-items: flex-end;
    min-height: 36px;
    margin: 0;
    font: 12px/18px var(--font-mono);
    font-variant-numeric: tabular-nums;
    color: var(--color-ink-2);
  }
  .st-k a {
    color: inherit;
    text-decoration: underline 1px var(--color-line-strong);
    text-underline-offset: 3px;
  }
  .st-k a:hover {
    color: var(--color-accent);
    text-decoration-color: currentColor;
  }
  .st-row {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: start;
    column-gap: 20px;
    margin-top: 8px;
  }
  .st-verdict {
    min-width: 2.2em;
    margin: 0;
    font-weight: 680;
    font-size: clamp(64px, 6.9vw, 116px);
    line-height: 0.8;
    letter-spacing: -0.06em;
  }
  .st-why {
    min-height: 6.4em;
    padding-top: 2px;
    font-size: 15.5px;
    line-height: 1.42;
    color: var(--color-ink-body);
    text-wrap: pretty;
  }
  .st-why p {
    margin: 0;
  }
  .st-why b {
    font-weight: 580;
    color: var(--color-ink);
  }
  .st-why .st-s {
    margin-top: 7px;
    font: 11.5px/16px var(--font-mono);
    color: var(--color-ink-2);
  }
  .st-run {
    white-space: nowrap;
  }
  .st-day {
    margin: 14px -10px 0;
    padding-inline: 10px;
    overflow-x: clip;
    overflow-clip-margin: 4px;
  }
  .st-day-k {
    margin: 0;
    font: 11.5px/16px var(--font-mono);
    text-align: right;
    color: var(--color-ink-2);
  }
  .st-day-bar {
    position: relative;
    height: 8px;
    margin: 8px 0 22px;
    border-radius: 999px;
    background: #eceef2;
  }
  .st-day-band,
  .st-day-track {
    position: absolute;
    inset: 0;
    transform-origin: 0 50%;
    transition: transform 720ms cubic-bezier(0.16, 1, 0.3, 1);
  }
  .st-day-band {
    background: var(--color-accent);
  }
  .st-pin {
    position: absolute;
    top: 50%;
    left: 0;
    width: 18px;
    height: 18px;
    margin: -9px 0 0 -9px;
    box-sizing: border-box;
    border: 3px solid #fff;
    border-radius: 50%;
    box-shadow: 0 0 0 1px rgb(11 13 18 / 0.14);
    background: currentColor;
  }
  .st-pin-t {
    position: absolute;
    top: calc(100% + 6px);
    left: 0;
    translate: -50% 0;
    font: 500 11px/14px var(--font-mono);
    white-space: nowrap;
    color: var(--color-ink);
  }
  .st-pair {
    margin: 0;
    padding-top: 10px;
    border-top: 1px solid var(--color-line);
    font-size: 14px;
    line-height: 1.45;
    color: var(--color-ink-body);
    transition: opacity 280ms;
  }
  /* Dimmed while another Decision is on the scale, never below AA: ink-body at 0.75 is 4.8:1 on paper (0.4 was 2.1:1). */
  .stage[data-aside] .st-pair {
    opacity: 0.75;
  }

  .rt {
    margin-top: clamp(14px, 2.2vh, 24px);
  }
  .rt-row {
    display: grid;
    grid-auto-flow: column;
    /* One column per recorded Decision from the first paint (RecordTape sets --rt-n), so a cell never narrows as the
       rest of the row arrives in a slowly parsed page (a layout shift). */
    grid-template-columns: repeat(var(--rt-n, 9), minmax(0, 1fr));
    grid-auto-columns: minmax(0, 1fr);
    margin: 0;
    padding: 0;
    list-style: none;
    border-block: 1px solid var(--color-line);
    border-image: linear-gradient(var(--color-line), var(--color-line)) 1 0 / 1px 0 / 0 100vw;
  }
  .rt-cell {
    position: relative;
  }
  .rt-a {
    position: relative;
    display: flex;
    align-items: center;
    gap: 10px;
    box-sizing: border-box;
    width: 100%;
    height: 72px;
    padding: 0 12px;
    border: 0;
    border-left: 1px solid var(--color-line);
    background: none;
    font: inherit;
    text-align: left;
    cursor: pointer;
    transition: background-color 280ms;
  }
  .rt-cell:last-child .rt-a {
    border-right: 1px solid var(--color-line);
  }
  .rt-a:hover,
  .rt-a[aria-pressed="true"] {
    background: var(--color-surface-soft);
  }
  .rt-a::after {
    content: "";
    position: absolute;
    top: -1px;
    right: 0;
    left: -1px;
    height: 3px;
    background: var(--color-accent);
    scale: 0 1;
    transform-origin: 0 50%;
    transition: scale 480ms var(--ease-instrument);
  }
  .rt-a[aria-pressed="true"]::after {
    scale: 1;
  }
  .rt-mark {
    flex: none;
  }
  .rt-w {
    font-size: 18px;
    font-weight: 650;
    line-height: 1.1;
    letter-spacing: -0.035em;
  }
  .rt-tip {
    position: absolute;
    bottom: calc(100% + 8px);
    left: 0;
    z-index: 20;
    width: max-content;
    max-width: 300px;
    padding: 10px 12px;
    border-radius: 8px;
    background: var(--color-ink);
    font-size: 13px;
    line-height: 1.4;
    color: #fff;
    visibility: hidden;
    opacity: 0;
    translate: 0 4px;
    transition: opacity 160ms, translate 160ms cubic-bezier(0.16, 1, 0.3, 1), visibility 160ms;
  }
  .rt-cell:nth-child(n + 6) .rt-tip {
    right: 0;
    left: auto;
  }
  .rt-a:focus-visible + .rt-tip {
    visibility: visible;
    opacity: 1;
    translate: none;
  }
  /* WCAG 1.4.13: the pointer can move onto a tooltip (its ::after bridges the gap to the cell), and Escape hides it
     (lib/motion/hero-scale.ts sets data-tipoff until the pointer or the focus reaches another cell). */
  .rt-tip::after {
    content: "";
    position: absolute;
    inset: 100% 0 -8px;
  }
  @media (hover: hover) {
    .rt-cell:hover > .rt-tip {
      visibility: visible;
      opacity: 1;
      translate: none;
    }
  }
  .rt[data-tipoff] .rt-tip {
    visibility: hidden;
    opacity: 0;
  }
  .rt-tip-k {
    display: block;
    margin-bottom: 3px;
    font: 11px/16px var(--font-mono);
    color: #b9becb;
  }
  .rt-tip-c {
    font: 11px var(--font-mono);
    color: #b9becb;
  }
  .rt-tip .rt-tip-v {
    font-weight: 580;
    color: #c9ced8;
  }
  .rt-tip .rt-tip-v[data-tone="no"] {
    color: #ff9a6b;
  }
  .rt-tip .rt-tip-v[data-tone="yes"] {
    color: #a9b8ff;
  }

  @media (min-width: 961px) and (max-width: 1180px) {
    .rt-a {
      gap: 8px;
      padding: 0 8px;
    }
    .rt-mark {
      width: 36px;
      height: 36px;
    }
  }
  /* The caption's sentences keep the height of the longest Decision's at each column width, so the replay never moves
     the day line under them (CLS 0, e2e/hero-scale.spec.ts): a refusal's reason runs to four lines below 1120 px. */
  @media (min-width: 961px) and (max-width: 1119px) {
    .st-why {
      min-height: 8.4em;
    }
  }
  @media (min-width: 1120px) and (max-width: 1219px) {
    .st-why {
      min-height: 7.4em;
    }
  }
  @media (min-width: 1220px) and (max-width: 1319px) {
    .st-why {
      min-height: 7em;
    }
  }
  @media (min-width: 961px) and (max-height: 820px) {
    .st-pair {
      display: none;
    }
  }
  @media (max-width: 960px) {
    .hero {
      grid-template-columns: minmax(0, 1fr);
    }
    .hero-text {
      display: contents;
    }
    .hero-h1 {
      font-size: clamp(44px, 11.6vw, 96px);
    }
    .stage {
      margin-top: 24px;
    }
    .st-scene {
      width: 100%;
      max-width: 600px;
      margin-inline: auto;
    }
    .rt-row {
      display: flex;
      overflow-x: auto;
      scroll-snap-type: x mandatory;
      scrollbar-width: none;
    }
    .rt-cell {
      flex: 0 0 112px;
      scroll-snap-align: start;
    }
    .rt-tip {
      display: none;
    }
  }
  @media (max-width: 640px) {
    .hero {
      padding-top: 16px;
    }
    .hero-h1 {
      font-size: clamp(42px, 12.6vw, 64px);
      line-height: 0.93;
    }
    .hero-act {
      padding-top: 14px;
    }
    .hero-sub {
      font-size: 16.5px;
    }
    .hero-ctas,
    .hero-fine-x,
    .st-chip .ev > span,
    .st-long,
    .st-why .st-s {
      display: none;
    }
    .hero-fine {
      margin-top: 10px;
      font-size: 12.5px;
    }
    .stage {
      margin-top: 14px;
    }
    .st-short {
      display: inline;
    }
    .st-t.st-short {
      font-size: 24px;
    }
    .st-verdict {
      font-size: 60px;
    }
    .st-row {
      column-gap: 14px;
    }
    .st-why {
      min-height: 7.2em;
      font-size: 14px;
    }
    .st-k {
      min-height: 54px;
    }
    .rt-a {
      height: 64px;
      padding: 0 10px;
      gap: 8px;
    }
    .rt-mark {
      width: 36px;
      height: 36px;
    }
  }
}
`;

/**
 * Packs a stylesheet as the page ships it: no comments, no whitespace around a brace, a semicolon or a comma, none
 * after a colon (a selector's pseudo-class never has one after its colon), and no semicolon before a closing brace. It
 * opens on a statement of the shared stylesheet's own layer order, so rules in the components layer sit under the
 * utilities. The landing's paper sections (./section-css.ts) ship their rules the same way.
 */
export function packCss(rules: string): string {
  return `@layer theme,base,components,utilities;${rules
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\s+/g, " ")
    .replace(/\s*([{};,])\s*/g, "$1")
    .replace(/:\s+/g, ":")
    .replace(/;\}/g, "}")
    .trim()}`;
}

/** The hero's rules as the page ships them (packCss). */
export const HERO_CSS = packCss(RULES);
