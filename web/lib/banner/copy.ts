import { ASK_INVITATION } from "@/content/ask-card";
import { GAP_FOOTER } from "@/lib/card/gap";
import { FOOTER as TRADE_FOOTER } from "@/lib/card/model";

// Every word a banner prints that is not a value: the model lines, each quoted word for word from a committed file
// (test/banner-truth.test.ts finds each one in its source), and the labels and templates, which hold no digit. A value
// (a block, a time, a hash, a count) is never written here: lib/banner/model.ts computes it from its source.

export interface Quote {
  text: string;
  /** The committed file the text is quoted from, word for word. */
  source: string;
  /**
   * Set when only this part is the source's own words (any case): the rest is the banner's wording of the same fact.
   * test/banner-truth.test.ts finds the whole text, or this phrase, in the source.
   */
  phrase?: string;
}

const q = (text: string, source: string, phrase?: string): Quote =>
  phrase === undefined ? { text, source } : { text, source, phrase };

/** The model lines a banner quotes. docs/brand/lexicon.md retires "The model may advise. The contract decides.". */
export const QUOTES = {
  positioning: q(
    "The AI agent that knows when not to trade.",
    "docs/brand/lexicon.md",
  ),
  mechanism: q("Claude proposes. The vault decides.", "docs/brand/lexicon.md"),
  noSession: q("No session, no trade.", "web/components/sections/Problem.tsx"),
  prices: q(
    "Tokenized stocks trade 24/7. Their prices don't.",
    "web/components/sections/Problem.tsx",
  ),
  /** The fork-evals README's own sentence on what the stamp proves. */
  stamped: q(
    "Base now records that this exact file existed by the stamped time.",
    "docs/security/fork-evals/README.md",
  ),
  everyAnswer: q(
    "Every answer is public. Especially no.",
    "docs/superpowers/specs/2026-11-07-maat-web-design.md",
  ),
  invitation: q(ASK_INVITATION, "web/content/ask-card.ts"),
} as const;

/**
 * The footers voice.md requires, by what the image shows. Two are the card generator's own constants. The stamp's is
 * the fork-evals README's own words about it: an owner's transaction, "not traction and not an outside brief". An image
 * of fork-eval results (design.md B4 State B) needs its own committed label first; none is drawn yet.
 */
export const FOOTERS = {
  trade: q(TRADE_FOOTER, "web/lib/site.ts"),
  data: q(GAP_FOOTER, "web/lib/card/gap.ts"),
  stamp: q(
    "Not traction and not an outside brief.",
    "docs/security/fork-evals/README.md",
    "not traction and not an outside brief",
  ),
} as const;
export type FooterKind = keyof typeof FOOTERS;

/** The site's domain, printed beside the lockup. */
export const DOMAIN = "maatonbase.xyz";

/**
 * The site page a banner's footer names after the domain, where the post asks the reader to act: a plain path, no
 * query and no fragment. test/banner-guard.test.ts holds each to a route of app/(site).
 */
export const FOOTER_PATHS = { ask: "/ask", proof: "/proof" } as const;

/**
 * Names that hold a digit but are words, not values: a banner may print them. Each is checked against its source:
 * the README's table row is "sha256", which a chip writes as the standard spells it.
 */
export const NAMES: readonly Quote[] = [
  q("SHA-256", "docs/security/fork-evals/README.md"),
];

/** The headlines: one claim per post. Templates hold no digit; `{block}` is filled from the model. */
export const HEADLINES = {
  whatMaatIs: QUOTES.positioning.text,
  /** Built from the Decision's sender and verdict: lib/banner/model.ts checks both before it uses it. */
  agentRefused: "Maat's agent proposed. The vault refused.",
  /** Built from the Decision's sender, action and verdict: lib/banner/model.ts checks all three before it uses it. */
  agentSold: "Maat's agent proposed a sell. The vault allowed it.",
  verify: "Don't trust our site either.",
  stampA: "The red-team plan, stamped on Base.",
  /** B6's promise: the headline is QUOTES.everyAnswer, the rule's block goes under it. */
  recount: "Recounted from Base at block {block}.",
  successRefused: "Basescan says Success. The vault said no.",
} as const;

