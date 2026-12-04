import { readFileSync } from "node:fs";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Hero, WEIGHBOOK_DOWN } from "@/components/sections/Hero";
import { HeroFinding } from "@/components/sections/HeroFinding";
import { companyName } from "@/content/b20-nav";
import { holidayName, localTime, sessionWindow } from "@/content/calendar";
import { DECISION_PAGES } from "@/content/decision-pages";
import snapshot from "@/content/generated/decisions-snapshot.json";
import tally from "@/content/generated/journal-tally.json";
import { HERO_KEY_LEAD } from "@/content/hero";
import { HERO_AS_OF } from "@/content/hero-as-of";
import { clock12, etWhen, FINDING_BAR, FINDING_CAPTION, FINDING_PAIR, FINDING_SENTENCE } from "@/content/hero-finding";
import { senderKind } from "@/content/weighbook";
import { sigilOf } from "@/lib/sigil/record";

/** The text a reader gets, with every no-break space as a space. */
const text = (el: Element) => (el.textContent ?? "").replace(/ /g, " ").replace(/\s+/g, " ").trim();
const finding = () => render(<HeroFinding />).container.querySelector<HTMLElement>("[data-hero-finding]")!;

/** The pair, picked again here from the record by the rule the hero states, independently of content/hero-finding.ts. */
function pair() {
  const claude = DECISION_PAGES.filter((p) => senderKind(p) === "claude");
  const no = claude.find((p) => !p.row.allowed)!;
  const yes = claude.find((p) => p.n > no.n && p.row.allowed && p.row.symbol === no.row.symbol && p.row.action === no.row.action)!;
  return [no, yes] as const;
}

