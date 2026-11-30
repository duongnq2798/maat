import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { expect, test } from "@playwright/test";
import { FORMATS } from "../../film/lib/formats.mjs";
import { KARAOKE_STYLE } from "../../film/lib/karaoke.mjs";
import { placeholderSlateHtml, promoEndCardHtml, siteMotion } from "../../film/lib/kinetic.mjs";
import { PROMO_DPR, PROMO_FORMATS, PROMO_SHOTS } from "../../film/lib/promo.mjs";
import { frameMs, stepperInit } from "../../film/lib/stepper.mjs";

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
