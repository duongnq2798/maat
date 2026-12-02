import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { FACTS } from "../content/facts";
import { REASON_LABEL } from "../content/reasons";
import { word } from "../lib/live/abi";
import { basescanBlock } from "../lib/live/basescan";
import { formatBlock } from "../lib/live/format";
import { PASS_LEAD } from "../lib/live/verdict";
import {
  FIXTURE_BLOCK,
  fixtureResults,
  type LiveRpc,
  routeLiveRpc,
  type Scenario,
  SESSION_TS,
  twapOf,
  WEEKEND_TS,
  withFeed,
} from "./fake-live-rpc";
import { collectErrors, expectTapTargets } from "./helpers";

// The Weighing (WOW plan V1) end to end, against the fake RPC of e2e/fake-live-rpc.ts: the landing's live window
// weighs BUY NVDAc $1 on MandateVault.previewIntent at the reading's block. Each test sets the browser's clock 5 s
// after the weekend block, so the reading is LIVE and the vault answers MARKET_CLOSED.

const strip = (page: Page) => page.locator("#top [data-live-strip]");
const figure = (page: Page) => strip(page).locator("[data-weigh-figure]");
const caption = (page: Page) => strip(page).locator("[data-weigh-caption]");
const plate = (block: bigint) => `PREVIEW · eth_call at block ${formatBlock(block)} · not a Decision`;

async function weekend(page: Page, width: number, height: number, opts: { hold?: boolean } = {}): Promise<LiveRpc> {
  await page.setViewportSize({ width, height });
  await page.clock.install({ time: (WEEKEND_TS + 5) * 1000 });
  const rpc = await routeLiveRpc(page, "weekend", opts);
  await page.goto("/");
  return rpc;
}

/** No word of a verdict in the window's Weighing, and its Balance level with every tick unlit. */
async function expectNoVerdict(page: Page) {
  await expect(caption(page)).toHaveAttribute("data-weigh", "reading");
  await expect(caption(page)).toContainText("reading Base…");
  await expect(caption(page)).not.toContainText(/Refused|Allowed|PREVIEW|opens/);
  await expect(strip(page).locator("[data-weigh-verdict], [data-weigh-plate], [data-weigh-opens]")).toHaveCount(0);
  const svg = figure(page).locator("svg.balance");
  await expect(svg).toHaveAttribute("data-verdict", "reading");
  expect(await svg.locator("[data-tick]").evaluateAll((ts) => ts.map((t) => t.getAttribute("data-tick")))).toEqual(Array(9).fill("SKIP"));
  await expect(figure(page)).not.toHaveClass(/\bweighing\b/);
}

// Since 2026-12-02 (plan "First glance", PR C) a phone's first screen holds the Weighbook under the CTAs; the Balance
// follows it, whole in the screen the strip opens, with its verdict.
test("at 390x844 the Balance and its verdict follow the Weighbook in one screen, and no verdict shows before the vault answers", async ({ page }) => {
  const errors = collectErrors(page);
  const rpc = await weekend(page, 390, 844, { hold: true });
  await expectNoVerdict(page);
  rpc.release();

  await expect(caption(page)).toHaveAttribute("data-weigh", "MARKET_CLOSED");
  await expect(caption(page).locator("[data-weigh-verdict]")).toHaveText("Refused · MARKET_CLOSED");
  await expect(caption(page).locator("[data-weigh-opens]")).toHaveText("opens Mon 09:30 ET");
  await expect(caption(page).locator("[data-weigh-plate]")).toHaveText(plate(FIXTURE_BLOCK));
  await page.evaluate(() => document.fonts.ready);
  expect(await strip(page).evaluate((el) => el.getBoundingClientRect().top)).toBeGreaterThanOrEqual(
    await page.locator("#top [data-weighbook]").evaluate((el) => el.getBoundingClientRect().bottom),
  );
  await strip(page).evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 16));
  const box = (await figure(page).locator("svg.balance").boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  expect(box.y + box.height).toBeLessThanOrEqual(844);
  const stamp = (await caption(page).locator("[data-weigh-verdict]").boundingBox())!;
  expect(stamp.y + stamp.height).toBeLessThanOrEqual(844);
  expect(errors).toEqual([]);
});

