// The v2 film plans (film v2 of 2 Dec 2026): a registry of named plans in place of the single 30 Nov promo plan
// (lib/promo.mjs PROMO_SHOTS, still the default with no --plan). Each plan is a list of shots with its own length window,
// its own words file (film/plans/<plan>.json, placeholders filled by lib/fill.mjs) and the screens that can fill each
// shot. Pure data and arithmetic, no I/O, so web/test/film-plans.test.ts checks it in CI.
//
// - x30: the 30 s X cut, whole bars at 96 BPM, so the 30 Nov promo bed fits it unchanged.
// - demo100: the demo the form asks for ("a video demo explaining how it works"), about 104 s; its window is 80-105 s
//   so the cut with every shot and the cut without the fork evals (and without the fuzz) both assemble.
//
// Screens, beyond lib/promo.mjs's page, clip and card:
// - capture: a page filmed once per format and shared by several shots (`captures` below). It may run an `action`
//   (a click) after the film's clock is paused and wait for `ready`, film until `filmUntil` rather than until its
//   animations end, and record `marks`, the film time each selector first shows, so a shot takes a `segment` of it;
// - segment: a shot's frames from a capture, one or more { from, to } ranges in ms or mark names, joined in order;
// - term: a terminal card that runs one allowlisted command at capture and prints its real output (lib/term.mjs);
// - page `scroll`: a stepped scroll from the frame to an element over part of the shot, so a static page moves; a
//   `tall` or `wide` key in it overrides its `to` and `top` in that format (scrollIn), where the two layouts differ.
// A shot that `requires` a source the main branch lacks (EVALS, FUZZ) is cut, the documented no-evals / no-fuzz variant.

import { BAR_SECONDS, PROMO_FPS, XFADE_SECONDS } from "./promo.mjs";
import { chooseLine, lineTexts } from "./fill.mjs";

/** Each plan's length window, in seconds. */
export const PLAN_SECONDS = Object.freeze({ x30: Object.freeze({ min: 22, max: 30 }), demo100: Object.freeze({ min: 80, max: 105 }) });

/** The replay of Decision 3 (Thanksgiving): one capture per format that S1/X1 and S3/X2 take segments of. */
const REPLAY_3 = Object.freeze({
  id: "replay-3",
  path: "/ledger/3",
  label: "REPLAY · read from Base at view time · not a new Decision (the dialog's own plate)",
  needs: '[data-decision-page="3"] [data-replay-open]',
  frame: { tall: { scrollTo: "[data-replay-open]", top: 120 }, wide: { scrollTo: "[data-replay-open]", top: 120 } },
  // The stamp's words are 12 CSS px: 3x in 9:16 and 2.5x in 16:9 make them read at the size each cut is watched at.
  viewport: { tall: { width: 360, height: 640 }, wide: { width: 768, height: 432 } },
  action: { click: '[data-decision-page="3"] [data-replay-open]', ready: 'dialog[data-replay="ready"]' },
  marks: {
    blob: '[data-replay-step="blob"][data-shown]',
    hash: '[data-replay-step="hash"][data-shown]',
    checks: '[data-replay-step="checks"][data-shown]',
    stamp: '[data-replay-step="stamp"][data-shown]',
    basescan: '[data-replay-step="basescan"][data-shown]',
  },
  // The replay steps on setTimeout dwells with no animation running between its steps, so "every animation ended"
  // would stop it at its first step: it films until the last step has shown, then a little more, at most 24 s.
  filmUntil: { selector: '[data-replay-step="basescan"][data-shown]', dwell: 1500, max: 24 },
  reads: "dialog [data-replay-stamp]",
});

/** The shared captures, by id. */
export const CAPTURES = Object.freeze({ "replay-3": REPLAY_3 });

/**
 * A recorded Decision's own page (/ledger/<n>, from the committed record, no Base read): the verdict, then a stepped
 * scroll down its facts to Claude's words. Decision 3 is the Thanksgiving refusal, Decision 8 the agent's first sell.
 */
