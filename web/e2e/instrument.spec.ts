import AxeBuilder from "@axe-core/playwright";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { FACTS } from "../content/facts";
import { ASK_CTA, FILM_CTA } from "../content/hero";
import { REFRESH_MS } from "../lib/live/freshness";
import { LIVE_RPCS } from "../lib/live/rpc";
import { fixtureResults, routeLiveRpc, SESSION_TS, twapOf, WEEKEND_TS, withFeed } from "./fake-live-rpc";
import { collectErrors, expectTapTargets, measureFit } from "./helpers";

// The landing's first viewport and the hero instrument end to end (spec 2026-11-23 sections 6.2, 11 and 13), against
// the fake RPC of e2e/fake-live-rpc.ts. Each landing test sets the browser's clock 5 s after the weekend block, so the
// reading is LIVE. The clock then runs on in real time, unless a test moves it with runFor.

const strip = (page: Page) => page.locator("#top [data-live-strip]");
const bottom = (l: Locator) => l.evaluate((el) => el.getBoundingClientRect().bottom);

async function liveWeekend(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await page.clock.install({ time: (WEEKEND_TS + 5) * 1000 });
  const rpc = await routeLiveRpc(page, "weekend");
  await page.goto("/");
  await expect(strip(page)).toHaveAttribute("data-live-strip", "live");
  await page.evaluate(() => document.fonts.ready);
  return rpc;
}

/** Puts `selector` at the top (or the bottom) of the screen at once, past the page's smooth scrolling. */
const scrollTo = (page: Page, selector: string, block: ScrollLogicalPosition = "start") =>
  page.evaluate(({ s, b }) => document.querySelector(s)!.scrollIntoView({ block: b, behavior: "instant" }), {
    s: selector,
    b: block,
  });

test("at 1440x900 the H1, the definition, the three steps, both CTAs, the live Readout, its block and its verdict line are in the first screen", async ({
  page,
}) => {
  await liveWeekend(page, 1440, 900);
  const s = strip(page);
  await expect(s.locator("[data-digits].readout-figure")).toHaveText("60,013,066");
  const parts: [string, Locator][] = [
    ["H1", page.getByRole("heading", { level: 1 })],
    ["definition", page.locator("#top [data-hero-definition]")],
    ["audience", page.locator("#top [data-hero-audience]")],
    ["steps", page.locator("#top [data-hero-steps]")],
    ["Readout", s],
    ["block", s.getByRole("link", { name: "Base block 60,013,066" })],
    ["verdict line", s.locator("[data-verdict-line]")],
  ];
  const ctas = await page.locator("[data-hero-cta]").all();
  expect(ctas).toHaveLength(2);
  for (const cta of ctas) parts.push([`CTA ${await cta.textContent()}`, cta]);
  // Soft, so a miss reports every part's bottom edge, which Step 3's fallback reads.
  for (const [name, l] of parts) expect.soft(await bottom(l), name).toBeLessThanOrEqual(900);
});

