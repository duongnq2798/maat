import { gzipSync } from "node:zlib";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { STAGE_MOTION, STAGE_PAIR } from "../content/hero-stage";
import { CADENCE, FIRST, PICK_HOLD, weighTimes } from "../lib/motion/hero-scale";
import { routeLiveRpc } from "./fake-live-rpc";
import { RPC_HOSTS } from "./fake-rpc";
import { collectErrors } from "./helpers";

// The hero's replay (paper redesign, PLAN PR 3 and section 5; it ported the night band's e2e/hall-scale.spec.ts to the
// paper stage, and since PR 4 it is the landing's only scale). The page paints posed on the pair's refusal, Decision 3; 1.5 s
// after load it weighs Decision 4, and its "Yes." lands at about 3.3 s; then the pair alternates every 6.4 s. It holds
// off-screen, on a hidden tab and under its Pause key, shows the still frame under reduced motion, weighs a pick from the
// tape (announced), and costs one chunk of 4 KB at most, which a phone runs too. e2e/fake-live-rpc.ts answers every read.

/** The motion's own chunk, gzip -9 (PLAN ruling M7). */
const CHUNK_MAX = 4_096;
/** A string only the hero's motion chunk holds: the selector it finds the beam by. */
const CHUNK_MARK = "[data-stage-beam]";

const row = (n: number) => STAGE_MOTION.find((r) => r.n === n)!;
const [NO, YES] = STAGE_PAIR;

async function open(page: Page, width: number, height: number, reduce = false) {
  await page.setViewportSize({ width, height });
  if (reduce) await page.emulateMedia({ reducedMotion: "reduce" });
  await routeLiveRpc(page, "weekend");
  // Every change of the stage's answer, stamped with the page's own clock, from before the first script runs.
  await page.addInitScript(() => {
    const w = window as unknown as { weighs: [string, string, number][] };
    w.weighs = [];
    new MutationObserver(() => {
      const s = document.querySelector<HTMLElement>("[data-stage]");
      if (!s || s.dataset.watched) return;
      s.dataset.watched = "1";
      new MutationObserver(() => w.weighs.push([s.dataset.weigh!, s.dataset.n!, performance.now()])).observe(s, {
        attributeFilter: ["data-weigh"],
      });
    }).observe(document, { childList: true, subtree: true });
  });
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
}

const stage = (page: Page) => page.locator("#top [data-stage]");
const weighs = (page: Page) => page.evaluate(() => (window as unknown as { weighs: [string, string, number][] }).weighs);

/** Animations running on the stage or the tape. A CSS transition (a colour, the day's slide) is not counted. */
const running = (page: Page) =>
  page.evaluate(
    () =>
      document.getAnimations().filter((a) => {
        const t = (a.effect as KeyframeEffect | null)?.target;
        return a.playState === "running" && !(a instanceof CSSTransition) && t instanceof Element && t.closest("#top") !== null;
      }).length,
  );

