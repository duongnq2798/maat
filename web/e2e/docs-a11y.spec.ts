import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

// The docs home and one page of each kind with the most varied markup: tables, steps, code, signatures, grouped cards.
// Then the pages of the health-factor scale and the multiplier flow, whose colours and cards no page above has.
// Then the reference data pages: the address table's group header rows and Basescan links, the deployments note (a table once a row has an address) and the fact tables.
// Then the static analysis page, a long page of wide four-column tables, and the fork evals and differential fuzz
// pages, whose tables come from the committed runs.
const PAGES = [
  "/docs",
  "/docs/concepts/nine-checks",
  "/docs/guides/run-the-tests",
  "/docs/reference/mandate-vault",
  "/docs/reference",
  "/docs/concepts/credit-and-health-factor",
  "/docs/concepts/splits-and-multiplier",
  "/docs/reference/base-addresses",
  "/docs/reference/default-parameters",
  "/docs/security/static-analysis",
  "/docs/security/fork-evals",
  "/docs/security/differential-fuzz",
] as const;

// At a phone's width the docs header and the "On this page" bar sit over the page, at a desktop's the sidebar and the
// table of contents beside it: each width has landmarks the other hides. Every impact counts, minor ones too.
for (const theme of ["light", "dark"] as const) {
  for (const width of [390, 1440] as const) {
    for (const path of PAGES) {
      test(`${path} in ${theme} at ${width} px has no axe violations`, async ({ page }) => {
        await page.setViewportSize({ width, height: width < 768 ? 844 : 900 });
        // next-themes reads the stored choice before first paint, the same as a returning reader.
        await page.addInitScript((t) => localStorage.setItem("theme", t), theme);
        await page.goto(path, { waitUntil: "networkidle" });
        await expect(page.locator("html")).toHaveClass(theme === "dark" ? /\bdark\b/ : /^(?!.*\bdark\b)/);
        // Hydrated: each block that scrolls sideways has measured itself, so it is a tab stop only if it scrolls.
        await expect(page.locator('[data-overflow="unmeasured"]')).toHaveCount(0);
        const { violations } = await new AxeBuilder({ page }).analyze();
        const found = violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.map((n) => n.target.join(" ")).slice(0, 5) }));
        expect(found).toEqual([]);
      });
    }
  }
}

// One banner, the docs header: the phone's "On this page" bar is navigation, named as the desktop's table of contents
// is, and each code block's scroll area has a name of its own. The bar's <nav> draws no box (display: contents), so
// what is seen is its button; from xl the <nav> is gone and the desktop's table of contents is the one landmark.
test("a docs page has one banner, its tables of contents are navigation, and its code blocks are named apart", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/docs/guides/run-the-tests", { waitUntil: "networkidle" });
  await expect(page.getByRole("banner")).toHaveCount(1);
  await expect(page.getByRole("banner")).toHaveAttribute("id", "nd-subnav");
  const bar = page.getByRole("navigation", { name: "On this page" }).getByRole("button");
  await expect(bar).toBeVisible();
  // The bar keeps its 40 px row in the docs grid, so the page starts under it, not behind it.
  const [barBox, pageBox] = [await bar.boundingBox(), await page.locator("#nd-page").boundingBox()];
  expect(barBox!.height).toBe(40);
  expect(pageBox!.y).toBeGreaterThanOrEqual(barBox!.y + barBox!.height);
  const names = await page.locator("figure [role=region]").evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
  expect(names.length).toBeGreaterThan(1);
  expect(new Set(names).size).toBe(names.length);
  expect(names[0]).toBe(`Code block 1 of ${names.length}`);
  await page.setViewportSize({ width: 1440, height: 900 });
  const toc = page.getByRole("navigation", { name: "On this page" });
  await expect(toc).toHaveCount(1);
  await expect(toc).toHaveAttribute("id", "nd-toc");
  await expect(toc).toBeVisible();
});
