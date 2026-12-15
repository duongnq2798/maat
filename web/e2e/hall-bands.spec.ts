import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { DECISION_PAGES } from "../content/decision-pages";
import { RECORD_BAND_DAYS } from "../lib/sigil/band";
import { RECORDED_SIGILS } from "../lib/sigil/record";
import { installFakeChain } from "./fake-rpc";
import { collectErrors, measureFit } from "./helpers";
import { recordedScenario } from "./recorded-chain";

// The hall bands of the light pages (spec 2026-12-03, the Night Hall, section 5; amendment 1, section 1.2): a night
// strip under the Nav of /ledger/<n> with that Decision's mark, and of /ledger with every recorded mark. Each is a band,
// not a cover: its height is measured, it never scrolls the page sideways, and axe finds nothing in it.

const NIGHT = "rgb(8, 11, 24)";

/** The band's box, its ground, and whether its edges are the hard 1 px night-line rules of amendment 1, section 1.4. */
const bandOf = (page: Page, kind: "decision" | "record") =>
  page.locator(`[data-hall-band="${kind}"]`).evaluate((el) => {
    const s = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    return { top: r.top + window.scrollY, height: r.height, ground: s.backgroundColor, edges: [s.borderTopWidth, s.borderBottomWidth], image: s.backgroundImage };
  });

/** Routes GitHub's journal reads to an empty index, so /ledger reads nothing from outside the test. */
async function quietJournal(page: Page) {
  await page.route("https://raw.githubusercontent.com/**", (route) =>
    route.fulfill({
      status: 200,
      headers: { "access-control-allow-origin": "*" },
      contentType: "application/json",
      body: JSON.stringify({ days: [], head: `0x${"0".repeat(64)}`, rows: 0, v: 1 }),
    }),
  );
}

// The band's size, from the spec: 160-180 px at 390, 200-240 px at 1440; the mark 120 px below sm and 160 px from it.
for (const [width, height, min, max, mark] of [
  [390, 844, 160, 180, 120],
  [1440, 900, 200, 240, 160],
] as const) {
  test.describe(`/ledger/<n>'s band at ${width}px`, () => {
    test.use({ viewport: { width, height } });

    for (const p of DECISION_PAGES) {
      test(`Decision ${p.n}: a night band ${min}-${max} px tall, first under the Nav, its ${mark} px mark standing on its floor`, async ({ page }) => {
        const errors = collectErrors(page);
        await page.goto(`/ledger/${p.n}`);
        const band = await bandOf(page, "decision");
        expect(band.ground).toBe(NIGHT);
        expect(band.edges).toEqual(["1px", "1px"]);
        expect(band.image).toBe("none");
        expect(band.height, `band height ${band.height}`).toBeGreaterThanOrEqual(min);
        expect(band.height, `band height ${band.height}`).toBeLessThanOrEqual(max);
        // First in main, above the h1.
        const h1 = await page.getByRole("heading", { level: 1 }).evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
        expect(h1).toBeGreaterThan(band.top + band.height);
        const svg = page.locator("[data-hall-band='decision'] svg[data-sigil-kind]");
        const box = (await svg.boundingBox())!;
        expect(Math.round(box.width)).toBe(mark);
        expect(Math.round(box.height)).toBe(mark);
        // The niche stands on the band's floor: its bottom is the band's bottom, less the 1 px rule.
        const niche = (await page.locator("[data-band-niche]").boundingBox())!;
        expect(Math.abs(niche.y + niche.height - (band.top + band.height - 1))).toBeLessThanOrEqual(1);
        // Every word inside the band, none clipped by it.
        for (const sel of ["[data-band-recorded]", "[data-band-verdict]", "[data-band-code]", "[data-band-sender]"]) {
          const b = (await page.locator(sel).boundingBox())!;
          expect(b.y, sel).toBeGreaterThanOrEqual(band.top);
          expect(b.y + b.height, sel).toBeLessThanOrEqual(band.top + band.height);
          expect(b.x + b.width, sel).toBeLessThanOrEqual(width);
        }
        expect(await measureFit(page)).toEqual({ overflow: 0, clipped: [] });
        expect(errors).toEqual([]);
      });
    }
  });
}