// Spec 2026-11-30 (landing "brief the agent first", redesign item H3): a phone's first screen says how to start. The
// H1, what Maat is, who it is for and the CTA row, "Brief the agent" then the film, end inside the first screen at
// 390x844 and at 360x780, above the live strip; so does the strip's Balance, which the Weighing (WOW plan V1, merged
// as #147) draws at every width. The three steps follow the strip.
const PHONES = [
  { width: 390, height: 844 },
  { width: 360, height: 780 },
] as const;
for (const vp of PHONES) {
  test(`at ${vp.width}x${vp.height} the H1, the definition, the audience, the CTA row and the strip's Balance are in the first screen`, async ({
    page,
  }) => {
    await liveWeekend(page, vp.width, vp.height);
    const ctas = page.locator("#top [data-hero-cta]");
    await expect(ctas).toHaveCount(2);
    for (const [i, cta] of [ASK_CTA, FILM_CTA].entries()) {
      await expect(ctas.nth(i)).toHaveAccessibleName(cta.label);
      await expect(ctas.nth(i)).toHaveAttribute("href", cta.href);
    }
    const row = page.locator("#top div:has(> [data-hero-cta])");
    const parts: [string, Locator][] = [
      ["H1", page.getByRole("heading", { level: 1 })],
      // Spec 2026-11-27 section 1: a phone reader learns what Maat is before scrolling.
      ["definition", page.locator("#top [data-hero-definition]")],
      // Cold read of 2026-11-28, gap 1: and who it is for.
      ["audience", page.locator("#top [data-hero-audience]")],
      ["CTA row", row],
    ];
    const balance = strip(page).locator("svg.balance");
    await expect(balance).toHaveCount(1);
    parts.push(["Balance", balance]);
    // The live verdict line stays in the first screen where it fits beside the CTAs: at 390x844, with or without V1.
    if (vp.width === 390) parts.push(["verdict line", strip(page).locator("[data-verdict-line]")]);
    // Soft, so a miss reports every part's bottom edge.
    for (const [name, l] of parts) expect.soft(await bottom(l), name).toBeLessThanOrEqual(vp.height);
    // The CTAs come before the live strip, and the steps after it.
    expect(await bottom(row)).toBeLessThanOrEqual(await strip(page).evaluate((el) => el.getBoundingClientRect().top));
    await expect(page.locator("#top [data-live-strip] + [data-hero-steps]")).toHaveCount(1);
    // Each CTA, and each text link under the steps, is a whole 44 px target that no neighbour's reaches. The check
    // scrolls each to the middle of the screen, so it runs last, without smooth scrolling.
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expectTapTargets([...(await ctas.all()), ...(await page.locator('#top a[href="#try"]').locator("..").locator("a").all())]);
  });
}

/**
 * The words of an element by line: each word's top, read through a Range, grouped. Words split at ASCII whitespace
 * only, so a no-break space keeps its pair one word. Text under aria-hidden (a step's number) is left out.
 */
const wordLines = (l: Locator) =>
  l.evaluate((el) => {
    const rows: { top: number; words: string[] }[] = [];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (n.parentElement!.closest('[aria-hidden="true"]')) continue;
      for (const m of n.textContent!.matchAll(/[^ \t\r\n]+/g)) {
        const range = document.createRange();
        range.setStart(n, m.index);
        range.setEnd(n, m.index + m[0].length);
        const top = Math.round(range.getClientRects()[0]!.top);
        const row = rows.find((r) => Math.abs(r.top - top) < 4);
        if (row) row.words.push(m[0]);
        else rows.push({ top, words: [m[0]] });
      }
    }
    return rows.sort((a, b) => a.top - b.top).map((r) => r.words.join(" "));
  });

