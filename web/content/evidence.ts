/**
 * The evidence key (story plan of 2026-12-03, P0-6): is this real? Three kinds, each a word and a plain gloss, so a
 * newcomer tells a figure from Base mainnet from a rehearsal on a copy of Base, or a simulation in the browser, at a
 * glance. The chip (components/ui/EvidenceChip.tsx) prints them; the verbatim fork labels stay beside it.
 */
export const EVIDENCE = {
  real: { word: "Real", gloss: "on Base, real money" },
  rehearsal: { word: "Rehearsal", gloss: "a copy of Base, no real money" },
  simulation: { word: "Simulation", gloss: "in your browser, not sent" },
} as const;

export type Evidence = keyof typeof EVIDENCE;

/**
 * Which surface is which: the one place a page's chip takes its kind from, so no component writes a kind by hand.
 * test/evidence-chip.test.tsx ties each to its source: the fork rows' labels say fork, the ledger's pages are the
 * Decisions recorded from Base mainnet, and Try it runs in the browser.
 */
export const SURFACE_EVIDENCE = {
  /** Weighbook row 3: the fork evals (content/generated/fork-evals.json), "fork replay / dry-run, not a live Decision". */
  "weighbook-red-team": "rehearsal",
  /** Weighbook row 4: the differential fuzz (content/generated/fuzz.json), on a fork too. */
  "weighbook-fuzz": "rehearsal",
  /**
   * The evidence key (Night Hall amendment 1, section 4 L1): the legend's two chips, one per kind it names. Since the
   * paper redesign (PLAN section 3) it heads /proof, beside the engine card.
   */
  "hero-key-real": "real",
  "hero-key-rehearsal": "rehearsal",
  /** The hero's stage (paper redesign, PLAN section 2): the vault's recorded Decisions on Base mainnet, weighed on the scale. */
  "hero-stage": "real",
  /** The engine card's "Base mainnet" tab (on /proof since the paper redesign): the vault's latest Decisions on Base. */
  "hero-mainnet": "real",
  /** The engine card's "Before mainnet (fork test)" tab: the scripted fork run. */
  "hero-fork": "rehearsal",
  /** The simulator (#try): the default mandate, evaluated in the browser, nothing sent. */
  try: "simulation",
  /** Rehearsal (#rehearsal on the landing, and on /proof): the fork replay's sieve and its tiles (fork-evals.json). */
  "rehearsal-replay": "rehearsal",
  /** Rehearsal's fuzz line: the differential fuzz on a fork (fuzz.json). */
  "rehearsal-fuzz": "rehearsal",
  /** /proof: counted from the Brief and Decision logs on Base mainnet. */
  proof: "real",
  /** /proof's plain summary (P1-6), its real line: the vault's Decisions on Base mainnet (content/proof-summary.ts). */
  "proof-summary-real": "real",
  /** /proof's plain summary, its rehearsal line: the fork evals' headline, "fork replay / dry-run, not a live Decision". */
  "proof-summary-rehearsal": "rehearsal",
  /** /ledger/n: one Decision of the vault on Base mainnet, as this build recorded it. */
  "ledger-decision": "real",
} as const satisfies Record<string, Evidence>;

export type Surface = keyof typeof SURFACE_EVIDENCE;

export const evidenceOf = (surface: Surface): Evidence =>
  SURFACE_EVIDENCE[surface];