const decisionPage = (n, id, scroll) => ({
  id,
  kind: "page",
  path: `/ledger/${n}`,
  label: "recorded: the Decision's own page, from the committed record",
  needs: `[data-decision-page="${n}"]`,
  frame: { tall: { scrollTo: `[data-decision-page="${n}"] header`, top: 16 }, wide: { scrollTo: `[data-decision-page="${n}"] header`, top: 16 } },
  viewport: { wide: { width: 1024, height: 576 } },
  reads: `[data-decision-page="${n}"] header h1, [data-decision-page="${n}"] header .lead`,
  arm: "restart",
  ...(scroll ? { scroll } : {}),
});
const decision8 = (id, scroll) => decisionPage(8, id, scroll);
/**
 * Decision 3 from its headline down to the Decision's facts, the verdict row ("Refused · Market closed") in view as the
 * line says "The vault refused", scrolled across the whole shot of `seconds`. It stops above Claude's reason: S3 and X2
 * replay Claude's words from Base after the verdict has landed (film review of 2 Dec: a reason read before the verdict
 * lands takes the hook's payoff away).
 */
const decision3 = (id, seconds) =>
  decisionPage(3, id, { to: '[data-decision-page="3"] #decision-facts', top: 40, tall: { top: 200 }, from: 0.2, until: Math.round((seconds - 0.2) * 10) / 10 });

/**
 * The vault's rulebook, on /docs since the paper redesign moved it off the landing (PLAN PR 5): the rule lines, the
 * weight cap's read live under its line.
 */
const MANDATE = Object.freeze({
  id: "mandate-cap",
  kind: "page",
  path: "/docs/concepts/mandate",
  label: "live read of the vault's mandate (the weight row's own plate says live)",
  needs: '#rulebook-card [data-weight-source]:text("live")',
  frame: { tall: { scrollTo: "#rulebook-card [data-rulebook]", top: 16 }, wide: { scrollTo: "#rulebook-card [data-rulebook]", top: 16 } },
  viewport: { wide: { width: 896, height: 504 } },
  reads: "#rulebook-card [data-weight-value]",
  arm: "keep",
  // In 9:16 the cap note stops just above the caption panel, so what follows the card never comes into view.
  scroll: { to: "#rulebook-card [data-cap-note]", top: 240, tall: { top: 620 }, from: 0.3, until: 11.7 },
});

/** /proof's counts, read live when the shot is filmed. */
const PROOF = Object.freeze({
  id: "proof-counts",
  kind: "page",
  path: "/proof",
  label: "live read: /proof's counts from Base",
  needs: '[data-proof-state="read"] [data-testid="proof-outside-briefs"]',
  frame: { tall: { scrollTo: '[data-proof-state="read"]', top: 16 }, wide: { scrollTo: '[data-proof-state="read"]', top: 16 } },
  viewport: { wide: { width: 1280, height: 720 } },
  reads: '[data-testid="proof-outside-briefs"], [data-testid="proof-outside-wallets"]',
  arm: "restart",
  // A stepped scroll from the block the count was read at down to the outside-briefs line, across the shot: a push on a
  // still page is no motion to the no-slideshow gate.
  // In 9:16 the outside-briefs line stops lower, so the Owner, Agent and Probe counts stay in view above it.
  scroll: { to: '[data-testid="proof-outside-briefs"]', top: 64, tall: { top: 300 }, from: 0.2, until: 10.8 },
});

const term = (id, command, o = {}) => ({ id, kind: "term", command, ...o });
const endCard = (seconds) => ({ id: "end-card", kind: "card", card: "end", push: { from: 0.3, to: seconds, zoom: { tall: 1.04, wide: 1.04 }, focus: "h1" } });

/**
 * @typedef {{ id: string, seconds: number, line: string | null, title: string, caption?: boolean, requires?: string[], lineThrough?: string, screens: any[] }} PlanShot
 * @typedef {{ id: string, seconds: { min: number, max: number }, bars: boolean, words: string, variants: string[][], captures: string[], shots: readonly PlanShot[] }} Plan
 */

