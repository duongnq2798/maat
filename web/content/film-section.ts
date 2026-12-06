import { FINDING_CLOCKS, FINDING_HOLIDAY, FINDING_PAIR } from "./hero-finding";

/**
 * 02 #film on the paper skeleton (paper redesign, PLAN section 2, "02 #film"; prototype .superpowers/redesign/final):
 * the number, the kicker and the path link on the rule, and the readout of the Decision the film shows. The film's
 * Thanksgiving card is the transaction of Claude's first refused proposal (film/txs.json "thanksgiving"), which
 * content/hero-finding.ts picks from the record as the finding's first Decision, so every word and number here is read
 * from that Decision, never typed. test/film-band.test.tsx holds the film's transaction to the Decision's.
 */

const D = FINDING_PAIR[0];
const buy = /^Buy (\$[\d.,]+) of (.+)$/.exec(D.what);
if (buy === null || buy[1] !== D.amount) throw new Error(`content/film-section.ts: "${D.what}" is not a buy of ${D.amount}`);

export const FILM_ID = "film";
export const FILM_NUMBER = "02";
export const FILM_KICKER = "The film";
/** The rule's path link: the Decision the film shows, on its own /ledger page. */
export const FILM_PATH = { label: `Decision ${D.n}, on the ledger`, href: D.href, arrow: "→" } as const;
/** The Decision the film shows, for the test that holds the film's transaction to it. */
export const FILM_DECISION = D.n;

/** The readout under the lede: what the film's Decision was, when, and the vault's answer, a word as well as a colour. */
export const FILM_READOUT: readonly { k: string; v: string; tone?: "no" | "yes" }[] = [
  { k: "Decision", v: String(D.n) },
  { k: "The vault's answer", v: D.verdict.word, tone: D.verdict.word === "Refused" ? "no" : "yes" },
  { k: `${FINDING_HOLIDAY} night, New York`, v: FINDING_CLOCKS[0] },
  { k: `Buy, ${buy[2]}`, v: D.amount },
];
