import { ASK_OPEN } from "./ask-open";
import { FACTS } from "./facts";
import { FILM } from "./film";

/**
 * The landing hero's words under the H1 (spec 2026-11-27, landing "explain in 10 seconds", section 1): what Maat is, in
 * one sentence, then the three steps of every trade. The brand lexicon (docs/brand/lexicon.md) holds them, as it holds
 * all of web/content.
 */
export const HERO_DEFINITION =
  "Maat is a vault on Base. Maat's agent proposes trades in tokenized US stocks; the vault checks each one against public rules and records yes or no onchain.";

/**
 * Who Maat is for, right under the definition (cold read of 2026-11-28, gap 1). "agent builders" links to the builders'
 * section, whose eyebrow is "For agent builders" and whose heading is "Ask the vault before you trade.". The rest is
 * what the vault's code holds: contracts/src/MandateVault.sol makes `fund` and `withdraw` both onlyOwner and has no
 * deposit, mint or redeem (test/top.test.tsx reads the contract), and the FAQ answers "Can I invest in Maat or deposit
 * into a vault?" with "No. Only the owner can fund a vault or withdraw from it." Advice and US persons stay in
 * SITE.disclaimer, the one place that says them.
 */
export const HERO_AUDIENCE = {
  before: "For ",
  link: "agent builders",
  href: "#agents",
  after: ", not investors: only the owner can fund the vault.",
} as const;

/**
 * The three steps, in one row; each links to How it works. On a phone each column is about 100 px wide, so the labels
 * wrap: a no-break space (\u00a0) keeps the count with its noun and "on Base" whole, and the row's balanced wrapping
 * (components/sections/Hero.tsx) keeps a label from ending on one word.
 */
export const HERO_STEPS: readonly string[] = [
  "Maat's agent proposes a trade",
  `The vault checks ${FACTS.checksPerTrade.value}\u00a0public rules`,
  "Yes or no is recorded on\u00a0Base",
];

export interface HeroCta {
  label: string;
  href: string;
  /** Drawn after the label, aria-hidden, so the link's name is its label: → opens a page, ↓ a section below. */
  arrow?: "→" | "↓";
}

/**
 * The hero's CTAs, in order (redesign "One balance", item H3, approved on 2026-11-30): "Brief the agent", the page that
 * sends Maat's agent a brief on Base, then the film band (components/sections/Film.tsx). /ask's own H1 is "Brief the
 * agent", so the link names the page it opens. While the owner's switch (content/ask-open.ts) keeps /ask closed, the nav
 * does not link it, and neither does the hero: the film is its one CTA.
 */
export const ASK_CTA: HeroCta = { label: "Brief the agent", href: "/ask", arrow: "→" };
export const FILM_CTA: HeroCta = { label: `Watch the film (${FILM.length})`, href: "#film" };

export function heroCtas(askOpen: boolean = ASK_OPEN): readonly HeroCta[] {
  return askOpen ? [ASK_CTA, FILM_CTA] : [FILM_CTA];
}

/**
 * The simulator (`#try`): a CTA until H3, a text link under the strip since. It runs a simulation of the default mandate
 * in the browser, not the vault, so the link says where it goes.
 */
export const TRY_LINK: HeroCta = { label: "Try to make it say no in the simulator", href: "#try", arrow: "↓" };

/**
 * The ThumbBar's link while the owner's switch keeps /ask closed: the simulator, in words short enough for the bar at
 * 320 px that still say it is the simulator, not the vault (review of PR #154).
 */
export const THUMB_TRY: { label: string; href: string } = { label: "Try the simulator", href: TRY_LINK.href };
