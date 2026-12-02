// Frame-exact capture of the site's motion. The site animates only with CSS and WAAPI on the existing tokens
// (--ease-needle sampled into linear(), rollDigits, the Tape print, Digits, Lamp), and both run on the document
// timeline, which a screenshot loop cannot hold still. So the capture pauses every animation and sets its currentTime
// to the film's own clock before each frame: a shot then films the same frames on every run, at any machine load, and
// an animation shorter than a screenshot is never skipped. The page's JS clock (Date, timers, requestAnimationFrame,
// performance.now) is Playwright's fake clock, advanced by the same frame step. Nothing here draws a frame of its own:
// every frame is the page as the site renders it, at that time.

/** The film's frame rate (lib/beats.mjs FPS): 30 frames a second. */
export const STEP_FPS = 30;

/** The time of frame `k`, in ms. */
export const frameMs = (k, fps = STEP_FPS) => (k * 1000) / fps;

/**
 * The whole ms the JS clock moves between frame k - 1 and frame k: frame times rounded to the ms, so the clock never
 * drifts from the frames (33, 34, 33, 33, 34, … at 30 fps) and k frames always add up to frameMs(k), rounded.
 */
export const clockStep = (k, fps = STEP_FPS) => Math.round(frameMs(k, fps)) - Math.round(frameMs(k - 1, fps));

/**
 * Runs in the browser, before any of the page's own scripts (page.addInitScript). It installs window.__filmStepper:
 * - arm({ existing }) starts the film's clock at 0. Animations already on the page are restarted from their start
 *   ("restart", so a card's print-in plays on camera) or left where they are ("keep");
 * - seek(ms) pauses every animation it has not seen yet, its start taken as the moment it was first seen, and sets
 *   each one's currentTime to the film's clock less that start; it returns how many it holds;
 * - ended(ms) tells whether every finite animation has ended by `ms` and no endless one is on screen, so a shot can
 *   hold its last frame honestly.
 * A CSS animation's delay is part of its currentTime, so a delay plays as written.
 * It also makes every smooth scroll instant (film only): Chrome runs scrollTo/scrollBy/scrollIntoView with
 * behavior "smooth" on the compositor, outside the film's clock, so a frame would catch the scroll part way at a moment
 * the machine's load decides. Instant, the scroll lands on the frame the page asked for it.
 */
export function stepperInit() {
  const instant = (/** @type {unknown} */ o) => (o && typeof o === "object" && /** @type {any} */ (o).behavior === "smooth" ? { .../** @type {object} */ (o), behavior: "instant" } : o);
  for (const proto of [Element.prototype, window]) {
    for (const name of /** @type {const} */ (["scrollTo", "scrollBy", "scroll"])) {
      const own = /** @type {any} */ (proto)[name];
      if (typeof own !== "function") continue;
      /** @type {any} */ (proto)[name] = function (/** @type {unknown[]} */ ...args) {
        return own.apply(this, args.length === 1 ? [instant(args[0])] : args);
      };
    }
  }
  const intoView = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = function (/** @type {any} */ arg) {
    return intoView.call(this, instant(arg));
  };
  /** @type {Map<Animation, number>} */
  const born = new Map();
  let now = 0;
  let armed = false;
  const adopt = (/** @type {Animation} */ a, /** @type {number} */ start) => {
    if (born.has(a)) return;
    born.set(a, start);
    a.pause();
  };
  const sweep = () => {
    for (const a of document.getAnimations()) adopt(a, now);
    for (const a of born.keys()) {
      const target = /** @type {KeyframeEffect | null} */ (a.effect)?.target;
      if (target && !target.isConnected) born.delete(a);
    }
  };
  /** @type {any} */ (window).__filmStepper = {
    instantScroll: true,
    arm(/** @type {{ existing?: "restart" | "keep" }} */ { existing = "restart" } = {}) {
      armed = true;
      now = 0;
      born.clear();
      for (const a of document.getAnimations()) adopt(a, existing === "keep" ? -(Number(a.currentTime) || 0) : 0);
      return born.size;
    },
    seek(/** @type {number} */ ms) {
      if (!armed) throw new Error("the stepper is not armed");
      now = ms;
      sweep();
      for (const [a, start] of born) a.currentTime = Math.max(0, now - start);
      return born.size;
    },
    ended(/** @type {number} */ ms) {
      return [...born].every(([a, start]) => {
        const end = Number(a.effect?.getComputedTiming().endTime);
        if (Number.isFinite(end)) return ms - start >= end;
        // An endless animation (a live pulse) never ends: the shot keeps filming while one is on screen.
        const target = /** @type {KeyframeEffect | null} */ (a.effect)?.target;
        const r = target?.getBoundingClientRect();
        return !r || r.width === 0 || r.bottom <= 0 || r.top >= window.innerHeight || r.right <= 0 || r.left >= window.innerWidth;
      });
    },
  };
}
