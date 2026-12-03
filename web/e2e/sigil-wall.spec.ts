import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, type Route, test } from "@playwright/test";
import { DECISION_PAGES } from "../content/decision-pages";
import { REASON_LABEL } from "../content/reasons";
import { RECORD_MOMENTS } from "../content/record";
import { senderKind } from "../content/weighbook";
import { FEATURED, RECORD_BLOCK_LABEL, TILE_SENDER, WALL_TILES } from "../lib/sigil/wall";
import { routeLiveRpc } from "./fake-live-rpc";
import { type FakeScenario, installFakeChain, RPC_HOSTS } from "./fake-rpc";
import { collectErrors, expectTapTargets, measureFit } from "./helpers";
import { recordedScenario, withNewerRefusal } from "./recorded-chain";

// The wall of marks (spec 2026-12-03, the Night Hall, section 4.2): right under the hero, one mark per recorded
// Decision, a featured line and a reserved row. e2e/fake-live-rpc.ts answers the hero's live line; only the CLS test
// fakes the vault's read.

const tiles = (page: Page) => page.locator("#record [data-sigil-tile]");
const featured = (page: Page, id: string) => page.locator(`#record-featured-${id}`);
const featureTile = (page: Page, id: string) => page.locator(`#record [data-feature="${id}"]`);

async function landing(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await routeLiveRpc(page, "weekend");
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
}

/** The vault's Decision logs from `chain`, every other RPC call left to the live line's route (as landing-mainnet.spec.ts does). */
async function routeVault(page: Page, chain: FakeScenario) {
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

for (const vp of [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
]) {
  test(`at ${vp.width}x${vp.height} the wall follows the hero: one named mark per recorded Decision, each a link to its page`, async ({ page }) => {
    const errors = collectErrors(page);
    await landing(page, vp.width, vp.height);
    await expect(page.locator("#top + #record + #film")).toHaveCount(1);
    await expect(tiles(page)).toHaveCount(DECISION_PAGES.length);
    for (const [i, p] of DECISION_PAGES.entries()) {
      const tile = tiles(page).nth(i);
      await expect(tile).toHaveAttribute("href", `/ledger/${p.n}`);
      await expect(tile).toHaveAccessibleName(WALL_TILES[i]!.name);
      await expect(tile.locator("[data-tile-sender]")).toHaveText(TILE_SENDER[senderKind(p)]);
    }
    await expectTapTargets(await tiles(page).all());
    // Decision 3 is featured and outlined in its lamp, lamp-refuse #FF5A1F; the other stories wait.
    await expect(featured(page, "holiday")).toBeVisible();
    for (const m of RECORD_MOMENTS.slice(1)) await expect(featured(page, m.id)).toBeHidden();
    await expect(featureTile(page, "holiday")).toHaveCSS("border-top-color", "rgb(255, 90, 31)");
    await expect(page.locator("#record [data-wall-newer]")).toHaveCount(1);
    expect(errors).toEqual([]);
  });
}

for (const width of [320, 390, 768, 1440]) {
  test(`at ${width} px every tile is one height, holds its words, and nothing scrolls sideways`, async ({ page }) => {
    await landing(page, width, 900);
    const boxes = await tiles(page).evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect();
        const spill = [...el.querySelectorAll("*")]
          .map((c) => c.getBoundingClientRect())
          .filter((b) => b.width > 0 && b.height > 0)
          .some((b) => b.left < r.left - 1 || b.right > r.right + 1 || b.bottom > r.bottom + 1);
        return { top: Math.round(r.top + window.scrollY), height: r.height, spill, name: el.getAttribute("aria-label") };
      }),
    );
    const heights = boxes.map((b) => b.height);
    expect(Math.max(...heights) - Math.min(...heights)).toBeLessThanOrEqual(2);
    expect(boxes.filter((b) => b.spill).map((b) => b.name)).toEqual([]);
    // The verdict is whole and seen at every width, in the lexicon's grammar: innerText, unlike textContent, leaves out
    // anything display: none.
    const verdicts = await tiles(page)
      .locator("[data-tile-verdict]")
      .evaluateAll((els) => els.map((el) => (el as HTMLElement).innerText.replace(/\s+/g, " ").trim()));
    expect(verdicts).toEqual(WALL_TILES.map((t) => `${t.word} · ${t.reason}`));
    // Three a row on a 390 px phone (spec 4.2: three rows of three for nine marks), counted from the record.
    if (width === 390) expect(new Set(boxes.map((b) => b.top)).size).toBe(Math.ceil(DECISION_PAGES.length / 3));
    expect((await measureFit(page)).overflow).toBe(0);
  });
}

