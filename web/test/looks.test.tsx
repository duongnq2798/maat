import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Looks } from "@/components/sections/Looks";
import { along, DOT_STROKES, dotDashes, RING_MINUTES } from "@/components/sections/looks-clock";
import { DAY_FRAMES, DOTS } from "@/components/sections/PaperSectionMotion";
import { SECTION_CSS } from "@/components/sections/section-css";
import { localTime, sessionWindow } from "@/content/calendar";
import { DECISION_PAGES } from "@/content/decision-pages";
import tally from "@/content/generated/journal-tally.json" with { type: "json" };
import { etWhen } from "@/content/hero-finding";
import {
  CLOCK,
  clockRings,
  LOOK_DAYS,
  LOOK_DECISIONS,
  LOOKS_CAPTION,
  LOOKS_CLOCK,
  LOOKS_FOOTNOTE,
  LOOKS_LEDE,
  LOOKS_MOMENTS,
  LOOKS_PATH,
  LOOKS_SOURCE,
  LOOKS_TITLE,
  moments,
  type Round,
} from "@/content/looks";
import { senderKind } from "@/content/weighbook";

// 03 #looks, the sky clock (paper redesign, PLAN section 2, "03 #looks", and PR 6): every number recounted from the
// journal tally's per-round array and the record, never from the prototype's snapshot (the journal keeps growing).

const text = (el: Element) => (el.textContent ?? "").replace(/ /g, " ").replace(/\s+/g, " ").trim();
const rounds = tally.rounds as unknown as Round[];
const asOf = Math.floor(Date.parse(tally.asOf) / 1000);
const n = (x: number) => x.toLocaleString("en-US");
const kindOf = (r: Round) => (r[1] > 0 ? "ask" : r[2] ? "wait" : "hold");
const claude = DECISION_PAGES.filter((p) => senderKind(p) === "claude");

describe("the journal's words", () => {
  it("heads the section 03 The agent's journal, with the rounds and the holds, the holds in Base Blue", () => {
    expect(LOOKS_TITLE).toBe(`Looked ${n(tally.runs.n)} times. Chose not to trade ${n(tally.runs.holds)}.`);
    const { container } = render(<Looks />);
    const s = container.querySelector("section#looks")!;
    expect(s).toHaveAttribute("data-paper-section");
    expect(text(s.querySelector(".ps-meta p")!)).toBe("03 The agent's journal");
    expect(s.querySelector(".ps-meta a")).toHaveAttribute("href", LOOKS_PATH.href);
    expect(text(screen.getByRole("heading", { level: 2 }))).toBe(LOOKS_TITLE);
    expect(text(s.querySelector('h2 [data-tone="yes"]')!)).toBe(`Chose not to trade ${n(tally.runs.holds)}.`);
  });

  it("leads with the closed-market waits, then the next morning's proposal and what the vault said to it, from the record", () => {
    const waits = `${n(tally.runs.declined.closed)} times the rebalance rule said trade while NYSE was closed; Claude waited.`;
    expect(LOOKS_LEDE.startsWith(waits)).toBe(true);
    // Decisions 4 and 5 came from the first proposing round after Thanksgiving night, in Friday's session.
    const first = rounds.find((r) => r[2] === 1)!;
    const next = rounds.find((r) => r[1] > 0 && localTime(r[0]).etDay === localTime(first[0]).etDay + 1)!;
    const at = localTime(next[0]);
    expect(at.minuteOfDay).toBeGreaterThanOrEqual(sessionWindow(at.etDay)!.openMin);
    const sent = claude.filter((p) => p.log.blockTime >= next[0] && p.log.blockTime - next[0] <= 900);
    expect(sent.every((p) => p.row.allowed)).toBe(true);
    expect(LOOKS_LEDE).toBe(
      `${waits} The next morning, with NYSE open, it proposed again, and the vault allowed ${sent.map((p) => `№ ${p.n}`).join(" and ")}.`,
    );
  });

  it("says where the rounds come from, as of when, how many failed, proposed and were sent, and how often a round runs", () => {
    const at = etWhen(asOf).replace(/ ([ap]m)/, " $1");
    expect(LOOKS_SOURCE).toBe(
      `Public agent journal, as of ${at} New York. ${n(tally.runs.n)} rounds, ${tally.runs.failed} failed; ${tally.runs.proposing} of them proposed ${tally.runs.proposals} trades, ${tally.sent.round} sent to the vault. A round every ${tally.runs.cadence.sessionMin} minutes while NYSE is open, every hour otherwise.`,
    );
  });

  it("puts the owner's Decisions before the journal in the footnote, and keeps the probes and the bill out of the rounds", () => {
    const before = DECISION_PAGES.filter((p) => p.log.blockTime < rounds[0]![0]);
    expect(before.map((p) => senderKind(p))).toEqual(before.map(() => "owner"));
    expect(LOOKS_FOOTNOTE).toContain(`Decisions ${before.map((p) => p.n).join(" and ")} (`);
    expect(LOOKS_FOOTNOTE).toContain("sent by the owner by hand) came before the journal starts.");
    expect(LOOKS_FOOTNOTE).toContain("The probes and the bill are not rounds");
  });
});

