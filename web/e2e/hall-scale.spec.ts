import { gzipSync } from "node:zlib";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { glue } from "../lib/motion/scale-words";
import { SCALE_ROWS, STILL_ROW } from "../lib/sigil/scale";
import { routeLiveRpc } from "./fake-live-rpc";
import { RPC_HOSTS } from "./fake-rpc";
import { collectErrors } from "./helpers";

// The band's living scale (the Night Hall's living band, PR 2b; the winning prototype's "Spec 6.2 draft", section
// 6.2.15): it lives only inside the night band #record, weighs only the recorded Decisions, holds off-screen, on a hidden
// tab and under its Pause key, shows a fully posed still frame under reduced motion, and costs a phone nothing.
// e2e/fake-live-rpc.ts answers the hero's live line, so no test here touches the network.

/** The band's size gate (amendment 1, section 1.5), as e2e/theme-split.spec.ts holds it, now with the scale inside. */
const BAND_MAX = { 390: 1350, 1440: 1200 } as const;
/** The motion's own chunk, gzip -9: the prototype's layer was 6,018 B; this one only moves pieces the server drew. */
const CHUNK_MAX = 4_096;
/** A string only the motion's chunk holds: the selector it finds the beam by. */
const CHUNK_MARK = "[data-hs-beam]";

const row = (n: number) => SCALE_ROWS.find((r) => r.n === n)!;

async function open(page: Page, width: number, height: number, reduce = false) {
  await page.setViewportSize({ width, height });
  if (reduce) await page.emulateMedia({ reducedMotion: "reduce" });
  await routeLiveRpc(page, "weekend");
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
}

const toStage = (page: Page) =>
  page.evaluate(() => document.querySelector("[data-hs]")!.scrollIntoView({ block: "center", behavior: "instant" }));

/**
 * Animations running on anything inside the band (the scale's pieces and the tiles). A CSS transition is not counted:
 * a state the scale poses crossfades its colour or opacity over the page's tick, as the global reduce block allows.
 */
const running = (page: Page) =>
  page.evaluate(
    () =>
      document.getAnimations().filter((a) => {
        const t = (a.effect as KeyframeEffect | null)?.target;
        return a.playState === "running" && !(a instanceof CSSTransition) && t instanceof Element && t.closest("#record") !== null;
      }).length,
  );

const weighState = (page: Page) => page.locator("[data-hs]").getAttribute("data-weigh");

