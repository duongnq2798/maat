#!/usr/bin/env node
// The promo's voice and music from ElevenLabs, on the owner's plan: each line of film/promo.json spoken with
// timestamps (its character timings time the karaoke captions), and one Eleven Music bed from a composition plan that
// follows the cut. It costs credits, so it runs only when asked, never in CI or in the render, and stops before any
// call that would take the run past its cap. It reads what is left of the plan before and after, and logs every call.
// Run it with the key passed from the owner's env file, never typed on a command line:
//   node --env-file=<the owner's ElevenLabs env file> film/promo/voice.mjs --out <dir> [--max-credits 6000] [--lines a,b] [--no-music]
// It writes <out>/voice/<line>.mp3 and <line>.alignment.json, <out>/music/bed.mp3 and plan.json, <out>/credits.json and
// <out>/api-log.jsonl. Nothing it writes holds the key, and none of it belongs in git.
// Since 1 Dec 2026 (owner ruling) it is for MUSIC ONLY: run it with --lines none or not at all for the voice. Every
// voice line, the v2 plans' included (film/plans/*.json, exported by film/promo/lines.mjs), is voiced on the free
// voice keys through the owner's local tts.mjs, which writes the same <id>.mp3 and <id>.alignment.json that
// film/promo/assemble.mjs reads. The key this file reads (ELEVENLABS_API_KEY) is the paid music key.

