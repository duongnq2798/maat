import { expect, type Page, test } from "@playwright/test";
import { routeLiveRpc } from "./fake-live-rpc";
import { measureFit } from "./helpers";

// The theme split (spec 2026-12-03, the Night Hall's amendment 1, sections 1 and 11): `/` is white paper with Base
// Blue as its one accent, and night is one band, `#record`, which holds the hall (its arch, floor, grid and glow), the
// wall of marks, the featured line, the reserved row and the spec plate. e2e/fake-live-rpc.ts answers the hero's live
// line.

const NIGHT = "rgb(8, 11, 24)";
const NIGHT_2 = "rgb(15, 20, 39)";
const NIGHT_LINE = "rgb(31, 39, 68)";
const WHITE = "rgb(255, 255, 255)";
const BASE_BLUE = "rgb(0, 0, 255)";
const PASS_LIT = "rgb(157, 174, 255)";
const LAMP_PASS = "rgb(77, 107, 255)";

/**
 * The tallest the band may be (section 1.5): a band, not a second cover. At 390 x 844 that is heading, lead, 3 x 3
 * tiles, the featured line, the reserved row and the spec plate in about 1.6 screens.
 */
const BAND_MAX = { 390: 1350, 1440: 1200 } as const;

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

test("the landing is paper from the body out, with exactly one night world: the #record band", async ({ page }) => {
  await landing(page, 1440);
  const s = await page.evaluate(() => {
    const worlds = [...document.querySelectorAll("[data-world]")];
    return {
      bg: getComputedStyle(document.body).backgroundColor,
      scheme: getComputedStyle(document.documentElement).colorScheme,
      worlds: worlds.map((w) => `${w.tagName.toLowerCase()}#${w.id}[${w.getAttribute("data-world")}]`),
      band: getComputedStyle(document.querySelector("#record")!).backgroundColor,
      theme: [...document.querySelectorAll('meta[name="theme-color"]')].map((m) => m.getAttribute("content")),
    };
  });
  expect(s.bg).toBe(WHITE);
  expect(s.scheme).not.toBe("dark");
  expect(s.worlds).toEqual(["section#record[night]"]);
  expect(s.band).toBe(NIGHT);
  expect(s.theme).not.toContain("#080B18");
  // The H1 keeps its words, its accent in Base Blue on paper (section 12).
  await expect(page.locator("#top h1 .text-accent")).toHaveCSS("color", BASE_BLUE);
  // Since the paper redesign (PLAN section 2) the paper itself is the hero's ground: no tick ruler.
  await expect(page.locator("#top [data-ruler]")).toHaveCount(0);
});

test("the nav is opaque white on paper, sticky from lg, with no translucency or blur (section 1.4, item 5)", async ({ page }) => {
  await landing(page, 1440);
  const nav = page.locator("[data-nav-bar]");
  await page.evaluate(() => document.querySelector("#record")!.scrollIntoView({ block: "start", behavior: "instant" }));
  await expect(nav).toHaveAttribute("data-scrolled", "");
  const s = await nav.evaluate((el) => {
    const c = getComputedStyle(el);
    return { bg: c.backgroundColor, top: el.getBoundingClientRect().top, blur: c.backdropFilter, opacity: c.opacity, border: c.borderBottomWidth };
  });
  expect(s).toEqual({ bg: WHITE, top: 0, blur: "none", opacity: "1", border: "1px" });
  // Over the band, the nav's line is the paper's: the light line, not the band's.
  await expect.poll(() => nav.evaluate((el) => getComputedStyle(el).borderBottomColor)).toBe("rgb(230, 232, 236)");
});

test("no element outside the band has a night ground", async ({ page }) => {
  await landing(page, 1440);
  const night = await page.evaluate(
    ([a, b]) =>
      [...document.querySelectorAll("body *")]
        .filter((el) => !el.closest("#record"))
        .filter((el) => [a, b].includes(getComputedStyle(el).backgroundColor))
        .map((el) => el.outerHTML.slice(0, 120)),
    [NIGHT, NIGHT_2],
  );
  expect(night).toEqual([]);
});

