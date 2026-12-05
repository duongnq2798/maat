import { expect, test } from "@playwright/test";
import { SITE } from "../lib/site";
import { collectErrors, expectTapTargets, measureFit } from "./helpers";

// The bar over the landing's nav (components/sections/AnnouncementBar.tsx) left the landing with the paper redesign
// (PLAN section 2 and the inventory's AnnouncementBar row): each of its three facts has a home on the first screen or
// in the footer. "Live on Base mainnet" is the stage's evidence chip, "Unaudited · small treasury on purpose" is the
// hero's fine print, and "Follow the build" is the footer's link to the build's X account.
for (const width of [360, 390, 768, 1440]) {
  test(`at ${width} px the landing has no announcement bar, and each of its facts is on the page`, async ({ page }) => {
    const errors = collectErrors(page);
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    await page.evaluate(() => document.fonts.ready);
    await expect(page.locator("[data-announcement-bar]")).toHaveCount(0);

    // Live on Base: the stage's chip, on the first screen.
    const chip = page.locator("#top [data-stage-chip]");
    await expect(chip).toBeVisible();
    await expect(chip).toContainText("Real");
    expect((await chip.boundingBox())!.y).toBeLessThan(900);
    // Unaudited, small on purpose: the fine print, whose second sentence a phone drops for the first's sake.
    const fine = page.locator("#top [data-fine]");
    await expect(fine).toBeVisible();
    await expect(fine).toContainText(SITE.footerLine);
    if (width >= 640) await expect(fine).toContainText("Unaudited, small on purpose.");
    // Follow the build: the footer's link to the X account.
    const follow = page.locator("footer").locator(`a[href="${SITE.xUrl}"]`).first();
    await expect(follow).toBeAttached();
    await follow.scrollIntoViewIfNeeded();
    await expectTapTargets([follow]);

    expect((await measureFit(page)).overflow).toBeLessThanOrEqual(0);
    expect(errors).toEqual([]);
  });
}
