import AxeBuilder from "@axe-core/playwright";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { ASK_CTA, RECORD_CTA } from "../content/hero";
import { REFRESH_MS } from "../lib/live/freshness";
import { LIVE_RPCS } from "../lib/live/rpc";
import { routeLiveRpc, WEEKEND_TS } from "./fake-live-rpc";
import { collectErrors, measureFit } from "./helpers";

// The landing's first viewport end to end, since the paper redesign (PLAN sections 2 and 3, PR 2): one H1, the
// subline, the two CTAs and the fine print in the left column, and one stage beside them, posed on Decision №3 (the
// Thanksgiving "No."), with the record tape under both. The landing reads no chain at first paint, so the hero is final
// in the static HTML: no RPC is routed for it, and a test that reads the live strip goes to /now, its home since PR 2.

const bottom = (l: Locator) => l.evaluate((el) => el.getBoundingClientRect().bottom);
const top = (l: Locator) => l.evaluate((el) => el.getBoundingClientRect().top);

async function landing(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
}

/** Puts `selector` at the top (or the bottom) of the screen at once, past the page's smooth scrolling. */
const scrollTo = (page: Page, selector: string, block: ScrollLogicalPosition = "start") =>
  page.evaluate(({ s, b }) => document.querySelector(s)!.scrollIntoView({ block: b, behavior: "instant" }), {
    s: selector,
    b: block,
  });

// PLAN PR 2, "Tests to update deliberately" (instrument.spec 50-77): the 1440x900 first screen holds the H1, the subline,
// both CTAs, the fine print, the stage's evidence chip, its scale, its verdict and its day line, and the record tape.
// The stage is the right column: left of it the H1, and its top level with the H1's.
test("at 1440x900 the H1, the subline, both CTAs, the fine print, the whole stage and the record tape are in the first screen", async ({
  page,
}) => {
  await landing(page, 1440, 900);
  const parts: [string, Locator][] = [
    ["H1", page.locator("#top [data-h1]")],
    ["subline", page.locator("#top [data-hero-sub]")],
    ["fine print", page.locator("#top [data-fine]")],
    ["evidence chip", page.locator("#top [data-stage-chip]")],
    ["scale", page.locator("#top [data-scale]")],
    ["verdict", page.locator("#top [data-verdict]")],
    ["day line", page.locator("#top [data-day]")],
    ["record tape", page.locator("#top [data-tape]")],
  ];
  const ctas = await page.locator("#top [data-hero-cta]").all();
  expect(ctas).toHaveLength(2);
  for (const cta of ctas) parts.push([`CTA ${await cta.textContent()}`, cta]);
  for (const [name, l] of parts) {
    await expect.soft(l, name).toBeVisible();
    // Soft, so a miss reports every part's bottom edge.
    expect.soft(await bottom(l), name).toBeLessThanOrEqual(900);
  }
  const [h1, stage] = await Promise.all(
    [page.locator("#top [data-h1]"), page.locator("#top [data-stage]")].map((l) => l.evaluate((el) => el.getBoundingClientRect().toJSON())),
  );
  expect(stage.left).toBeGreaterThan(h1.right);
  expect(Math.abs(stage.top - h1.top)).toBeLessThanOrEqual(24);
});

// PLAN PR 2 (instrument.spec 83-130): on a phone the H1, the subline, the fine print and the stage follow in that order;
// the CTA row gives way to the ThumbBar, which carries the first CTA's words, and no lamp: the landing has no reading.
// At 390x844 the verdict ends above the bar; a 360x780 screen keeps the H1, the subline and the fine print above it, and
// its verdict follows just under the bar, as in the prototype (.superpowers/redesign/final/shots/first-m360-final.png).
const PHONES = [
  { width: 390, height: 844 },
  { width: 360, height: 780 },
] as const;
for (const vp of PHONES) {
  test(`at ${vp.width}x${vp.height} the H1, the subline and the fine print${vp.width >= 390 ? " and the verdict" : ""} are above the ThumbBar, which carries the dare`, async ({
    page,
  }) => {
    await landing(page, vp.width, vp.height);
    const bar = page.locator("[data-thumb-bar]");
    await expect(bar).toHaveAttribute("data-thumb-bar", "shown");
    await expect(bar.getByRole("link", { name: ASK_CTA.label })).toHaveAttribute("href", ASK_CTA.href);
    await expect(bar.locator("[data-lamp]")).toHaveCount(0);
    await expect(bar.locator("[data-thumb-verdict]")).toHaveCount(0);
    // The CTA row is the bar's on a phone.
    await expect(page.locator("#top [data-hero-cta]").first()).toBeHidden();
    // Past its slide-up, the bar's top edge is the first screen's floor.
    await expect.poll(() => bar.evaluate((el) => Math.round(el.getBoundingClientRect().bottom))).toBe(vp.height);
    const floor = await top(bar);
    const parts: [string, Locator][] = [
      ["H1", page.locator("#top [data-h1]")],
      ["subline", page.locator("#top [data-hero-sub]")],
      // The owner's rule: "Own treasury only. Not offered to US persons." on the first screen at every width.
      ["fine print", page.locator("#top [data-fine]")],
    ];
    if (vp.width >= 390) parts.push(["verdict", page.locator("#top [data-verdict]")]);
    for (const [name, l] of parts) expect.soft(await bottom(l), name).toBeLessThanOrEqual(floor);
    await expect(page.locator("#top [data-fine]")).toContainText("Own treasury only. Not offered to US persons.");
    const order = ["[data-h1]", "[data-hero-sub]", "[data-fine]", "[data-stage]", "[data-tape]"].map((s) => page.locator(`#top ${s}`));
    for (let i = 1; i < order.length; i++) expect(await bottom(order[i - 1]!)).toBeLessThanOrEqual(await top(order[i]!));
    await expect(page.locator("#top [data-hero-steps]")).toHaveCount(0);
  });
}

