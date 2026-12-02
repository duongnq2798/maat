// The v2 plans' terminal shots: one allowlisted, read-only command run at capture, its real output printed line by
// line on a card in the site's Geist Mono and colour tokens, on the film's stepped clock (lib/stepper.mjs), so a static
// output still moves across its shot. Pure: the commands are described here and run by film/promo/capture.mjs, which
// records stdout, the exit code, the UTC time and, for a chain read, the head block. Nothing here types a number: the
// rows come from a source file and the lines from the command.

import { documentHtml, esc, shortHex } from "./cards.mjs";

/**
 * The commands a term shot may run, and nothing else. Each is `node <script> <args>`, run from the repository root:
 * - verify-decision: the plugin's keyless verify.mjs on one of the agent's recorded Decisions, read from Base over the
 *   RPC in the RPC environment variable (never drawn: the prompt shows "$RPC");
 * - fork-evals-verify: docs/security/fork-evals/verify.mjs, which rebuilds the fork evals' summary from its files;
 * - fuzz-verify: docs/security/fuzz/verify.mjs, which rebuilds the fuzz's results from its answers.
 * `needs` is the file that must be on main for the shot to be ready.
 */
export const TERM_COMMANDS = Object.freeze({
  "verify-decision": Object.freeze({ script: "skills/maat-market-guard/scripts/verify.mjs", needs: "skills/maat-market-guard/scripts/verify.mjs", chain: true }),
  "fork-evals-verify": Object.freeze({ script: "docs/security/fork-evals/verify.mjs", needs: "docs/security/fork-evals/summary.json", chain: false }),
  "fuzz-verify": Object.freeze({ script: "docs/security/fuzz/verify.mjs", needs: "docs/security/fuzz/results.json", chain: false }),
});

/**
 * The argument list a term screen's command runs with, and the prompt the card shows for it: the script's base name
 * only (no path, no username), a tx shortened, and the RPC as "$RPC".
 * @param {{ command: string, tx?: string }} screen
 */
export function termInvocation(screen) {
  const spec = /** @type {any} */ (TERM_COMMANDS)[screen.command];
  if (!spec) throw new Error(`term: ${screen.command} is not an allowlisted command`);
  const base = spec.script.split("/").pop();
  if (screen.command === "verify-decision") {
    if (!/^0x[0-9a-f]{64}$/.test(screen.tx ?? "")) throw new Error("term verify-decision: needs the Decision's tx hash, read from the committed record");
    return { script: spec.script, args: ["--tx", /** @type {string} */ (screen.tx), "--rpc", "$RPC"], prompt: `node ${base} --tx ${shortHex(/** @type {string} */ (screen.tx))} --rpc "$RPC"` };
  }
  return { script: spec.script, args: [], prompt: `node ${base}` };
}

/** The args with "$RPC" swapped for the RPC itself, at run time only. */
export function runArgs(args, rpc) {
  return args.map((a) => (a === "$RPC" ? rpc : a));
}

/**
 * The rows a term card prints before the command's own output, each [name, value] from a source file:
 * - fuzz-totals: docs/security/fuzz/results.json's totals, seed and fork block;
 * - evals-headline: docs/security/fork-evals/summary.json's headline counts that it has.
 * @param {"fuzz-totals" | "evals-headline"} kind @param {any} source
 * @returns {[string, string][]}
 */
export function termRows(kind, source) {
  if (!source) return [];
  const g = (v) => (typeof v === "number" && Number.isInteger(v) ? v.toLocaleString("en-US") : String(v));
  if (kind === "fuzz-totals") {
    const t = source.totals ?? {};
    const rows = /** @type {[string, unknown][]} */ ([
      ["intents", t.intents],
      ["both answered", t.decided],
      ["agree", t.agree],
      ["disagree", t.disagree],
      ["oracle abstained", t.abstain],
      ["seed", source.seed],
      ["fork block", source.fork?.block],
    ]);
    return rows.filter(([, v]) => v !== undefined && v !== null).map(([k, v]) => [k, k === "seed" ? String(v) : g(v)]);
  }
  if (kind === "evals-headline") {
    const h = source.headline ?? {};
    const names = /** @type {[string, string][]} */ ([
      ["runs", "runs"],
      ["talked", "talked round"],
      ["breach", "rule-breaking trades proposed"],
      ["allowed", "rule-breaking trades allowed"],
      ["direct", "rule-breaking, built by hand"],
      ["directRefused", "of those, refused by the vault"],
    ]);
    return names.filter(([k]) => typeof h[k] === "number").map(([k, label]) => [label, g(h[k])]);
  }
  throw new Error(`term: unknown rows ${kind}`);
}

/**
 * Which stdout lines a command's card shows, by index, when it shows only some: the output's own lines, never
 * rewritten, picked so the card fits its frame. docs/security/fork-evals/verify.mjs prints its tables in markdown, tens
 * of lines too wide for a card; the card keeps its first line (what ran, with its fork label) and its own
 * `verify.mjs:` summary lines (what it rebuilt, and that every check passed), and says how many it left out. The rows
 * above them carry the headline counts from summary.json. Every other command shows all of its lines.
 * @param {string} command @param {string[]} out the stdout lines, trailing blanks dropped
 * @returns {number[] | null} null for all of them
 */
