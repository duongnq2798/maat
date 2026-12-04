import { expect, type Page, type Route, test } from "@playwright/test";
import { routeLiveRpc } from "./fake-live-rpc";
import { installFakeChain, RPC_HOSTS } from "./fake-rpc";
import { recordedScenario } from "./recorded-chain";

// The owner's report of 2026-12-04: at 1860 px the hero's second row ended its left column (the strip, its links and
// the quote of Claude's reason) some 560 px above its right one (the Weighbook and the engine card), leaving a white
// band under the quote. From xl the two columns of that row now end together, and the engine card is the hero's last
// row, the width of both (components/sections/Hero.tsx). Every desktop width from 1280 px lays the hero out at the same
// 1240 px frame, so three widths stand for all of them.
const WIDTHS = [1280, 1440, 1920] as const;
/** How far apart the two columns' last lines may end, in px. */
const LEVEL = 24;
/** The tallest band of a hero column that may hold nothing drawn, in px. */
const GAP_MAX = 80;

/** Answers the vault's reads (the batched calls and eth_getLogs) from the recorded chain; the strip's fake answers the rest. */
async function routeVault(page: Page) {
  let answer: ((route: Route) => Promise<void>) | undefined;
  const capture = { route: async (_match: unknown, handler: (route: Route) => Promise<void>) => void (answer = handler) };
  await installFakeChain(capture as unknown as Page, recordedScenario());
  await page.route(
    (url) => RPC_HOSTS.includes(url.host),
    async (route) => {
      const request = route.request();
      if (request.method() !== "POST") return route.fallback();
      const body = request.postDataJSON() as { method?: string } | unknown[] | null;
      if (Array.isArray(body) || (body as { method?: string } | null)?.method === "eth_getLogs") return answer!(route);
      return route.fallback();
    },
  );
}

/**
 * The hero as drawn. "Drawn" is a visible element with no element children (a line of text, a mark, an icon), an svg,
 * or a box with a background or a border, whose edge the eye reads as a line. For row 2's grid items on each side (an
 * item spanning both is "span"): the bottom of the last thing drawn in that column. For each column of row 2, from the
 * row's top to the lower column's end: the tallest vertical band that nothing drawn in that half covers. Over the whole
 * hero: the tallest band that nothing drawn covers at any x. Bands are given with where they start, from the top of the
 * page.
 */
function readHero(page: Page) {
  return page.evaluate(() => {
    const visible = (el: Element) => {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return false;
      const cs = getComputedStyle(el);
      return cs.visibility !== "hidden" && cs.display !== "none" && Number(cs.opacity) > 0;
    };
    const boxed = (el: Element) => {
      const cs = getComputedStyle(el);
      const bg = cs.backgroundColor !== "rgba(0, 0, 0, 0)" && cs.backgroundColor !== "transparent";
      const border = ["top", "right", "bottom", "left"].some(
        (s) => parseFloat(cs.getPropertyValue(`border-${s}-width`)) > 0 && cs.getPropertyValue(`border-${s}-style`) !== "none",
      );
      return bg || border;
    };
    const drawn = (root: Element) =>
      [root, ...root.querySelectorAll("*")].filter((el) => {
        if (!visible(el)) return false;
        if (el.tagName.toLowerCase() === "svg") return true;
        return el.closest("svg") === null && (el.children.length === 0 || boxed(el));
      });

    const row = document.querySelector('#top [data-hero-row="second"]')!;
    const r = row.getBoundingClientRect();
    const mid = r.left + r.width / 2;
    const sides: Record<"left" | "right" | "span", { top: number; bottom: number }[]> = { left: [], right: [], span: [] };
    for (const item of row.children) {
      if (!visible(item)) continue;
      const b = item.getBoundingClientRect();
      const side = b.right <= mid ? "left" : b.left >= mid ? "right" : "span";
      sides[side].push({ top: b.top, bottom: Math.max(...drawn(item).map((el) => el.getBoundingClientRect().bottom)) });
    }
    const end = (s: { bottom: number }[]) => (s.length ? Math.max(...s.map((x) => x.bottom)) : 0);
    const left = end(sides.left);
    const right = end(sides.right);

    const hero = document.querySelector("#top .wrap")!;
    const all = drawn(hero)
      .filter((el) => !el.matches(".wrap, [data-hero-row]"))
      .map((el) => el.getBoundingClientRect());
    const first = Math.min(...all.map((b) => b.top));
    const band = (keep: (b: DOMRect) => boolean, from: number, until: number) => {
      const spans = all
        .filter((b) => keep(b) && b.bottom > from && b.top < until)
        .map((b) => [Math.max(b.top, from), Math.min(b.bottom, until)] as const)
        .sort((a, b) => a[0] - b[0]);
      let reach = from;
      let widest = { px: 0, from: 0 };
      for (const [top, bottom] of [...spans, [until, until] as const]) {
        if (top - reach > widest.px) widest = { px: top - reach, from: reach };
        reach = Math.max(reach, bottom);
      }
      return { px: Math.round(widest.px), from: Math.round(widest.from + window.scrollY) };
    };
    const columnsEnd = Math.max(left, right);
    const heroBox = hero.getBoundingClientRect();
    const heroMid = heroBox.left + heroBox.width / 2;
    return {
      left: Math.round(left),
      right: Math.round(right),
      spanTop: sides.span.length ? Math.round(Math.min(...sides.span.map((x) => x.top))) : null,
      gapLeft: band((b) => b.left < heroMid, r.top, columnsEnd),
      gapRight: band((b) => b.right > heroMid, r.top, columnsEnd),
      gapAcross: band(() => true, first, Math.max(...all.map((b) => b.bottom))),
    };
  });
}

for (const width of WIDTHS) {
  test(`at ${width} px the hero's second row ends both columns together, with no empty band in the hero`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await routeLiveRpc(page, "weekend");
    await routeVault(page);
    await page.goto("/");
    await expect(page.locator("#top [data-vault-card]")).toHaveAttribute("data-vault-card", "live");
    await page.evaluate(() => document.fonts.ready);
    const m = await readHero(page);
    // Both columns hold something, and the last things drawn in them end within LEVEL px of each other.
    expect(m.left, JSON.stringify(m)).toBeGreaterThan(0);
    expect(m.right, JSON.stringify(m)).toBeGreaterThan(0);
    expect(Math.abs(m.left - m.right), JSON.stringify(m)).toBeLessThanOrEqual(LEVEL);
    // Whatever spans both columns (the engine card) starts under both of them.
    if (m.spanTop !== null) expect(m.spanTop, JSON.stringify(m)).toBeGreaterThanOrEqual(Math.max(m.left, m.right));
    // No band of either column of row 2, from the row's top to its end, is taller than GAP_MAX px and empty, and no
    // band of the whole hero, from its first line to its last, is either.
    expect(m.gapLeft.px, JSON.stringify(m)).toBeLessThanOrEqual(GAP_MAX);
    expect(m.gapRight.px, JSON.stringify(m)).toBeLessThanOrEqual(GAP_MAX);
    expect(m.gapAcross.px, JSON.stringify(m)).toBeLessThanOrEqual(GAP_MAX);
  });
}
