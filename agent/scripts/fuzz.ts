// npm run eval:fuzz -- <mode> [flags]: the differential fuzz (WOW plan T2). Two independent implementations of the
// vault's rules, the oracle (agent/src/proof/oracle.mjs) and the deployed MandateVault's own previewIntent, answer the
// same seeded intents on a local base-anvil fork of Base mainnet pinned to one block, and every answer where they
// differ is listed. Fork dry-run, not a live Decision: nothing is broadcast and no key is in this path.
//
// Modes:
//   run      --block B [--seed S] [--n N] [--kind full|pilot] [--contexts a,b] --anvil-bin <base-anvil>
//            builds every context, previews its share of the N intents, writes <out>/<kind answers file> and the results
//   repro    --block B [--seed S] --context C --case I --anvil-bin <base-anvil>
//            rebuilds one context and prints one intent, the oracle's answer and the vault's
//   summary  [--kind full|pilot]   rebuilds the results file from the answers file and classes.json (no network)
//   verify   checks every committed results file against its answers file (no network), as verify.mjs does
// Exit codes: 0 ok, 1 an unclassified disagreement or a verify mismatch, 2 refused to start.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Hex } from "viem";
import { MOCK_FEED_ARTIFACT, PUBLIC_FORK_RPC, FALLBACK_FORK_RPC, loadMockFeedCode, previewBatch } from "../src/proof/fork.js";
import {
  CONTEXTS,
  buildContext,
  lowerPriority,
  openFuzzFork,
  startFuzzAnvil,
  type BuiltContext,
  type ContextDef,
  type FuzzAnvil,
  type FuzzFork,
} from "../src/proof/fuzzFork.js";
import {
  FUZZ_SEED,
  buildResults,
  compare,
  encodeAnswers,
  generateIntents,
  intentJson,
  resultsText,
  sha256,
  shares,
  tally,
  type AnswersDoc,
  type Classes,
  type FuzzIntent,
  type VaultAnswer,
} from "../src/proof/fuzz.mjs";
import { expectReason } from "../src/proof/oracle.mjs";
import type { OnchainIntent } from "../src/types.js";

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = resolve(HERE, "..", "..");
export const DATA_DIR = join(REPO, "docs", "security", "fuzz");
export const FILES = {
  full: { answers: "answers.json", results: "results.json" },
  pilot: { answers: "pilot-answers.json", results: "pilot.json" },
} as const;
export const CLASSES_FILE = "classes.json";
/** UNKNOWN answers (an RPC failure, not a revert) are previewed again up to this many times. */
const RETRIES = 3;

export interface Flags {
  mode: "run" | "repro" | "summary" | "verify";
  block: number | null;
  seed: number;
  n: number;
  kind: "full" | "pilot";
  contexts: string[] | null;
  context: string | null;
  case: number | null;
  anvilBin: string | null;
  rpc: string;
  fallbackRpc: string;
  cachePath: string;
  out: string;
  mockFeed: string;
  anvilLog: string | null;
}

export class UsageError extends Error {}

