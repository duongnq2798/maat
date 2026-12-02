// The v2 plans' words (film/plans/<plan>.json) carry no number typed by hand: each number is a {{SOURCE:path}}
// placeholder, filled from its source when the line is exported for the voice (film/promo/lines.mjs) and again when the
// cut is assembled (film/promo/assemble.mjs), with the same fill(), so the take's text and the line always agree.
// Pure: no I/O. The sources are read by lib/sources.mjs (planSources) and by the capture (CHAIN values).
//
// Sources:
// - EVALS: docs/security/fork-evals/summary.json (the fork evals' results), null while it is not on main;
// - FUZZ: docs/security/fuzz/results.json (the differential fuzz's results), null while it is not on main;
// - CHAIN: what the capture read from the pages at capture (lib/sources.mjs CAPTURED), one string per name.
// A number is written as digits, exactly as its source has it; "|grouped" groups an integer's thousands with commas
// (50000 as "50,000"), the way the site prints a count. Nothing else changes a value.

/** A placeholder: {{EVALS:headline.runs}}, {{FUZZ:totals.intents|grouped}}, {{CHAIN:cap_pct}}. */
export const PLACEHOLDER = /\{\{(EVALS|FUZZ|CHAIN):([A-Za-z_][\w.]*)(?:\|(grouped))?\}\}/g;
/** Anything that looks like a placeholder, well formed or not, to catch a typo. */
const ANY_BRACES = /\{\{[^}]*\}\}|\{\{|\}\}/g;
export const SOURCE_NAMES = Object.freeze(["EVALS", "FUZZ", "CHAIN"]);

/**
 * The idioms the number-word guard lets through: the words read as a count or an order only out of context. "first
 * sell" is the agent's first sell (a fact about this agent, Decision 8); "a single word" is a figure of speech. The
 * guard strips them before it looks for number words, and nothing else.
 */
export const NUMBER_IDIOMS = Object.freeze(["first sell", "a single word"]);

/** The text with each allowed idiom taken out, for the number-word guard. */
export function stripIdioms(text) {
  let out = String(text);
  for (const idiom of NUMBER_IDIOMS) out = out.replace(new RegExp(`\\b${idiom.replace(/ /g, "\\s+")}\\b`, "gi"), " ");
  return out;
}

/** Every placeholder in a template: { source, path, format, raw }. */
export function placeholdersIn(template) {
  return [...String(template).matchAll(PLACEHOLDER)].map((m) => ({ source: m[1] ?? "", path: m[2] ?? "", format: m[3] ?? null, raw: m[0] }));
}

/** The text with every well-formed placeholder taken out; what is left must hold no digit and no stray braces. */
export function withoutPlaceholders(template) {
  return String(template).replace(PLACEHOLDER, " ");
}

/** What is wrong with a template's placeholders, one line each: braces that do not make a placeholder. */
export function placeholderProblems(id, template) {
  const left = withoutPlaceholders(template).match(ANY_BRACES);
  return left ? [`${id}: "${left[0]}" is not a placeholder ({{EVALS|FUZZ|CHAIN:path}} or with |grouped)`] : [];
}

/** The value at a dotted path of an object, or undefined. */
export function valueAt(obj, path) {
  let v = obj;
  for (const k of String(path).split(".")) {
    if (v === null || typeof v !== "object" || !Object.hasOwn(v, k)) return undefined;
    v = v[k];
  }
  return v;
}

/**
 * The value a placeholder names, as text, or throws saying which source lacks it. CHAIN values are strings already;
 * EVALS and FUZZ values are numbers or strings in their JSON, and only those two kinds fill a line.
 * @param {{ source: string, path: string, format?: string | null }} p
 * @param {{ EVALS?: object | null, FUZZ?: object | null, CHAIN?: Record<string, string> }} sources
 */