// The wall is built from every recorded Decision, so the next one may carry any reason. Each reason's words and code,
// written into a tile the way the tile renders them, stay inside it at every width, and its row stays one height.
for (const width of [320, 360, 390, 768, 1440]) {
  test(`at ${width} px a tile holds the words and code of every reason the vault can give`, async ({ page }) => {
    await landing(page, width, 900);
    const spills = await tiles(page)
      .first()
      .evaluate((tile, labels) => {
        const out: string[] = [];
        const verdict = tile.querySelector("[data-tile-verdict]")!;
        const code = tile.querySelector("[data-tile-code]")!;
        for (const [reason, label] of labels)
          for (const word of ["Refused", "Allowed"]) {
            verdict.children[0]!.textContent = `${word} ·`;
            verdict.children[1]!.textContent = ` ${label}`;
            // As the tile renders a code: a break may follow each underscore.
            code.innerHTML = `(${reason.replace(/_/g, "_<wbr>")})`;
            const r = tile.getBoundingClientRect();
            const row = [...tile.closest("ul")!.querySelectorAll("[data-sigil-tile]")].filter(
              (t) => Math.abs(t.getBoundingClientRect().top - r.top) < 1,
            );
            const uneven = row.some((t) => Math.abs(t.getBoundingClientRect().height - r.height) > 2);
            const spill = [...tile.querySelectorAll("span")].some((el) => {
              const range = document.createRange();
              range.selectNodeContents(el);
              return [...range.getClientRects()].some((b) => b.left < r.left - 1 || b.right > r.right + 1 || b.bottom > r.bottom + 1);
            });
            if (spill || uneven) out.push(`${word} · ${label} (${reason})${uneven ? ", its row uneven" : ""}`);
          }
        return out;
      }, Object.entries(REASON_LABEL));
    expect(spills).toEqual([]);
    expect((await measureFit(page)).overflow).toBe(0);
  });
}

/** The centre of a locator's box, in the page's viewport. */
async function centre(page: Page, selector: string) {
  const b = (await page.locator(selector).boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}

for (const width of [768, 1440]) {
  test(`from md at ${width} px the last early-close probe pointed at or focused tells its story, and it stays while the pointer travels`, async ({
    page,
  }) => {
    await landing(page, width, 900);
    // The featured line's foot at the viewport's foot: tiles 6 and 7 and the story are all on screen at 900 px.
    await page.locator("#record [data-featured-line]").evaluate((el) => el.scrollIntoView({ block: "end" }));
    const six = await centre(page, '#record [data-feature="before-close"]');
    await page.mouse.move(six.x, six.y);
    await expect(featured(page, "before-close")).toBeVisible();
    await expect(featured(page, "holiday")).toBeHidden();
    // The holiday tile's outline steps back while another moment is told.
    await expect(featureTile(page, "holiday")).toHaveCSS("border-top-color", "rgb(31, 39, 68)");

    // From tile 6 to tile 7, in small steps across the gap (and, at 768, across the tiles between): Decision 3's story
    // never flashes back.
    const seven = await centre(page, '#record [data-feature="after-close"]');
    await page.mouse.move(seven.x, seven.y, { steps: 12 });
    await expect(featured(page, "after-close")).toBeVisible();
    await expect(featured(page, "holiday")).toBeHidden();

    // Down to the story, to read it, then off the wall: it stays (WCAG 1.4.13).
    const story = await centre(page, "#record-featured-after-close [data-record-story]");
    await page.mouse.move(story.x, story.y, { steps: 12 });
    await expect(featured(page, "after-close")).toBeVisible();
    await page.mouse.move(0, 0);
    await expect(featured(page, "after-close")).toBeVisible();

    // Decision 3's tile brings Decision 3 back.
    await featureTile(page, "holiday").hover();
    await expect(featured(page, "holiday")).toBeVisible();
    await expect(featured(page, "after-close")).toBeHidden();

    // The keyboard: focus picks a moment, and moving on to a tile with none keeps it.
    await featureTile(page, "before-close").focus();
    await expect(featured(page, "before-close")).toBeVisible();
    await page.keyboard.press("Tab");
    await expect(featureTile(page, "after-close")).toBeFocused();
    await expect(featured(page, "after-close")).toBeVisible();
    await expect(featured(page, "holiday")).toBeHidden();
    await page.keyboard.press("Tab");
    await expect(featured(page, "after-close")).toBeVisible();
    await featureTile(page, "holiday").focus();
    await expect(featured(page, "holiday")).toBeVisible();
    await expect(featured(page, "after-close")).toBeHidden();
  });
}

test("in forced colours the border marks the featured tile, follows the story told and answers a pointer", async ({ page }) => {
  // Forced colours drop box-shadow and set border-color, so a border's width is the only outline left (WCAG 1.4.11).
  await page.emulateMedia({ forcedColors: "active" });
  await landing(page, 1440, 900);
  await page.locator("#record [data-featured-line]").evaluate((el) => el.scrollIntoView({ block: "end" }));
  const width = (id: string) => featureTile(page, id).evaluate((el) => getComputedStyle(el).borderTopWidth);
  expect(await width("holiday")).toBe("3px");
  expect(await width("before-close")).toBe("1px");

  const six = await centre(page, '#record [data-feature="before-close"]');
  await page.mouse.move(six.x, six.y);
  await page.mouse.move(0, 0);
  await expect(featured(page, "before-close")).toBeVisible();
  expect(await width("before-close")).toBe("3px");
  expect(await width("holiday")).toBe("1px");

  // A tile that is no moment answers the pointer too.
  const plain = tiles(page).first();
  expect(await plain.evaluate((el) => getComputedStyle(el).borderTopWidth)).toBe("1px");
  await plain.hover();
  expect(await plain.evaluate((el) => getComputedStyle(el).borderTopWidth)).toBe("3px");
});

test("below md pointing at or focusing a probe's tile leaves the featured line on Decision 3", async ({ page }) => {
  await landing(page, 390, 844);
  await featureTile(page, "before-close").scrollIntoViewIfNeeded();
  await featureTile(page, "before-close").hover();
  await expect(featured(page, "holiday")).toBeVisible();
  await expect(featured(page, "before-close")).toBeHidden();
  await featureTile(page, "after-close").focus();
  await expect(featured(page, "holiday")).toBeVisible();
  await expect(featured(page, "after-close")).toBeHidden();
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false, viewport: { width: 1440, height: 900 } });

  test("the featured line stays on Decision 3 and the reserved row names the record's block", async ({ page }) => {
    await page.goto("/");
    await expect(featured(page, "holiday")).toBeVisible();
    await expect(featured(page, "holiday").locator("[data-record-verdict]")).toHaveText(
      `DECISION ${FEATURED[0]!.n} Refused · Market closed (MARKET_CLOSED)`,
    );
    for (const m of RECORD_MOMENTS.slice(1)) await expect(featured(page, m.id)).toBeHidden();
    await expect(page.locator('#record [data-wall-newer="recorded"]')).toHaveText(RECORD_BLOCK_LABEL);
    await expect(tiles(page)).toHaveCount(DECISION_PAGES.length);
  });
});