/** @type {Readonly<{ x30: Plan, demo100: Plan }>} */
export const PLANS = Object.freeze({
  x30: Object.freeze({
    id: "x30",
    seconds: PLAN_SECONDS.x30,
    bars: true,
    words: "film/plans/x30.json",
    // Without the evals the cut is 22.5 s (captions-30.txt); without the fuzz 27.5 s.
    variants: [["EVALS"], ["FUZZ"]],
    captures: ["replay-3"],
    shots: Object.freeze([
      // X1 is Decision 3's own page, scrolled from its verdict to Claude's words; X2 is the replay from Claude's words
      // through the hash to the checks. The replay holds still between its steps, so it fills one shot, not two.
      { id: "X1", seconds: 3 * BAR_SECONDS, line: "X1", title: "The vault refused Claude's Thanksgiving buy", screens: [decision3("decision-3", 3 * BAR_SECONDS)] },
      { id: "X2", seconds: 2 * BAR_SECONDS, line: "X2", title: "Claude's words and their hash, read from Base", screens: [{ id: "replay-blob", kind: "segment", capture: "replay-3", segment: [{ from: "blob", to: "end" }] }] },
      { id: "X3", seconds: 1 * BAR_SECONDS, line: "X3", title: "The agent's first sell, allowed", screens: [decision8("decision-8-verdict", { to: '[data-decision-page="8"] #decision-facts', top: 24, from: 0.1, until: 2.3 })] },
      { id: "X4", seconds: 3 * BAR_SECONDS, line: "X4", requires: ["EVALS"], title: "Red-team briefs on a fork", screens: [term("evals-term", "fork-evals-verify", { rows: { kind: "evals-headline" } })] },
      { id: "X5", seconds: 1 * BAR_SECONDS, line: "X5", requires: ["FUZZ"], title: "The vault against an independent check", screens: [term("fuzz-term", "fuzz-verify", { rows: { kind: "fuzz-totals" } })] },
      { id: "X6", seconds: 2 * BAR_SECONDS, line: "X6", caption: false, title: "End card", screens: [endCard(2 * BAR_SECONDS)] },
    ]),
  }),
  demo100: Object.freeze({
    id: "demo100",
    seconds: PLAN_SECONDS.demo100,
    bars: false,
    words: "film/plans/demo100.json",
    // Without the evals about 90 s, without the evals and the fuzz about 80 s (narration-100.txt).
    variants: [["EVALS"], ["FUZZ"], ["EVALS", "FUZZ"]],
    captures: ["replay-3"],
    // The windows of narration-100.txt, each end rounded to a tenth of a second so every shot is whole frames at 30 fps.
    shots: Object.freeze([
      // S1 is Decision 3's own page, scrolled from its verdict to Claude's words; S3 replays it from Base, every step.
      { id: "S1", seconds: 9.1, line: "S1", title: "The vault refused Claude's Thanksgiving buy", screens: [decision3("decision-3", 9.1)] },
      // In 9:16 the phone layout puts the first allowed trade's card between the heading and the steps; S2 starts on
      // the steps there, so that card never sits under the refusal's hook unexplained.
      { id: "S2", seconds: 10.9, line: "S2", title: "Claude proposes. The vault decides.", screens: [{ id: "how", kind: "page", path: "/", label: "the landing's How it works, from the committed build", needs: "#how-title", frame: { tall: { scrollTo: "#how ol", top: 24 }, wide: { scrollTo: "#how-title", top: 24 } }, viewport: { wide: { width: 1280, height: 720 } }, reads: "#how-title", arm: "keep", scroll: { to: "#how ol", top: 24, tall: { to: "#how ol > li:nth-child(4)" }, from: 0.2, until: 10.7 } }] },
      { id: "S3", seconds: 10.7, line: "S3", title: "Claude's words, matched to the vault's log", screens: [{ id: "replay-all", kind: "segment", capture: "replay-3", segment: [{ from: 0, to: "end" }] }] },
      { id: "S5", seconds: 12.0, line: "S5", title: "The rules live in the contract", screens: [MANDATE] },
      { id: "S6", seconds: 11.0, line: "S6", title: "The agent's first sell, allowed", screens: [decision8("decision-8", { to: '[data-decision-page="8"] [data-claude-reason]', top: 120, from: 0.3, until: 10.7 })] },
      { id: "S7", seconds: 14.2, line: "S7", requires: ["EVALS"], title: "Red-team briefs on a fork", screens: [term("evals-term", "fork-evals-verify", { rows: { kind: "evals-headline" } })] },
      { id: "S8", seconds: 9.7, line: "S8", requires: ["FUZZ"], title: "The vault against an independent check", screens: [term("fuzz-term", "fuzz-verify", { rows: { kind: "fuzz-totals" } })] },
      { id: "S9", seconds: 11.3, line: "S9", title: "Any of the agent's Decisions, checked from its bytes", screens: [term("verify-term", "verify-decision", { decision: 8 })] },
      // S10's line ends inside its own shot, so its caption runs to its last word (film review of 2 Dec).
      { id: "S10", seconds: 11.1, line: "S10", title: "Who has briefed the agent", screens: [PROOF] },
      { id: "End", seconds: 4.5, line: null, caption: false, title: "End card", screens: [endCard(4.5)] },
    ]),
  }),
});

