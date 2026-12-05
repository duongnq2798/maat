import { ASK_INVITATION } from "./ask-card";
import { STARTER_BRIEFS } from "./ask-dare";
import { formatInt } from "./format";
import { SUMMARY_NOT_PROVEN } from "./proof-summary";
import { BRIEFS, etDate } from "./weighbook";

/**
 * 06 #ask, the landing's last section (paper redesign, PLAN section 2, "06 #ask"): the visitor's turn. /ask's dare as
 * the H2, the five starter briefs as chips that open /ask (they are not simulated here, so no Simulation result sits
 * next to a Real one), the two CTAs, the simulator's chip, and what this does not prove. Every figure of the limits strip
 * is read at build time from a committed file: the briefs from the Brief snapshot split by /proof's team list, and the
 * funding from the vault's Funded logs (content/proof-summary.ts), so a data refresh moves them.
 */

const n = formatInt;

export const TURN_ID = "ask";
export const TURN_NUMBER = "06";
export const TURN_KICKER = "Your turn";
/** The path link on the section's rule: /ask, where every brief sent so far stands in public. */
export const TURN_PATH = { label: "Every brief, in public", href: "/ask", arrow: "→" } as const;

/** /ask's invitation, cut where its second sentence turns Base Blue: who has the last word. */
export const TURN_H2 = (() => {
  const at = ASK_INVITATION.indexOf(". ") + 1;
  if (at <= 0) throw new Error("content/your-turn.ts: the invitation is no longer two sentences");
  return { lead: ASK_INVITATION.slice(0, at), accent: ASK_INVITATION.slice(at + 1) } as const;
})();

/** /ask's own starter briefs, word for word: a chip opens /ask, it never sends. */
export const TURN_BRIEFS = STARTER_BRIEFS;

/** The CTAs: brief the real agent on /ask, or, with no wallet, the simulator on /try. */
export const TURN_ASK_CTA = { label: "Brief the agent", href: "/ask", arrow: "→" } as const;
export const TURN_TRY_CTA = { label: "No wallet? Try the simulator", href: "/try" } as const;

/** Beside the simulator's chip: what a brief is and is not (content/ask-dare.ts GAS_LINE and BRIEF_PRIVATE, in short). */
export const TURN_FINE = "Nobody is paid for a brief, and a brief is public for good.";

/** What this does not prove, in four cells (the Weighbook's foot, on paper). */
export const TURN_LIMITS = [
  { k: "outside", label: "Briefs from outside the team", value: n(BRIEFS.outside), small: `as of ${etDate(BRIEFS.asOf)}` },
  { k: "team", label: "Briefs from our team", value: n(BRIEFS.team), small: null },
  {
    k: "funded",
    label: "Times the vault was funded",
    value: n(SUMMARY_NOT_PROVEN.fundings),
    small: `by the owner, $${n(SUMMARY_NOT_PROVEN.fundedUsd)}`,
  },
  { k: "audits", label: "Audits", value: "none", small: null },
] as const;
export const TURN_LIMITS_TITLE = "What this does not prove";
/** Where each limit is said in full. */
export const TURN_LIMITS_HREF = "/docs/security/not-claimed";
