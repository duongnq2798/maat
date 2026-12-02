#!/usr/bin/env node
// Exports a v2 plan's voice lines, filled from their sources (lib/fill.mjs), one <id>.txt per line, for
// .superpowers/film/lib/tts.mjs --text-file: the text sent to the voice is then exactly the line assemble compares each
// take with. Reads files only; costs nothing.
// Usage: node film/promo/lines.mjs --plan <x30|demo100> --out <dir> [--manifest <capture dir>/manifest.json]
// Without --manifest, a line that needs a CHAIN value (read from the live pages by the capture) is not written and is
// listed; with it, the CHAIN values are the capture's, and every line is written. A shot whose results file is not in
// this checkout (EVALS, FUZZ) is cut, its documented variant, and listed. Each file holds the line and no newline.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { planOf, resolvePlan } from "../lib/plans.mjs";
import { planFileSources } from "../lib/sources.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

/**
 * The filled lines of a plan: { lines: { id: text }, cut: [{ id, why }] }.
 * @param {{ plan: string, chain?: Record<string, string> | null }} o
 */
export function exportLines({ plan: planId, chain = null }) {
  const plan = planOf(planId);
  const words = JSON.parse(readFileSync(join(ROOT, plan.words), "utf8"));
  const files = planFileSources(ROOT, existsSync);
  const { shots, cut } = resolvePlan(plan, words, { EVALS: files.EVALS, FUZZ: files.FUZZ, CHAIN: chain ?? {} }, { cutUnfilled: chain === null });
  return { lines: Object.fromEntries(shots.filter((s) => s.line !== null).map((s) => [s.line, s.text])), cut };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: { plan: { type: "string" }, out: { type: "string" }, manifest: { type: "string" } } });
  if (!values.plan || !values.out) throw new Error("usage: node film/promo/lines.mjs --plan <x30|demo100> --out <dir> [--manifest <capture dir>/manifest.json]");
  const manifest = values.manifest ? JSON.parse(readFileSync(resolve(values.manifest), "utf8")) : null;
  if (manifest && manifest.plan !== values.plan) throw new Error(`--plan ${values.plan}, but ${values.manifest} is a capture of ${manifest.plan}`);
  const { lines, cut } = exportLines({ plan: values.plan, chain: manifest?.sources?.CHAIN ?? null });
  const out = resolve(values.out);
  mkdirSync(out, { recursive: true });
  for (const [id, text] of Object.entries(lines)) {
    writeFileSync(join(out, `${id}.txt`), text);
    process.stdout.write(`${id}: ${text}\n`);
  }
  for (const c of cut) process.stdout.write(`not written: ${c.id} (${c.why})\n`);
}
