import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { dayTicks, LINE_H, linePoints, RoundsLine, STAMP_ROOM, stampPlaces } from "@/components/sections/RoundsLine";
import { roundsLabel, Weighbook } from "@/components/sections/Weighbook";
import { localTime } from "@/content/calendar";
import tally from "@/content/generated/journal-tally.json";
import { etHourOf, ROUNDS, STAMPS } from "@/content/weighbook";

const HOUR = 3600;

describe("the rounds line (components/sections/RoundsLine.tsx)", () => {
  it("keeps a point only where the count changes, so a plateau is one segment", () => {
    expect(linePoints([1, 1, 1, 4, 4, 4, 1, 1])).toEqual([
      [0.5, 15.5],
      [2.5, 15.5],
      [3.5, 2],
      [5.5, 2],
      [6.5, 15.5],
      [7.5, 15.5],
    ]);
    // A missing hour is a 0, drawn on the floor.
    expect(linePoints([1, 0, 1]).map(([, y]) => y)).toEqual([LINE_H - (LINE_H - 2) / 1, LINE_H, LINE_H - (LINE_H - 2) / 1]);
  });

  it("draws the journal tally's hours: every change point of perHour, nothing typed", () => {
    const pts = linePoints(tally.perHour);
    const max = Math.max(...tally.perHour);
    // Every point is an hour's real count, and every hour where the count changes has its point.
    for (const [x, y] of pts) expect(LINE_H - ((tally.perHour[x - 0.5]! / max) * (LINE_H - 2))).toBeCloseTo(y, 2);
    const changes = tally.perHour.flatMap((v, i, a) => (i > 0 && v !== a[i - 1] ? [i - 1, i] : []));
    for (const i of changes) expect(pts.some(([x]) => x === i + 0.5), `hour ${i}`).toBe(true);
    const { container } = render(<RoundsLine perHour={tally.perHour} hour0={tally.hour0} stamps={STAMPS} label="x" />);
    expect(container.querySelector("svg")!.getAttribute("viewBox")).toBe(`0 0 ${tally.perHour.length} ${LINE_H}`);
    expect(container.querySelector("svg")!.getAttribute("preserveAspectRatio")).toBe("none");
    expect(container.querySelector(".wb-path")!.getAttribute("d")).toBe(`M${pts.map(([x, y]) => `${x} ${y}`).join("L")}`);
  });

  it("ticks each New York midnight in the window", () => {
    const ticks = dayTicks(tally.hour0, tally.perHour.length);
    // tally.hour0 is a New York wall-clock hour: hour i starts at the unix second whose New York time is midnight + i.
    const startOf = (i: number) => {
      const local = (tally.hour0 + i) * HOUR;
      return [4 * HOUR, 5 * HOUR].map((o) => local + o).find((t) => localTime(t).etDay * 86_400 + localTime(t).minuteOfDay * 60 === local)!;
    };
    for (const t of ticks) expect(localTime(startOf(t.x)).minuteOfDay).toBe(0);
    const midnights = tally.perHour.map((_, i) => i).filter((i) => i > 0 && localTime(startOf(i)).minuteOfDay === 0);
    expect(ticks.map((t) => t.x)).toEqual(midnights);
    expect(ticks.length).toBeGreaterThan(0);
  });

  it("stamps each recorded Decision in the window by its block time, its shape by the vault's answer", () => {
    const { container } = render(<RoundsLine perHour={ROUNDS.perHour} hour0={ROUNDS.hour0} stamps={STAMPS} label="x" />);
    const stamps = [...container.querySelectorAll<HTMLElement>("[data-stamp]")];
    expect(stamps.map((s) => [Number(s.getAttribute("data-n")), s.getAttribute("data-stamp")])).toEqual(
      STAMPS.map((s) => [s.n, s.allowed ? "allowed" : "refused"]),
    );
    const places = stampPlaces(STAMPS, ROUNDS.hour0, ROUNDS.perHour.length);
    stamps.forEach((el, i) => expect(el.style.left).toBe(`${places[i]!.left}%`));
    // Each sits in its New York hour: the first round's hour is the tally's hour0.
    const firstRound = Math.floor(Date.parse(tally.runs.first) / 1000);
    for (const p of places) expect(p.left).toBeCloseTo(((p.t - firstRound) / HOUR + (etHourOf(firstRound) - ROUNDS.hour0)) / ROUNDS.perHour.length * 100, 1);
    expect(Math.floor(etHourOf(firstRound))).toBe(ROUNDS.hour0);
    // Two in one hour stack, the later one a step under the first.
    expect(stampPlaces([{ n: 1, t: 10, allowed: true }, { n: 2, t: 20, allowed: false }], 0, 4).map((p) => p.step)).toEqual([0, 1]);
  });

  it("stacks stamps by how close they are drawn, not by their hour, so none covers another", () => {
    // 12:58 and 13:01 in New York, three minutes apart in two hours, on a week-long line: one sits above the other.
    const noon = Date.parse("2026-11-27T17:00:00Z") / 1000;
    const hour0 = Math.floor(etHourOf(noon)) - 50;
    const close = stampPlaces(
      [
        { n: 6, t: noon - 120, allowed: true },
        { n: 7, t: noon + 60, allowed: false },
      ],
      hour0,
      150,
    );
    expect(Math.floor(etHourOf(noon - 120))).not.toBe(Math.floor(etHourOf(noon + 60)));
    expect(close.map((p) => p.step)).toEqual([0, 1]);
    // A third close one climbs over both; one far off stays on the line.
    const three = stampPlaces(
      [
        { n: 1, t: noon, allowed: true },
        { n: 2, t: noon + 60, allowed: true },
        { n: 3, t: noon + 120, allowed: false },
        { n: 4, t: noon + 40 * HOUR, allowed: true },
      ],
      hour0,
      150,
    );
    expect(three.map((p) => p.step)).toEqual([0, 1, 2, 0]);
    // No two of this build's stamps share a place.
    const places = stampPlaces(STAMPS, ROUNDS.hour0, ROUNDS.perHour.length);
    for (const [i, a] of places.entries())
      for (const b of places.slice(i + 1)) if (a.step === b.step) expect(Math.abs(a.left - b.left)).toBeGreaterThanOrEqual(STAMP_ROOM);
  });

  it("reads to a screen reader with the row's own numbers", () => {
    const { container } = render(<Weighbook />);
    const img = container.querySelector('[role="img"]')!;
    const label = img.getAttribute("aria-label")!;
    expect(label).toBe(roundsLabel());
    expect(label).toContain(`${ROUNDS.n.toLocaleString("en-US")} rounds`);
    expect(label).toContain(`at most ${Math.max(...ROUNDS.perHour)} an hour`);
    const allowed = STAMPS.filter((s) => s.allowed).length;
    expect(label).toContain(`Marked: the agent's own ${STAMPS.length} Decisions on Base this build records in that time, ${allowed} allowed and ${STAMPS.length - allowed} refused.`);
    // The drawing itself is hidden from it, and so are the day names and the stamps.
    expect(img.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    for (const el of img.querySelectorAll(".wb-day, .wb-stamp")) expect(el).toHaveAttribute("aria-hidden", "true");
  });
});
