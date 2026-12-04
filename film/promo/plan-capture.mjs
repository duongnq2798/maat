// Captures a v2 plan (lib/plans.mjs: x30, demo100) frame by frame, 9:16 then 16:9, and writes the manifest that
// film/promo/assemble.mjs --plan turns into the cut. Run through film/promo/capture.mjs --plan. Read-only: it opens the
// site's pages, clicks a page's own replay button, runs allowlisted read-only commands (lib/term.mjs) and screenshots.
//
// Before any frame it reads the sources the plan's words name: the fork evals' and the fuzz's results files (a shot
// whose source is not in the checkout is cut, its documented variant) and the CHAIN values from the live pages (the
// cap from the landing rulebook's cap line while its plate says live, the outside wallets from /proof). Every line is filled
// from them (lib/fill.mjs) and written into the manifest, which assemble compares the voice takes with.

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { userInfo } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { playwright } from "../capture.mjs";
import { frameListText } from "../lib/ffmpeg.mjs";
import { lineTexts, placeholdersIn } from "../lib/fill.mjs";
import { forbiddenIn, forbiddenRules, rpcHosts } from "../lib/forbidden.mjs";
import { FORMATS } from "../lib/formats.mjs";
import { PROMO_FRAME_CSS, textLinesInPage } from "../lib/frame.mjs";
import { JOURNAL_RAW_URL } from "../lib/journal.mjs";
import { KARAOKE_STYLE } from "../lib/karaoke.mjs";
import { END_CARD_V2_AT, placeholderSlateHtml, promoEndCardHtml, siteMotion } from "../lib/kinetic.mjs";
import { CAPTURES, lineEnd, planOf, planTimeline, resolvePlan, scrollIn, segmentFrames, validatePlan } from "../lib/plans.mjs";
import { PROMO_DPR, PROMO_FPS, framingProblems, legibilityProblems, screenDpr, screenScale, screenViewport } from "../lib/promo.mjs";
import { CHAIN_CAPTURES, chainCapturedValue, chainValues, planFileSources, recordedTxHashes } from "../lib/sources.mjs";
import { stepperInit } from "../lib/stepper.mjs";
import { STREAM_GLIDE, TERM_COMMANDS, forkPlate, liveReadPlate, runArgs, streamSchedule, termInvocation, termRows, termStreamCardHtml, termStreamInPage, termStreamParts } from "../lib/term.mjs";
import { filmFrames, frameScreen, loadScreen, pushOf, readSizesInPage } from "./film-loop.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const read = (rel) => readFileSync(join(ROOT, rel), "utf8").replace(/\r\n/g, "\n");

/** The CHAIN captures a plan's words need: cap_pct for {{CHAIN:cap_pct}}, outside_wallets for the S10 sentence. */
export function chainNeeds(words) {
  const names = new Set();
  for (const line of Object.values(words.lines ?? {})) for (const t of lineTexts(line)) for (const p of placeholdersIn(t)) if (p.source === "CHAIN") names.add(p.path);
  const needs = new Set();
  for (const n of names) {
    if (n === "cap_pct") needs.add("cap_pct");
    else if (n === "outside_briefs_sentence" || n === "outside_wallets") needs.add("outside_wallets");
    else throw new Error(`CHAIN:${n} has no capture (lib/sources.mjs CHAIN_CAPTURES)`);
  }
  return [...needs];
}

/** Reads one CHAIN value from its live page: waits for its cell, then for two reads 600 ms apart that agree. */
async function readChain(page, site, name) {
  const spec = /** @type {any} */ (CHAIN_CAPTURES)[name];
  await page.goto(`${site}${spec.path}`, { waitUntil: "networkidle", timeout: 90_000 });
  await page.locator(spec.selector).first().waitFor({ state: "visible", timeout: 90_000 });
  if (spec.guard) await page.locator(`${spec.guard.selector}:text("${spec.guard.says}")`).first().waitFor({ state: "visible", timeout: 60_000 });
  let last = null;
  for (let i = 0; i < 40; i++) {
    const text = await page.locator(spec.selector).first().innerText();
    // textContent: the plate is upper-cased by CSS, and the guard compares the DOM's own word.
    const guard = spec.guard ? await page.locator(spec.guard.selector).first().textContent() : undefined;
    try {
      const v = chainCapturedValue(name, text, guard);
      if (v === last) return v;
      last = v;
    } catch (e) {
      if (i === 39) throw e;
    }
    await new Promise((r) => setTimeout(r, 600));
  }
  throw new Error(`CHAIN:${name}: the cell never settled on one value`);
}

