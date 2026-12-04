import { readFileSync } from "node:fs";
import { join } from "node:path";
import { render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HowItWorks } from "@/components/sections/HowItWorks";
import { companyName } from "@/content/b20-nav";
import { DECISION_PAGES } from "@/content/decision-pages";
import { CHECK_LABELS } from "@/content/engine";
import { FACTS } from "@/content/facts";
import { FINDING_PAGES } from "@/content/hero-finding";
import { HOW_CLOSING, HOW_INTRO, HOW_LEAD, HOW_STEPS, HOW_TRADES } from "@/content/how-it-weighs";
import { REASON_AT } from "@/content/reasons";
import { senderKind } from "@/content/weighbook";
import { HW_TICK_MS, lightBar } from "@/lib/motion/check-bar";

// How the vault weighs one trade (Night Hall amendment 1, section 4 L5; chart C6b of section 5).

const WEB = join(__dirname, "..");
const src = (rel: string) => readFileSync(join(WEB, rel), "utf8");
const css = src("app/globals.css");

describe("How the vault weighs one trade", () => {
  it("heads the section with the plain question and keeps the mechanism line in its lead", () => {
    const { container } = render(<HowItWorks />);
    expect(container.querySelector("section#how")).not.toBeNull();
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent(/^How the vault weighs one trade\.$/);
    expect(HOW_LEAD.startsWith("Claude proposes. The vault decides. ")).toBe(true);
    expect(HOW_LEAD).toContain("writes down a Decision either way");
    expect(HOW_LEAD).not.toContain("emits");
    expect(container.querySelector("#how-title")!.closest("div")!.parentElement).toHaveTextContent(HOW_LEAD);
  });

  it("walks four plain steps, each with its term in small mono after it", () => {
    const { container } = render(<HowItWorks />);
    const steps = [...container.querySelectorAll("#how > div > ol > li")];
    expect(steps).toHaveLength(4);
    expect(screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual([
      "Claude suggests a trade",
      "A free dry check",
      `The vault checks ${FACTS.checksPerTrade.value} rules in order`,
      "Written down either way",
    ]);
    expect(steps.map((li) => li.querySelector(".font-mono.rounded-md")!.textContent)).toEqual(["Intent[]", "eth_call", "execute()", "Decision"]);
    expect(HOW_STEPS.map((s) => `${s.title}: ${s.body}`)).toEqual([
      "Claude suggests a trade: It reads the vault and the market, and may ask for a trade, with its reason in plain words.",
      "A free dry check: The vault says whether it would accept, and nothing is sent.",
      "The vault checks 9 rules in order: The first that fails stops it.",
      "Written down either way: Yes or no, the reason, and a fingerprint of Claude's words, on Base.",
    ]);
  });

  it("weighs the hero's own pair: Claude's refused buy, then its next allowed buy of the same stock", () => {
    const [no, yes] = FINDING_PAGES;
    expect(DECISION_PAGES.find((p) => !p.row.allowed && senderKind(p) === "claude")).toBe(no);
    expect([senderKind(no), senderKind(yes)]).toEqual(["claude", "claude"]);
    expect([no.row.symbol, no.row.action]).toEqual([yes.row.symbol, yes.row.action]);
    expect(HOW_TRADES.map((t) => t.n)).toEqual([no.n, yes.n]);
    // At the snapshot: Decisions 3 and 4.
    expect(HOW_TRADES.map((t) => t.pick)).toEqual(["Thanksgiving night (Decision 3)", "Next morning (Decision 4)"]);
    // "the amount barely moves": within 2%.
    expect(Math.abs(Number(no.row.amount) - Number(yes.row.amount)) / Number(no.row.amount)).toBeLessThan(0.02);
    expect(HOW_INTRO).toBe("The steps stay the same; the clock and the answer change, and the amount barely moves.");
  });

  it("switches between the two trades with two radios and CSS only, both in the static HTML", () => {
    const { container } = render(<HowItWorks />);
    const fig = container.querySelector("figure[data-hw]")!;
    const radios = within(fig as HTMLElement).getAllByRole("radio");
    expect(radios.map((r) => r.closest("label")!.textContent)).toEqual(HOW_TRADES.map((t) => t.pick));
    expect(radios.map((r) => (r as HTMLInputElement).checked)).toEqual([true, false]);
    expect(new Set(radios.map((r) => r.getAttribute("name")))).toEqual(new Set(["hw-trade"]));
    expect(within(fig as HTMLElement).getByRole("group", { name: "Which trade to weigh" }).tagName).toBe("FIELDSET");
    const panels = [...fig.querySelectorAll("[data-hw-panel]")];
    expect(panels.map((p) => [p.getAttribute("data-hw-panel"), p.getAttribute("data-decision")])).toEqual([
      ["0", String(HOW_TRADES[0].n)],
      ["1", String(HOW_TRADES[1].n)],
    ]);
    // The switch is CSS: the second radio's :checked hides the first panel, its absence hides the second.
    expect(css).toContain('[data-hw]:has([data-hw-pick="1"]:checked) [data-hw-panel="0"],');
    expect(css).toContain('[data-hw]:not(:has([data-hw-pick="1"]:checked)) [data-hw-panel="1"] {');
    // No script decides which trade shows: the island neither reads nor writes the radios' state.
    const island = src("components/sections/HowItWorksMotion.tsx");
    expect(island).not.toMatch(/\.checked|hidden\s*=|style\.display|data-hw-panel/);
  });

  it("writes what Claude asked, from the record: amount, company, ticker and New York minute", () => {
    const { container } = render(<HowItWorks />);
    const raw = [...container.querySelectorAll("[data-hw-request]")].map((p) => p.textContent!);
    // The clock and the city are bound with no-break spaces.
    expect(raw[0]).toContain("9:14 pm New York");
    const [d3, d4] = raw.map((t) => t.replaceAll(" ", " "));
    const [no, yes] = FINDING_PAGES;
    expect(d3).toBe(`Claude asked to buy ${no.row.amountLabel} of ${companyName(no.row.symbol)} (${no.row.symbol}) at 9:14 pm New York`);
    expect(d4).toBe(`Claude asked to buy ${yes.row.amountLabel} of ${companyName(yes.row.symbol)} (${yes.row.symbol}) at 10:15 am`);
    expect(d3).toBe("Claude asked to buy $4.68 of Alphabet (GOOGLc) at 9:14 pm New York");
  });

  it("lists the nine checks in CHECK_LABELS order: for Decision 3 yes, yes, yes, then NYSE is open: no, then not reached", () => {
    const { container } = render(<HowItWorks />);
    const lists = [...container.querySelectorAll("[data-hw-panel] ol")];
    expect(lists).toHaveLength(2);
    const rows = (ol: Element) => [...ol.querySelectorAll("li")].map((li) => li.textContent);
    const stop = (REASON_AT[FINDING_PAGES[0].row.reason as keyof typeof REASON_AT] as { check: number }).check;
    expect(stop).toBe(4);
    expect(rows(lists[0]!)).toEqual(
      CHECK_LABELS.map((l, i) => `${i + 1}${l}: ${i + 1 < stop ? "yes" : i + 1 === stop ? "no" : "not reached"}`),
    );
    expect(rows(lists[0]!)[3]).toBe("4NYSE is open: no");
    expect(rows(lists[1]!)).toEqual(CHECK_LABELS.map((l, i) => `${i + 1}${l}: yes`));
    // The number is drawn for the eye; a screen reader hears "NYSE is open: no".
    const fail = lists[0]!.querySelector('li[data-c="fail"]')!;
    expect(fail.firstElementChild).toHaveAttribute("aria-hidden", "true");
    expect(fail.querySelector(".hw-st .sr-only")!.textContent).toBe(": ");
  });

  it("says what it does not claim about the checks the refusal never ran, and only for the refusal", () => {
    const { container } = render(<HowItWorks />);
    const notes = [...container.querySelectorAll("[data-hw-note]")];
    expect(notes).toHaveLength(1);
    expect(notes[0]!.closest("[data-hw-panel]")).toHaveAttribute("data-hw-panel", "0");
    expect(notes[0]!.textContent).toBe("Rules 5 to 9 were never run, so this page does not say they passed.");
  });

  it("draws chart C6b: nine segments, three blue, one ember and five dashed for Decision 3, nine blue for Decision 4", () => {
    const { container } = render(<HowItWorks />);
    const bars = [...container.querySelectorAll("[data-hw-bar]")];
    expect(bars.map((b) => [...b.children].map((s) => s.getAttribute("data-c")))).toEqual([
      ["pass", "pass", "pass", "fail", "skip", "skip", "skip", "skip", "skip"],
      Array(9).fill("pass"),
    ]);
    expect(bars.map((b) => b.getAttribute("data-lit"))).toEqual(["4", "9"]);
    expect(bars.every((b) => b.getAttribute("aria-hidden") === "true")).toBe(true);
    expect([...bars[0]!.children].map((s) => (s as HTMLElement).style.getPropertyValue("--i"))).toEqual(["1", "2", "3", "4", "5", "6", "7", "8", "9"]);
    // Base Blue for yes, ember for no, a dashed line-strong outline for not reached; 8 px tall.
    expect(css).toMatch(/\.hw-seg\[data-c="pass"\]::after \{\s*background: var\(--color-accent\);/);
    expect(css).toMatch(/\.hw-seg\[data-c="fail"\]::after \{\s*background: var\(--color-refuse\);/);
    expect(css).toMatch(/\.hw-seg\[data-c="skip"\] \{\s*border: 1\.5px dashed var\(--color-line-strong\);/);
    expect(css).toMatch(/\.hw-seg \{\s*position: relative;\s*height: 8px;/);
  });

  it("keeps the verdict line and a way to the raw record, and leaves the decoded event to the Decision's page", () => {
    const { container } = render(<HowItWorks />);
    const verdicts = [...container.querySelectorAll("[data-hw-verdict]")].map((v) => v.textContent);
    expect(verdicts).toEqual(["Refused · Market closed (MARKET_CLOSED)", "Allowed · All checks passed (OK)"]);
    const raw = screen.getAllByRole("link", { name: "See the raw record" }).map((a) => a.getAttribute("href"));
    expect(raw).toEqual(HOW_TRADES.map((t) => `/ledger/${t.n}#check-it-yourself`));
    // Claude's reason (HeroReason, below sm only) names its own fingerprint; the decoded event is what left.
    container.querySelector("[data-hero-reason]")!.remove();
    const text = container.textContent!;
    for (const gone of ["rationaleHash", "keccak256", "Builder Code", "ERC-8021", "event Decision", "DECODED", "Basescan"]) expect(text).not.toContain(gone);
    expect(text).not.toMatch(/0x[0-9a-f]{8}/i);
  });

  it("closes on what happened, from the record", () => {
    const { container } = render(<HowItWorks />);
    const closing = container.querySelector("figcaption[data-hw-closing]")!;
    expect(closing.textContent).toBe(`${HOW_CLOSING.lead} ${HOW_CLOSING.rest}`);
    expect(closing.textContent).toBe(
      "So Decision 3's answer was no. No trade happened, and no dollars (USDC) left the vault. The next morning, Decision 4 passed all 9 checks.",
    );
    // The figure's caption is its last child, as HTML wants.
    expect(closing.parentElement!.lastElementChild).toBe(closing);
  });

  it("never says what the copy rules ban", () => {
    const { container } = render(<HowItWorks />);
    const text = container.textContent!;
    for (const banned of ["only the clock changed", "same amount", "frozen", "emits", "profit", "revenue"]) {
      // "nearly the same amount" is the hero's; here the amount "barely moves".
      expect(text.replace("nearly the same amount", "")).not.toContain(banned);
    }
  });
});

describe("the check bar's one-shot light (chart C6b motion)", () => {
  afterEach(() => vi.unstubAllGlobals());

  const bar = (lit: number) => {
    const el = document.createElement("div");
    el.dataset.lit = String(lit);
    const animate = vi.fn(() => ({}) as Animation);
    Object.assign(el, { animate, getAnimations: () => [] });
    return { el, animate };
  };
  const motion = (reduce: boolean) =>
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: reduce && q === "(prefers-reduced-motion: reduce)", media: q }));

  it("lights a segment every 160 ms with one WAAPI call, ending at 640 ms for a stop at check 4 and 1,440 ms for all nine", () => {
    motion(false);
    expect(HW_TICK_MS).toBe(160);
    for (const [lit, ends] of [
      [4, 640],
      [9, 1440],
    ] as const) {
      const { el, animate } = bar(lit);
      lightBar(el);
      expect(animate).toHaveBeenCalledTimes(1);
      expect(animate).toHaveBeenCalledWith([{ "--hw-lit": 0 }, { "--hw-lit": lit }], { duration: ends, easing: `steps(${lit})` });
      expect(ends).toBeLessThanOrEqual(2200);
    }
  });

  it("does nothing under reduced motion, so the bar stays on its final frame", () => {
    motion(true);
    const { el, animate } = bar(4);
    expect(lightBar(el)).toBeUndefined();
    expect(animate).not.toHaveBeenCalled();
  });

  it("fills nothing, so the base style is the final frame, which lights every segment the trade reached", () => {
    expect(css).toMatch(/@property --hw-lit \{\s*syntax: "<integer>";\s*inherits: true;\s*initial-value: 9;/);
    expect(css).toContain("opacity: clamp(0, calc(var(--hw-lit) - var(--i) + 1), 1);");
    expect(src("lib/motion/check-bar.ts")).not.toMatch(/fill:/);
    // Armed only off-screen, until it is seen; never in the static HTML.
    expect(css).toMatch(/\[data-hw\]\[data-armed\] \{\s*--hw-lit: 0;/);
  });
});
