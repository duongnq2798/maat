import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { CAP_BAR, RULE_LINES } from "../content/rulebook";
import { routeLiveRpc } from "./fake-live-rpc";
import { collectErrors } from "./helpers";

// The rulebook (Night Hall amendment 1, section 4 L12; chart C5 of section 5), on /docs/concepts/mandate#rulebook since
// the paper redesign (PLAN PR 5): every rule line on one card, the chart's labels never overlapping, the marks inside
// the bar's width, the page never scrolling sideways, and, from lg, the chart's card and the record band ending together
// (owner rule: no white gaps). Below lg the cards stack in one column.

const PATH = "/docs/concepts/mandate";
const rulebook = (page: Page) => page.locator("#rulebook-card");

const measure = (page: Page) =>
  page.evaluate(() => {
    const root = document.querySelector("#rulebook-card")!;
    const box = (el: Element) => el.getBoundingClientRect();
    const fig = root.querySelector("figure[data-cap-bar]")!;
    const labels = [...fig.querySelectorAll("[data-cap-axis], [data-cap-key] > li")].map((el) => {
      const r = box(el);
      return { text: el.textContent ?? "", left: r.left, right: r.right, top: r.top, bottom: r.bottom };
    });
    const bar = box(fig.querySelector("svg")!);
    const marks = [...fig.querySelectorAll("[data-cap-mark]")].map((el) => ({ mark: el.getAttribute("data-cap-mark"), ...JSON.parse(JSON.stringify(box(el))) }));
    const card = box(root.querySelector("[data-cap-card]")!);
    const band = box(root.querySelector("[data-record-band]")!);
    return { labels, bar: { left: bar.left, right: bar.right }, marks, card: { top: card.top, bottom: card.bottom }, band: { bottom: band.bottom } };
  });

const overlap = (a: { left: number; right: number; top: number; bottom: number }, b: typeof a) =>
  a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;

for (const [width, height] of [
  [320, 700],
  [360, 780],
  [390, 844],
  [768, 1024],
  [1024, 800],
  [1280, 800],
  [1440, 900],
] as const) {
  test(`at ${width} px the rulebook holds every line, its chart's labels stay apart and its columns end together`, async ({ page }) => {
    const errors = collectErrors(page);
    await page.setViewportSize({ width, height });
    await routeLiveRpc(page, "weekend");
    await page.goto(PATH);
    await rulebook(page).scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await expect(rulebook(page).locator("[data-rules] > li:not([data-lending-line])")).toHaveCount(RULE_LINES.length);
    const m = await measure(page);
    for (let i = 0; i < m.labels.length; i++)
      for (let j = i + 1; j < m.labels.length; j++) expect(overlap(m.labels[i]!, m.labels[j]!), `${m.labels[i]!.text} / ${m.labels[j]!.text}`).toBe(false);
    for (const mk of m.marks) {
      const mid = (mk.left + mk.right) / 2;
      expect(mid, mk.mark).toBeGreaterThanOrEqual(m.bar.left);
      expect(mid, mk.mark).toBeLessThanOrEqual(m.bar.right);
    }
    // The wall stands right of the plan and Apple's ring right of the wall, in the bar's own scale.
    const at = (k: string) => m.marks.find((x: { mark: string }) => x.mark === k)!;
    const mid = (r: { left: number; right: number }) => (r.left + r.right) / 2;
    const scale = (pct: number) => m.bar.left + ((m.bar.right - m.bar.left) * pct) / CAP_BAR.max;
    expect(Math.abs(mid(at("plan")) - scale(CAP_BAR.planPct))).toBeLessThanOrEqual(1);
    expect(Math.abs(mid(at("limit")) - scale(CAP_BAR.capPct))).toBeLessThanOrEqual(1);
    expect(Math.abs(mid(at("apple")) - scale(CAP_BAR.apple.pct))).toBeLessThanOrEqual(1);
    if (width >= 1024) expect(Math.abs(m.card.bottom - m.band.bottom)).toBeLessThanOrEqual(1);
    expect(errors).toEqual([]);
  });
}

test("the rulebook's numbers are in the page without JavaScript, and the section has no serious axe finding", async ({ browser }) => {
  const off = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
  const still = await off.newPage();
  await still.goto(PATH);
  await expect(rulebook(still).locator("figcaption")).toHaveText(
    `The agent aims for ${CAP_BAR.planPct}% per stock. The vault refuses any buy that would take a stock past ${CAP_BAR.capPct}%.`,
  );
  await expect(rulebook(still).locator("[data-rules] > li").first()).toHaveText(new RegExp(`^${RULE_LINES[0]!.text}`));
  await off.close();

  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await routeLiveRpc(page, "weekend");
  await page.goto(PATH);
  await rulebook(page).scrollIntoViewIfNeeded();
  const { violations } = await new AxeBuilder({ page }).include("#rulebook-card").analyze();
  expect(violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.id)).toEqual([]);
  await ctx.close();
});