import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { apiKey, budgetProblem, call, remainingCredits, ttsCredits, ttsRequest } from "../lib/eleven.mjs";
import { lineSpan, wordTimes } from "../lib/karaoke.mjs";
import { MUSIC_CREDITS_PER_SECOND, compositionPlan, promoTimeline, seconds } from "../lib/promo.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** The run's log: one row per call, with what it was estimated to cost. Never the key. */
function ledger(file) {
  const rows = existsSync(file) ? readFileSync(file, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : [];
  return {
    rows: () => [...rows],
    spent: () => rows.filter((r) => r.status === 200 && r.method === "POST").reduce((s, r) => s + r.estimatedCredits, 0),
    add: (row) => {
      rows.push(row);
      appendFileSync(file, `${JSON.stringify(row)}\n`);
    },
  };
}

export async function voice({ out, maxCredits, only, music }) {
  const key = apiKey();
  const words = JSON.parse(readFileSync(join(ROOT, "film/promo.json"), "utf8"));
  mkdirSync(join(out, "voice"), { recursive: true });
  mkdirSync(join(out, "music"), { recursive: true });
  const log = ledger(join(out, "api-log.jsonl"));
  const subscription = async (label) => {
    const r = remainingCredits(await call({ key, path: "/v1/user/subscription" }));
    log.add({ at: new Date().toISOString(), method: "GET", endpoint: "/v1/user/subscription", label, status: 200, ...r });
    return r;
  };
  const before = await subscription("before");
  process.stdout.write(`credits before: ${before.remaining} left of ${before.limit} (${before.tier})\n`);
  const calls = [];
  const guard = (estimate, what) => {
    const problem = budgetProblem({ spent: log.spent(), estimate, cap: maxCredits });
    if (problem) throw new Error(`${what}: ${problem}`);
    if (estimate > before.remaining) throw new Error(`${what}: the plan has ${before.remaining} credits left, and this call may cost ${estimate}`);
  };

  const ids = only ?? Object.keys(words.lines);
  for (const id of ids) {
    const text = words.lines[id];
    if (typeof text !== "string") throw new Error(`film/promo.json has no line ${id}`);
    const estimate = ttsCredits(text);
    guard(estimate, `line ${id}`);
    const req = ttsRequest(words.voice, text);
    const res = /** @type {any} */ (await call({ key, path: req.path, method: "POST", body: req.body }));
    const alignment = res.alignment;
    // Kept as it came, before any check, so a paid line is never lost; the render uses it only if it spells the line.
    writeFileSync(join(out, "voice", `${id}.mp3`), Buffer.from(res.audio_base64, "base64"));
    writeFileSync(join(out, "voice", `${id}.alignment.json`), `${JSON.stringify({ id, text, voice: words.voice, alignment, normalized: res.normalized_alignment ?? null }, null, 1)}\n`);
    log.add({ at: new Date().toISOString(), method: "POST", endpoint: "/v1/text-to-speech/{voice}/with-timestamps", line: id, chars: [...text].length, status: 200, estimatedCredits: estimate });
    let span = null;
    let problem = null;
    try {
      span = lineSpan(wordTimes(text, alignment));
    } catch (e) {
      problem = /** @type {Error} */ (e).message;
    }
    calls.push({ kind: "tts", line: id, chars: [...text].length, estimatedCredits: estimate, firstSound: span?.start ?? null, lastSound: span?.end ?? null, problem });
    process.stdout.write(`line ${id}: ${[...text].length} characters, ${span ? `sound ${span.start.toFixed(2)}-${span.end.toFixed(2)} s` : `not usable: ${problem}`}\n`);
  }

  if (music) {
    const { total } = promoTimeline();
    const body = compositionPlan({ total });
    const length = seconds(body);
    const estimate = Math.ceil(length * MUSIC_CREDITS_PER_SECOND * 1.2);
    guard(estimate, "music");
    writeFileSync(join(out, "music", "plan.json"), `${JSON.stringify(body, null, 2)}\n`);
    const bytes = /** @type {Buffer} */ (await call({ key, path: "/v1/music?output_format=mp3_48000_192", method: "POST", body, binary: true }));
    writeFileSync(join(out, "music", "bed.mp3"), bytes);
    log.add({ at: new Date().toISOString(), method: "POST", endpoint: "/v1/music", seconds: length, status: 200, estimatedCredits: estimate, bytes: bytes.length });
    calls.push({ kind: "music", seconds: length, estimatedCredits: estimate, bytes: bytes.length });
    process.stdout.write(`music: ${length} s, ${bytes.length} bytes\n`);
  }

  // Music reaches the account's counter late (the film's music lane, 27 Nov), so read it now and again after a wait.
  const after = await subscription("after");
  await sleep(45_000);
  const later = await subscription("after, 45 s later");
  // One out folder is one dry run, however many times this runs in it: its cap and its report span every run's calls,
  // from the first reading of the plan before the first call.
  const first = log.rows().find((r) => r.method === "GET") ?? before;
  const report = {
    at: new Date().toISOString(),
    cap: maxCredits,
    before: { used: first.used, limit: first.limit, remaining: first.remaining, tier: first.tier, at: first.at ?? null },
    thisRun: { before, after, later, estimated: calls.reduce((s, c) => s + c.estimatedCredits, 0), calls },
    later,
    counterDelta: later.used - first.used,
    estimated: log.spent(),
    calls: log.rows().filter((r) => r.method === "POST"),
    note: "Music calls send no cost header and reach the counter late; counterDelta may miss them until the counter catches up.",
  };
  writeFileSync(join(out, "credits.json"), `${JSON.stringify(report, null, 2)}\n`);
  process.stdout.write(`credits after: ${later.remaining} left of ${later.limit}; the counter moved ${report.counterDelta}, the calls were estimated at ${report.estimated}\n`);
  return report;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: { out: { type: "string" }, "max-credits": { type: "string" }, lines: { type: "string" }, "no-music": { type: "boolean" } } });
  if (!values.out) throw new Error("usage: node --env-file=<env file> film/promo/voice.mjs --out <dir> [--max-credits 6000] [--lines a,b] [--no-music]");
  const maxCredits = Number(values["max-credits"] ?? 6000);
  if (!(maxCredits > 0)) throw new Error("--max-credits must be a positive number");
  // --lines= (empty) voices no line, for a run that only makes the music again.
  const only = values.lines === undefined ? undefined : values.lines.split(",").filter(Boolean);
  await voice({ out: resolve(values.out), maxCredits, only, music: values["no-music"] !== true });
}
