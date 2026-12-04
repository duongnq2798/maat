import { fireEvent, render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import Page from "@/app/(site)/page";
import { ProofEngine } from "@/components/sections/ProofEngine";
import { recordedRows } from "@/components/sections/vault-rows";
import { ASK_CTA } from "@/content/hero";
import { MAINNET_DECISIONS } from "@/content/recorded-decisions";
import {
  REASON_GROUPS,
  REASON_LABEL,
  REASON_MEANING,
  REASONS,
  type RefusalCode,
} from "@/content/reasons";
import { SITE } from "@/lib/site";

function setup() {
  return render(<Page />).container;
}

describe("landing page", () => {
  it("has one h1 and never skips a heading level on the way down", () => {
    const levels = [...setup().querySelectorAll("h1,h2,h3,h4,h5,h6")].map((h) =>
      Number(h.tagName.slice(1)),
    );
    expect(levels[0]).toBe(1);
    expect(levels.filter((l) => l === 1)).toHaveLength(1);
    levels.forEach((l, i) => {
      if (i > 0) expect(l - levels[i - 1]!).toBeLessThanOrEqual(1);
    });
  });

  it("every in-page link has a target", () => {
    const c = setup();
    const ids = new Set(
      [...c.querySelectorAll('a[href^="#"]')].map((a) =>
        a.getAttribute("href")!.slice(1),
      ),
    );
    // The nav lists pages, not the landing's sections, so the in-page links are the skip link, the home link and the
    // hero's and the sections' own links. The footer's "Watch the film" opens the film band (spec 2026-11-27 section 2).
    // Since the paper redesign (PLAN sections 2 and 3) the hero's second CTA opens the record under it, and the audience
    // line and the Weighbook, whose rows opened the looks and the rehearsal, left the first screen.
    expect([...ids].sort()).toEqual([
      "film",
      "main",
      "reasons",
      "record",
      "top",
      "try",
    ]);
    for (const id of ids)
      expect(c.querySelector(`#${id}`), `#${id}`).not.toBeNull();
  });

  it("defines the mandate where the page's prose first names it (spec 2026-11-27 section 4)", () => {
    const c = setup();
    // The text a reader sees, in order: not a hidden tab panel and not the noscript line.
    let text = "";
    const walker = document.createTreeWalker(c, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (n.parentElement?.closest("[hidden], noscript")) continue;
      text += `${n.textContent} `;
    }
    const at = text.search(/\bmandate\b/i);
    expect(at).toBeGreaterThan(-1);
    expect(text.slice(at)).toMatch(/^mandate \(the vault's public rule set\)/);
  });

  // Spec 2026-11-27, landing "explain in 10 seconds", section 3: what Maat is, the film, why it matters, how it works and
  // who can reuse it, then the simulator and the reference; the stack it is built on closes the treasury loop's section,
  // the last above the footer (redesign "One balance", Q8).
  // Spec 2026-11-28, landing "a calmer first screen", section 2: the vault's real answers sit between the hero and the film.
  it("orders the sections to explain before they prove, the vault's real answers and then the film band under the hero", () => {
    const c = setup();
    const main = c.querySelector("main")!;
    const order = [...main.children].map(
      (el) =>
        el.id ||
        el.getAttribute("aria-labelledby") ||
        el.getAttribute("aria-label"),
    );
    expect(order).toEqual([
      "top",
      "record",
      "film",
      "looks",
      "problem-title",
      "how",
      "rehearsal",
      "agents",
      "try",
      "reasons",
      "mandate",
      "loop-title",
    ]);
    expect(c.querySelector("#top")!.nextElementSibling).toBe(
      c.querySelector("#record"),
    );
    expect(c.querySelector("#record")!.nextElementSibling).toBe(
      c.querySelector("#film"),
    );
    expect(main.nextElementSibling!.tagName).toBe("FOOTER");
  });

  it("leaves the fork run's ledger to /ledger: no ledger section, table or fork rows on the landing", () => {
    const c = setup();
    expect(c.querySelector("#ledger")).toBeNull();
    // The one table on the landing is the looks chart's table view (amendment 1, section 5, C1), not a ledger.
    expect(
      [...c.querySelectorAll("table")].map((t) => t.closest("section")?.id),
    ).toEqual(["looks"]);
    expect(
      screen.queryByRole("region", { name: "Decision ledger" }),
    ).toBeNull();
    expect(c.textContent).not.toContain("Every answer is public.");
  });

  // Spec 2026-11-27 section 3: every number of the fork test or the simulator carries a badge, "fork · 5-7 Nov" or
  // "simulated", in the Problem charts and the simulator too. The engine card, whose fork replay carries its own badge
  // and whose mainnet face carries none, moved to /proof with the paper redesign (PLAN section 3): it is weighed there.
  it(
    "badges every fork or simulated number: the Problem's premiums and multiplier, the replay and the simulator",
    { timeout: 15_000 },
    async () => {
      const engine = render(<ProofEngine />).container;
      // WOW plan V1: the replay renders when its tab is chosen.
      fireEvent.click(
        within(engine).getByRole("tab", { name: "Before mainnet (fork test)" }),
      );
      // The panel's chunk loads on the click: a first import in the test runner can take over a second.
      await within(engine).findByRole(
        "group",
        { name: "Choose a moment" },
        { timeout: 8000 },
      );
      const badges = (root: Element, kind: "fork" | "simulated") =>
        [...root.querySelectorAll<HTMLElement>(`[data-badge="${kind}"]`)].map(
          (b) => b.textContent,
        );
      expect(
        badges(engine.querySelector("#engine-panel-fork")!, "fork"),
      ).toEqual(["fork · 5-7 Nov · block 53,551,627"]);
      expect(
        engine.querySelector("#engine-panel-mainnet [data-badge]"),
      ).toBeNull();
      const c = setup();
      expect(c.querySelector("[data-hero-card], [role='tab']")).toBeNull();
      const problem = c.querySelector(
        'section[aria-labelledby="problem-title"]',
      )!;
      const sim = c.querySelector("#try")!;
      const [week, premium, multiplier] = [
        ...problem.querySelectorAll("article"),
      ];
      expect(badges(premium!, "fork")).toEqual(["fork · 5-7 Nov"]);
      expect(badges(multiplier!, "fork")).toEqual(["fork · 5-7 Nov"]);
      // The week chart draws the contract's calendar, not a fork reading: no badge.
      expect(week!.querySelector("[data-badge]")).toBeNull();
      expect(badges(sim, "simulated")).toEqual(["simulated", "simulated"]);
      const fixed = [...sim.querySelectorAll("li[data-fixed]")];
      expect(fixed.length).toBeGreaterThan(0);
      for (const row of fixed)
        expect(badges(row, "fork")).toEqual(["fork · 5-7 Nov"]);
      // The notes under the simulator that give the fork test's block, feed age, premiums and starting balance carry its
      // badge too; the note on what the simulator simulates carries none.
      const notes = [...sim.querySelectorAll<HTMLElement>("p[data-try-note]")];
      expect(notes.map((n) => [n.dataset.tryNote, badges(n, "fork")])).toEqual([
        ["Simulated", []],
        ["Fixed at fork values", ["fork · 5-7 Nov"]],
        ["Starting point", ["fork · 5-7 Nov"]],
      ]);
      // Every badge sits on a number of the fork test or the simulator: none elsewhere on the page.
      const elsewhere = [...c.querySelectorAll("[data-badge]")].filter(
        (b) => !problem.contains(b) && !sim.contains(b),
      );
      expect(elsewhere).toEqual([]);
      for (const b of c.querySelectorAll("[data-badge]"))
        expect(b).toHaveAttribute("title");
    },
  );

  // Spec 2026-11-27 section 3: the five groups show by default with their counts and plain labels; "Show all 19" opens
  // the codes; MARKET_CLOSED stays highlighted in both views.
  it("shows the five refusal groups by default, with their counts and labels, and MARKET_CLOSED filled", () => {
    const c = setup();
    const section = c.querySelector("#reasons") as HTMLElement;
    const groups = [...section.querySelectorAll<HTMLElement>("[data-group]")];
    expect(
      groups.map((g) => [
        g.querySelector("h3")!.textContent,
        g.querySelector("h3")!.nextElementSibling!.textContent,
      ]),
    ).toEqual(REASON_GROUPS.map((g) => [g.title, String(g.codes.length)]));
    for (const [i, g] of groups.entries()) {
      const labels = g.querySelector<HTMLElement>("ul[data-labels]")!;
      expect(labels).not.toHaveAttribute("hidden");
      expect([...labels.children].map((li) => li.textContent)).toEqual(
        REASON_GROUPS[i]!.codes.map((code) => REASON_LABEL[code]),
      );
      expect(g.querySelector("ul[id]")).toHaveAttribute("hidden");
    }
    expect(
      [
        ...section.querySelectorAll<HTMLElement>("li[data-label][data-hot]"),
      ].map((li) => li.dataset.label),
    ).toEqual(["MARKET_CLOSED"]);
    const toggle = within(section).getByRole("button", { name: "Show all 19" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(toggle.getAttribute("aria-controls")!.split(" ")).toEqual(
      groups.map((g) => g.querySelector("ul[id]")!.id),
    );
    // The toggle comes before the groups it opens, so opening them never moves it (e2e/smoke.spec.ts checks the screen).
    for (const g of groups)
      expect(
        toggle.compareDocumentPosition(g) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
  });

  it("opens all nineteen refusals once on Show all 19, each titled by its plain label, and highlights only MARKET_CLOSED", () => {
    const c = setup();
    const section = c.querySelector("#reasons") as HTMLElement;
    expect(
      within(section).getByRole("heading", { level: 2 }),
    ).toHaveTextContent("Nineteen typed ways to say no.");
    fireEvent.click(
      within(section).getByRole("button", { name: "Show all 19" }),
    );
    const toggle = within(section).getByRole("button", {
      name: "Show the groups only",
    });
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    for (const list of section.querySelectorAll("ul[data-labels]"))
      expect(list).toHaveAttribute("hidden");
    for (const list of section.querySelectorAll("ul[id]"))
      expect(list).not.toHaveAttribute("hidden");
    const items = [...section.querySelectorAll<HTMLElement>("li[data-code]")];
    expect(items.map((li) => li.dataset.code).sort()).toEqual(
      [...REASONS].sort(),
    );
    // Each item reads its plain label first, then its code as a tag, then the plain-English meaning.
    for (const li of items) {
      const code = li.dataset.code as RefusalCode;
      expect(li.children).toHaveLength(2);
      const [tag, meaning] = [...li.children];
      expect(tag).toHaveAttribute("data-reason-tag", code);
      expect(tag!.firstElementChild!.textContent).toBe(REASON_LABEL[code]);
      expect(tag!.lastElementChild!.textContent).toBe(code);
      expect(meaning!.textContent).toBe(REASON_MEANING[code]);
    }
    expect(
      [...section.querySelectorAll<HTMLElement>("li[data-code][data-hot]")].map(
        (li) => li.dataset.code,
      ),
    ).toEqual(["MARKET_CLOSED"]);
    fireEvent.click(toggle);
    expect(
      within(section).getByRole("button", { name: "Show all 19" }),
    ).toHaveAttribute("aria-expanded", "false");
    for (const list of section.querySelectorAll("ul[id]"))
      expect(list).toHaveAttribute("hidden");
  });

  it("lets a visitor try the mandate, labeled as a simulation of the default one with the live vault cap", () => {
    const c = setup();
    const section = c.querySelector("#try") as HTMLElement;
    expect(
      within(section).getByRole("heading", { level: 2 }),
    ).toHaveTextContent("Try to make it say no.");
    expect(section).toHaveTextContent(
      "A simulation of the default mandate, with the live vault's 25% cap per stock, running in your browser.",
    );
    expect(section).toHaveTextContent("The contract is the source of truth.");
    expect(
      within(section).getByText(
        "default mandate, live 25% cap · not the contract",
      ),
    ).toBeInTheDocument();
    expect(section).toHaveTextContent(
      "weekends, and the 12 holidays and 3 early closes the calendar lists, up to Fri 24 Dec 2027)",
    );
    expect(section).toHaveTextContent(
      "0.53% for NVDAc (NVIDIA), 0.49% for GOOGLc (Alphabet) and 0.29% for AAPLc (Apple)",
    );
    expect(section).toHaveTextContent(
      "an official price for NVDAc 14 s old (the GOOGLc and AAPLc prices are assumed fresh), no stock split",
    );
    expect(section).toHaveTextContent(
      "the token list, the per-trade and daily caps, the weight, capped at 25% as on the live vault, and the vault's USDC balance.",
    );
    expect(section).toHaveTextContent(
      "Each day starts with $200 USDC and no stock",
    );
    expect(
      within(section).getByRole("link", { name: "MarketCalendar.sol" }),
    ).toHaveAttribute(
      "href",
      `${SITE.repoUrl}/blob/main/contracts/src/MarketCalendar.sol`,
    );
    expect(
      within(section).getByRole("link", { name: "MandateVault.sol" }),
    ).toHaveAttribute(
      "href",
      `${SITE.repoUrl}/blob/main/contracts/src/MandateVault.sol`,
    );
  });

  it("shows the rulebook on one card, with its public timelock", () => {
    const c = setup();
    const section = c.querySelector("#mandate") as HTMLElement;
    // The rule lines, the chart and the band are content/rulebook.ts's, each from its source (test/rulebook.test.tsx).
    // The chip is the vault's mandateHash(), shortened, from its last MandateApplied in the committed snapshot.
    expect(
      within(section).getByRole("heading", {
        level: 2,
        name: "The rulebook fits on one card.",
      }),
    ).toBeInTheDocument();
    expect(
      section.querySelectorAll("[data-rules] > li").length,
    ).toBeGreaterThan(0);
    expect(
      within(section).getByText("mandateHash 0x77a277…661b"),
    ).toBeInTheDocument();
    expect(within(section).getByText("Base mainnet")).toBeInTheDocument();
    expect(
      within(section).getByText(
        "Any rule change waits 24 hours in public, even for the owner.",
      ),
    ).toBeInTheDocument();
  });

  it("explains the treasury loop with fact-backed numbers and where each step stands", () => {
    setup();
    // Story plan P0-2, ruling R1: the vault paid its first bill, so the heading says so.
    expect(
      screen.getByRole("heading", {
        level: 2,
        name: "Buying is live. Its first bill is paid.",
      }),
    ).toBeInTheDocument();
    const section = document.querySelector(
      "section[aria-labelledby=loop-title]",
    )!;
    // DEFAULT_POLICY.driftBps is 500: a stock's weight 5 percentage points off its target, not 5% of it.
    expect(
      within(section as HTMLElement).getByText(
        /rebalanced past a 5-point drift/,
      ),
    ).toBeInTheDocument();
    expect(section.textContent).not.toMatch(/% drift/);
    expect(readFileSync("../agent/src/policy.ts", "utf8")).toContain(
      "driftBps: 500,",
    );
    // Only buying and paying are live, so only they are steps. The vault's Decisions say when the one bill was paid:
    // exactly one PAY_EXPENSE, allowed, on Tue 1 Dec in New York (and in UTC).
    const labels = [...section.querySelectorAll("ol > li > span")].map(
      (el) => el.textContent,
    );
    expect(labels).toEqual([
      "01 · Buy · live",
      "02 · Pay · paid once, Tue 1 Dec",
    ]);
    const bills = recordedRows(MAINNET_DECISIONS.value).filter(
      (r) => r.action === "PAY_EXPENSE",
    );
    expect(bills).toHaveLength(1);
    expect(bills[0]!.allowed).toBe(true);
    expect(bills[0]!.timeLabel).toMatch(/^Tue 1 Dec \d\d:\d\d$/);
    expect(
      new Date(bills[0]!.timestamp! * 1000).toISOString().slice(0, 10),
    ).toBe("2026-12-01");
    expect(screen.queryByText(/pays its own way/)).toBeNull();
    // Lending is one line, not three steps: built, tested on a fork of Base, and off for the agent. The vault records no
    // credit Decision on Base mainnet, and the agent's policy keeps credit actions off by default.
    expect(
      within(section as HTMLElement).getByText(
        "Lending: built and tested on a copy of Base, not switched on for the agent.",
      ),
    ).toBeInTheDocument();
    expect(
      recordedRows(MAINNET_DECISIONS.value).filter((r) =>
        ["SUPPLY", "WITHDRAW_COLLATERAL", "BORROW", "REPAY"].includes(r.action),
      ),
    ).toEqual([]);
    expect(readFileSync("../agent/src/policy.ts", "utf8")).toContain(
      "creditActions: false };",
    );
    expect(
      readFileSync(
        "../contracts/test/fork/MandateVaultCreditFork.t.sol",
        "utf8",
      ),
    ).toContain("function test_creditLoopInSession()");
    expect(section.textContent).not.toMatch(
      /armed|Equities Hub|health factor|x402|fork only/i,
    );
  });

  it("closes with the CTA, disclaimer and tagline verbatim", () => {
    setup();
    // Spec 2026-11-30 (landing "brief the agent first"): /ask leads the hero's CTAs and the footer's. Since the paper
    // redesign (PLAN section 2) the hero's says /ask's dare in /ask's own words.
    const ask = (name: string) =>
      screen
        .getAllByRole("link", { name })
        .map((a) => [
          a.closest("header, footer")!.tagName,
          a.getAttribute("href"),
        ]);
    expect(ask(ASK_CTA.label)).toEqual([["HEADER", "/ask"]]);
    expect(ask("Brief the agent")).toEqual([["FOOTER", "/ask"]]);
    expect(
      screen.getByRole("link", { name: "Follow @maatonbase" }),
    ).toHaveAttribute("href", SITE.xUrl);
    // Spec 2026-11-27 section 2: "Watch it say no." gains the film, in the page on the landing.
    expect(
      screen.getByRole("link", { name: "Watch the film" }),
    ).toHaveAttribute("href", "#film");
    expect(screen.getByRole("link", { name: "Read the code" })).toHaveAttribute(
      "href",
      SITE.repoUrl,
    );
    const links = within(screen.getByRole("list", { name: "Project links" }))
      .getAllByRole("link")
      .map((a) => [a.textContent, a.getAttribute("href")]);
    expect(links).toEqual([
      ["Mainnet ledger", "/ledger"],
      ["Docs", SITE.docsUrl],
      ["Source on GitHub", SITE.repoUrl],
      ["Run the tests in 5 minutes", SITE.quickstartUrl],
      ["Fork evidence", SITE.forkEvidenceUrl],
      ["MIT License", SITE.licenseUrl],
      [SITE.xHandle, SITE.xUrl],
    ]);
    expect(screen.getByText(SITE.disclaimer)).toBeInTheDocument();
    expect(screen.getByText(SITE.tagline)).toBeInTheDocument();
  });

  it("never shows a made-up hash, and leaves the decoded event to the Decision's own page (story plan P0-9)", () => {
    const text = setup().textContent ?? "";
    expect(text).not.toMatch(/0x[0-9a-fA-F]{40,}/);
    expect(text).not.toContain("[from mainnet tx]");
    const agent = MAINNET_DECISIONS.value.find((l) => l.sender === "agent")!;
    const rationaleHash = `0x${agent.data.slice(2 + 4 * 64)}`;
    expect(text).not.toContain(rationaleHash.slice(0, 10));
    expect(text).not.toContain("event Decision");
  });

  // Cold read of 2026-11-28, gap 6, and the paper redesign (PLAN section 3, "HeroReason → #how quote, once on /"): the
  // hero's copy left the first screen with the engine card, so How it works shows Claude's reason at every width.
  it("shows Claude's reason once, in How it works, at every width", () => {
    const c = setup();
    const figures = [...c.querySelectorAll("figure[data-hero-reason]")];
    expect(figures).toHaveLength(1);
    expect(figures[0]!.closest("#how")).not.toBeNull();
    expect(figures[0]!.getAttribute("class")!.split(" ")).not.toEqual(
      expect.arrayContaining(["sm:hidden"]),
    );
    expect(c.querySelector("#top figure[data-hero-reason]")).toBeNull();
  });

  it("uses no raster images", () => {
    // The film's poster is its <video>'s own attribute, not an <img> (spec 2026-11-27 section 2).
    expect(setup().querySelectorAll("img")).toHaveLength(0);
  });
});
