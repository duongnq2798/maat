import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { DECISION_PAGES } from "../content/decision-pages";
import { REASON_LABEL } from "../content/reasons";
import { RECORD_TILES } from "../content/record-section";
import { routeLiveRpc } from "./fake-live-rpc";
import { collectErrors, expectTapTargets, measureFit } from "./helpers";

// 01 #record on paper (paper redesign, PLAN section 2, "01 #record"; PR 4 feat/landing-record-paper): right under the
// hero, every recorded Decision as a tile linking to its page, beside the H2, the legend, the sender readout and the
// treasury loop's heading. It replaces the night band's wall of marks: no featured line and no reserved row, so the
// record moves nothing once painted. e2e/fake-live-rpc.ts answers the reads the landing still makes.

const tiles = (page: Page) => page.locator("#record [data-tile]");

async function landing(page: Page, width: number, height: number, reduced = true) {
  await page.setViewportSize({ width, height });
  await page.emulateMedia({ reducedMotion: reduced ? "reduce" : "no-preference" });
  await routeLiveRpc(page, "weekend");
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
}

for (const vp of [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
]) {
  test(`at ${vp.width}x${vp.height} the record follows the hero: one tile per recorded Decision, each a link to its page`, async ({ page }) => {
    const errors = collectErrors(page);
    await landing(page, vp.width, vp.height);
    await expect(page.locator("#top + #record + #film")).toHaveCount(1);
    await expect(page.locator("#record h2")).toHaveText(/^\w+ answers? so far\. \w+ (?:was|were) no\.$/);
    await expect(tiles(page)).toHaveCount(DECISION_PAGES.length);
    for (const [i, p] of DECISION_PAGES.entries()) {
      const tile = tiles(page).nth(i);
      const t = RECORD_TILES[i]!;
      await expect(tile).toHaveAttribute("href", `/ledger/${p.n}`);
      await expect(tile).toHaveAccessibleName(`Decision ${p.n} · ${t.when} New York, ${t.line} ${t.what} ${t.who}`);
    }
    await expectTapTargets(await tiles(page).all());
    // A refusal's line is ember, a yes Base Blue, a bill silver: each also a word.
    const colour = (n: number) => tiles(page).nth(n - 1).locator("[data-tile-line]");
    await expect(colour(3)).toHaveCSS("color", "rgb(194, 65, 12)");
    await expect(colour(4)).toHaveCSS("color", "rgb(0, 0, 255)");
    await expect(colour(9)).toHaveCSS("color", "rgb(100, 107, 121)");
    expect(errors).toEqual([]);
  });
}

for (const width of [320, 390, 768, 1024, 1280, 1440, 1920]) {
  test(`at ${width} px every tile holds its words, a row's tiles share one height, the line never breaks, and nothing scrolls sideways`, async ({
    page,
  }) => {
    await landing(page, width, 900);
    const boxes = await tiles(page).evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect();
        const spill = [...el.querySelectorAll("*")]
          .map((c) => c.getBoundingClientRect())
          .filter((b) => b.width > 0 && b.height > 0)
          .some((b) => b.left < r.left - 1 || b.right > r.right + 1 || b.bottom > r.bottom + 1);
        const line = el.querySelector("[data-tile-line]")!;
        const lines = Math.round(line.getBoundingClientRect().height / Number.parseFloat(getComputedStyle(line).lineHeight));
        return { top: Math.round(r.top), height: r.height, spill, lines, n: el.getAttribute("data-n") };
      }),
    );
    for (const top of new Set(boxes.map((b) => b.top))) {
      const row = boxes.filter((b) => b.top === top).map((b) => b.height);
      expect(Math.max(...row) - Math.min(...row), `row at ${top}`).toBeLessThanOrEqual(1);
    }
    expect(boxes.filter((b) => b.spill).map((b) => b.n)).toEqual([]);
    // "No: market closed" and its kin hold one line at every width: a narrow tile stands its mark over its words.
    expect(boxes.filter((b) => b.lines !== 1).map((b) => b.n)).toEqual([]);
    // Three a row from 641 px, one a row on a phone, counted from the record.
    expect(new Set(boxes.map((b) => b.top)).size).toBe(width <= 640 ? DECISION_PAGES.length : Math.ceil(DECISION_PAGES.length / 3));
    expect((await measureFit(page)).overflow).toBe(0);
  });
}

// The record is built from every recorded Decision, so the next one may carry any reason. Each reason's line, written
// into a tile the way the tile writes it, stays inside it at every width, and its row keeps one height.
for (const width of [320, 768, 1024, 1440]) {
  test(`at ${width} px a tile holds the line of every reason the vault can give`, async ({ page }) => {
    await landing(page, width, 900);
    const lines = Object.values(REASON_LABEL).map((l) => `No: ${/^[A-Z][a-z]/.test(l) ? l.charAt(0).toLowerCase() + l.slice(1) : l}`);
    const spills = await tiles(page)
      .first()
      .evaluate((tile, all) => {
        const out: string[] = [];
        const line = tile.querySelector("[data-tile-line]")!;
        for (const text of all) {
          line.textContent = text;
          const r = tile.getBoundingClientRect();
          const row = [...tile.closest("ol")!.querySelectorAll("[data-tile]")].filter((t) => Math.abs(t.getBoundingClientRect().top - r.top) < 1);
          const uneven = row.some((t) => Math.abs(t.getBoundingClientRect().height - r.height) > 1);
          const range = document.createRange();
          range.selectNodeContents(line);
          const spill = [...range.getClientRects()].some((b) => b.left < r.left - 1 || b.right > r.right + 1 || b.bottom > r.bottom + 1);
          if (spill || uneven) out.push(`${text}${uneven ? ", its row uneven" : ""}`);
        }
        return out;
      }, lines);
    expect(spills).toEqual([]);
    expect((await measureFit(page)).overflow).toBe(0);
  });
}

