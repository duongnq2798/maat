import { readFileSync } from "node:fs";
import { act, render } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Hero } from "@/components/sections/Hero";
import { RecordedSigilMark } from "@/components/ui/Sigil";
import {
  dayLine,
  dayTransforms,
  STAGE,
  STAGE_MOTION,
  STAGE_PAIR,
  stageDecision,
  stageLine,
  stageWords,
} from "@/content/hero-stage";
import { CADENCE, FIRST, nextOf, PICK_HOLD, startHero, TUNE, weighTimes } from "@/lib/motion/hero-scale";
import { simulate } from "@/lib/motion/scale-spring";
import { REFUSED_TILT, SCENE } from "@/lib/motion/stage-geometry";

// The hero's replay (paper redesign, PLAN PR 3 and section 5): the motion island writes onto the stage the server drew,
// with words computed by the same functions as the posed frame, on the prototype's beats.

const text = (el: Element) => (el.textContent ?? "").replace(/ /g, " ").replace(/\s+/g, " ").trim();

describe("the rows the island weighs", () => {
  it("holds one row per recorded Decision, worded as the server words the posed frame", () => {
    expect(STAGE_MOTION.map((r) => r.n)).toEqual(STAGE.map((d) => d.n));
    for (const d of STAGE) {
      const r = STAGE_MOTION.find((x) => x.n === d.n)!;
      const w = stageWords(d);
      const day = dayLine(d);
      expect(r).toEqual({
        n: d.n,
        tone: d.tone,
        word: d.word,
        chip: d.chip,
        short: d.chipShort,
        lamps: d.lamps,
        line: stageLine(d),
        href: `/ledger/${d.n}`,
        a: w.a,
        b: w.b,
        s: w.s,
        label: day.label,
        band: dayTransforms(d).band,
        pin: dayTransforms(d).pin,
        time: day.time,
      });
    }
  });

  it("slides the day from Thanksgiving, closed all day, to the next morning's early-close session", () => {
    const [no, yes] = STAGE_PAIR.map((n) => STAGE_MOTION.find((r) => r.n === n)!);
    expect(no!.label).toBe("Thanksgiving: closed all day");
    expect(no!.band).toContain("scaleX(0)");
    expect(yes!.label).toBe("NYSE open 9:30 am–1:00 pm, early close");
    expect(yes!.band).toBe(`translateX(${((570 / 1440) * 100).toFixed(3)}%) scaleX(${(210 / 1440).toFixed(4)})`);
    expect(yes!.time).toBe("10:15 am");
  });
});

describe("the weighing's beats (PLAN section 5)", () => {
  it("answers after the last lamp it lights, 120 ms apart from 730 ms, and a bill 480 ms after the landing", () => {
    expect(weighTimes(stageDecision(3).lamps)).toEqual({ lit: 4, tip: 1270, end: 3670 });
    expect(weighTimes(stageDecision(4).lamps)).toEqual({ lit: 9, tip: 1870, end: 4270 });
    expect(weighTimes(stageDecision(9).lamps)).toEqual({ lit: 0, tip: 1110, end: 3510 });
  });

  it("lands the pair's 'Yes.' at about 3.3 s, then holds each answer at least 4.4 s", () => {
    expect(FIRST + weighTimes(stageDecision(STAGE_PAIR[1]).lamps).tip).toBe(3370);
    for (const d of STAGE) expect(CADENCE - weighTimes(d.lamps).tip).toBeGreaterThanOrEqual(4400);
    expect(PICK_HOLD).toBe(15000);
  });

  it("alternates the pair, and after a pick or off the pair starts again at the pair's refusal", () => {
    expect(nextOf(STAGE_PAIR, 3, false)).toBe(4);
    expect(nextOf(STAGE_PAIR, 4, false)).toBe(3);
    expect(nextOf(STAGE_PAIR, 7, false)).toBe(3);
    expect(nextOf(STAGE_PAIR, 4, true)).toBe(3);
  });

  it("reuses the one spring, tuned: it holds the pose until the landing, dips, and rests level or tipped back, at 30 Hz", () => {
    for (const refused of [true, false]) {
      const { tip, end } = weighTimes(refused ? "PPPFSSSSS" : "PPPPPPPPP");
      const from = { th: refused ? 0 : REFUSED_TILT, tv: 0, u: [0, 0] as [number, number], v: [0, 0] as [number, number] };
      const f = simulate(from, refused, tip, end, TUNE);
      expect(f).toHaveLength(Math.floor((end * 240) / 1000 / 8) + 1);
      // Before the order lands at 630 ms, the beam holds where it was.
      expect(Math.abs(f[Math.floor(600 / (1000 / 30))]!.th - from.th)).toBeLessThan(0.002);
      expect(f[f.length - 1]!.th).toBeCloseTo(refused ? REFUSED_TILT : 0, 2);
    }
  });
});