/** The promise under a headline that is not a quote. verify-by-hand.mdx calls verify.mjs "one file of Node.js built-ins". */
export const PROMISES = {
  verify: q(
    "One file of Node.js built-ins re-checks a Decision from Base.",
    "web/content/docs/guides/verify-by-hand.mdx",
    "one file of Node.js built-ins",
  ),
} as const;

/** The caps labels and fixed words of the parts. No digit in any of them. */
export const LABEL = {
  vaultDecision: "VAULT DECISION · BASE MAINNET",
  /** The ink band of B4's paper: what the stamp is. B7's: what its paper shows. B3's strip: what verify.mjs read. */
  stampBand: "EAS TIMESTAMP · BASE MAINNET",
  splitBand: "ONE TX ON BASE MAINNET, READ TWO WAYS",
  checkedBand: "THE DECISION IT CHECKED",
  /** B8's rail: the owner's cap change, then the agent's sell, in that order; it says nothing of a cause. */
  capThenSell: "THE OWNER LOWERED EACH STOCK'S CAP, THEN MAAT'S AGENT SOLD",
  capNode: "CAP",
  sellNode: "SELL ALLOWED",
  /** The week chart's lanes and legend. */
  agentLane: "MAAT'S AGENT",
  allowedKey: "ALLOWED",
  refusedKey: "REFUSED",
  nyseKey: "NYSE OPEN",
  block: "BLOCK",
  utc: "UTC",
  et: "ET",
  tx: "TX",
  gas: "GAS",
  rationale: "CLAUDE'S RATIONALE",
  scanTx: "SCAN: THIS TX ON BASESCAN",
  scanVault: "SCAN: THE VAULT ON BASESCAN",
  refused: "Refused",
  allowed: "Allowed",
  pass: "PASS",
  replied: "Replied",
  stamped: "Stamped",
  trimmed: "TRIMMED",
  clipped: "CLIPPED",
  sentBy: "SENT BY",
  team: "TEAM",
  /** Brief #1's own opening says where it came from: "Team test brief from the Maat owner wallet". */
  ownerWallet: "OWNER WALLET",
  brief: "BRIEF",
  reply: "REPLY",
  stampBy: "Stamp: the owner's own Base mainnet tx",
  file: "FILE",
  commit: "COMMIT",
  sha256: "SHA-256",
  txReceipt: "TX RECEIPT",
  decisionLog: "DECISION LOG",
  /** The word Basescan prints for a receipt's status 1, and for status 0. */
  success: "Success",
  failed: "Failed",
  base: "BASE",
  nyse: "NYSE (ET)",
} as const;

/**
 * The chips: each a checkable output the subject really has. lib/banner/model.ts drops any it cannot back. B2 and B7
 * draw the vault's nine checks in their place: the mechanism itself, from the Decision's own reason code.
 */
export const CHIPS = {
  whatMaatIs: ["MANDATEVAULT", "DECISION LOG", "REASON CODE", "VERIFY.MJS"],
  verify: [
    "ONE FILE",
    "NODE BUILT-INS ONLY",
    "NO KEY, NO WALLET",
    "EXIT {exit}",
  ],
  stamp: ["PREREG.JSON", "SHA-256", "EAS TIMESTAMP", "CHECK-TIMESTAMP PASS"],
  ask: ["BRIEF TX", "PUBLIC REPLY", "JOURNAL ROW", "/PROOF RULE"],
  /** The rule first: chips 3-4 are the first to drop, and the rule is what a count must name (voice.md). */
  recount: ["/PROOF RULE", "RECOUNT.MJS", "NO KEY", "NINE LINES"],
} as const;

/** Every fixed text of this file, for the test that no template holds a digit. */
export const TEMPLATES: readonly string[] = [
  ...Object.values(HEADLINES).filter((h) => h !== QUOTES.positioning.text),
  ...Object.values(LABEL).filter((l) => l !== LABEL.sha256),
  ...Object.values(CHIPS)
    .flat()
    .filter((c) => c !== "SHA-256"),
  DOMAIN,
];
