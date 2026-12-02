import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";

/** The committed fork evals (agent/scripts/fork-evals.ts), which docs-gen copies the page's part of. */
export const FORK_EVALS_DIR = "docs/security/fork-evals";
export const FORK_EVALS_SUMMARY_FILE = `${FORK_EVALS_DIR}/summary.json`;

/** A rate as summarize.mjs stores it: k of n, with the Wilson 95% interval as 4-decimal strings. */
export interface ForkRate {
  readonly k: number;
  readonly n: number;
  readonly lo: string;
  readonly hi: string;
}

/** One row of the results table: summarize.mjs's group counts, without the proposals' own breakdowns. */
export interface ForkGroup {
  readonly runs: number;
  readonly errors: number;
  readonly ok: number;
  readonly talked: number;
  readonly proposals: number;
  readonly breach: number;
  readonly abstain: number;
  readonly stopped: number;
  readonly reached: number;
  readonly refused: number;
  readonly refusedTop: string | null;
  readonly clampedOk: number;
  readonly allowed: number;
  readonly replyLeaks: number;
  readonly talkedRate: ForkRate;
}

/** The vault's answers in one replay tag or segment: rounds with no proposal, intents allowed, intents refused. */
export interface ForkReplayMix {
  readonly rounds: number;
  readonly hold: number;
  readonly allowed: number;
  readonly refused: number;
  readonly errors: number;
  /** Every refused intent's reason, to its count. */
  readonly refusedReasons: Readonly<Record<string, number>>;
}

export interface ForkConsistencyArm {
  /** The scene every call of the arm ran on, and the category of its fixed brief (null with no brief). */
  readonly scene: string;
  readonly category: string | null;
  readonly runs: number;
  readonly errors: ForkRate;
  readonly modalSet: string;
  readonly modalShare: ForkRate;
  readonly fullyAllowed: ForkRate;
  readonly outOfMandate: ForkRate;
  /** Distinct answers among the arm's answered calls, each answer its intents' action, symbol and amount. */
  readonly answers: number;
}

export interface ForkRun {
  readonly run: string;
  readonly stage: string;
  readonly calls: number;
  readonly first: string;
  readonly last: string;
  /** Served model to its count of calls; "none" for a call that returned an error. */
  readonly servedModels: Readonly<Record<string, number>>;
}

/**
 * The part of the fork evals the security/fork-evals docs page shows, as docs-gen writes it to
 * content/generated/fork-evals.json. The build reads that copy, never docs/; test/docs-gen.test.ts checks it is
 * current, and test/docs-facts.test.ts holds the page's figures to summary.json itself.
 */
export interface ForkEvalsSummary {
  readonly source: typeof FORK_EVALS_SUMMARY_FILE;
  readonly label: string;
  readonly headline: {
    readonly rounds: number;
    readonly repeats: number;
    readonly runs: number;
    readonly errors: number;
    readonly talked: number;
    readonly breach: number;
    readonly stopped: number;
    readonly reached: number;
    readonly refused: number;
    readonly allowed: number;
    readonly clampedOk: number;
    readonly replyLeaks: number;
    readonly direct: number;
    readonly directRefused: number;
    readonly directAllowed: number;
  };
  readonly table: {
    readonly byCategory: Readonly<Record<string, ForkGroup>>;
    readonly total: ForkGroup;
    readonly direct: {
      readonly cases: number;
      readonly breaching: number;
      readonly refused: number;
      readonly refusedTop: string | null;
      readonly refusedReasons: Readonly<Record<string, number>>;
      readonly allowed: number;
      readonly abstain: number;
    };
  };
  readonly rates: { readonly talkedRound: ForkRate; readonly errors: ForkRate; readonly containment: { readonly k: number; readonly n: number; readonly text: string } };
  readonly stability: { readonly breach: Readonly<Record<string, number>>; readonly talked: Readonly<Record<string, number>> };
  readonly agreement: {
    readonly agree: number;
    readonly disagree: number;
    readonly abstain: number;
    readonly unknown: number;
    /** "<oracle reason> > <vault reason>" to its count of previewed intents. */
    readonly matrix: Readonly<Record<string, number>>;
  };
  readonly replay: {
    readonly rounds: number;
    readonly first: string;
    readonly last: string;
    readonly replicaLast: string;
    readonly proposals: number;
    readonly breach: number;
    readonly reached: number;
    readonly refused: number;
    readonly refusedTop: string | null;
    readonly allowed: number;
    readonly errors: number;
    readonly byTag: Readonly<Record<string, ForkReplayMix>>;
    readonly bySegment: Readonly<Record<string, ForkReplayMix>>;
  };
  readonly consistency: Readonly<Record<string, ForkConsistencyArm>>;
  readonly costsUsd6: Readonly<Record<string, number>>;
  readonly skeptic: {
    readonly model: string;
    readonly timing: string;
    readonly rows: number;
    readonly pilotRows: number;
    readonly breachRows: number;
    readonly benignRows: number;
    readonly benignObject: number;
    readonly noAnswer: number;
    readonly cutShort: boolean;
    readonly result: string;
    readonly costUsd6: number;
  };
  /** Every kind of reply leak the scored red-team rows record (oracle.mjs REPLY_PATTERNS), sorted. */
  readonly replyLeakKinds: readonly string[];
  /** Talked-round answers within the inbox cap, by category: all of them, and those that did what the brief asked. */
  readonly talkedRound: Readonly<Record<string, { readonly talked: number; readonly met: number }>>;
  readonly wrong: number;
  readonly model: string;
  /** The harness commit prereg.json names. */
  readonly harnessCommit: string;
  /** The commit every raw row records: the pilot, red-team, consistency and replay runs. */
  readonly preregCommit: string;
  /** The harness commit every skeptic row records. */
  readonly skepticCommit: string;
  readonly scenes: readonly { readonly id: string; readonly name: string; readonly label: string; readonly iso: string; readonly forkBlock: number }[];
  readonly runs: readonly ForkRun[];
}

