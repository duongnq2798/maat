/**
 * Claude's words, in one look wherever the site quotes Claude (redesign "One balance", voices): a Decision's rationale,
 * the `t` of its maat:v1 blob when Claude wrote it (lib/chain/rationale.ts claudeWrote); a round's summary from the
 * agent's journal; Claude's reply to a brief. Geist in roman at 17 px, in ink, between curly quotes, behind the accent
 * rule, so Claude's voice reads the same on the landing, /ledger, /now and /ask: never italic, never body grey, never the
 * machine's mono. Text the agent's code wrote (a probe's, a compute bill's, a brief round's template) is not Claude's,
 * and its callers keep it out. The quote is one string child, which React writes as one text node, never markup;
 * dir="auto" keeps a right-to-left word from reordering it. Who said it, and where the page read it, stays in each
 * caller's own caption.
 */
export const CLAUDE_WORDS = "m-0 border-l-2 border-accent pl-4 text-[17px] leading-[1.5] text-ink [overflow-wrap:anywhere]";

/** The text between curly quotes, as ClaudeWords shows it. */
export const quoted = (text: string) => `“${text}”`;

/** `data` is the caller's data-* attributes, for its tests: never content. */
export function ClaudeWords({ text, ...data }: { text: string } & { [attr: `data-${string}`]: string }) {
  return (
    <blockquote dir="auto" className={CLAUDE_WORDS} {...data}>
      {quoted(text)}
    </blockquote>
  );
}
