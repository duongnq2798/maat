import { expect, type Page, test } from "@playwright/test";

// The owner's rule (2026-12-04): no large empty white area, and a hero's columns end together at every desktop width.
// The paper hero (PLAN section 2) is two columns from 961 px: the text column, whose H1 sits at its top and whose
// subline, CTAs and fine print sit at its foot, and the stage. The text column is a flex column as tall as the stage,
// so its last line (the fine print) ends level with the stage's last line; the tape runs under both. The landing reads
// no chain at first paint, so the hero is final in the static HTML and no RPC is routed here.
const WIDTHS = [1280, 1440, 1920] as const;
/** How far apart the two columns' last lines may end, in px. */
const LEVEL = 24;
/** The tallest band of a hero column that may hold nothing drawn, in px. */
const GAP_MAX = 80;

/**
 * The hero as drawn. "Drawn" is a visible element with no element children (a line of text, a mark, an icon), an svg,
 * or a box with a background or a border, whose edge the eye reads as a line. For each column, the bottom of the last
 * thing drawn in it, and the tallest vertical band, from the hero's top to the lower column's end, that nothing drawn
 * in it covers; the same band over the whole hero, the tape included; and where the tape starts and spans.
 */
function readHero(page: Page) {
  return page.evaluate(() => {
    const visible = (el: Element) => {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return false;
      const cs = getComputedStyle(el);
      return cs.visibility !== "hidden" && cs.display !== "none" && Number(cs.opacity) > 0;
    };
    const boxed = (el: Element) => {
      const cs = getComputedStyle(el);
      const bg = cs.backgroundColor !== "rgba(0, 0, 0, 0)" && cs.backgroundColor !== "transparent";
      const border = ["top", "right", "bottom", "left"].some(
        (s) => parseFloat(cs.getPropertyValue(`border-${s}-width`)) > 0 && cs.getPropertyValue(`border-${s}-style`) !== "none",
      );
      return bg || border;
    };
    const drawn = (root: Element) =>
      [...root.querySelectorAll("*")]
        .filter((el) => {
          if (!visible(el)) return false;
          if (el.tagName.toLowerCase() === "svg") return true;
          return el.closest("svg") === null && (el.children.length === 0 || boxed(el));
        })
        .map((el) => el.getBoundingClientRect());
    const band = (boxes: DOMRect[], from: number, until: number) => {
      const spans = boxes
        .filter((b) => b.bottom > from && b.top < until)
        .map((b) => [Math.max(b.top, from), Math.min(b.bottom, until)] as const)
        .sort((a, b) => a[0] - b[0]);
      let reach = from;
      let widest = { px: 0, from: 0 };
      for (const [top, bottom] of [...spans, [until, until] as const]) {
        if (top - reach > widest.px) widest = { px: top - reach, from: reach };
        reach = Math.max(reach, bottom);
      }
      return { px: Math.round(widest.px), from: Math.round(widest.from + window.scrollY) };
    };
    const text = drawn(document.querySelector("#top .hero-text")!);
    const stage = drawn(document.querySelector("#top [data-stage]")!);
    const hero = document.querySelector("#top .hero")!.getBoundingClientRect();
    const tapeEl = document.querySelector("#top [data-tape]")!;
    const tape = tapeEl.getBoundingClientRect();
    const left = Math.max(...text.map((b) => b.bottom));
    const right = Math.max(...stage.map((b) => b.bottom));
    const top = Math.min(...[...text, ...stage].map((b) => b.top));
    const all = [...text, ...stage, ...drawn(tapeEl)];
    return {
      left: Math.round(left),
      right: Math.round(right),
      textRight: Math.round(Math.max(...text.map((b) => b.right))),
      stageLeft: Math.round(Math.min(...stage.map((b) => b.left))),
      gapLeft: band(text, top, Math.max(left, right)),
      gapRight: band(stage, top, Math.max(left, right)),
      gapAcross: band(all, top, Math.max(...all.map((b) => b.bottom))),
      tapeTop: Math.round(tape.top),
      tapeLeft: Math.round(tape.left),
      tapeRight: Math.round(tape.right),
      heroLeft: Math.round(hero.left),
      heroRight: Math.round(hero.right),
      // The nav's home mark and the fine print, whose left edges both sit on the hero frame's content edge.
      markLeft: Math.round(document.querySelector('nav[aria-label="Main"] a')!.getBoundingClientRect().left),
      fineLeft: Math.round(document.querySelector("#top [data-fine]")!.getBoundingClientRect().left),
    };
  });
}

for (const width of WIDTHS) {
  test(`at ${width} px the hero's two columns end together, the tape runs under both, and no band of it is empty`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    await page.evaluate(() => document.fonts.ready);
    const m = await readHero(page);
    const at = JSON.stringify(m);
    // Two columns side by side: the stage starts right of the text column.
    expect(m.stageLeft, at).toBeGreaterThan(m.textRight);
    // The last things drawn in each column end within LEVEL px of each other.
    expect(Math.abs(m.left - m.right), at).toBeLessThanOrEqual(LEVEL);
    // The tape starts under both columns and spans the hero's frame from edge to edge.
    expect(m.tapeTop, at).toBeGreaterThanOrEqual(Math.max(m.left, m.right) - 1);
    expect(m.tapeLeft, at).toBeLessThanOrEqual(m.heroLeft + 1);
    expect(m.tapeRight, at).toBeGreaterThanOrEqual(m.heroRight - 1);
    // No band of either column, from the hero's first line to the lower column's end, is taller than GAP_MAX px and
    // empty, and no band of the whole hero, from its first line to the tape's last, is either.
    expect(m.gapLeft.px, at).toBeLessThanOrEqual(GAP_MAX);
    expect(m.gapRight.px, at).toBeLessThanOrEqual(GAP_MAX);
    expect(m.gapAcross.px, at).toBeLessThanOrEqual(GAP_MAX);
    // The nav shares the hero's frame on the landing, so its mark stands over the text column's edge (review of PR
    // #246: in the page wrap it sat 68 px in at 1440 and 132 px at 1920).
    expect(Math.abs(m.markLeft - m.fineLeft), at).toBeLessThanOrEqual(2);
  });
}
