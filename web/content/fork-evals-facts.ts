import type { ForkEvalsSummary } from "../lib/docs/fork-evals-summary";
import type { Fact } from "./facts";
import forkEvals from "./generated/fork-evals.json" with { type: "json" };

/**
 * The fork evals' figures, for the docs only (web/content/docs/security/fork-evals.mdx and the pages that cite it). They
 * live apart from DOCS_FACTS because /ask imports DOCS_FACTS, and every value there ships in that page's bundle.
 * lib/docs/fact-text.ts merges them into ALL_FACTS; test/docs-facts.test.ts checks them against
 * docs/security/fork-evals/summary.json and the run rows.
 */
const fact = <T>(value: T, source: string): Fact<T> => ({ value, source });

export const FORK_EVALS_FACTS = {
  forkEvals: fact(
    forkEvals as unknown as ForkEvalsSummary,
    "docs/security/fork-evals/summary.json, scenes.json, prereg.json and the run rows, which npm run docs:gen copies to web/content/generated/fork-evals.json: the fork evals of agent/scripts/fork-evals.ts, fork replay / dry-run, not a live Decision",
  ),
} as const;