test("at 360, 390, 768 and 1440 px neither the H1 nor a step label ends on a lone word", async ({ page }) => {
  // Review finding #36 of 2026-11-28: "trade." sat alone under the H1 at 768 and 390, and at 360 each step label
  // ended on one word. Balanced wrapping and the steps' no-break spaces fix both.
  await liveWeekend(page, 1440, 900);
  for (const width of [360, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const labels: [string, Locator][] = [
      ["H1", page.getByRole("heading", { level: 1 })],
      ...(await page.locator("#top [data-hero-steps] a").all()).map((a, i): [string, Locator] => [`step ${i + 1}`, a]),
    ];
    for (const [name, l] of labels) {
      const lines = await wordLines(l);
      // \s takes the no-break space too: "on Base" is two words kept together, not one.
      expect.soft(lines.at(-1)!.split(/\s+/).length, `${width} px, ${name}: ${JSON.stringify(lines)}`).toBeGreaterThan(1);
    }
  }
  // At 768 the H1 breaks where its accent begins.
  await page.setViewportSize({ width: 768, height: 900 });
  expect(await wordLines(page.getByRole("heading", { level: 1 }))).toEqual(["The AI agent that knows", "when not to trade."]);
});

test("#top keeps one status region until the fork panel opens, then two; the engine's verdict window is the only div in them, and every Balance is outside both", async ({
  page,
}) => {
  await liveWeekend(page, 1440, 900);
  const inside = page.locator('#top [role="status"] svg.balance, #top [aria-label="Mandate checks"] svg.balance');
  // WOW plan V1: the fork panel renders on click, so on load the strip's live region is the only one, and the Balances
  // are the Weighing's and the card's latest Decision's.
  await expect(page.locator('#top [role="status"]')).toHaveCount(1);
  await expect(page.locator("#top svg.balance")).toHaveCount(2);
  await expect(page.locator("#top [data-live-strip] svg.balance")).toHaveCount(1);
  await expect(page.locator("#top [data-vault-card] svg.balance")).toHaveCount(1);
  await expect(inside).toHaveCount(0);

  await page.locator("#top").getByRole("tab", { name: "Before mainnet (fork test)" }).click();
  await expect(page.locator('#top [role="status"]')).toHaveCount(2);
  await expect(page.locator('#top [role="status"] > div')).toHaveCount(1);
  await expect(page.locator("#top svg.balance")).toHaveCount(3);
  await expect(inside).toHaveCount(0);
});

test("on a phone the ThumbBar rises once both CTAs are above the screen, and steps aside over #try and the footer", async ({
  page,
}) => {
  await liveWeekend(page, 390, 844);
  const bar = page.locator("[data-thumb-bar]");
  await expect(bar).toHaveCount(0);
  await scrollTo(page, "#how");
  await expect(bar).toHaveAttribute("data-thumb-bar", "shown");
  await expect(bar).toBeVisible();
  await expect(bar.locator("[data-lamp]")).toHaveAttribute("data-lamp", "refuse");
  // Cold read of 2026-11-28, gap 5: the hero line's verdict words.
  await expect(bar.locator("[data-thumb-verdict]")).toHaveText("A buy right now: Refused · Market closed");
  await expect(bar).not.toContainText("Basket");
  // Spec 2026-11-30 (landing "brief the agent first"): the bar links /ask, as the hero's first CTA does.
  await expect(bar.getByRole("link", { name: "Brief the agent" })).toHaveAttribute("href", "/ask");
  await scrollTo(page, "#try");
  await expect(bar).toHaveAttribute("data-thumb-bar", "hidden");
  await expect(bar).toHaveAttribute("inert", "");
  await scrollTo(page, "#how");
  await expect(bar).toHaveAttribute("data-thumb-bar", "shown");
  await scrollTo(page, "footer", "end");
  await expect(bar).toHaveAttribute("data-thumb-bar", "hidden");
  await scrollTo(page, "#how");
  await expect(bar).toHaveAttribute("data-thumb-bar", "shown");
  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(bar).toBeHidden();
});

test("nothing scrolls sideways at 360 px, with the live Readout and with the ThumbBar up", async ({ page }) => {
  await liveWeekend(page, 360, 800);
  const first = await measureFit(page);
  expect(first.overflow).toBeLessThanOrEqual(0);
  expect(first.clipped).toEqual([]);
  await scrollTo(page, "#how");
  await expect(page.locator("[data-thumb-bar]")).toHaveAttribute("data-thumb-bar", "shown");
  const scrolled = await measureFit(page);
  expect(scrolled.overflow).toBeLessThanOrEqual(0);
  expect(scrolled.clipped).toEqual([]);
});

/**
 * In session, the first two basket stocks refused on their pool premium and the third passing: the ThumbBar's longest
 * live words, "Refused for NVDAc and GOOGLc" (review of PR #120).
 */
function twoRefusedOnePasses() {
  const basket = FACTS.basket.value;
  const { maxPremiumBps, twapWindowSec } = FACTS.mandate.value;
  let results = fixtureResults(SESSION_TS);
  for (const symbol of basket) {
    const twap = twapOf(results, symbol, twapWindowSec);
    const answer = symbol === basket[2] ? twap : (twap * 10_000n) / BigInt(10_000 + 2 * maxPremiumBps + 100);
    results = withFeed(results, symbol, answer, SESSION_TS - 10);
  }
  return { results, open: true };
}

for (const width of [360, 320]) {
  test(`at ${width} px the ThumbBar holds its longest live words inside its row, on screen, and nothing scrolls sideways`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.clock.install({ time: (SESSION_TS + 5) * 1000 });
    await routeLiveRpc(page, twoRefusedOnePasses());
    await page.goto("/");
    await expect(strip(page)).toHaveAttribute("data-live-strip", "live");
    await page.evaluate(() => document.fonts.ready);
    await scrollTo(page, "#how");
    const bar = page.locator("[data-thumb-bar]");
    await expect(bar).toHaveAttribute("data-thumb-bar", "shown");
    const [a, b] = FACTS.basket.value;
    const verdict = bar.locator("[data-thumb-verdict]");
    await expect(verdict).toHaveText(`A buy right now: Refused for ${a} and ${b}`);
    // Past the slide-up, the words sit inside the bar's own box, and the bar ends at the screen's bottom edge.
    await expect
      .poll(() =>
        page.evaluate(() => {
          const barBox = document.querySelector("[data-thumb-bar]")!.getBoundingClientRect();
          const words = document.querySelector("[data-thumb-verdict]")!.getBoundingClientRect();
          return { inside: words.top >= barBox.top && words.bottom <= barBox.bottom, onScreen: Math.round(barBox.bottom) <= window.innerHeight };
        }),
      )
      .toEqual({ inside: true, onScreen: true });
    const fit = await measureFit(page);
    expect(fit.overflow).toBeLessThanOrEqual(0);
    expect(fit.clipped).toEqual([]);
  });
}

