import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { expect, test } from "@playwright/test";
import { FORMATS } from "../../film/lib/formats.mjs";
import { KARAOKE_STYLE } from "../../film/lib/karaoke.mjs";
import { END_CARD_V2_AT, placeholderSlateHtml, promoEndCardHtml, siteMotion } from "../../film/lib/kinetic.mjs";
import { PLAN_IDS, planOf } from "../../film/lib/plans.mjs";
import { PROMO_DPR, PROMO_FORMATS, PROMO_SHOTS } from "../../film/lib/promo.mjs";
import { frameMs, stepperInit } from "../../film/lib/stepper.mjs";
import { recordedTxHashes } from "../../film/lib/sources.mjs";
import { STREAM_GLIDE, forkPlate, liveReadPlate, streamSchedule, termCardHtml, termInvocation, termLines, termRows, termSchedule, termStreamCardHtml, termStreamInPage, termStreamParts, termTyping } from "../../film/lib/term.mjs";
import { filmFrames } from "../../film/promo/film-loop.mjs";

// The promo's type cards, filmed by the stepper (film/lib/stepper.mjs) the way film/promo/capture.mjs films them: every
// animation paused and set to the film's clock before each frame, so frame k of a card is the same on every run. This
// lays each card out in Chromium from local files, in both cuts, and checks that the stepper holds the print-in where
// the clock says, that each card's words have all landed once its animations end, that the end card fits the frame
// with the mark drawn, and that every slate's content ends above the caption panel. No network.

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const read = (rel: string) => readFileSync(`${ROOT}${rel}`, "utf8").replace(/\r\n/g, "\n");
const fontsDir = `${ROOT}web/node_modules/geist/dist/fonts`;
const words = JSON.parse(read("film/promo.json")) as { cards: { end: { signOff: string; url: string; disclosure: string }; placeholder: { tag: string; note: string } } };
const motion = siteMotion(read("web/app/globals.css"));
const mark = read("web/brand/src/mark.svg").trim();
type Stepper = { arm: (o: { existing: string }) => number; seek: (ms: number) => number; ended: (ms: number) => boolean };

