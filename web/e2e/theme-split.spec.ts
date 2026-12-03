import { expect, type Page, test } from "@playwright/test";
import { routeLiveRpc } from "./fake-live-rpc";
import { measureFit } from "./helpers";

// The night world (spec 2026-12-03, the Night Hall, sections 2.2 and 2.3): only `/` is night, from the body out; the
// hall stands behind the hero and takes no space. e2e/fake-live-rpc.ts answers the hero's live line.

const NIGHT = "rgb(8, 11, 24)";
const LCD = "rgb(243, 244, 246)";
const PASS_LIT = "rgb(157, 174, 255)";
const WHITE = "rgb(255, 255, 255)";

async function landing(page: Page, width: number, height = 900) {
  await page.setViewportSize({ width, height });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await routeLiveRpc(page, "weekend");
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
}

/** Every request off this machine fails fast: the light pages' reads do not matter to their ground colour. */
async function offline(page: Page) {
  await page.route(
    (url) => !["localhost", "127.0.0.1"].includes(url.hostname),
    (route) => route.abort(),
  );
}

test("the landing is night from the body out: ground, text, scheme, theme colour, the wrapper's own ground and the nav", async ({ page }) => {
  await landing(page, 1440);
  const s = await page.evaluate(() => ({
    bg: getComputedStyle(document.body).backgroundColor,
    color: getComputedStyle(document.body).color,
    scheme: getComputedStyle(document.documentElement).colorScheme,
    world: getComputedStyle(document.querySelector('[data-world="night"]')!).backgroundColor,
    worlds: document.querySelectorAll("[data-world]").length,
    theme: [...document.querySelectorAll('meta[name="theme-color"]')].map((m) => m.getAttribute("content")),
  }));
  expect(s).toEqual({ bg: NIGHT, color: LCD, scheme: "dark", world: NIGHT, worlds: 1, theme: ["#080B18"] });
  expect(await page.locator("[data-nav-bar]").evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(NIGHT);
  // The H1 keeps its words, its accent in pass-lit (spec 2.4).
  await expect(page.locator("#top h1 span")).toHaveCSS("color", PASS_LIT);
  // The hero's light tick ruler is hidden on night; its node stays.
  await expect(page.locator("#top > [data-ruler]")).toHaveCount(1);
  await expect(page.locator("#top > [data-ruler]")).toBeHidden();
});

test("the parts the remap alone would collapse keep their meaning on night (Review Focus 6)", async ({ page }) => {
  await landing(page, 1440);
  // The engine card's selected tab: night-2, ringed in pass-lit on its night-line track.
  const tab = page.locator('#top [role="tab"][aria-selected="true"]');
  expect(await tab.evaluate((el) => getComputedStyle(el).boxShadow)).toContain(PASS_LIT);
  expect(await tab.evaluate((el) => getComputedStyle(el.parentElement!).backgroundColor)).toBe("rgb(31, 39, 68)");
  // Problem's market-hours chart: the feed-live bars in lamp-pass #4D6BFF, never night-2.
  const feed = await page
    .locator('section[aria-labelledby="problem-title"] [data-part="feed"]')
    .evaluateAll((els) => els.map((el) => getComputedStyle(el).fill));
  expect(feed).toEqual(["rgb(77, 107, 255)", "rgb(77, 107, 255)"]);
  // The live strip's window lets the hall's glow through; its chassis-line bezel #262B36 keeps the window.
  const strip = page.locator("#top [data-live-strip]");
  expect(await strip.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgba(0, 0, 0, 0)");
  expect(await strip.evaluate((el) => getComputedStyle(el).borderTopColor)).toBe("rgb(38, 43, 54)");
});

test("keyboard focus on the night landing is ringed in pass-lit", async ({ page }) => {
  await landing(page, 1440);
  await page.keyboard.press("Tab");
  const ring = await page.evaluate(() => {
    const el = document.activeElement as HTMLElement;
    const s = getComputedStyle(el);
    return { cls: el.className, color: s.outlineColor, style: s.outlineStyle };
  });
  expect(ring).toEqual({ cls: "skip-link", color: PASS_LIT, style: "solid" });
});

for (const path of ["/ask", "/now", "/gap-index", "/ledger", "/ledger/3", "/proof"]) {
  test(`${path} stays on the light faceplate`, async ({ page }) => {
    await offline(page);
    await page.goto(path, { waitUntil: "domcontentloaded" });
    const s = await page.evaluate(() => ({
      bg: getComputedStyle(document.body).backgroundColor,
      worlds: document.querySelectorAll("[data-world]").length,
      theme: [...document.querySelectorAll('meta[name="theme-color"]')].map((m) => m.getAttribute("content")),
    }));
    expect(s.bg).toBe(WHITE);
    expect(s.worlds).toBe(0);
    expect(s.theme).not.toContain("#080B18");
  });
}

test("a light page opened from the night landing's nav is white again (Review Focus 2)", async ({ page }) => {
  await landing(page, 1440);
  await offline(page);
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Ledger", exact: true }).first().click();
  await page.waitForURL("**/ledger");
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe(WHITE);
  expect(await page.evaluate(() => document.querySelectorAll("[data-world]").length)).toBe(0);
});

for (const width of [320, 390, 768, 1440]) {
  test(`at ${width} px the hall stands behind the hero, takes no space, its pillars clear the text, and its glow sits on the live Balance`, async ({
    page,
  }) => {
    await landing(page, width);
    const m = await page.evaluate(() => {
      const box = (sel: string) => document.querySelector(sel)!.getBoundingClientRect();
      const art = document.querySelector<HTMLElement>("#top [data-hall-art]")!;
      const block = document.querySelector("#top [data-live-strip]")!.parentElement!.getBoundingClientRect();
      const glow = box("#top [data-hall-glow]");
      const balance = box("#top [data-live-strip] svg.balance");
      const grid = document.querySelector("#top > .wrap")!;
      const g = grid.getBoundingClientRect();
      const pad = getComputedStyle(grid);
      return {
        z: getComputedStyle(art).zIndex,
        events: getComputedStyle(art).pointerEvents,
        artBottom: art.getBoundingClientRect().bottom,
        blockBottom: block.bottom,
        cardTop: box("#top [data-hero-card]").top,
        glow: { x: glow.left + glow.width / 2, y: glow.top + glow.height / 2 },
        balance: { x: balance.left + balance.width / 2, y: balance.top + balance.height / 2 },
        h1Left: box("#top h1").left,
        contentRight: g.right - Number.parseFloat(pad.paddingRight),
        arches: [...document.querySelectorAll("#top [data-hall-arch]")].map((el) => {
          const r = el.getBoundingClientRect();
          return { left: r.left, right: r.right, crownBottom: el.querySelector("svg")!.getBoundingClientRect().bottom };
        }),
        textTop: Math.min(box("#top h1").top, box("#top [data-weighbook]").top),
      };
    });
    // The pillar ruling: each arch line's pillars run down its box's edges, in the gutter, at least 4 px from the text
    // and on screen.
    expect(m.arches).toHaveLength(2);
    for (const a of m.arches) {
      expect(a.left, `pillar at ${a.left}, text from ${m.h1Left}`).toBeLessThanOrEqual(m.h1Left - 4);
      expect(a.right, `pillar at ${a.right}, text to ${m.contentRight}`).toBeGreaterThanOrEqual(m.contentRight + 4);
      expect(a.left).toBeGreaterThanOrEqual(0);
      expect(a.right).toBeLessThanOrEqual(width);
      // The crown rises over the text, never through it: it meets its pillars within the H1's own leading, 12 px.
      expect(a.crownBottom, `crown to ${a.crownBottom}, text from ${m.textTop}`).toBeLessThanOrEqual(m.textTop + 12.5);
    }
    expect(m.z).toBe("-10");
    expect(m.events).toBe("none");
    // The floor sits under the live strip's block, above the engine card.
    expect(m.artBottom).toBeGreaterThanOrEqual(m.blockBottom - 1);
    expect(m.artBottom).toBeLessThanOrEqual(m.cardTop + 1);
    expect(Math.abs(m.glow.x - m.balance.x), `glow x ${m.glow.x}, Balance x ${m.balance.x}`).toBeLessThanOrEqual(12);
    expect(Math.abs(m.glow.y - m.balance.y), `glow y ${m.glow.y}, Balance y ${m.balance.y}`).toBeLessThanOrEqual(12);
    expect((await measureFit(page)).overflow).toBe(0);
  });
}
