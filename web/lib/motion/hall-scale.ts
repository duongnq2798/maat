import type { ScaleRow } from "@/lib/sigil/scale";
import { REDUCED_MOTION_QUERY } from "./reduced-motion";
import {
  beamTransform,
  HOLD,
  LAMP0,
  LAMP_GAP,
  LAND,
  minuteAngle,
  panTransform,
  restState,
  SCENE,
  type ScaleState,
  simulate,
  tipAt,
} from "./scale-spring";
import { glue, sessionDash } from "./scale-words";

/** A recorded Decision is weighed every 8 s, from the start of one weighing to the start of the next. */
export const CADENCE = 8000;
/** After a hold ends (back on screen, the tab shown again, Play), the replay goes on this much later. */
export const RESUME = 1500;
/** Pointing at or focusing a tile weighs its Decision after this rest. */
export const REST = 160;

/**
 * The band's scale in motion (components/sections/HallScale.tsx renders every piece; this only moves them). It replays
 * the record, one recorded Decision every 8 s, from the still frame's Decision onward, and weighs a tile's Decision when
 * the tile is pointed at or focused. Every animation is WAAPI on transform, translate, rotate, scale or opacity, so it
 * runs on the compositor; the spring is simulated once per weighing, not per frame, and there is no per-frame script.
 *
 * It holds, with no animation running, while the stage is off-screen, while the tab is hidden, while the visitor has
 * paused it, and under reduced motion, where a tile pointed at or focused poses its Decision at once. Returns a stop.
 */