test.describe("the band's living scale", () => {
  test("lives only inside #record: one stage, every piece and the weighed tile in the band", async ({ page }) => {
    await open(page, 1440, 900);
    await toStage(page);
    await expect.poll(() => weighState(page)).toBe("reading");
    const s = await page.evaluate(() => {
      const band = document.querySelector("#record")!;
      const b = band.getBoundingClientRect();
      const layer = [...document.querySelectorAll("[data-hs], [data-hs] *, [data-weighed]")];
      return {
        stages: document.querySelectorAll("[data-hs]").length,
        outside: layer.filter((el) => !band.contains(el)).length,
        beyond: layer
          .map((el) => el.getBoundingClientRect())
          .filter((r) => r.width > 0 && (r.top < b.top || r.bottom > b.bottom || r.left < b.left || r.right > b.right)).length,
      };
    });
    expect(s).toEqual({ stages: 1, outside: 0, beyond: 0 });
  });

  test("opens by weighing the still frame's Decision: its answer lands inside 3 s of the stage coming into view", async ({ page }) => {
    const errors = collectErrors(page);
    await open(page, 1440, 900);
    await page.evaluate(() => {
      const w = window as unknown as { weighs: [string, number][] };
      w.weighs = [];
      const s = document.querySelector<HTMLElement>("[data-hs]")!;
      new MutationObserver(() => w.weighs.push([s.dataset.weigh!, performance.now()])).observe(s, { attributeFilter: ["data-weigh"] });
    });
    const t0 = await page.evaluate(() => performance.now());
    await toStage(page);
    await page.waitForFunction(() => (window as unknown as { weighs: [string, number][] }).weighs.some(([w]) => w !== "reading"));
    const weighs = await page.evaluate(() => (window as unknown as { weighs: [string, number][] }).weighs);
    expect(weighs[0]![0]).toBe("reading");
    const answer = weighs.find(([w]) => w !== "reading")!;
    expect(answer[0]).toBe(STILL_ROW.kind);
    expect(answer[1] - t0).toBeLessThan(3000);
    await expect(page.locator("[data-hs-said]")).toHaveText(glue(STILL_ROW.said));
    await expect(page.locator("[data-hs-answer]")).toHaveText(glue(STILL_ROW.answer));
    expect(errors).toEqual([]);
  });

  test("replays the record in order, one recorded Decision every 8 s, each caption the record's own words", async ({ page }) => {
    test.setTimeout(60_000);
    await page.clock.install();
    await open(page, 1440, 900);
    await toStage(page);
    await expect.poll(() => weighState(page)).toBe("reading");
    const i = SCALE_ROWS.indexOf(STILL_ROW);
    for (const k of [1, 2]) {
      await page.clock.runFor(8_000);
      const next = SCALE_ROWS[(i + k) % SCALE_ROWS.length]!;
      await expect(page.locator("[data-hs]")).toHaveAttribute("data-n", String(next.n));
      await expect(page.locator("[data-hs-said]")).toHaveText(glue(next.said));
      await expect(page.locator("[data-hs-chip]")).toHaveText(next.chip);
      await expect(page.locator(`[data-sigil-tile][data-n="${next.n}"]`)).toHaveAttribute("data-weighed", "");
      await expect(page.locator("[data-weighed]")).toHaveCount(1);
    }
  });

  test("holds with nothing running under its Pause key, on a hidden tab and off-screen, and goes on after each", async ({ page }) => {
    test.setTimeout(60_000);
    await open(page, 1440, 900);
    await toStage(page);
    await expect.poll(() => weighState(page)).toBe("reading");
    const pause = page.getByRole("button", { name: "Pause replay" });
    await expect(pause).toBeVisible();

    await pause.click();
    await expect(page.locator("[data-hs]")).toHaveAttribute("data-still", "");
    expect(await running(page)).toBe(0);
    await page.getByRole("button", { name: "Play replay" }).click();
    await expect(page.locator("[data-hs]")).not.toHaveAttribute("data-still", "");
    await expect.poll(() => running(page), { timeout: 12_000 }).toBeGreaterThan(0);

    const hide = (hidden: boolean) =>
      page.evaluate((h) => {
        Object.defineProperty(document, "hidden", { configurable: true, get: () => h });
        document.dispatchEvent(new Event("visibilitychange"));
      }, hidden);
    await hide(true);
    await expect(page.locator("[data-hs]")).toHaveAttribute("data-still", "");
    expect(await running(page)).toBe(0);
    await hide(false);
    await expect.poll(() => running(page), { timeout: 12_000 }).toBeGreaterThan(0);

    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await expect(page.locator("[data-hs]")).toHaveAttribute("data-still", "");
    expect(await running(page)).toBe(0);
  });

  test("under reduced motion shows the still frame fully posed, runs nothing, and poses a tile's Decision at once", async ({ page }) => {
    await open(page, 1440, 900, true);
    await toStage(page);
    const stage = page.locator("[data-hs]");
    await expect(stage).toHaveAttribute("data-n", String(STILL_ROW.n));
    await expect(stage).toHaveAttribute("data-weigh", STILL_ROW.kind);
    await expect(page.locator("[data-hs-lamp] > i")).toHaveCount(9);
    const lit = await page.locator("[data-hs-lamp]").evaluateAll((ls) => ls.map((l) => (getComputedStyle(l.firstElementChild!).opacity === "1" ? (l as HTMLElement).dataset.t : "S")).join(""));
    expect(lit).toBe(STILL_ROW.ticks);
    await page.waitForTimeout(2_000);
    expect(await running(page)).toBe(0);
    await expect(page.locator("[data-hs-pause]")).toBeHidden();

    const seven = row(7);
    await page.locator(`[data-sigil-tile][data-n="${seven.n}"]`).hover();
    await expect(stage).toHaveAttribute("data-n", String(seven.n));
    await expect(stage).toHaveAttribute("data-weigh", seven.kind);
    await expect(page.locator("[data-hs-market]")).toHaveText(glue(seven.market));
    await expect(page.locator("[data-hs-verdict]")).toHaveText(`· ${glue(seven.answer)}`);
    expect(await running(page)).toBe(0);
  });

  for (const width of [768, 1024, 1440]) {
    test(`at ${width} px every Decision's caption fits its two lines and no piece crosses the heading or leaves the stage`, async ({ page }) => {
      await open(page, width, 900, true);
      await toStage(page);
      for (const r of SCALE_ROWS) {
        await page.locator(`[data-sigil-tile][data-n="${r.n}"]`).hover();
        await expect(page.locator("[data-hs]")).toHaveAttribute("data-n", String(r.n));
        const m = await page.evaluate(() => {
          const box = (el: Element) => el.getBoundingClientRect();
          const stage = box(document.querySelector("[data-hs]")!);
          const cap = document.querySelector<HTMLElement>("[data-hs-cap]")!;
          const text = [...document.querySelectorAll("#record-title, #record .lead")].map(box);
          const pieces = [...document.querySelectorAll(".hs-scene > *, [data-hs-chip], .hs-label, [data-hs-pause]")].map(box).filter((b) => b.width > 0);
          const meets = (a: DOMRect, b: DOMRect) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
          return {
            cap: [cap.scrollHeight, cap.clientHeight],
            crossing: pieces.filter((p) => text.some((t) => meets(p, t))).length,
            outside: pieces.filter((p) => p.left < stage.left - 1 || p.right > stage.right + 1 || p.top < stage.top - 5 || p.bottom > stage.bottom).length,
          };
        });
        expect(m.cap[0], `Decision ${r.n}'s caption`).toBeLessThanOrEqual(36);
        expect(m.cap[1]).toBe(36);
        expect(m.crossing, `Decision ${r.n}`).toBe(0);
        expect(m.outside, `Decision ${r.n}`).toBe(0);
      }
    });
  }

  // The still frames above are posed; this follows the order in flight, frame by frame, through the opening weighing (the
  // one that follows the still refusal, so its pan starts thrown up): it falls inside the stage, never over the H2, the
  // lead (amendment 1, section 1.2) or the stage's own label and Pause key.
  for (const width of [768, 1024, 1440]) {
    test(`at ${width} px the falling order stays inside the stage and crosses no text`, async ({ page }) => {
      await open(page, width, 900);
      await page.evaluate(() => {
        const w = window as unknown as { fall: Promise<{ crossing: string[]; above: number; frames: number }> };
        w.fall = new Promise((done) => {
          const s = document.querySelector<HTMLElement>("[data-hs]")!;
          const chip = document.querySelector<HTMLElement>("[data-hs-chip]")!;
          const text = [...document.querySelectorAll<HTMLElement>("#record-title, #record .lead, .hs-label, [data-hs-pause]")];
          const crossing = new Set<string>();
          let above = 0;
          let frames = 0;
          let t0 = 0;
          const tick = () => {
            if (s.dataset.weigh === "reading" && Number(getComputedStyle(chip).opacity) > 0.05) {
              t0 ||= performance.now();
              frames++;
              const c = chip.getBoundingClientRect();
              above = Math.max(above, s.getBoundingClientRect().top - c.top);
              for (const el of text) {
                const r = el.getBoundingClientRect();
                if (r.width > 0 && c.left < r.right && r.left < c.right && c.top < r.bottom && r.top < c.bottom) crossing.add(el.id || el.className.split(" ")[0]!);
              }
            }
            if (t0 && performance.now() - t0 > 900) done({ crossing: [...crossing], above, frames });
            else requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
        });
      });
      await toStage(page);
      const fall = await page.evaluate(() => (window as unknown as { fall: Promise<{ crossing: string[]; above: number; frames: number }> }).fall);
      expect(fall.frames).toBeGreaterThan(10);
      expect(fall.crossing).toEqual([]);
      expect(fall.above).toBeLessThanOrEqual(1);
    });
  }

  for (const [width, height] of [
    [390, 844],
    [1440, 900],
  ] as const) {
    test(`at ${width} px the band stays a band with the scale in it`, async ({ page }) => {
      await open(page, width, height, true);
      const h = await page.locator("#record").evaluate((el) => el.getBoundingClientRect().height);
      expect(h).toBeLessThanOrEqual(BAND_MAX[width]);
    });
  }

  test("weighs its motion: one chunk of its own, under 4 KB gzip, and no request off this machine", async ({ page }) => {
    const chunks: number[] = [];
    const off: string[] = [];
    page.on("request", (q) => {
      const host = new URL(q.url()).hostname;
      if (!["localhost", "127.0.0.1"].includes(host) && !RPC_HOSTS.includes(host)) off.push(q.url());
    });
    page.on("response", async (r) => {
      if (!r.url().endsWith(".js")) return;
      const body = await r.body().catch(() => Buffer.from(""));
      if (body.includes(CHUNK_MARK)) chunks.push(gzipSync(body, { level: 9 }).length);
    });
    await open(page, 1440, 900);
    await toStage(page);
    await expect.poll(() => weighState(page)).toBe("reading");
    await expect.poll(() => chunks.length).toBe(1);
    console.log(`the scale's motion chunk, gzip -9: ${chunks[0]} B`);
    expect(chunks[0]).toBeLessThanOrEqual(CHUNK_MAX);
    expect(off).toEqual([]);
  });

  test("costs a phone nothing: below md the stage is not shown and its motion never loads", async ({ page }) => {
    const chunks: string[] = [];
    page.on("response", async (r) => {
      if (r.url().endsWith(".js") && (await r.body().catch(() => Buffer.from(""))).includes(CHUNK_MARK)) chunks.push(r.url());
    });
    await open(page, 390, 844);
    await toStage(page);
    await expect(page.locator("[data-hs]")).toBeHidden();
    await page.locator("#record [data-sigil-tile]").last().scrollIntoViewIfNeeded();
    await page.waitForTimeout(1_000);
    expect(chunks).toEqual([]);
  });

  test("passes axe while it weighs", async ({ page }) => {
    await open(page, 1440, 900);
    await toStage(page);
    await expect.poll(() => weighState(page)).not.toBe("reading");
    const { violations } = await new AxeBuilder({ page }).include("[data-hs]").analyze();
    expect(violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target.join(" ")) }))).toEqual([]);
  });
});
