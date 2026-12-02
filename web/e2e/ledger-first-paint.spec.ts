import { expect, test, type Page } from "@playwright/test";
import { MAINNET_DECISIONS } from "../content/recorded-decisions";
import { installFakeChain } from "./fake-rpc";
import { collectErrors } from "./helpers";
import { recordedScenario, withNewerRefusal } from "./recorded-chain";

// /ledger's first paint is its final layout (redesign "One Balance", L2): the static HTML holds every block at the
// size it settles at, so nothing on screen moves while Base answers. The fake RPC serves the vault as this build
// records it (e2e/recorded-chain.ts), each answer 250 ms late, as a public RPC is.

interface Shift {
  value: number;
  at: number;
  sources: string[];
}

/** Records every layout shift without recent input from the first paint on, with what moved. */
async function watchShifts(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { shifts: Shift[] };
    w.shifts = [];
    new PerformanceObserver((list) => {
      for (const e of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean; sources?: { node?: Node; previousRect: DOMRectReadOnly; currentRect: DOMRectReadOnly }[] })[]) {
        if (e.hadRecentInput) continue;
        w.shifts.push({
          value: e.value,
          at: Math.round(e.startTime),
          sources: (e.sources ?? []).map((s) => {
            const el = s.node instanceof Element ? s.node : s.node?.parentElement;
            const name = el ? `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ""} "${(el.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 40)}"` : "text";
            return `${name} ${Math.round(s.previousRect.y)}→${Math.round(s.currentRect.y)}`;
          }),
        });
      }
    }).observe({ type: "layout-shift", buffered: true });
  });
}

const shifts = (page: Page) => page.evaluate(() => (window as unknown as { shifts: Shift[] }).shifts);

test.describe("/ledger's first paint is its final layout", () => {
  test.beforeEach(async ({ page }) => {
    await watchShifts(page);
    // The agent journal on GitHub: an index with no day in it, so no spec waits on the network and no fetch fails (a 404
    // is a console error, which the spec counts).
    await page.route("https://raw.githubusercontent.com/**", (route) =>
      route.request().url().endsWith("/index.json")
        ? route.fulfill({
            status: 200,
            headers: { "access-control-allow-origin": "*" },
            contentType: "application/json",
            body: JSON.stringify({ days: [], head: `0x${"0".repeat(64)}`, rows: 0, v: 1 }),
          })
        : route.fulfill({ status: 404, headers: { "access-control-allow-origin": "*" }, body: "404: Not Found" }),
    );
  });

  // The recorded chain, whose newest Decision is the record's; and a newer refusal read from Base, sent by the executor,
  // whose card has another reason, code and sender than the record's newest: the card's place holds either.
  for (const newer of [null, "MULTIPLIER_COOLDOWN"] as const) {
    for (const [width, height] of [
      [390, 844],
      [768, 1024],
      [1440, 900],
    ] as const) {
      test(`at ${width}px nothing moves from the first paint to the finished read${newer ? `, with a newer ${newer} refusal` : ""}`, async ({ page }) => {
        const scenario = recordedScenario({ delayMs: 250 });
        await installFakeChain(page, newer ? withNewerRefusal(scenario, newer) : scenario);
        await page.setViewportSize({ width, height });
        // Geist first, from a page that reads nothing (the site's 404): this spec is about Base's answers landing. A face
        // that arrives after the first paint moves every page's text, the nav's included, so it is not /ledger's to gate
        // here; the strip and the card keep their size in the fallback face too (measured in PR #162).
        await page.goto("/fonts-first");
        // allSettled: a fallback face's local() source (Arial) is missing on Linux runners, and its load() rejects.
        await page.evaluate(() => Promise.allSettled([...document.fonts].map((f) => f.load())));
        const errors = collectErrors(page);
        await page.goto("/ledger");
        const decisions = page.getByRole("list", { name: "Mainnet decisions" }).getByRole("listitem");
        await expect(decisions).toHaveCount(MAINNET_DECISIONS.value.length + (newer ? 1 : 0), { timeout: 30_000 });
        if (newer) await expect(page.locator("[data-latest-decision]")).toContainText(newer);
        await expect(page.getByText(/Reading the vault's history/)).toHaveCount(0, { timeout: 30_000 });
        await expect(page.getByText("Checking rationale…")).toHaveCount(0);
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(1_000);
        const seen = await shifts(page);
        const cls = seen.reduce((n, s) => n + s.value, 0);
        test.info().annotations.push({ type: "CLS", description: `${width}px: ${cls.toFixed(4)} over ${seen.length} shifts` });
        console.log(`/ledger CLS at ${width}px: ${cls.toFixed(4)}`, JSON.stringify(seen.sort((a, b) => b.value - a.value).slice(0, 4)));
        expect(seen).toEqual([]);
        // The card's own links end on its right edge, under the jump link "All N Decisions", wherever they share the
        // time's line: never mid-card on a wide screen (review V2). On a phone they wrap under the time.
        const links = await page.locator("[data-latest-decision]").evaluate((card) => {
          const jump = card.querySelector('a[href="#decisions"]')!.getBoundingClientRect();
          const line = card.querySelector("[data-latest-links-line]")!;
          const time = line.firstElementChild!.getBoundingClientRect();
          const own = line.lastElementChild!.getBoundingClientRect();
          return { sameLine: Math.abs(own.top - time.top) < 2, offRight: Math.round(Math.abs(own.right - jump.right)), offLeft: Math.round(own.left - time.left) };
        });
        if (width >= 768) expect(links).toMatchObject({ sameLine: true, offRight: 0 });
        else expect(links.sameLine ? links.offRight : links.offLeft).toBe(0);
        expect(errors).toEqual([]);
      });
    }
  }
});
