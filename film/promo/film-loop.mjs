// The capture's frame loop, on its own so web/e2e/film-promo-cards.spec.ts runs the very loop film/promo/capture.mjs
// films with. Each frame is the page as the site renders it at the film's time: every CSS and WAAPI animation paused
// and set to the film's clock (lib/stepper.mjs), the page's JS clock (Playwright's fake clock) moved by the same step.
// Read-only: it clicks a page's own button when a shot says so, scrolls, and screenshots.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { unsliceGoal } from "../lib/beats.mjs";
import { frameListText } from "../lib/ffmpeg.mjs";
import { PROMO_FRAME_CSS, textLinesInPage } from "../lib/frame.mjs";
import { forbiddenIn, visibleTextInPage } from "../lib/forbidden.mjs";
import { scrollProgress, stopAfter } from "../lib/plans.mjs";
import { PROMO_FPS, framesOf, screenScale } from "../lib/promo.mjs";
import { clockStep, frameMs } from "../lib/stepper.mjs";

/** How often, in frames, the loop reads what a frame shows for the never-in-frame rules (and always on the last). */
const CHECK_EVERY = 6;
/** How long an action's `ready` selector may take to show, in real ms (a Base read over a public RPC). */
const READY_TIMEOUT = 60_000;

/**
 * Stops the page's JS clock a moment ahead of its time. The clock runs in real time until then, so on a loaded machine
 * the moment can pass before the call lands, and Playwright refuses a time in the past: it tries again further ahead.
 */
export async function pauseClock(page) {
  for (const ahead of [100, 500, 2000, 5000]) {
    const now = await page.evaluate(() => Date.now());
    try {
      await page.clock.pauseAt(now + ahead);
      return;
    } catch (e) {
      if (!/to the past/.test(String(/** @type {Error} */ (e).message))) throw e;
    }
  }
  throw new Error("the page's clock ran past every pause point");
}

/**
 * Runs a shot's action with the clock paused: a mouse click at the centre of `click` (raw input: Playwright's
 * actionability checks wait on animation frames, which the paused clock holds; and a pointer click, as a visitor's,
 * draws no keyboard focus ring), then waits in real time for `ready` (the page's data read from Base). While it waits
 * the JS clock moves 20 ms a poll, so a read's own timers still run; the film's clock starts only after `ready`.
 */
async function runAction(page, action, where) {
  const box = await page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, inView: r.bottom > 0 && r.top < window.innerHeight && r.width > 0 };
  }, action.click);
  if (!box) throw new Error(`${where}: the action's ${action.click} is not on the page`);
  if (!box.inView) throw new Error(`${where}: the action's ${action.click} is outside the frame; frame the shot on it`);
  await page.mouse.click(box.x, box.y);
  const until = Date.now() + READY_TIMEOUT;
  while (!(await page.evaluate((sel) => Boolean(document.querySelector(sel)), action.ready))) {
    if (Date.now() > until) throw new Error(`${where}: ${action.ready} did not show within ${READY_TIMEOUT / 1000} s of the action`);
    await page.clock.runFor(20);
    await new Promise((r) => setTimeout(r, 200));
  }
}

/** Runs in the browser: the scroll position that puts `selector` `top` px below the frame's top, clamped to the page. */
function scrollGoalInPage([selector, top]) {
  const el = document.querySelector(selector);
  if (!el) return null;
  const max = document.documentElement.scrollHeight - window.innerHeight;
  return Math.max(0, Math.min(max, Math.round(el.getBoundingClientRect().top + window.scrollY - top)));
}

/**
 * Films an armed page frame by frame. Frame k is the page `openAt` ms plus k frames into its animations. It stops when
 * lib/plans.mjs stopAfter says (every animation ended; or `filmUntil`'s selector has shown and `dwell` ms more have
 * passed; never before a stepped `scroll` lands), or at the shot's last frame; the last frame filmed then holds the
 * rest of the shot. `action` runs first, with the clock paused. `marks` records the film time each selector first shows.
 * Every CHECK_EVERY frames, and on the last, it reads what the frame shows and stops on anything `rules` forbid.
 * `shoot: false` skips the screenshots (the e2e test of the loop).
 * @param {import("@playwright/test").Page} page
 * @param {{ dir: string, seconds: number, rules?: any, where: string, existing?: "restart" | "keep", openAt?: number, action?: { click: string, ready: string } | null, filmUntil?: { selector: string, dwell: number, max: number } | null, marks?: Record<string, string> | null, scroll?: { to: string, top: number, from: number, until: number } | null, shoot?: boolean }} o
 */