describe("the hero's finding (Night Hall amendment 1, ruling A3, section 4 L1)", () => {
  it("picks Claude's first refusal and Claude's next allowed buy of the same stock: Decisions 3 and 4 in this record", () => {
    const [no, yes] = pair();
    expect(FINDING_PAIR.map((s) => s.n)).toEqual([no.n, yes.n]);
    expect([no.n, yes.n]).toEqual([3, 4]);
  });

  it("says its sentence from the record: the holiday, both amounts and the company, and 'nearly the same amount'", () => {
    const [no, yes] = pair();
    const day = localTime(no.log.blockTime);
    const holiday = holidayName(day.etDay)!;
    const company = companyName(no.row.symbol)!;
    expect(FINDING_SENTENCE).toBe(
      `On ${holiday} night, Claude asked to buy ${no.row.amountLabel} of ${company}. The vault said no. The next morning it asked for ${yes.row.amountLabel}, and the vault said yes.`,
    );
    expect([holiday, no.row.amountLabel, yes.row.amountLabel, company]).toEqual(["Thanksgiving", "$4.68", "$4.64", "Alphabet"]);
    // The words the sentence uses hold: a night (after 6 pm) on a holiday; the next day's morning, after the bell.
    expect(day.minuteOfDay).toBeGreaterThanOrEqual(18 * 60);
    const next = localTime(yes.log.blockTime);
    expect(next.etDay).toBe(day.etDay + 1);
    expect(next.minuteOfDay).toBeLessThan(12 * 60);
    expect(next.minuteOfDay).toBeGreaterThanOrEqual(sessionWindow(next.etDay)!.openMin);
    // "Nearly": the amounts differ, by under 2%.
    expect(no.row.amount).not.toBe(yes.row.amount);
    expect(Number(no.row.amount - yes.row.amount) / Number(no.row.amount)).toBeLessThan(0.02);
    expect(FINDING_CAPTION).toContain("nearly the same amount");

    const f = finding();
    const sentence = f.querySelector("[data-finding-sentence]")!;
    expect(sentence.tagName).toBe("P");
    expect(sentence.id).toBe("hero-finding-sentence");
    expect(f.getAttribute("aria-labelledby")).toBe("hero-finding-sentence");
    expect(text(sentence)).toBe(FINDING_SENTENCE);
    expect(text(f.querySelector("[data-finding-caption]")!)).toBe(`${FINDING_CAPTION} Real · on Base, real money`);
  });

  it("labels each side with its time in New York, what was asked, the verdict in the site's grammar and its sender", () => {
    const f = finding();
    const sides = [...f.querySelectorAll("[data-finding-side]")];
    expect(sides.map((s) => s.getAttribute("data-finding-side"))).toEqual(["refused", "allowed"]);
    const lines = sides.map((s) =>
      ["when", "what", "verdict", "sender"].map((k) => text(s.querySelector(`[data-finding-${k}]`)!)),
    );
    expect(lines).toEqual([
      ["Thu 26 Nov, 9:14 pm New York", "Buy $4.68 of Alphabet (GOOGLc)", "Refused · Market closed (MARKET_CLOSED)", "proposed by Claude"],
      ["Fri 27 Nov, 10:15 am", "Buy $4.64 of Alphabet (GOOGLc)", "Allowed · All checks passed (OK)", "proposed by Claude"],
    ]);
    // The verdict word wears its colour on paper: ember for no, Base Blue for yes, and the label's rule says it again.
    expect(sides[0]!.querySelector("[data-finding-verdict] > span")!.className).toContain("text-refuse");
    expect(sides[1]!.querySelector("[data-finding-verdict] > span")!.className).toContain("text-accent");
    expect(sides[0]!.querySelector("p")!.className).toContain("border-refuse");
    expect(sides[1]!.querySelector("p")!.className).toContain("border-accent");
  });

  it("never splits the city of a label's time, nor the zone of the 'as of' line, across lines (review of PR #229)", () => {
    // At 390 px "9:14 pm New York" broke before "York" alone; a non-breaking space binds the name.
    const when = finding().querySelector("[data-finding-when]")!.textContent!;
    expect(when).toContain("New York");
    expect(when).not.toMatch(/New York/);
    expect(HERO_AS_OF).toContain("New York time.");
  });

  it("links each mark to its Decision's page, named as spec 3.4 names a mark, its drawing hidden from the name", () => {
    const [no, yes] = pair();
    const links = [...finding().querySelectorAll<HTMLAnchorElement>("a[data-finding-mark]")];
    expect(links.map((a) => [a.getAttribute("href"), a.getAttribute("aria-label")])).toEqual([
      ["/ledger/3", sigilOf(no).name],
      ["/ledger/4", sigilOf(yes).name],
    ]);
    expect(links.map((a) => a.getAttribute("aria-label"))).toEqual([
      "Decision 3 · Refused · Market closed (MARKET_CLOSED) · proposed by Claude",
      "Decision 4 · Allowed · All checks passed (OK) · proposed by Claude",
    ]);
    for (const a of links) {
      const svg = a.querySelector("svg")!;
      expect(svg).toHaveAttribute("aria-hidden", "true");
      // Paper marks: a refusal's broken ring, an allowance's whole one.
      expect(svg.getAttribute("data-sigil-kind")).toBe(a === links[0] ? "refused" : "allowed");
    }
    // And the way to the whole night.
    const read = [...finding().querySelectorAll("a")].find((a) => text(a) === "Read the whole night →")!;
    expect(read).toHaveAttribute("href", "/ledger/3");
  });

  it("never animates at hydration: server-rendered, no script, its marks drawn in the static HTML with no draw hook", () => {
    const src = readFileSync("components/sections/HeroFinding.tsx", "utf8");
    expect(src).not.toMatch(/^"use client"/m);
    expect(src).not.toMatch(/useEffect|useState|data-draw|animate|animation|transition/);
    for (const svg of finding().querySelectorAll("svg")) {
      expect(svg.getAttribute("class") ?? "").not.toMatch(/draw|animate/);
      for (const el of svg.querySelectorAll("*")) expect(el.getAttribute("style") ?? "").toBe("");
    }
    const css = readFileSync("app/globals.css", "utf8");
    const rules = css.slice(css.indexOf(".hf-niche {"), css.indexOf(".hf-pin {") + 400);
    expect(rules).not.toMatch(/animation|transition/);
  });

  it("draws chart C2 from the record and the calendar: the closed hours to the bell, and a pin at each Decision's minute", () => {
    const [no, yes] = pair();
    // Thu 26 Nov 8:00 pm to Fri 27 Nov 11:00 am, New York: 900 minutes.
    const startMin = 20 * 60;
    const minutes = (sec: number) => {
      const t = localTime(sec);
      return (t.etDay - localTime(no.log.blockTime).etDay) * 1440 + t.minuteOfDay - startMin;
    };
    const bell = sessionWindow(localTime(yes.log.blockTime).etDay)!.openMin;
    expect(FINDING_BAR.bell).toBeCloseTo((1440 + bell - startMin) / 900, 6);
    expect(FINDING_BAR.pins.map((p) => [p.kind, p.label])).toEqual([
      ["refused", "Thu 9:14 pm"],
      ["allowed", "Fri 10:15 am"],
    ]);
    expect(FINDING_BAR.pins[0].at).toBeCloseTo(minutes(no.log.blockTime) / 900, 6);
    expect(FINDING_BAR.pins[1].at).toBeCloseTo(minutes(yes.log.blockTime) / 900, 6);
    // The refusal sits in the closed span and the allowance after the bell.
    expect(FINDING_BAR.pins[0].at).toBeLessThan(FINDING_BAR.bell);
    expect(FINDING_BAR.pins[1].at).toBeGreaterThan(FINDING_BAR.bell);
    expect(FINDING_BAR.bellLabel).toBe("9:30 am, the bell");
    expect([FINDING_BAR.closedWide, FINDING_BAR.closedNarrow]).toEqual(["NYSE closed: Thanksgiving, then night", "NYSE closed"]);

    const bar = finding().querySelector("[data-finding-bar]")!;
    expect(bar).toHaveAttribute("role", "img");
    expect(bar.getAttribute("aria-label")).toBe(FINDING_BAR.label);
    expect(FINDING_BAR.label).toBe(
      "Time bar, New York time, from Thu 26 Nov 8:00 pm to Fri 27 Nov 11:00 am. NYSE was closed for Thanksgiving, then the night, until the bell at 9:30 am. Decision 3, refused, at 9:14 pm on Thu 26 Nov, while the market was closed. Decision 4, allowed, at 10:15 am on Fri 27 Nov, after the bell.",
    );
    // Its words are in the static HTML: the labels, the bell, both pins.
    for (const w of ["NYSE closed", FINDING_BAR.closedWide, FINDING_BAR.bellLabel, "Thu 9:14 pm", "Fri 10:15 am"]) expect(text(bar)).toContain(w);
    expect(bar.querySelectorAll("[data-pin]")).toHaveLength(2);
  });

  it("writes a New York time on a 12-hour clock", () => {
    expect([0, 1, 570, 615, 720, 754, 1274, 1439].map(clock12)).toEqual([
      "12:00 am",
      "12:01 am",
      "9:30 am",
      "10:15 am",
      "12:00 pm",
      "12:34 pm",
      "9:14 pm",
      "11:59 pm",
    ]);
    expect(() => clock12(1440)).toThrow();
  });
});

