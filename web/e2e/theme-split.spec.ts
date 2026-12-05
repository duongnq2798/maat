import { expect, type Page, test } from "@playwright/test";
import { routeLiveRpc } from "./fake-live-rpc";

// The theme split (spec 2026-12-03, the Night Hall's amendment 1, sections 1 and 11, as the paper redesign's amendment 2
// amends it, ruling M1): `/` is white paper only, with Base Blue as its one accent and ember for a no. Its night band
// retired with PLAN PR 4: 01 #record, under the hero, is a paper section. Night lives on in /ledger's and /ledger/<n>'s
// hall bands. e2e/fake-live-rpc.ts answers the reads the landing still makes.

const NIGHT = "rgb(8, 11, 24)";
const NIGHT_2 = "rgb(15, 20, 39)";
const WHITE = "rgb(255, 255, 255)";
const BASE_BLUE = "rgb(0, 0, 255)";
const PASS_LIT = "rgb(157, 174, 255)";
const LAMP_PASS = "rgb(77, 107, 255)";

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

test("the landing is paper from the body out, with no night world: #record is paper too (amendment 2, ruling M1)", async ({ page }) => {
  await landing(page, 1440);
  const s = await page.evaluate(() => ({
    bg: getComputedStyle(document.body).backgroundColor,
    scheme: getComputedStyle(document.documentElement).colorScheme,
    worlds: document.querySelectorAll("[data-world]").length,
    record: getComputedStyle(document.querySelector("#record")!).backgroundColor,
    theme: [...document.querySelectorAll('meta[name="theme-color"]')].map((m) => m.getAttribute("content")),
  }));
  expect(s.bg).toBe(WHITE);
  expect(s.scheme).not.toBe("dark");
  expect(s.worlds).toBe(0);
  expect(s.record).toBe("rgba(0, 0, 0, 0)");
  expect(s.theme).not.toContain("#080B18");
  // The H1 keeps its words, its accent in Base Blue on paper (section 12).
  await expect(page.locator("#top h1 .text-accent")).toHaveCSS("color", BASE_BLUE);
  // Since the paper redesign (PLAN section 2) the paper itself is the hero's ground: no tick ruler.
  await expect(page.locator("#top [data-ruler]")).toHaveCount(0);
  // The record's rule is the day card's: 1 px of ink across its frame.
  await expect(page.locator("#record .ps-meta")).toHaveCSS("border-top", "1px solid rgb(11, 13, 18)");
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
  // Over the record, the nav's line is the paper's light line.
  await expect.poll(() => nav.evaluate((el) => getComputedStyle(el).borderBottomColor)).toBe("rgb(230, 232, 236)");
});

test("no element on the landing has a night ground", async ({ page }) => {
  await landing(page, 1440);
  const night = await page.evaluate(
    ([a, b]) =>
      [...document.querySelectorAll("body *")]
        .filter((el) => [a, b].includes(getComputedStyle(el).backgroundColor))
        .map((el) => el.outerHTML.slice(0, 120)),
    [NIGHT, NIGHT_2],
  );
  expect(night).toEqual([]);
});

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
          const onNight = dark(ground(el));
          const banned = onNight ? [blue] : [lit, lamp];
          const hit = paints.find((p) => banned.includes(p));
          if (hit) out.push(`${onNight ? "dark" : "paper"} ${hit} ${el.outerHTML.slice(0, 100)}`);
        }
        return out;
      },
      [BASE_BLUE, PASS_LIT, LAMP_PASS],
    );
    expect(found).toEqual([]);
  });
}

test("keyboard focus rings in Base Blue on paper, the record's tiles included", async ({ page }) => {
  await landing(page, 1440);
  await page.keyboard.press("Tab");
  const ring = await page.evaluate(() => {
    const el = document.activeElement as HTMLElement;
    const s = getComputedStyle(el);
    return { cls: el.className, color: s.outlineColor, style: s.outlineStyle };
  });
  expect(ring).toEqual({ cls: "skip-link", color: BASE_BLUE, style: "solid" });
  const tile = page.locator("#record [data-tile]").first();
  await tile.focus();
  expect(await tile.evaluate((el) => getComputedStyle(el).outlineColor)).toBe(BASE_BLUE);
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
