import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { STARTER_BRIEFS } from "../content/ask-dare";
import { collectErrors, expectTapTargets } from "./helpers";

// 06 #ask, the landing's last section (paper redesign, PLAN section 2 and PR 7), and the paper footer under it: centred,
// so no column stands half empty; the starter briefs and both CTAs are 44 px targets; the limits strip reads in four
// cells from 961 px and two rows of two below; nothing scrolls sideways; and axe finds nothing serious.

for (const [width, height] of [
  [360, 780],
  [390, 844],
  [768, 1024],
  [1440, 900],
  [1920, 1080],
] as const) {
  test(`at ${width} px 06 #ask is centred, its links are 44 px targets, and its limits read in ${width >= 961 ? "one row" : "two rows"}`, async ({ page }) => {
    const errors = collectErrors(page);
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await page.evaluate(() => document.fonts.ready);
    const turn = page.locator("#ask");
    await turn.scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    const briefs = turn.getByRole("list", { name: "Starter briefs on /ask" }).getByRole("link");
    await expect(briefs).toHaveText([...STARTER_BRIEFS]);
    await expectTapTargets([...(await briefs.all()), ...(await turn.locator("[data-turn-cta]").all())]);
    const m = await turn.evaluate((root) => {
      const frame = root.getBoundingClientRect();
      const h2 = root.querySelector("h2")!.getBoundingClientRect();
      const cells = [...root.querySelectorAll("[data-turn-limits] dl > div")].map((d) => d.getBoundingClientRect());
      return {
        // The H2's centre against the section's content box.
        offCentre: Math.abs(h2.left + h2.width / 2 - (frame.left + frame.width / 2)),
        rows: new Set(cells.map((c) => Math.round(c.top))).size,
      };
    });
    expect(m.offCentre).toBeLessThanOrEqual(2);
    expect(m.rows).toBe(width >= 961 ? 1 : 2);
    await expectTapTargets(await page.locator("footer").getByRole("list", { name: "Project links" }).getByRole("link").all());
    expect(errors).toEqual([]);
  });
}

test("06 #ask and the footer have no serious axe finding, and the simulator link opens /try", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const { violations } = await new AxeBuilder({ page }).include("#ask").include("footer").analyze();
  expect(violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.id)).toEqual([]);
  await page.locator("#ask").getByRole("link", { name: "No wallet? Try the simulator" }).click();
  await expect(page).toHaveURL(/\/try$/);
  await expect(page.getByRole("heading", { level: 1, name: "Try to make it say no." })).toBeVisible();
});
