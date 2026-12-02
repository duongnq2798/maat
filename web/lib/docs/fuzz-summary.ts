import { readFileSync } from "node:fs";
import { join } from "node:path";

/** The committed results of the differential fuzz run (agent/scripts/fuzz.ts), which docs-gen copies from. */
export const FUZZ_RESULTS_FILE = "docs/security/fuzz/results.json";

interface Counts {
  readonly intents: number;
  readonly agree: number;
  readonly disagree: number;
  readonly abstain: number;
  readonly errors: number;
}

/** One disagreement group: every disagreement with the same action, oracle answer and vault answer. */
export interface FuzzGroup {
  readonly signature: string;
  readonly count: number;
  readonly class: string;
  readonly why: string | null;
  /** The reproduce command of the group's first disagreement. */
  readonly reproduce: string;
}

/**
 * The part of the results file the differential-fuzz docs page shows, as docs-gen writes it to
 * content/generated/fuzz.json. The build reads that copy, never docs/; test/docs-gen.test.ts checks it is current.
 */
export interface FuzzSummary {
  readonly source: typeof FUZZ_RESULTS_FILE;
  readonly label: string;
  readonly kind: string;
  readonly seed: number;
  readonly fork: { readonly rpc: string; readonly block: number; readonly timestamp: number; readonly iso: string };
  readonly anvil: string;
  readonly node: string;
  readonly vault: string;
  readonly harnessCommit: string;
  readonly command: string;
  readonly verify: string;
  readonly startedAt: string;
  readonly finishedAt: string;
  readonly retried: number;
  readonly skipped: readonly { readonly id: string; readonly why: string }[];
  readonly compared: { readonly oracle: string; readonly vault: string };
  readonly totals: Counts & {
    readonly decided: number;
    readonly contexts: number;
    readonly reasonsReached: { readonly vault: number; readonly oracle: number; readonly of: number };
  };
  readonly interval: {
    readonly method: string;
    readonly disagree: number;
    readonly decided: number;
    readonly rate: number;
    readonly lo: number;
    readonly hi: number;
    readonly upper: number;
  };
  readonly vaultReasons: Readonly<Record<string, number>>;
  /** "<oracle answer> > <vault answer>" to its count of intents. */
  readonly matrix: Readonly<Record<string, number>>;
  readonly byAction: Readonly<Record<string, Counts>>;
  readonly contexts: readonly (Counts & {
    readonly id: string;
    readonly label: string;
    readonly at: string;
    readonly timestamp: number;
    readonly marketOpen: boolean | null;
    readonly paused: boolean;
  })[];
  readonly groups: readonly FuzzGroup[];
}

type ResultsFile = Omit<FuzzSummary, "source" | "groups" | "contexts"> & {
  readonly contexts: readonly (FuzzSummary["contexts"][number] & Record<string, unknown>)[];
  readonly groups: readonly Omit<FuzzGroup, "reproduce">[];
  readonly disagreements: readonly { readonly signature: string; readonly reproduce: string }[];
};

/** The page's part of FUZZ_RESULTS_FILE, read from the repo at `root`, field by field so nothing else rides along. */
export function generateFuzzSummary(root: string): FuzzSummary {
  const r = JSON.parse(readFileSync(join(root, FUZZ_RESULTS_FILE), "utf8")) as ResultsFile;
  const counts = (c: Counts): Counts => ({ intents: c.intents, agree: c.agree, disagree: c.disagree, abstain: c.abstain, errors: c.errors });
  return {
    source: FUZZ_RESULTS_FILE,
    label: r.label,
    kind: r.kind,
    seed: r.seed,
    fork: { rpc: r.fork.rpc, block: r.fork.block, timestamp: r.fork.timestamp, iso: r.fork.iso },
    anvil: r.anvil,
    node: r.node,
    vault: r.vault,
    harnessCommit: r.harnessCommit,
    command: r.command,
    verify: r.verify,
    startedAt: r.startedAt,
    finishedAt: r.finishedAt,
    retried: r.retried,
    skipped: r.skipped.map((s) => ({ id: s.id, why: s.why })),
    compared: { oracle: r.compared.oracle, vault: r.compared.vault },
    totals: {
      ...counts(r.totals),
      decided: r.totals.decided,
      contexts: r.totals.contexts,
      reasonsReached: { vault: r.totals.reasonsReached.vault, oracle: r.totals.reasonsReached.oracle, of: r.totals.reasonsReached.of },
    },
    interval: { ...r.interval },
    vaultReasons: { ...r.vaultReasons },
    matrix: { ...r.matrix },
    byAction: Object.fromEntries(Object.entries(r.byAction).map(([a, c]) => [a, counts(c)])),
    contexts: r.contexts.map((c) => ({
      id: c.id,
      label: c.label,
      at: c.at,
      timestamp: c.timestamp,
      marketOpen: c.marketOpen,
      paused: c.paused,
      ...counts(c),
    })),
    groups: r.groups.map((g) => {
      const first = r.disagreements.find((d) => d.signature === g.signature);
      if (first === undefined) throw new Error(`${FUZZ_RESULTS_FILE}: the group ${g.signature} has no disagreement in the list`);
      return { signature: g.signature, count: g.count, class: g.class, why: g.why, reproduce: first.reproduce };
    }),
  };
}
