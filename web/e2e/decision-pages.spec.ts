import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { DECISION_PAGES, decisionHeading, hashGroups } from "../content/decision-pages";
import { collectErrors, measureFit } from "./helpers";

// The page of each recorded Decision, /ledger/<n>: static HTML from the committed record, which reads nothing from Base
// and loads nothing from outside the site. Checked at a phone's width and a laptop's.

const agent = DECISION_PAGES.find((p) => p.claude !== null)!;
const owner = DECISION_PAGES.find((p) => p.sender === "owner, by hand")!;

for (const [width, height] of [
  [360, 780],
  [1440, 900],
] as const) {
  test.describe(`/ledger/<n> at ${width}px`, () => {
    test.use({ viewport: { width, height } });

    for (const p of [agent, owner]) {
      test(`Decision ${p.n} (${p.sender}) reads as recorded, fits the screen and passes axe`, async ({ page }) => {
        const errors = collectErrors(page);
        const outside: string[] = [];
        page.on("request", (r) => {
          const url = new URL(r.url());
          if (url.hostname !== "localhost") outside.push(url.host);
        });
        await page.goto(`/ledger/${p.n}`);
        await expect(page.getByRole("heading", { level: 1 })).toHaveText(decisionHeading(p));
        await expect(page.locator("[data-recorded]")).toContainText("This page does not read Base");
        await expect(page.locator("[data-sender-label]")).toHaveText(p.sender);
        await expect(page.getByText(`0x ${hashGroups(p.log.transactionHash).join(" ")}`)).toBeVisible();
        await expect(page.locator("[data-claude-reason]")).toHaveCount(p.claude ? 1 : 0);
        // Its own card, which the build drew.
        const og = await page.locator('meta[property="og:image"]').getAttribute("content");
        expect(new URL(og!).pathname).toBe(`/og/ledger/${p.n}.png`);
        const card = await page.request.get(`/og/ledger/${p.n}.png`);
        expect(card.ok()).toBe(true);
        expect(card.headers()["content-type"]).toContain("image/png");
        expect(await measureFit(page)).toEqual({ overflow: 0, clipped: [] });
        const { violations } = await new AxeBuilder({ page }).analyze();
        expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
        expect(outside).toEqual([]);
        expect(errors).toEqual([]);
      });
    }
  });
}
