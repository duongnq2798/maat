/**
 * Small helpers the band's scale shares between the server's still frame (components/sections/HallScale.tsx) and its
 * motion (lib/motion/hall-scale.ts), so both write the same caption and draw the same session arc.
 */

/** Binds every space that does not follow a "·" with a no-break space, so a caption line breaks only after " · ". */
export const glue = (text: string) => text.replace(/(?<!·) /g, " ");

/**
 * The day's NYSE session on the clock's arc (a circle of pathLength 1440 turned so its stroke starts at noon, at the
 * top): its dash and its offset. No session (a holiday, a weekend) draws nothing.
 */
export function sessionDash(session: readonly [number, number] | null): { array: string; offset: number } {
  if (session === null) return { array: "0 1440", offset: 0 };
  const [open, close] = session;
  // One period of the dash is the whole circle, so a session that crosses noon, where the path starts, draws whole.
  return { array: `${close - open} ${1440 - (close - open)}`, offset: -((open - 720 + 1440) % 1440) };
}