export function parseFlags(argv: readonly string[], env: NodeJS.ProcessEnv = process.env): Flags {
  const [mode, ...rest] = argv;
  if (mode !== "run" && mode !== "repro" && mode !== "summary" && mode !== "verify") throw new UsageError(`unknown mode ${mode ?? "(none)"}; modes: run, repro, summary, verify`);
  const f: Flags = {
    mode,
    block: null,
    seed: FUZZ_SEED,
    n: 50_000,
    kind: "full",
    contexts: null,
    context: null,
    case: null,
    anvilBin: env.MAAT_ANVIL_BIN || null,
    // mainnet.base.org first: the fork evals fork publicnode, so the two runs never queue on one keyless RPC.
    rpc: FALLBACK_FORK_RPC,
    fallbackRpc: PUBLIC_FORK_RPC,
    cachePath: join(REPO, ".superpowers", "fuzz-runs", "anvil-cache"),
    out: DATA_DIR,
    mockFeed: MOCK_FEED_ARTIFACT,
    anvilLog: null,
  };
  const int = (name: string, v: string | undefined) => {
    if (v === undefined || !/^\d+$/.test(v)) throw new UsageError(`${name} needs a whole number`);
    return Number(v);
  };
  for (let i = 0; i < rest.length; i++) {
    const flag = rest[i];
    const v = rest[i + 1];
    const take = () => {
      i++;
      if (v === undefined) throw new UsageError(`${flag} needs a value`);
      return v;
    };
    switch (flag) {
      case "--block":
        f.block = int(flag, take());
        break;
      case "--seed":
        f.seed = int(flag, take());
        break;
      case "--n":
        f.n = int(flag, take());
        break;
      case "--kind": {
        const k = take();
        if (k !== "full" && k !== "pilot") throw new UsageError("--kind is full or pilot");
        f.kind = k;
        break;
      }
      case "--contexts":
        f.contexts = take().split(",").filter(Boolean);
        break;
      case "--context":
        f.context = take();
        break;
      case "--case":
        f.case = int(flag, take());
        break;
      case "--anvil-bin":
        f.anvilBin = take();
        break;
      case "--rpc":
        f.rpc = take();
        break;
      case "--fallback-rpc":
        f.fallbackRpc = take();
        break;
      case "--cache-path":
        f.cachePath = take();
        break;
      case "--out":
        f.out = resolve(take());
        break;
      case "--mock-feed":
        f.mockFeed = take();
        break;
      case "--anvil-log":
        f.anvilLog = take();
        break;
      default:
        throw new UsageError(`unknown flag ${flag}`);
    }
  }
  if ((f.mode === "run" || f.mode === "repro") && f.block === null) throw new UsageError(`${f.mode} needs --block`);
  if (f.mode === "repro" && (f.context === null || f.case === null)) throw new UsageError("repro needs --context and --case");
  if (f.n <= 0) throw new UsageError("--n must be at least 1");
  return f;
}

/** The command line a run records: the flags that decide the result, the anvil path left as a placeholder. */
export function commandOf(f: Flags): string {
  const parts = ["cd agent && npm ci && npm run eval:fuzz -- run", `--block ${f.block}`, `--seed ${f.seed}`, `--n ${f.n}`];
  if (f.kind !== "full") parts.push(`--kind ${f.kind}`);
  if (f.contexts) parts.push(`--contexts ${f.contexts.join(",")}`);
  parts.push("--anvil-bin <path to base-anvil v1.5.1>");
  return parts.join(" ");
}

function needsMockFeed(defs: readonly ContextDef[]): boolean {
  return defs.some((d) => d.steps.some((s) => s.op === "feeds"));
}

function contextDefs(f: Flags): ContextDef[] {
  const ids = f.mode === "repro" ? [f.context!] : f.contexts;
  if (!ids) return [...CONTEXTS];
  const unknown = ids.filter((id) => !CONTEXTS.some((c) => c.id === id));
  if (unknown.length > 0) throw new UsageError(`unknown context ${unknown.join(", ")}; contexts: ${CONTEXTS.map((c) => c.id).join(", ")}`);
  return CONTEXTS.filter((c) => ids.includes(c.id));
}

async function startFork(f: Flags, out: (s: string) => void): Promise<{ anvil: FuzzAnvil; fork: FuzzFork; version: string }> {
  if (!f.anvilBin) throw new UsageError("pass --anvil-bin <path to base-anvil v1.5.1> (or set MAAT_ANVIL_BIN): stock anvil cannot run the B20 precompiles");
  const version = execFileSync(f.anvilBin, ["--version"], { encoding: "utf8" }).split("\n")[0]!.trim();
  mkdirSync(f.cachePath, { recursive: true });
  out(`starting ${version} on port 8575, forking block ${f.block} of ${new URL(f.rpc).host}`);
  const anvil = await startFuzzAnvil({ bin: f.anvilBin, forkUrl: f.rpc, fallbackUrl: f.fallbackRpc, block: f.block!, cachePath: f.cachePath, ...(f.anvilLog ? { logFile: f.anvilLog } : {}) });
  try {
    const fork = await openFuzzFork(anvil);
    return { anvil, fork, version };
  } catch (e) {
    await anvil.stop();
    throw e;
  }
}

/** The vault's answers for `intents`, with every UNKNOWN (an RPC failure) asked again up to RETRIES times. */
async function previewAll(fork: FuzzFork, ctx: BuiltContext, intents: OnchainIntent[], counter: { retried: number }): Promise<VaultAnswer[]> {
  const answers = (await previewBatch(fork.anvil.url, fork.vault, ctx.executor, intents, ctx.block)) as VaultAnswer[];
  for (let round = 0; round < RETRIES; round++) {
    const again = answers.flatMap((a, k) => (a === "UNKNOWN" ? [k] : []));
    if (again.length === 0) break;
    counter.retried += again.length;
    const got = await previewBatch(fork.anvil.url, fork.vault, ctx.executor, again.map((k) => intents[k]!), ctx.block);
    again.forEach((k, j) => (answers[k] = got[j] as VaultAnswer));
  }
  return answers;
}

