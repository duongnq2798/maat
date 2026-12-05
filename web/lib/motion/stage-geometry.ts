/**
 * The paper hero's scene geometry (paper redesign, PLAN section 2, the stage), in the SVG's own units (a 640 x 372 box):
 * the pivot, the beam's half length, the crown's centre, the lamps' arc and the stamp. Pure numbers, no record and no
 * DOM, so the server's posed frame (components/sections/HeroStage.tsx, through content/hero-stage.ts) and the motion
 * island (lib/motion/hero-scale.ts) place every part by the same rules, and the island's chunk carries none of the record.
 */
export const SCENE = { w: 640, h: 372, px: 320, py: 196, b: 240, cx: 320, cy: 102, lampR: 88, stamp: 150 } as const;

/** How far the beam tips back for a refusal, in radians: the order thrown up, the feather down. */
export const REFUSED_TILT = -0.1;

/**
 * A pan hangs from its hook at the beam's end: translate it with that end, so it stays level while the beam tips, and
 * swing it by `swing` radians about the hook (the posed frame never swings; a weighing does, as its spring says).
 */
export function panTransform(tilt: number, side: 0 | 1, swing = 0): string {
  const sd = side ? 1 : -1;
  const dx = sd * SCENE.b * (Math.cos(tilt) - 1);
  const dy = sd * SCENE.b * Math.sin(tilt);
  const t = `translate(${dx.toFixed(2)}px,${dy.toFixed(2)}px)`;
  return swing === 0 ? t : `${t} rotate(${(-swing).toFixed(4)}rad)`;
}

/** The order chip's width for `label` in a mono face of `fs` px: 0.62 em a character and 13 px each side. */
export const chipWidth = (label: string, fs: number) => label.length * fs * 0.62 + 26;
