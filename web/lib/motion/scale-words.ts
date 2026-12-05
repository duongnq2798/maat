/**
 * Small helpers the night band's scale shared between its still frame and its motion, so both wrote the same caption
 * and drew the same session arc. The band's scale left / in the paper redesign's PR 4; PR 8 removes what no page uses.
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