export function startHall(root: HTMLElement, rows: readonly ScaleRow[]): () => void {
  const d = document;
  const q = <T extends Element = HTMLElement>(s: string) => root.querySelector(s) as T;
  const band = root.closest("[data-sigil-wall]") ?? d;
  const beam = q("[data-hs-beam]");
  const pans = [q("[data-hs-pan='0']"), q("[data-hs-pan='1']")] as const;
  const chip = q("[data-hs-chip]");
  const hand = q("[data-hs-hand]");
  const arc = q<SVGElement>("[data-hs-arc]");
  const bloom = q("[data-hs-bloom]");
  const cap = q("[data-hs-cap]");
  const said = q("[data-hs-said]");
  const market = q("[data-hs-market]");
  const answer = q("[data-hs-answer]");
  const sep = q("[data-hs-sep]");
  const verdict = q("[data-hs-verdict]");
  const pause = q<HTMLButtonElement>("[data-hs-pause]");
  const lamps = [...root.querySelectorAll<HTMLElement>("[data-hs-lamp]")];
  const rm = matchMedia(REDUCED_MOTION_QUERY);

  let cur = rows.find((r) => r.n === Number(root.dataset.n)) ?? rows[0]!;
  let state: ScaleState = restState(cur.kind === "refused");
  let handDeg: number | null = null;
  let live: Animation[] = [];
  let timers: number[] = [];
  let next = 0;
  let hover = 0;
  let seen = false;
  let on = false;
  let held = false;
  let moving = false;
  let frames: ScaleState[] = [];
  let t0 = 0;

  const run = (el: Element, frames: Keyframe[], opts: number | KeyframeAnimationOptions) => live.push(el.animate(frames, opts));
  const later = (f: () => void, t: number) => timers.push(window.setTimeout(f, t));
  const stop = () => {
    for (const a of live) a.cancel();
    for (const t of timers) clearTimeout(t);
    live = [];
    timers = [];
  };
  const go = () => on && !held && !d.hidden && !rm.matches;
  const place = (s: ScaleState) => {
    beam.style.transform = beamTransform(s);
    pans[0].style.transform = panTransform(s, 0);
    pans[1].style.transform = panTransform(s, 1);
  };
  const tile = (n: number) => band.querySelector(`[data-sigil-tile][data-n="${n}"]`);

  /** Weighs one recorded Decision; `still` poses its answer at once, with no motion. */
  const weigh = (r: ScaleRow, still: boolean) => {
    // A weighing cut short goes on from where the scale is now, not from where it would have come to rest.
    if (moving) state = frames[Math.min(frames.length - 1, Math.round(((performance.now() - t0) * 15) / 1000))] ?? state;
    stop();
    clearTimeout(next);
    tile(cur.n)?.removeAttribute("data-weighed");
    cur = r;
    moving = !still;
    root.dataset.n = String(r.n);
    tile(r.n)?.setAttribute("data-weighed", "");
    const refused = r.kind === "refused";
    const lit = r.ticks.replace(/S+$/, "").length;
    const tip = tipAt(lit);
    const end = tip + HOLD;
    said.textContent = glue(r.said);
    market.textContent = r.market ? `${glue(r.market)} ` : "";
    sep.textContent = r.market ? "· " : "";
    answer.textContent = glue(r.answer);
    chip.textContent = r.chip;
    const dash = sessionDash(r.session);
    arc.style.strokeDasharray = dash.array;
    arc.style.strokeDashoffset = String(dash.offset);
    lamps.forEach((l, i) => (l.dataset.t = r.ticks[i]));
    // The hand turns clockwise to the row's minute; the first weighing winds it one extra turn.
    const to = minuteAngle(r.minute);
    let from = handDeg ?? to - 360;
    if (from > to) from -= 360;
    const wind = handDeg === null;
    handDeg = to;
    hand.style.rotate = `${to}deg`;
    if (still) {
      state = restState(refused);
      place(state);
      root.dataset.weigh = r.kind;
      return;
    }
    frames = simulate(state, refused, tip, end);
    t0 = performance.now();
    state = frames[frames.length - 1]!;
    place(state);
    root.dataset.weigh = "reading";
    const at = (i: number) => Math.min(1, (i * 1000) / 15 / end);
    run(beam, frames.map((s, i) => ({ offset: at(i), transform: beamTransform(s) })), end);
    for (const k of [0, 1] as const) run(pans[k], frames.map((s, i) => ({ offset: at(i), transform: panTransform(s, k) })), end);
    run(hand, [{ rotate: `${from}deg` }, { rotate: `${to}deg` }], { duration: wind ? 1500 : 900, easing: "cubic-bezier(.2,.7,.2,1)" });
    // The order comes down from the hanger's top into its pan, falling as a thrown thing falls. Its fall is written in
    // the scene's own place, not the pan's: it starts at SCENE.drop whatever the beam's tilt (after a refusal the pan
    // starts thrown up), so it never leaves the stage or crosses its label, its Pause key or the heading, and the pan
    // takes it over only as it lands.
    const fall: Keyframe[] = [];
    for (let i = 0; i <= 10; i++) {
      const u = i / 10;
      const e = u * u;
      const th = frames[Math.min(frames.length - 1, Math.round((u * LAND * 15) / 1000))]!.th;
      const y0 = SCENE.drop - SCENE.y - SCENE.chip - SCENE.b * Math.sin(th);
      fall.push({
        translate: `calc(-50% + ${(-SCENE.b * (1 - u)).toFixed(1)}px) calc(${(-100 * e).toFixed(1)}% + ${(y0 * (1 - e)).toFixed(1)}px)`,
        scale: String(0.55 + 0.45 * u),
        opacity: Math.min(1, u * 4),
      });
    }
    run(chip, fall, LAND);
    run(cap, [{ opacity: 0 }, { opacity: 1 }], { duration: 360, easing: "ease-out" });
    run(verdict, [{ opacity: 0 }, { opacity: 0, offset: tip / (tip + 420) }, { opacity: 1 }], tip + 420);
    // The checks light as the vault ran them, 160 ms apart; a refusal stops at the check that returned its code.
    for (let i = 0; i < lit; i++) run(lamps[i]!.firstElementChild!, [{ opacity: 0 }, { opacity: 1 }], { duration: 140, delay: LAMP0 + LAMP_GAP * i, fill: "backwards" });
    later(() => {
      run(bloom, [{ opacity: 0, scale: "0.6" }, { opacity: 1, scale: "1.2", offset: 0.3 }, { opacity: 0.45, scale: "1" }], { duration: 1500, delay: 100, easing: "ease-out", fill: "backwards" });
    }, tip - 100);
    later(() => (root.dataset.weigh = r.kind), tip);
    later(() => {
      moving = false;
      live = [];
      timers = [];
      schedule(CADENCE - end);
    }, end);
  };

  const schedule = (t: number) => {
    clearTimeout(next);
    if (go()) next = window.setTimeout(() => weigh(rows[(rows.indexOf(cur) + 1) % rows.length]!, false), Math.max(0, t));
  };

  // A hold freezes the scale on the answer it is weighing, posed still; letting go resumes the replay 1.5 s later.
  let was = false;
  const sync = () => {
    const g = go();
    root.toggleAttribute("data-still", !g);
    if (g === was) return;
    was = g;
    if (g) schedule(RESUME);
    else {
      clearTimeout(next);
      if (moving) weigh(cur, true);
    }
  };

  const io = new IntersectionObserver(
    ([e]) => {
      on = !!e?.isIntersecting;
      // The opening: the first time a third of the stage is in view, it weighs the still frame's Decision again, the
      // hand winding one extra turn.
      if (on && !seen && e!.intersectionRatio >= 0.35) {
        seen = true;
        if (go()) {
          was = true;
          root.toggleAttribute("data-still", false);
          weigh(cur, false);
          return;
        }
      }
      if (seen) sync();
    },
    { threshold: [0, 0.35] },
  );
  io.observe(root);

  const point = (e: Event) => {
    clearTimeout(hover);
    const t = (e.target as Element | null)?.closest?.("[data-sigil-tile][data-n]");
    const r = t && rows.find((x) => x.n === Number(t.getAttribute("data-n")));
    if (r && r !== cur) hover = window.setTimeout(() => weigh(r, !go()), REST);
  };
  band.addEventListener("pointerover", point);
  band.addEventListener("focusin", point);

  const toggle = () => {
    held = !held;
    pause.textContent = held ? "Play replay" : "Pause replay";
    seen = true;
    sync();
  };
  pause.addEventListener("click", toggle);
  const motion = () => {
    pause.hidden = rm.matches;
    sync();
  };
  motion();
  rm.addEventListener("change", motion);
  d.addEventListener("visibilitychange", sync);

  return () => {
    stop();
    clearTimeout(next);
    clearTimeout(hover);
    io.disconnect();
    band.removeEventListener("pointerover", point);
    band.removeEventListener("focusin", point);
    pause.removeEventListener("click", toggle);
    rm.removeEventListener("change", motion);
    d.removeEventListener("visibilitychange", sync);
  };
}
