import { ASK_OPEN } from "./ask-open";
import { FILM } from "./film";

/**
 * The landing hero's words under the H1 (spec 2026-11-27, landing "explain in 10 seconds", section 1): what Maat is, in
 * one sentence. The brand lexicon (docs/brand/lexicon.md) holds them, as it holds all of web/content. The three steps
 * of every trade left the hero for the Weighbook on 2026-12-02 (components/sections/Weighbook.tsx); How it works keeps
 * them.
 */
export const HERO_DEFINITION =
  "Maat is a vault on Base. Maat's agent proposes trades in tokenized US stocks; the vault checks each one against public rules and records yes or no onchain.";

/**
 * The definition again in plain words, one line under it (story plan of 2026-12-03, ruling R4): what happens, for a
 * reader who knows nothing about crypto, and why it matters, a rulebook the AI can't talk past. Night Hall section 4.1
 * froze the hero; R4 adds this line and nothing else. The fold pins (e2e/instrument.spec.ts, e2e/weighbook.spec.ts) hold
 * the first screen with it.
 */
export const HERO_PLAIN =
  "In plain words: Claude suggests stock trades; a public rulebook it can't change says yes or no; every answer stays on Base for anyone to check.";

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

/**
 * The evidence key's lead in the hero (Night Hall amendment 1, section 4 L1, item 6), above the chips Real and
 * Rehearsal. Simulation joins them once the simulator's band ships on paper (amendment 1, section 8, PR 6).
 */
export const HERO_KEY_LEAD = "Every number on this page says where it comes from.";
