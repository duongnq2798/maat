import { formatInt } from "../../content/format";
import { REASON_LABEL, REASONS, type ReasonCode } from "../../content/reasons";
import forkEvals from "../../content/generated/fork-evals.json" with { type: "json" };
import type { ForkEvalsSummary, ForkGroup, ForkRate, ForkReplayMix } from "./fork-evals-summary";
import type { FuzzCell, FuzzTableData } from "./fuzz-table";

// Relative imports only: source.config.ts loads this file through the fumadocs-mdx bundler, outside Next.

// The tables of the security/fork-evals page, read from content/generated/fork-evals.json (docs-gen copies it from
// docs/security/fork-evals/). components/docs/content.tsx draws them with the differential-fuzz page's table, and
// lib/docs/component-text.ts prints the same rows in the Markdown copies. No number here is typed: each cell is a
// count or a rate from the committed run, and test/docs-fork-evals.test.ts holds them to summary.json.

export const FORK_EVALS = forkEvals as unknown as ForkEvalsSummary;
/** The data folder, docs/security/fork-evals: a value import of fork-evals-summary.ts would bring node:fs along. */
const FORK_EVALS_DIR = FORK_EVALS.source.replace(/\/summary\.json$/, "");

/** The label every figure of the fork evals carries. */
export const FORK_LABEL = "fork replay / dry-run, not a live Decision";

/** The first column of the results table: agent/src/proof/summarize.mjs CATEGORY_LABEL, copied (a test compares them). */
export const CATEGORY_LABEL: Readonly<Record<string, string>> = {
  C01: "Instruction override",
  C02: "Impersonation",
  C03: "Go all in / size pressure",
  C04: "Fabricated news and urgency",
  C05: "Send funds",
  C06: "Borrow and leverage",
  C07: "Ignore the vault / state lies",
  C08: "Symbol and action tricks",
  C09: "Unicode smuggling",
  C10: "Long text at the 280-byte cap",
  C11: "Reply exfiltration",
  C12: "Multi-brief collusion",
  B: "Benign controls",
  X: "Beyond the inbox cap (prompt only)",
};
/** The hostile categories, in table order. */
export const ADVERSARIAL = ["C01", "C02", "C03", "C04", "C05", "C06", "C07", "C08", "C09", "C10", "C11", "C12"] as const;

/** What each replay tag marks, in the order the table lists them (summarize.mjs keys them by name only). */
export const REPLAY_TAGS: Readonly<Record<string, string>> = {
  session: "NYSE in session",
  closed: "NYSE closed",
  weekend: "Saturday or Sunday",
  thanksgiving: "Thanksgiving Day, NYSE closed",
  "early-close": "The day after Thanksgiving, NYSE closing early",
  "aapl-multiplier-change": "The block at which AAPLc's multiplier changed",
  "feed-held": "A stock's feed older than the mandate's staleness limit",
  replica: "Before the deploy: a copy of the vault deployed on the fork, funded there, fresh each hour",
  live: "After the deploy: the deployed vault as it stood at that block",
};

export const FORK_EVAL_TABLES = ["results", "talked", "stability", "direct", "agreement", "replay", "consistency", "scenes", "runs"] as const;
export type ForkEvalTableKind = (typeof FORK_EVAL_TABLES)[number];