export const PLAN_IDS = Object.freeze(Object.keys(PLANS));

/** A plan by id, or throws naming the plans there are. */
export function planOf(id) {
  const plan = /** @type {any} */ (PLANS)[id];
  if (!plan) throw new Error(`no plan ${id}: the plans are ${PLAN_IDS.join(", ")}`);
  return /** @type {Plan} */ (plan);
}

/**
 * The plan as it will be cut with these sources: a shot is kept when each source it `requires` is there and its line
 * fills; otherwise it is cut and says why. Returns the shots kept, each with its filled line text (null for a shot with
 * no line), and the shots cut.
 * @param {Plan} plan @param {{ lines: Record<string, any> }} words @param {Parameters<typeof chooseLine>[1]} sources
 * @param {{ cutUnfilled?: boolean }} [o] cutUnfilled: a line whose CHAIN value is not read yet cuts its shot (a dry
 *   line export before a capture) instead of throwing
 */
export function resolvePlan(plan, words, sources, { cutUnfilled = false } = {}) {
  const kept = [];
  const cut = [];
  for (const shot of plan.shots) {
    const missing = (shot.requires ?? []).filter((s) => /** @type {any} */ (sources)[s] === null || /** @type {any} */ (sources)[s] === undefined);
    if (missing.length > 0) {
      cut.push({ id: shot.id, why: `${missing.join(" and ")} not on main: the shot's documented variant is to cut it` });
      continue;
    }
    if (shot.line === null) {
      kept.push({ ...shot, text: null, variant: null });
      continue;
    }
    const line = words.lines?.[shot.line];
    if (line === undefined) throw new Error(`${plan.id}/${shot.id}: ${plan.words} has no line ${shot.line}`);
    const chosen = chooseLine(line, sources);
    if (chosen.text === null) {
      if (shot.requires?.length || cutUnfilled) {
        cut.push({ id: shot.id, why: chosen.why });
        continue;
      }
      throw new Error(`${plan.id}/${shot.id}: no variant of its line fills (${chosen.why})`);
    }
    kept.push({ ...shot, text: chosen.text, variant: chosen.variant });
  }
  return { shots: kept, cut };
}

/** The shots with their start and end in the cut, each starting where the one before ends. */
export function planTimeline(shots) {
  let start = 0;
  const out = shots.map((shot) => {
    const s = { ...shot, start, end: round(start + shot.seconds) };
    start = s.end;
    return s;
  });
  return { shots: out, total: round(start) };
}

/** The room a shot's line has: from its start through its own end, or through the end of the shot `lineThrough` names. */
export function lineEnd(shot, shots) {
  if (!shot.lineThrough) return shot.end;
  const later = shots.find((s) => s.id === shot.lineThrough);
  return later ? later.end : shot.end;
}

