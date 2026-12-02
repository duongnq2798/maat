import type { Fact } from "./facts";
import fuzz from "./generated/fuzz.json" with { type: "json" };

/**
 * The differential fuzz run's figures, for the docs only (web/content/docs/security/differential-fuzz.mdx and the
 * default-parameters page). They live apart from DOCS_FACTS because /ask imports DOCS_FACTS, and every value there
 * ships in that page's bundle. lib/docs/fact-text.ts merges them into ALL_FACTS; test/docs-facts.test.ts checks them
 * against docs/security/fuzz/results.json.
 */
const fact = <T>(value: T, source: string): Fact<T> => ({ value, source });

export const FUZZ_FACTS = {
  fuzz: fact(
    {
      intents: fuzz.totals.intents,
      decided: fuzz.totals.decided,
      disagree: fuzz.totals.disagree,
      abstain: fuzz.totals.abstain,
      errors: fuzz.totals.errors,
      contexts: fuzz.totals.contexts,
      seed: fuzz.seed,
      block: fuzz.fork.block,
      lo: fuzz.interval.lo,
      hi: fuzz.interval.hi,
      upper: fuzz.interval.upper,
      reasonsReached: fuzz.totals.reasonsReached.vault,
      /** Codes the oracle answered on a decided intent: with no disagreement, the codes both readings were compared on. */
      reasonsCompared: fuzz.totals.reasonsReached.oracle,
      reasonsOf: fuzz.totals.reasonsReached.of,
      date: fuzz.finishedAt.slice(0, 10),
      /** The confidence level, as the method states it ("two-sided 95%"). */
      level: Number(/two-sided (\d+)%/.exec(fuzz.interval.method)?.[1] ?? Number.NaN),
    },
    "docs/security/fuzz/results.json, which npm run docs:gen copies to web/content/generated/fuzz.json: the differential fuzz run of agent/scripts/fuzz.ts on a fork of Base, a dry-run at one block, not live traffic",
  ),
} as const;
