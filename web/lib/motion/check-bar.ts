import { prefersReducedMotion } from "./reduced-motion";

/** The checks' rhythm (PLAN section 5, "Second layer"): one lamp lights every 160 ms, the Weighing's tick. */
export const HW_TICK_MS = 160;
/** One lamp's light: from scale .4 and unseen to its drawn frame in 240 ms, on the landing's one easing. */
export const HW_LAMP = { duration: 240, from: 0.4, easing: "cubic-bezier(0.16, 1, 0.3, 1)" } as const;

/**
 * Lights a list of checks' lamps one tick apart, in the order the vault ran them, up to the last check that ran: a
 * refusal ends on its failing lamp, and a check that never ran has no light to show. Each lit lamp ([data-lamp-dot])
 * rises from scale .4 and unseen to its drawn frame, transform and opacity only. The animations fill backwards, so a
 * lamp waits unseen until its tick, and nothing forwards: when they end, every lamp is on its base style, which is its
 * final frame. A refusal that stops at check 4 ends at 720 ms, a yes that lights all nine at 1,520 ms. Under reduced
 * motion it does nothing.
 */
export function lightChecks(list: HTMLElement): Animation[] {
  if (prefersReducedMotion()) return [];
  const dots = [...list.querySelectorAll<HTMLElement>("[data-lamp-dot]")];
  return dots.map((dot, i) => {
    for (const a of dot.getAnimations()) a.cancel();
    return dot.animate([{ opacity: 0, transform: `scale(${HW_LAMP.from})` }, { opacity: 1, transform: "none" }], {
      duration: HW_LAMP.duration,
      delay: HW_TICK_MS * i,
      easing: HW_LAMP.easing,
      fill: "backwards",
    });
  });
}
