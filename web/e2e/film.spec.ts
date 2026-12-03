import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { FILM } from "../content/film";
import { FILM_CTA } from "../content/hero";
import { LIVE_RPCS } from "../lib/live/rpc";
import { routeLiveRpc } from "./fake-live-rpc";
import { collectErrors, expectTapTargets, JOURNAL_RAW_URL, serveEmptyJournal } from "./helpers";

// The film band, #film, under the hero after "On the record" (spec 2026-11-27, landing "explain in 10 seconds",
// section 2, amended by spec 2026-11-28 section 2). The site
// serves the cut, its poster and its captions itself; the browser fetches no byte of the cut before the visitor presses
// play, and the band adds no host to the ones the landing already reads, Base's two RPCs. The live strip reads the
// recorded weekend of e2e/fake-live-rpc.ts, so no test here touches the network.

const VIEWPORTS = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
] as const;

test.beforeEach(async ({ page }) => {
  await routeLiveRpc(page, "weekend");
  await serveEmptyJournal(page);
});

/** Every URL the page asks for, in order, from now on. */
function requests(page: Page): string[] {
  const urls: string[] = [];
  page.on("request", (r) => urls.push(r.url()));
  return urls;
}

/** The site's own origin, then the hosts the landing reads Base and the agent's journal from. */
const allowedOrigins = (site: string) => [new URL(site).origin, ...LIVE_RPCS, new URL(JOURNAL_RAW_URL).origin];

test("the hero's film CTA opens the band, which loads no byte of the cut before play, and the cut plays from the site", async ({
  page,
  baseURL,
}) => {
  const errors = collectErrors(page);
  const urls = requests(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/", { waitUntil: "networkidle" });

  // A real click: it opens the band, and it is the visitor's gesture that lets the page start the cut below.
  // Since spec 2026-11-30 (landing "brief the agent first") the film is the hero's second CTA, after "Brief the agent".
  const cta = page.locator("[data-hero-cta]").nth(1);
  await expect(cta).toHaveText(FILM_CTA.label);
  await cta.click();
  await expect(page).toHaveURL(/#film$/);
  const video = page.locator("#film video");
  await expect(video).toBeInViewport();
  await page.waitForLoadState("networkidle");

  // In view, the player shows its poster, and the cut is not touched: no request, nothing buffered, nothing ready.
  const poster = `${baseURL}${FILM.poster}`;
  await expect.poll(() => urls.includes(poster)).toBe(true);
  expect(urls.filter((u) => u.includes(FILM.video))).toEqual([]);
  expect(await video.evaluate((v: HTMLVideoElement) => ({ ready: v.readyState, buffered: v.buffered.length, paused: v.paused }))).toEqual({
    ready: 0, // HAVE_NOTHING
    buffered: 0,
    paused: true,
  });
  // Both text tracks are off by default, so their files wait too.
  expect(urls.filter((u) => u.includes(FILM.captions) || u.includes(FILM.onScreenText))).toEqual([]);
  expect(urls.map((u) => new URL(u).origin).filter((o) => !allowedOrigins(baseURL!).includes(o))).toEqual([]);

  // Play: the first request for the cut, from the site itself.
  await video.evaluate((v: HTMLVideoElement) => v.play().catch(() => undefined));
  await expect.poll(() => urls.filter((u) => u.includes(FILM.video)).length).toBeGreaterThan(0);
  expect(urls.filter((u) => u.includes(FILM.video)).every((u) => u === `${baseURL}${FILM.video}`)).toBe(true);
  expect(urls.map((u) => new URL(u).origin).filter((o) => !allowedOrigins(baseURL!).includes(o))).toEqual([]);
  expect(errors).toEqual([]);
});

test("the captions track loads the voice-over, and the descriptions track the on-screen text, once turned on", async ({ page }) => {
  await page.goto("/");
  const video = page.locator("#film video");
  expect(await video.evaluate((v: HTMLVideoElement) => [...v.textTracks].map((t) => [t.kind, t.label, t.mode]))).toEqual([
    ["captions", "English", "disabled"],
    ["descriptions", "English, on-screen text", "disabled"],
  ]);
  // "hidden" loads the cues as a viewer's "showing" would, without drawing them.
  await video.evaluate((v: HTMLVideoElement) => {
    v.textTracks[0]!.mode = "hidden";
    v.textTracks[1]!.mode = "hidden";
  });
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => [v.textTracks[0]!.cues?.length ?? 0, v.textTracks[1]!.cues?.length ?? 0])).toEqual([19, 20]);

  // The captions say what the voice says, on the top line of the picture, clear of the captions burned in below.
  const said = await video.evaluate((v: HTMLVideoElement) => {
    const cue = [...v.textTracks[0]!.cues!].find((c) => (c as VTTCue).text.startsWith("On a market holiday")) as VTTCue;
    return { start: cue.startTime, end: cue.endTime, text: cue.text, line: cue.line };
  });
  expect(said).toEqual({ start: 51.4, end: 55.5, text: "On a market holiday, the vault refuses every trade.", line: 0 });

  const thanksgiving = await video.evaluate((v: HTMLVideoElement) => {
    const cue = v.textTracks[1]!.cues!.getCueById("thanksgiving-tx") as VTTCue;
    return { start: cue.startTime, end: cue.endTime, text: cue.text };
  });
  expect(thanksgiving).toEqual({
    start: 51,
    end: 56,
    text: "On Base: Maat's agent's own intent on Thanksgiving. Refused · Market closed (MARKET_CLOSED), and recorded.",
  });

  // The end card has no burned-in caption, so the descriptions track carries its words, the builder line among them.
  const end = await video.evaluate((v: HTMLVideoElement) => {
    const cue = v.textTracks[1]!.cues!.getCueById("card-end") as VTTCue;
    return { start: cue.startTime, end: cue.endTime, text: cue.text };
  });
  expect(end).toMatchObject({ start: 93.5, end: 100 });
  expect(end.text).toContain("Built by one developer with Claude Code.");
});

