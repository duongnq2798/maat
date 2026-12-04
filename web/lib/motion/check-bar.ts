import { prefersReducedMotion } from "./reduced-motion";

/** The check bar's rhythm (chart C6b, amendment 1, section 6): one segment lights every 160 ms, the Weighing's tick. */
export const HW_TICK_MS = 160;

/**
 * Lights a check bar's segments one tick apart, from none up to its `data-lit` one, with one WAAPI call on the
 * registered `--hw-lit` property (app/globals.css), and stops there: a refusal ends on its failing check. A bar that
 * stops at check 4 ends at 640 ms, and one that lights all nine at 1,440 ms. The animation fills nothing, so when it
 * ends the bar is on its base style, which is its final frame. Under reduced motion it does nothing.
 */
export function lightBar(bar: HTMLElement): Animation | undefined {
  const n = Number(bar.dataset.lit);
  if (!(n > 0) || prefersReducedMotion()) return undefined;
  for (const a of bar.getAnimations()) a.cancel();
  return bar.animate([{ "--hw-lit": 0 }, { "--hw-lit": n }], { duration: n * HW_TICK_MS, easing: `steps(${n})` });
}