export async function filmFrames(page, { dir, seconds, rules = null, where, existing = "restart", openAt = 0, action = null, filmUntil = null, marks = null, scroll = null, shoot = true }) {
  mkdirSync(dir, { recursive: true });
  const total = framesOf(seconds);
  await pauseClock(page);
  if (action) await runAction(page, action, where);
  const held = await page.evaluate((e) => /** @type {any} */ (window).__filmStepper.arm({ existing: e }), existing);
  if (openAt > 0) await page.clock.runFor(Math.round(openAt));
  const at = (/** @type {number} */ k) => openAt + frameMs(k, PROMO_FPS);
  const from = scroll ? await page.evaluate(() => window.scrollY) : 0;
  const to = scroll ? await page.evaluate(scrollGoalInPage, [scroll.to, scroll.top]) : null;
  if (scroll && to === null) throw new Error(`${where}: the scroll's ${scroll.to} is not on the page`);
  /** @type {Record<string, number | null>} */
  const seen = Object.fromEntries(Object.keys(marks ?? {}).map((m) => [m, null]));
  let untilSeen = /** @type {number | null} */ (null);
  const frames = [];
  const check = async (k) => {
    if (!rules) return;
    const found = forbiddenIn(await page.evaluate(visibleTextInPage), rules);
    if (found.length > 0) throw new Error(`${where}, frame ${k}: the frame shows ${found.join("; ")}`);
  };
  let k = 0;
  for (; k < total; k++) {
    if (k > 0) await page.clock.runFor(clockStep(k, PROMO_FPS));
    if (scroll && to !== null) {
      const y = Math.round(from + (to - from) * scrollProgress(at(k) / 1000, scroll));
      await page.evaluate((top) => window.scrollTo({ top, behavior: "instant" }), y);
    }
    await page.evaluate((ms) => /** @type {any} */ (window).__filmStepper.seek(ms), at(k));
    for (const [name, sel] of Object.entries(marks ?? {})) {
      if (seen[name] === null && (await page.evaluate((s) => Boolean(document.querySelector(s)), sel))) seen[name] = at(k);
    }
    if (filmUntil && untilSeen === null && (await page.evaluate((s) => Boolean(document.querySelector(s)), filmUntil.selector))) untilSeen = at(k);
    const file = `f${String(k).padStart(5, "0")}.jpg`;
    if (shoot) await page.screenshot({ path: join(dir, file), type: "jpeg", quality: 92, caret: "hide", animations: "allow" });
    frames.push({ file, duration: 1 / PROMO_FPS });
    if (k % CHECK_EVERY === 0) await check(k);
    const ended = k > 0 && !filmUntil ? await page.evaluate((ms) => /** @type {any} */ (window).__filmStepper.ended(ms), at(k)) : false;
    if (stopAfter({ k, atMs: at(k), ended, until: filmUntil, seenAt: untilSeen, scrollUntil: scroll ? scroll.until * 1000 : null })) break;
  }
  await check(k);
  if (filmUntil && untilSeen === null) throw new Error(`${where}: ${filmUntil.selector} never showed in ${seconds} s of film`);
  const filmed = frames.length / PROMO_FPS;
  if (seconds - filmed > 1e-6) frames[frames.length - 1].duration += seconds - filmed;
  const list = join(dir, "frames.txt");
  writeFileSync(list, frameListText(frames));
  return { list, filmedFrames: frames.length, animations: held, frames: frames.map((f) => f.file), marks: seen, filmedMs: Math.round((frames.length * 1000) / PROMO_FPS), untilSeen };
}

/** Loads a page screen and says whether it is ready: the page shows its `needs` selector. */
export async function loadScreen(page, site, screen, timeout) {
  await page.clock.resume();
  await page.goto(`${site}${screen.path}`, { waitUntil: "networkidle", timeout: 90_000 });
  await page.addStyleTag({ content: PROMO_FRAME_CSS });
  try {
    await page.locator(screen.needs).first().waitFor({ state: "visible", timeout });
    return true;
  } catch {
    return false;
  }
}

/** Puts the screen's element `top` CSS px below the top of the frame, moved so no line of text is cut by the edge. */
export async function frameScreen(page, frame) {
  const target = page.locator(frame.scrollTo).first();
  const at = await target.evaluate((el) => ({ y: el.getBoundingClientRect().top + window.scrollY, max: document.documentElement.scrollHeight - window.innerHeight }));
  const goal = Math.max(0, Math.min(at.max, Math.round(at.y - frame.top)));
  const { lines, edge } = await page.evaluate(textLinesInPage);
  const to = unsliceGoal({ y: goal, lines, edge, limit: at.max });
  await page.evaluate((y) => window.scrollTo({ top: y, behavior: "instant" }), to);
  await page.evaluate(() => document.fonts.ready);
}

/** The centre of `selector` on the frame, in the format's pixels: where a push-in keeps still while it closes in. */
async function focusPoint(page, selector, scale) {
  const r = await page.locator(selector).first().evaluate((el) => {
    const b = el.getBoundingClientRect();
    return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
  });
  return { x: Math.round(r.x * scale), y: Math.round(r.y * scale) };
}

/** A screen's push in one format, with its focus measured on the filmed page in the format's pixels; null without one. */
export async function pushOf(page, screen, format) {
  if (!screen.push) return null;
  const { from, to, zoom, focus } = screen.push;
  return { from, to, zoom: zoom[format], focus: await focusPoint(page, focus, screenScale(screen, format)) };
}

/** Runs in the browser: each visible element matching `selector` with text, and its font size in CSS px. */
export function readSizesInPage(selector) {
  return [...document.querySelectorAll(selector)]
    .filter((el) => el.textContent?.trim() && el.getBoundingClientRect().width > 0)
    .map((el) => ({ text: /** @type {string} */ (el.textContent).trim(), css: Number.parseFloat(getComputedStyle(el).fontSize) }));
}