for (const width of [320, 360, 768]) {
  test(`/ledger/<n>'s band fits at ${width}px: no sideways scroll, every word inside it`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    for (const p of DECISION_PAGES) {
      await page.goto(`/ledger/${p.n}`);
      expect(await measureFit(page), `Decision ${p.n}`).toEqual({ overflow: 0, clipped: [] });
      const band = await bandOf(page, "decision");
      const words = await page.locator("[data-hall-band='decision'] p").boundingBox();
      expect(words!.y + words!.height, `Decision ${p.n}`).toBeLessThanOrEqual(band.top + band.height);
      // No line starts with the middle dot, and the code's closing bracket never stands on a line alone.
      expect(await page.locator("[data-band-word]").evaluate((el) => el.getClientRects().length), `Decision ${p.n}`).toBe(1);
      // The reason moves to its own line whole when the word and it do not fit on one.
      const [w, r] = await Promise.all(["[data-band-word]", "[data-band-reason]"].map((s) => page.locator(s).boundingBox()));
      // (An inline block's box and an inline span's differ in height, so "on a later line" is "starts below the word's middle".)
      if (r!.y > w!.y + w!.height / 2) expect(Math.round(r!.x), `Decision ${p.n}`).toBe(Math.round(w!.x));
      const bracket = await page.locator("[data-band-code]").evaluate((el) => {
        const text = el.lastChild!;
        const at = (i: number) => {
          const r = document.createRange();
          r.setStart(text, i);
          r.setEnd(text, i + 1);
          return Math.round(r.getBoundingClientRect().top);
        };
        const n = text.textContent!.length;
        return n < 2 ? 0 : at(n - 1) - at(n - 2);
      });
      expect(bracket, `Decision ${p.n}`).toBe(0);
    }
  });
}

test("/ledger/<n>'s band passes axe, in the night tone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const p of DECISION_PAGES) {
    await page.goto(`/ledger/${p.n}`);
    const { violations } = await new AxeBuilder({ page }).include("[data-hall-band]").analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `Decision ${p.n}`).toEqual([]);
  }
});

for (const [width, height, rows] of [
  [390, 844, 3],
  [768, 1024, 2],
  [1440, 900, 1],
] as const) {
  test.describe(`/ledger's band at ${width}px`, () => {
    test.use({ viewport: { width, height } });

    test(`holds every recorded mark as a link to its page, in ${["one row", "two rows", "three rows"][rows - 1]}, first under the Nav`, async ({ page }) => {
      await quietJournal(page);
      await installFakeChain(page, recordedScenario({ delayMs: 250 }));
      const errors = collectErrors(page);
      await page.goto("/ledger");
      const band = await bandOf(page, "record");
      expect(band.ground).toBe(NIGHT);
      expect(band.edges).toEqual(["1px", "1px"]);
      const h1 = await page.getByRole("heading", { level: 1, name: "Mainnet ledger" }).evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
      expect(h1).toBeGreaterThan(band.top + band.height);
      const links = page.locator("[data-hall-band='record'] a[data-band-mark]");
      await expect(links).toHaveCount(DECISION_PAGES.length);
      for (const [i, s] of RECORDED_SIGILS.entries()) {
        await expect(links.nth(i)).toHaveAttribute("href", `/ledger/${s.n}`);
        await expect(links.nth(i)).toHaveAccessibleName(s.name);
      }
      // Rows of marks: the distinct tops of the marks.
      const tops = await links.evaluateAll((els) => [...new Set(els.map((e) => Math.round(e.getBoundingClientRect().top)))]);
      expect(tops, `mark rows at ${width}px`).toHaveLength(rows);
      // A day's marks never split across two rows.
      for (const day of RECORD_BAND_DAYS) {
        const dayTops = await page
          .locator(`[data-band-day="${day.iso}"] a`)
          .evaluateAll((els) => [...new Set(els.map((e) => Math.round(e.getBoundingClientRect().top)))]);
        expect(dayTops, day.label).toHaveLength(1);
      }
      // Each link is a 44 px target at the least.
      for (const b of await links.evaluateAll((els) => els.map((e) => e.getBoundingClientRect()))) {
        expect(b.width).toBeGreaterThanOrEqual(44);
        expect(b.height).toBeGreaterThanOrEqual(44);
      }
      expect(await measureFit(page)).toEqual({ overflow: 0, clipped: [] });
      const { violations } = await new AxeBuilder({ page }).include("[data-hall-band]").analyze();
      expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
      // The timeline's rows of recorded Decisions carry their 28 px mark, once Base is read.
      const rows28 = page.locator("[data-row-mark] svg");
      await expect(rows28).toHaveCount(DECISION_PAGES.length, { timeout: 30_000 });
      const first = (await rows28.first().boundingBox())!;
      expect(Math.round(first.width)).toBe(28);
      expect(errors).toEqual([]);
    });
  });
}

test("/ledger's band fits at 320px with no sideways scroll", async ({ page }) => {
  await quietJournal(page);
  await installFakeChain(page, recordedScenario({ delayMs: 250 }));
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("/ledger");
  expect(await measureFit(page)).toEqual({ overflow: 0, clipped: [] });
});