test("Pause holds the page at one read through two refresh intervals, and one interval after release adds one more", async ({
  page,
}) => {
  const rpc = await liveWeekend(page, 1440, 900);
  const s = strip(page);
  expect(rpc.calls()).toBe(1);
  const hold = s.locator("[data-readout-keys]").getByRole("button", { name: "Pause" });
  await hold.click();
  await expect(hold).toHaveAttribute("aria-pressed", "true");
  await expect(s.locator("[data-read-age]")).toContainText("paused · read at ");
  await page.clock.runFor(2 * REFRESH_MS);
  expect(rpc.calls()).toBe(1);
  // Held, the reading is not called live: PAUSED, and its verdict is the last read's.
  await expect(s).toHaveAttribute("data-live-strip", "paused");
  await expect(s.locator(":scope > p")).toContainText("PAUSED");
  await expect(s.locator(":scope > p")).toContainText("At the last read, a buy would be:");
  await expect(s.getByText("LIVE", { exact: true })).toHaveCount(0);
  await hold.click();
  await expect(s).toHaveAttribute("data-live-strip", "live");
  await expect(hold).toHaveAttribute("aria-pressed", "false");
  // Held for longer than REFRESH_MS, so the release reads at once (Task 1).
  await expect.poll(() => rpc.calls()).toBe(2);
  await page.clock.runFor(REFRESH_MS);
  await expect.poll(() => rpc.calls()).toBe(3);
});

test("/gap-index shows the docked plate unlit, linked to /now, and reads no chain", async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  const rpc = await routeLiveRpc(page, "weekend");
  const rpcRequests: string[] = [];
  page.on("request", (r) => {
    if (LIVE_RPCS.some((host) => r.url().startsWith(host))) rpcRequests.push(r.url());
  });
  await page.goto("/gap-index", { waitUntil: "networkidle" });
  const plate = page.getByRole("navigation", { name: "Main" }).locator("[data-docked-plate]");
  await expect(plate).toBeVisible();
  await expect(plate).toHaveAttribute("data-docked-plate", "unlit");
  await expect(plate).toHaveAttribute("href", "/now");
  await expect(plate).toHaveText("Live on / and /now→");
  await expect(plate.locator("[data-lamp]")).toHaveCount(0);
  expect(rpc.calls()).toBe(0);
  expect(rpcRequests).toEqual([]);
  expect(errors).toEqual([]);
});

test("the live hero has no serious or critical axe violations", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await liveWeekend(page, 1440, 900);
  const { violations } = await new AxeBuilder({ page }).include("#top").analyze();
  const blocking = violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.map((n) => n.target.join(" ")).slice(0, 5) }));
  expect(blocking).toEqual([]);
});
