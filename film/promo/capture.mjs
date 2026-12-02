#!/usr/bin/env node
// Captures the promo's shots frame by frame, 9:16 first, then 16:9, and writes a manifest that film/promo/assemble.mjs
// turns into the cut. Each frame of a site screen is the page as the site renders it at the film's time: the capture
// pauses every CSS and WAAPI animation and steps its currentTime, and steps the page's JS clock with it
// (lib/stepper.mjs). The type cards are stepped the same way. Read-only: it opens pages and screenshots them.
// Usage: node film/promo/capture.mjs --work <dir> [--site <url>] [--formats tall,wide] [--input <dir>] [--fake-rpc weekend] [--final [--clip-reviewed]]
// or, for a v2 plan (lib/plans.mjs, film/promo/plan-capture.mjs): node film/promo/capture.mjs --plan <x30|demo100> --work <dir> [--site <url>] [--final]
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
import { forbiddenIn, forbiddenRules, rpcHosts } from "../lib/forbidden.mjs";
import { FORMATS } from "../lib/formats.mjs";
import { textLinesInPage } from "../lib/frame.mjs";
import { JOURNAL_RAW_URL } from "../lib/journal.mjs";
import { cardWords, placeholderSlateHtml, promoEndCardHtml, siteMotion } from "../lib/kinetic.mjs";
import { KARAOKE_STYLE } from "../lib/karaoke.mjs";
import {
  PROMO_CLIPS,
  PROMO_DPR,
  PROMO_FORMATS,
  PROMO_FPS,
  chooseScreen,
  framingProblems,
  legibilityProblems,
  promoTimeline,
  screenDpr,
  screenScale,
  screenViewport,
  validatePromo,
} from "../lib/promo.mjs";
import { stepperInit } from "../lib/stepper.mjs";
import { filmFrames, frameScreen, loadScreen, pushOf, readSizesInPage } from "./film-loop.mjs";
import { offlineBase } from "./offline.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const read = (rel) => readFileSync(join(ROOT, rel), "utf8").replace(/\r\n/g, "\n");
const CLIP_EXTENSIONS = [".mp4", ".mov", ".webm", ".mkv"];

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

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url) && process.argv.includes("--plan")) {
  // The v2 plans (lib/plans.mjs): node film/promo/capture.mjs --plan <x30|demo100> --work <dir> [--site <url>] [--formats tall,wide] [--final]
  const { values } = parseArgs({ options: { plan: { type: "string" }, work: { type: "string" }, site: { type: "string" }, formats: { type: "string" }, final: { type: "boolean" } } });
  if (!values.plan || !values.work) throw new Error("usage: node film/promo/capture.mjs --plan <x30|demo100> --work <dir> [--site <url>] [--formats tall,wide] [--final]");
  const { capturePlan } = await import("./plan-capture.mjs");
  const manifest = await capturePlan({
    plan: values.plan,
    work: resolve(values.work),
    site: (values.site ?? "https://maatonbase.xyz").replace(/\/$/, ""),
    formats: (values.formats ?? PROMO_FORMATS.join(",")).split(","),
    final: values.final === true,
    rpc: process.env.RPC,
  });
  process.stdout.write(`manifest: ${join(resolve(values.work), "manifest.json")} (${manifest.total} s; cut: ${manifest.cut.map((c) => c.id).join(", ") || "none"}; placeholders: ${manifest.placeholders.map((p) => p.shot).join(", ") || "none"})
`);
  for (const w of manifest.warnings) process.stdout.write(`warning: ${w}
`);
} else if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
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