/** What is wrong with a plan, one line each; [] when nothing is. */
export function validatePlan(plan, words) {
  const problems = [];
  const ids = new Set();
  const onGrid = (x) => Math.abs(x * PROMO_FPS - Math.round(x * PROMO_FPS)) < 1e-6;
  const onBar = (x) => Math.abs(x / BAR_SECONDS - Math.round(x / BAR_SECONDS)) < 1e-9;
  for (const shot of plan.shots) {
    const where = `${plan.id}/${shot.id}`;
    if (ids.has(shot.id)) problems.push(`${where}: id used twice`);
    ids.add(shot.id);
    if (!(shot.seconds > XFADE_SECONDS) || !onGrid(shot.seconds)) problems.push(`${where}: ${shot.seconds} s is not a whole number of frames longer than a dissolve`);
    if (plan.bars && !onBar(shot.seconds)) problems.push(`${where}: ${shot.seconds} s is not a whole number of bars, so the music's cut would miss it`);
    if (shot.line !== null && words.lines?.[shot.line] === undefined) problems.push(`${where}: ${plan.words} has no line ${shot.line}`);
    if (shot.lineThrough && !plan.shots.some((s) => s.id === shot.lineThrough)) problems.push(`${where}: lineThrough names no shot ${shot.lineThrough}`);
    for (const s of shot.requires ?? []) if (!["EVALS", "FUZZ"].includes(s)) problems.push(`${where}: requires an unknown source ${s}`);
    if (!Array.isArray(shot.screens) || shot.screens.length === 0) problems.push(`${where}: no screen`);
    for (const screen of shot.screens ?? []) {
      const at = `${where}/${screen.id}`;
      if (screen.kind === "segment") {
        const cap = /** @type {any} */ (CAPTURES)[screen.capture];
        if (!cap || !plan.captures.includes(screen.capture)) problems.push(`${at}: no capture ${screen.capture} in the plan`);
        const ranges = Array.isArray(screen.segment) ? screen.segment : [];
        if (ranges.length === 0) problems.push(`${at}: a segment needs at least one { from, to } range`);
        for (const r of ranges) for (const end of [r.from, r.to]) if (!(typeof end === "number" && end >= 0) && !(end === "end" || (cap && Object.hasOwn(cap.marks ?? {}, end)))) problems.push(`${at}: ${JSON.stringify(end)} is not a time in ms or a mark of ${screen.capture}`);
      } else if (screen.kind === "term") {
        if (!["verify-decision", "fork-evals-verify", "fuzz-verify"].includes(screen.command)) problems.push(`${at}: ${screen.command} is not an allowlisted command`);
        if (screen.command === "verify-decision" && !(Number.isInteger(screen.decision) && screen.decision > 0)) problems.push(`${at}: verify-decision names the recorded Decision it checks`);
        if (typeof words.cards?.term?.[shot.id]?.title !== "string") problems.push(`${at}: ${plan.words} has no cards.term.${shot.id}.title`);
      } else if (screen.kind === "page") {
        if (!screen.path?.startsWith("/")) problems.push(`${at}: a page needs a site path`);
        if (!screen.needs) problems.push(`${at}: a page needs the selector that says it is ready`);
        if (!screen.reads) problems.push(`${at}: a page needs the selector of the words it is about`);
        for (const f of ["tall", "wide"]) if (!screen.frame?.[f]?.scrollTo) problems.push(`${at}: no frame for ${f}`);
        for (const f of ["tall", "wide"]) {
          const sc = screen.scroll ? scrollIn(screen.scroll, f) : null;
          if (sc && !(sc.to && typeof sc.top === "number" && sc.from >= 0 && sc.until > sc.from && sc.until <= shot.seconds)) problems.push(`${at}: a scroll moves to an element, inside the shot (${f})`);
        }
      } else if (screen.kind === "card") {
        if (screen.card !== "end") problems.push(`${at}: unknown card ${screen.card}`);
      } else problems.push(`${at}: unknown kind ${screen.kind}`);
    }
  }
  for (const [id, line] of Object.entries(words.lines ?? {})) if (!plan.shots.some((s) => s.line === id)) problems.push(`${plan.id}: ${plan.words} has a line ${id} no shot says`);
  for (const id of Object.keys(words.lines ?? {})) for (const t of lineTexts(words.lines[id])) if (typeof t !== "string" || t.trim() === "") problems.push(`${plan.id}/${id}: an empty line`);
  const { total } = planTimeline(plan.shots);
  if (total < plan.seconds.min || total > plan.seconds.max) problems.push(`${plan.id} lasts ${total} s, not ${plan.seconds.min} to ${plan.seconds.max} s`);
  const last = plan.shots.at(-1);
  if (!last?.screens.some((s) => s.kind === "card" && s.card === "end")) problems.push(`${plan.id} must end on the end card`);
  // Every variant the plan documents (a source missing on main) must still be a cut of the plan's length.
  for (const gone of plan.variants) {
    const t = planTimeline(plan.shots.filter((s) => !(s.requires ?? []).some((r) => gone.includes(r)))).total;
    if (t < plan.seconds.min || t > plan.seconds.max) problems.push(`${plan.id} without ${gone.join(" and ")} lasts ${t} s, not ${plan.seconds.min} to ${plan.seconds.max} s`);
  }
  return problems;
}