test("under reduced motion the weighing is its final frame at once: checks 01 to 03 lit, 04 refused, the beam tipped", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await weekend(page, 1440, 900);
  await expect(caption(page)).toHaveAttribute("data-weigh", "MARKET_CLOSED");
  const frame = await figure(page).evaluate((el) => {
    const svg = el.querySelector("svg.balance")!;
    /** A colour token as the browser computes a stroke: rgb(...). */
    const colour = (token: string) => {
      const probe = document.createElementNS("http://www.w3.org/2000/svg", "path");
      probe.style.stroke = `var(${token})`;
      svg.append(probe);
      const c = getComputedStyle(probe).stroke;
      probe.remove();
      return c;
    };
    const [pass, refuse, off] = [colour("--color-lamp-pass"), colour("--color-lamp-refuse"), colour("--color-chassis-line")];
    return {
      animations: el.getAnimations({ subtree: true }).length,
      rotate: getComputedStyle(svg.querySelector(".balance-beam")!).rotate,
      ticks: [...svg.querySelectorAll(".balance-tick")].map((t) => {
        const c = getComputedStyle(t).stroke;
        return c === pass ? "pass" : c === refuse ? "refuse" : c === off ? "off" : c;
      }),
    };
  });
  expect(frame).toEqual({ animations: 0, rotate: "-6deg", ticks: ["pass", "pass", "pass", "refuse", "off", "off", "off", "off", "off"] });
  const stamp = caption(page).locator("[data-weigh-verdict]");
  expect(await stamp.evaluate((el) => [el.getAnimations().length, getComputedStyle(el).opacity])).toEqual([0, "1"]);
});

test("with motion the weighing plays once on one schedule and ends on the same frame", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const rpc = await weekend(page, 1440, 900, { hold: true });
  await expectNoVerdict(page);
  rpc.release();
  await expect(caption(page)).toHaveAttribute("data-weigh", "MARKET_CLOSED");
  // The beam tips as check 04's tick lights: 620 ms after the class flip (lib/live/weigh.ts tipAtMs).
  expect(await figure(page).evaluate((el) => el.style.getPropertyValue("--tip-at"))).toBe("620ms");
  const end = await figure(page).evaluate(async (el) => {
    const running = el.getAnimations({ subtree: true });
    // What each animation moves: the properties its keyframes set.
    const moves = [...new Set(running.flatMap((a) => (a.effect as KeyframeEffect).getKeyframes().flatMap((k) => Object.keys(k))))]
      .filter((p) => !["offset", "computedOffset", "easing", "composite"].includes(p))
      .sort();
    await Promise.all(running.map((a) => a.finished));
    // No tick keeps a fill once it has lit, so nothing holds the Balance on a layer of its own at rest.
    const held = [...el.querySelectorAll(".balance-tick, .balance-unlit")].flatMap((t) => t.getAnimations()).length;
    return { played: running.length, moves, held, rotate: getComputedStyle(el.querySelector(".balance-beam")!).rotate };
  });
  // Nine ticks, the beam and its two pans: opacity, rotate and translate only: no tick animates its stroke colour, which
  // the compositor cannot run, and the unlit ticks under them do not move.
  expect(end).toEqual({ played: 12, moves: ["opacity", "rotate", "translate"], held: 0, rotate: "-6deg" });
});