for (const format of PROMO_FORMATS) {
  const f = FORMATS[format as keyof typeof FORMATS];
  test.describe(`the promo's ${f.label} cards`, () => {
    test.use({ viewport: f.viewport, deviceScaleFactor: PROMO_DPR[format as "tall" | "wide"], reducedMotion: "no-preference" });

    test("print in on the film's clock, frame for frame, and end with every word in place", async ({ page }, info) => {
      await page.addInitScript(stepperInit);
      const file = info.outputPath("end.html");
      writeFileSync(file, promoEndCardHtml({ format, fontsDir, mark, motion, words: words.cards.end }));
      await page.goto(pathToFileURL(file).href);
      await page.evaluate(() => document.fonts.ready);
      const held = await page.evaluate(() => (window as unknown as { __filmStepper: Stepper }).__filmStepper.arm({ existing: "restart" }));
      expect(held).toBeGreaterThan(5);
      const opacityAt = async (ms: number) => {
        await page.evaluate((t) => (window as unknown as { __filmStepper: Stepper }).__filmStepper.seek(t), ms);
        return page.evaluate(() => [...document.querySelectorAll("h1 .w, .url, .foot")].map((e) => Number(getComputedStyle(e).opacity)));
      };
      // Frame 0: the sign-off, the address and the footer have not started.
      expect((await opacityAt(frameMs(0))).every((o) => o < 0.05)).toBe(true);
      // The same frame twice reads the same: the clock, not the screenshot's timing, sets each frame.
      expect(await opacityAt(frameMs(9))).toEqual(await opacityAt(frameMs(9)));
      // Two seconds in, every animation has ended and every word is fully there.
      expect(await page.evaluate((t) => (window as unknown as { __filmStepper: Stepper }).__filmStepper.ended(t), 2000)).toBe(true);
      expect((await opacityAt(2000)).every((o) => o === 1)).toBe(true);
      const bottom = await page.evaluate(() => Math.max(...[...document.querySelectorAll(".frame > *")].map((e) => e.getBoundingClientRect().bottom)));
      expect(bottom + 16).toBeLessThanOrEqual(f.viewport.height);
      const svg = await page.locator(".lockup svg").boundingBox();
      expect(svg?.width).toBeGreaterThanOrEqual(format === "wide" ? 60 : 30);
      await expect(page.locator("h1")).toHaveText(words.cards.end.signOff);
    });

    test("keep every PLACEHOLDER slate's words above the caption panel", async ({ page }, info) => {
      // Each slate the plan can show, as capture.mjs makes it (the shot's title and its first hook), and the worst case:
      // the plan's longest title over its longest hook, so a longer hook in a later PR is laid out here first.
      const slates = PROMO_SHOTS.flatMap((s) => {
        const hook = s.screens.find((x) => x.waitsFor);
        return hook?.waitsFor ? [{ title: s.title, waitsFor: hook.waitsFor }] : [];
      });
      const longest = (list: string[]) => list.reduce((a, b) => (b.length > a.length ? b : a), "");
      slates.push({ title: longest(PROMO_SHOTS.map((s) => s.title)), waitsFor: longest(slates.map((s) => s.waitsFor)) });
      expect(slates.length).toBeGreaterThan(3);
      const panelTop = KARAOKE_STYLE[format as "tall" | "wide"].panelTop / (f.width / f.viewport.width);
      for (const [i, slate] of slates.entries()) {
        const file = info.outputPath(`slate-${i}.html`);
        writeFileSync(file, placeholderSlateHtml({ format, fontsDir, motion, title: slate.title, waitsFor: slate.waitsFor, words: words.cards.placeholder }));
        await page.goto(pathToFileURL(file).href);
        await page.evaluate(() => document.fonts.ready);
        const bottom = await page.evaluate(() => document.querySelector(".placeholder")?.getBoundingClientRect().bottom ?? Infinity);
        expect(bottom + 16, slate.waitsFor).toBeLessThanOrEqual(panelTop);
        await expect(page.locator(".tag")).toHaveText("PLACEHOLDER");
      }
    });
  });
}

// The v2 plans (film/lib/plans.mjs): their end cards and terminal cards, the stepper's instant scrolling, and the frame
// loop's action and filmUntil on a page that steps the way the replay does.
const fuzz = JSON.parse(read("docs/security/fuzz/results.json")) as { label: string };
const evalsSummary = JSON.parse(read("docs/security/fork-evals/summary.json")) as { label: string };
/**
 * A term command's real output: fork-evals and fuzz verify.mjs run here from the files on main (keyless, no network),
 * and the chain read of Decision 8 from web/test/fixtures/film-verify-decision-8.txt, its stdout as run on Base.
 */
const termOutput = (command: string) => {
  if (command === "verify-decision") {
    const tx = recordedTxHashes(ROOT)[7] as string;
    return { prompt: termInvocation({ command, tx }).prompt, stdout: read("web/test/fixtures/film-verify-decision-8.txt"), exit: 0 };
  }
  const inv = termInvocation({ command });
  const r = spawnSync(process.execPath, [`${ROOT}${inv.script}`, ...inv.args], { cwd: ROOT, encoding: "utf8", timeout: 60_000 });
  return { prompt: inv.prompt, stdout: r.stdout, exit: r.status ?? -1 };
};
type PlanWords = { cards: { end: { signOff: string; what: string; url: string; legal: string; disclosure: string } } };

