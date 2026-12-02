#!/usr/bin/env node
// Rebuilds every committed results file in this folder from its answers file and compares the two byte for byte.
// No network and no dependencies: it needs only Node 20 or later and a checkout of the repository.
//
//   node docs/security/fuzz/verify.mjs
//
// The answers file holds each context's vault state and the vault's answer to every intent. This script generates
// the intents again from the seed, asks the oracle (agent/src/proof/oracle.mjs) for each, and recounts. It checks
// the counting and the oracle's side; it cannot check that the vault really gave those answers: run
// `npm run eval:fuzz -- repro ...` (the reproduce line of a disagreement) or the whole run again for that.
// `npm run eval:fuzz -- verify` in agent/ runs the same check.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildResults, resultsText } from "../../../agent/src/proof/fuzz.mjs";

const DIR = dirname(fileURLToPath(import.meta.url));
const FILES = {
  pilot: { answers: "pilot-answers.json", results: "pilot.json" },
  full: { answers: "answers.json", results: "results.json" },
};
const read = (name) => readFileSync(join(DIR, name), "utf8").replace(/\r\n/g, "\n");
const classes = existsSync(join(DIR, "classes.json")) ? JSON.parse(read("classes.json")) : {};

const checked = [];
const mismatches = [];
for (const [kind, f] of Object.entries(FILES)) {
  const hasAnswers = existsSync(join(DIR, f.answers));
  const hasResults = existsSync(join(DIR, f.results));
  if (!hasAnswers && !hasResults) continue;
  if (!hasAnswers || !hasResults) {
    mismatches.push(`${kind}: one of ${f.answers} and ${f.results} is missing`);
    continue;
  }
  let again;
  try {
    again = resultsText(buildResults(JSON.parse(read(f.answers)), classes));
  } catch (e) {
    mismatches.push(`${kind}: ${e instanceof Error ? e.message : String(e)}`);
    continue;
  }
  if (again !== read(f.results)) mismatches.push(`${kind}: ${f.results} differs from the results rebuilt from ${f.answers}`);
  checked.push(kind);
}
for (const m of mismatches) console.log(`MISMATCH ${m}`);
const ok = mismatches.length === 0 && checked.length > 0;
console.log(ok ? `PASS: ${checked.join(", ")}` : "FAIL");
process.exit(ok ? 0 : 1);
