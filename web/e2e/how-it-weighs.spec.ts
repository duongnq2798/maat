import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { CHECK_WORD, HOW_TRADES } from "../content/how-it-weighs";
import { RULE_CELLS } from "../content/rulebook";
import { HW_LAMP, HW_TICK_MS } from "../lib/motion/check-bar";
import { collectErrors, measureFit } from "./helpers";

// 04 #how, how the vault weighs one trade (paper redesign, PLAN PR 5): the two worked trades switch with CSS alone,
// with Claude's words for the one on show; the lamps show their final frame with no script and under reduced motion;
// with motion they light once, a lamp every 160 ms, the refusal ending on its fourth lamp at 720 ms and the yes on its
// ninth at 1,520 ms. Under both, "The mandate, check by check": eight cells.

const how = (page: Page) => page.locator("#how figure[data-hw]");
const panel = (page: Page, i: number) => how(page).locator(`[data-hw-panel="${i}"]`);
const quote = (page: Page, i: number) => page.locator(`#how [data-hw-quote="${i}"]`);
const pick = (page: Page, i: number) => how(page).locator("label.hw-opt").nth(i);

/** Each lamp's dot opacity on the list on show, in check order; a check that never ran has no dot and reads 0. */
const litOf = (page: Page) =>
  page.evaluate(() => {
    const list = [...document.querySelectorAll<HTMLElement>("#how .hw-checks")].find((l) => l.getClientRects().length > 0)!;
    return [...list.children].map((li) => {
      const dot = li.querySelector("[data-lamp-dot]");
      return dot ? Number(getComputedStyle(dot).opacity) : 0;
    });
  });
/** The end time of each animation running on the list on show's lamps, in ms. */
const running = (page: Page) =>
  page.evaluate(() => {
    const list = [...document.querySelectorAll<HTMLElement>("#how .hw-checks")].find((l) => l.getClientRects().length > 0)!;
    return [...list.querySelectorAll("[data-lamp-dot]")].flatMap((d) => d.getAnimations().map((a) => Number(a.effect!.getComputedTiming().endTime)));
  });
const scrollToChecks = (page: Page) =>
  page.evaluate(() => document.querySelector("#how .hw-checks")!.scrollIntoView({ block: "center", behavior: "instant" }));

const [no, yes] = HOW_TRADES;
const FINAL_NO = no.checks.map((c) => (c.state === "skip" ? 0 : 1));
/** The end of each lamp's light: lamp i starts i ticks in and lasts one lamp's duration. */
const ends = (n: number) => Array.from({ length: n }, (_, i) => HW_TICK_MS * i + HW_LAMP.duration);

test.describe("with no script", () => {
  test.use({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });

  test("the toggle switches the trade and Claude's words with CSS alone, and each list shows its final frame", async ({ page }) => {
    await page.goto("/");
    await expect(panel(page, 0)).toBeVisible();
    await expect(panel(page, 1)).toBeHidden();
    await expect(quote(page, 0)).toBeVisible();
    await expect(quote(page, 1)).toBeHidden();
    await expect(how(page).getByRole("radio", { name: no.pick })).toBeChecked();
    expect(await litOf(page)).toEqual(FINAL_NO);
    await expect(panel(page, 0).locator("li").nth(3)).toHaveText(`04${no.checks[3]!.label}: ${CHECK_WORD.fail}`);
    await expect(panel(page, 0).locator("li").nth(4)).toHaveText(`05${no.checks[4]!.label}: ${CHECK_WORD.skip}`);
    await pick(page, 1).click();
    await expect(how(page).getByRole("radio", { name: yes.pick })).toBeChecked();
    await expect(panel(page, 0)).toBeHidden();
    await expect(panel(page, 1)).toBeVisible();
    await expect(quote(page, 0)).toBeHidden();
    await expect(quote(page, 1)).toBeVisible();
    await expect(quote(page, 1).locator("blockquote")).toHaveText(`“${yes.quote.text}”`);
    expect(await litOf(page)).toEqual(Array(9).fill(1));
    await expect(panel(page, 1).locator("[data-hw-note]")).toHaveText(new RegExp(`^${yes.note}`));
    await pick(page, 0).click();
    await expect(panel(page, 0)).toBeVisible();
    await expect(panel(page, 0).locator("[data-hw-note]")).toHaveText(new RegExp(`^${no.note}`));
  });

  test("the mandate's eight cells are in the page, each limit tagged with the check that enforces it", async ({ page }) => {
    await page.goto("/");
    const cells = page.locator("#how [data-rule-cells] > div");
    await expect(cells).toHaveCount(RULE_CELLS.length);
    for (const [i, c] of RULE_CELLS.entries()) {
      await expect(cells.nth(i).locator("dd")).toHaveText(c.value);
      // The words read whole, their value written in (check 09 once read "past this of the vault").
      await expect(cells.nth(i).locator("dt")).toContainText(c.text);
      await expect(cells.nth(i).locator(".hw-rc")).toHaveText(c.check === null ? "The rulebook" : `Check ${String(c.check).padStart(2, "0")}`);
    }
  });
});