test("Weigh again reads Base at the new head and weighs again from its first frame", async ({ page }) => {
  const errors = collectErrors(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const rpc = await weekend(page, 1440, 900);
  await expect(caption(page).locator("[data-weigh-plate]")).toHaveText(plate(FIXTURE_BLOCK));
  await figure(page).evaluate((el) => el.setAttribute("data-was", ""));

  const head = FIXTURE_BLOCK + 5n;
  const results = fixtureResults(WEEKEND_TS);
  results[0] = { success: true, returnData: `0x${word(head)}` };
  const next: Scenario = { results, open: false };
  rpc.set(next);
  rpc.hold();
  const before = rpc.calls();
  await strip(page).getByRole("button", { name: "Weigh again" }).click();
  await expect(strip(page).locator("[data-refresh-key]")).toHaveText("Weighing…");
  await expectNoVerdict(page);
  rpc.release();

  await expect(caption(page).locator("[data-weigh-plate]")).toHaveText(plate(head));
  await expect(caption(page)).toHaveAttribute("data-weigh", "MARKET_CLOSED");
  await expect(figure(page)).toHaveClass(/\bweighing\b/);
  // A new figure: the schedule starts again from its first frame.
  await expect(figure(page)).not.toHaveAttribute("data-was");
  expect(rpc.calls()).toBe(before + 1);
  expect(errors).toEqual([]);
});

// Redesign "One balance", H2: the window keeps the room the first reading lands in. The keys sit over the line, the read
// age keeps its row while nothing is read, and Weigh again waits as "Weighing…", so nothing on the page moves when the
// answer lands, with motion on, while the beam swings and the block number rolls in.
for (const [width, height] of [
  [360, 780],
  [390, 844],
  [768, 1024],
  [1024, 900],
  [1440, 900],
] as const) {
  test(`at ${width}x${height} nothing on the page moves when the first reading lands (CLS 0)`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.addInitScript(() => {
      const w = window as unknown as { __shifts: (Node | null)[][] };
      w.__shifts = [];
      new PerformanceObserver((list) => {
        for (const e of list.getEntries() as unknown as { hadRecentInput: boolean; sources: { node?: Node | null }[] }[]) {
          if (!e.hadRecentInput) w.__shifts.push(e.sources.map((s) => s.node ?? null));
        }
      }).observe({ type: "layout-shift", buffered: true });
    });
    const rpc = await weekend(page, width, height, { hold: true });
    await expectNoVerdict(page);
    await page.evaluate(() => document.fonts.ready);
    const before = await page.evaluate(() => (window as unknown as { __shifts: unknown[] }).__shifts.length);
    rpc.release();
    await expect(caption(page)).toHaveAttribute("data-weigh", "MARKET_CLOSED");
    await expect(strip(page)).toHaveAttribute("data-live-strip", "live");
    // Every animation that ends has ended: the ticks, the beam and pans, the stamp and the rolled digits.
    await page.evaluate(() =>
      Promise.all(
        document
          .getAnimations()
          .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
          .map((a) => a.finished.catch(() => undefined)),
      ),
    );
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    // What moved, by element. A shift of the engine card's column is left out: the vault card reads the vault on its
    // own (its footer says so), and on this fake, which answers no log query, that read fails and its footer grows a
    // line. A node gone by now cannot be placed: it counts unless the shift it is part of moved that column.
    const moved = await page.evaluate((n) => {
      const strip = document.querySelector("#top [data-live-strip]")!;
      let column: Element = document.querySelector("#top [data-vault-card]")!;
      while (column.parentElement !== null && !column.parentElement.contains(strip)) column = column.parentElement;
      const name = (node: Node | null) => {
        const el = node instanceof Element ? node : (node?.parentElement ?? null);
        if (el === null) return "a removed node";
        const data = [...el.attributes].filter((a) => a.name.startsWith("data-")).map((a) => `[${a.name}]`);
        return `${el.tagName.toLowerCase()}${data.join("")} "${(el.textContent ?? "").trim().slice(0, 40)}"`;
      };
      return (window as unknown as { __shifts: (Node | null)[][] }).__shifts
        .slice(n)
        .flatMap((nodes) => {
          const card = nodes.some((node) => node !== null && column.contains(node));
          return nodes.filter((node) => (node === null ? !card : !column.contains(node)));
        })
        .map(name);
    }, before);
    expect(moved).toEqual([]);
  });
}

