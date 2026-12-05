import { expect, test } from "@playwright/test";
import skill from "../content/generated/skill.json" with { type: "json" };
import { routeLiveRpc } from "./fake-live-rpc";
import { collectErrors, measureFit } from "./helpers";

// The builders' section, "Ask the vault before you trade", and the /skill.md file it links. Since the paper redesign
// (PLAN section 3 and PR 7) it is the docs' agent checklist's own section, and the landing's old #agents anchor leads
// there. e2e/fake-live-rpc.ts answers any read of Base, so no test here touches the network.
test.beforeEach(async ({ page }) => {
  await routeLiveRpc(page, "weekend");
});

for (const { width, height } of [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
]) {
  test(`at ${width}x${height} the landing's old #agents leads to the builders' section on the docs, which fits and links /skill.md`, async ({ page }) => {
    const errors = collectErrors(page);
    await page.setViewportSize({ width, height });
    await page.goto("/#agents");
    await expect(page).toHaveURL(/\/docs\/concepts\/agent-checklist#ask-the-vault-before-you-trade$/);
    await page.evaluate(() => document.fonts.ready);

    const heading = page.getByRole("heading", { level: 2, name: "Ask the vault before you trade" });
    await expect(heading).toBeVisible();
    for (const command of ["node scripts/check.mjs market", "node scripts/check.mjs preview --action BUY --token NVDAc --amount 5"]) {
      await expect(page.locator("main code", { hasText: command }).first()).toBeVisible();
    }

    // Nothing on the page is wider than the screen.
    const fit = await measureFit(page);
    expect(fit.overflow).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `test-results/screens/agent-builders-${width}.png`, fullPage: false, animations: "disabled" });

    // The link leads to a file the export serves (a browser may show a .md file or save it, so the test fetches it).
    const href = await page.locator("main").getByRole("link", { name: "/skill.md" }).last().getAttribute("href");
    expect(href).toBe("/skill.md");
    expect((await page.request.get(href!)).ok()).toBe(true);
    expect(errors).toEqual([]);
  });
}

test("/skill.md serves the skill's SKILL.md as Markdown", async ({ request }) => {
  const res = await request.get("/skill.md");
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toMatch(/^text\/markdown/);
  expect(await res.text()).toBe(skill.text);
});
