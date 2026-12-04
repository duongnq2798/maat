import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { SIEVE } from "../content/rehearsal";
import { routeLiveRpc } from "./fake-live-rpc";
import { collectErrors } from "./helpers";

// Rehearsal (Night Hall amendment 1, section 4 L8; chart C6 of section 5): the sieve's grid is 11 dots a row at 320 and
// 390 and 17 at 768 and 1440, its 5 filled dots share the bottom row, every stage stays inside the card, the page never
// scrolls sideways, the pipes stay level with that bottom row from md, and the tiles' columns end together (owner rule:
// no white gaps). The same component stands on /proof.

const rehearsal = (page: Page) => page.locator("#rehearsal");

/** The sieve's columns, its filled dots' row, and the pipes' and tiles' boxes. */
const measure = (page: Page) =>
  page.evaluate(() => {
    const root = document.querySelector("#rehearsal")!;
    const dots = [...root.querySelector(".sv-dots")!.querySelectorAll<HTMLElement>(".sv-d")].map((d) => d.getBoundingClientRect());
    const columns = new Set(dots.map((r) => Math.round(r.left))).size;
    const last = dots[dots.length - 1]!;
    const filled = [...root.querySelector(".sv-dots")!.querySelectorAll<HTMLElement>(".sv-f")].map((d) => Math.round(d.getBoundingClientRect().top));
    // The "let through" words beside the big 0, as line boxes: one line at every width.
    const end = root.querySelector(".sv-end")!;
    const words = document.createRange();
    words.selectNodeContents(end.lastChild!);
    const pipes = [...root.querySelectorAll(".sv-pipe")].map((p) => p.getBoundingClientRect());
    const tiles = [...root.querySelectorAll("[data-rehearsal-tile]")].map((t) => t.getBoundingClientRect());
    return {
      columns,
      overflow: Math.max(...[...root.querySelectorAll("[data-sieve] > *")].map((k) => k.getBoundingClientRect().right)) - root.querySelector("[data-sieve]")!.getBoundingClientRect().right,
      filledRows: new Set(filled).size,
      endLines: words.getClientRects().length,
      lastMid: last.top + last.height / 2,
      pipes: pipes.map((p) => ({ mid: p.top + p.height / 2, w: p.width, h: p.height })),
      tiles: tiles.map((t) => ({ top: t.top, bottom: t.bottom })),
    };
  });

for (const [path, width, height, cols] of [
  ["/", 320, 700, 11],
  ["/", 390, 844, 11],
  ["/", 768, 1024, 17],
  ["/", 1440, 900, 17],
  ["/proof", 390, 844, 11],
  ["/proof", 768, 1024, 17],
  ["/proof", 1440, 900, 17],
] as const) {
  test(`${path} at ${width} px: the sieve has ${cols} dots a row and fits`, async ({ page }) => {
    const errors = collectErrors(page);
    await page.setViewportSize({ width, height });
    await routeLiveRpc(page, "weekend");
    await page.goto(path);
    await rehearsal(page).scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await expect(rehearsal(page).locator(".sv-dots").first().locator(".sv-d")).toHaveCount(SIEVE.proposals);
    const m = await measure(page);
    expect(m.columns).toBe(cols);
    // The 5 filled dots sit together on the bottom row, never split by a short last row.
    expect(m.filledRows).toBe(1);
    expect(m.endLines).toBe(1);
    // Every stage stays inside the card's content box.
    expect(m.overflow).toBeLessThanOrEqual(0);
    if (width >= 768) {
      // From md the pipes run across, level with the bottom row of dots, where the filled ones sit; the tiles stand side by side from md and end together.
      for (const p of m.pipes) {
        expect(p.w).toBeGreaterThanOrEqual(40);
        expect(Math.abs(p.mid - m.lastMid)).toBeLessThanOrEqual(1);
      }
      expect(Math.abs(m.tiles[0]!.top - m.tiles[1]!.top)).toBeLessThanOrEqual(1);
      expect(Math.abs(m.tiles[0]!.bottom - m.tiles[1]!.bottom)).toBeLessThanOrEqual(1);
    } else {
      for (const p of m.pipes) expect(p.h).toBeGreaterThan(p.w);
    }
    expect(errors).toEqual([]);
  });
}

// On /proof since the paper redesign (PLAN PR 2): the Weighbook's home, with the rehearsal it leads down to.
test("/proof's Weighbook rows 3 and 4 lead down to the rehearsal, and the section has no serious axe finding", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await routeLiveRpc(page, "weekend");
  await page.goto("/proof");
  for (const row of ["red-team", "fuzz"]) {
    const down = page.locator(`[data-wb-row="${row}"] a[data-wb-down]`);
    await expect(down).toHaveAttribute("href", "#rehearsal");
    await expect(down).toHaveAccessibleName("In rehearsal");
  }
  await page.locator('[data-wb-row="red-team"] a[data-wb-down]').click();
  await expect(page).toHaveURL(/#rehearsal$/);
  await expect(rehearsal(page).getByRole("heading", { level: 2 })).toBeInViewport();
  const { violations } = await new AxeBuilder({ page }).include("#rehearsal").analyze();
  expect(violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.id)).toEqual([]);
});