describe("the stamp the island swaps in", () => {
  it("is the tape's own mark redrawn at the stamp's size: the same grammar at 44 px and at 150 px", () => {
    for (const d of STAGE) {
      const small = renderToStaticMarkup(<RecordedSigilMark sigil={d.sigil} tone="paper" size={44} />);
      const big = renderToStaticMarkup(<RecordedSigilMark sigil={d.sigil} tone="paper" size={SCENE.stamp} />);
      expect(small.replace(/width="44" height="44"/, `width="${SCENE.stamp}" height="${SCENE.stamp}"`)).toBe(big);
    }
  });

  it("carries none of the record in its chunk: the island imports the rows' type only", () => {
    const src = readFileSync("lib/motion/hero-scale.ts", "utf8");
    expect(src).toMatch(/^import type \{ StageMotionRow as Row \} from "@\/content\/hero-stage";$/m);
    expect(src).not.toMatch(/^import \{[^}]*\} from "@\/content\//m);
    expect(src).not.toMatch(/data-hs-/);
  });
});

/** Matches media queries as asked: reduced motion on or off. */
function media(reduce: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((q: string) => ({ matches: reduce && q.includes("reduce"), media: q, addEventListener() {}, removeEventListener() {} })),
  );
}

let view: ((v: boolean) => void) | undefined;
beforeEach(() => {
  view = undefined;
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(private cb: (e: { isIntersecting: boolean }[]) => void) {}
      observe() {
        view = (v) => this.cb([{ isIntersecting: v }]);
      }
      disconnect() {}
    },
  );
  // jsdom has no Web Animations: each call returns an animation that can be cancelled.
  Element.prototype.animate = vi.fn(() => ({ cancel() {}, playState: "running" }) as unknown as Animation);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function mount() {
  const { container } = render(<Hero />);
  const stage = container.querySelector<HTMLElement>("[data-stage]")!;
  const tape = container.querySelector<HTMLElement>("[data-tape]")!;
  return { stage, tape, stop: startHero(stage, tape, STAGE_MOTION, STAGE_PAIR) };
}