for (const vp of [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
]) {
  test(`at ${vp.width}x${vp.height} #record passes axe under reduced motion`, async ({ page }) => {
    await landing(page, vp.width, vp.height);
    await page.locator("#record").scrollIntoViewIfNeeded();
    const { violations } = await new AxeBuilder({ page }).include("#record").analyze();
    expect(violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.map((n) => n.target.join(" ")) }))).toEqual([]);
  });

  test(`at ${vp.width}x${vp.height} a newer Decision fills the reserved row and nothing moves (CLS 0)`, async ({ page }) => {
    // The vault's read answers each request 2 s late, so #record is on screen before it lands.
    test.setTimeout(120_000);
    await page.setViewportSize(vp);
    await page.goto("/fonts-first");
    // allSettled: a fallback face's local() source (Arial) is missing on Linux runners, and its load() rejects.
    await page.evaluate(() => Promise.allSettled([...document.fonts].map((f) => f.load())));
    await page.addInitScript(() => {
      const w = window as unknown as { shifts: { value: number; sources: string[] }[] };
      w.shifts = [];
      new PerformanceObserver((list) => {
        for (const e of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean; sources?: { node?: Node }[] })[]) {
          if (e.hadRecentInput) continue;
          const name = (n?: Node) => {
            const el = n instanceof Element ? n : n?.parentElement;
            return el ? `${el.tagName.toLowerCase()} "${(el.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 40)}"` : "text";
          };
          w.shifts.push({ value: e.value, sources: (e.sources ?? []).map((src) => name(src.node)) });
        }
      }).observe({ type: "layout-shift", buffered: true });
    });
    await routeLiveRpc(page, "weekend");
    await routeVault(page, withNewerRefusal(recordedScenario({ delayMs: 2_000 }), "MARKET_CLOSED"));
    await page.goto("/");
    await page.evaluate(() => document.fonts.ready);
    const row = page.locator("#record [data-wall-newer]");
    await row.scrollIntoViewIfNeeded();
    await expect(row).toHaveAttribute("data-wall-newer", "recorded");
    const inRecord = () => row.evaluate((el) => el.getBoundingClientRect().top - el.closest("#record")!.getBoundingClientRect().top);
    const before = (await row.boundingBox())!;
    const offsetBefore = await inRecord();
    // Count only what moves from here: the read lands while the row is on screen.
    await page.evaluate(() => {
      (window as unknown as { shifts: unknown[] }).shifts = [];
    });
    await expect(row).toHaveAttribute("data-wall-newer", "newer", { timeout: 90_000 });
    await expect(row.locator("[data-live]")).toHaveText("1");
    await expect(row.getByRole("link")).toHaveAttribute("href", "/ledger");
    const after = (await row.boundingBox())!;
    expect(after.height).toBe(before.height);
    // Nothing in the wall moves: the row keeps its exact place in #record.
    expect(await inRecord()).toBe(offsetBefore);
    // The same read also changes the hero's engine card, above the screen by now (its latest Decision is the newer
    // one). Chrome's scroll anchoring takes that out in whole pixels, so the row may sit a fraction of a pixel off on
    // screen, never more; the layout-shift entries below are the CLS itself, and they stay empty.
    expect(Math.abs(after.y - before.y)).toBeLessThan(1);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    expect(await page.evaluate(() => (window as unknown as { shifts: unknown[] }).shifts)).toEqual([]);
  });
}
