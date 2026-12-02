import { ACTIONS } from "../../content/decisions";
import { formatInt } from "../../content/format";
import { REASONS } from "../../content/reasons";
import fuzz from "../../content/generated/fuzz.json" with { type: "json" };
import type { FuzzSummary } from "./fuzz-summary";

// Relative imports only: source.config.ts loads this file through the fumadocs-mdx bundler, outside Next.

// The tables of the differential-fuzz page, read from content/generated/fuzz.json (docs-gen copies it from
// docs/security/fuzz/results.json). components/docs/content.tsx draws them; lib/docs/component-text.ts prints the
// same rows in the Markdown copies. No number here is typed: each cell is a count from the committed run.

export const FUZZ: FuzzSummary = fuzz as FuzzSummary;

export const FUZZ_TABLES = ["run", "contexts", "actions", "reasons", "abstains", "groups"] as const;
export type FuzzTableKind = (typeof FUZZ_TABLES)[number];

/** A cell: plain text, or code (an id, a reason, a command), optionally a link. */
export interface FuzzCell {
  readonly text: string;
  readonly code?: boolean;
  readonly href?: string;
  /** Long code (a command, a hash, an address) that may break anywhere; other code never breaks. */
  readonly wrap?: boolean;
  /** An id shown in code under the text, as the vault state's id under its description. */
  readonly id?: string;
  /** Plain text that breaks only at its spaces, so a date such as 2026-12-01 never splits at a hyphen. */
  readonly words?: boolean;
  /** A short second line in plain text, kept on one line under the cell's text (a vault state's New York time). */
  readonly sub?: string;
}

export interface FuzzTableData {
  readonly label: string;
  readonly caption: string;
  readonly head: readonly string[];
  readonly rows: readonly (readonly FuzzCell[])[];
  /** Which columns hold counts: drawn right-aligned in tabular figures. */
  readonly numeric: readonly boolean[];
  /** What the page shows in place of a table with no rows. */
  readonly empty: string;
}

