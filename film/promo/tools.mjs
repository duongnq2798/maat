// The promo's local process helpers: ffmpeg and ffprobe runs. Local only; nothing here runs in CI.

import { spawnSync } from "node:child_process";

/**
 * Runs `cmd` with `args` (no shell) and returns its output; throws with its stderr when it fails. `cwd` runs it in a
 * folder, so a filter can name a file there without a drive letter, whose colon ffmpeg's filter syntax would split on.
 * @param {string} cmd @param {string[]} args @param {{ cwd?: string }} [options]
 */
export function run(cmd, args, { cwd } = {}) {
  const r = spawnSync(cmd, args, { encoding: "utf8", maxBuffer: 256 * 1024 * 1024, cwd });
  if (r.error) throw new Error(`${cmd} could not start (${r.error.message}); install it and put it on PATH`);
  if (r.status !== 0) throw new Error(`${cmd} failed (exit ${r.status}):\n${String(r.stderr).slice(-4000)}`);
  return { stdout: r.stdout, stderr: r.stderr };
}

/** A media file's length in seconds, from ffprobe. */
export function durationOf(file) {
  const { stdout } = run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", file]);
  const d = Number(stdout.trim());
  if (!(d > 0)) throw new Error(`ffprobe read no length for ${file}`);
  return d;
}

/** Width, height, frame rate, frame count and length of a video's first stream, from ffprobe. */
export function videoInfo(file) {
  const { stdout } = run("ffprobe", [
    "-v",
    "error",
    "-select_streams",
    "v:0",
    "-count_packets",
    "-show_entries",
    "stream=width,height,r_frame_rate,nb_read_packets:format=duration,size",
    "-of",
    "json",
    file,
  ]);
  const j = JSON.parse(stdout);
  const s = j.streams[0];
  const [num, den] = String(s.r_frame_rate).split("/").map(Number);
  return { width: s.width, height: s.height, fps: num / (den || 1), frames: Number(s.nb_read_packets), duration: Number(j.format.duration), bytes: Number(j.format.size) };
}
