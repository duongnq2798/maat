import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { collectErrors, measureFit } from "./helpers";

// Two complete windows are published, each with its own tablist: every locator is scoped to one window's section.
const firstWindow = (page: Page) => page.locator('[data-window][data-status="complete"]').first();
const tablist = (page: Page) => firstWindow(page).getByRole("tablist");
const tabs = (page: Page) => tablist(page).getByRole("tab");

async function open(page: Page) {
  await page.goto("/gap-index", { waitUntil: "networkidle" });
  await expect(firstWindow(page).locator('[data-token-tabs="tabs"]')).toHaveCount(1);
}

test("the tabs of a window switch with the mouse", async ({ page }) => {
  const errors = collectErrors(page);
  await open(page);
  const all = tabs(page);
  await expect(all.first()).toHaveText("NVDAc");
  await expect(all.first()).toHaveAttribute("aria-selected", "true");

  const googl = tablist(page).getByRole("tab", { name: "GOOGLc" });
  await googl.click();
  await expect(googl).toHaveAttribute("aria-selected", "true");
  await expect(all.first()).toHaveAttribute("aria-selected", "false");
  const panel = firstWindow(page).getByRole("tabpanel");
  await expect(panel).toHaveCount(1);
  await expect(panel).toBeVisible();
  await expect(panel).toHaveAttribute("aria-labelledby", (await googl.getAttribute("id"))!);
  expect(errors).toEqual([]);
});

test("the tabs of a window move with ArrowRight, End and Home", async ({ page }) => {
  await open(page);
  const all = tabs(page);
  const n = await all.count();
  expect(n).toBeGreaterThan(3);

  await all.first().focus();
  await page.keyboard.press("ArrowRight");
  await expect(all.nth(1)).toBeFocused();
  await expect(all.nth(1)).toHaveAttribute("aria-selected", "true");
  await expect(all.nth(1)).toHaveAttribute("tabindex", "0");
  await expect(all.first()).toHaveAttribute("tabindex", "-1");

  await page.keyboard.press("End");
  await expect(all.last()).toBeFocused();
  await expect(all.last()).toHaveAttribute("aria-selected", "true");

  await page.keyboard.press("Home");
  await expect(all.first()).toBeFocused();
  await expect(all.first()).toHaveAttribute("aria-selected", "true");
  await expect(firstWindow(page).getByRole("tabpanel")).toBeVisible();
});

// The page opens on its edition's largest gap (components/gap/LeadGap.tsx), above the list of what the index measures,
// so on a phone the chart is in the first screen rather than after the definitions.
test("at 390 x 844 the lead figure's chart is in the first screen, above the list of what the index measures", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  const plot = (await page.locator("figure[data-lead-gap] svg[role=img]").boundingBox())!;
  const list = (await page.locator("main p.lead + ul").boundingBox())!;
  expect(plot.height).toBeGreaterThan(100);
  expect(plot.y + plot.height).toBeLessThanOrEqual(844);
  expect(plot.y + plot.height).toBeLessThanOrEqual(list.y);
});

test("the lead figure's link opens its token's tab in its window, from a click and from the address bar", async ({ page }) => {
  await open(page);
  const link = page.locator("figure[data-lead-gap] figcaption a");
  const href = (await link.getAttribute("href"))!;
  const [, windowId, symbol] = /^#gap-panel-(\d{4}-\d{2}-\d{2})-(\w+)$/.exec(href)!;
  const section = page.locator(`section[data-window="${windowId}"]`);
  await expect(section.locator('[data-token-tabs="tabs"]')).toHaveCount(1);
  await link.click();
  const tab = section.getByRole("tab", { name: symbol! });
  await expect(tab).toHaveAttribute("aria-selected", "true");
  await expect(tab).toBeFocused();
  await expect(section.getByRole("tabpanel")).toHaveAttribute("id", href.slice(1));
  await expect(section.locator("h3").first()).toBeInViewport();

  // Again after another tab was chosen, with the hash unchanged since the first use, which fires no hashchange: by mouse,
  // then by keyboard.
  const other = section.getByRole("tab").filter({ hasNotText: symbol! }).first();
  for (const activate of [() => link.click(), () => link.focus().then(() => page.keyboard.press("Enter"))]) {
    await other.click();
    await expect(other).toHaveAttribute("aria-selected", "true");
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await activate();
    await expect(tab).toHaveAttribute("aria-selected", "true");
    await expect(tab).toBeFocused();
    await expect(section.locator("h3").first()).toBeInViewport();
  }

  await page.goto(`/gap-index${href}`, { waitUntil: "networkidle" });
  await expect(section.getByRole("tab", { name: symbol! })).toHaveAttribute("aria-selected", "true");
  await expect(section.getByRole("tabpanel")).toBeInViewport();
});

