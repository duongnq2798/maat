import { readFileSync } from "node:fs";
import { join } from "node:path";
import { render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HowItWorks } from "@/components/sections/HowItWorks";
import { SECTION_CSS } from "@/components/sections/section-css";
import { companyName } from "@/content/b20-nav";
import { DECISION_PAGES } from "@/content/decision-pages";
import { CHECK_LABELS } from "@/content/engine";
import { FACTS } from "@/content/facts";
import { FINDING_PAGES } from "@/content/hero-finding";
import { heroReason, PP_GLOSS } from "@/content/hero-reason";
import { CHECK_WORD, HOW_H2, HOW_LEAD, HOW_PATH, HOW_TRADES, QUOTE_KICKER } from "@/content/how-it-weighs";
import { LIVE_CAP } from "@/content/mandate";
import { RECORD_MOMENTS } from "@/content/record";
import { REASON_AT, REASONS } from "@/content/reasons";
import { RULE_CELLS, ruleCells } from "@/content/rulebook";
import { senderKind } from "@/content/weighbook";
import { HW_LAMP, HW_TICK_MS, lightChecks } from "@/lib/motion/check-bar";

// 04 #how, how the vault weighs one trade (paper redesign, PLAN section 2, "04 #how"; Night Hall amendment 1, section 4
// L5, kept): the nine checks on the record's own pair, Claude's words for each, and the mandate check by check.

const WEB = join(__dirname, "..");
const src = (rel: string) => readFileSync(join(WEB, rel), "utf8");

