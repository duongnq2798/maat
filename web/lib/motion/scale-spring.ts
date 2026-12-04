/**
 * The scale's geometry and its spring (the Night Hall's living band, PR 2b; the winning prototype's "Spec 6.2 draft",
 * sections 6.2.3 and 6.2.7). Shared by the server, which poses the still frame in the static HTML, and by the band's
 * motion (lib/motion/hall-scale.ts), which plays a weighing on the compositor. Pure numbers, no DOM.
 *
 * Every length is in the scene's base pixels: the scene is SCENE.w wide and SCENE.h tall at scale 1, and CSS scales the
 * whole scene to its column (app/globals.css, .hs-scene), so one set of numbers serves every width.
 */
export const SCENE = {
  w: 560,
  h: 172,
  /** The pivot: the beam's centre and the market clock's. */
  x: 280,
  y: 80,
  /** Half the beam. */
  b: 168,
  /** The clock's radius, and the radius of the arc the nine check lamps stand on, over its crown. */
  r: 28,
  lamps: 38,
  /** A pan's box (its hook at the top centre), and its chains' length down to the bowl's rim. */
  pan: 132,
  chain: 58,
  /** The order's chip in its pan: its bottom edge, from the pan's hook (just above the rim). */
  chip: 55,
  /** Where a falling order starts: its top edge, from the scene's top, under the stage's label and Pause key. */
  drop: 8,
} as const;

/** One state of the scale: the beam's angle (rad; positive lowers the order's pan, on the right), its speed, and each pan's swing and speed. */
export interface ScaleState {
  th: number;
  tv: number;
  u: [number, number];
  v: [number, number];
}

/** The beam at rest under an answer: level for an allowed trade or a bill, tipped back 5 degrees for a refusal (the order thrown up). */
export const REFUSED_TILT = -0.087;
/** The tilt while the order's weight sits in its pan, before the answer. */
const LOADED_TILT = 0.035;

export const restState = (refused: boolean): ScaleState => ({ th: refused ? REFUSED_TILT : 0, tv: 0, u: [0, 0], v: [0, 0] });

/** When the order lands in its pan, when the first lamp lights and the gap between lamps, in ms from a weighing's start. */
export const LAND = 480;
export const LAMP0 = 560;
export const LAMP_GAP = 160;
/** How long a weighing's answer holds after the tip before the scale is still again. */
export const HOLD = 3200;

/** The tip, when the answer lands: after the last lamp that lights, or 1,100 ms for a row that lights none (a bill). */
export const tipAt = (lit: number) => (lit > 0 ? LAMP0 + 40 + LAMP_GAP * lit : 1100);

/** A minute of the New York day as the clock's angle in degrees: noon at the top, one clockwise turn a day. */
export const minuteAngle = (minute: number) => ((minute - 720) / 1440) * 360;

/** The beam's transform. */
export const beamTransform = (q: ScaleState) => `rotate(${q.th.toFixed(4)}rad)`;

/**
 * A pan's transform, from its hook's place under a level beam: side 0 is the feather's pan (left), 1 the order's.
 * The hook rides the beam's end; the pan hangs from it and swings by its own angle.
 */
export function panTransform(q: ScaleState, side: 0 | 1): string {
  const sd = side ? 1 : -1;
  const dx = sd * SCENE.b * (Math.cos(q.th) - 1);
  const dy = sd * SCENE.b * Math.sin(q.th);
  return `translate(${dx.toFixed(2)}px,${dy.toFixed(2)}px) rotate(${(-q.u[side]).toFixed(4)}rad)`;
}

/** How a scene tunes the one spring: the hall's band uses the defaults, the paper hero (lib/motion/hero-scale.ts) its own. */
export interface SpringTune {
  /** When the order lands, in ms from the weighing's start. */
  land?: number;
  /** The chains' length in the scene's units (the pans' pendulum length is chain / 260). */
  chain?: number;
  /** Keep one state every `every` steps of 1/240 s: 16 is 15 Hz, 8 is 30 Hz. */
  every?: number;
  /** The landing's kick to the beam's speed and to the order pan's swing, in rad/s. */
  kick?: readonly [number, number];
  /** Until the order lands, the beam holds the pose it starts in (true), or aims level (false). */
  hold?: boolean;
  /** The beam's rest under a refusal, in radians. */
  tilt?: number;
}

/**
 * The spring, simulated once per weighing at 240 Hz and kept at 15 Hz as keyframes (one every 66.7 ms), from `from`
 * until `end` ms. The beam (k 14, damping 2.25) aims level until the order lands, then a little down under its weight,
 * then at the tip level or tipped back for a refusal. Each pan is a pendulum on its chains (g 9.8, length chain/260,
 * damping 1.2) that the beam's speed drives with a coupling of 0.35. The landing kicks the beam by 0.14 rad/s. A scene
 * may tune the landing's time, the chains, the rate it keeps, the kick, the hold before the landing and the refusal's
 * rest (SpringTune).
 */
export function simulate(from: ScaleState, refused: boolean, tip: number, end: number, tune: SpringTune = {}): ScaleState[] {
  const { land = LAND, chain = SCENE.chain, every = 16, kick = [0.14, 0.22], hold = false, tilt = REFUSED_TILT } = tune;
  const q: ScaleState = { th: from.th, tv: from.tv, u: [...from.u], v: [...from.v] };
  const out: ScaleState[] = [];
  const h = 1 / 240;
  const g = 9.8 / (chain / 260);
  let landed = false;
  for (let i = 0; i * h * 1000 <= end; i++) {
    const t = i * h * 1000;
    if (i % every === 0) out.push({ th: q.th, tv: q.tv, u: [q.u[0], q.u[1]], v: [q.v[0], q.v[1]] });
    const aim = t < land ? (hold ? from.th : 0) : t < tip ? LOADED_TILT : refused ? tilt : 0;
    q.tv += (-14 * (q.th - aim) - 2.25 * q.tv) * h;
    q.th += q.tv * h;
    for (const k of [0, 1] as const) {
      q.v[k] += (-g * q.u[k] - 1.2 * q.v[k] - (k ? -1 : 1) * q.tv * 0.35) * h;
      q.u[k] += q.v[k] * h;
    }
    if (!landed && t >= land) {
      landed = true;
      q.tv += kick[0];
      q.v[1] += kick[1];
    }
  }
  return out;
}
