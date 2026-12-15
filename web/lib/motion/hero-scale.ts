import type { StageMotionRow as Row } from "@/content/hero-stage";
import { REDUCED_MOTION_QUERY } from "./reduced-motion";
import { simulate, type ScaleState, type SpringTune } from "./scale-spring";
import { chipWidth, panTransform, REFUSED_TILT, SCENE } from "./stage-geometry";

/** The one easing of the paper redesign (PLAN section 5). */
export const EASE = "cubic-bezier(.16,1,.3,1)";
/** The first replay starts this long after the page began to load, so the pair's "Yes." lands at about 3.3 s. */
export const FIRST = 1500;
/** From the start of one weighing to the start of the next: about 1.9 s to the answer, then a hold of 4.4 s or more. */
export const CADENCE = 6400;
/** A pick holds the pair's loop this long, then the loop starts again at the pair's refusal. */
export const PICK_HOLD = 15000;
/** After a hold (back on screen, the tab shown again) the loop goes on this much later; after Play, PLAY later. */
export const RESUME = 1400;
export const PLAY = 900;

/** A weighing's beats, in ms from its start (PLAN section 5, "The weighing"). */
const CLEAR = 220;
const DROP = 250;
const LAND = 630;
const LAMP0 = 730;
const GAP = 120;
/** The order falls as a thrown thing falls: slow, then fast. */
const FALL = "cubic-bezier(.55,0,.85,.35)";

/** The spring of lib/motion/scale-spring.ts as the paper hero tunes it: longer chains, 30 Hz, the pose held until the landing. */
export const TUNE: SpringTune = { land: LAND, chain: 116, every: 8, kick: [0.16, 0.24], hold: true, tilt: REFUSED_TILT };

/**
 * When a Decision's answer lands (the tip) and when its weighing is over: after the last lamp it lights, 120 ms apart
 * from 730 ms (a refusal stops at the check that failed), or 480 ms after the landing for a bill, which lights none.
 */
export function weighTimes(lamps: string): { lit: number; tip: number; end: number } {
  const lit = lamps.replace(/S+$/, "").length;
  const tip = lit > 0 ? LAMP0 + GAP * lit + 60 : LAND + 480;
  return { lit, tip, end: tip + 2400 };
}

/** The next Decision the loop weighs: the pair's other one, or after a pick, or off the pair, the pair's refusal. */
export const nextOf = (pair: readonly number[], cur: number, picked: boolean) =>
  picked || !pair.includes(cur) ? pair[0]! : pair[(pair.indexOf(cur) + 1) % pair.length]!;

type Step = [ms: number, frame: Keyframe];

/**
 * The paper hero's scale in motion (components/sections/HeroStage.tsx draws every piece, posed on the pair's refusal;
 * this only moves and rewrites them). It replays the pair, refusal then allowed trade, one weighing every 6.4 s, and
 * weighs any Decision picked on the tape (RecordTape), announcing only a pick. Every animation is WAAPI on transform or
 * opacity; the spring is simulated once per weighing, never per frame.
 *
 * It holds, posed on its answer with nothing running, while less than 30% of the stage is on screen, while the tab is
 * hidden, while the visitor has paused it, and under reduced motion, where a pick poses its Decision at once and the
 * Pause key is hidden. Returns a stop.
 */