/**
 * The words of an element by line: each word's top, read through a Range, grouped. Words split at ASCII whitespace
 * only, so a no-break space keeps its pair one word. Text under aria-hidden is left out.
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

test("at 360, 390, 768 and 1440 px the H1 is its four set lines and never ends on a lone word", async ({ page }) => {
  // Review finding #36 of 2026-11-28: "trade." sat alone under the H1 at 768 and 390. Since the paper redesign the H1 is
  // set in four unbroken lines at every width (test/instrument-hero.test.tsx).
  await landing(page, 1440, 900);
  for (const width of [360, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const lines = await wordLines(page.getByRole("heading", { level: 1 }));
    expect.soft(lines, `${width} px`).toEqual(["The AI agent", "that knows", "when not", "to trade."]);
    expect.soft(lines.at(-1)!.split(/\s+/).length, `${width} px: ${JSON.stringify(lines)}`).toBeGreaterThan(1);
  }
});

// The page reads Base after hydration for the sections under the hero (VaultDecisionsProvider), but the hero reads nothing:
// once the page has loaded and read, #top says word for word what the static HTML says. Since the replay (PLAN PR 3) the
// stage rewrites its caption as it weighs the pair, so this holds the still frame, under reduced motion, where nothing
// replays; e2e/hero-scale.spec.ts holds the replay's words to the record. A live region appears only on a pick.
test("#top holds no live region, and after the page has read Base its still frame says what its static HTML says", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/", { waitUntil: "networkidle" });
  await expect(page.locator('#top [role="status"], #top [aria-live]')).toHaveCount(0);
  await expect(page.locator("#top [data-live-strip], #top [data-vault-card], #top [data-weighbook]")).toHaveCount(0);
  const [served, drawn] = await page.evaluate(async () => {
    const html = await (await fetch("/")).text();
    const doc = new DOMParser().parseFromString(html, "text/html");
    return [doc.querySelector("#top")!.textContent, document.querySelector("#top")!.textContent];
  });
  expect(drawn).toBe(served);
});

test("on a phone the ThumbBar carries the dare from the first screen, and steps aside over #ask and the footer", async ({ page }) => {
  await landing(page, 390, 844);
  const bar = page.locator("[data-thumb-bar]");
  await expect(bar).toHaveAttribute("data-thumb-bar", "shown");
  await expect(bar.getByRole("link", { name: ASK_CTA.label })).toHaveAttribute("href", ASK_CTA.href);
  // 06 #ask holds the bar's own CTAs (PLAN PR 7; the simulator's #try stood here before it moved to /try).
  await scrollTo(page, "#ask");
  await expect(bar).toHaveAttribute("data-thumb-bar", "hidden");
  await expect(bar).toHaveAttribute("inert", "");
  await scrollTo(page, "#how");
  await expect(bar).toHaveAttribute("data-thumb-bar", "shown");
  await expect(bar).toBeVisible();
  await scrollTo(page, "footer", "end");
  await expect(bar).toHaveAttribute("data-thumb-bar", "hidden");
  await scrollTo(page, "#how");
  await expect(bar).toHaveAttribute("data-thumb-bar", "shown");
  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(bar).toBeHidden();
});

// PLAN PR 2 (instrument.spec 230-247): at 768 and 1024 the CTA row is in the first screen again, so the ThumbBar stays
// down there until the visitor scrolls past it.
for (const vp of [
  { width: 768, height: 1024 },
  { width: 1024, height: 768 },
] as const) {
  test(`at ${vp.width}x${vp.height} the CTA row is in the first screen, and the ThumbBar comes up only past it`, async ({ page }) => {
    await landing(page, vp.width, vp.height);
    const ctas = page.locator("#top [data-hero-cta]");
    for (const [i, cta] of [ASK_CTA, RECORD_CTA].entries()) {
      await expect(ctas.nth(i)).toBeVisible();
      await expect(ctas.nth(i)).toHaveAccessibleName(cta.label);
      await expect(ctas.nth(i)).toHaveAttribute("href", cta.href);
      expect(await bottom(ctas.nth(i))).toBeLessThanOrEqual(vp.height);
    }
    await expect(page.locator('[data-thumb-bar="shown"]')).toHaveCount(0);
    await scrollTo(page, "#how");
    const bar = page.locator("[data-thumb-bar]");
    await expect(bar).toHaveAttribute("data-thumb-bar", "shown");
    await expect(bar.getByRole("link", { name: ASK_CTA.label })).toHaveAttribute("href", ASK_CTA.href);
    await scrollTo(page, "#top");
    await expect(bar).toHaveAttribute("data-thumb-bar", "hidden");
  });
}

// The ThumbBar is one wide button since PR 2, so the longest live words it once held are gone; what must fit now is the
// dare itself, on one row of the bar, at the narrowest phones.
for (const width of [360, 320]) {
  test(`at ${width} px the ThumbBar's dare sits on one row inside the bar, and nothing scrolls sideways`, async ({ page }) => {
    await landing(page, width, 800);
    const bar = page.locator("[data-thumb-bar]");
    await expect(bar).toHaveAttribute("data-thumb-bar", "shown");
    // One row: every box of its text starts within 4 px of the first (the drawn arrow's glyph sits a pixel higher).
    const tops = await bar.getByRole("link", { name: ASK_CTA.label }).evaluate((a) => {
      const range = document.createRange();
      range.selectNodeContents(a);
      return [...range.getClientRects()].map((r) => r.top);
    });
    expect(Math.max(...tops) - Math.min(...tops)).toBeLessThan(4);
    await expect
      .poll(() =>
        page.evaluate(() => {
          const barBox = document.querySelector("[data-thumb-bar]")!.getBoundingClientRect();
          const a = document.querySelector("[data-thumb-bar] a")!.getBoundingClientRect();
          return {
            inside: a.left >= barBox.left && a.right <= barBox.right && a.top >= barBox.top && a.bottom <= barBox.bottom,
            onScreen: Math.round(barBox.bottom) <= window.innerHeight,
          };
        }),
      )
      .toEqual({ inside: true, onScreen: true });
    const fit = await measureFit(page);
    expect(fit.overflow).toBeLessThanOrEqual(0);
    expect(fit.clipped).toEqual([]);
  });
}

test("nothing scrolls sideways at 360 px, on the first screen and with the ThumbBar up past it", async ({ page }) => {
  await landing(page, 360, 800);
  const first = await measureFit(page);
  expect(first.overflow).toBeLessThanOrEqual(0);
  expect(first.clipped).toEqual([]);
  await scrollTo(page, "#how");
  await expect(page.locator("[data-thumb-bar]")).toHaveAttribute("data-thumb-bar", "shown");
  const scrolled = await measureFit(page);
  expect(scrolled.overflow).toBeLessThanOrEqual(0);
  expect(scrolled.clipped).toEqual([]);
});

// The live strip's Pause moved with the strip to /now (PLAN PR 2; the stage's own Pause comes with its motion, PR 3).
test("on /now, Pause holds the strip at one read through two refresh intervals, and one interval after release adds one more", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.clock.install({ time: (WEEKEND_TS + 5) * 1000 });
  const rpc = await routeLiveRpc(page, "weekend");
  await page.goto("/now");
  const s = page.locator("[data-now-weigh] [data-live-strip]");
  await expect(s).toHaveAttribute("data-live-strip", "live");
  const reads = rpc.calls();
  const hold = s.locator("[data-readout-keys]").getByRole("button", { name: "Pause" });
  await hold.click();
  await expect(hold).toHaveAttribute("aria-pressed", "true");
  await expect(s.locator("[data-read-age]")).toHaveText("paused");
  await page.clock.runFor(2 * REFRESH_MS);
  expect(rpc.calls()).toBe(reads);
  // Held, the reading is not called live: PAUSED, and its verdict is the last read's.
  await expect(s).toHaveAttribute("data-live-strip", "paused");
  await expect(s.locator(":scope > p")).toContainText("PAUSED");
  await expect(s.locator(":scope > p")).toContainText("At the last read, a buy would be:");
  await expect(s.getByText("LIVE", { exact: true })).toHaveCount(0);
  await hold.click();
  await expect(s).toHaveAttribute("data-live-strip", "live");
  await expect(hold).toHaveAttribute("aria-pressed", "false");
  // Held for longer than REFRESH_MS, so the release reads at once (Task 1).
  await expect.poll(() => rpc.calls()).toBe(reads + 1);
  await page.clock.runFor(REFRESH_MS);
  await expect.poll(() => rpc.calls()).toBe(reads + 2);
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
  await expect(plate).toHaveText("Live on /now→");
  await expect(plate.locator("[data-lamp]")).toHaveCount(0);
  expect(rpc.calls()).toBe(0);
  expect(rpcRequests).toEqual([]);
  expect(errors).toEqual([]);
});

for (const { width, height } of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
]) {
  test(`the paper hero has no serious or critical axe violations at ${width} px`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await landing(page, width, height);
    const { violations } = await new AxeBuilder({ page }).include("#top").analyze();
    const blocking = violations
      .filter((v) => v.impact === "serious" || v.impact === "critical")
      .map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.map((n) => n.target.join(" ")).slice(0, 5) }));
    expect(blocking).toEqual([]);
  });
}