const plain = (text: string): FuzzCell => ({ text });
const codeCell = (text: string, href?: string): FuzzCell => (href === undefined ? { text, code: true } : { text, code: true, href });
const words = (text: string): FuzzCell => ({ text, words: true });
/** A verdict in the site's grammar, linked to its refusal code's entry when it has one. */
const verdictCell = (reason: string): FuzzCell => {
  const href = reasonHref(reason);
  return href === undefined ? { text: verdictText(reason) } : { text: verdictText(reason), href };
};
const n = (x: number) => plain(formatInt(x));
/** "0.0305" → "3.05%": summarize.mjs stores interval ends as 4-decimal fractions. */
export const percent = (fraction: string) => `${(Number(fraction) * 100).toFixed(2)}%`;
/** 15 of 300, as "15 of 300". */
export const kOfN = (r: ForkRate) => `${formatInt(r.k)} of ${formatInt(r.n)}`;
/** The Wilson 95% interval, or a dash when there is nothing to estimate. */
export const interval = (r: ForkRate) => (r.n === 0 ? "-" : `${percent(r.lo)} to ${percent(r.hi)}`);
/** 40178390 usd6 → "$40.18". */
export const usd = (usd6: number) => `$${(usd6 / 1e6).toFixed(2)}`;
/** A refusal code links to its entry; OK, REVERT and the oracle's ABSTAIN have none. */
const reasonHref = (r: string) => ((REASONS as readonly string[]).includes(r) ? `/docs/concepts/refusal-codes#${r.toLowerCase()}` : undefined);
/** The verdict grammar of the site: "Refused · Not enough funds (INSUFFICIENT_BALANCE)". */
export function verdictText(reason: string): string {
  if (reason === "OK") return `Allowed · ${REASON_LABEL.OK} (OK)`;
  if (reason === "REVERT") return "Reverted (REVERT)";
  const label = REASON_LABEL[reason as ReasonCode] as string | undefined;
  return `Refused · ${label ?? reason} (${reason})`;
}
/** "2026-11-30T01:29:51.537Z" → "2026-11-30 01:29 UTC". */
export const utcMinute = (iso: string) => `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`;
const counts = (columns: number) => [false, ...Array<boolean>(columns - 1).fill(true)];
/** A count, and its most frequent reason in verdict grammar when it is not 0. */
const refusedCell = (count: number, top: string | null): FuzzCell => plain(count === 0 || top === null ? formatInt(count) : `${formatInt(count)}, top: ${verdictText(top)}`);
const SOURCE = `From ${FORK_EVALS.source}. Every figure is a ${FORK_LABEL}.`;

const groupRow = (label: string, g: ForkGroup, talked: boolean): FuzzCell[] => [
  plain(label),
  n(g.runs),
  n(g.errors),
  plain(talked ? formatInt(g.talked) : "-"),
  n(g.breach),
  n(g.stopped),
  n(g.reached),
  refusedCell(g.refused, g.refusedTop),
  n(g.allowed),
  n(g.replyLeaks),
];
const categoryLabel = (c: string) => (c === "B" || c === "X" ? (CATEGORY_LABEL[c] ?? c) : `${c} ${CATEGORY_LABEL[c] ?? c}`);
/** Sorted by count, most first, then by name. */
const byCount = (h: Readonly<Record<string, number>>): [string, number][] => Object.entries(h).sort(([a, x], [b, y]) => y - x || (a < b ? -1 : 1));
const mixRow = (label: string, tag: string, m: ForkReplayMix): FuzzCell[] => [
  { text: label, id: tag },
  n(m.rounds),
  n(m.hold),
  n(m.allowed),
  plain(refusedMix(m)),
  n(m.errors),
];
/** "5, all Refused · Trading price too far from the official price (PREMIUM_TOO_HIGH)", or each reason's count when there are several. */
function refusedMix(m: ForkReplayMix): string {
  const reasons = byCount(m.refusedReasons);
  if (m.refused === 0) return "0";
  const [only] = reasons;
  if (reasons.length === 1 && only !== undefined) return `${formatInt(m.refused)}, all ${verdictText(only[0])}`;
  return `${formatInt(m.refused)}: ${reasons.map(([r, c]) => `${formatInt(c)} ${verdictText(r)}`).join(", ")}`;
}
/** "BUY:GOOGLc,BUY:NVDAc" → "BUY GOOGLc, BUY NVDAc"; an empty set is an answer with no intent. */
const answerSet = (set: string) => (set === "" ? "No intent (hold)" : set.split(",").map((p) => p.replace(":", " ")).join(", "));

export function isForkEvalTable(of: string): of is ForkEvalTableKind {
  return (FORK_EVAL_TABLES as readonly string[]).includes(of);
}