const plain = (text: string): FuzzCell => ({ text });
const codeCell = (text: string, href?: string): FuzzCell => (href === undefined ? { text, code: true } : { text, code: true, href });
const longCode = (text: string): FuzzCell => ({ text, code: true, wrap: true });
const n = (x: number) => plain(formatInt(x));
const words = (text: string): FuzzCell => ({ text, words: true });
/** The first column is text, the rest counts. */
const counts = (columns: number) => [false, ...Array<boolean>(columns - 1).fill(true)];
const reasonHref = (r: string) => (r === "REVERT" || r === "OK" ? undefined : `/docs/concepts/refusal-codes#${r.toLowerCase()}`);
/** 1796137200 → "2026-12-01 15:00:00 UTC", with a no-break space before UTC so the zone stays with its time. */
const utc = (seconds: number) => `${new Date(seconds * 1000).toISOString().slice(0, 19).replace("T", " ")} UTC`;
const utcIso = (iso: string) => utc(Date.parse(iso) / 1000);
/** 1796090377 → "Mon 20:59 in New York": the vault's calendar runs on New York time, so a UTC date alone can read wrong. */
const newYork = (seconds: number) => {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(
    new Date(seconds * 1000),
  );
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("weekday")} ${part("hour")}:${part("minute")} in New York`;
};
/** The vault answers on intents the oracle abstained on: the matrix cells "ABSTAIN > <vault answer>". */
const ABSTAINED = "ABSTAIN > ";
export const abstainedAnswers = (): [string, number][] =>
  Object.entries(FUZZ.matrix)
    .filter(([cell]) => cell.startsWith(ABSTAINED))
    .map(([cell, c]): [string, number] => [cell.slice(ABSTAINED.length), c])
    .sort(([a, x], [b, y]) => y - x || (a < b ? -1 : 1));
/** The intents with an action number the enum does not have. */
const unknownIntents = Object.entries(FUZZ.byAction)
  .filter(([a]) => a.startsWith("UNKNOWN("))
  .reduce((sum, [, c]) => sum + c.intents, 0);
/**
 * Whether every revert is one of those intents and each of them reverted: the oracle answers REVERT exactly for an
 * action outside the enum, so the REVERT > REVERT cell is those intents, and no other cell holds a vault revert.
 */
const revertsAreUnknownActions = (() => {
  const cells = Object.entries(FUZZ.matrix).filter(([cell]) => cell.endsWith(" > REVERT"));
  return cells.length === 1 && cells[0]?.[0] === "REVERT > REVERT" && cells[0][1] === unknownIntents && FUZZ.vaultReasons.REVERT === unknownIntents;
})();
/** The enum's order, then UNKNOWN(n) by n: "BUY" → 0, "UNKNOWN(7)" → 1007. */
const actionRank = (label: string) => {
  const known = (ACTIONS as readonly string[]).indexOf(label);
  return known >= 0 ? known : 1000 + Number(/\d+/.exec(label)?.[0] ?? 0);
};
const SOURCE = `From ${FUZZ.source}, run ${FUZZ.finishedAt.slice(0, 10)} on a fork of Base at block ${formatInt(FUZZ.fork.block)}, seed ${FUZZ.seed}.`;

export function isFuzzTable(of: string): of is FuzzTableKind {
  return (FUZZ_TABLES as readonly string[]).includes(of);
}

/** The rows of one table of the differential-fuzz page. */
export function fuzzTable(of: string): FuzzTableData {
  if (!isFuzzTable(of)) throw new Error(`<FuzzTable of="${of}" />: of is one of ${FUZZ_TABLES.join(", ")}`);
  switch (of) {
    case "run":
      return {
        label: "The run",
        caption: `Every value is read from ${FUZZ.source}.`,
        head: ["Field", "Value"],
        numeric: [false, false],
        rows: [
          [plain("Label"), plain(FUZZ.label)],
          [plain("Seed"), codeCell(String(FUZZ.seed))],
          [plain("Fork"), words(`Base block ${formatInt(FUZZ.fork.block)}, mined ${utc(FUZZ.fork.timestamp)}, read through ${FUZZ.fork.rpc}`)],
          [plain("Vault"), longCode(FUZZ.vault)],
          [plain("Compared"), plain(`${FUZZ.compared.oracle} against ${FUZZ.compared.vault}`)],
          [plain("Intents"), plain(`${formatInt(FUZZ.totals.intents)} in ${formatInt(FUZZ.totals.contexts)} vault states; ${formatInt(FUZZ.retried)} previewed again after an RPC error; ${FUZZ.skipped.length === 0 ? "no vault state skipped" : `skipped: ${FUZZ.skipped.map((s) => `${s.id} (${s.why})`).join(", ")}`}`)],
          [plain("Ran"), words(`${utcIso(FUZZ.startedAt)} to ${utcIso(FUZZ.finishedAt)}`)],
          [plain("Anvil"), plain(FUZZ.anvil)],
          [plain("Node"), plain(FUZZ.node)],
          [plain("Harness commit"), longCode(FUZZ.harnessCommit)],
          [plain("Command"), longCode(FUZZ.command)],
          [plain("Check offline"), longCode(FUZZ.verify)],
        ],
        empty: "",
      };
    case "contexts":
      return {
        label: "Vault states the intents ran against",
        caption: `Each row is one vault state built on the fork; the intents were shared out equally. ${SOURCE}`,
        head: ["Vault state", "Clock", "Intents", "Agree", "Disagree", "Oracle abstains"],
        numeric: [false, false, true, true, true, true],
        rows: FUZZ.contexts.map((c) => [{ text: c.label, id: c.id }, { text: utc(c.timestamp), words: true, sub: newYork(c.timestamp) }, n(c.intents), n(c.agree), n(c.disagree), n(c.abstain)]),
        empty: "No vault state was built.",
      };
    case "actions":
      return {
        label: "Intents by action",
        caption: `UNKNOWN is an action number the vault's enum does not have. ${SOURCE}`,
        head: ["Action", "Intents", "Agree", "Disagree", "Oracle abstains"],
        numeric: counts(5),
        rows: Object.entries(FUZZ.byAction)
          .sort(([a], [b]) => actionRank(a) - actionRank(b))
          .map(([a, c]) => [codeCell(a), n(c.intents), n(c.agree), n(c.disagree), n(c.abstain)]),
        empty: "No intent was sent.",
      };
    case "reasons": {
      // Every answer the vault can give, in enum order, and any other the run recorded: a reason with 0 is a check
      // this run never saw the vault refuse with.
      const order = ["OK", ...REASONS, "REVERT"];
      const all = [...order, ...Object.keys(FUZZ.vaultReasons).filter((r) => !order.includes(r))];
      const count = (r: string) => FUZZ.vaultReasons[r] ?? 0;
      return {
        label: "What the vault answered",
        caption: `The vault's answer to every intent, most frequent first. REVERT means previewIntent reverted instead of returning a reason${
          revertsAreUnknownActions
            ? `: all ${formatInt(unknownIntents)} reverts are the intents with an action number the enum does not have, and every one of those reverted`
            : ""
        }. ${SOURCE}`,
        head: ["Vault answer", "Intents"],
        numeric: counts(2),
        rows: all
          .map((r, i) => ({ r, i, c: count(r) }))
          .sort((a, b) => b.c - a.c || a.i - b.i)
          .map(({ r, c }) => [codeCell(r, reasonHref(r)), n(c)]),
        empty: "The vault answered nothing.",
      };
    }
    case "abstains":
      return {
        label: "What the vault answered where the oracle abstained",
        caption: `Each answer comes from a check after the point the oracle stopped at, so these intents count in neither column. ${SOURCE}`,
        head: ["Vault answer", "Intents"],
        numeric: counts(2),
        rows: abstainedAnswers().map(([r, c]) => [codeCell(r, reasonHref(r)), n(c)]),
        empty: `The oracle gave an answer to every intent. ${SOURCE}`,
      };
    case "groups":
      return {
        label: "Disagreements",
        caption: `One row per kind of disagreement; the command reproduces its first case. Every case is listed in ${FUZZ.source}.`,
        head: ["Disagreement", "Cases", "Class", "Why", "Reproduce"],
        numeric: [false, true, false, false, false],
        rows: FUZZ.groups.map((g) => [plain(g.signature), n(g.count), plain(g.class), plain(g.why ?? ""), longCode(g.reproduce)]),
        empty: `The oracle and the vault gave the same answer to every intent both decided, so there is nothing to classify. ${SOURCE}`,
      };
  }
}
