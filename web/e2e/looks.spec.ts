import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { LOOK_DAYS, LOOKS_CAPTION, LOOKS_TITLE } from "../content/looks";
import { routeLiveRpc } from "./fake-live-rpc";
import { collectErrors } from "./helpers";

// Looks (Night Hall amendment 1, section 4 L4; chart C1 of section 5): a static chart, complete with no script, that
// never scrolls sideways and never lets two of its labels or marks overlap, at 320, 390 and 1440 (section 11).

const looks = (page: Page) => page.locator("#looks");

/** Every pair of the chart's labels and mark groups whose boxes overlap, by their text. */
const overlaps = (page: Page) =>
  page.evaluate(() => {
    const boxes = [...document.querySelectorAll("#looks .lk-asked, #looks [data-looks-mark], #looks .lk-axis > span, #looks .lk-day, #looks .lk-n")]
      .map((e) => ({ t: e.textContent || e.className, r: e.getBoundingClientRect() }))
      .filter((b) => b.r.width > 0 && b.r.height > 0);
    const hits: string[] = [];
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i]!.r;
        const b = boxes[j]!.r;
        if (a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5) hits.push(`${boxes[i]!.t} / ${boxes[j]!.t}`);
      }
    return hits;
  });

test.describe("with no script", () => {
  test.use({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });

  test("every day's looks, the heading and the chart's sentence are in the page", async ({ page }) => {
    await page.goto("/");
    await expect(looks(page).getByRole("heading", { level: 2 })).toHaveText(LOOKS_TITLE);
    const fig = looks(page).locator("figure[data-looks]");
    await expect(fig.locator("figcaption")).toHaveCount(1);
    await expect(fig.getByRole("img", { name: LOOKS_CAPTION })).toBeVisible();
    await expect(fig.locator("[data-looks-day]")).toHaveCount(LOOK_DAYS.length);
    for (const d of LOOK_DAYS) await expect(fig.locator(`[data-looks-day="${d.iso}"] .lk-n b`)).toHaveText(String(d.looks));
  });
});

for (const [width, height] of [
  [320, 700],
  [390, 844],
  [1440, 900],
] as const) {
  test(`at ${width} px the chart fits, no two labels overlap, and each mark stands over its look`, async ({ page }) => {
    const errors = collectErrors(page);
    await page.setViewportSize({ width, height });
    await routeLiveRpc(page, "weekend");
    await page.goto("/");
    await looks(page).scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    expect(await overlaps(page)).toEqual([]);
    // Each mark group spans its look's stem, and stays inside the strip.
    const fits = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>("#looks [data-looks-day]")].flatMap((row) => {
        const strip = row.querySelector(".lk-strip")!.getBoundingClientRect();
        const stems = [...row.querySelectorAll(".lk-pt")].map((s) => s.getBoundingClientRect());
        return [...row.querySelectorAll("[data-looks-mark]")].map((m, i) => {
          const r = m.getBoundingClientRect();
          const x = stems[i]!.left + stems[i]!.width / 2;
          return r.left >= strip.left - 0.5 && r.right <= strip.right + 0.5 && r.left <= x && x <= r.right;
        });
      }),
    );
    expect(fits.length).toBeGreaterThan(0);
    expect(fits.every(Boolean)).toBe(true);
    expect(errors).toEqual([]);
  });
}

test("the Weighbook's row 1 leads down to the looks, and the section has no serious axe finding", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await routeLiveRpc(page, "weekend");
  await page.goto("/");
  const down = page.locator('[data-wb-row="rounds"] a[data-wb-down]');
  await expect(down).toHaveAttribute("href", "#looks");
  await expect(down).toHaveAccessibleName("Looks by day");
  await down.click();
  await expect(page).toHaveURL(/#looks$/);
  await expect(looks(page).getByRole("heading", { level: 2 })).toBeInViewport();
  const { violations } = await new AxeBuilder({ page }).include("#looks").analyze();
  expect(violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.id)).toEqual([]);
});