describe("the island on the server's stage", () => {
  it("under reduced motion hides Pause, runs nothing, and poses a pick at once, announced", () => {
    media(true);
    const { stage, tape, stop } = mount();
    act(() => view!(true));
    expect(stage.querySelector("[data-stage-pause]")).toHaveAttribute("hidden");
    expect(Element.prototype.animate).not.toHaveBeenCalled();
    act(() => tape.querySelector<HTMLButtonElement>('[data-weigh="7"]')!.click());
    const seven = STAGE_MOTION.find((r) => r.n === 7)!;
    expect(stage.dataset.n).toBe("7");
    expect(stage.dataset.weigh).toBe("no");
    expect(stage.querySelector("figcaption")).toHaveAttribute("aria-live", "polite");
    expect(text(stage.querySelector("[data-stage-link]")!)).toBe(seven.line.replace(/ /g, " "));
    expect(stage.querySelector("[data-stage-link]")).toHaveAttribute("href", "/ledger/7");
    expect(text(stage.querySelector("[data-verdict]")!)).toBe("No.");
    expect(text(stage.querySelector("[data-stage-status]")!)).toBe(seven.s);
    expect(stage.hasAttribute("data-aside")).toBe(true);
    expect([...tape.querySelectorAll("[aria-pressed='true']")].map((b) => b.getAttribute("data-weigh"))).toEqual(["7"]);
    expect(Element.prototype.animate).not.toHaveBeenCalled();
    // The stamp is Decision 7's own mark, at the stamp's size, without the id of the tape's group, which the record's tiles
    // draw from and which stays the page's only one.
    const stamp = stage.querySelector("[data-stage-stamp] svg")!;
    expect(stamp.getAttribute("width")).toBe(String(SCENE.stamp));
    expect(stamp.querySelector("[id]")).toBeNull();
    expect(stamp.innerHTML).toBe(tape.querySelector('[data-weigh="7"] svg')!.innerHTML.replace(' id="rt-m7"', ""));
    expect(document.querySelectorAll("#rt-m7")).toHaveLength(1);
    stop();
  });

  it("replays the pair: the first weighing at 1.5 s, the words swapped at 220 ms, the answer at the tip, never announced", () => {
    media(false);
    vi.useFakeTimers();
    vi.spyOn(performance, "now").mockReturnValue(400);
    const { stage, stop } = mount();
    act(() => view!(true));
    expect(stage.querySelector("[data-stage-pause]")).not.toHaveAttribute("hidden");
    act(() => vi.advanceTimersByTime(FIRST - 400));
    expect(stage.dataset.weigh).toBe("reading");
    expect(stage.dataset.n).toBe("3");
    act(() => vi.advanceTimersByTime(220));
    expect(stage.dataset.n).toBe("4");
    expect(text(stage.querySelector("[data-verdict]")!)).toBe("Yes.");
    expect(text(stage.querySelector("[data-day-label]")!)).toBe("NYSE open 9:30 am–1:00 pm, early close");
    expect(stage.hasAttribute("data-aside")).toBe(false);
    act(() => vi.advanceTimersByTime(1870 - 220));
    expect(stage.dataset.weigh).toBe("yes");
    expect(stage.querySelector("[data-stage-lamps]")).toHaveAttribute("data-tone", "yes");
    expect(stage.querySelector("figcaption")).not.toHaveAttribute("aria-live");
    act(() => vi.advanceTimersByTime(CADENCE - 1870 + 220));
    expect(stage.dataset.n).toBe("3");
    stop();
  });

  it("holds on Pause, posed on its answer, and goes on 900 ms after Play", () => {
    media(false);
    vi.useFakeTimers();
    vi.spyOn(performance, "now").mockReturnValue(400);
    const { stage, stop } = mount();
    act(() => view!(true));
    act(() => vi.advanceTimersByTime(FIRST - 400 + 500));
    const pause = stage.querySelector<HTMLButtonElement>("[data-stage-pause]")!;
    act(() => pause.click());
    expect(pause.textContent).toBe("Play");
    expect(stage.hasAttribute("data-held")).toBe(true);
    expect(stage.dataset.weigh).toBe("yes");
    act(() => vi.advanceTimersByTime(20_000));
    expect(stage.dataset.n).toBe("4");
    act(() => pause.click());
    expect(pause.textContent).toBe("Pause");
    act(() => vi.advanceTimersByTime(900));
    expect(stage.dataset.n).toBe("4");
    act(() => vi.advanceTimersByTime(220));
    expect(stage.dataset.n).toBe("3");
    stop();
  });

  it("holds off-screen and resumes 1.4 s after it is back", () => {
    media(false);
    vi.useFakeTimers();
    vi.spyOn(performance, "now").mockReturnValue(400);
    const { stage, stop } = mount();
    act(() => view!(true));
    act(() => view!(false));
    act(() => vi.advanceTimersByTime(10_000));
    expect(stage.dataset.n).toBe("3");
    expect(stage.hasAttribute("data-held")).toBe(true);
    act(() => view!(true));
    act(() => vi.advanceTimersByTime(1400 + 220));
    expect(stage.dataset.n).toBe("4");
    stop();
  });

  it("starts every animation on the timeline's current frame, so the 220 ms swap never lands before the words fade", () => {
    media(false);
    vi.useFakeTimers();
    vi.spyOn(performance, "now").mockReturnValue(400);
    Object.defineProperty(document, "timeline", { value: { currentTime: 1234 }, configurable: true });
    const made: { startTime: number | null }[] = [];
    Element.prototype.animate = vi.fn(() => {
      const a = { cancel() {}, playState: "running", startTime: null as number | null };
      made.push(a);
      return a as unknown as Animation;
    });
    try {
      const { stop } = mount();
      act(() => view!(true));
      act(() => vi.advanceTimersByTime(FIRST - 400 + 220));
      expect(made.length).toBeGreaterThan(10);
      expect(made.every((a) => a.startTime === 1234)).toBe(true);
      stop();
    } finally {
      delete (document as unknown as { timeline?: unknown }).timeline;
    }
  });

  it("hides the tape's tooltip on Escape until the pointer or the focus reaches another cell (WCAG 1.4.13)", () => {
    media(false);
    const { tape, stop } = mount();
    const cell = (n: number) => tape.querySelector(`.rt-cell[data-n="${n}"]`)!;
    const over = (el: Element) => act(() => void el.dispatchEvent(new Event("pointerover", { bubbles: true })));
    const escape = () => act(() => void document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })));
    over(cell(7).querySelector("button")!);
    expect(tape.hasAttribute("data-tipoff")).toBe(false);
    escape();
    expect(tape.hasAttribute("data-tipoff")).toBe(true);
    // Moving within the same cell keeps it hidden; another cell, or a focus, shows tooltips again.
    over(cell(7).querySelector("svg")!);
    expect(tape.hasAttribute("data-tipoff")).toBe(true);
    over(cell(8).querySelector("button")!);
    expect(tape.hasAttribute("data-tipoff")).toBe(false);
    escape();
    act(() => void cell(2).querySelector("button")!.dispatchEvent(new FocusEvent("focusin", { bubbles: true })));
    expect(tape.hasAttribute("data-tipoff")).toBe(false);
    // Stopped, the island no longer listens.
    stop();
    escape();
    expect(tape.hasAttribute("data-tipoff")).toBe(false);
  });

  it("holds the pair 15 s after a pick, then starts again at the refusal, unannounced", () => {
    media(false);
    vi.useFakeTimers();
    vi.spyOn(performance, "now").mockReturnValue(400);
    const { stage, tape, stop } = mount();
    act(() => view!(true));
    act(() => tape.querySelector<HTMLButtonElement>('[data-weigh="9"]')!.click());
    act(() => vi.advanceTimersByTime(220));
    expect(stage.dataset.n).toBe("9");
    expect(text(stage.querySelector("[data-verdict]")!)).toBe("Paid.");
    expect(stage.querySelector("figcaption")).toHaveAttribute("aria-live", "polite");
    act(() => vi.advanceTimersByTime(PICK_HOLD - 220 - 1));
    expect(stage.dataset.n).toBe("9");
    act(() => vi.advanceTimersByTime(1 + 220));
    expect(stage.dataset.n).toBe("3");
    expect(stage.querySelector("figcaption")).not.toHaveAttribute("aria-live");
    stop();
  });
});