test("the band has hard edges: a 1 px night-line rule top and bottom, full-bleed, no shadow, its content at the wrap's width", async ({
  page,
}) => {
  await landing(page, 1440);
  const s = await page.evaluate(() => {
    const band = document.querySelector<HTMLElement>("#record")!;
    const c = getComputedStyle(band);
    const r = band.getBoundingClientRect();
    const wrap = band.querySelector(".wrap")!.getBoundingClientRect();
    // The paper hero sits in its own wider frame (PLAN section 2); the film band that follows keeps the page's wrap.
    const hero = document.querySelector("#film .wrap")!.getBoundingClientRect();
    return {
      top: [c.borderTopWidth, c.borderTopStyle, c.borderTopColor],
      bottom: [c.borderBottomWidth, c.borderBottomStyle, c.borderBottomColor],
      image: c.backgroundImage,
      shadow: c.boxShadow,
      left: r.left,
      width: r.width,
      wrap: [wrap.left, wrap.width],
      heroWrap: [hero.left, hero.width],
      page: document.documentElement.clientWidth,
    };
  });
  expect(s.top).toEqual(["1px", "solid", NIGHT_LINE]);
  expect(s.bottom).toEqual(["1px", "solid", NIGHT_LINE]);
  expect(s.image).toBe("none");
  expect(s.shadow).toBe("none");
  expect(s.left).toBe(0);
  expect(s.width).toBe(s.page);
  expect(s.wrap).toEqual(s.heroWrap);
});

for (const [width, height] of [
  [390, 844],
  [1440, 900],
] as const) {
  test(`at ${width} x ${height} the band stays a band: ${BAND_MAX[width]} px tall at most (section 1.5)`, async ({ page }) => {
    await landing(page, width, height);
    const h = await page.locator("#record").evaluate((el) => el.getBoundingClientRect().height);
    expect(h, `band ${h} px`).toBeLessThanOrEqual(BAND_MAX[width]);
  });
}