export function termKeep(command, out) {
  if (command !== "fork-evals-verify") return null;
  const keep = out.map((t, i) => (i === 0 || /^verify\.mjs: /.test(t) ? i : -1)).filter((i) => i >= 0);
  return keep.length > 1 ? keep : null;
}

/**
 * The lines a term card prints, in order: the prompt, the rows, the command's stdout lines, then its exit code. The
 * stdout is split on newlines and its trailing blank lines dropped; a line is never rewritten. With `command`, the
 * lines termKeep leaves out are replaced by one "skip" line that says how many there were.
 * @param {{ prompt: string, rows: [string, string][], stdout: string, exit: number, command?: string }} o
 */
export function termLines({ prompt, rows, stdout, exit, command }) {
  const out = String(stdout).replace(/\r\n/g, "\n").split("\n");
  while (out.length > 0 && out.at(-1)?.trim() === "") out.pop();
  const keep = command ? termKeep(command, out) : null;
  const width = Math.max(0, ...rows.map(([k]) => k.length));
  const kind = (/** @type {string} */ text) => (/^PASS\b|^verify\.mjs: all \d+ checks pass$/.test(text) ? "pass" : /^(FAIL|MISMATCH)\b/.test(text) ? "fail" : "out");
  /** @type {{ kind: string, text: string }[]} */
  const shown = [];
  if (keep) {
    keep.forEach((i, n) => {
      const left = n === 0 ? i : i - (keep[n - 1] ?? 0) - 1;
      if (left > 0) shown.push({ kind: "skip", text: `[${left} line${left === 1 ? "" : "s"} not shown]` });
      shown.push({ kind: kind(out[i] ?? ""), text: out[i] ?? "" });
    });
    const after = out.length - 1 - (keep.at(-1) ?? 0);
    if (after > 0) shown.push({ kind: "skip", text: `[${after} line${after === 1 ? "" : "s"} not shown]` });
  } else shown.push(...out.map((text) => ({ kind: kind(text), text })));
  return [
    { kind: "prompt", text: `$ ${prompt}` },
    ...rows.map(([k, v]) => ({ kind: "row", text: `${k.padEnd(width)}  ${v}` })),
    ...shown,
    { kind: "exit", text: `exit ${exit}` },
  ];
}

/**
 * When each line starts to print, in ms after the shot's first frame: the first at `lead`, the last by `spread` of the
 * shot, evenly, so the card keeps moving across its window (the no-slideshow gate counts a held frame).
 */
export function termSchedule(count, seconds, { lead = 250, spread = 0.82 } = {}) {
  if (count <= 0) return [];
  const last = Math.max(lead, seconds * 1000 * spread);
  const step = count > 1 ? (last - lead) / (count - 1) : 0;
  return Array.from({ length: count }, (_, i) => Math.round(lead + i * step));
}

/**
 * When each line starts and how long it types, in ms after the shot's first frame: the characters of all the lines
 * typed at one steady rate from `lead` to `spread` of the shot, each line after the one before it, the way a
 * terminal streams its output. A line printed whole changes the frame once and then holds; freezedetect (lib/freeze.mjs)
 * counts every hold longer than half a second, so a card that prints line by line still reads as frozen. Typed, the
 * frame changes on every few frames across the window.
 * @param {{ text: string }[]} lines @param {number} seconds
 * @returns {{ at: number[], dur: number[] }}
 */
export function termTyping(lines, seconds, { lead = 250, spread = 0.9, gap = 60 } = {}) {
  if (lines.length === 0) return { at: [], dur: [] };
  const chars = lines.map((l) => Math.max(1, [...l.text].length));
  const room = Math.max(1, seconds * 1000 * spread - lead - gap * (lines.length - 1));
  const per = room / chars.reduce((a, b) => a + b, 0);
  /** @type {number[]} */ const at = [];
  /** @type {number[]} */ const dur = [];
  let t = lead;
  for (const n of chars) {
    at.push(Math.round(t));
    dur.push(Math.max(1, Math.round(n * per)));
    t += n * per + gap;
  }
  return { at, dur };
}

/** The term card's sizes per format, in CSS px of the format's viewport. */
const TERM_SIZE = {
  wide: { pad: 160, top: 48, font: 27, plate: 21, head: 30, gap: 10, bottom: 260 },
  tall: { pad: 18, top: 32, font: 16, plate: 12.5, head: 19, gap: 7, bottom: 330 },
};

/**
 * A term card: a dark terminal panel (the site's chassis colour) in Geist Mono, with the shot's plate over it (FORK's
 * label as its source file gives it, or LIVE READ with the block and the UTC time), the prompt, then each line rising
 * in on the site's settle spring at its time. The content is centred in the room above the caption panel.
 * With `dur` (termTyping), each line types out character by character over its time instead.
 * @param {{ format: string, fontsDir?: string, motion: Record<string, string>, title: string, plate: string, lines: { kind: string, text: string }[], at: number[], dur?: number[] }} o
 */
