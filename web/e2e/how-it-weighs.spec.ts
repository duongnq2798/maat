import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { HOW_TRADES } from "../content/how-it-weighs";
import { routeLiveRpc } from "./fake-live-rpc";
import { collectErrors, measureFit } from "./helpers";

// How the vault weighs one trade (Night Hall amendment 1, section 4 L5; chart C6b and its motion, sections 5 and 6):
// the two worked trades switch with CSS alone, the check bar shows its final frame with no script and under reduced
// motion, and with motion it lights once, a segment every 160 ms, ending at 640 ms for the refusal and 1,440 ms for
// the yes.

const how = (page: Page) => page.locator("#how figure[data-hw]");
const panel = (page: Page, i: number) => how(page).locator(`[data-hw-panel="${i}"]`);
const pick = (page: Page, i: number) => how(page).locator("label.hw-opt").nth(i);

/** Each segment's lit layer opacity on the bar on show, as numbers. */
const litOf = (page: Page) =>
  page.evaluate(() => {
    const bar = [...document.querySelectorAll<HTMLElement>("#how [data-hw-bar]")].find((b) => b.getClientRects().length > 0)!;
    return [...bar.children].map((s) => Number(getComputedStyle(s, "::after").opacity));
  });
/** The end time of each animation running on the bar on show, in ms. */
const running = (page: Page) =>
  page.evaluate(() => {
    const bar = [...document.querySelectorAll<HTMLElement>("#how [data-hw-bar]")].find((b) => b.getClientRects().length > 0)!;
    return bar.getAnimations().map((a) => Number(a.effect!.getComputedTiming().endTime));
  });
const scrollToBar = (page: Page) =>
  page.evaluate(() => document.querySelector("#how [data-hw-bar]")!.scrollIntoView({ block: "center", behavior: "instant" }));

const [no, yes] = HOW_TRADES;
const FINAL_NO = no.checks.map((c) => (c.state === "skip" ? 0 : 1));

test.describe("with no script", () => {
  test.use({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });

  test("the toggle switches the trade with CSS alone, and each bar shows its final frame", async ({ page }) => {
    await page.goto("/");
    await expect(panel(page, 0)).toBeVisible();
    await expect(panel(page, 1)).toBeHidden();
    await expect(how(page).getByRole("radio", { name: no.pick })).toBeChecked();
    // A skipped segment has no lit layer: it is a dashed outline.
    expect((await litOf(page)).map((o, i) => (no.checks[i]!.state === "skip" ? 0 : o))).toEqual(FINAL_NO);
    await expect(panel(page, 0).locator("li").nth(3)).toHaveText("4NYSE is open: no");
    await pick(page, 1).click();
    await expect(how(page).getByRole("radio", { name: yes.pick })).toBeChecked();
    await expect(panel(page, 0)).toBeHidden();
    await expect(panel(page, 1)).toBeVisible();
    expect(await litOf(page)).toEqual(Array(9).fill(1));
    await expect(how(page).locator("[data-hw-note]")).toBeHidden();
    await pick(page, 0).click();
    await expect(panel(page, 0)).toBeVisible();
    await expect(how(page).locator("[data-hw-note]")).toBeVisible();
  });
});