describe("the moments", () => {
  it("list the closed-market waits as one run per night, and every proposing round, oldest first", () => {
    const waits = LOOKS_MOMENTS.filter((m) => m.kind === "waits");
    expect(waits.reduce((s, m) => s + (m.kind === "waits" ? m.waits : 0), 0)).toBe(tally.runs.declined.closed);
    const ws = rounds.filter((r) => r[2] === 1);
    const short = (t: number) => {
      const [d, c] = etWhen(t).split(", ");
      return `${d!.split(" ")[0]} ${c}`;
    };
    expect(waits[0]).toMatchObject({ when: `${short(ws[0]![0])} → ${short(ws.at(-1)![0])}`, waits: ws.length });
    const sent = LOOKS_MOMENTS.filter((m) => m.kind === "sent");
    expect(sent.map((m) => m.at)).toEqual(rounds.filter((r) => r[1] > 0).map((r) => r[0]));
    expect(sent.map((m) => m.when)).toEqual(rounds.filter((r) => r[1] > 0).map((r) => etWhen(r[0])));
    expect(LOOKS_MOMENTS.map((m) => m.at)).toEqual([...LOOKS_MOMENTS.map((m) => m.at)].sort((a, b) => a - b));
  });

  it("name every Decision of Claude's once, as the record answered it, and nothing the journal did not send", () => {
    expect(LOOK_DECISIONS.map((d) => d.n)).toEqual(claude.map((p) => p.n));
    expect(LOOK_DECISIONS).toHaveLength(tally.sent.round);
    for (const d of LOOK_DECISIONS) {
      const p = claude.find((x) => x.n === d.n)!;
      expect(d).toEqual({ n: p.n, href: `/ledger/${p.n}`, word: p.row.allowed ? "Yes" : "No", tone: p.row.allowed ? "yes" : "no" });
    }
    const { container } = render(<Looks />);
    const list = container.querySelector("[data-moments]")!;
    expect([...list.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toEqual(claude.map((p) => `/ledger/${p.n}`));
    expect([...list.querySelectorAll("[data-tone]")].map(text)).toEqual(LOOK_DECISIONS.map((d) => d.word));
    expect(text(list)).not.toMatch(/because|why|reason/i);
  });

  it("throw when the journal's sends or waits disagree with the moments", () => {
    expect(() => moments(rounds, tally.sent.round + 1, tally.runs.declined.closed)).toThrow(/send/);
    expect(() => moments(rounds, tally.sent.round, tally.runs.declined.closed - 1)).toThrow(/wait/);
    expect(moments(rounds, tally.sent.round, tally.runs.declined.closed)).toEqual(LOOKS_MOMENTS);
  });

  it("say when a round proposed more trades than it sent", () => {
    const { container } = render(<Looks />);
    const partial = LOOKS_MOMENTS.filter((m) => m.kind === "sent" && m.decisions.length < m.asked);
    expect(partial.length).toBeGreaterThan(0);
    const asked = [...container.querySelectorAll("[data-asked]")].map(text);
    expect(asked).toEqual(partial.map((m) => (m.kind === "sent" ? `${m.decisions.length} of ${m.asked} proposed` : "")));
  });
});

describe("the sky clock", () => {
  it("draws one ring per New York day, the first round's day at the centre to the asOf day at the edge, none missing", () => {
    const first = localTime(rounds[0]![0]).etDay;
    const last = localTime(asOf).etDay;
    expect(LOOKS_CLOCK.rings).toHaveLength(last - first + 1);
    expect(LOOKS_CLOCK.rings.map((r) => r.iso)).toEqual(LOOK_DAYS.map((d) => d.iso));
    expect(LOOKS_CLOCK.rings[0]!.r).toBe(CLOCK.r0);
    expect(LOOKS_CLOCK.rings.at(-1)!.r).toBeCloseTo(CLOCK.r1, 6);
    const { container } = render(<Looks />);
    expect(container.querySelectorAll("[data-dots] .lc-ring")).toHaveLength(LOOK_DAYS.length);
    expect(LOOKS_CAPTION).toBe(
      `One dot per round at its New York time, midnight at the top. One ring per day, ${LOOK_DAYS[0]!.label} at the centre, ${LOOK_DAYS.at(-1)!.label} at the edge.`,
    );
  });

  it("draws NYSE's session as a band on each trading day only, from the calendar: none on Thanksgiving or a weekend", () => {
    const { container } = render(<Looks />);
    const trading = LOOK_DAYS.filter((d) => sessionWindow(localTime(Date.parse(`${d.iso}T17:00:00Z`) / 1000).etDay) !== undefined);
    expect(trading.length).toBeGreaterThan(0);
    expect(LOOK_DAYS.find((d) => d.holiday === "Thanksgiving")?.session).toBeNull();
    expect([...container.querySelectorAll("[data-dots] .lc-sess path")].map((p) => p.getAttribute("data-day"))).toEqual(trading.map((d) => d.iso));
    // The band stays narrower than the gap between two rings, however many days the journal grows to.
    const w = Number(container.querySelector("[data-dots] .lc-sess")!.getAttribute("stroke-width"));
    expect(w).toBeLessThan(LOOKS_CLOCK.step);
  });

  it("draws one dot per round on its day's ring at its minute: hollow where it held, ember where it waited, blue where Claude proposed", () => {
    const { container } = render(<Looks />);
    const days = [...container.querySelectorAll("[data-dots] .lc-r > g")];
    // One group a day that has rounds, from the centre out.
    expect(days.map((g) => g.getAttribute("data-day"))).toEqual(LOOK_DAYS.filter((d) => d.looks > 0).map((d) => d.iso));
    const want = new Map<string, number[]>();
    for (const r of rounds) {
      const at = localTime(r[0]);
      const key = `${LOOK_DAYS[at.etDay - localTime(rounds[0]![0]).etDay]!.iso} ${kindOf(r)}`;
      want.set(key, [...(want.get(key) ?? []), along(at.minuteOfDay)]);
    }
    const got = new Map<string, number[]>();
    let total = 0;
    for (const g of days)
      for (const [kind, strokes] of Object.entries(DOT_STROKES)) {
        const paths = strokes.map((c) => g.querySelector(`path.${c}`));
        if (paths.every((x) => x === null)) continue;
        // Every stroke of a kind draws the same dots, and each path is a whole ring of a minute a unit.
        const [first] = paths;
        for (const x of paths) {
          expect(x!.getAttribute("stroke-dasharray")).toBe(first!.getAttribute("stroke-dasharray"));
          expect(x!.getAttribute("pathLength")).toBe(String(RING_MINUTES));
        }
        // Decode the dashes: each zero-length dash is a dot, the pattern starting at -offset and adding each gap.
        const nums = first!.getAttribute("stroke-dasharray")!.split(" ").map(Number);
        expect(nums.filter((_, k) => k % 2 === 0).every((x) => x === 0)).toBe(true);
        const gaps = nums.filter((_, k) => k % 2 === 1);
        expect(gaps.reduce((a, b) => a + b, 0)).toBe(RING_MINUTES);
        let at = -Number(first!.getAttribute("stroke-dashoffset"));
        const pos = gaps.map((gap) => {
          const p = at;
          at += gap;
          return p;
        });
        expect(Number(first!.getAttribute("data-n"))).toBe(pos.length);
        total += pos.length;
        got.set(`${g.getAttribute("data-day")} ${kind}`, pos);
      }
    expect(total).toBe(tally.runs.n);
    expect([...got.keys()].sort()).toEqual([...want.keys()].sort());
    for (const [key, pos] of got) expect(pos, key).toEqual([...want.get(key)!].sort((a, b) => a - b));
    const sum = (k: string) => [...got].filter(([key]) => key.endsWith(k)).reduce((s, [, p]) => s + p.length, 0);
    expect([sum(" wait"), sum(" ask"), sum(" hold")]).toEqual([tally.runs.declined.closed, tally.runs.proposing, tally.runs.holds - tally.runs.declined.closed]);
  });

  it("puts a dash at each given minute, the pattern starting at the first and running back round to it", () => {
    expect(dotDashes([570, 585, 600])).toEqual({ array: "0 15 0 15 0 1410", offset: -210 });
    // 6 am is where a ring starts; a round before it sits near the ring's end.
    expect(dotDashes([300, 360])).toEqual({ array: "0 1380 0 60", offset: -0 });
    expect(() => dotDashes([])).toThrow();
  });

  it("sets each dot on its day's ring at its New York minute, midnight at the top, running clockwise", () => {
    for (const d of LOOKS_CLOCK.dots) {
      const at = localTime(d.ts);
      const ring = LOOKS_CLOCK.rings[at.etDay - localTime(rounds[0]![0]).etDay]!;
      expect(Math.hypot(d.x - CLOCK.c, d.y - CLOCK.c)).toBeCloseTo(ring.r, 6);
      const minute = ((Math.atan2(d.y - CLOCK.c, d.x - CLOCK.c) + Math.PI / 2 + 2 * Math.PI) % (2 * Math.PI)) * (1440 / (2 * Math.PI));
      expect(Math.abs(minute - at.minuteOfDay) % 1440).toBeLessThan(1e-6);
    }
    expect(() => clockRings(rounds, rounds[0]![0] - 3 * 86_400)).toThrow(/outside/);
  });

  it("is labelled by its one sentence, keys every dot in words, and lists every day's counts in a visually hidden table", () => {
    const { container } = render(<Looks />);
    const fig = container.querySelector("figure[data-looks]")!;
    const img = fig.querySelector('[role="img"]')!;
    expect(text(fig.querySelector(`#${img.getAttribute("aria-labelledby")}`)!)).toBe(LOOKS_CAPTION);
    expect([...fig.querySelectorAll("[data-looks-key] li")].map(text)).toEqual(["held", "waited: NYSE closed", "proposed a trade", "NYSE open"]);
    const table = container.querySelector("#looks table")!;
    expect(table.closest(".sr-only")).not.toBeNull();
    const rows = [...table.querySelectorAll("tbody tr")];
    expect(rows).toHaveLength(LOOK_DAYS.length);
    expect(rows.map((r) => [...r.querySelectorAll("td")].map((c) => Number(text(c).replace(/,/g, ""))))).toEqual(
      LOOK_DAYS.map((d) => [d.looks, d.holds - d.waits, d.waits, d.proposing]),
    );
    const sum = (k: number) => rows.reduce((s, r) => s + Number(text(r.querySelectorAll("td")[k]!)), 0);
    expect([sum(0), sum(1) + sum(2), sum(2), sum(3)]).toEqual([tally.runs.n, tally.runs.holds, tally.runs.declined.closed, tally.runs.proposing]);
  });

  it("is server-drawn, its days of dots fade in once on first view, and nothing moves under reduced motion", () => {
    const src = readFileSync(join(__dirname, "..", "components/sections/Looks.tsx"), "utf8");
    expect(src).not.toMatch(/^["']use client["']/m);
    expect(src).not.toMatch(/useEffect|animate\(/);
    expect(DOTS).toEqual({ duration: 560, delay: 120, stagger: 120, scale: 0.94 });
    expect(DAY_FRAMES).toEqual([{ opacity: 0, transform: "scale(0.94)" }, { opacity: 1, transform: "none" }]);
    expect(SECTION_CSS).toContain(".ps[data-armed] [data-dots]:not([data-shown]) .lc-r>g{opacity:0}");
  });
});

describe("the dots' one fade", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    document.body.innerHTML = "";
  });

  function moving(top: number, reduce = false) {
    const observers: { cb: IntersectionObserverCallback; els: Element[] }[] = [];
    vi.stubGlobal("matchMedia", () => ({ matches: reduce }));
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        els: Element[] = [];
        constructor(cb: IntersectionObserverCallback) {
          observers.push({ cb, els: this.els });
        }
        observe(el: Element) {
          this.els.push(el);
        }
        unobserve() {}
        disconnect() {}
      },
    );
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(() => ({ top }) as DOMRect);
    const animate = vi.fn();
    (SVGElement.prototype as unknown as { animate: unknown }).animate = animate;
    const see = (el: Element) =>
      act(() => observers.forEach((o) => o.els.includes(el) && o.cb([{ isIntersecting: true, target: el } as IntersectionObserverEntry], {} as IntersectionObserver)));
    return { animate, see };
  }

  it("fades each day's dots in once, from the centre out, 120 ms apart, the first time the clock is seen", () => {
    const { animate, see } = moving(5000);
    render(<Looks />);
    const s = document.getElementById("looks")!;
    expect(s).toHaveAttribute("data-armed");
    const clock = s.querySelector<HTMLElement>("[data-dots]")!;
    expect(clock).not.toHaveAttribute("data-shown");
    see(clock);
    expect(clock).toHaveAttribute("data-shown");
    const days = LOOK_DAYS.filter((d) => d.looks > 0);
    expect(animate).toHaveBeenCalledTimes(days.length);
    animate.mock.calls.forEach(([frames, t], j) => {
      expect(frames).toEqual(DAY_FRAMES);
      expect(t).toEqual({ duration: DOTS.duration, delay: DOTS.delay + DOTS.stagger * j, easing: "cubic-bezier(0.16, 1, 0.3, 1)", fill: "backwards" });
    });
  });

  it("keeps the final frame on screen at hydration and under reduced motion", () => {
    let m = moving(200);
    render(<Looks />);
    expect(document.getElementById("looks")).not.toHaveAttribute("data-armed");
    expect(m.animate).not.toHaveBeenCalled();
    document.body.innerHTML = "";
    vi.unstubAllGlobals();
    m = moving(5000, true);
    render(<Looks />);
    expect(document.getElementById("looks")).not.toHaveAttribute("data-armed");
    expect(m.animate).not.toHaveBeenCalled();
  });
});

describe("where the journal stands", () => {
  it("follows the film on the landing", () => {
    const page = readFileSync(join(__dirname, "..", "app/(site)/page.tsx"), "utf8");
    expect(page.indexOf("<Looks />")).toBeGreaterThan(page.indexOf("<Film />"));
  });
});