for (const format of PROMO_FORMATS) {
  const f = FORMATS[format as keyof typeof FORMATS];
  test.describe(`the v2 ${f.label} cards`, () => {
    test.use({ viewport: f.viewport, deviceScaleFactor: PROMO_DPR[format as "tall" | "wide"], reducedMotion: "no-preference" });

    test("end each plan on its own legal line and the disclosure, every word in the frame", async ({ page }, info) => {
      await page.addInitScript(stepperInit);
      for (const id of PLAN_IDS) {
        const end = (JSON.parse(read(planOf(id).words)) as PlanWords).cards.end;
        const file = info.outputPath(`end-${id}.html`);
        writeFileSync(file, promoEndCardHtml({ format, fontsDir, mark, motion, words: end, at: END_CARD_V2_AT }));
        await page.goto(pathToFileURL(file).href);
        await page.evaluate(() => document.fonts.ready);
        await page.evaluate(() => (window as unknown as { __filmStepper: Stepper }).__filmStepper.arm({ existing: "restart" }));
        // What Maat is, the address, the legal line and the disclosure are whole by 2 s, so a muted viewer reads them for
        // the rest of the card; the sign-off is still rising then, so the card keeps moving.
        const opacity = async (ms: number, sel: string) => {
          await page.evaluate((t) => (window as unknown as { __filmStepper: Stepper }).__filmStepper.seek(t), ms);
          return page.evaluate((q) => Number(getComputedStyle(document.querySelector(q) as Element).opacity), sel);
        };
        expect(await opacity(200, ".foot")).toBeLessThan(0.05);
        for (const sel of [".what", ".url", ".foot", ".foot p:last-child"]) expect(await opacity(2000, sel), sel).toBe(1);
        expect(await page.evaluate(() => (window as unknown as { __filmStepper: Stepper }).__filmStepper.ended(2000))).toBe(false);
        await expect(page.locator(".what")).toHaveText(end.what);
        expect(await opacity(4000, ".foot")).toBe(1);
        expect(await opacity(4000, ".foot p:last-child")).toBe(1);
        await expect(page.locator("h1")).toHaveText(end.signOff);
        await expect(page.locator(".foot p").first()).toHaveText(end.legal);
        await expect(page.locator(".foot p").nth(1)).toHaveText(end.disclosure);
        const bottom = await page.evaluate(() => Math.max(...[...document.querySelectorAll(".frame > *")].map((e) => e.getBoundingClientRect().bottom)));
        expect(bottom + 16, id).toBeLessThanOrEqual(f.viewport.height);
      }
    });

    test("print a terminal card's lines across its shot, above the caption panel", async ({ page }, info) => {
      await page.addInitScript(stepperInit);
      const rows = termRows("fuzz-totals", JSON.parse(read("docs/security/fuzz/results.json")));
      const lines = termLines({ prompt: "node verify.mjs", rows, stdout: "PASS: pilot, full\n", exit: 0 });
      const at = termSchedule(lines.length, 9.7);
      const file = info.outputPath("term.html");
      writeFileSync(file, termCardHtml({ format, fontsDir, motion, title: "The vault against a program written apart from it", plate: forkPlate(fuzz.label), lines, at }));
      await page.goto(pathToFileURL(file).href);
      await page.evaluate(() => document.fonts.ready);
      await page.evaluate(() => (window as unknown as { __filmStepper: Stepper }).__filmStepper.arm({ existing: "restart" }));
      const shown = async (ms: number) => {
        await page.evaluate((t) => (window as unknown as { __filmStepper: Stepper }).__filmStepper.seek(t), ms);
        return page.evaluate(() => [...document.querySelectorAll(".term p")].filter((e) => Number(getComputedStyle(e).opacity) > 0.95).length);
      };
      expect(await shown(0)).toBe(0);
      const half = await shown(4000);
      expect(half).toBeGreaterThan(1);
      expect(half).toBeLessThan(lines.length);
      expect(await shown(9700)).toBe(lines.length);
      // Still moving at 7 s of a 9.7 s shot: the gate counts the frames after the last line lands as held.
      expect(await page.evaluate(() => (window as unknown as { __filmStepper: Stepper }).__filmStepper.ended(7000))).toBe(false);
      const panelTop = KARAOKE_STYLE[format as "tall" | "wide"].panelTop / (f.width / f.viewport.width);
      const bottom = await page.evaluate(() => document.querySelector(".term")?.getBoundingClientRect().bottom ?? Infinity);
      expect(bottom + 16).toBeLessThanOrEqual(panelTop);
      await expect(page.locator(".plate")).toHaveText(`FORK · ${fuzz.label}`);
    });

    test("type a terminal card's lines character by character across its shot", async ({ page }, info) => {
      await page.addInitScript(stepperInit);
      const rows = termRows("fuzz-totals", JSON.parse(read("docs/security/fuzz/results.json")));
      const lines = termLines({ prompt: "node verify.mjs", rows, stdout: "PASS: pilot, full\n", exit: 0 });
      const typing = termTyping(lines, 9.75);
      const file = info.outputPath("typed.html");
      writeFileSync(file, termCardHtml({ format, fontsDir, motion, title: "The vault against a program written apart from it", plate: forkPlate(fuzz.label), lines, ...typing }));
      await page.goto(pathToFileURL(file).href);
      await page.evaluate(() => document.fonts.ready);
      await page.evaluate(() => (window as unknown as { __filmStepper: Stepper }).__filmStepper.arm({ existing: "restart" }));
      // How much of the second line shows: its clip's right inset, as a share of its width.
      const revealed = async (ms: number) => {
        await page.evaluate((t) => (window as unknown as { __filmStepper: Stepper }).__filmStepper.seek(t), ms);
        return page.evaluate(() => {
          const p = document.querySelectorAll(".term p")[1] as HTMLElement;
          const parts = (/inset\((.*)\)/.exec(getComputedStyle(p).clipPath)?.[1] ?? "0px").trim().split(/\s+/);
          const right = parts[1] ?? parts[0] ?? "0px";
          return right.endsWith("%") ? 100 - Number.parseFloat(right) : 100;
        });
      };
      const [at, dur] = [typing.at[1] as number, typing.dur[1] as number];
      expect(await revealed(at - 50)).toBe(0);
      const mid = await revealed(at + dur / 2);
      expect(mid).toBeGreaterThan(20);
      expect(mid).toBeLessThan(80);
      expect(await revealed(at + dur + 10)).toBe(100);
      await expect(page.locator(".term p.typed")).toHaveCount(lines.length);
    });

    test("stream every plan's terminal card with its command's real output, the exit line in its window when the shot ends", async ({ page }, info) => {
      test.setTimeout(120_000);
      await page.addInitScript(stepperInit);
      for (const id of PLAN_IDS) {
        const plan = planOf(id) as unknown as { words: string; shots: { id: string; seconds: number; screens: { kind: string; command?: string; rows?: { kind: "fuzz-totals" | "evals-headline"; only?: string[] } }[] }[] };
        const cards = (JSON.parse(read(plan.words)) as { cards: { term: Record<string, { title: string; footnote?: string }> } }).cards.term;
        for (const shot of plan.shots) {
          const screen = shot.screens.find((s) => s.kind === "term");
          if (!screen?.command) continue;
          const where = `${id} ${shot.id} [${format}]`;
          const run = termOutput(screen.command);
          expect(run.exit, where).toBe(0);
          const source = screen.command === "fork-evals-verify" ? evalsSummary : screen.command === "fuzz-verify" ? fuzz : null;
          let rows = screen.rows ? termRows(screen.rows.kind, source) : [];
          if (screen.rows?.only) rows = screen.rows.only.map((k) => rows.find(([n]: [string, string]) => n === k)).filter(Boolean) as [string, string][];
          const card = cards[shot.id];
          if (!card) throw new Error(`${where}: no term card words`);
          const { lines, rowsFrom } = termStreamParts({ command: screen.command, prompt: run.prompt, stdout: run.stdout, exit: run.exit, rows: Boolean(screen.rows), footnote: card.footnote });
          // Every line the command printed is on the card, in order: none is left out or rewritten.
          expect(lines.slice(0, -1 - (card.footnote ? 1 : 0)).map((l) => l.text).join("\n"), where).toBe(run.stdout.replace(/\r\n/g, "\n").replace(/\n+$/, ""));
          const schedule = streamSchedule({ rows: rows.length, prompt: run.prompt, lines: lines.length, chars: lines.map((l) => [...l.text].length) }, shot.seconds);
          expect(schedule.done, where).toBeLessThan(shot.seconds * 1000);
          const plate = source ? forkPlate(source.label) : liveReadPlate({ block: 64_925_682, time: 1_796_175_512 });
          const file = info.outputPath(`term-${id}-${shot.id}.html`);
          writeFileSync(file, termStreamCardHtml({ format, fontsDir, motion, title: card.title, plate, rows, rowsFrom, prompt: run.prompt, lines, schedule }));
          await page.goto(pathToFileURL(file).href);
          await page.evaluate(() => document.fonts.ready);
          const streamed = await page.evaluate(termStreamInPage, STREAM_GLIDE);
          expect(streamed.fits, `${where}: ${JSON.stringify(streamed)}`).toBe(true);
          await page.evaluate(() => (window as unknown as { __filmStepper: Stepper }).__filmStepper.arm({ existing: "restart" }));
          await page.evaluate((t) => (window as unknown as { __filmStepper: Stepper }).__filmStepper.seek(t), shot.seconds * 1000);
          // At the shot's end: every line printed, the prompt typed in full, the exit line inside the window, the card
          // above the captions.
          const box = await page.evaluate(() => {
            const term = document.querySelector(".term") as HTMLElement;
            const r = term.getBoundingClientRect();
            const ps = [...term.querySelectorAll("p"), ...document.querySelectorAll(".rows .row")];
            const typed = (p: Element) => (/inset\((.*)\)/.exec(getComputedStyle(p).clipPath)?.[1] ?? "0").trim().split(/\s+/).every((v) => Number.parseFloat(v) === 0);
            const unprinted = ps.filter((p) => Number(getComputedStyle(p).opacity) < 0.99 || !typed(p)).map((p) => p.textContent);
            const exit = term.querySelector(".exit") as HTMLElement;
            const e = exit.getBoundingClientRect();
            return { unprinted, bottom: r.bottom, exitIn: e.top >= r.top - 0.5 && e.bottom <= r.bottom + 0.5 };
          });
          expect(box.unprinted, where).toEqual([]);
          expect(box.exitIn, where).toBe(true);
          const panelTop = KARAOKE_STYLE[format as "tall" | "wide"].panelTop / (f.width / f.viewport.width);
          expect(box.bottom + 16, where).toBeLessThanOrEqual(panelTop);
          await expect(page.locator(".term .exit"), where).toHaveText(`exit ${run.exit}`);
          if (rowsFrom) await expect(page.locator(".rows .from"), where).toHaveText(rowsFrom);
        }
      }
    });
  });
}