/** The head block and its time, read once over the RPC (keyless JSON-RPC; the URL is never printed or drawn). */
async function headBlock(rpc) {
  const call = async (method, params) => {
    const res = await fetch(rpc, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
    const body = await res.json();
    if (body.error) throw new Error(`${method}: JSON-RPC error ${body.error.code}`);
    return body.result;
  };
  const block = await call("eth_getBlockByNumber", ["latest", false]);
  return { block: Number(BigInt(block.number)), time: Number(BigInt(block.timestamp)) };
}

/**
 * Runs a term screen's command once (both formats show the same run): its stdout, exit code, UTC time and, for a
 * chain read, the head block just after it. Stops when the exit code is not 0.
 */
function runTerm(screen, { rpc, txs }) {
  const spec = /** @type {any} */ (TERM_COMMANDS)[screen.command];
  if (!existsSync(join(ROOT, spec.needs))) return { ready: false, why: `${spec.needs} is not in this checkout` };
  const tx = screen.command === "verify-decision" ? txs[screen.decision - 1] : undefined;
  if (screen.command === "verify-decision" && !tx) throw new Error(`term ${screen.id}: the committed record has no Decision ${screen.decision}`);
  if (spec.chain && !rpc) throw new Error(`term ${screen.id}: set RPC to a keyless Base mainnet RPC (export RPC=https://mainnet.base.org); it is never drawn`);
  const inv = termInvocation({ command: screen.command, tx });
  const utc = new Date().toISOString();
  const r = spawnSync(process.execPath, [join(ROOT, inv.script), ...runArgs(inv.args, rpc ?? "")], { cwd: ROOT, encoding: "utf8", timeout: 180_000, env: { ...process.env } });
  if (r.error) throw r.error;
  const exit = r.status ?? -1;
  const expect = screen.expectExit ?? 0;
  if (exit !== expect) throw new Error(`term ${screen.id}: ${inv.prompt} exited ${exit}, not ${expect}:\n${r.stdout}\n${r.stderr}`);
  return { ready: true, prompt: inv.prompt, stdout: r.stdout, exit, utc, tx: tx ?? null };
}

export async function capturePlan({ plan: planId, site, work, formats, final = false, rpc }) {
  const plan = planOf(planId);
  const words = JSON.parse(read(plan.words));
  const problems = validatePlan(plan, words);
  if (problems.length > 0) throw new Error(`the plan ${planId}:\n${problems.join("\n")}`);
  const motion = siteMotion(read("web/app/globals.css"));
  const mark = read("web/brand/src/mark.svg");
  const fontsDir = join(ROOT, "web/node_modules/geist/dist/fonts");
  const owner = /githubusercontent\.com\/([^/]+)\//.exec(JOURNAL_RAW_URL)?.[1] ?? "";
  const rules = forbiddenRules({ hosts: rpcHosts(read("web/lib/live/rpc.ts")), users: [userInfo().username, owner] });
  const files = planFileSources(ROOT, existsSync);
  const warnings = [];
  // A dry run measures every shot and lists what --final would stop on; --final stops on the first.
  const dryOrStop = (/** @type {string} */ problem) => {
    if (final) throw new Error(problem);
    warnings.push(`would stop --final: ${problem}`);
    process.stdout.write(`warning: ${problem}\n`);
  };

  const { chromium } = playwright();
  const browser = await chromium.launch();
  try {
    // The CHAIN values, read from the live pages before any frame.
    const reader = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "en-US", timezoneId: "America/New_York" });
    const readPage = await reader.newPage();
    /** @type {Record<string, string>} */
    const raw = {};
    for (const name of chainNeeds(words)) raw[name] = await readChain(readPage, site, name);
    await reader.close();
    const chain = chainValues(raw);
    const sources = { EVALS: files.EVALS, FUZZ: files.FUZZ, CHAIN: chain };
    const { shots: kept, cut } = resolvePlan(plan, words, sources);
    for (const c of cut) warnings.push(`${c.id} is cut: ${c.why}`);
    const { shots, total } = planTimeline(kept);
    if (total < plan.seconds.min || total > plan.seconds.max) throw new Error(`${planId} would last ${total} s with these sources, not ${plan.seconds.min} to ${plan.seconds.max} s`);

    // Each term command runs once, for both formats.
    const txs = recordedTxHashes(ROOT);
    /** @type {Record<string, any>} */
    const terms = {};
    for (const shot of shots) {
      for (const screen of shot.screens.filter((s) => s.kind === "term")) {
        const run = runTerm(screen, { rpc, txs });
        if (run.ready && TERM_COMMANDS[screen.command].chain) Object.assign(run, await headBlock(/** @type {string} */ (rpc)));
        terms[shot.id] = run;
      }
    }

    const manifest = {
      plan: planId,
      site,
      fakeRpc: null,
      fps: PROMO_FPS,
      total,
      final,
      clipReviewed: false,
      formats: {},
      placeholders: [],
      warnings,
      cut,
      sources: { EVALS: files.EVALS !== null, FUZZ: files.FUZZ !== null, CHAIN: chain },
      lines: Object.fromEntries(shots.filter((s) => s.line !== null).map((s) => [s.line, s.text])),
      terms: Object.fromEntries(Object.entries(terms).map(([id, t]) => [id, { ready: t.ready, prompt: t.prompt, exit: t.exit, utc: t.utc, block: t.block ?? null, blockTime: t.time ?? null, tx: t.tx ?? null, stdout: t.stdout }])),
    };

    for (const format of formats) {
      const f = FORMATS[format];
      if (!f) throw new Error(`unknown format ${format}`);
      const dir = join(work, format);
      rmSync(dir, { recursive: true, force: true });
      mkdirSync(dir, { recursive: true });
      const contexts = [];
      const pages = new Map();
      const pageAt = async (viewport, dpr) => {
        const key = `${viewport.width}x${viewport.height}@${dpr}`;
        if (pages.has(key)) return pages.get(key);
        const context = await browser.newContext({ viewport, deviceScaleFactor: dpr, colorScheme: "light", reducedMotion: "no-preference", locale: "en-US", timezoneId: "America/New_York" });
        contexts.push(context);
        await context.addInitScript(stepperInit);
        await context.clock.install({ time: Date.now() });
        const page = await context.newPage();
        pages.set(key, page);
        return page;
      };
      const pageFor = (screen) => pageAt(screenViewport(screen, format), screenDpr(screen, format));
      const cardPage = await (await pageAt(f.viewport, PROMO_DPR[format])).context().newPage();
      const filmCard = async (html, shotDir, seconds, where, { fit = false } = {}) => {
        mkdirSync(shotDir, { recursive: true });
        const file = join(shotDir, "card.html");
        writeFileSync(file, html);
        await cardPage.clock.resume();
        await cardPage.goto(pathToFileURL(file).href);
        await cardPage.evaluate(() => document.fonts.ready);
        // A streamed term card: its window follows the newest line, so the last line (the exit code, or the footnote)
        // must end inside it when the shot ends; a frame never holds a line printed into hidden space.
        if (fit) {
          const streamed = await cardPage.evaluate(termStreamInPage, STREAM_GLIDE);
          if (!streamed.fits) dryOrStop(`${where}: the terminal window's last line does not end inside its ${streamed.view} px`);
        }
        return filmFrames(cardPage, { dir: shotDir, seconds, rules, where, existing: "restart" });
      };
      const readsCheck = async (page, screen, where) => {
        const scale = screenScale(screen, format);
        const sizes = (await page.evaluate(readSizesInPage, screen.reads)).map((x) => ({ text: x.text, px: x.css * scale }));
        const small = legibilityProblems({ sizes, format });
        if (small.length > 0) dryOrStop(`${where}: ${small.join("; ")}. Bring the shot closer with its viewport in lib/plans.mjs`);
        return sizes.map((x) => ({ text: x.text.slice(0, 80), px: Math.round(x.px * 10) / 10 }));
      };

      // The shared captures the kept shots take segments of.
      /** @type {Record<string, any>} */
      const captures = {};
      for (const id of new Set(shots.flatMap((s) => s.screens.filter((x) => x.kind === "segment").map((x) => x.capture)))) {
        const cap = /** @type {any} */ (CAPTURES)[id];
        const where = `[${format}] capture ${id}`;
        const page = await pageFor(cap);
        if (!(await loadScreen(page, site, cap, 60_000))) {
          if (final) throw new Error(`--final: ${where}: ${cap.needs} did not show`);
          captures[id] = null;
          warnings.push(`${where}: ${cap.needs} did not show; its shots are PLACEHOLDER slates`);
          continue;
        }
        await frameScreen(page, cap.frame[format]);
        const capDir = join(dir, `capture-${id}`);
        const filmed = await filmFrames(page, { dir: capDir, seconds: cap.filmUntil.max, rules, where, existing: "restart", action: cap.action, filmUntil: cap.filmUntil, marks: cap.marks });
        const reads = await readsCheck(page, cap, where);
        // Close the dialog the action opened, so the next load starts clean.
        await page.keyboard.press("Escape").catch(() => {});
        captures[id] = { dir: capDir, frames: filmed.frames.map((x) => join(capDir, x)), marks: filmed.marks, filmedMs: filmed.filmedMs, reads, viewport: screenViewport(cap, format), dpr: screenDpr(cap, format) };
        process.stdout.write(`${where}: ${filmed.filmedFrames} frames, marks ${JSON.stringify(filmed.marks)}\n`);
      }

      const entries = [];
      for (const [i, shot] of shots.entries()) {
        const name = `${String(i + 1).padStart(2, "0")}-${shot.id}`;
        const where = `[${format}] ${shot.id}`;
        const shotDir = join(dir, name);
        const entry = { index: i + 1, id: shot.id, start: shot.start, end: shot.end, seconds: shot.seconds, line: shot.line, lineEnd: lineEnd(shot, shots), caption: shot.caption !== false && shot.line !== null };
        const screen = shot.screens[0];
        let ready = true;
        if (screen.kind === "segment") {
          const cap = captures[screen.capture];
          if (!cap) ready = false;
          else {
            const frames = segmentFrames(cap, screen.segment, shot.seconds);
            mkdirSync(shotDir, { recursive: true });
            const list = join(shotDir, "frames.txt");
            const durations = frames.map((file) => ({ file: relative(shotDir, file).replace(/\\/g, "/"), duration: 1 / PROMO_FPS }));
            durations[durations.length - 1].duration += Math.max(0, shot.seconds - frames.length / PROMO_FPS);
            writeFileSync(list, frameListText(durations));
            Object.assign(entry, { screen: screen.id, label: CAPTURES[screen.capture].label, kind: "frames", list, filmedFrames: frames.length, capture: screen.capture, segment: screen.segment, reads: cap.reads, viewport: cap.viewport, dpr: cap.dpr, push: null, placeholder: false });
          }
        } else if (screen.kind === "term") {
          const run = terms[shot.id];
          if (!run?.ready) ready = false;
          else {
            const spec = TERM_COMMANDS[screen.command];
            const source = screen.command === "fork-evals-verify" ? files.EVALS : screen.command === "fuzz-verify" ? files.FUZZ : null;
            const plate = spec.chain ? liveReadPlate({ block: run.block, time: run.time }) : forkPlate(source?.label);
            let rows = screen.rows ? termRows(screen.rows.kind, source) : [];
            if (screen.rows?.only) rows = screen.rows.only.map((k) => rows.find(([n]) => n === k)).filter(Boolean);
            const card = words.cards.term[shot.id];
            // Every line the command printed, in order and never rewritten, then its exit code; the rows go in their own
            // panel, named after the file they are read from.
            const { lines, rowsFrom } = termStreamParts({ command: screen.command, prompt: run.prompt, stdout: run.stdout, exit: run.exit, rows: Boolean(screen.rows), footnote: card.footnote });
            const found = forbiddenIn([plate, card.title, rowsFrom ?? "", ...rows.map(([k, v]) => `${k} ${v}`), run.prompt, ...lines.map((l) => l.text)].join("\n"), rules);
            if (found.length > 0) throw new Error(`${where}: the terminal card would show ${found.join("; ")}`);
            const schedule = streamSchedule({ rows: rows.length, prompt: run.prompt, lines: lines.length, chars: lines.map((l) => [...l.text].length) }, shot.seconds);
            const filmed = await filmCard(termStreamCardHtml({ format, fontsDir, motion, title: card.title, plate, rows, rowsFrom, prompt: run.prompt, lines, schedule }), shotDir, shot.seconds, where, { fit: true });
            Object.assign(entry, { screen: screen.id, label: plate, kind: "frames", list: filmed.list, filmedFrames: filmed.filmedFrames, term: { command: screen.command, prompt: run.prompt, exit: run.exit, utc: run.utc, block: run.block ?? null }, push: null, placeholder: false });
          }
        } else if (screen.kind === "card") {
          const filmed = await filmCard(promoEndCardHtml({ format, fontsDir, mark, motion, words: words.cards.end, at: END_CARD_V2_AT }), shotDir, shot.seconds, where);
          const push = await pushOf(cardPage, screen, format);
          Object.assign(entry, { screen: screen.id, kind: "frames", list: filmed.list, filmedFrames: filmed.filmedFrames, push, placeholder: false });
        } else if (screen.kind === "page") {
          const page = await pageFor(screen);
          if (!(await loadScreen(page, site, screen, 60_000))) ready = false;
          else {
            await frameScreen(page, screen.frame[format]);
            const filmed = await filmFrames(page, { dir: shotDir, seconds: shot.seconds, rules, where, existing: screen.arm ?? "restart", openAt: screen.openAt ?? 0, scroll: screen.scroll ? scrollIn(screen.scroll, format) : null });
            const reads = await readsCheck(page, screen, where);
            const push = await pushOf(page, screen, format);
            if (!screen.scroll) {
              const scale = screenScale(screen, format);
              const { lines } = await page.evaluate(textLinesInPage);
              const scrollY = await page.evaluate(() => window.scrollY);
              const onFrame = lines.map((l) => ({ top: (l.top - scrollY) * scale, bottom: (l.bottom - scrollY) * scale }));
              const cutLines = framingProblems({ lines: onFrame, panelTop: entry.caption ? KARAOKE_STYLE[format].panelTop : null, push });
              if (cutLines.length > 0) dryOrStop(`${where}: ${cutLines.join("; ")}. Frame the shot again in lib/plans.mjs`);
            } else warnings.push(`${where}: a stepped scroll moves lines across the frame's edges by design; look at its frames`);
            Object.assign(entry, { screen: screen.id, label: screen.label, kind: "frames", list: filmed.list, filmedFrames: filmed.filmedFrames, animations: filmed.animations, viewport: screenViewport(screen, format), dpr: screenDpr(screen, format), reads, push, placeholder: false });
          }
        } else throw new Error(`${where}: unknown screen kind ${screen.kind}`);
        if (!ready) {
          if (final) throw new Error(`--final: ${where} has no ready screen, so the cut would show a PLACEHOLDER slate`);
          const waitsFor = screen.kind === "term" ? `${TERM_COMMANDS[screen.command].needs} on main` : `${screen.path ?? screen.capture} to show what it needs`;
          const filmed = await filmCard(placeholderSlateHtml({ format, fontsDir, motion, title: shot.title, waitsFor, words: words.cards.placeholder }), shotDir, shot.seconds, where);
          Object.assign(entry, { screen: null, kind: "frames", list: filmed.list, filmedFrames: filmed.filmedFrames, placeholder: true, waitsFor });
          if (format === formats[0]) manifest.placeholders.push({ shot: shot.id, waitsFor });
        }
        process.stdout.write(`${where}: ${entry.placeholder ? "PLACEHOLDER" : entry.screen} (${shot.seconds} s, ${entry.filmedFrames} frames filmed)\n`);
        entries.push(entry);
      }
      manifest.formats[format] = { shots: entries };
      for (const context of contexts) await context.close();
    }
    mkdirSync(work, { recursive: true });
    writeFileSync(join(work, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
    return manifest;
  } finally {
    await browser.close();
  }
}