for (const width of [390, 1440]) {
  test(`at ${width} px the blue rule holds: no Base Blue on a night ground, no night blue on paper`, async ({ page }) => {
    await landing(page, width);
    const found = await page.evaluate(
      ([blue, lit, lamp]) => {
        /** The colour an element is painted on: its own ground, or the nearest ancestor's that is not see-through. */
        const ground = (el: Element | null): string => {
          for (let e = el; e; e = e.parentElement) {
            const bg = getComputedStyle(e).backgroundColor;
            if (bg !== "rgba(0, 0, 0, 0)" && bg !== "transparent") return bg;
          }
          return getComputedStyle(document.body).backgroundColor;
        };
        /** A ground is dark when its sRGB channels, 0-255, weigh under 96. A colour given in another form reads as light. */
        const dark = (color: string) => {
          const m = /^rgba?\((\d+(?:\.\d+)?), (\d+(?:\.\d+)?), (\d+(?:\.\d+)?)/.exec(color);
          return m !== null && 0.2126 * Number(m[1]) + 0.7152 * Number(m[2]) + 0.0722 * Number(m[3]) < 96;
        };
        const out: string[] = [];
        for (const el of document.querySelectorAll("body *")) {
          const c = getComputedStyle(el);
          if (c.display === "none" || c.visibility === "hidden") continue;
          const paints = [c.color, c.fill, c.stroke, c.borderTopColor, c.borderRightColor, c.borderBottomColor, c.borderLeftColor];
          const inBand = el.closest("#record") !== null;
          const onNight = inBand || dark(ground(el));
          const banned = onNight ? [blue] : [lit, lamp];
          const hit = paints.find((p) => banned.includes(p));
          if (hit) out.push(`${inBand ? "band" : onNight ? "dark" : "paper"} ${hit} ${el.outerHTML.slice(0, 100)}`);
        }
        return out;
      },
      [BASE_BLUE, PASS_LIT, LAMP_PASS],
    );
    expect(found).toEqual([]);
  });
}

test("keyboard focus rings in Base Blue on paper and in pass-lit inside the band", async ({ page }) => {
  await landing(page, 1440);
  await page.keyboard.press("Tab");
  const ring = await page.evaluate(() => {
    const el = document.activeElement as HTMLElement;
    const s = getComputedStyle(el);
    return { cls: el.className, color: s.outlineColor, style: s.outlineStyle };
  });
  expect(ring).toEqual({ cls: "skip-link", color: BASE_BLUE, style: "solid" });
  const tile = page.locator("#record [data-sigil-tile]").first();
  await tile.focus();
  expect(await tile.evaluate((el) => getComputedStyle(el).outlineColor)).toBe(PASS_LIT);
});

// /ledger and /ledger/<n> stay light and gain one night hall band each, under the Nav (the Night Hall, section 5;
// amendment 1, section 1.2): their only [data-world]. The other light pages have none.
for (const [path, band] of [
  ["/ask", null],
  ["/now", null],
  ["/gap-index", null],
  ["/ledger", "record"],
  ["/ledger/3", "decision"],
  ["/proof", null],
] as const) {
  test(`${path} stays on the light faceplate${band ? ", with its one night hall band" : ""}`, async ({ page }) => {
    await offline(page);
    await page.goto(path, { waitUntil: "domcontentloaded" });
    const s = await page.evaluate(() => ({
      bg: getComputedStyle(document.body).backgroundColor,
      worlds: [...document.querySelectorAll("[data-world]")].map((el) => `${el.getAttribute("data-world")}:${el.getAttribute("data-hall-band")}`),
      theme: [...document.querySelectorAll('meta[name="theme-color"]')].map((m) => m.getAttribute("content")),
    }));
    expect(s.bg).toBe(WHITE);
    expect(s.worlds).toEqual(band ? [`night:${band}`] : []);
    expect(s.theme).not.toContain("#080B18");
  });
}

for (const width of [320, 390, 768, 1440]) {
  test(`at ${width} px the hall stands behind the band's heading and wall, takes no space, its pillars clear the text, and its glow sits on the wall`, async ({
    page,
  }) => {
    await landing(page, width);
    const m = await page.evaluate(() => {
      const box = (sel: string) => document.querySelector(sel)!.getBoundingClientRect();
      const art = document.querySelector<HTMLElement>("#record [data-hall-art]")!;
      const hall = box("#record [data-hall]");
      const wall = box('#record ul[aria-label="Every recorded Decision"]');
      const glow = box("#record [data-hall-glow]");
      const band = document.querySelector("#record")!;
      const heading = [...document.querySelectorAll("#record .eyebrow, #record h2, #record .lead")].map((el) => el.getBoundingClientRect().top);
      return {
        z: getComputedStyle(art).zIndex,
        events: getComputedStyle(art).pointerEvents,
        artTop: art.getBoundingClientRect().top,
        artBottom: art.getBoundingClientRect().bottom,
        bandTop: band.getBoundingClientRect().top + Number.parseFloat(getComputedStyle(band).borderTopWidth),
        wallBottom: wall.bottom,
        featuredTop: box("#record [data-featured-line]").top,
        glow: { x: glow.left + glow.width / 2, y: glow.top + glow.height / 2 },
        wall: { x: wall.left + wall.width / 2, y: wall.top + wall.height / 2 },
        hallLeft: hall.left,
        hallRight: hall.right,
        arches: [...document.querySelectorAll("#record [data-hall-arch]")].map((el) => {
          const r = el.getBoundingClientRect();
          return { left: r.left, right: r.right, top: r.top, crownBottom: el.querySelector("svg")!.getBoundingClientRect().bottom };
        }),
        textTop: Math.min(...heading),
      };
    });
    // The pillar ruling: each arch line's pillars run down its box's edges, in the gutter, at least 4 px from the text
    // and on screen.
    expect(m.arches).toHaveLength(2);
    for (const a of m.arches) {
      expect(a.left, `pillar at ${a.left}, text from ${m.hallLeft}`).toBeLessThanOrEqual(m.hallLeft - 4);
      expect(a.right, `pillar at ${a.right}, text to ${m.hallRight}`).toBeGreaterThanOrEqual(m.hallRight + 4);
      expect(a.left).toBeGreaterThanOrEqual(0);
      expect(a.right).toBeLessThanOrEqual(width);
      // The crown never touches the band's top rule, and rises over the heading, never through it: it meets its
      // pillars within 4 px of the first line box, above its capitals.
      expect(a.top - m.bandTop).toBeGreaterThanOrEqual(7.5);
      expect(a.crownBottom, `crown to ${a.crownBottom}, text from ${m.textTop}`).toBeLessThanOrEqual(m.textTop + 4.5);
    }
    expect(m.z).toBe("-10");
    expect(m.events).toBe("none");
    // The room starts at the band's top edge, and its floor lies 10 px under the wall, above the featured line.
    expect(Math.abs(m.artTop - m.bandTop)).toBeLessThanOrEqual(1);
    expect(Math.abs(m.artBottom - (m.wallBottom + 10))).toBeLessThanOrEqual(1);
    expect(m.artBottom).toBeLessThanOrEqual(m.featuredTop);
    expect(Math.abs(m.glow.x - m.wall.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(m.glow.y - m.wall.y)).toBeLessThanOrEqual(1);
    expect((await measureFit(page)).overflow).toBe(0);
  });
}