describe("04 #how", () => {
  it("stands on the second layer's skeleton: rule, kicker 04, the path to the full rulebook, and the H2 whose no is ember", () => {
    const { container } = render(<HowItWorks />);
    const section = container.querySelector<HTMLElement>("section#how")!;
    expect(section).toHaveAttribute("data-paper-section");
    expect(section).toHaveAttribute("aria-labelledby", "how-title");
    expect(section.querySelector(".ps-meta")!.textContent).toMatch(/^04 How it weighsThe rulebook, in full\s→$/);
    expect(within(section.querySelector<HTMLElement>(".ps-meta")!).getByRole("link")).toHaveAttribute("href", "/docs/concepts/mandate#rulebook");
    expect(HOW_PATH.href).toBe("/docs/concepts/mandate#rulebook");
    const h2 = screen.getByRole("heading", { level: 2 });
    expect(h2).toHaveAttribute("id", "how-title");
    expect(h2).toHaveTextContent(/^Nine checks\. The first that fails says no\.$/);
    expect(h2.querySelector('[data-tone="no"]')!.textContent).toBe(HOW_H2.no);
    expect(HOW_H2.lead).toBe(`Nine checks.`);
    expect(FACTS.checksPerTrade.value).toBe(9);
  });

  it("keeps the mechanism line and the page's first gloss of the mandate in its lede", () => {
    const { container } = render(<HowItWorks />);
    expect(HOW_LEAD.startsWith("Claude proposes. The vault decides. ")).toBe(true);
    expect(HOW_LEAD).toContain("the mandate (the vault's public rule set), which Claude cannot change");
    expect(HOW_LEAD).toContain("writes down a Decision either way");
    expect(HOW_LEAD).not.toContain("emits");
    expect(container.querySelector("#how-title")!.nextElementSibling!.textContent).toBe(HOW_LEAD);
  });

  it("weighs the hero's own pair: Claude's refused buy, then its next allowed buy of the same stock", () => {
    const [no, yes] = FINDING_PAGES;
    expect(DECISION_PAGES.find((p) => !p.row.allowed && senderKind(p) === "claude")).toBe(no);
    expect([senderKind(no), senderKind(yes)]).toEqual(["claude", "claude"]);
    expect([no.row.symbol, no.row.action]).toEqual([yes.row.symbol, yes.row.action]);
    expect(HOW_TRADES.map((t) => t.n)).toEqual([no.n, yes.n]);
    // At the snapshot: Decisions 3 and 4, a $4.68 and a $4.64 buy of Alphabet.
    expect(HOW_TRADES.map((t) => t.pick)).toEqual(["Thanksgiving night", "Next morning"]);
    expect([no.row.amountLabel, companyName(no.row.symbol)]).toEqual(["$4.68", "Alphabet"]);
    expect(Math.abs(Number(no.row.amount) - Number(yes.row.amount)) / Number(no.row.amount)).toBeLessThan(0.02);
  });

  it("switches between the two trades with two radios and CSS only, both in the static HTML", () => {
    const { container } = render(<HowItWorks />);
    const fig = container.querySelector<HTMLElement>("figure[data-hw]")!;
    const radios = within(fig).getAllByRole("radio");
    // Each pick's name says the Decision's number in words; the "№ 3" the eye reads is hidden from screen readers.
    expect(radios.map((r) => r.closest("label")!.textContent)).toEqual(["Thanksgiving night (Decision 3)Thanksgiving night№ 3", "Next morning (Decision 4)Next morning№ 4"]);
    expect(within(fig).getByRole("radio", { name: "Thanksgiving night (Decision 3)" })).toBe(radios[0]);
    expect(within(fig).getByRole("radio", { name: "Next morning (Decision 4)" })).toBe(radios[1]);
    expect(radios.map((r) => (r as HTMLInputElement).checked)).toEqual([true, false]);
    expect(new Set(radios.map((r) => r.getAttribute("name")))).toEqual(new Set(["hw-trade"]));
    expect(within(fig).getByRole("group", { name: "Which trade to weigh" }).tagName).toBe("FIELDSET");
    const panels = [...fig.querySelectorAll("[data-hw-panel]")];
    expect(panels.map((p) => [p.getAttribute("data-hw-show"), p.getAttribute("data-decision"), p.getAttribute("data-verdict")])).toEqual([
      ["0", String(HOW_TRADES[0].n), "no"],
      ["1", String(HOW_TRADES[1].n), "yes"],
    ]);
    const quotes = [...container.querySelectorAll("[data-hw-quote]")];
    expect(quotes.map((q) => q.getAttribute("data-hw-show"))).toEqual(["0", "1"]);
    // The switch is CSS: the second radio's :checked hides the first trade's checks and words, its absence the second's.
    expect(SECTION_CSS).toContain('#how:has([data-hw-pick="1"]:checked) [data-hw-show="0"],#how:not(:has([data-hw-pick="1"]:checked)) [data-hw-show="1"]{display:none}');
    // No script decides which trade shows: the island neither reads nor writes the radios' state.
    const island = src("components/sections/HowItWorksMotion.tsx");
    expect(island).not.toMatch(/\.checked|hidden\s*=|style\.display|data-hw-show/);
  });

  it("lists the nine checks in CHECK_LABELS order: for Decision 3 yes, yes, yes, then NYSE is open: no, then never ran", () => {
    const { container } = render(<HowItWorks />);
    const lists = [...container.querySelectorAll("[data-hw-panel] ol")];
    expect(lists).toHaveLength(2);
    const rows = (ol: Element) => [...ol.querySelectorAll("li")].map((li) => li.textContent);
    const stop = (REASON_AT[FINDING_PAGES[0].row.reason as keyof typeof REASON_AT] as { check: number }).check;
    expect(stop).toBe(4);
    expect(rows(lists[0]!)).toEqual(
      CHECK_LABELS.map((l, i) => `0${i + 1}${l}: ${i + 1 < stop ? "yes" : i + 1 === stop ? "no" : "never ran"}`),
    );
    expect(rows(lists[0]!)[3]).toBe("04NYSE is open: no");
    expect(rows(lists[1]!)).toEqual(CHECK_LABELS.map((l, i) => `0${i + 1}${l}: yes`));
    expect(CHECK_WORD).toEqual({ pass: "yes", fail: "no", skip: "never ran" });
    // The number and the lamp are drawn for the eye; a screen reader hears "NYSE is open: no".
    const fail = lists[0]!.querySelector('li[data-c="fail"]')!;
    expect(fail.querySelector(".hw-lamp")).toHaveAttribute("aria-hidden", "true");
    expect(fail.querySelector(".hw-n")).toHaveAttribute("aria-hidden", "true");
    expect(fail.querySelector(".hw-st .sr-only")!.textContent).toBe(": ");
  });

  it("draws a dot in each lamp that lit, and an empty ring for a check that never ran: shape, not only colour", () => {
    const { container } = render(<HowItWorks />);
    const lists = [...container.querySelectorAll<HTMLElement>("[data-hw-panel] ol")];
    const dots = (ol: Element) => [...ol.querySelectorAll("li")].map((li) => li.querySelector("[data-lamp-dot]") !== null);
    expect(dots(lists[0]!)).toEqual([true, true, true, true, false, false, false, false, false]);
    expect(dots(lists[1]!)).toEqual(Array(9).fill(true));
    expect(lists.map((l) => l.dataset.lit)).toEqual(["4", "9"]);
    // Ink for a check a refusal passed on its way, Base Blue on a yes, ember for the check that said no.
    expect(SECTION_CSS).toContain(".hw-dot{position:absolute;inset:2.5px;border-radius:50%;background:var(--color-ink)}");
    expect(SECTION_CSS).toContain('[data-verdict="yes"] .hw-dot{background:var(--color-accent)}');
    expect(SECTION_CSS).toContain('.hw-checks > li[data-c="fail"] .hw-dot{background:var(--color-refuse)}');
  });

  it("says what the checks came to and what it does not claim, with the way to each Decision's raw record", () => {
    const { container } = render(<HowItWorks />);
    const notes = [...container.querySelectorAll("[data-hw-note]")];
    expect(notes.map((n) => n.closest("[data-hw-panel]")!.getAttribute("data-hw-panel"))).toEqual(["0", "1"]);
    expect(notes.map((n) => n.textContent)).toEqual([
      "Decision 3 stopped at check 4. Checks 5 to 9 never ran, so this page does not say they passed. See the raw record →",
      "Decision 4 passed all 9 checks, the next morning, with NYSE open. See the raw record →",
    ]);
    // The second trade's panel is display: none until it is picked, so the query reaches into hidden ones too.
    const raw = screen.getAllByRole("link", { name: "See the raw record", hidden: true }).map((a) => a.getAttribute("href"));
    expect(raw).toEqual(HOW_TRADES.map((t) => `/ledger/${t.n}#check-it-yourself`));
  });

  it("quotes Claude's words for each trade from its own transaction, as text, the yes's whole reason with its pp gloss", () => {
    const { container } = render(<HowItWorks />);
    const quotes = [...container.querySelectorAll<HTMLElement>("figure[data-hw-quote]")];
    expect(quotes.map((q) => q.querySelector("figcaption")!.textContent)).toEqual([QUOTE_KICKER, QUOTE_KICKER]);
    expect(QUOTE_KICKER).toBe("Claude's words, in the transaction");
    const [d3, d4] = quotes.map((q) => q.querySelector("blockquote")!);
    // Decision 3's: the sentence of its reason the record's first moment quotes, which its own calldata carries.
    expect(d3!.textContent).toBe(`“${RECORD_MOMENTS[0].quote}”`);
    expect(d3!.textContent).toBe("“The market is closed, so the contract may refuse; the refusal is worth recording.”");
    expect(FINDING_PAGES[0].claude!.text).toContain(RECORD_MOMENTS[0].quote);
    expect(quotes[0]!.querySelector(".hw-quote-g")!.textContent).toBe("One sentence of Claude's reason for Decision 3; the ledger has all of it.");
    // Decision 4's: its whole reason, decoded from its transaction (content/hero-reason.ts), and the gloss of its pp.
    expect(d4!.textContent).toBe(`“${heroReason().text}”`);
    expect(FINDING_PAGES[1].claude!.text).toBe(heroReason().text);
    expect(quotes[1]!.querySelector(".hw-quote-g")!.textContent).toBe(PP_GLOSS);
    // A text node only, never markup.
    for (const q of [d3, d4]) expect(q!.children).toHaveLength(0);
    // The yes's card is the landing's one copy of Claude's reason for its first allowed trade.
    expect(container.querySelectorAll("[data-hero-reason]")).toHaveLength(1);
    expect(quotes[1]).toHaveAttribute("data-hero-reason");
  });

  it("puts Claude's words at the foot of the text column, so both columns end together", () => {
    const { container } = render(<HowItWorks />);
    const text = container.querySelector(".hw-grid > .ps-text")!;
    expect([...text.children].map((el) => el.tagName)).toEqual(["H2", "P", "FIGURE", "FIGURE"]);
    for (const q of container.querySelectorAll("[data-hw-quote]")) expect(q.classList).toContain("ps-push");
    // One column (to 960 px): heading, lede, the checks, then Claude's words.
    expect(SECTION_CSS).toContain(".hw-grid > .ps-text{display:contents}");
    expect(SECTION_CSS).toContain(".hw-grid > .ps-text > .hw-quote{order:4;margin-top:14px}");
  });

  it("sums the mandate up check by check: eight cells, each limit tagged with the check that returns its refusal", () => {
    const { container } = render(<HowItWorks />);
    const dl = container.querySelector<HTMLElement>("dl[data-rule-cells]")!;
    expect(dl).toHaveAttribute("aria-labelledby", "how-rules-k");
    expect(container.querySelector("#how-rules-k")!.textContent).toBe("The mandate, check by check");
    const cells = [...dl.children].map((d) => [d.querySelector("dt")!.textContent, d.querySelector("dd")!.textContent, d.getAttribute("data-check")]);
    expect(cells).toEqual([
      ["Check 01 stocks only: NVIDIA, Alphabet, Apple", "3", "1"],
      ["Check 04 only while NYSE is open, New York time", "9:30–4:00", "4"],
      ["Check 05 the official price must be under 25 hours old", "25 h", "5"],
      ["Check 07 trading price within 1% of the official price", "1%", "7"],
      ["Check 08 at most $50 a trade, and $100 a day", "$50", "8"],
      ["Check 09 no buy may take one stock past 25% of the vault", "25%", "9"],
      ["The rulebook 19 typed ways to say no, each written down", "19", null],
      ["The rulebook a rule change waits 24 hours in public before it counts", "24 h", null],
    ]);
    // Each line reads whole on its own: none leans on the figure beside it with a "this", and a limit's line carries
    // its own value (check 09 once read "past this of the vault" on the live landing).
    for (const c of RULE_CELLS) expect(c.text).not.toMatch(/\bthis\b/);
    for (const c of RULE_CELLS.slice(2)) expect(c.text).toContain(c.value.replace(/ h$/, " hours"));
    // Each value from its source.
    const m = FACTS.mandate.value;
    expect(RULE_CELLS.map((c) => c.value)).toEqual([
      String(FACTS.basket.value.length),
      "9:30–4:00",
      `${m.maxStalenessSec / 3600} h`,
      `${m.maxPremiumBps / 100}%`,
      `$${m.perTradeCapUsd}`,
      `${LIVE_CAP.bps / 100}%`,
      String(REASONS.length),
      `${FACTS.timelockHours.value} h`,
    ]);
    expect(FACTS.nyseSessionMin.value).toEqual({ open: 570, close: 960 });
    // Each check's tag names the check that returns that limit's refusal.
    for (const [c, code] of RULE_CELLS.slice(0, 6).map((c, i) => [c, ["TOKEN_NOT_ALLOWED", "MARKET_CLOSED", "FEED_STALE", "PREMIUM_TOO_HIGH", "SIZE_LIMIT", "CONCENTRATION"][i]] as const)) {
      expect(c.check).toBe((REASON_AT[code as keyof typeof REASON_AT] as { check: number }).check);
      expect(CHECK_LABELS[c.check! - 1]).toBeDefined();
    }
    // The nineteen refusals lead to the docs page that lists every one (PLAN section 3, "Refusals → /docs").
    expect(within(dl).getByRole("link", { name: `${REASONS.length} typed ways to say no, each written down` })).toHaveAttribute("href", "/docs/concepts/refusal-codes");
    // A cap the owner moves moves the cell, and a session that is not NYSE's regular one fails the build.
    expect(ruleCells(m, 3000)[5]!.value).toBe("30%");
    expect(ruleCells(m, 3000)[5]!.text).toBe("no buy may take one stock past 30% of the vault");
    expect(() => ruleCells({ ...m, sessionMode: "FEED_24_5" })).toThrow(/no longer holds/);
  });

  it("leaves the decoded event to the Decision's page and never says what the copy rules ban", () => {
    const { container } = render(<HowItWorks />);
    const text = container.textContent!;
    for (const gone of ["rationaleHash", "keccak256", "Builder Code", "ERC-8021", "event Decision", "DECODED", "Basescan"]) expect(text).not.toContain(gone);
    expect(text).not.toMatch(/0x[0-9a-f]{8}/i);
    for (const banned of ["only the clock changed", "same amount", "frozen", "emits", "profit", "revenue", "not reached"]) expect(text).not.toContain(banned);
  });
});

