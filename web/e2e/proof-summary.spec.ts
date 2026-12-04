import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { RPC_HOSTS } from "./fake-rpc";

/**
 * /proof's plain summary (story plan of 2026-12-03, P1-6): three cards between the lead and the counts. They need no
 * read of Base, so every RPC is refused here. From lg the cards stand in one row and end together (the owner's rule:
 * no column ends short); below it they stack in the column's full width. No width scrolls sideways, down to 320 px.
 */
test.beforeEach(async ({ page }) => {
  await page.route((url) => RPC_HOSTS.includes(url.host), (route) => route.abort());
});

for (const [width, height] of [
  [320, 700],
  [390, 844],
  [768, 1024],
  [1440, 900],
] as const) {
  test(`the summary's cards line up at ${width} px, with no sideways scroll`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/proof");
    const cards = await page.locator("[data-proof-summary-line]").evaluateAll((els) =>
      els.map((e) => {
        const r = e.getBoundingClientRect();
        return { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), width: Math.round(r.width) };
      }),
    );
    expect(cards).toHaveLength(3);
    if (width >= 1024) {
      // One row: the same top and the same bottom, side by side.
      expect(new Set(cards.map((c) => c.top)).size).toBe(1);
      expect(new Set(cards.map((c) => c.bottom)).size).toBe(1);
      expect(cards[0]!.left).toBeLessThan(cards[1]!.left);
      expect(cards[1]!.left).toBeLessThan(cards[2]!.left);
    } else {
      // Stacked, in one column of one width.
      expect(new Set(cards.map((c) => c.left)).size).toBe(1);
      expect(new Set(cards.map((c) => c.width)).size).toBe(1);
      expect(cards[0]!.bottom).toBeLessThanOrEqual(cards[1]!.top);
      expect(cards[1]!.bottom).toBeLessThanOrEqual(cards[2]!.top);
    }
    const sideways = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(sideways).toBe(0);
  });
}

test("the summary passes axe in both colour schemes", async ({ page }) => {
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await page.goto("/proof");
    const { violations } = await new AxeBuilder({ page }).include("[data-proof-summary]").analyze();
    expect(violations.map((v) => `${colorScheme} ${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  }
});
