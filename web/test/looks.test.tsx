import { readFileSync } from "node:fs";
import { join } from "node:path";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Looks } from "@/components/sections/Looks";
import { holidayName, localTime, sessionWindow } from "@/content/calendar";
import { DECISION_PAGES } from "@/content/decision-pages";
import tally from "@/content/generated/journal-tally.json" with { type: "json" };
import { etWhen } from "@/content/hero-finding";
import {
  LOOK_DAYS,
  LOOK_DECISIONS,
  LOOKS_FOOTNOTE,
  LOOKS_LEAD,
  LOOKS_PROPOSAL_NOTE,
  LOOKS_RING_NOTE,
  LOOKS_TITLE,
} from "@/content/looks";
import { senderKind } from "@/content/weighbook";

// Looks (Night Hall amendment 1, section 4 L4; chart C1 of section 5): every number recounted from the journal tally's
// per-round array and the record, never from the spec's snapshot (the journal keeps growing).

const text = (el: Element) =>
  (el.textContent ?? "").replace(/ /g, " ").replace(/\s+/g, " ").trim();
const rounds = tally.rounds as unknown as [number, number, number][];
const asOf = Math.floor(Date.parse(tally.asOf) / 1000);
const n = (x: number) => x.toLocaleString("en-US");
const clock = (sec: number) => etWhen(sec).split(", ")[1];
const nb = (c: string) => c.replace(/ ([ap]m)$/, " $1");

