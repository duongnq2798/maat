import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Locator, type Page, type Route, test } from "@playwright/test";
import { RECORDED_CALLDATA } from "../content/recorded-calldata";
import { WEIGHBOOK_LINKS } from "../content/weighbook";
import { routeLiveRpc } from "./fake-live-rpc";
import { installFakeChain, RPC_HOSTS, type FakeScenario } from "./fake-rpc";
import { collectErrors } from "./helpers";
import { recordedScenario } from "./recorded-chain";

// The Weighbook (components/sections/Weighbook.tsx, plan "First glance" of 2026-12-02, PR C): what a judge's first
// screen holds, its lamp, its stillness, its contrast and its links. The live strip reads the recorded weekend of
// e2e/fake-live-rpc.ts; the vault, where a test reads it, answers from the recorded chain of e2e/recorded-chain.ts.
const OUT = fileURLToPath(new URL("../out/", import.meta.url));

const bottom = (l: Locator) => l.evaluate((el) => el.getBoundingClientRect().bottom);
const book = (page: Page) => page.locator("#top [data-weighbook]");
const row = (page: Page, id: string) => book(page).locator(`[data-wb-row="${id}"]`);

/** Answers the vault's reads (the batched calls and eth_getLogs) from a fake chain; the strip's fake answers the rest. */
async function routeVault(page: Page, chain: FakeScenario = recordedScenario()) {
  let answer: ((route: Route) => Promise<void>) | undefined;
  const capture = { route: async (_match: unknown, handler: (route: Route) => Promise<void>) => void (answer = handler) };
  await installFakeChain(capture as unknown as Page, chain);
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

const proofBook = (page: Page) => page.locator("main [data-weighbook]");
const proofRow = (page: Page, id: string) => proofBook(page).locator(`[data-wb-row="${id}"]`);

// The Weighbook's first-screen pins live on /proof since the Night Hall's amendment 1 (ruling A3, section 11): the
// landing's first screen holds the finding (e2e/instrument.spec.ts), and /proof still leads with the Weighbook under its
// H1. Row 2 prints one sender split at every width, the wide one.
test("on /proof at 390x844 the first screen holds the H1, the Weighbook's rounds with their line, and row 2's counts, split and lamp", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/proof");
  const parts: [string, Locator][] = [
    ["H1", page.getByRole("heading", { level: 1 })],
    ["Weighbook header", proofBook(page).locator(".wb-head")],
    ["row 1", proofRow(page, "rounds")],
    ["rounds line", proofRow(page, "rounds").locator("[data-rounds-line]")],
    ["row 2 counts", proofRow(page, "decisions").locator(".wb-big").first()],
    ["row 2 split", proofRow(page, "decisions").locator("[data-wb-senders]")],
    ["row 2 lamp", proofRow(page, "decisions").locator("[data-wb-lamp]")],
  ];
  for (const [name, l] of parts) expect.soft(await bottom(l), name).toBeLessThanOrEqual(844);
  await expect(proofRow(page, "decisions").locator("[data-wb-split]")).toHaveCount(0);
  // No label is cut: the fork rows' plates are whole, and nothing scrolls sideways.
  for (const id of ["red-team", "fuzz"]) {
    const plate = proofRow(page, id).locator("[data-wb-plate]");
    expect(await plate.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});

test("on /proof at 1440x900 all four rows are in the first screen, under the H1", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/proof");
  await expect(proofBook(page).locator("[data-wb-row]")).toHaveCount(4);
  for (const id of ["rounds", "decisions", "red-team", "fuzz"]) expect.soft(await bottom(proofRow(page, id)), id).toBeLessThanOrEqual(900);
});

test("on the landing the Weighbook follows the hero's key below xl and heads the hero's second row beside the strip from xl", async ({ page }) => {
  await routeLiveRpc(page, "weekend");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  const box = (l: Locator) => l.evaluate((el) => el.getBoundingClientRect().toJSON() as DOMRect);
  const [key, wb, strip, finding] = await Promise.all([
    box(page.locator("#top [data-hero-key]")),
    box(book(page)),
    box(page.locator("#top [data-live-strip]")),
    box(page.locator("#top [data-hero-finding]")),
  ]);
  // Right column, under the finding; the strip on the left, under the key, their tops level.
  expect(wb.left).toBeGreaterThan(strip.right);
  expect(wb.top).toBeGreaterThanOrEqual(finding.bottom);
  expect(strip.top).toBeGreaterThanOrEqual(key.bottom);
  expect(Math.abs(wb.top - strip.top)).toBeLessThanOrEqual(2);
  // Row 2's way down to the wall of marks lands on it.
  const down = row(page, "decisions").locator("a[data-wb-down]");
  await expect(down).toHaveAttribute("href", "#record");
  await expect(down).toHaveAccessibleName("On the record");
  await expect(page.locator("#record")).toHaveCount(1);
});

test("row 2's lamp says recorded until Base is read, then live with the block, and the counts never move", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await routeLiveRpc(page, "weekend");
  await routeVault(page);
  await page.goto("/");
  const lamp = row(page, "decisions").locator("[data-wb-lamp]");
  const counts = row(page, "decisions").locator(".wb-big").first();
  const before = await counts.textContent();
  await expect(lamp).toHaveAttribute("data-wb-lamp", "live", { timeout: 60_000 });
  await expect(lamp).toContainText(/^Base · live to block [\d,]+$/);
  expect(await counts.textContent()).toBe(before);
});