for (const vp of VIEWPORTS) {
  test(`at ${vp.width}x${vp.height} the band shows its title, a 16:9 player with the poster, its caption and the disclosure, and passes axe`, async ({
    page,
    baseURL,
  }) => {
    const errors = collectErrors(page);
    await page.setViewportSize(vp);
    await page.emulateMedia({ reducedMotion: "reduce" });
    const poster = page.waitForResponse(`${baseURL}${FILM.poster}`);
    await page.goto("/");
    const band = page.locator("#film");
    await band.scrollIntoViewIfNeeded();
    const res = await poster;
    expect([res.status(), res.headers()["content-type"]]).toEqual([200, "image/webp"]);

    await expect(band.getByRole("heading", { level: 2 })).toHaveText(`${FILM.title} · ${FILM.length}`);
    const video = band.locator("video");
    await expect(video).toBeVisible();
    const box = (await video.boundingBox())!;
    expect(Math.abs(box.width / box.height - 16 / 9)).toBeLessThan(0.02);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(vp.width);
    await expect(band.locator("[data-film-caption]")).toHaveText(FILM.caption);
    await expect(band.locator("[data-film-disclosure]")).toHaveText("Voice and music: AI-generated with ElevenLabs");
    // The caption reads under the player on a phone, and beside it, in the title's column, on a desktop.
    const caption = (await band.locator("[data-film-caption]").boundingBox())!;
    if (vp.width < 1024) expect(caption.y).toBeGreaterThanOrEqual(box.y + box.height);
    else expect(caption.x + caption.width).toBeLessThanOrEqual(box.x);
    // FILM.youtubeUrl is null until the owner uploads the film, so the band links nothing.
    await expect(band.getByRole("link")).toHaveCount(0);

    // The footer's way back to the band.
    const footerLink = page.locator("footer").getByRole("link", { name: "Watch the film" });
    await expect(footerLink).toHaveAttribute("href", "#film");
    await expectTapTargets([footerLink]);

    const { violations } = await new AxeBuilder({ page }).include("#film").analyze();
    expect(violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.id)).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    expect(errors).toEqual([]);
  });
}