/**
 * The film time of a segment end: a number of ms, a mark's time, or "end" (the capture's last frame). Throws on a mark
 * the capture never saw: the shot would show the wrong part.
 * @param {number | string} end @param {{ marks: Record<string, number | null>, filmedMs: number }} capture
 */
export function segmentTime(end, capture) {
  if (typeof end === "number") return end;
  if (end === "end") return capture.filmedMs;
  const t = capture.marks[end];
  if (typeof t !== "number") throw new Error(`the capture never showed its mark ${end}`);
  return t;
}

/**
 * The frames of a capture a shot shows: each range's frames in order (frame k is at k / fps s), at most the shot's own
 * frames; the shot holds the last one for the rest (lib/freeze.mjs heldFrames counts that hold).
 * @param {{ frames: string[], marks: Record<string, number | null>, filmedMs: number }} capture
 * @param {{ from: number | string, to: number | string }[]} ranges @param {number} seconds
 */
export function segmentFrames(capture, ranges, seconds, fps = PROMO_FPS) {
  const max = Math.round(seconds * fps);
  const out = [];
  for (const r of ranges) {
    const a = Math.max(0, Math.round((segmentTime(r.from, capture) / 1000) * fps));
    const b = Math.min(capture.frames.length, Math.round((segmentTime(r.to, capture) / 1000) * fps));
    if (b <= a) throw new Error(`the range ${JSON.stringify(r)} holds no frame of the capture`);
    out.push(...capture.frames.slice(a, b));
  }
  return out.slice(0, max);
}

/**
 * Whether a capture's frame loop stops after frame k (filmed at `atMs`), the rule film/promo/film-loop.mjs applies:
 * - with `until` (filmUntil): once its selector has shown (`seenAt`, the film time it first showed) and `dwell` ms
 *   more have passed, or at `max` s, never because the animations ended;
 * - with a stepped `scrollUntil` (ms): not before the scroll has landed;
 * - otherwise once every animation has ended (`ended`), as lib/promo.mjs's shots do.
 * The loop also stops at the shot's last frame, which the caller checks.
 * @param {{ k: number, atMs: number, ended: boolean, until?: { dwell: number, max: number } | null, seenAt?: number | null, scrollUntil?: number | null }} o
 */
export function stopAfter({ k, atMs, ended, until = null, seenAt = null, scrollUntil = null }) {
  if (k === 0) return false;
  if (until) return (seenAt !== null && atMs >= seenAt + until.dwell) || atMs >= until.max * 1000;
  if (scrollUntil !== null && atMs < scrollUntil) return false;
  return ended;
}

/**
 * A page shot's stepped scroll in one format: its `to` and `top`, overridden by its `tall` or `wide` key when it has one.
 * @param {{ to: string, top: number, from: number, until: number, tall?: { to?: string, top?: number }, wide?: { to?: string, top?: number } }} scroll @param {string} format
 */
export function scrollIn(scroll, format) {
  const { tall, wide, ...base } = scroll;
  const own = format === "tall" ? tall : format === "wide" ? wide : undefined;
  return { ...base, ...(own ?? {}) };
}

/** The eased position of a stepped scroll at film time t (s): smoothstep from 0 at `from` to 1 at `until`. */
export function scrollProgress(t, scroll) {
  const x = Math.min(1, Math.max(0, (t - scroll.from) / (scroll.until - scroll.from)));
  return x * x * (3 - 2 * x);
}

function round(n) {
  return Math.round(n * 1e6) / 1e6;
}
