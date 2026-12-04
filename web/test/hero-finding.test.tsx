import { readFileSync } from "node:fs";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Hero } from "@/components/sections/Hero";
import { HeroStage } from "@/components/sections/HeroStage";
import { companyName } from "@/content/b20-nav";
import { holidayName, localTime, sessionWindow } from "@/content/calendar";
import { DECISION_PAGES } from "@/content/decision-pages";
import { clock12, FINDING_CAPTION, FINDING_PAIR, FINDING_SENTENCE } from "@/content/hero-finding";
import { STAGE, STAGE_POSED, stageLine, stageWords, tapeName } from "@/content/hero-stage";
import { senderKind } from "@/content/weighbook";
import { SITE } from "@/lib/site";

/** The text a reader gets, with every no-break space as a space. */
const text = (el: Element) => (el.textContent ?? "").replace(/ /g, " ").replace(/\s+/g, " ").trim();
const stage = () => render(<HeroStage />).container.querySelector<HTMLElement>("[data-stage]")!;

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

describe("the hero's stage, posed on the finding's refusal (paper redesign, PLAN section 2)", () => {
  it("weighs Decision 3 at first paint: its mono line links its page, 'No.' in ember, the reason and the status", () => {
    const [no] = pair();
    const s = stage();
    expect(s.tagName).toBe("FIGURE");
    expect(s.getAttribute("data-n")).toBe(String(no.n));
    expect(s.getAttribute("aria-labelledby")).toBe("stage-cap");
    const link = s.querySelector<HTMLAnchorElement>("a[data-stage-link]")!;
    expect(link.getAttribute("href")).toBe("/ledger/3");
    expect(text(link)).toBe("№ 3 · Thu 26 Nov, 9:14 pm New York · proposed by Claude");
    const verdict = s.querySelector("[data-verdict]")!;
    expect(verdict.tagName).toBe("P");
    expect(text(verdict)).toBe("No.");
    expect(verdict.getAttribute("data-tone")).toBe("no");
    const why = verdict.nextElementSibling!;
    expect(text(why.querySelector("b")!)).toBe("Market closed: NYSE closed for Thanksgiving.");
    expect(text(why.querySelector("p")!)).toBe(
      "Market closed: NYSE closed for Thanksgiving. No trade happened, and no dollars (USDC) left the vault.",
    );
    expect(text(s.querySelector("[data-stage-status]")!)).toBe("Stopped at check 4 of 9 · checks 5–9 never ran");
    // Each clause of the status line is one unbreakable run, so a narrow column breaks it at the dot and never inside
    // "5–9" (review of PR #246 at 1024 px).
    const runs = [...s.querySelectorAll("[data-stage-status] > .st-run")].map(text);
    expect(runs).toEqual(["Stopped at check 4 of 9", "checks 5–9 never ran"]);
    // The chip is honest: a recorded Decision on Base is Real.
    expect(s.querySelector("[data-stage-chip] [data-evidence]")!.getAttribute("data-evidence")).toBe("real");
    // The pair line says what the replay shows next.
    expect(text(s.querySelector("[data-pair]")!)).toBe(FINDING_CAPTION);
  });

  it("draws the day from the calendar: Thanksgiving closed all day, no session band, the pin at 9:14 pm", () => {
    const day = stage().querySelector("[data-day]")!;
    expect(day).toHaveAttribute("aria-hidden", "true");
    expect(text(day.querySelector("[data-day-label]")!)).toBe("Thanksgiving: closed all day");
    expect(day.querySelector<HTMLElement>("[data-day-band]")!.style.transform).toContain("scaleX(0)");
    expect(day.querySelector<HTMLElement>("[data-day-pin]")!.style.transform).toBe(`translateX(${((1274 / 1440) * 100).toFixed(3)}%)`);
    expect(text(day.querySelector("[data-day-pin]")!)).toBe("9:14 pm");
  });

  it("lights the nine lamps as the vault ran them: three passed, the fourth (NYSE is open) ember, five never reached", () => {
    const lamps = [...stage().querySelectorAll("[data-stage-lamps] > g")].map((g) => g.getAttribute("data-t"));
    expect(lamps.join("")).toBe("PPPFSSSSS");
    expect(STAGE_POSED.lamps).toBe(lamps.join(""));
  });

  it("tips the beam back for a refusal and keeps the scene out of the accessibility tree", () => {
    const s = stage();
    expect(s.querySelector("[data-scale]")).toHaveAttribute("aria-hidden", "true");
    expect(s.querySelector<SVGGElement>("[data-stage-beam]")!.getAttribute("style")).toContain("rotate(-0.1000rad)");
    expect([...s.querySelectorAll("[data-stage-order] text")].map(text)).toEqual(["BUY GOOGLc $4.68", "GOOGLc $4.68"]);
  });

  it("is server-rendered with no script of its own: the static HTML is its final first frame, and only the island moves it", () => {
    for (const f of ["components/sections/HeroStage.tsx", "components/sections/RecordTape.tsx", "components/sections/Hero.tsx"]) {
      const src = readFileSync(f, "utf8");
      expect(src).not.toMatch(/^["']use client["']/m);
      expect(src).not.toMatch(/useEffect|useState/);
    }
    const css = readFileSync("components/sections/hero-css.ts", "utf8");
    const rules = css.slice(css.indexOf(".stage {"));
    expect(rules.length).toBeGreaterThan(0);
    expect(rules).not.toMatch(/animation|@keyframes/);
    // The replay (PLAN PR 3) is one client island beside the stage, which loads its motion in a chunk of its own.
    const island = readFileSync("components/sections/HeroStageMotion.tsx", "utf8");
    expect(island).toMatch(/^"use client";/);
    expect(island).toMatch(/import\("@\/lib\/motion\/hero-scale"\)/);
    expect(readFileSync("components/sections/Hero.tsx", "utf8")).toMatch(/<HeroStageMotion rows=\{STAGE_MOTION\} pair=\{STAGE_PAIR\} \/>/);
  });
});

describe("the tape under the hero", () => {
  it("holds every recorded Decision in order, each a button named in full that weighs it, the posed one pressed", () => {
    const { container } = render(<Hero />);
    // PLAN PR 3: the cells weigh their Decision on the scale, so they are toggle buttons in a group, not links in a nav.
    // Each Decision's page stays one click away from the stage's caption link and from the record below.
    const tape = container.querySelector("[data-tape]")!;
    expect(tape.tagName).toBe("DIV");
    expect(tape.getAttribute("role")).toBe("group");
    expect(tape.getAttribute("aria-label")).toBe("Every Decision on Base, in order: pick one to weigh it");
    const buttons = [...tape.querySelectorAll<HTMLButtonElement>("li > button[data-weigh]")];
    expect(buttons).toHaveLength(DECISION_PAGES.length);
    expect(buttons.map((b) => b.getAttribute("data-weigh"))).toEqual(DECISION_PAGES.map((p) => String(p.n)));
    expect(buttons.every((b) => b.type === "button")).toBe(true);
    expect(buttons.filter((b) => b.getAttribute("aria-pressed") === "true").map((b) => b.dataset.weigh)).toEqual(["3"]);
    expect(buttons.filter((b) => b.getAttribute("aria-pressed") === "false")).toHaveLength(DECISION_PAGES.length - 1);
    // The row keeps one column per Decision from its first paint, so no cell narrows while the page is still parsing.
    expect(tape.querySelector<HTMLElement>("ol.rt-row")!.style.getPropertyValue("--rt-n")).toBe(String(DECISION_PAGES.length));
    // Its visible word comes first in its name (WCAG 2.5.3), and the name says everything the mark stands for.
    for (const [i, b] of buttons.entries()) {
      const d = STAGE[i]!;
      expect(text(b)).toBe(`${d.word}, ${tapeName(d)}`.replace(/ /g, " "));
      expect(b.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
      // The tooltip beside it says the same, for the eye only: the number and time, what, the verdict, who sent it.
      const tip = b.nextElementSibling!;
      expect(tip).toHaveAttribute("aria-hidden", "true");
      expect(text(tip)).toBe(`№ ${d.n} · ${d.when} New York${d.what}${d.verdict}${d.who}`.replace(/ /g, " "));
    }
    expect(tapeName(STAGE[2]!).replace(/ /g, " ")).toBe(
      "Decision 3, Thu 26 Nov, 9:14 pm New York. Buy $4.68 of Alphabet (GOOGLc). Refused · Market closed (MARKET_CLOSED), proposed by Claude.",
    );
  });

  it("words every Decision the stage can weigh, so the replay never meets one it cannot say", () => {
    for (const d of STAGE) {
      expect(stageWords(d).a.length).toBeGreaterThan(0);
      expect(stageLine(d)).toMatch(new RegExp(`^№ ${d.n} · `));
    }
  });
});

describe("the hero around it", () => {
  it("keeps one h1 and orders its parts as a phone shows them: H1, subline, CTAs, fine print, stage, then the tape", () => {
    const { container } = render(<Hero />);
    expect(container.querySelectorAll("h1")).toHaveLength(1);
    const top = container.querySelector("#top")!;
    const order = [...top.querySelectorAll("h1, [data-hero-sub], .hero-ctas, [data-fine], [data-stage], [data-tape]")].map((el) =>
      el.tagName === "H1"
        ? "h1"
        : el.hasAttribute("data-hero-sub")
          ? "sub"
          : el.hasAttribute("data-fine")
            ? "fine"
            : el.hasAttribute("data-stage")
              ? "stage"
              : el.hasAttribute("data-tape")
                ? "tape"
                : "ctas",
    );
    expect(order).toEqual(["h1", "sub", "ctas", "fine", "stage", "tape"]);
  });

  it("holds one focal point: no Weighbook, live strip, engine card, evidence key or finding niche on the first screen", () => {
    const { container } = render(<Hero />);
    for (const k of ["weighbook", "live-strip", "hero-card", "hero-key", "hero-finding", "hero-definition", "hero-audience", "ruler"]) {
      expect(container.querySelector(`[data-${k}]`)).toBeNull();
    }
    expect(text(container.querySelector("[data-fine]")!)).toBe(`${SITE.footerLine} Unaudited, small on purpose.`);
  });
});