const asOnchain = (i: FuzzIntent): OnchainIntent => i;

function readJson<T>(file: string): T {
  return JSON.parse(readFileSync(file, "utf8")) as T;
}

function loadClasses(dir: string): Classes {
  const file = join(dir, CLASSES_FILE);
  return existsSync(file) ? readJson<Classes>(file) : {};
}

function harnessCommit(): string {
  try {
    return execFileSync("git", ["-C", REPO, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  } catch {
    return "unknown";
  }
}

async function modeRun(f: Flags, out: (s: string) => void): Promise<number> {
  const defs = contextDefs(f);
  const mockCode: Hex | undefined = needsMockFeed(defs) ? loadMockFeedCode(f.mockFeed) : undefined;
  const startedAt = new Date().toISOString();
  const t0 = Date.now();
  const { anvil, fork, version } = await startFork(f, out);
  out(`fork ready in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  try {
    // Preflight: build each context once, so a context that cannot be built (a refused setup trade) is known before
    // the intents are shared out. Every context that builds gets an equal share; the rest are listed as skipped.
    const ok: ContextDef[] = [];
    const skipped: { id: string; why: string }[] = [];
    for (const def of defs) {
      try {
        const t1 = Date.now();
        await buildContext(fork, def, mockCode, out);
        ok.push(def);
        out(`built ${def.id} in ${((Date.now() - t1) / 1000).toFixed(1)} s`);
      } catch (e) {
        skipped.push({ id: def.id, why: (e as Error).message.split("\n")[0]! });
        out(`skip ${def.id}: ${skipped.at(-1)!.why}`);
      }
    }
    if (ok.length === 0) throw new Error("no context could be built");
    const share = shares(f.n, ok.map((d) => d.id));
    const counter = { retried: 0 };
    const contexts: AnswersDoc["contexts"] = [];
    for (const def of ok) {
      const t0 = Date.now();
      const ctx = await buildContext(fork, def, mockCode);
      const generated = generateIntents(ctx.state, { seed: f.seed, context: def.id, count: share[def.id]! });
      const answers = await previewAll(fork, ctx, generated.map((g) => asOnchain(g.intent)), counter);
      const t = tally(compare(ctx.state, generated, answers));
      out(`${def.id}: ${t.intents} intents, agree ${t.agree}, disagree ${t.disagree}, abstain ${t.abstain}, errors ${t.errors} (block ${ctx.block}, ${((Date.now() - t0) / 1000).toFixed(1)} s)`);
      contexts.push({ id: def.id, label: def.label, at: def.at, block: ctx.block, timestamp: ctx.timestamp, setup: ctx.setup, stateJson: ctx.stateJson, stateSha256: sha256(ctx.stateJson), answers: encodeAnswers(answers) });
    }
    const doc: AnswersDoc = {
      v: 1,
      kind: f.kind,
      seed: f.seed,
      fork: { rpc: anvil.forkUrl, block: fork.forkBlock, timestamp: Number(fork.forkTimestamp), iso: new Date(Number(fork.forkTimestamp) * 1000).toISOString() },
      anvil: version,
      node: process.version,
      vault: fork.vault,
      executor: contexts.length > 0 ? JSON.parse(contexts[0]!.stateJson).executor : null,
      harnessCommit: harnessCommit(),
      command: commandOf(f),
      startedAt,
      finishedAt: new Date().toISOString(),
      retried: counter.retried,
      skipped,
      contexts,
    };
    mkdirSync(f.out, { recursive: true });
    writeFileSync(join(f.out, FILES[f.kind].answers), `${JSON.stringify(doc)}\n`);
    return writeResults(f, doc, out);
  } finally {
    await anvil.stop();
  }
}

function writeResults(f: Flags, doc: AnswersDoc, out: (s: string) => void): number {
  const results = buildResults(doc, loadClasses(f.out));
  writeFileSync(join(f.out, FILES[f.kind].results), resultsText(results));
  const t = results.totals;
  const iv = results.interval;
  out(
    `${f.kind}: ${t.intents} intents in ${t.contexts} contexts; decided ${t.decided}, agree ${t.agree}, disagree ${t.disagree}, abstain ${t.abstain}, errors ${t.errors}; ` +
      `rate ${iv.rate} (95% ${iv.lo} to ${iv.hi}; one-sided upper ${iv.upper}); vault reached ${t.reasonsReached.vault} of ${t.reasonsReached.of} reasons`,
  );
  for (const g of results.groups) out(`  ${g.count} x ${g.signature} [${g.class}]`);
  const open = results.groups.filter((g) => g.class === "unclassified");
  if (open.length > 0) {
    out(`${open.length} disagreement group(s) are unclassified: classify each in ${join(f.out, CLASSES_FILE)}, then run summary`);
    return 1;
  }
  return 0;
}

async function modeRepro(f: Flags, out: (s: string) => void): Promise<number> {
  const [def] = contextDefs(f);
  const mockCode = needsMockFeed([def!]) ? loadMockFeedCode(f.mockFeed) : undefined;
  const { anvil, fork } = await startFork(f, out);
  try {
    const ctx = await buildContext(fork, def!, mockCode);
    const [g] = generateIntents(ctx.state, { seed: f.seed, context: def!.id, count: f.case! + 1, start: f.case! });
    const [vault] = await previewBatch(fork.anvil.url, fork.vault, ctx.executor, [asOnchain(g!.intent)], ctx.block);
    const oracle = expectReason(ctx.state, g!.intent);
    out(JSON.stringify({ context: def!.id, case: f.case, block: ctx.block, tags: g!.tags, intent: intentJson(g!.intent), oracle, vault }, null, 2));
    out(oracle.reason === vault ? "agree" : oracle.reason === "ABSTAIN" ? "oracle abstains" : "DISAGREE");
    return 0;
  } finally {
    await anvil.stop();
  }
}

function modeSummary(f: Flags, out: (s: string) => void): number {
  const file = join(f.out, FILES[f.kind].answers);
  if (!existsSync(file)) throw new UsageError(`${file} is missing: run first`);
  return writeResults(f, readJson<AnswersDoc>(file), out);
}

/** Every committed results file rebuilt from its answers file and compared byte for byte; also run by verify.mjs. */
export function verifyDir(dir: string): { checked: string[]; mismatches: string[] } {
  const classes = loadClasses(dir);
  const checked: string[] = [];
  const mismatches: string[] = [];
  for (const kind of ["pilot", "full"] as const) {
    const a = join(dir, FILES[kind].answers);
    const r = join(dir, FILES[kind].results);
    if (!existsSync(a) && !existsSync(r)) continue;
    if (!existsSync(a) || !existsSync(r)) {
      mismatches.push(`${kind}: one of ${FILES[kind].answers} and ${FILES[kind].results} is missing`);
      continue;
    }
    const again = resultsText(buildResults(readJson<AnswersDoc>(a), classes));
    if (again !== readFileSync(r, "utf8").replace(/\r\n/g, "\n")) mismatches.push(`${kind}: ${FILES[kind].results} differs from the results rebuilt from ${FILES[kind].answers}`);
    checked.push(kind);
  }
  return { checked, mismatches };
}

function modeVerify(f: Flags, out: (s: string) => void): number {
  const { checked, mismatches } = verifyDir(f.out);
  for (const m of mismatches) out(`MISMATCH ${m}`);
  out(mismatches.length === 0 && checked.length > 0 ? `PASS: ${checked.join(", ")}` : "FAIL");
  return mismatches.length === 0 && checked.length > 0 ? 0 : 1;
}

export async function main(argv: readonly string[], out: (s: string) => void = (s) => console.log(s)): Promise<number> {
  let f: Flags;
  try {
    f = parseFlags(argv);
  } catch (e) {
    out((e as Error).message);
    return 2;
  }
  lowerPriority();
  try {
    if (f.mode === "run") return await modeRun(f, out);
    if (f.mode === "repro") return await modeRepro(f, out);
    if (f.mode === "summary") return modeSummary(f, out);
    return modeVerify(f, out);
  } catch (e) {
    out(e instanceof UsageError ? e.message : `error: ${(e as Error).stack ?? String(e)}`);
    return e instanceof UsageError ? 2 : 1;
  }
}

function invokedDirectly(): boolean {
  const entry = process.argv[1];
  return entry !== undefined && resolve(entry) === fileURLToPath(import.meta.url);
}

if (invokedDirectly()) process.exitCode = await main(process.argv.slice(2));