describe("the hero around it", () => {
  it("keeps one h1, and the finding's sentence is a paragraph", () => {
    const { container } = render(<Hero />);
    expect(container.querySelectorAll("h1")).toHaveLength(1);
    expect(container.querySelector("[data-finding-sentence]")!.tagName).toBe("P");
  });

  it("orders its parts as a phone shows them: H1, plain line, finding, definition, audience, CTAs, key, Weighbook, strip", () => {
    const { container } = render(<Hero />);
    const rows = [...container.querySelectorAll("#top [data-hero-row]")];
    expect(rows.map((r) => r.getAttribute("data-hero-row"))).toEqual(["first", "second"]);
    const marks = rows.flatMap((r) => [...r.children]).map((el) =>
      el.tagName === "H1"
        ? "h1"
        : (["hero-plain", "hero-finding", "hero-definition", "hero-audience", "hero-key", "weighbook"].find((k) => el.hasAttribute(`data-${k}`)) ??
          (el.querySelector(":scope > [data-hero-cta]") ? "ctas" : el.querySelector(":scope > [data-live-strip]") ? "strip" : el.querySelector("[data-hero-card]") ? "card" : el.hasAttribute("data-hero-reason") ? "reason" : el.tagName)),
    );
    expect(marks).toEqual(["h1", "hero-plain", "hero-finding", "hero-definition", "hero-audience", "ctas", "hero-key", "weighbook", "strip", "card", "reason"]);
    // From xl the grid puts the definition under the H1, the plain line under it, and the finding beside them.
    const cls = (k: string) => container.querySelector(`[data-${k}]`)!.className.split(" ");
    expect(cls("hero-definition")).toEqual(expect.arrayContaining(["xl:col-start-1", "xl:row-start-2"]));
    expect(cls("hero-plain")).toEqual(expect.arrayContaining(["xl:col-start-1", "xl:row-start-3"]));
    expect(cls("hero-finding")).toEqual(expect.arrayContaining(["xl:col-start-2", "xl:row-start-1", "xl:row-span-6"]));
    expect(cls("hero-key")).toEqual(expect.arrayContaining(["xl:col-start-1", "xl:row-start-6"]));
    expect(cls("weighbook")).toEqual(expect.arrayContaining(["xl:col-start-2", "xl:row-start-1", "xl:row-span-2"]));
    // Each row is its own grid with one flexible row, so a taller column never spreads the other's lines apart.
    expect(rows[0]!.className).toContain("xl:grid-rows-[repeat(5,auto)_1fr]");
    expect(rows[1]!.className).toContain("xl:grid-rows-[auto_1fr_auto]");
    // Since 2026-12-04 the engine card is that row's last line, the width of both columns, so the strip and the quote on
    // the left end level with the Weighbook on the right, and no band opens beside the card.
    const card = container.querySelector("[data-hero-card]")!.parentElement!;
    expect(card.className.split(" ")).toEqual(expect.arrayContaining(["xl:col-span-2", "xl:col-start-1", "xl:row-start-3"]));
  });

  it("holds the evidence key, Real and Rehearsal, and the 'as of' line read from the snapshot and the journal tally", () => {
    const { container } = render(<Hero />);
    const key = container.querySelector("[data-hero-key]")!;
    expect(text(key.querySelector("p")!)).toBe(HERO_KEY_LEAD);
    expect([...key.querySelectorAll("[data-evidence]")].map((c) => [c.getAttribute("data-evidence"), text(c)])).toEqual([
      ["real", "Real · on Base, real money"],
      ["rehearsal", "Rehearsal · a copy of Base, no real money"],
    ]);
    const asOf = Math.floor(Date.parse(tally.asOf) / 1000);
    expect(HERO_AS_OF).toBe(
      `Recorded to block ${Number(snapshot.block).toLocaleString("en-US")}. Agent journal as of ${etWhen(asOf)} New York time.`,
    );
    expect(text(key.querySelector("[data-hero-as-of]")!)).toBe(HERO_AS_OF.replace(/\u00a0/g, " "));
    expect(HERO_AS_OF).toMatch(/^Recorded to block [\d,]+\. Agent journal as of [A-Z][a-z]{2} \d{1,2} [A-Z][a-z]{2}, \d{1,2}:\d{2} [ap]m New York time\.$/);
  });

  it("gives the Weighbook's rows their down links only to sections the landing holds", () => {
    const { container } = render(<Hero />);
    const downs = [...container.querySelectorAll<HTMLAnchorElement>("[data-weighbook] a[data-wb-down]")];
    expect(downs.map((a) => [a.closest("[data-wb-row]")!.getAttribute("data-wb-row"), a.getAttribute("href"), text(a)])).toEqual([
      ["rounds", "#looks", "Looks by day ↓"],
      ["decisions", "#record", "On the record ↓"],
      ["red-team", "#rehearsal", "In rehearsal ↓"],
      ["fuzz", "#rehearsal", "In rehearsal ↓"],
    ]);
    const page = readFileSync("app/(site)/page.tsx", "utf8");
    // Each target's section, and the component on the landing that holds it.
    const holds: Record<string, [string, string]> = {
      looks: ["<Looks />", readFileSync("content/looks.ts", "utf8")],
      record: ["<SigilWall />", readFileSync("components/sections/SigilWall.tsx", "utf8")],
      rehearsal: ["<Rehearsal />", readFileSync("content/rehearsal.ts", "utf8")],
    };
    for (const to of Object.values(WEIGHBOOK_DOWN)) {
      const [tag, src] = holds[to!.href.slice(1)]!;
      expect(page).toContain(tag);
      expect(src).toMatch(new RegExp(`id="${to!.href.slice(1)}"|_ID = "${to!.href.slice(1)}"`));
    }
  });
});