describe("the checks' one-shot light", () => {
  afterEach(() => vi.unstubAllGlobals());

  const list = (lit: number) => {
    const ol = document.createElement("ol");
    const dots = Array.from({ length: lit }, () => {
      const li = document.createElement("li");
      const dot = document.createElement("span");
      dot.setAttribute("data-lamp-dot", "");
      const animate = vi.fn(() => ({}) as Animation);
      Object.assign(dot, { animate, getAnimations: () => [] });
      li.append(dot);
      ol.append(li);
      return animate;
    });
    // A check that never ran has no dot.
    ol.append(document.createElement("li"));
    return { ol, dots };
  };
  const motion = (reduce: boolean) =>
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: reduce && q === "(prefers-reduced-motion: reduce)", media: q }));

  it("lights a lamp every 160 ms, each from scale .4 to its frame in 240 ms, ending at 720 ms for a stop at check 4", () => {
    motion(false);
    expect(HW_TICK_MS).toBe(160);
    expect(HW_LAMP).toEqual({ duration: 240, from: 0.4, easing: "cubic-bezier(0.16, 1, 0.3, 1)" });
    for (const [lit, ends] of [
      [4, 720],
      [9, 1520],
    ] as const) {
      const { ol, dots } = list(lit);
      expect(lightChecks(ol)).toHaveLength(lit);
      dots.forEach((animate, i) => {
        expect(animate).toHaveBeenCalledTimes(1);
        expect(animate).toHaveBeenCalledWith([{ opacity: 0, transform: "scale(0.4)" }, { opacity: 1, transform: "none" }], {
          duration: 240,
          delay: 160 * i,
          easing: HW_LAMP.easing,
          fill: "backwards",
        });
      });
      expect(160 * (lit - 1) + 240).toBe(ends);
    }
  });

  it("does nothing under reduced motion, so the lamps stay on their final frame", () => {
    motion(true);
    const { ol, dots } = list(4);
    expect(lightChecks(ol)).toEqual([]);
    for (const animate of dots) expect(animate).not.toHaveBeenCalled();
  });

  it("fills nothing forwards, so the base style is the final frame; armed lamps wait unseen, never in the static HTML", () => {
    expect(src("lib/motion/check-bar.ts")).not.toMatch(/fill: "(forwards|both)"/);
    expect(SECTION_CSS).toContain("[data-hw][data-hw-armed] [data-lamp-dot]{opacity:0}");
    const { container } = render(<HowItWorks />);
    expect(container.querySelector("[data-hw-armed]")).toBeNull();
  });});