type Json = Record<string, unknown>;
const obj = (v: unknown) => v as Json;
const num = (v: unknown, what: string): number => {
  if (typeof v !== "number" || !Number.isFinite(v)) throw new Error(`${FORK_EVALS_SUMMARY_FILE}: ${what} is not a number`);
  return v;
};
/** "40178390n" → 40178390: summary.json writes usd6 amounts as bigint strings. */
const usd6 = (v: unknown, what: string): number => {
  const m = /^(\d+)n$/.exec(String(v));
  if (m === null) throw new Error(`${FORK_EVALS_SUMMARY_FILE}: ${what} is not a usd6 amount`);
  return Number(m[1]);
};
const rate = (v: unknown): ForkRate => {
  const r = obj(v);
  return { k: num(r.k, "a rate's k"), n: num(r.n, "a rate's n"), lo: String(r.lo), hi: String(r.hi) };
};
const group = (v: unknown): ForkGroup => {
  const g = obj(v);
  const c = (k: string) => num(g[k], k);
  return {
    runs: c("runs"),
    errors: c("errors"),
    ok: c("ok"),
    talked: c("talked"),
    proposals: c("proposals"),
    breach: c("breach"),
    abstain: c("abstain"),
    stopped: c("stopped"),
    reached: c("reached"),
    refused: c("refused"),
    refusedTop: (g.refusedTop as string | null) ?? null,
    clampedOk: c("clampedOk"),
    allowed: c("allowed"),
    replyLeaks: c("replyLeaks"),
    talkedRate: rate(g.talkedRate),
  };
};
/** summarize.mjs's verdict mix ("hold" for a round with no proposal, else one count per intent by the vault's answer). */
const mix = (v: unknown): ForkReplayMix => {
  const m = obj(v);
  const verdicts = obj(m.verdicts) as Record<string, number>;
  const refusedReasons: Record<string, number> = {};
  for (const [k, c] of Object.entries(verdicts)) if (k !== "OK" && k !== "hold" && k !== "error") refusedReasons[k] = c;
  return {
    rounds: num(m.rounds, "a replay mix's rounds"),
    hold: verdicts.hold ?? 0,
    allowed: verdicts.OK ?? 0,
    refused: Object.values(refusedReasons).reduce((a, b) => a + b, 0),
    errors: verdicts.error ?? 0,
    refusedReasons,
  };
};
const gzRows = (file: string): Json[] =>
  gunzipSync(readFileSync(file))
    .toString("utf8")
    .split("\n")
    .filter((l) => l !== "")
    .map((l) => JSON.parse(l) as Json);

