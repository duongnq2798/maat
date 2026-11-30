#!/usr/bin/env node
// Captures the promo's shots frame by frame, 9:16 first, then 16:9, and writes a manifest that film/promo/assemble.mjs
// turns into the cut. Each frame of a site screen is the page as the site renders it at the film's time: the capture
// pauses every CSS and WAAPI animation and steps its currentTime, and steps the page's JS clock with it
// (lib/stepper.mjs). The type cards are stepped the same way. Read-only: it opens pages and screenshots them.
// Usage: node film/promo/capture.mjs --work <dir> [--site <url>] [--formats tall,wide] [--input <dir>] [--fake-rpc weekend] [--final [--clip-reviewed]]
// --fake-rpc films a local build (npx serve out) with Base answered by web/e2e/fake-live-rpc.ts and every other
// request outside the site blocked. --final stops while any shot has no ready screen, so a posted cut never shows a
// PLACEHOLDER slate. An owner recording has no page text to read, so the never-in-frame rules cannot check it: --final
// also stops on a shot that shows one unless --clip-reviewed says the owner has looked at every frame of it.

import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { userInfo } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { playwright } from "../capture.mjs";
import { unsliceGoal } from "../lib/beats.mjs";
import { frameListText } from "../lib/ffmpeg.mjs";
import { forbiddenIn, forbiddenRules, rpcHosts, visibleTextInPage } from "../lib/forbidden.mjs";
import { FORMATS } from "../lib/formats.mjs";
import { PROMO_FRAME_CSS, textLinesInPage } from "../lib/frame.mjs";
import { JOURNAL_RAW_URL } from "../lib/journal.mjs";
import { cardWords, placeholderSlateHtml, promoEndCardHtml, siteMotion } from "../lib/kinetic.mjs";
import { KARAOKE_STYLE } from "../lib/karaoke.mjs";
import {
  PROMO_CLIPS,
  PROMO_DPR,
  PROMO_FORMATS,
  PROMO_FPS,
  chooseScreen,
  framesOf,
  framingProblems,
  legibilityProblems,
  promoTimeline,
  screenDpr,
  screenScale,
  screenViewport,
  validatePromo,
} from "../lib/promo.mjs";
import { clockStep, frameMs, stepperInit } from "../lib/stepper.mjs";
import { offlineBase } from "./offline.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const read = (rel) => readFileSync(join(ROOT, rel), "utf8").replace(/\r\n/g, "\n");
const CLIP_EXTENSIONS = [".mp4", ".mov", ".webm", ".mkv"];
/** How often, in frames, the capture reads what a frame shows for the never-in-frame rules (and always on the last). */
const CHECK_EVERY = 6;

/** The owner recordings for the promo in the input folder: base name → file. */
export function findPromoClips(inputDir) {
  /** @type {Record<string, string>} */
  const found = {};
  if (!existsSync(inputDir)) return found;
  for (const name of readdirSync(inputDir)) {
    const dot = name.lastIndexOf(".");
    if (PROMO_CLIPS.includes(name.slice(0, dot)) && CLIP_EXTENSIONS.includes(name.slice(dot).toLowerCase())) found[name.slice(0, dot)] = join(inputDir, name);
  }
  return found;
}

/**
 * Stops the page's JS clock a moment ahead of its time. The clock runs in real time until then, so on a loaded machine
 * (a 16:9 frame at twice its pixels takes a while to screenshot) the moment can pass before the call lands, and
 * Playwright refuses a time in the past: it tries again a little further ahead.
 */
