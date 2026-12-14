import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import tally from "../content/generated/journal-tally.json" with { type: "json" };
import { LOOK_DAYS, LOOKS_CAPTION, LOOKS_TITLE } from "../content/looks";
import { routeLiveRpc } from "./fake-live-rpc";
import { collectErrors } from "./helpers";

// 03 #looks, the sky clock (paper redesign, PLAN section 2, "03 #looks", and PR 6): one dot per round on its New York
// day's ring, complete with no script; the two columns end together at every desktop width, nothing scrolls sideways,
// and the days of dots fade in once, the first time the clock is seen, and never under reduced motion.

const looks = (page: Page) => page.locator("#looks");

/**
 * The dots the clock draws, by kind, read back from each day's dash pattern (components/sections/looks-clock.ts): a
 * zero-length dash and its gap a dot, so a pattern holds two numbers a dot.
 */
const dots = (page: Page) =>
  page.evaluate(() => {
    const n = (sel: string) =>
      [...document.querySelectorAll<SVGCircleElement>(`#looks .lc-r ${sel}`)].reduce(
        (s, p) => s + p.getAttribute("stroke-dasharray")!.trim().split(/\s+/).length / 2,
        0,
      );
    return { hold: n(".ho"), wait: n(".w"), ask: n(".ao") };
  });

/** Animations running on the journal's clock, or anywhere in the section. */
const running = (page: Page, within: string) =>
  page.evaluate(
    (sel) => document.getAnimations().filter((a) => ((a.effect as KeyframeEffect | null)?.target as Element | null)?.closest?.(sel)).length,
    within,
  );

test.describe("with no script", () => {
  test.use({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });

  test("the heading, every round's dot, the clock's sentence and its table are in the page", async ({ page }) => {
    await page.goto("/");
    await expect(looks(page).getByRole("heading", { level: 2 })).toHaveText(LOOKS_TITLE);
    const fig = looks(page).locator("figure[data-looks]");
    await expect(fig.getByRole("img", { name: LOOKS_CAPTION })).toBeVisible();
    expect(await dots(page)).toEqual({
      hold: tally.runs.holds - tally.runs.declined.closed,
      wait: tally.runs.declined.closed,
      ask: tally.runs.proposing,
    });
    await expect(looks(page).locator("table tbody tr")).toHaveCount(LOOK_DAYS.length);
    await expect(looks(page)).not.toHaveAttribute("data-armed", "");
  });
});

for (const [width, height] of [
  [320, 700],
  [390, 844],
  [768, 1024],
  [1024, 768],
  [1280, 800],
  [1440, 900],
  [1920, 1080],
] as const) {
  test(`at ${width} px the clock fits its column, its labels stay inside the section, and nothing scrolls sideways`, async ({ page }) => {
    const errors = collectErrors(page);
    await page.setViewportSize({ width, height });
    await routeLiveRpc(page, "weekend");
    await page.goto("/");
    await looks(page).scrollIntoViewIfNeeded();
    await page.evaluate(() => document.fonts.ready);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    const fit = await page.evaluate(() => {
      const sec = document.querySelector("#looks")!.getBoundingClientRect();
      const fig = document.querySelector("#looks figure")!.getBoundingClientRect();
      const svg = document.querySelector("#looks .lc-svg")!.getBoundingClientRect();
      const labels = [...document.querySelectorAll("#looks .lc-lab text")].map((t) => t.getBoundingClientRect());
      const [d0, d1] = [...document.querySelectorAll("#looks .lc-day")].map((t) => t.getBoundingClientRect());
      return {
        inFig: svg.left >= fig.left - 0.5 && svg.right <= fig.right + 0.5,
        labelsIn: labels.every((r) => r.left >= sec.left - 0.5 && r.right <= sec.right + 0.5),
        // The two day lines at the centre never overlap.
        dayGap: d1!.top - d0!.bottom,
      };
    });
    expect(fit.inFig).toBe(true);
    expect(fit.labelsIn).toBe(true);
    expect(fit.dayGap).toBeGreaterThanOrEqual(-0.5);
    expect(errors).toEqual([]);
  });
}