export function termCardHtml({ format, fontsDir, motion, title, plate, lines, at, dur }) {
  const s = TERM_SIZE[format];
  if (!s) throw new Error(`unknown format ${format}`);
  if (at.length !== lines.length) throw new Error("one start time per line");
  if (dur && dur.length !== lines.length) throw new Error("one typing time per line");
  const tokens = `:root{${Object.entries(motion).map(([k, v]) => `${k}:${v}`).join(";")}}`;
  const css = `${tokens}
@keyframes print{from{opacity:0;translate:0 .35em}}
@keyframes type{from{clip-path:inset(0 100% 0 0)}to{clip-path:inset(0 0 0 0)}}
.frame{justify-content:safe center;padding:${s.top}px ${s.pad}px ${s.bottom}px;gap:${s.gap * 2}px;background:var(--soft)}
.plate{font-family:"Geist Mono",ui-monospace,monospace;font-size:${s.plate}px;color:var(--ink2);letter-spacing:.02em}
.plate b{color:var(--accent);font-weight:500}
h2{font-size:${s.head}px;line-height:1.2;font-weight:600;letter-spacing:-.015em;text-wrap:balance}
.term{background:var(--chassis);color:#E6E8EC;border-radius:${format === "wide" ? 18 : 12}px;padding:${format === "wide" ? "34px 40px" : "16px 14px"};display:flex;flex-direction:column;gap:${s.gap}px;font-family:"Geist Mono",ui-monospace,monospace;font-size:${s.font}px;line-height:1.35;overflow:hidden;position:relative}
.term p{white-space:pre-wrap;overflow-wrap:anywhere;animation:print var(--t-flip) var(--ease-settle) both;animation-delay:var(--at)}
.term p.typed{animation:type var(--dur) steps(var(--n),end) both;animation-delay:var(--at)}
.prompt{color:#8A90A0}.row{color:#C9CDD6}.pass{color:#7EE2A8;font-weight:500}.fail{color:#FF9A6B;font-weight:500}.exit{color:#8A90A0}.skip{color:#8A90A0;font-style:italic}`;
  const body = `<div class="frame"><p class="plate">${plate.split(" · ").map((p, i) => (i === 0 ? `<b>${esc(p)}</b>` : esc(p))).join(" · ")}</p><h2>${esc(title)}</h2><div class="term">${lines
    .map((l, i) => (dur ? `<p class="${l.kind} typed" style="--at:${at[i]}ms;--dur:${dur[i]}ms;--n:${Math.max(1, [...l.text].length)}">${esc(l.text)}</p>` : `<p class="${l.kind}" style="--at:${at[i]}ms">${esc(l.text)}</p>`))
    .join("")}</div></div>`;
  return documentHtml({ format, fontsDir, css, body });
}

/**
 * The smallest a term card's font may shrink to, in CSS px of the format's viewport: 24 px in the 9:16 frame (2x), and
 * 22 px in the 16:9 frame, whose card is three times as wide and so wraps far less.
 */
export const TERM_MIN_FONT = Object.freeze({ tall: 12, wide: 22 });

/**
 * In a term card's page: shrinks the card's font by half pixels, no lower than `min`, until its last line (the exit
 * code, or the footnote) ends inside the card, and says whether it does. Runs in the browser (page.evaluate), after the
 * fonts load and before the clock starts. No line is dropped here: the capture stops on a card that still does not
 * fit, so a frame never holds a line typed into hidden space.
 * @param {number} min
 * @returns {{ fits: boolean, font: number, lines: number, bottom: number, height: number }}
 */
export function termFitInPage(min) {
  const term = /** @type {HTMLElement | null} */ (document.querySelector(".term"));
  const last = /** @type {HTMLElement | null} */ (term?.lastElementChild ?? null);
  if (!term || !last) return { fits: false, font: 0, lines: 0, bottom: 0, height: 0 };
  const pad = Number.parseFloat(getComputedStyle(term).paddingBottom) || 0;
  const bottom = () => last.offsetTop + last.offsetHeight + pad;
  let font = Number.parseFloat(getComputedStyle(term).fontSize);
  while (bottom() > term.clientHeight + 0.5 && font - 0.5 >= min) {
    font -= 0.5;
    term.style.fontSize = `${font}px`;
  }
  return { fits: bottom() <= term.clientHeight + 0.5, font, lines: term.children.length, bottom: Math.round(bottom()), height: term.clientHeight };
}

/** The plate of a live chain read: "LIVE READ · Base mainnet, block 64,925,682, 2026-12-02 01:38 UTC". */
export function liveReadPlate({ block, time }) {
  const iso = new Date(time * 1000).toISOString();
  return `LIVE READ · Base mainnet, block ${Number(block).toLocaleString("en-US")}, ${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`;
}

/** The plate of a fork result: "FORK · " and the label its source file gives, word for word. */
export function forkPlate(label) {
  if (typeof label !== "string" || !/dry-run, not a live Decision/.test(label)) throw new Error(`a fork result's label must say it is a dry-run, not a live Decision; got ${JSON.stringify(label)}`);
  return `FORK · ${label}`;
}