test.describe("the stepper and the frame loop", () => {
  test.use({ viewport: { width: 768, height: 432 }, reducedMotion: "no-preference" });

  test("make a smooth scroll land at once, in a scroller and on the window", async ({ page }, info) => {
    await page.addInitScript(stepperInit);
    const file = info.outputPath("scroll.html");
    writeFileSync(file, `<!doctype html><html><body style="margin:0;height:4000px"><div id="box" style="height:200px;overflow:auto"><div style="height:3000px"></div><p id="far">far</p></div></body></html>`);
    await page.goto(pathToFileURL(file).href);
    const tops = await page.evaluate(() => {
      const box = document.getElementById("box") as HTMLElement;
      box.scrollTo({ top: 900, behavior: "smooth" });
      const a = box.scrollTop;
      window.scrollTo({ top: 700, behavior: "smooth" });
      const b = window.scrollY;
      box.scrollBy({ top: 100, behavior: "smooth" });
      const c = box.scrollTop;
      (document.getElementById("far") as HTMLElement).scrollIntoView({ behavior: "smooth", block: "start" });
      return { a, b, c, d: box.scrollTop, end: box.scrollHeight - box.clientHeight };
    });
    expect(tops).toMatchObject({ a: 900, b: 700, c: 1000 });
    // scrollIntoView put the last line as high as the scroller goes, at once.
    expect(tops.d).toBe(tops.end);
  });

  test("film a replay that steps on timers from its click to its last step, where the animations alone would stop it", async ({ browser }, info) => {
    // A page that plays like Replay.tsx: a button opens it, a read resolves, then each step shows after the one before's
    // dwell (setTimeout), prints in over 400 ms and scrolls into view smoothly; nothing animates between the steps.
    const file = info.outputPath("replay.html");
    writeFileSync(
      file,
      `<!doctype html><html><head><style>@keyframes p{from{opacity:0}}.s[data-shown]{animation:p 400ms both}.s{height:300px}</style></head><body>
<button id="open">Replay</button><div id="d" style="height:300px;overflow:auto"></div>
<script>
const steps=["input","blob","hash","checks","stamp","basescan"], dwell=[1800,2600,2000,1800,1800,0];
document.getElementById("open").onclick=()=>{ Promise.resolve().then(()=>{ const d=document.getElementById("d"); d.dataset.replay="ready";
  for (const s of steps){ const li=document.createElement("div"); li.className="s"; li.dataset.step=s; d.append(li); }
  let i=0; const show=()=>{ const li=d.children[i]; li.setAttribute("data-shown",""); d.scrollTo({top:li.offsetTop,behavior:"smooth"}); if(i<steps.length-1){ setTimeout(()=>{i++;show();},dwell[i]); } }; show(); }); };
</script></body></html>`,
    );
    const film = async (name: string, o: Record<string, unknown>) => {
      const context = await browser.newContext({ viewport: { width: 768, height: 432 }, reducedMotion: "no-preference" });
      await context.addInitScript(stepperInit);
      await context.clock.install({ time: 1_796_175_512_000 });
      const p = await context.newPage();
      await p.goto(pathToFileURL(file).href);
      const r = await filmFrames(p, { dir: info.outputPath(name), seconds: 14, where: name, shoot: false, ...o });
      const scrolled = await p.evaluate(() => (document.getElementById("d") as HTMLElement).scrollTop);
      await context.close();
      return { ...r, scrolled };
    };
    const action = { click: "#open", ready: '#d[data-replay="ready"]' };
    const marks = { blob: '[data-step="blob"][data-shown]', checks: '[data-step="checks"][data-shown]', stamp: '[data-step="stamp"][data-shown]' };
    const until = await film("until", { action, marks, filmUntil: { selector: '[data-step="basescan"][data-shown]', dwell: 1000, max: 14 } });
    // Each mark lands on the frame its dwells put it on, within a frame.
    const near = (got: number | null, want: number) => expect(Math.abs((got ?? -1e9) - want)).toBeLessThanOrEqual(34);
    near(until.marks.blob ?? null, 1800);
    near(until.marks.checks ?? null, 6400);
    near(until.marks.stamp ?? null, 8200);
    near(until.untilSeen, 10_000);
    expect(until.filmedMs).toBeGreaterThanOrEqual(11_000);
    expect(until.filmedMs).toBeLessThan(11_100);
    // The replay's smooth scroll landed on the step it asked for (instant, on the film's clock).
    expect(until.scrolled).toBeGreaterThan(1400);
    // Without filmUntil the loop stops once the first step's print-in ends, long before the blob.
    const plain = await film("plain", { action });
    expect(plain.filmedMs).toBeLessThan(1800);
  });
});
