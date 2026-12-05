import { ASK_OPEN } from "./ask-open";
import { ASK_INVITATION } from "./ask-card";

/**
 * What Maat is, in one sentence (spec 2026-11-27, landing "explain in 10 seconds", section 1). The brand lexicon
 * (docs/brand/lexicon.md) holds it, as it holds all of web/content. It left the landing's hero with the paper redesign
 * (amendment 2, PLAN section 3): the first screen says it with HERO_SUB and the scale, and the docs' intro says it in its
 * own words.
 */
export const HERO_DEFINITION =
  "Maat is a vault on Base. Maat's agent proposes trades in tokenized US stocks; the vault checks each one against public rules and records yes or no onchain.";

/**
 * Who Maat is for (cold read of 2026-11-28, gap 1). "agent builders" links to the builders' section, whose eyebrow is
 * "For agent builders" and whose heading is "Ask the vault before you trade.". The rest is what the vault's code holds:
 * contracts/src/MandateVault.sol makes `fund` and `withdraw` both onlyOwner and has no deposit, mint or redeem
 * (test/top.test.tsx reads the contract), and the FAQ answers "Can I invest in Maat or deposit into a vault?" with "No.
 * Only the owner can fund a vault or withdraw from it." Since the paper redesign the hero's fine print says it in short
 * ("Own treasury only.", SITE.footerLine); the builders' section keeps its link.
 */
export const HERO_AUDIENCE = {
  before: "For ",
  link: "agent builders",
  href: "/docs/concepts/agent-checklist#ask-the-vault-before-you-trade",
  after: ", not investors: only the owner can fund the vault.",
} as const;

export interface HeroCta {
  label: string;
  href: string;
  /** Drawn after the label, aria-hidden, so the link's name is its label: → opens a page, ↓ a section below. */
  arrow?: "→" | "↓";
}

/**
 * The words under the H1 since the paper redesign (amendment 2, ruling M4): the plain line of story plan ruling R4 ("In
 * plain words: ...") without its prefix, in three sentences, and nowhere else on the landing. The hero colours its "yes"
 * in Base Blue and its "no" in ember, the verdicts' colours (HERO_SUB_PARTS), and says both in words, so colour is never
 * the only signal.
 */
export const HERO_SUB =
  "Claude suggests stock trades. A public rulebook it can't change says yes or no. Every answer stays on Base for anyone to check.";

/** HERO_SUB cut where the hero colours its two verdict words: [before, "yes", " or ", "no", after]. */
export const HERO_SUB_PARTS: readonly [string, string, string, string, string] = (() => {
  const m = /^(.*? says )(yes)( or )(no)(\..*)$/.exec(HERO_SUB);
  if (m === null) throw new Error("content/hero.ts: HERO_SUB no longer says yes or no");
  return [m[1]!, m[2]!, m[3]!, m[4]!, m[5]!];
})();

/**
 * The hero's CTAs, in order (paper redesign, PLAN section 2): the dare /ask is, in /ask's own words with "it" for "Maat's
 * agent" (content/ask-card.ts ASK_INVITATION, whose first sentence is /ask's H1, so the link names the page it opens),
 * then the record under the hero. While the owner's switch (content/ask-open.ts) keeps /ask closed, the nav does not
 * link it, and neither does the hero: the record is its one CTA.
 */
export const ASK_CTA: HeroCta = {
  label: ASK_INVITATION.slice(0, ASK_INVITATION.indexOf(".")).replace("Maat's agent", "it"),
  href: "/ask",
  arrow: "→",
};
export const RECORD_CTA: HeroCta = { label: "See the record", href: "#record", arrow: "↓" };

export function heroCtas(askOpen: boolean = ASK_OPEN): readonly HeroCta[] {
  return askOpen ? [ASK_CTA, RECORD_CTA] : [RECORD_CTA];
}

/**
 * The simulator: a CTA until H3, a text link under the strip until the paper redesign, its own page /try since PLAN PR 7.
 * It runs a simulation of the default mandate in the browser, not the vault, so the link says where it goes.
 */
export const TRY_LINK: HeroCta = { label: "Try to make it say no in the simulator", href: "/try", arrow: "→" };

/**
 * The ThumbBar's link while the owner's switch keeps /ask closed: the simulator, in words short enough for the bar at
 * 320 px that still say it is the simulator, not the vault (review of PR #154).
 */
export const THUMB_TRY: { label: string; href: string } = { label: "Try the simulator", href: TRY_LINK.href };

/**
 * The evidence key's lead (Night Hall amendment 1, section 4 L1, item 6), above the chips Real and Rehearsal. Since the
 * paper redesign it heads /proof, beside the engine card whose figures it keys (PLAN section 3).
 */
export const HERO_KEY_LEAD = "Every number on this page says where it comes from.";

/**
 * The landing's anchors whose sections left it (paper redesign, PLAN section 3, "Old anchors"), each with its new home.
 * #try keeps the visitor's query and its hash, so a simulator link shared before the move (/?day=…&buy=…#try) still
 * reproduces its moment on /try. #film, #looks, #how, #rehearsal and #record stay on the landing.
 */
export const OLD_ANCHORS: Readonly<Record<string, string>> = {
  "#try": "/try",
  "#agents": HERO_AUDIENCE.href,
  "#reasons": "/docs/concepts/refusal-codes",
  "#mandate": "/docs/concepts/mandate#rulebook",
};

/**
 * The landing's one inline script, run before the page paints: a visit to an old anchor (OLD_ANCHORS) replaces itself
 * with the new home, so the back button skips the landing. Any other hash, or none, does nothing.
 */
export const OLD_ANCHORS_SCRIPT = `(function(m,l){var t=m[l.hash];if(t)l.replace(l.hash=="#try"?t+l.search+l.hash:t)})(${JSON.stringify(OLD_ANCHORS)},location)`;