test("nothing scrolls sideways at 360 px with the band in view", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/#film");
  await expect(page.locator("#film video")).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  const box = (await page.locator("#film video").boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(16);
  expect(box.x + box.width).toBeLessThanOrEqual(360 - 16);
});

// 2026-11-30, "the film poster on view": the poster, 52 KB, was the one image the landing fetched on arrival. Now the
// first screen fetches none of it; the player gets it once it is within a screen of view (FilmPoster's rootMargin), and
// once. Until then the player is a night box, the page's own ground (spec 2026-12-03 section 2.2), never a white one.
for (const vp of VIEWPORTS) {
  test(`at ${vp.width}x${vp.height} the poster waits until the player is within a screen of view, then loads once`, async ({
    page,
    baseURL,
  }) => {
    const errors = collectErrors(page);
    const urls = requests(page);
    const poster = `${baseURL}${FILM.poster}`;
    await page.setViewportSize(vp);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/", { waitUntil: "networkidle" });
    const video = page.locator("#film video");
    await expect(video).not.toHaveAttribute("poster");
    expect(urls).not.toContain(poster);
    const [box, ground] = await video.evaluate((el) => [
      getComputedStyle(el).backgroundColor,
      getComputedStyle(document.body).backgroundColor,
    ]);
    expect(box).toBe(ground);
    expect(box).toBe("rgb(8, 11, 24)");

    /** Puts the player's top edge `screens` screens below the bottom of the screen, at once. */
    const placeBelow = (screens: number) =>
      video.evaluate((el, s) => {
        const top = el.getBoundingClientRect().top + window.scrollY;
        window.scrollTo({ top: top - (1 + s) * window.innerHeight, behavior: "instant" });
      }, screens);
    const twoFrames = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    await placeBelow(1.25);
    await twoFrames();
    await expect(video).not.toHaveAttribute("poster");
    await placeBelow(0.75);
    await expect(video).toHaveAttribute("poster", FILM.poster);
    await expect.poll(() => urls.filter((u) => u === poster).length).toBe(1);
    // In view, and back up and down again: never a second request.
    await video.scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await video.scrollIntoViewIfNeeded();
    await page.waitForLoadState("networkidle");
    expect(urls.filter((u) => u === poster)).toHaveLength(1);
    expect(errors).toEqual([]);
  });
}

// On the night landing the poster, a white frame of the posted (light) cut, is shown as a night print of itself until
// the visitor presses play: inverted, its hues turned back, the player's own controls left as they are. Play lifts it
// for good, and the cut plays as it was posted (spec 2026-12-03 section 12 keeps the cut).
test("on night the poster is a night print of its frame until play, and play shows the cut as posted", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const video = page.locator("#film video");
  await video.scrollIntoViewIfNeeded();
  await expect(video).toHaveAttribute("poster", FILM.poster);
  const look = () => video.evaluate((el) => ({ filter: getComputedStyle(el).filter, ground: getComputedStyle(el).backgroundColor }));
  // The box is see-through while the frame loads, so the inverted ground never flashes light.
  await expect.poll(look).toEqual({ filter: "invert(1) hue-rotate(180deg)", ground: "rgba(0, 0, 0, 0)" });
  await video.evaluate((v: HTMLVideoElement) => v.play().catch(() => undefined));
  await expect(video).toHaveAttribute("data-played", "");
  expect((await look()).filter).toBe("none");
  await video.evaluate((v: HTMLVideoElement) => v.pause());
  expect((await look()).filter).toBe("none");
});