export function startHero(stage: HTMLElement, tape: HTMLElement, rows: readonly Row[], pair: readonly number[]): () => void {
  const d = document;
  const q = <T extends Element = HTMLElement>(s: string, r: ParentNode = stage) => r.querySelector(s) as T;
  const qa = <T extends Element = HTMLElement>(s: string, r: ParentNode = stage) => [...r.querySelectorAll<T>(s)];
  const beam = q("[data-stage-beam]");
  const pans = qa("[data-stage-pan]");
  const order = q("[data-stage-order]");
  const lampG = q("[data-stage-lamps]");
  const lamps = qa(".st-lamp", lampG);
  const stamp = q("[data-stage-stamp]");
  const blank = q("[data-stage-blank]");
  const wash = q(".st-wash");
  const cap = q("figcaption");
  const link = q<HTMLAnchorElement>("[data-stage-link]");
  const word = q("[data-verdict]");
  const why = q(".st-why");
  const pause = q<HTMLButtonElement>("[data-stage-pause]");
  const row = q(".rt-row", tape);
  const rm = matchMedia(REDUCED_MOTION_QUERY);

  let cur = rows.find((r) => r.n === Number(stage.dataset.n)) ?? rows[0]!;
  let th = cur.tone === "no" ? REFUSED_TILT : 0;
  let frames: ScaleState[] = [];
  let t0 = 0;
  let moving = false;
  let live: Animation[] = [];
  let timers: number[] = [];
  let next = 0;
  let inView = false;
  let first = true;
  let held = false;
  let picked = false;

  const go = () => inView && !held && !d.hidden && !rm.matches;
  const later = (f: () => void, t: number) => timers.push(window.setTimeout(f, t));
  const stop = () => {
    for (const a of live) a.cancel();
    for (const t of timers) clearTimeout(t);
    live = [];
    timers = [];
  };
  /**
   * Runs an animation from this frame of the timeline, not the next one it would wait for, so its clock and the
   * weighing's timers agree: on a busy page a late start let the 220 ms swap land while the words still showed, and the
   * status line moved under them (a layout shift).
   */
  const add = (a: Animation) => {
    const t = d.timeline?.currentTime;
    if (t != null) a.startTime = t;
    live.push(a);
  };
  /** Plays `steps` on `el`: each [ms, frame] at its time in a run of `total` ms; a frame's easing leads to the next. */
  const seq = (el: Element, total: number, steps: Step[]) =>
    add(el.animate(steps.map(([ms, f]) => ({ easing: "linear", ...f, offset: ms / total })), { duration: total, fill: "both" }));
  const place = (tilt: number, swing: [number, number] = [0, 0]) => {
    beam.style.transform = `rotate(${tilt.toFixed(4)}rad)`;
    pans.forEach((p, k) => (p.style.transform = panTransform(tilt, k as 0 | 1, swing[k])));
  };
  const tone = (t: string) => {
    order.dataset.tone = t;
    lampG.dataset.tone = t;
  };

  /** Writes a Decision's words, order, lamps, mark and day onto the stage, and moves the tape's mark to it. */
  const swap = (r: Row) => {
    cur = r;
    stage.dataset.n = String(r.n);
    stage.toggleAttribute("data-aside", !pair.includes(r.n));
    link.textContent = r.line;
    link.href = r.href;
    word.textContent = `${r.word}.`;
    word.dataset.tone = r.tone;
    q("[data-stage-a]").textContent = r.a;
    q("[data-stage-b]").textContent = r.b;
    q("[data-stage-status]").replaceChildren(
      ...r.s.split(" · ").flatMap((run, i) => {
        const s = d.createElement("span");
        s.className = "st-run";
        s.textContent = run;
        return i > 0 ? [" · ", s] : [s];
      }),
    );
    for (const [cls, label, fs] of [
      ["st-long", r.chip, 14],
      ["st-short", r.short, 24],
    ] as const) {
      const w = chipWidth(label, fs);
      const box = q(`.st-box.${cls}`, order);
      box.setAttribute("width", w.toFixed(1));
      box.setAttribute("x", (SCENE.px + SCENE.b - w / 2).toFixed(1));
      q(`.st-t.${cls}`, order).textContent = label;
    }
    lamps.forEach((l, i) => (l.dataset.t = r.lamps[i]));
    const mark = q(`[data-weigh="${r.n}"] svg`, tape).cloneNode(true) as SVGSVGElement;
    mark.removeAttribute("class");
    // The tape's group keeps its id, which the record's tiles draw from; the stamp's copy needs none.
    for (const g of qa("[id]", mark)) g.removeAttribute("id");
    mark.setAttribute("width", String(SCENE.stamp));
    mark.setAttribute("height", String(SCENE.stamp));
    q("svg", stamp).replaceWith(mark);
    q("[data-day-label]").textContent = r.label;
    q("[data-day-band]").style.transform = r.band;
    q("[data-day-pin]").style.transform = r.pin;
    q(".st-pin").dataset.tone = r.tone;
    q(".st-pin-t").textContent = r.time;
    for (const b of qa("[data-weigh]", tape)) b.setAttribute("aria-pressed", String(b.dataset.weigh === String(r.n)));
    // A phone's tape scrolls on its own row, never the page, and only to bring the Decision's mark fully into view.
    const [c, b] = [q(`[data-weigh="${r.n}"]`, tape).getBoundingClientRect(), row.getBoundingClientRect()];
    const [l, w] = [c.left - b.left + row.scrollLeft, c.width];
    if (l < row.scrollLeft || l + w > row.scrollLeft + row.clientWidth) {
      row.scrollTo({ left: Math.max(0, l - (row.clientWidth - w) / 2), behavior: rm.matches ? "auto" : "smooth" });
    }
  };

  /** Poses a Decision at once, with nothing moving: a hold, and a pick under reduced motion. */
  const pose = (r: Row) => {
    stop();
    moving = false;
    swap(r);
    th = r.tone === "no" ? REFUSED_TILT : 0;
    place(th);
    tone(r.tone);
    wash.dataset.tone = r.tone;
    stage.dataset.weigh = r.tone;
  };

  /**
   * Weighs a Decision: the last answer lifts away, the order drops into its pan, the lamps light as the vault ran its
   * checks, then, with nothing else moving, the beam answers, the Decision's own mark is stamped and its word rises.
   */
  const weigh = (r: Row) => {
    // A weighing cut short goes on from where the beam is now, not from where it would have come to rest.
    if (moving) th = frames[Math.min(frames.length - 1, Math.round(((performance.now() - t0) * 30) / 1000))]?.th ?? th;
    stop();
    moving = true;
    const refused = r.tone === "no";
    const { tip, end } = weighTimes(r.lamps);
    stage.dataset.weigh = "reading";
    const out: Keyframe = { opacity: 0 };
    const shown: Keyframe = { opacity: 1, transform: "none" };

    seq(order, LAND, [
      [0, { ...shown, easing: EASE }],
      [CLEAR, { opacity: 0, transform: "translateY(-12px)" }],
      [DROP, { opacity: 0, transform: "translateY(-170px)", easing: FALL }],
      [LAND, shown],
    ]);
    seq(stamp, tip + 560, [
      [0, { ...shown, easing: EASE }],
      [CLEAR, { opacity: 0, transform: "scale(.96)" }],
      [tip, { opacity: 0, transform: `scale(1.16) rotate(${refused ? -6 : 4}deg)`, easing: EASE }],
      [tip + 560, shown],
    ]);
    seq(blank, tip + 200, [
      [0, out],
      [CLEAR, { opacity: 1 }],
      [tip, { opacity: 1 }],
      [tip + 200, out],
    ]);
    lamps.forEach((l, i) => {
      const dot = l.lastElementChild!;
      const on = r.lamps[i] !== "S";
      const at = LAMP0 + GAP * i;
      seq(dot, on ? at + 240 : CLEAR, [
        [0, { ...shown, easing: EASE }],
        [180, out],
        ...((on ? [[at, { opacity: 0, transform: "scale(.4)", easing: EASE }], [at + 240, shown]] : [[CLEAR, out]]) as Step[]),
      ]);
    });
    seq(word, tip + 520, [
      [0, { ...shown, easing: EASE }],
      [200, out],
      [tip, { opacity: 0, transform: "translateY(14px)", easing: EASE }],
      [tip + 520, shown],
    ]);
    seq(why, tip + 610, [
      [0, { ...shown, easing: EASE }],
      [200, out],
      [tip + 90, { opacity: 0, transform: "translateY(8px)", easing: EASE }],
      [tip + 610, shown],
    ]);

    // The spring holds the pose until the order lands, dips under its weight, then answers.
    frames = simulate({ th, tv: 0, u: [0, 0], v: [0, 0] }, refused, tip, end, TUNE);
    t0 = performance.now();
    const fin = frames[frames.length - 1]!;
    th = fin.th;
    place(fin.th, fin.u);
    const dur = ((frames.length - 1) * 1000) / 30;
    add(beam.animate(frames.map((f) => ({ transform: `rotate(${f.th.toFixed(4)}rad)` })), dur));
    pans.forEach((p, k) => add(p.animate(frames.map((f) => ({ transform: panTransform(f.th, k as 0 | 1, f.u[k]) })), dur)));

    later(() => {
      swap(r);
      tone("");
      // The new mark's cracks show a beat after it is stamped.
      for (const c of qa('[data-part="cracks"]', stamp)) seq(c, tip + 680 - CLEAR, [[0, out], [tip + 400 - CLEAR, out], [tip + 680 - CLEAR, { opacity: 1 }]]);
    }, CLEAR);
    later(() => {
      tone(r.tone);
      wash.dataset.tone = r.tone;
      stage.dataset.weigh = r.tone;
    }, tip);
    later(() => (moving = false), end);
  };

  /** The loop's next weighing, then the one after. The loop's own weighings are never announced; only a pick is. */
  const loop = () => {
    cap.removeAttribute("aria-live");
    weigh(rows.find((r) => r.n === nextOf(pair, cur.n, picked))!);
    picked = false;
    schedule(CADENCE);
  };
  const schedule = (t: number) => {
    clearTimeout(next);
    if (go()) next = window.setTimeout(loop, Math.max(0, t));
  };

  // A hold poses the scale on its answer at once; letting go resumes the loop a beat later.
  let was = false;
  const sync = (resume = RESUME) => {
    const g = go();
    stage.toggleAttribute("data-held", !g);
    if (g === was) return;
    was = g;
    if (g) schedule(resume);
    else {
      clearTimeout(next);
      if (moving) pose(cur);
    }
  };

  const io = new IntersectionObserver(
    ([e]) => {
      inView = !!e?.isIntersecting;
      // A stage in view as the page opens starts its first replay 1.5 s after the page began to load; one scrolled to
      // later starts as a hold ends.
      sync(first ? FIRST - performance.now() : RESUME);
      first = false;
    },
    { threshold: 0.3 },
  );
  io.observe(stage);

  const pick = (e: Event) => {
    const b = (e.target as Element | null)?.closest?.<HTMLElement>("[data-weigh]");
    const r = b && rows.find((x) => x.n === Number(b.dataset.weigh));
    if (!r) return;
    cap.setAttribute("aria-live", "polite");
    picked = true;
    if (rm.matches) pose(r);
    else weigh(r);
    schedule(PICK_HOLD);
  };
  tape.addEventListener("click", pick);

  // WCAG 1.4.13: Escape dismisses the tape's tooltip without moving the pointer or the focus; it shows again on the next
  // cell the pointer or the focus reaches.
  let tipAt: Element | null = null;
  const tips = (e: Event) => {
    if (e.type === "keydown") {
      if ((e as KeyboardEvent).key === "Escape") tape.setAttribute("data-tipoff", "");
      return;
    }
    const c = (e.target as Element | null)?.closest?.(".rt-cell") ?? null;
    if (e.type === "focusin" || c !== tipAt) tape.removeAttribute("data-tipoff");
    tipAt = c;
  };
  d.addEventListener("keydown", tips);
  tape.addEventListener("focusin", tips);
  tape.addEventListener("pointerover", tips);

  const toggle = () => {
    held = !held;
    pause.textContent = held ? "Play" : "Pause";
    sync(PLAY);
  };
  pause.addEventListener("click", toggle);
  const motion = () => {
    pause.hidden = rm.matches;
    sync();
  };
  motion();
  rm.addEventListener("change", motion);
  const vis = () => sync();
  d.addEventListener("visibilitychange", vis);

  return () => {
    stop();
    clearTimeout(next);
    io.disconnect();
    tape.removeEventListener("click", pick);
    d.removeEventListener("keydown", tips);
    tape.removeEventListener("focusin", tips);
    tape.removeEventListener("pointerover", tips);
    pause.removeEventListener("click", toggle);
    rm.removeEventListener("change", motion);
    d.removeEventListener("visibilitychange", vis);
  };
}