test("row 2's lamp keeps the recorded counts and offers a new read when Base cannot be read", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await routeLiveRpc(page, "weekend");
  await page.route(
    (url) => RPC_HOSTS.includes(url.host),
    async (route) => {
      const body = route.request().method() === "POST" ? (route.request().postDataJSON() as { method?: string } | unknown[] | null) : null;
      if (Array.isArray(body) || (body as { method?: string } | null)?.method === "eth_getLogs") return route.fulfill({ status: 503, body: "unavailable" });
      return route.fallback();
    },
  );
  await page.goto("/");
  const lamp = row(page, "decisions").locator("[data-wb-lamp]");
  await expect(lamp).toHaveAttribute("data-wb-lamp", "recorded", { timeout: 60_000 });
  await expect(lamp).toContainText("Base unreachable · recorded counts");
  await expect(lamp.getByRole("button", { name: "Read again" })).toBeVisible();
});

for (const [width, height] of [
  [390, 844],
  [1440, 900],
] as const) {
  test(`at ${width}x${height} nothing in the Weighbook or under it moves while the page loads and Base is read (CLS 0)`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/fonts-first");
    await page.evaluate(() => Promise.allSettled([...document.fonts].map((f) => f.load())));
    await page.addInitScript(() => {
      const w = window as unknown as { shifts: number[] };
      w.shifts = [];
      new PerformanceObserver((list) => {
        for (const e of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[]) if (!e.hadRecentInput) w.shifts.push(e.value);
      }).observe({ type: "layout-shift", buffered: true });
    });
    await routeLiveRpc(page, "weekend");
    await routeVault(page);
    await page.goto("/");
    await expect(row(page, "decisions").locator("[data-wb-lamp]")).toHaveAttribute("data-wb-lamp", "live", { timeout: 60_000 });
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    expect(await page.evaluate(() => (window as unknown as { shifts: number[] }).shifts)).toEqual([]);
  });
}

for (const scheme of ["light", "dark"] as const) {
  for (const width of [390, 1440]) {
    test(`the Weighbook passes axe at ${width} px with prefers-color-scheme: ${scheme}`, async ({ page }) => {
      const errors = collectErrors(page);
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      await page.emulateMedia({ colorScheme: scheme });
      await routeLiveRpc(page, "weekend");
      await routeVault(page);
      await page.goto("/");
      await expect(row(page, "decisions").locator("[data-wb-lamp]")).toHaveAttribute("data-wb-lamp", "live", { timeout: 60_000 });
      const { violations } = await new AxeBuilder({ page }).include("#top [data-weighbook]").analyze();
      expect(violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.map((n) => n.target.join(" ")) }))).toEqual([]);
      expect(errors).toEqual([]);
    });
  }
}

test("every Weighbook link opens a page the export holds", () => {
  const html = readFileSync(`${OUT}index.html`, "utf8");
  const block = html.slice(html.indexOf("data-weighbook"));
  for (const href of Object.values(WEIGHBOOK_LINKS)) {
    expect(href).not.toBeNull();
    expect(block, href!).toContain(`href="${href}"`);
    expect(existsSync(`${OUT}${href!.slice(1)}.html`) || existsSync(`${OUT}${href!.slice(1)}/index.html`), href!).toBe(true);
  }
});

test("the landing's scripts carry none of the recorded calldata the Weighbook counts from", () => {
  const html = readFileSync(`${OUT}index.html`, "utf8");
  // Each maat:v1 blob as its calldata carries it, in hex: the bytes only that calldata holds.
  const BLOB = "6d6161743a76313a"; // "maat:v1:"
  const markers = Object.values(RECORDED_CALLDATA)
    .filter((tx) => tx.input.includes(BLOB))
    .map((tx) => tx.input.slice(tx.input.indexOf(BLOB), tx.input.indexOf(BLOB) + 96));
  expect(markers.length).toBeGreaterThan(0);
  const scripts = [...html.matchAll(/<script\b[^>]*\ssrc="(\/_next\/[^"?#]+\.js)"/g)].map((m) => readFileSync(`${OUT}${m[1]!.slice(1)}`, "utf8"));
  for (const m of markers) {
    for (const js of scripts) expect(js.includes(m)).toBe(false);
    expect(html.includes(m)).toBe(false);
  }
});