test.describe("the hero's replay", () => {
  test("paints posed on the refusal, then lands the pair's 'Yes.' at about 3.3 s, worded from the record", async ({ page }) => {
    const errors = collectErrors(page);
    await open(page, 1440, 900);
    await expect(stage(page)).toHaveAttribute("data-weigh", "yes", { timeout: 8_000 });
    const w = await weighs(page);
    const start = w.find(([s]) => s === "reading")!;
    const yes = w.find(([s]) => s === "yes")!;
    console.log(`the replay: weighing starts at ${Math.round(start[2])} ms, "Yes." lands at ${Math.round(yes[2])} ms`);
    // The first replay never starts before 1.5 s, and answers on the prototype's beat; on a page that hydrated in time,
    // that lands "Yes." by 3.6 s.
    expect(start[2]).toBeGreaterThanOrEqual(FIRST - 50);
    expect(yes[2] - start[2]).toBeLessThanOrEqual(weighTimes(row(YES).lamps).tip + 150);
    if (start[2] <= FIRST + 100) expect(yes[2]).toBeLessThanOrEqual(3_600);
    const s = stage(page);
    await expect(s).toHaveAttribute("data-n", String(YES));
    await expect(s.locator("[data-verdict]")).toHaveText("Yes.");
    await expect(s.locator("[data-stage-link]")).toHaveText(row(YES).line);
    await expect(s.locator("[data-stage-link]")).toHaveAttribute("href", `/ledger/${YES}`);
    await expect(s.locator("[data-day-label]")).toHaveText(row(YES).label);
    await expect(s.locator("[data-stage-order] .st-t.st-long")).toHaveText(row(YES).chip);
    await expect(page.locator(`[data-weigh="${YES}"]`)).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator('[data-tape] [aria-pressed="true"]')).toHaveCount(1);
    // The loop's own weighings are never announced.
    await expect(s.locator("figcaption")).not.toHaveAttribute("aria-live", /.+/);
    expect(errors).toEqual([]);
  });

  test("alternates the pair every 6.4 s, each caption and tape mark the record's own", async ({ page }) => {
    test.setTimeout(60_000);
    await page.clock.install();
    await open(page, 1440, 900);
    await expect(stage(page).locator("[data-stage-pause]")).toBeVisible();
    // The loop starts when the stage's own observer first sees it, which on a busy runner can come a frame after Pause
    // shows: the clock steps on until the first weighing has begun, then runs three cadences and the last answer.
    await page.clock.runFor(FIRST);
    await expect
      .poll(
        async () => {
          await page.clock.runFor(100);
          return (await weighs(page)).length;
        },
        { timeout: 10_000 },
      )
      .toBeGreaterThan(0);
    await page.clock.runFor(3 * CADENCE + 2_500);
    const w = await weighs(page);
    const answers = w.filter(([s]) => s !== "reading").map(([s, n]) => `${s} ${n}`);
    expect(answers.slice(0, 4)).toEqual([`yes ${YES}`, `no ${NO}`, `yes ${YES}`, `no ${NO}`]);
    const starts = w.filter(([s]) => s === "reading").map(([, , t]) => t);
    for (let i = 1; i < 4; i++) expect(Math.abs(starts[i]! - starts[i - 1]! - CADENCE), `gap ${i}`).toBeLessThanOrEqual(50);
    const n = Number(answers[3]!.split(" ")[1]);
    await expect(stage(page)).toHaveAttribute("data-n", String(n));
    await expect(stage(page).locator("[data-stage-a]")).toHaveText(row(n).a);
    await expect(stage(page).locator("[data-stage-status]")).toHaveText(row(n).s);
    await expect(page.locator(`[data-weigh="${n}"]`)).toHaveAttribute("aria-pressed", "true");
  });

  test("holds with nothing running under its Pause key, on a hidden tab and off-screen, and goes on after each", async ({ page }) => {
    test.setTimeout(60_000);
    await open(page, 1440, 900);
    await expect.poll(() => running(page), { timeout: 8_000 }).toBeGreaterThan(0);
    const pause = stage(page).locator("[data-stage-pause]");
    await expect(pause).toBeVisible();
    await expect(pause).toHaveText("Pause");

    await pause.click();
    await expect(pause).toHaveText("Play");
    await expect(stage(page)).toHaveAttribute("data-held", "");
    expect(await running(page)).toBe(0);
    await page.waitForTimeout(CADENCE);
    expect(await running(page)).toBe(0);
    await pause.click();
    await expect(stage(page)).not.toHaveAttribute("data-held", "");
    await expect.poll(() => running(page), { timeout: 4_000 }).toBeGreaterThan(0);

    const hide = (hidden: boolean) =>
      page.evaluate((h) => {
        Object.defineProperty(document, "hidden", { configurable: true, get: () => h });
        document.dispatchEvent(new Event("visibilitychange"));
      }, hidden);
    await hide(true);
    await expect(stage(page)).toHaveAttribute("data-held", "");
    expect(await running(page)).toBe(0);
    await hide(false);
    await expect.poll(() => running(page), { timeout: CADENCE + 2_000 }).toBeGreaterThan(0);

    await page.evaluate(() => document.querySelector("#film, #record")!.scrollIntoView({ block: "start", behavior: "instant" }));
    await expect(stage(page)).toHaveAttribute("data-held", "");
    expect(await running(page)).toBe(0);
    await page.waitForTimeout(CADENCE);
    expect(await running(page)).toBe(0);
  });

  test("under reduced motion shows the still frame, runs nothing, hides Pause, and poses a pick at once, announced", async ({
    page,
  }) => {
    await open(page, 1440, 900, true);
    const s = stage(page);
    await page.waitForTimeout(FIRST + 2_500);
    await expect(s).toHaveAttribute("data-n", String(NO));
    await expect(s.locator("[data-verdict]")).toHaveText("No.");
    expect(await running(page)).toBe(0);
    await expect(s.locator("[data-stage-pause]")).toBeHidden();
    expect((await weighs(page)).filter(([w]) => w === "reading")).toEqual([]);

    // Keyboard: Enter on the tape's № 7 weighs it.
    await page.locator('[data-weigh="7"]').focus();
    await page.keyboard.press("Enter");
    await expect(s).toHaveAttribute("data-n", "7");
    await expect(s).toHaveAttribute("data-weigh", "no");
    await expect(s.locator("[data-verdict]")).toHaveText("No.");
    await expect(s.locator("[data-stage-link]")).toHaveText(row(7).line);
    expect(row(7).line).toContain("not a Claude proposal");
    await expect(s.locator("figcaption")).toHaveAttribute("aria-live", "polite");
    await expect(page.locator('[data-weigh="7"]')).toHaveAttribute("aria-pressed", "true");
    await expect(s).toHaveAttribute("data-aside", "");
    // The pair line dims while another Decision is on the scale, and still reads at AA (the prototype's 0.4 did not).
    await expect(s.locator("[data-pair]")).toHaveCSS("opacity", "0.75");
    const { violations } = await new AxeBuilder({ page }).include("#top").analyze();
    expect(violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target.join(" ")) }))).toEqual([]);
    expect(await running(page)).toBe(0);
  });

  test("a pick weighs that Decision, holds the pair 15 s, then starts again at the refusal", async ({ page }) => {
    test.setTimeout(60_000);
    await page.clock.install();
    await open(page, 1440, 900);
    await expect(stage(page).locator("[data-stage-pause]")).toBeVisible();
    await page.locator('[data-weigh="9"]').click();
    const picked = await page.evaluate(() => performance.now());
    await page.clock.runFor(2_000);
    await expect(stage(page)).toHaveAttribute("data-n", "9");
    await expect(stage(page)).toHaveAttribute("data-weigh", "bill");
    await expect(stage(page).locator("[data-verdict]")).toHaveText("Paid.");
    await expect(stage(page).locator("[data-verdict]")).toHaveCSS("color", "rgb(100, 107, 121)");
    await expect(stage(page).locator("figcaption")).toHaveAttribute("aria-live", "polite");
    await page.clock.runFor(PICK_HOLD + 2_500);
    const w = (await weighs(page)).filter(([, , t]) => t > picked + 1_000);
    expect(w.map(([s, n]) => `${s} ${n}`).slice(0, 3)).toEqual(["bill 9", "reading 9", `no ${NO}`]);
    expect(Math.abs(w[1]![2] - picked - PICK_HOLD)).toBeLessThanOrEqual(100);
    await expect(stage(page).locator("figcaption")).not.toHaveAttribute("aria-live", /.+/);
  });

  test("shows a pick's full label on hover, inside the page, and hides it from assistive tech", async ({ page }) => {
    await open(page, 1440, 900, true);
    const cell = page.locator('[data-weigh="7"]');
    const tip = page.locator('.rt-cell[data-n="7"] .rt-tip');
    await expect(tip).toBeHidden();
    await cell.hover();
    await expect(tip).toBeVisible();
    await expect(tip).toHaveAttribute("aria-hidden", "true");
    await expect(tip).toContainText("№ 7");
    await expect(tip).toContainText("test trade the owner scheduled, not a Claude proposal");
    const box = (await tip.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(1440);
    // WCAG 1.4.13: the pointer can move onto the tooltip without losing it, and Escape hides it where it stands.
    await page.mouse.move(box.x + 20, box.y + box.height + 4);
    await page.mouse.move(box.x + 20, box.y + box.height / 2, { steps: 4 });
    await expect(tip).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(tip).toBeHidden();
    // The last cell's tooltip opens leftward and stays on the page.
    await page.locator('[data-weigh="9"]').hover();
    const last = (await page.locator('.rt-cell[data-n="9"] .rt-tip').boundingBox())!;
    expect(last.x + last.width).toBeLessThanOrEqual(1440);
    // A keyboard focus shows its cell's tooltip, and Escape hides it with the focus left where it is.
    await page.mouse.move(700, 300);
    await page.locator('[data-weigh="2"]').focus();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    const two = page.locator('.rt-cell[data-n="2"] .rt-tip');
    await expect(two).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(two).toBeHidden();
    await expect(page.locator('[data-weigh="2"]')).toBeFocused();
  });

  // Every Decision's words fit the room the caption keeps, so the day line under it stands still whatever is weighed.
  for (const width of [360, 390, 768, 961, 1024, 1180, 1280, 1440, 1920]) {
    test(`at ${width} px the day line stands still whichever Decision the stage holds`, async ({ page }) => {
      await open(page, width, 900, true);
      const tops = new Set<number>();
      for (const r of STAGE_MOTION) {
        await page.locator(`[data-weigh="${r.n}"]`).click();
        await expect(stage(page)).toHaveAttribute("data-n", String(r.n));
        const m = await page.evaluate(() => {
          const why = document.querySelector<HTMLElement>(".st-why")!;
          return { day: Math.round(document.querySelector("[data-day]")!.getBoundingClientRect().top + scrollY), over: why.scrollHeight - why.clientHeight };
        });
        tops.add(m.day);
        expect(m.over, `Decision ${r.n}'s sentences overflow at ${width} px`).toBeLessThanOrEqual(0);
      }
      expect([...tops], `the day line's top at ${width} px`).toHaveLength(1);
    });
  }

  for (const [width, height] of [
    [1440, 900],
    [1024, 768],
    [390, 844],
  ] as const) {
    test(`at ${width} px two replays shift nothing (CLS 0) and the page never scrolls sideways`, async ({ page }) => {
      test.setTimeout(60_000);
      // On a slow CPU too: a late animation start once let the 220 ms swap move the status line, and a slowly parsed
      // tape once narrowed its cells as the row arrived.
      const cdp = await page.context().newCDPSession(page);
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
      await open(page, width, height);
      await page.evaluate(() => {
        const w = window as unknown as { cls: number };
        w.cls = 0;
        new PerformanceObserver((l) => {
          for (const e of l.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[]) {
            if (!e.hadRecentInput) w.cls += e.value;
          }
        }).observe({ type: "layout-shift", buffered: true });
      });
      await expect(stage(page)).toHaveAttribute("data-weigh", "yes", { timeout: 8_000 });
      await expect(stage(page)).toHaveAttribute("data-n", String(NO), { timeout: CADENCE + 1_000 });
      await expect(stage(page)).toHaveAttribute("data-weigh", "no", { timeout: 3_000 });
      expect(await page.evaluate(() => (window as unknown as { cls: number }).cls)).toBe(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    });
  }

  // The order falls from above its pan into it: it never rises over the stage's chip and Pause row, never reaches the
  // caption, and, like the posed chip (whose long label pokes a few px past the column, as the prototype's does), it
  // stays inside the page's gutter.
  test("the falling order stays inside the scene's band and the page", async ({ page }) => {
    await open(page, 1440, 900);
    const fall = await page.evaluate(
      () =>
        new Promise<{ frames: number; outside: string[] }>((done) => {
          const s = document.querySelector<HTMLElement>("[data-stage]")!;
          const top = document.querySelector(".st-top")!;
          const cap = document.querySelector("#stage-cap")!;
          const order = document.querySelector("[data-stage-order]")!;
          let frames = 0;
          const outside = new Set<string>();
          let t0 = 0;
          const tick = () => {
            if (s.dataset.weigh === "reading") {
              t0 ||= performance.now();
              frames++;
              const o = order.getBoundingClientRect();
              if (o.top < top.getBoundingClientRect().bottom) outside.add("over the chip row");
              if (o.bottom > cap.getBoundingClientRect().top) outside.add("into the caption");
              if (o.left < s.getBoundingClientRect().left || o.right > innerWidth - 16) outside.add("past the gutter");
            }
            if (t0 && performance.now() - t0 > 900) done({ frames, outside: [...outside] });
            else requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
        }),
    );
    expect(fall.frames).toBeGreaterThan(10);
    expect(fall.outside).toEqual([]);
  });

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
    await expect(stage(page)).toHaveAttribute("data-weigh", "yes", { timeout: 8_000 });
    await expect.poll(() => chunks.length).toBe(1);
    console.log(`the hero's motion chunk, gzip -9: ${chunks[0]} B`);
    expect(chunks[0]).toBeLessThanOrEqual(CHUNK_MAX);
    expect(off).toEqual([]);
  });

  test("a phone runs the same chunk once, and replays the pair", async ({ page }) => {
    const chunks: string[] = [];
    page.on("response", async (r) => {
      if (r.url().endsWith(".js") && (await r.body().catch(() => Buffer.from(""))).includes(CHUNK_MARK)) chunks.push(r.url());
    });
    await open(page, 390, 844);
    await expect(stage(page)).toHaveAttribute("data-weigh", "yes", { timeout: 8_000 });
    await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: "instant" }));
    await page.waitForTimeout(500);
    expect(chunks).toHaveLength(1);
  });

  test("passes axe while it weighs, and on the answer", async ({ page }) => {
    await open(page, 1440, 900);
    // axe reads colours for a second or more, so it must never read a half-opaque frame of the caption's fade (its words
    // lift away over 200 ms as a weighing starts and rise over 520 ms after the answer): each frame stands still for it.
    const axe = async (when: string) => {
      const { violations } = await new AxeBuilder({ page }).include("#top").analyze();
      expect(violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target.join(" ")) })), when).toEqual([]);
    };
    const why = () => page.evaluate(() => getComputedStyle(document.querySelector("#top .st-why")!).opacity);
    // While it weighs: once the last answer's words have lifted away, the weighing's animations pause where they are.
    await expect(stage(page)).toHaveAttribute("data-weigh", "reading", { timeout: 8_000 });
    await expect.poll(why, { timeout: 3_000 }).toBe("0");
    await page.evaluate(() => document.getAnimations().forEach((a) => a.pause()));
    await axe("reading");
    // On the answer: the stage's own Pause key holds the loop on its answer (Decision 4's "Yes.", or on a slow machine the
    // refusal weighed after it); a weighing still in progress is posed on it at once, and one that ended while axe read
    // is played to its last frame. Nothing moves while axe reads.
    await stage(page).locator("[data-stage-pause]").click();
    await expect(stage(page)).toHaveAttribute("data-held", "");
    await page.evaluate(() => document.getAnimations().forEach((a) => a.finish()));
    await expect(stage(page)).toHaveAttribute("data-weigh", /^(yes|no)$/);
    expect(await why()).toBe("1");
    await axe("on the answer");
  });
});