test.describe("at 1440 x 900", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("the lamps below the screen wait dark, light once when seen, and light again for the other trade", async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto("/");
    await expect(how(page)).toHaveAttribute("data-hw-armed", "");
    expect(await litOf(page)).toEqual(Array(9).fill(0));
    await scrollToChecks(page);
    await expect(how(page)).toHaveAttribute("data-seen", "");
    await expect(how(page)).not.toHaveAttribute("data-hw-armed");
    // Four lamps a tick apart, ending on the failing check.
    expect(await running(page)).toEqual(ends(4));
    await expect.poll(() => running(page), { timeout: 2_200 }).toEqual([]);
    expect(await litOf(page)).toEqual(FINAL_NO);
    await pick(page, 1).click();
    expect(await running(page)).toEqual(ends(9));
    await expect.poll(() => running(page), { timeout: 3_000 }).toEqual([]);
    expect(await litOf(page)).toEqual(Array(9).fill(1));
    expect(errors).toEqual([]);
  });

  test("under reduced motion nothing is armed and nothing moves: the final frame, at once", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    await expect(how(page)).not.toHaveAttribute("data-hw-armed");
    await scrollToChecks(page);
    expect(await running(page)).toEqual([]);
    expect(await litOf(page)).toEqual(FINAL_NO);
    await pick(page, 1).click();
    expect(await running(page)).toEqual([]);
    expect(await litOf(page)).toEqual(Array(9).fill(1));
  });

  test("Claude's words end with the checks' column (no white gap under the shorter column)", async ({ page }) => {
    await page.goto("/");
    await page.evaluate(() => document.fonts.ready);
    for (const i of [0, 1]) {
      await pick(page, i).click();
      // The click can bring the quote into view for the first time: its one-shot reveal (an 18 px rise over 720 ms)
      // is then in flight, so the gap is read once it has landed.
      const gap = () =>
        page.evaluate((k) => {
          const q = document.querySelector(`#how [data-hw-quote="${k}"]`)!.getBoundingClientRect();
          const f = document.querySelector("#how figure[data-hw]")!.getBoundingClientRect();
          return Math.abs(q.bottom - f.bottom);
        }, i);
      await expect.poll(gap, { timeout: 2_000 }).toBeLessThanOrEqual(2);
    }
  });
});

// The figure box always stretches to the text column, so the test above cannot see a white band inside it: this one
// measures what is drawn, the shown trade's note under the lamps against the foot of Claude's words, for both picks.
for (const [width, height] of [
  [1024, 768],
  [1280, 800],
  [1440, 900],
  [1920, 1080],
] as const) {
  test(`at ${width}: the checks' note ends level with Claude's words for both trades`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width, height });
    await page.goto("/");
    await page.evaluate(() => document.fonts.ready);
    for (const i of [0, 1]) {
      await pick(page, i).click();
      const gap = await page.evaluate((k) => {
        const q = document.querySelector(`#how [data-hw-quote="${k}"]`)!.getBoundingClientRect();
        const n = document.querySelector(`#how [data-hw-panel="${k}"] [data-hw-note]`)!.getBoundingClientRect();
        return Math.round(q.bottom - n.bottom);
      }, i);
      expect(Math.abs(gap), `trade ${i}: the note ends ${gap} px above Claude's words`).toBeLessThanOrEqual(24);
    }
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
    await page.goto("/");
    await page.evaluate(() => document.fonts.ready);
    await scrollToChecks(page);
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
