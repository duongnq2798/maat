import { expect, test, type Page, type Route } from "@playwright/test";
import { MAINNET_DECISIONS } from "../content/recorded-decisions";
import { LIVE_RPCS } from "../lib/live/rpc";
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

const CORS = { "access-control-allow-origin": "*" };

/**
 * Both RPC hosts failing as `down` says, with hold() and release() as fake-live-rpc.ts has them: every request from
 * hold() on waits for release().
 */
async function routeBaseDown(page: Page, down: "503" | "429" | "429 JSON" | "no answer") {
  let gate: Promise<void> | undefined;
  let open = () => {};
  const handler = async (route: Route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") {
      await route.fulfill({ status: 204, headers: { ...CORS, "access-control-allow-headers": "content-type", "access-control-allow-methods": "POST" } });
      return;
    }
    const held = gate !== undefined;
    if (gate) await gate;
    // A held request the page gave up on has nowhere to go: that failure is expected, so it is dropped.
    const done = (p: Promise<void>) => (held ? p.catch(() => {}) : p);
    if (down === "no answer") return done(route.abort("failed"));
    if (down === "503") return done(route.fulfill({ status: 503, headers: CORS, contentType: "text/plain", body: "Service Unavailable" }));
    if (down === "429") return done(route.fulfill({ status: 429, headers: CORS, contentType: "text/plain", body: "Too Many Requests" }));
    const body = request.postDataJSON() as { id?: unknown } | null;
    const id = body && !Array.isArray(body) ? (body.id ?? null) : null;
    return done(
      route.fulfill({
        status: 429,
        headers: CORS,
        contentType: "application/json",
        body: JSON.stringify({ jsonrpc: "2.0", id, error: { code: -32005, message: "Request exceeds defined limit" } }),
      }),
    );
  };
  for (const url of LIVE_RPCS) await page.route(`${url}/**`, handler);
  return {
    hold: () => void (gate = new Promise<void>((resolve) => (open = resolve))),
    release: () => {
      gate = undefined;
      open();
    },
  };
}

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

  // Base down, as a public RPC fails (both hosts alike): HTTP 503 (RPC_ERROR), HTTP 429 as text and as a JSON-RPC
  // error (RATE_LIMITED), and no answer at all (UNREACHABLE). The error card takes the strip's place, which has held the
  // tallest of the strip and every code's card since the first paint (StripPlace), so the Latest Decision under it, the
  // record's newest, does not move (run 4 measured CLS 0.0089 at 390 px and 0.0066 at 1440 px when the card grew over
  // the strip). Then Retry, with Base held for 1.5 s and still down: the strip comes back in the same place, and the card
  // after it.
  for (const [down, code] of [
    ["503", "RPC_ERROR"],
    ["429", "RATE_LIMITED"],
    ["429 JSON", "RATE_LIMITED"],
    ["no answer", "UNREACHABLE"],
  ] as const) {
    for (const [width, height] of [
      [360, 780],
      [375, 812],
      [390, 844],
      [412, 915],
      [768, 1024],
      [1440, 900],
    ] as const) {
      test(`at ${width}px nothing moves when Base fails with ${down} (${code}), as the error card takes the strip's place and Retry brings it back`, async ({ page }) => {
        const rpc = await routeBaseDown(page, down);
        await page.setViewportSize({ width, height });
        await page.goto("/fonts-first");
        await page.evaluate(() => Promise.allSettled([...document.fonts].map((f) => f.load())));
        const errors = collectErrors(page);
        await page.goto("/ledger");
        const card = page.locator("[data-ledger-error]");
        await expect(card.getByRole("alert")).toHaveText("Base could not be read.", { timeout: 30_000 });
        await expect(card.getByRole("link", { name: `What ${code} means` })).toBeVisible();
        await expect(page.locator("[data-latest-decision]")).toContainText("As recorded");
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(1_000);
        let seen = await shifts(page);
        console.log(`/ledger CLS with Base down (${down}) at ${width}px: ${seen.reduce((n, s) => n + s.value, 0).toFixed(4)}`, JSON.stringify(seen.slice(0, 4)));
        expect(seen).toEqual([]);

        rpc.hold();
        await card.getByRole("button", { name: "Retry" }).click();
        await expect(page.locator("[data-ledger-strip]")).toBeVisible();
        await page.waitForTimeout(1_500);
        rpc.release();
        await expect(card.getByRole("alert")).toBeVisible({ timeout: 30_000 });
        await page.waitForTimeout(1_000);
        seen = await shifts(page);
        expect(seen).toEqual([]);
        expect(errors.filter((e) => !/Failed to load resource|net::ERR_FAILED/.test(e))).toEqual([]);
      });
    }
  }
});