// The owner's rule (no large empty white areas) and the skeleton's (PLAN section 4): from 961 px the left column's
// last line and the tiles' last rule end together, and the gap the left column leaves above its readout stays small.
for (const width of [1024, 1200, 1280, 1366, 1440, 1920]) {
  test(`at ${width} px the record's two columns end together, with no blank band in the left column`, async ({ page }) => {
    await landing(page, width, 900);
    const m = await page.evaluate(() => {
      const text = document.querySelector("#record .ps-text")!;
      const kids = [...text.children].map((c) => c.getBoundingClientRect());
      const tiles = document.querySelector("#record [data-stamps]")!.getBoundingClientRect();
      const loop = document.querySelector("#record [data-loop] p")!;
      const range = document.createRange();
      range.selectNodeContents(loop);
      const last = [...range.getClientRects()].at(-1)!;
      const gaps = kids.slice(1).map((k, i) => k.top - kids[i]!.bottom);
      return { lastLine: last.bottom, tiles: tiles.bottom, text: kids.at(-1)!.bottom, gap: Math.max(...gaps), stacked: tiles.left < kids[0]!.right };
    });
    expect(m.stacked).toBe(false);
    expect(Math.abs(m.text - m.tiles), `left column ends at ${m.text}, tiles at ${m.tiles}`).toBeLessThanOrEqual(2);
    expect(m.tiles - m.lastLine, `the last line ends ${m.tiles - m.lastLine} px above the tiles' foot`).toBeLessThanOrEqual(12);
    expect(m.gap, `the largest gap in the left column is ${m.gap} px`).toBeLessThanOrEqual(80);
  });
}

test("the marks stamp in once, as the tiles are first seen, and the text rises in; nothing runs before or after", async ({ page }) => {
  await landing(page, 1440, 900, false);
  const record = page.locator("#record");
  await expect(record).toHaveAttribute("data-armed", "");
  const running = () => page.evaluate(() => [...document.querySelectorAll("#record svg")].flatMap((s) => s.getAnimations()).length);
  expect(await running()).toBe(0);
  // Until its tile is seen, an armed mark waits unshown; each tile stamps once, as it is seen.
  await expect(page.locator("#record [data-stamps] > li[data-shown]")).toHaveCount(0);
  await page.locator("#record [data-stamps]").scrollIntoViewIfNeeded();
  await expect.poll(running).toBeGreaterThan(0);
  await expect(page.locator("#record [data-stamps] > li[data-shown]")).toHaveCount(DECISION_PAGES.length);
  // Each lasts 560 ms after its 70 ms step: all done within about 1.4 s, never to run again.
  await expect.poll(running, { timeout: 4_000 }).toBe(0);
  await expect(page.locator("#record [data-reveal]").first()).toHaveAttribute("data-shown", "");
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await page.locator("#record [data-stamps]").scrollIntoViewIfNeeded();
  expect(await running()).toBe(0);
});

test("under reduced motion nothing is armed and nothing runs in the record", async ({ page }) => {
  await landing(page, 1440, 900);
  await page.locator("#record [data-stamps]").scrollIntoViewIfNeeded();
  await page.waitForTimeout(800);
  await expect(page.locator("#record")).not.toHaveAttribute("data-armed", "");
  expect(await page.evaluate(() => document.querySelector("#record")!.getAnimations({ subtree: true }).length)).toBe(0);
});

for (const vp of [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
]) {
  test(`at ${vp.width}x${vp.height} scrolling through the record with motion shifts nothing (CLS 0)`, async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { cls: number };
      w.cls = 0;
      new PerformanceObserver((list) => {
        for (const e of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[]) if (!e.hadRecentInput) w.cls += e.value;
      }).observe({ type: "layout-shift", buffered: true });
    });
    await landing(page, vp.width, vp.height, false);
    await page.locator("#record [data-loop]").scrollIntoViewIfNeeded();
    await page.locator("#record [data-stamps] li:last-child").scrollIntoViewIfNeeded();
    await page.waitForTimeout(1_600);
    expect(await page.evaluate(() => (window as unknown as { cls: number }).cls)).toBe(0);
  });
}

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false, viewport: { width: 1440, height: 900 } });

  test("the record is whole: every tile, the counts and the loop's heading, with nothing armed", async ({ page }) => {
    await page.goto("/");
    await expect(tiles(page)).toHaveCount(DECISION_PAGES.length);
    await expect(page.locator("#record")).not.toHaveAttribute("data-armed", "");
    await expect(page.locator("#record h3")).toHaveText("Buying is live. Its first bill is paid.");
    await expect(page.locator("#record [data-reveal]").first()).toBeVisible();
  });
});

for (const vp of [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
]) {
  for (const reduced of [true, false]) {
    test(`at ${vp.width}x${vp.height} #record passes axe${reduced ? " under reduced motion" : ", once shown"}`, async ({ page }) => {
      await landing(page, vp.width, vp.height, reduced);
      await page.locator("#record [data-stamps] li:last-child").scrollIntoViewIfNeeded();
      await page.locator("#record").scrollIntoViewIfNeeded();
      if (!reduced) await page.waitForTimeout(1_600);
      const { violations } = await new AxeBuilder({ page }).include("#record").analyze();
      expect(violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.map((n) => n.target.join(" ")) }))).toEqual([]);
    });
  }
}