export function placeholderValue(p, sources) {
  const from = /** @type {any} */ (sources)[p.source];
  if (from === null || from === undefined) throw new MissingSource(p.source, p.path, `${p.source} is not available (${SOURCE_FILE[p.source]})`);
  const v = p.source === "CHAIN" ? from[p.path] : valueAt(from, p.path);
  if (v === undefined || v === null) throw new MissingSource(p.source, p.path, `${p.source} has no ${p.path} (${SOURCE_FILE[p.source]})`);
  if (typeof v !== "number" && typeof v !== "string") throw new Error(`${p.source}:${p.path} is ${typeof v}, not a number or a string`);
  if (p.format === "grouped") {
    if (typeof v !== "number" || !Number.isInteger(v)) throw new Error(`${p.source}:${p.path} is not an integer, so it cannot be grouped`);
    return v.toLocaleString("en-US");
  }
  return String(v);
}

/** Where each source is read from, for the messages. */
export const SOURCE_FILE = Object.freeze({
  EVALS: "docs/security/fork-evals/summary.json",
  FUZZ: "docs/security/fuzz/results.json",
  CHAIN: "the pages the capture read",
});

/** A placeholder whose source is not there: the shot it is in takes its documented variant, or is cut. */
export class MissingSource extends Error {
  constructor(source, path, message) {
    super(message);
    this.name = "MissingSource";
    this.source = source;
    this.path = path;
  }
}

/** The template with every placeholder filled; throws MissingSource when a source lacks a value. */
export function fill(template, sources) {
  return String(template).replace(PLACEHOLDER, (_, source, path, format) => placeholderValue({ source, path, format }, sources));
}

/**
 * A line in a plan's words is a template, or a list of variants, each with an optional `when`: a list of
 * [left, op, right] clauses, all of which must hold. `left` names a value ("EVALS:headline.breach"), `op` is "==" or
 * "!=", and `right` is a number, a string, or another name after "@" ("@EVALS:headline.direct"). The first variant
 * whose `when` holds and whose placeholders all fill is the line. A clause whose value is missing does not hold.
 * @typedef {[string, "==" | "!=", string | number]} Clause
 * @typedef {{ when?: Clause[], text: string, note?: string }} Variant
 * @typedef {string | Variant[]} Line
 */
export function variantsOf(line) {
  return typeof line === "string" ? [{ text: line }] : line;
}

function refValue(ref, sources) {
  const m = /^(EVALS|FUZZ|CHAIN):([\w.]+)$/.exec(String(ref));
  if (!m) throw new Error(`"${ref}" names no source value`);
  try {
    const raw = /** @type {any} */ (sources)[m[1]];
    if (raw === null || raw === undefined) return undefined;
    return m[1] === "CHAIN" ? raw[m[2]] : valueAt(raw, m[2]);
  } catch {
    return undefined;
  }
}

/** Whether every clause of a variant's `when` holds. */
export function holds(when, sources) {
  return (when ?? []).every(([left, op, right]) => {
    const a = refValue(left, sources);
    if (a === undefined) return false;
    const b = typeof right === "string" && right.startsWith("@") ? refValue(right.slice(1), sources) : right;
    if (b === undefined) return false;
    if (op === "==") return a === b;
    if (op === "!=") return a !== b;
    throw new Error(`unknown operator ${op}`);
  });
}

/**
 * The line to voice: the first variant that holds and fills. Returns { text, variant } or { text: null, why } when no
 * variant can be filled (a source is missing), so the plan can cut the shot.
 * @param {Line} line @param {Parameters<typeof fill>[1]} sources
 */
export function chooseLine(line, sources) {
  const why = [];
  for (const [i, v] of variantsOf(line).entries()) {
    if (!holds(v.when, sources)) {
      why.push(`variant ${i + 1}: its condition does not hold`);
      continue;
    }
    try {
      return { text: fill(v.text, sources), variant: i, why: null };
    } catch (e) {
      if (!(e instanceof MissingSource)) throw e;
      why.push(`variant ${i + 1}: ${e.message}`);
    }
  }
  return { text: null, variant: null, why: why.join("; ") };
}

/** Every template text of a line, variants included, for the word guards. */
export function lineTexts(line) {
  return variantsOf(line).map((v) => v.text);
}
