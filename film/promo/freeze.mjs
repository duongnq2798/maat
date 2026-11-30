#!/usr/bin/env node
// Measures how much of a video is a still picture, with the promo's no-slideshow gate (lib/freeze.mjs): ffmpeg's
// freezedetect at n=0.001 and d=0.5 s, and at most 35% of the cut frozen. Local only: it needs ffmpeg and ffprobe.
// Usage: node film/promo/freeze.mjs <video> [--json <file>]
// It prints one line and exits 1 when the gate fails; --json also writes the spans and the verdict.

import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { freezeArgs, freezeLine, freezeReport, frozenSpans } from "../lib/freeze.mjs";
import { durationOf, run } from "./tools.mjs";

/** The frozen spans of `file` and the gate's verdict. */
export function measureFreeze(file) {
  const duration = durationOf(file);
  const { stderr } = run("ffmpeg", freezeArgs(file));
  const spans = frozenSpans(stderr, duration);
  return { file, report: freezeReport(spans, duration), spans };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { json: { type: "string" } } });
  const file = positionals[0];
  if (!file) throw new Error("usage: node film/promo/freeze.mjs <video> [--json <file>]");
  const measured = measureFreeze(resolve(file));
  if (values.json) writeFileSync(resolve(values.json), `${JSON.stringify(measured, null, 2)}\n`);
  process.stdout.write(`${freezeLine(measured.report)}\n`);
  process.exitCode = measured.report.pass ? 0 : 1;
}