async function pauseClock(page) {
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
 * Films an armed page frame by frame until every finite animation has ended (and no endless one is on screen), or
 * until the shot's last frame; the last frame filmed then holds the rest of the shot. Frame k is the page `openAt` ms
 * plus k frames into its animations, so a shot can open on a card already printing in. Every CHECK_EVERY frames, and
 * on the last, it reads what the frame shows and stops on anything the never-in-frame rules forbid.
 */
async function filmFrames(page, { dir, seconds, rules, where, existing, openAt = 0 }) {
  mkdirSync(dir, { recursive: true });
  const total = framesOf(seconds);
  await pauseClock(page);
  const held = await page.evaluate((e) => /** @type {any} */ (window).__filmStepper.arm({ existing: e }), existing);
  // The page's JS clock opens where its animations do.
  if (openAt > 0) await page.clock.runFor(Math.round(openAt));
  const at = (/** @type {number} */ k) => openAt + frameMs(k, PROMO_FPS);
  const frames = [];
  const check = async (k) => {
    const found = forbiddenIn(await page.evaluate(visibleTextInPage), rules);
    if (found.length > 0) throw new Error(`${where}, frame ${k}: the frame shows ${found.join("; ")}`);
  };
  let k = 0;
  for (; k < total; k++) {
    if (k > 0) await page.clock.runFor(clockStep(k, PROMO_FPS));
    await page.evaluate((ms) => /** @type {any} */ (window).__filmStepper.seek(ms), at(k));
    const file = `f${String(k).padStart(5, "0")}.jpg`;
    await page.screenshot({ path: join(dir, file), type: "jpeg", quality: 92, caret: "hide", animations: "allow" });
    frames.push({ file, duration: 1 / PROMO_FPS });
    if (k % CHECK_EVERY === 0) await check(k);
    if (k > 0 && (await page.evaluate((ms) => /** @type {any} */ (window).__filmStepper.ended(ms), at(k)))) break;
  }
  await check(k);
  const filmed = frames.length / PROMO_FPS;
  if (seconds - filmed > 1e-6) frames[frames.length - 1].duration += seconds - filmed;
  const list = join(dir, "frames.txt");
  writeFileSync(list, frameListText(frames));
  return { list, filmedFrames: frames.length, animations: held };
}

/** Loads a page screen and says whether it is ready: the page shows its `needs` selector. */
async function loadScreen(page, site, screen, timeout) {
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
async function frameScreen(page, frame) {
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
async function pushOf(page, screen, format) {
  if (!screen.push) return null;
  const { from, to, zoom, focus } = screen.push;
  return { from, to, zoom: zoom[format], focus: await focusPoint(page, focus, screenScale(screen, format)) };
}

/** Runs in the browser: each visible element matching `selector` with text, and its font size in CSS px. */
function readSizesInPage(selector) {
  return [...document.querySelectorAll(selector)]
    .filter((el) => el.textContent?.trim() && el.getBoundingClientRect().width > 0)
    .map((el) => ({ text: /** @type {string} */ (el.textContent).trim(), css: Number.parseFloat(getComputedStyle(el).fontSize) }));
}

export async function capturePromo({ site, work, formats, input, fakeRpc, final = false, clipReviewed = false }) {
  const words = JSON.parse(read("film/promo.json"));
  const problems = validatePromo(undefined, words);
  if (problems.length > 0) throw new Error(`the promo's plan:\n${problems.join("\n")}`);
  const motion = siteMotion(read("web/app/globals.css"));
  const mark = read("web/brand/src/mark.svg");
  const fontsDir = join(ROOT, "web/node_modules/geist/dist/fonts");
  const owner = /githubusercontent\.com\/([^/]+)\//.exec(JOURNAL_RAW_URL)?.[1] ?? "";
  const rules = forbiddenRules({ hosts: rpcHosts(read("web/lib/live/rpc.ts")), users: [userInfo().username, owner] });
  const clips = findPromoClips(input);
  const { shots, total } = promoTimeline();
  const warnings = [];
  const manifest = { site, fakeRpc: fakeRpc ?? null, fps: PROMO_FPS, total, final, clipReviewed, formats: {}, placeholders: [], warnings };

  const { chromium } = playwright();
  const browser = await chromium.launch();
  try {
    for (const format of formats) {
      const f = FORMATS[format];
      const dir = join(work, format);
      rmSync(dir, { recursive: true, force: true });
      mkdirSync(dir, { recursive: true });
      /** @type {import("@playwright/test").BrowserContext[]} */
      const contexts = [];
      /** A page in a context of its own per CSS viewport and pixel ratio, so a close-up lays the site out at its size. */
      const pages = new Map();
      const pageAt = async (/** @type {{ width: number, height: number }} */ viewport, /** @type {number} */ dpr) => {
        const key = `${viewport.width}x${viewport.height}@${dpr}`;
        if (pages.has(key)) return pages.get(key);
        const context = await browser.newContext({ viewport, deviceScaleFactor: dpr, colorScheme: "light", reducedMotion: "no-preference", locale: "en-US", timezoneId: "America/New_York" });
        contexts.push(context);
        await context.addInitScript(stepperInit);
        await context.clock.install({ time: Date.now() });
        const page = await context.newPage();
        if (fakeRpc) await offlineBase(context, page, { root: ROOT, site, scenario: fakeRpc });
        pages.set(key, page);
        return page;
      };
      const pageFor = (screen) => pageAt(screenViewport(screen, format), screenDpr(screen, format));
      const cardPage = await (await pageAt(f.viewport, PROMO_DPR[format])).context().newPage();
      const entries = [];
      for (const [i, shot] of shots.entries()) {
        const name = `${String(i + 1).padStart(2, "0")}-${shot.id}`;
        const where = `[${format}] ${shot.id}`;
        const shotDir = join(dir, name);
        const entry = { index: i + 1, id: shot.id, start: shot.start, end: shot.end, seconds: shot.seconds, line: shot.line, caption: shot.caption !== false };
        // A page screen is ready when the live page shows what it needs; a clip when the owner's recording is there.
        const loaded = new Set();
        const { screen, skipped } = await (async () => {
          for (const s of shot.screens) {
            if (s.kind === "page" && s.path && (await loadScreen(await pageFor(s), site, s, 45_000))) loaded.add(s.id);
          }
          return chooseScreen(shot, (s) => (s.kind === "page" ? loaded.has(s.id) : s.kind === "clip" ? Boolean(clips[s.clip]) : true));
        })();
        entry.skipped = skipped;
        process.stdout.write(`${where}: ${screen ? screen.id : "PLACEHOLDER"} (${shot.seconds} s)\n`);
        if (screen === null) {
          if (final) throw new Error(`--final: ${where} has no ready screen (${skipped.map((x) => `${x.id} ${x.why}`).join("; ")}), so the cut would show a PLACEHOLDER slate`);
          const hook = shot.screens.find((s) => s.waitsFor) ?? shot.screens[0];
          const html = placeholderSlateHtml({ format, fontsDir, motion, title: shot.title, waitsFor: hook.waitsFor ?? "a screen", words: words.cards.placeholder });
          const found = forbiddenIn(cardWords({ words: words.cards.placeholder, title: shot.title, waitsFor: hook.waitsFor }).join("\n"), rules);
          if (found.length > 0) throw new Error(`${where}: the slate shows ${found.join("; ")}`);
          mkdirSync(shotDir, { recursive: true });
          const file = join(shotDir, "slate.html");
          writeFileSync(file, html);
          await cardPage.clock.resume();
          await cardPage.goto(pathToFileURL(file).href);
          const filmed = await filmFrames(cardPage, { dir: shotDir, seconds: shot.seconds, rules, where, existing: "restart" });
          Object.assign(entry, { screen: null, kind: "frames", list: filmed.list, filmedFrames: filmed.filmedFrames, placeholder: true, waitsFor: hook.waitsFor });
          if (format === formats[0]) manifest.placeholders.push({ shot: shot.id, waitsFor: hook.waitsFor });
        } else if (screen.kind === "card") {
          const html = promoEndCardHtml({ format, fontsDir, mark, motion, words: words.cards.end });
          mkdirSync(shotDir, { recursive: true });
          const file = join(shotDir, "card.html");
          writeFileSync(file, html);
          await cardPage.clock.resume();
          await cardPage.goto(pathToFileURL(file).href);
          const filmed = await filmFrames(cardPage, { dir: shotDir, seconds: shot.seconds, rules, where, existing: "restart" });
          const push = await pushOf(cardPage, screen, format);
          Object.assign(entry, { screen: screen.id, kind: "frames", list: filmed.list, filmedFrames: filmed.filmedFrames, push, placeholder: false });
        } else if (screen.kind === "clip") {
          // The never-in-frame rules read page text, and a recording has none: its frames are the owner's to check.
          if (final && !clipReviewed) throw new Error(`--final: ${where} shows the owner recording ${screen.clip}, which the never-in-frame rules cannot read; look at every frame of it (film/input/README.md), then pass --clip-reviewed`);
          warnings.push(`${where}: the recording ${screen.clip} is not checked by the never-in-frame rules${clipReviewed ? "; the owner passed --clip-reviewed" : ": look at its frames"}`);
          Object.assign(entry, { screen: screen.id, kind: "video", file: clips[screen.clip], crop: screen.crop?.[format] ?? null, placeholder: false });
        } else {
          const page = await pageFor(screen);
          await frameScreen(page, screen.frame[format]);
          const scale = screenScale(screen, format);
          // The words the shot is about must read at the size the cut is watched at, before any push makes them larger.
          const sizes = (await page.evaluate(readSizesInPage, screen.reads)).map((x) => ({ text: x.text, px: x.css * scale }));
          const small = legibilityProblems({ sizes, format });
          if (small.length > 0) throw new Error(`${where}: ${small.join("; ")}. Bring the shot closer with its viewport in lib/promo.mjs`);
          const filmed = await filmFrames(page, { dir: shotDir, seconds: shot.seconds, rules, where, existing: screen.arm ?? "restart", openAt: screen.openAt ?? 0 });
          const push = await pushOf(page, screen, format);
          // No line of the page may be cut by the frame's top or the caption panel's, at any moment of the push.
          const { lines } = await page.evaluate(textLinesInPage);
          const scrollY = await page.evaluate(() => window.scrollY);
          const onFrame = lines.map((l) => ({ top: (l.top - scrollY) * scale, bottom: (l.bottom - scrollY) * scale }));
          const cut = framingProblems({ lines: onFrame, panelTop: shot.caption === false ? null : KARAOKE_STYLE[format].panelTop, push });
          if (cut.length > 0) throw new Error(`${where}: ${cut.join("; ")}. Frame the shot again in lib/promo.mjs`);
          Object.assign(entry, {
            screen: screen.id,
            label: screen.label,
            kind: "frames",
            list: filmed.list,
            filmedFrames: filmed.filmedFrames,
            animations: filmed.animations,
            viewport: screenViewport(screen, format),
            dpr: screenDpr(screen, format),
            openAt: screen.openAt ?? 0,
            reads: sizes.map((x) => ({ text: x.text, px: Math.round(x.px * 10) / 10 })),
            push,
            placeholder: false,
          });
          if (filmed.animations === 0) warnings.push(`${where}: no animation was on the page when the shot started, so its first frames are a still`);
        }
        entries.push(entry);
      }
      manifest.formats[format] = { shots: entries };
      for (const context of contexts) await context.close();
    }
  } finally {
    await browser.close();
  }
  mkdirSync(work, { recursive: true });
  writeFileSync(join(work, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  return manifest;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({
    options: {
      work: { type: "string" },
      site: { type: "string" },
      formats: { type: "string" },
      input: { type: "string" },
      "fake-rpc": { type: "string" },
      final: { type: "boolean" },
      "clip-reviewed": { type: "boolean" },
    },
  });
  if (!values.work) throw new Error("usage: node film/promo/capture.mjs --work <dir> [--site <url>] [--formats tall,wide] [--fake-rpc weekend] [--final [--clip-reviewed]]");
  const manifest = await capturePromo({
    work: resolve(values.work),
    site: (values.site ?? "https://maatonbase.xyz").replace(/\/$/, ""),
    formats: (values.formats ?? PROMO_FORMATS.join(",")).split(","),
    input: resolve(values.input ?? join(ROOT, "film/input")),
    fakeRpc: values["fake-rpc"],
    final: values.final === true,
    clipReviewed: values["clip-reviewed"] === true,
  });
  process.stdout.write(`manifest: ${join(resolve(values.work), "manifest.json")} (${manifest.total} s, placeholders: ${manifest.placeholders.map((p) => p.shot).join(", ") || "none"})\n`);
  for (const w of manifest.warnings) process.stdout.write(`warning: ${w}\n`);
}