// Every line above the lead figure's plot keeps its line count in Geist and in the face the page shows before Geist
// arrives, so the value and the plot do not move when the font loads after the first paint (a layout shift).
for (const width of [360, 390, 440]) {
  test(`at ${width} px the lead figure's value and plot sit where they do with Geist before Geist loads`, async ({ browser }) => {
    const place = async (blockFonts: boolean) => {
      const context = await browser.newContext({ viewport: { width, height: 844 } });
      const page = await context.newPage();
      if (blockFonts) await page.route("**/*.woff2", (route) => route.abort());
      await page.goto("/gap-index", { waitUntil: "networkidle" });
      await page.evaluate(() => document.fonts.ready);
      const at = await page.evaluate(() => {
        const figure = document.querySelector("figure[data-lead-gap]")!;
        const top = figure.getBoundingClientRect().top;
        const y = (sel: string) => Math.round(figure.querySelector(sel)!.getBoundingClientRect().top - top);
        const geist = [...document.fonts].some((f) => f.family.replace(/["']/g, "") === "GeistSans" && f.status === "loaded");
        return { value: y("[data-gap-value]"), plot: y("svg[role=img]"), geist };
      });
      await context.close();
      return at;
    };
    const before = await place(true);
    const after = await place(false);
    expect(before.geist).toBe(false);
    expect(after.geist).toBe(true);
    expect(before.value).toBe(after.value);
    expect(before.plot).toBe(after.plot);
  });
}

test("the table view opens", async ({ page }) => {
  await open(page);
  const details = firstWindow(page).getByRole("tabpanel").locator("details").first();
  await expect(details).not.toHaveAttribute("open", "");
  await details.getByText("Table view").click();
  await expect(details).toHaveAttribute("open", "");
  await expect(details.getByRole("table")).toBeVisible();
  await expect(details.getByRole("columnheader").first()).toBeVisible();
});

// The site pages have no dark theme (only /docs does), so the page is checked in light.
test("axe finds nothing on /gap-index", async ({ page }) => {
  await page.goto("/gap-index", { waitUntil: "networkidle" });
  await expect(page.locator('[data-overflow="unmeasured"]')).toHaveCount(0);
  await firstWindow(page).getByRole("tabpanel").locator("details").first().getByText("Table view").click();
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.map((n) => n.target.join(" ")).slice(0, 5) }))).toEqual([]);
});

test("at 375 x 812 the page does not overflow sideways", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await open(page);
  const fit = await measureFit(page);
  expect(fit.overflow).toBeLessThanOrEqual(0);
  expect(fit.clipped).toEqual([]);
});

test("the page raises no console error and makes no request outside its own origin", async ({ page }) => {
  const errors = collectErrors(page);
  const foreign: string[] = [];
  await page.route("**/*", (route) => {
    const { hostname, protocol } = new URL(route.request().url());
    if (protocol === "data:" || protocol === "blob:" || hostname === "localhost" || hostname === "127.0.0.1") return route.continue();
    foreign.push(route.request().url());
    return route.abort();
  });
  await open(page);
  expect(foreign).toEqual([]);
  expect(errors).toEqual([]);
});

// Edition 0's windows are plain weekends and its edition counts no Decisions, so they show neither line, whatever
// later edition is published above them.
test("edition 0's weekends carry no closure note and no Decisions line", async ({ page }) => {
  await page.goto("/gap-index");
  const edition0 = page.locator('section[data-edition="0"]');
  await expect(edition0.locator("section[data-window]")).toHaveCount(3);
  await expect(edition0.locator("[data-window-note], [data-window-decisions]")).toHaveCount(0);
});

test("/now links the Weekend Gap Index from its method section", async ({ page }) => {
  await page.goto("/now");
  const link = page.locator("#method").getByRole("link", { name: "Weekend Gap Index" });
  await expect(link).toHaveAttribute("href", "/gap-index");
});