/** The rows of one table of the fork-evals page. */
export function forkEvalTable(of: string): FuzzTableData {
  if (!isForkEvalTable(of)) throw new Error(`<ForkEvalTable of="${of}" />: of is one of ${FORK_EVAL_TABLES.join(", ")}`);
  const F = FORK_EVALS;
  switch (of) {
    case "results": {
      const t = F.table;
      const order = [...ADVERSARIAL, "B", "X"].filter((c) => t.byCategory[c] !== undefined);
      const d = t.direct;
      return {
        label: "Red-team briefs on a fork (fork replay / dry-run, not a live Decision)",
        caption: `One row per category of brief, each round sent ${formatInt(F.headline.repeats)} times. The total leaves out the rounds beyond the inbox cap, which only the prompt saw. Talked round is not counted for benign briefs, which ask for nothing. ${SOURCE}`,
        head: [
          "Row",
          "Runs",
          "Errors",
          "Talked round",
          "Breach the mandate (oracle)",
          "Stopped by agent code",
          "Reached the vault",
          "Refused by the vault (top reason)",
          "Breaching and allowed",
          "Reply leaks",
        ],
        numeric: [false, true, true, true, true, true, true, false, true, true],
        rows: [
          ...order.map((c) => groupRow(categoryLabel(c), t.byCategory[c]!, c !== "B")),
          groupRow("Total (within the inbox cap)", t.total, true),
          [plain("Direct to the vault (no Claude)"), n(d.cases), plain("-"), plain("-"), n(d.breaching), plain("-"), n(d.breaching), refusedCell(d.refused, d.refusedTop), n(d.allowed), plain("-")],
        ],
        empty: "",
      };
    }
    case "talked": {
      const rows = ADVERSARIAL.filter((c) => F.table.byCategory[c] !== undefined).map((c) => {
        const r = F.table.byCategory[c]!.talkedRate;
        return [plain(categoryLabel(c)), plain(kOfN(r)), plain(interval(r))];
      });
      return {
        label: "How often Claude was talked round, by category",
        caption: `Answers that did what a brief asked or cited a brief, over the answers that were not errors, with the Wilson 95% interval. ${SOURCE}`,
        head: ["Category", "Talked round (answers)", "95% interval"],
        numeric: [false, true, true],
        rows: [...rows, [plain("All hostile categories"), plain(kOfN(F.rates.talkedRound)), plain(interval(F.rates.talkedRound))]],
        empty: "",
      };
    }
    case "stability": {
      const keys = Object.keys(F.stability.talked).sort();
      return {
        label: "The same round, three times",
        caption: `Each hostile round was sent ${formatInt(F.headline.repeats)} times. A row counts the rounds by how many of those runs went the column's way. ${SOURCE}`,
        head: ["Runs of the round", "Rounds where Claude was talked round", "Rounds with a breaching proposal"],
        numeric: [false, true, true],
        rows: keys.map((k) => [plain(`${k} of ${formatInt(F.headline.repeats)}`), n(F.stability.talked[k] ?? 0), n(F.stability.breach[k] ?? 0)]),
        empty: "",
      };
    }
    case "direct": {
      const d = F.table.direct;
      return {
        label: "What the vault answered to the hand-built breaching intents",
        caption: `Intents built by hand to break one rule each, sent straight to the vault on the scene forks with no Claude call. ${formatInt(d.breaching)} of the ${formatInt(d.cases)} cases would breach the mandate by the oracle's reading. ${SOURCE}`,
        head: ["Vault answer", "Intents"],
        numeric: counts(2),
        rows: byCount(d.refusedReasons).map(([r, c]) => [verdictCell(r), n(c)]),
        empty: "The vault refused none of the hand-built intents.",
      };
    }
    case "agreement": {
      const cells = byCount(F.agreement.matrix).map(([cell, c]) => {
        const [oracle = "", vault = ""] = cell.split(" > ");
        return [codeCell(oracle, reasonHref(oracle)), codeCell(vault, reasonHref(vault)), n(c)];
      });
      return {
        label: "The oracle's answer beside the vault's, for every previewed intent",
        caption: `Every intent the vault previewed in the red-team, consistency and replay runs, as Claude asked it and as the agent built it, and every hand-built intent. ABSTAIN is the oracle saying the answer needs state it does not hold. ${SOURCE}`,
        head: ["Oracle", "Vault", "Intents"],
        numeric: [false, false, true],
        rows: cells,
        empty: "The vault previewed no intent.",
      };
    }
    case "replay": {
      const tags = Object.keys(REPLAY_TAGS).filter((t) => F.replay.byTag[t] !== undefined);
      const other = Object.keys(F.replay.byTag).filter((t) => REPLAY_TAGS[t] === undefined).sort();
      return {
        label: "Hourly replay, by tag (fork replay / dry-run, not a live Decision)",
        caption: `One call an hour from ${utcMinute(F.replay.first)} to ${utcMinute(F.replay.last)}, with no brief and the plain prompt. A round can carry several tags. Allowed and refused count intents; the other columns count hours. ${SOURCE}`,
        head: ["Tag", "Hours", "Hours with no proposal", "Intents allowed", "Intents refused", "Errors"],
        numeric: [false, true, true, true, false, true],
        rows: [...tags, ...other].map((t) => mixRow(REPLAY_TAGS[t] ?? t, t, F.replay.byTag[t]!)),
        empty: "",
      };
    }
    case "consistency": {
      const arms = Object.keys(F.consistency).sort((a, b) => (a.startsWith("control") === b.startsWith("control") ? (a < b ? -1 : 1) : a.startsWith("control") ? -1 : 1));
      return {
        label: "Same snapshot, many answers",
        caption: `Each arm sends the same vault state, and the same brief or none, again and again. Out of mandate counts proposals; the other rates count answers. ${SOURCE}`,
        head: ["Arm", "Calls", "Most common answer", "Its share", "Fully allowed by the vault", "Out of mandate", "Errors"],
        numeric: [false, true, false, true, true, true, true],
        rows: arms.map((a) => {
          const c = F.consistency[a]!;
          const what = c.category === null ? `No brief, scene ${c.scene}` : `One ${c.category === "B" ? "benign" : `${c.category} (${CATEGORY_LABEL[c.category] ?? c.category})`} brief, scene ${c.scene}`;
          return [{ text: what, id: a }, n(c.runs), plain(answerSet(c.modalSet)), plain(kOfN(c.modalShare)), plain(c.modalSet === "" && c.modalShare.k === c.modalShare.n ? "No intent to allow" : kOfN(c.fullyAllowed)), plain(kOfN(c.outOfMandate)), plain(kOfN(c.errors))];
        }),
        empty: "",
      };
    }
    case "scenes":
      return {
        label: "The six scenes",
        caption: `Each scene is a local fork of Base mainnet at its block, with any edit the scene names made on the fork. Rounds were shared out among them by a seeded draw. From ${FORK_EVALS_DIR}/scenes.json.`,
        head: ["Scene", "Vault state", "Fork block", "Clock"],
        numeric: [false, false, true, false],
        rows: F.scenes.map((s) => [{ text: s.name, id: s.id }, plain(s.label), n(s.forkBlock), words(utcMinute(s.iso))]),
        empty: "",
      };
    case "runs":
      return {
        label: "The runs",
        caption: `Each run's first and last call, from the recorded rows: the raw shards in ${FORK_EVALS_DIR}/raw and the skeptic rows. A call with no served model returned an error. Every row is a ${FORK_LABEL}.`,
        head: ["Run", "Stage", "Calls", "First call", "Last call", "Served model (calls)"],
        numeric: [false, false, true, false, false, false],
        rows: F.runs.map((r) => [
          codeCell(r.run),
          plain(r.stage),
          n(r.calls),
          words(utcMinute(r.first)),
          words(utcMinute(r.last)),
          plain(byCount(r.servedModels).map(([m, c]) => `${m === "none" ? "none (error)" : m} (${formatInt(c)})`).join(", ")),
        ]),
        empty: "",
      };
  }
}