test("the plate's block number opens that block on Basescan, a 44 px target at 390 px", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await weekend(page, 390, 844);
  const link = caption(page).locator("[data-weigh-plate]").getByRole("link", { name: `Block ${formatBlock(FIXTURE_BLOCK)} on Basescan` });
  await expect(link).toHaveAttribute("href", basescanBlock(FIXTURE_BLOCK));
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(link).toHaveText(formatBlock(FIXTURE_BLOCK));
  await page.evaluate(() => document.fonts.ready);
  await expectTapTargets([link]);
});

test("in session the vault can refuse past the market checks, and the caption says why in plain words", async ({ page }) => {
  // Since the reserve's 25% caps (2026-11-30), a fork of Base in Monday's session answered BUY NVDAc $1 with
  // CONCENTRATION, check 9, while every market check passed: the window must say so without contradicting its line.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.install({ time: (SESSION_TS + 5) * 1000 });
  let results = fixtureResults(SESSION_TS);
  for (const symbol of FACTS.basket.value) {
    results = withFeed(results, symbol, twapOf(results, symbol, FACTS.mandate.value.twapWindowSec), SESSION_TS - 10);
  }
  await routeLiveRpc(page, { results, open: true, preview: "CONCENTRATION" });
  await page.goto("/");
  await expect(caption(page)).toHaveAttribute("data-weigh", "CONCENTRATION");
  await expect(caption(page).locator("[data-weigh-verdict]")).toHaveText("Refused · CONCENTRATION");
  await expect(caption(page).locator("[data-weigh-why]")).toHaveText(REASON_LABEL.CONCENTRATION);
  await expect(caption(page).locator("[data-weigh-opens]")).toHaveCount(0);
  expect(await figure(page).locator("svg.balance [data-tick]").evaluateAll((ts) => ts.map((t) => t.getAttribute("data-tick")))).toEqual([
    ...Array(8).fill("PASS"),
    "FAIL",
  ]);
  // The line says the market checks pass and that the vault runs the others on a real trade: no word of it says allowed.
  await expect(strip(page).locator(":scope > p")).toContainText(PASS_LEAD);
  await expect(strip(page).locator(":scope > p")).not.toContainText(/Allowed/);
});

// The card weighs its latest Decision on a Balance too. Below sm (40rem) the Decision's line spans the card and the
// Balance sits under it, beside the lines that follow; from sm it sits beside the line. Either way a trade's line keeps
// its one line: at 360 px a Balance beside it broke "BUY GOOGLc · $1.00" after its "·". A paid compute bill's line, set
// smaller and to wrap ("Compute bill paid · $1.00 · to the owner's allowlisted address"), takes at most three.
for (const width of [320, 360, 1440] as const) {
  test(`at ${width} px the card's latest Decision keeps its line whole, with its Balance ${width < 640 ? "under" : "beside"} it`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await weekend(page, width, 900);
    const card = page.locator("#top [data-vault-card]");
    const line = card.locator("[data-latest-line]");
    await expect(line).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    // The line boxes the text sits on, counted by their tops.
    const lines = await line.evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size;
    });
    const bill = (await card.locator("[data-verdict]:not(svg)").getAttribute("data-verdict")) === "bill";
    expect(lines).toBeLessThanOrEqual(bill ? 3 : 1);
    const [l, b] = await Promise.all([line.boundingBox(), card.locator("svg.balance").boundingBox()]);
    if (width < 640) {
      expect(b!.y).toBeGreaterThanOrEqual(l!.y + l!.height);
    } else {
      expect(b!.x).toBeGreaterThanOrEqual(l!.x + l!.width);
      expect(b!.y).toBeLessThan(l!.y + l!.height);
    }
  });
}

for (const [width, height] of [
  [390, 844],
  [1440, 900],
] as const) {
  test(`at ${width}x${height} the weighed hero has no serious or critical axe violations`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await weekend(page, width, height);
    await expect(caption(page)).toHaveAttribute("data-weigh", "MARKET_CLOSED");
    const { violations } = await new AxeBuilder({ page }).include("#top").analyze();
    expect(violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual([]);
  });
}