// The owner's rule (no large empty white areas): from 961 px the text column's last line and the clock's caption end
// within 24 px of each other, and no gap inside the text column opens wider than 80 px. From 961 to 1279 px the source
// line runs under both columns, so there the moments end the text column.
for (const [width, height] of [
  [1024, 768],
  [1280, 800],
  [1440, 900],
  [1920, 1080],
] as const) {
  test(`at ${width} px the journal's two columns end together, with no blank band`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await routeLiveRpc(page, "weekend");
    await page.goto("/");
    await looks(page).scrollIntoViewIfNeeded();
    await page.evaluate(() => document.fonts.ready);
    const m = await page.evaluate(() => {
      const r = (sel: string) => document.querySelector(`#looks ${sel}`)!.getBoundingClientRect();
      const [moments, src, cap] = [r(".lk-moments"), r(".lk-src"), r(".lk-cap")];
      const under = src.top >= Math.max(moments.bottom, cap.bottom) - 0.5;
      return { under, textEnd: under ? moments.bottom : src.bottom, figEnd: cap.bottom, inner: src.top - moments.bottom };
    });
    expect(m.under).toBe(width < 1280);
    expect(Math.abs(m.textEnd - m.figEnd)).toBeLessThanOrEqual(24);
    if (!m.under) expect(m.inner).toBeLessThanOrEqual(80);
  });
}

test("the days of dots fade in once, from the centre out, as the clock is first seen; nothing runs before or after", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await routeLiveRpc(page, "weekend");
  await page.goto("/");
  await expect(looks(page)).toHaveAttribute("data-armed", "");
  await expect(looks(page).locator("[data-dots]")).not.toHaveAttribute("data-shown", "");
  expect(await running(page, "#looks .lc-r")).toBe(0);
  await looks(page).locator("[data-dots]").scrollIntoViewIfNeeded();
  await expect(looks(page).locator("[data-dots]")).toHaveAttribute("data-shown", "");
  await expect.poll(() => running(page, "#looks .lc-r"), { timeout: 4000 }).toBe(0);
  const opacities = await page.evaluate(() => [...document.querySelectorAll("#looks .lc-r > g")].map((g) => getComputedStyle(g).opacity));
  expect(opacities).toHaveLength(LOOK_DAYS.filter((d) => d.looks > 0).length);
  expect(opacities.every((o) => o === "1")).toBe(true);
});

test("under reduced motion nothing is armed and nothing runs in the journal", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 844 });
  await routeLiveRpc(page, "weekend");
  await page.goto("/");
  await looks(page).locator("[data-dots]").scrollIntoViewIfNeeded();
  await expect(looks(page)).not.toHaveAttribute("data-armed", "");
  expect(await running(page, "#looks")).toBe(0);
});

for (const vp of [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
] as const) {
  test(`at ${vp.width}x${vp.height} scrolling through the journal with motion shifts nothing (CLS 0)`, async ({ page }) => {
    await page.setViewportSize(vp);
    await routeLiveRpc(page, "weekend");
    await page.goto("/");
    await page.evaluate(() => {
      const w = window as unknown as { cls: number };
      w.cls = 0;
      new PerformanceObserver((l) => {
        for (const e of l.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) if (!e.hadRecentInput) w.cls += e.value;
      }).observe({ type: "layout-shift", buffered: false });
    });
    await looks(page).locator(".lk-src").scrollIntoViewIfNeeded();
    await looks(page).locator("[data-dots]").scrollIntoViewIfNeeded();
    await page.waitForTimeout(2500);
    expect(await page.evaluate(() => (window as unknown as { cls: number }).cls)).toBe(0);
  });
}

// The Weighbook, whose row 1 led down here, left the landing for /proof with the paper redesign (PLAN PR 2); the journal
// is reached by its own anchor.
for (const reduced of [false, true]) {
  test(`the journal opens at its anchor and has no axe finding${reduced ? " under reduced motion" : ", once shown"}`, async ({ page }) => {
    if (reduced) await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width: 1440, height: 900 });
    await routeLiveRpc(page, "weekend");
    await page.goto("/#looks");
    await expect(looks(page).getByRole("heading", { level: 2 })).toBeInViewport();
    await looks(page).locator("[data-dots]").scrollIntoViewIfNeeded();
    await expect.poll(() => running(page, "#looks"), { timeout: 4000 }).toBe(0);
    const { violations } = await new AxeBuilder({ page }).include("#looks").analyze();
    expect(violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.map((n) => n.target.join(" ")) }))).toEqual([]);
  });
}