test.describe("at 1440 x 900", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("the bar below the screen waits dark, lights once when seen, and lights again for the other trade", async ({ page }) => {
    const errors = collectErrors(page);
    await routeLiveRpc(page, "weekend");
    await page.goto("/");
    await expect(how(page)).toHaveAttribute("data-armed", "");
    expect(await litOf(page)).toEqual(Array(9).fill(0));
    await scrollToBar(page);
    await expect(how(page)).toHaveAttribute("data-seen", "");
    await expect(how(page)).not.toHaveAttribute("data-armed");
    // One WAAPI call: four segments a tick apart, ending on the failing check at 640 ms.
    expect(await running(page)).toEqual([640]);
    await expect.poll(() => running(page), { timeout: 2_200 }).toEqual([]);
    expect((await litOf(page)).map((o, i) => (no.checks[i]!.state === "skip" ? 0 : o))).toEqual(FINAL_NO);
    await pick(page, 1).click();
    expect(await running(page)).toEqual([1440]);
    await expect.poll(() => running(page), { timeout: 2_200 }).toEqual([]);
    expect(await litOf(page)).toEqual(Array(9).fill(1));
    expect(errors).toEqual([]);
  });

  test("under reduced motion nothing is armed and nothing moves: the final frame, at once", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await routeLiveRpc(page, "weekend");
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    await expect(how(page)).not.toHaveAttribute("data-armed");
    await scrollToBar(page);
    expect(await running(page)).toEqual([]);
    expect((await litOf(page)).map((o, i) => (no.checks[i]!.state === "skip" ? 0 : o))).toEqual(FINAL_NO);
    await pick(page, 1).click();
    expect(await running(page)).toEqual([]);
    expect(await litOf(page)).toEqual(Array(9).fill(1));
  });

  test("from xl each check stands under its own segment", async ({ page }) => {
    await page.goto("/");
    await scrollToBar(page);
    const columns = await page.evaluate(() => {
      const p = document.querySelector("#how [data-hw-panel='0']")!;
      const segs = [...p.querySelectorAll("[data-hw-bar] > span")].map((s) => Math.round(s.getBoundingClientRect().left));
      const items = [...p.querySelectorAll("ol > li")].map((li) => Math.round(li.getBoundingClientRect().left));
      return { segs, items };
    });
    expect(columns.items).toEqual(columns.segs);
  });
});

// Where the checks stand side by side (from md), a label that wraps must not push its answer below its neighbours':
// every answer in one row of the grid sits on the same line, so "yes" and "not reached" read across like a table row.
for (const width of [768, 1024, 1440] as const) {
  test(`at ${width} px the answers of the checks in one row share a line`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    await page.evaluate(() => document.fonts.ready);
    const rows = await page.evaluate(() => {
      const items = [...document.querySelectorAll<HTMLElement>("#how [data-hw-panel='0'] ol > li")];
      const byRow = new Map<number, number[]>();
      for (const li of items) {
        const top = Math.round(li.getBoundingClientRect().top);
        const st = Math.round(li.querySelector(".hw-st")!.getBoundingClientRect().bottom);
        byRow.set(top, [...(byRow.get(top) ?? []), st]);
      }
      return [...byRow.values()];
    });
    expect(rows.length).toBeGreaterThan(0);
    for (const bottoms of rows) expect(new Set(bottoms).size).toBe(1);
  });
}

for (const [width, height] of [
  [320, 700],
  [390, 844],
  [1440, 900],
] as const) {
  test(`at ${width} px How it works fits, keeps 44 px targets and passes axe in both trades`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await routeLiveRpc(page, "weekend");
    await page.goto("/");
    await page.evaluate(() => document.fonts.ready);
    await scrollToBar(page);
    for (const i of [0, 1]) {
      await pick(page, i).click();
      await expect(panel(page, i)).toBeVisible();
      expect(await measureFit(page)).toEqual({ overflow: 0, clipped: [] });
      for (const box of await how(page).locator("label.hw-opt").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height)))
        expect(box).toBeGreaterThanOrEqual(44);
      const { violations } = await new AxeBuilder({ page }).include("#how").analyze();
      expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
    }
  });
}

test("the raw record link lands on the Decision's decoded event", async ({ page }) => {
  await page.goto("/");
  const href = await panel(page, 0).getByRole("link", { name: "See the raw record" }).getAttribute("href");
  expect(href).toBe(`/ledger/${no.n}#check-it-yourself`);
  await page.goto(href!);
  await expect(page.getByRole("heading", { level: 2, name: "Check it yourself" })).toBeVisible();
  await expect(page.locator("[data-decoded]")).toContainText("MARKET_CLOSED // Market closed");
  await expect(page.getByRole("region", { name: "Decision event in Solidity" })).toBeVisible();
});