describe("the looks' words", () => {
  it("heads the section with the tally's looks and holds", () => {
    expect(LOOKS_TITLE).toBe(
      `Maat's agent looked ${n(tally.runs.n)} times. It chose not to trade ${n(tally.runs.holds)}.`,
    );
    const { container } = render(<Looks />);
    expect(container.querySelector("section#looks")).not.toBeNull();
    expect(text(screen.getByRole("heading", { level: 2 }))).toBe(LOOKS_TITLE);
  });

  it("states the cadence and the asOf time in New York", () => {
    expect(tally.runs.cadence.offMin).toBe(60);
    expect(LOOKS_LEAD).toBe(
      `It looks every hour, and every ${tally.runs.cadence.sessionMin} minutes while NYSE (the New York Stock Exchange) is open. Each tick is one look, New York time, as of ${nb(etWhen(asOf))}.`,
    );
  });

  it("dates the ring note to Thanksgiving night only while every closed-market wait fell on it", () => {
    const rings = rounds.filter((r) => r[2] === 1).map((r) => r[0]);
    expect(rings).toHaveLength(tally.runs.declined.closed);
    const onNight = rings.every((t) => {
      const at = localTime(t);
      const night = localTime(rings[0]!).etDay;
      const open = sessionWindow(night + 1)?.openMin ?? -1;
      // Amendment 1, section 11 (truth, N2): the night runs from 20:00 ET to the next day's open.
      return (
        (at.etDay === night && at.minuteOfDay >= 20 * 60) ||
        (at.etDay === night + 1 && at.minuteOfDay < open)
      );
    });
    const holiday = holidayName(localTime(rings[0]!).etDay);
    const count = n(rings.length);
    if (onNight && holiday !== undefined) {
      expect(LOOKS_RING_NOTE).toBe(
        `${count} times the rebalance rule said trade while NYSE was closed; Claude waited. All ${count} fell on ${holiday} night, from ${nb(clock(rings[0]!)!)} to ${nb(clock(rings.at(-1)!)!)}.`,
      );
      expect(LOOKS_RING_NOTE).toContain("Thanksgiving night");
    } else {
      expect(LOOKS_RING_NOTE).toBe(
        `${count} times the rebalance rule said trade while the market was closed; Claude waited.`,
      );
    }
  });

  it("names the Decisions the proposals became from the record, Claude's only, and never says why one was not sent", () => {
    const claude = DECISION_PAGES.filter((p) => senderKind(p) === "claude").map(
      (p) => p.n,
    );
    expect(LOOK_DECISIONS.map((d) => d.n)).toEqual(claude);
    expect(claude).toHaveLength(tally.sent.round);
    expect(LOOKS_PROPOSAL_NOTE.lead).toBe(
      `${n(tally.runs.proposing)} looks proposed ${n(tally.runs.proposals)} trades; ${n(tally.sent.round)} were sent to the vault and became `,
    );
    const { container } = render(<Looks />);
    const note = container.querySelector("[data-looks-proposals]")!;
    expect(text(note)).toMatch(
      /became Decisions? [\d, ]+(and \d+)?\. The vault /,
    );
    expect(text(note).endsWith(` ${LOOKS_PROPOSAL_NOTE.verdict}`)).toBe(true);
    expect(
      [...note.querySelectorAll("a")].map((a) => a.getAttribute("href")),
    ).toEqual(claude.map((k) => `/ledger/${k}`));
    expect(text(note)).not.toMatch(/because|why|reason/i);
  });

  it("says which of those Decisions the vault refused and which it allowed, from the record, so the ember mark is named", () => {
    const claude = DECISION_PAGES.filter((p) => senderKind(p) === "claude");
    const list = (xs: number[]) =>
      xs.length < 2
        ? xs.join("")
        : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`;
    const refused = claude.filter((p) => !p.row.allowed).map((p) => p.n);
    const allowed = claude.filter((p) => p.row.allowed).map((p) => p.n);
    const want =
      refused.length === 0
        ? "The vault allowed every one."
        : allowed.length === 0
          ? "The vault refused every one."
          : `The vault refused ${list(refused)} and allowed ${list(allowed)}.`;
    expect(LOOKS_PROPOSAL_NOTE.verdict).toBe(want);
  });

  it("puts the owner's Decisions before the journal in the footnote, and keeps the probes and the bill out of the looks", () => {
    const before = DECISION_PAGES.filter(
      (p) => p.log.blockTime < rounds[0]![0],
    );
    expect(before.map((p) => senderKind(p))).toEqual(before.map(() => "owner"));
    expect(LOOKS_FOOTNOTE).toContain(
      `Decisions ${before.map((p) => p.n).join(" and ")} (`,
    );
    expect(LOOKS_FOOTNOTE).toContain(
      "sent by the owner by hand) came before the journal starts.",
    );
    expect(LOOKS_FOOTNOTE).toContain("The probes and the bill are not looks");
    expect(LOOK_DECISIONS.every((d) => d.sigil.sender === "claude")).toBe(true);
  });
});

describe("chart C1, looks by day", () => {
  it("draws one row per New York day, the first look's day to the asOf day, with none missing", () => {
    const first = localTime(rounds[0]![0]).etDay;
    const last = localTime(asOf).etDay;
    expect(LOOK_DAYS).toHaveLength(last - first + 1);
    const { container } = render(<Looks />);
    expect(container.querySelectorAll("[data-looks-day]")).toHaveLength(
      LOOK_DAYS.length,
    );
  });

  it("counts each day's looks from the rounds, and the days sum to the tally", () => {
    const perDay = new Map<number, number>();
    for (const [t] of rounds)
      perDay.set(localTime(t).etDay, (perDay.get(localTime(t).etDay) ?? 0) + 1);
    expect(LOOK_DAYS.map((d) => d.looks)).toEqual([...perDay.values()]);
    const sum = (f: (d: (typeof LOOK_DAYS)[number]) => number) =>
      LOOK_DAYS.reduce((s, d) => s + f(d), 0);
    expect(sum((d) => d.looks)).toBe(tally.runs.n);
    expect(sum((d) => d.holds)).toBe(tally.runs.holds);
    expect(sum((d) => d.ticks.length + d.rings.length)).toBe(tally.runs.holds);
    expect(sum((d) => d.rings.length)).toBe(tally.runs.declined.closed);
    expect(sum((d) => d.proposals.length)).toBe(tally.runs.proposing);
    expect(sum((d) => d.proposals.reduce((s, p) => s + p.asked, 0))).toBe(
      tally.runs.proposals,
    );
  });

  it("shades the session from the calendar: Thanksgiving is one closed row, a weekday has its session", () => {
    const thanks = LOOK_DAYS.find((d) => d.holiday === "Thanksgiving");
    expect(thanks?.session).toBeNull();
    const { container } = render(<Looks />);
    expect(
      container.querySelector(`[data-looks-day="${thanks!.iso}"] .lk-open`),
    ).toBeNull();
    expect(
      text(
        container.querySelector(`[data-looks-day="${thanks!.iso}"] .lk-day`)!,
      ),
    ).toBe(`${thanks!.label} Thanksgiving`);
    for (const d of LOOK_DAYS.filter((x) => x.session !== null))
      expect(
        container.querySelector(`[data-looks-day="${d.iso}"] .lk-open`),
        d.iso,
      ).not.toBeNull();
  });

  it("draws a tick per wait, a ring per closed-market wait, and a stem per proposing look", () => {
    const { container } = render(<Looks />);
    for (const d of LOOK_DAYS) {
      const row = container.querySelector(`[data-looks-day="${d.iso}"]`)!;
      const path = row.querySelector(".lk-ticks path")!.getAttribute("d")!;
      expect((path.match(/v10/g) ?? []).length, d.iso).toBe(d.ticks.length);
      expect(row.querySelectorAll(".lk-ring"), d.iso).toHaveLength(
        d.rings.length,
      );
      expect(row.querySelectorAll(".lk-pt"), d.iso).toHaveLength(
        d.proposals.length,
      );
      expect(
        text(row.querySelector(".lk-n")!).startsWith(`${n(d.looks)} looks`),
      ).toBe(true);
    }
  });

  it("gives a proposing look the 28 px mark of each Decision it became, and the 9:14 pm look its asked-for line", () => {
    const { container } = render(<Looks />);
    const marks = [...container.querySelectorAll("[data-looks-mark] svg")];
    expect(marks).toHaveLength(LOOK_DECISIONS.length);
    for (const m of marks) expect(m.getAttribute("width")).toBe("28");
    const d3 = DECISION_PAGES.find((p) => p.n === LOOK_DECISIONS[0]!.n)!;
    expect(clock(d3.log.blockTime)).toBe("9:14 pm");
    const asked = [...container.querySelectorAll(".lk-asked")].map(text);
    expect(asked).toContain("asked for 2, sent 1");
  });

  it("dates both ends of the journal in their rows", () => {
    expect(LOOK_DAYS[0]!.edge).toBe(`from ${clock(rounds[0]![0])}`);
    expect(LOOK_DAYS.at(-1)!.edge).toBe(`to ${clock(asOf)}`);
  });

  it("is labelled by its one sentence and lists every day in its table", () => {
    const { container } = render(<Looks />);
    const fig = container.querySelector("figure[data-looks]")!;
    const img = fig.querySelector('[role="img"]')!;
    const cap = fig.querySelector(`#${img.getAttribute("aria-labelledby")}`)!;
    expect(cap.closest("figcaption")).not.toBeNull();
    const rows = [...fig.querySelectorAll("details table tbody tr")];
    expect(rows).toHaveLength(LOOK_DAYS.length);
    expect(
      rows.map((r) =>
        Number(text(r.querySelectorAll("td")[0]!).replace(/,/g, "")),
      ),
    ).toEqual(LOOK_DAYS.map((d) => d.looks));
    // The day's label and its edge each stay on one line, so a phone never sets "Thu / 26 / Nov" a word a line.
    expect(
      rows.map((r) => [...r.querySelectorAll("th .lk-t-d")].map(text)),
    ).toEqual(
      LOOK_DAYS.map((d) => (d.edge ? [`${d.label},`, d.edge] : [d.label])),
    );
  });

  it("is static: no client code, no motion", () => {
    const src = readFileSync(
      join(__dirname, "..", "components/sections/Looks.tsx"),
      "utf8",
    );
    expect(src).not.toMatch(/^["']use client["']/m);
    expect(src).not.toMatch(/useEffect|animate\(/);
  });
});

describe("where the looks stand", () => {
  it("follow the film on the landing (the Weighbook that linked down to them left the first screen for /proof, PLAN section 3)", () => {
    const page = readFileSync(
      join(__dirname, "..", "app/(site)/page.tsx"),
      "utf8",
    );
    expect(page.indexOf("<Looks />")).toBeGreaterThan(page.indexOf("<Film />"));
  });
});