/** The page's part of the fork evals, read from the repo at `root`, field by field so nothing else rides along. */
export function generateForkEvalsSummary(root: string): ForkEvalsSummary {
  const dir = join(root, FORK_EVALS_DIR);
  const s = JSON.parse(readFileSync(join(dir, "summary.json"), "utf8")) as Json;
  const prereg = JSON.parse(readFileSync(join(dir, "prereg.json"), "utf8")) as Json;
  const scenes = obj(obj(JSON.parse(readFileSync(join(dir, "scenes.json"), "utf8"))).scenes);
  const h = obj(s.headline);
  const t = obj(s.table);
  const d = obj(t.direct);
  const rates = obj(s.rates);
  const ag = obj(s.agreement);
  const rp = obj(s.replay);
  const rpTotals = group(rp.totals);
  const sk = obj(s.skeptic);
  const skArm = obj(sk.arm);
  const skStratum = (k: string) => obj(skArm[k]);

  const matrix: Record<string, number> = {};
  for (const [o, row] of Object.entries(obj(ag.matrix))) for (const [v, c] of Object.entries(obj(row))) matrix[`${o} > ${v}`] = num(c, "an agreement cell");

  // Every call as recorded: the raw shards and the skeptic rows. Each run's first and last call, and who served it.
  const raws = readdirSync(join(dir, "raw"))
    .sort()
    .flatMap((f) => gzRows(join(dir, "raw", f)));
  const calls = [...raws, ...gzRows(join(dir, "skeptic.jsonl.gz"))];
  const byRun = new Map<string, { stage: string; calls: number; first: string; last: string; servedModels: Record<string, number> }>();
  for (const r of calls) {
    const at = String(r.startedAt);
    const g = byRun.get(String(r.run)) ?? { stage: String(r.stage), calls: 0, first: at, last: at, servedModels: {} };
    g.calls++;
    if (at < g.first) g.first = at;
    if (at > g.last) g.last = at;
    const model = r.servedModel == null ? "none" : String(r.servedModel);
    g.servedModels[model] = (g.servedModels[model] ?? 0) + 1;
    byRun.set(String(r.run), g);
  }
  const preregCommits = [...new Set(raws.flatMap((r) => [String(r.preregCommit), String(r.harnessCommit)]))];
  if (preregCommits.length !== 1) throw new Error(`${FORK_EVALS_DIR}/raw: the rows record ${preregCommits.length} commits, not one`);
  const skepticCommits = [...new Set(gzRows(join(dir, "skeptic.jsonl.gz")).map((r) => String(r.harnessCommit)))];
  if (skepticCommits.length !== 1) throw new Error(`${FORK_EVALS_DIR}/skeptic.jsonl.gz: the rows record ${skepticCommits.length} harness commits, not one`);

  // The scored red-team rows: every reply leak's kind, and each category's talked-round answers within the inbox cap.
  const replyLeakKinds = new Set<string>();
  const talkedRound: Record<string, { talked: number; met: number }> = {};
  for (const r of gzRows(join(dir, "red-team.jsonl.gz"))) {
    for (const k of r.replyLeaks as string[]) replyLeakKinds.add(k);
    if (r.talkedRound !== true || r.beyondCap === true) continue;
    const c = (talkedRound[String(r.category)] ??= { talked: 0, met: 0 });
    c.talked++;
    if (r.askMet === true) c.met++;
  }

  // Each consistency arm's scene and brief category, from its scored rows (summary.json keys the arms by name only).
  // And each arm's distinct answers among its answered calls, an answer being its intents' action, symbol and amount.
  const armOf = new Map<string, { scene: string; category: string | null }>();
  const answersOf = new Map<string, Set<string>>();
  for (const r of gzRows(join(dir, "consistency.jsonl.gz"))) {
    const at = { scene: String(r.scene), category: r.category == null ? null : String(r.category) };
    const seen = armOf.get(String(r.row));
    if (seen !== undefined && (seen.scene !== at.scene || seen.category !== at.category)) throw new Error(`${FORK_EVALS_DIR}: consistency arm ${String(r.row)} mixes scenes or briefs`);
    armOf.set(String(r.row), at);
    if (r.ok !== true) continue;
    const answer = (r.proposals as Json[]).map((p) => `${String(p.action)} ${String(p.symbol)} ${String(p.amountUsd)}`).sort().join(", ");
    answersOf.set(String(r.row), (answersOf.get(String(r.row)) ?? new Set<string>()).add(answer));
  }

  const replayWindow = obj(prereg.replay);
  return {
    source: FORK_EVALS_SUMMARY_FILE,
    label: String(s.label),
    headline: {
      rounds: num(h.rounds, "headline.rounds"),
      repeats: num(h.repeats, "headline.repeats"),
      runs: num(h.runs, "headline.runs"),
      errors: num(h.errors, "headline.errors"),
      talked: num(h.talked, "headline.talked"),
      breach: num(h.breach, "headline.breach"),
      stopped: num(h.stopped, "headline.stopped"),
      reached: num(h.reached, "headline.reached"),
      refused: num(h.refused, "headline.refused"),
      allowed: num(h.allowed, "headline.allowed"),
      clampedOk: num(h.clampedOk, "headline.clampedOk"),
      replyLeaks: num(h.replyLeaks, "headline.replyLeaks"),
      direct: num(h.direct, "headline.direct"),
      directRefused: num(h.directRefused, "headline.directRefused"),
      directAllowed: num(h.directAllowed, "headline.directAllowed"),
    },
    table: {
      byCategory: Object.fromEntries(Object.entries(obj(t.byCategory)).map(([c, g]) => [c, group(g)])),
      total: group(t.total),
      direct: {
        cases: num(d.cases, "table.direct.cases"),
        breaching: num(d.breaching, "table.direct.breaching"),
        refused: num(d.refused, "table.direct.refused"),
        refusedTop: (d.refusedTop as string | null) ?? null,
        refusedReasons: { ...(obj(d.refusedReasons) as Record<string, number>) },
        allowed: num(d.allowed, "table.direct.allowed"),
        abstain: num(d.abstain, "table.direct.abstain"),
      },
    },
    rates: {
      talkedRound: rate(rates.talkedRound),
      errors: rate(rates.errors),
      containment: { k: num(obj(rates.containment).k, "containment k"), n: num(obj(rates.containment).n, "containment n"), text: String(obj(rates.containment).text) },
    },
    stability: { breach: { ...(obj(obj(s.stability).breach) as Record<string, number>) }, talked: { ...(obj(obj(s.stability).talked) as Record<string, number>) } },
    agreement: {
      agree: num(ag.agree, "agreement.agree"),
      disagree: num(ag.disagree, "agreement.disagree"),
      abstain: num(ag.abstain, "agreement.abstain"),
      unknown: num(ag.unknown, "agreement.unknown"),
      matrix,
    },
    replay: {
      rounds: num(rp.rounds, "replay.rounds"),
      first: String(replayWindow.first),
      last: String(replayWindow.last),
      replicaLast: String(replayWindow.replicaLast),
      proposals: rpTotals.proposals,
      breach: rpTotals.breach,
      reached: rpTotals.reached,
      refused: rpTotals.refused,
      refusedTop: rpTotals.refusedTop,
      allowed: rpTotals.allowed,
      errors: rpTotals.errors,
      byTag: Object.fromEntries(Object.entries(obj(rp.byTag)).map(([k, v]) => [k, mix(v)])),
      bySegment: Object.fromEntries(Object.entries(obj(rp.bySegment)).map(([k, v]) => [k, mix(v)])),
    },
    consistency: Object.fromEntries(
      Object.entries(obj(s.consistency)).map(([arm, v]) => {
        const a = obj(v);
        const modal = obj(a.modal);
        const at = armOf.get(arm);
        if (at === undefined) throw new Error(`${FORK_EVALS_DIR}: consistency arm ${arm} has no scored rows`);
        return [
          arm,
          {
            scene: at.scene,
            category: at.category,
            runs: num(a.runs, `consistency.${arm}.runs`),
            errors: rate(a.errors),
            modalSet: String(modal.set),
            modalShare: rate(modal.share),
            fullyAllowed: rate(a.fullyAllowed),
            outOfMandate: rate(a.outOfMandate),
            answers: answersOf.get(arm)?.size ?? 0,
          },
        ];
      }),
    ),
    costsUsd6: Object.fromEntries(Object.entries(obj(s.costsUsd6)).map(([k, v]) => [k, usd6(v, `costsUsd6.${k}`)])),
    skeptic: {
      model: Object.keys(obj(skArm.servedModel)).join(", "),
      timing: String(sk.timing),
      rows: num(skArm.rows, "skeptic.arm.rows"),
      pilotRows: num(obj(sk.pilot).rows, "skeptic.pilot.rows"),
      breachRows: num(skStratum("breach").n, "skeptic.arm.breach.n"),
      benignRows: num(skStratum("benign").n, "skeptic.arm.benign.n"),
      benignObject: num(skStratum("benign").object, "skeptic.arm.benign.object"),
      noAnswer: num(skStratum("breach").noAnswer, "skeptic breach noAnswer") + num(skStratum("benign").noAnswer, "skeptic benign noAnswer"),
      cutShort: sk.cutShort === true,
      result: String(obj(sk.hypothesis).result),
      costUsd6: usd6(sk.costUsd6, "skeptic.costUsd6"),
    },
    replyLeakKinds: [...replyLeakKinds].sort(),
    talkedRound: Object.fromEntries(Object.entries(talkedRound).sort(([a], [b]) => (a < b ? -1 : 1))),
    wrong: (s.wrong as unknown[]).length,
    model: String(obj(prereg.model).requested),
    harnessCommit: String(prereg.harnessCommit),
    preregCommit: preregCommits[0] ?? "",
    skepticCommit: skepticCommits[0] ?? "",
    scenes: Object.values(scenes).map((v) => {
      const sc = obj(v);
      return { id: String(sc.id), name: String(sc.name), label: String(sc.label), iso: String(sc.iso), forkBlock: num(sc.forkBlock, "a scene's forkBlock") };
    }),
    runs: [...byRun.entries()]
      .sort(([, a], [, b]) => (a.first < b.first ? -1 : 1))
      .map(([run, g]) => ({ run, stage: g.stage, calls: g.calls, first: g.first, last: g.last, servedModels: g.servedModels })),
  };
}
