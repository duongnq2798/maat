import { fireEvent, render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import GapIndexPage from "@/app/(site)/gap-index/page";
import Page from "@/app/(site)/page";
import TryPage, { metadata as tryMetadata } from "@/app/(site)/try/page";
import { OG_IMAGE } from "@/lib/og-image";
import { LANDING_LINKS } from "@/components/sections/LandingFooter";
import { ProofEngine } from "@/components/sections/ProofEngine";
import { recordedRows } from "@/components/sections/vault-rows";
import { ASK_CTA, OLD_ANCHORS, OLD_ANCHORS_SCRIPT } from "@/content/hero";
import { MAINNET_DECISIONS } from "@/content/recorded-decisions";
import { SITE } from "@/lib/site";

function setup() {
  return render(<Page />).container;
}

describe("landing page", () => {
  it("has one h1 and never skips a heading level on the way down", () => {
    const levels = [...setup().querySelectorAll("h1,h2,h3,h4,h5,h6")].map((h) => Number(h.tagName.slice(1)));
    expect(levels[0]).toBe(1);
    expect(levels.filter((l) => l === 1)).toHaveLength(1);
    levels.forEach((l, i) => {
      if (i > 0) expect(l - levels[i - 1]!).toBeLessThanOrEqual(1);
    });
  });

  it("every in-page link has a target", () => {
    const c = setup();
    const ids = new Set([...c.querySelectorAll('a[href^="#"]')].map((a) => a.getAttribute("href")!.slice(1)));
    // The nav lists pages, not the landing's sections, so the in-page links are the skip link, the home link and the
    // hero's and the sections' own links. The footer's "Watch the film" opens the film band (spec 2026-11-27 section 2).
    // Since the paper redesign (PLAN sections 2 and 3) the hero's second CTA opens the record under it, and the audience
    // line and the Weighbook, whose rows opened the looks and the rehearsal, left the first screen.
    // The record's simulator link left with the night band (PLAN PR 4); the agent section's link to the nineteen
    // refusals left with them for /docs (PLAN PR 5). Since PLAN PR 7 the footer is the paper one, whose links are pages,
    // so the film band keeps no in-page link; it is section 02, under the record.
    expect([...ids].sort()).toEqual(["main", "record", "top"]);
    for (const id of ids) expect(c.querySelector(`#${id}`), `#${id}`).not.toBeNull();
  });

  it("defines the mandate where the page's prose first names it (spec 2026-11-27 section 4)", () => {
    const c = setup();
    // The text a reader sees, in order: not a hidden tab panel and not the noscript line.
    let text = "";
    const walker = document.createTreeWalker(c, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (n.parentElement?.closest("[hidden], noscript, script")) continue;
      text += `${n.textContent} `;
    }
    const at = text.search(/\bmandate\b/i);
    expect(at).toBeGreaterThan(-1);
    expect(text.slice(at)).toMatch(/^mandate \(the vault's public rule set\)/);
  });

  // The paper redesign's final order (PLAN section 2, PR 7): the hero, then six numbered sections: the vault's real
  // answers (01 #record, folding in the treasury loop's heading, ruling R1), the film, the agent's journal, how it weighs,
  // the rehearsal and the visitor's turn, which closes the page above the footer. The problem cards, the builders'
  // section and the simulator left for /gap-index, the docs and /try (PLAN section 3).
  it("orders the sections the paper redesign's way, the vault's real answers and then the film band under the hero", () => {
    const c = setup();
    const main = c.querySelector("main")!;
    const order = [...main.children].map((el) => el.id || el.getAttribute("aria-labelledby") || el.getAttribute("aria-label"));
    expect(order).toEqual(["top", "record", "film", "looks", "how", "rehearsal", "ask"]);
    expect(c.querySelector("#top")!.nextElementSibling).toBe(c.querySelector("#record"));
    expect(c.querySelector("#record")!.nextElementSibling).toBe(c.querySelector("#film"));
    expect(main.nextElementSibling!.tagName).toBe("FOOTER");
    expect(c.querySelector("#try, #agents, section[aria-labelledby=problem-title]")).toBeNull();
  });

  // PLAN section 3, "Old anchors": a link to a section that left sends the visitor on, before the page paints.
  it("sends the old anchors of the sections that left to their new homes, #try with its query", () => {
    const c = setup();
    const scripts = [...c.querySelectorAll("script")];
    expect(scripts.map((x) => x.textContent)).toEqual([OLD_ANCHORS_SCRIPT]);
    expect(OLD_ANCHORS).toEqual({
      "#try": "/try",
      "#agents": "/docs/concepts/agent-checklist#ask-the-vault-before-you-trade",
      "#reasons": "/docs/concepts/refusal-codes",
      "#mandate": "/docs/concepts/mandate#rulebook",
    });
    // Run against a fake location: each old anchor replaces itself with its home; any other hash stays.
    const visit = (hash: string, search = "") => {
      const went: string[] = [];
      new Function("location", OLD_ANCHORS_SCRIPT.replace(/,location\)$/, ",arguments[0])"))({ hash, search, replace: (u: string) => went.push(u) });
      return went;
    };
    expect(visit("#try", "?day=2026-11-26&at=1030&buy=GOOGLc-10")).toEqual(["/try?day=2026-11-26&at=1030&buy=GOOGLc-10#try"]);
    expect(visit("#agents")).toEqual(["/docs/concepts/agent-checklist#ask-the-vault-before-you-trade"]);
    expect(visit("#reasons")).toEqual(["/docs/concepts/refusal-codes"]);
    expect(visit("#mandate")).toEqual(["/docs/concepts/mandate#rulebook"]);
    for (const stay of ["", "#film", "#looks", "#how", "#rehearsal", "#record", "#ask", "#top"]) expect(visit(stay), stay).toEqual([]);
    // The script is small: the plan's 300 B for the map and its one line.
    expect(OLD_ANCHORS_SCRIPT.length).toBeLessThanOrEqual(300);
  });

  it("leaves the fork run's ledger to /ledger: no ledger section, table or fork rows on the landing", () => {
    const c = setup();
    expect(c.querySelector("#ledger")).toBeNull();
    // The one table on the landing is the looks chart's table view (amendment 1, section 5, C1), not a ledger.
    expect([...c.querySelectorAll("table")].map((t) => t.closest("section")?.id)).toEqual(["looks"]);
    expect(screen.queryByRole("region", { name: "Decision ledger" })).toBeNull();
    expect(c.textContent).not.toContain("Every answer is public.");
  });

  // Spec 2026-11-27 section 3: every number of the fork test or the simulator carries a badge, "fork · 5-7 Nov" or
  // "simulated", in the Problem charts and the simulator too. The engine card, whose fork replay carries its own badge
  // and whose mainnet face carries none, moved to /proof with the paper redesign (PLAN section 3): it is weighed there.
  // Since PLAN PR 7 the problem cards are on /gap-index and the simulator is /try, so the landing carries no badge.
  it(
    "badges every fork or simulated number: the Problem's premiums and multiplier on /gap-index, the replay and the simulator on /try",
    { timeout: 15_000 },
    async () => {
      const engine = render(<ProofEngine />).container;
      // WOW plan V1: the replay renders when its tab is chosen.
      fireEvent.click(within(engine).getByRole("tab", { name: "Before mainnet (fork test)" }));
      // The panel's chunk loads on the click: a first import in the test runner can take over a second.
      await within(engine).findByRole("group", { name: "Choose a moment" }, { timeout: 8000 });
      const badges = (root: Element, kind: "fork" | "simulated") =>
        [...root.querySelectorAll<HTMLElement>(`[data-badge="${kind}"]`)].map((b) => b.textContent);
      expect(badges(engine.querySelector("#engine-panel-fork")!, "fork")).toEqual(["fork · 5-7 Nov · block 53,551,627"]);
      expect(engine.querySelector("#engine-panel-mainnet [data-badge]")).toBeNull();
      const c = setup();
      expect(c.querySelector("[data-hero-card], [role='tab']")).toBeNull();
      expect(c.querySelector("[data-badge]")).toBeNull();
      const gap = render(<GapIndexPage />).container;
      const problem = gap.querySelector('section[aria-labelledby="problem-title"]')!;
      const [week, premium, multiplier] = [...problem.querySelectorAll("article")];
      expect(badges(premium!, "fork")).toEqual(["fork · 5-7 Nov"]);
      expect(badges(multiplier!, "fork")).toEqual(["fork · 5-7 Nov"]);
      // The week chart draws the contract's calendar, not a fork reading: no badge.
      expect(week!.querySelector("[data-badge]")).toBeNull();
      const sim = render(<TryPage />).container.querySelector("#try")!;
      expect(badges(sim, "simulated")).toEqual(["simulated", "simulated"]);
      const fixed = [...sim.querySelectorAll("li[data-fixed]")];
      expect(fixed.length).toBeGreaterThan(0);
      for (const row of fixed) expect(badges(row, "fork")).toEqual(["fork · 5-7 Nov"]);
      // The notes under the simulator that give the fork test's block, feed age, premiums and starting balance carry its
      // badge too; the note on what the simulator simulates carries none.
      const notes = [...sim.querySelectorAll<HTMLElement>("p[data-try-note]")];
      expect(notes.map((n) => [n.dataset.tryNote, badges(n, "fork")])).toEqual([
        ["Simulated", []],
        ["Fixed at fork values", ["fork · 5-7 Nov"]],
        ["Starting point", ["fork · 5-7 Nov"]],
      ]);
      for (const b of sim.querySelectorAll("[data-badge]")) expect(b).toHaveAttribute("title");
    },
  );

  it("gives /try its own title and canonical, and the landing's link preview image, since its openGraph replaces the layout's", () => {
    expect(tryMetadata.title).toBe(`Simulator · ${SITE.name}`);
    expect(tryMetadata.alternates?.canonical).toBe("/try");
    expect(tryMetadata.openGraph?.images).toEqual([OG_IMAGE]);
    expect(tryMetadata.twitter?.images).toEqual([OG_IMAGE]);
  });

  it("lets a visitor try the mandate on /try, labeled as a simulation of the default one with the live vault cap", () => {
    const section = render(<TryPage />).container.querySelector("#try") as HTMLElement;
    // The section is the page: its title is the page's one h1.
    expect(within(section).getByRole("heading", { level: 1 })).toHaveTextContent("Try to make it say no.");
    expect(section).toHaveTextContent("A simulation of the default mandate, with the live vault's 25% cap per stock, running in your browser.");
    expect(section).toHaveTextContent("The contract is the source of truth.");
    expect(within(section).getByText("default mandate, live 25% cap · not the contract")).toBeInTheDocument();
    expect(section).toHaveTextContent(
      "weekends, and the 12 holidays and 3 early closes the calendar lists, up to Fri 24 Dec 2027)",
    );
    expect(section).toHaveTextContent("0.53% for NVDAc (NVIDIA), 0.49% for GOOGLc (Alphabet) and 0.29% for AAPLc (Apple)");
    expect(section).toHaveTextContent(
      "an official price for NVDAc 14 s old (the GOOGLc and AAPLc prices are assumed fresh), no stock split",
    );
    expect(section).toHaveTextContent("the token list, the per-trade and daily caps, the weight, capped at 25% as on the live vault, and the vault's USDC balance.");
    expect(section).toHaveTextContent("Each day starts with $200 USDC and no stock");
    expect(within(section).getByRole("link", { name: "MarketCalendar.sol" })).toHaveAttribute(
      "href",
      `${SITE.repoUrl}/blob/main/contracts/src/MarketCalendar.sol`,
    );
    expect(within(section).getByRole("link", { name: "MandateVault.sol" })).toHaveAttribute(
      "href",
      `${SITE.repoUrl}/blob/main/contracts/src/MandateVault.sol`,
    );
  });

  // Paper redesign, PLAN section 3 and PR 5: the rulebook card and the nineteen refusals moved to /docs, where
  // test/rulebook.test.tsx and test/docs-components.test.tsx hold them; 04 #how sums the mandate up check by check and
  // leads to both.
  it("leaves the rulebook and the nineteen refusals to /docs, and sums the mandate up in How it works", () => {
    const c = setup();
    expect(c.querySelector("#mandate, #reasons, [data-rulebook]")).toBeNull();
    const how = c.querySelector("#how") as HTMLElement;
    expect(how.querySelectorAll("dl[data-rule-cells] > div")).toHaveLength(8);
    expect(within(how).getByRole("link", { name: "The rulebook, in full" })).toHaveAttribute("href", "/docs/concepts/mandate#rulebook");
    expect(within(how).getByRole("link", { name: /^\d+ typed ways to say no, each written down$/ })).toHaveAttribute("href", "/docs/concepts/refusal-codes");
    // No section reads the vault any more, so the landing mounts no reader of Base.
    expect(c.querySelector("[data-weight-source]")).toBeNull();
  });

  it("folds the treasury loop's heading into #record, under its H2, and keeps no loop section (amendment 2, ruling R1)", () => {
    const c = setup();
    // Story plan P0-2, ruling R1: the vault paid its first bill, so the heading says so; test/record.test.tsx holds it
    // to the vault's Decisions. The loop's steps and its lending line are /docs's now (test/top.test.tsx, "built on").
    const h3 = screen.getByRole("heading", { level: 3, name: "Buying is live. Its first bill is paid." });
    expect(h3.closest("section")!.id).toBe("record");
    expect(c.querySelector("section[aria-labelledby=loop-title]")).toBeNull();
    // Lending stays off the record: the vault holds no credit Decision on Base mainnet, and the agent's policy keeps
    // credit actions off by default.
    expect(recordedRows(MAINNET_DECISIONS.value).filter((r) => ["SUPPLY", "WITHDRAW_COLLATERAL", "BORROW", "REPAY"].includes(r.action))).toEqual([]);
    expect(readFileSync("../agent/src/policy.ts", "utf8")).toContain("creditActions: false };");
    expect(c.querySelector("#record")!.textContent).not.toMatch(/armed|Equities Hub|health factor|lending|x402|fork only/i);
  });

  it("closes with the visitor's turn, then the paper footer: the tagline, the project links and the disclosure", () => {
    const c = setup();
    // Spec 2026-11-30 (landing "brief the agent first"): /ask leads the hero's CTAs. Since the paper redesign (PLAN
    // section 2) the hero's says /ask's dare in /ask's own words, and 06 #ask, the last section, ends on "Brief the agent".
    const ask = (name: string) =>
      screen.getAllByRole("link", { name }).map((a) => [a.closest("header, section")!.id, a.getAttribute("href")]);
    expect(ask(ASK_CTA.label)).toEqual([["top", "/ask"]]);
    expect(ask("Brief the agent")).toEqual([["ask", "/ask"]]);
    expect(ask("No wallet? Try the simulator")).toEqual([["ask", "/try"]]);
    const footer = c.querySelector("footer")!;
    expect(within(footer).queryByRole("heading")).toBeNull();
    const links = within(within(footer).getByRole("list", { name: "Project links" }))
      .getAllByRole("link")
      .map((a) => [a.textContent, a.getAttribute("href")]);
    expect(links).toEqual([
      ["Ledger", "/ledger"],
      ["Proof", "/proof"],
      ["Docs", SITE.docsUrl],
      ["Gap Index", "/gap-index"],
      ["Simulator", "/try"],
      ["Agent skill", "/skill.md"],
      ["GitHub", SITE.repoUrl],
      [`X ${SITE.xHandle}`, SITE.xUrl],
    ]);
    expect(links).toEqual(LANDING_LINKS.map((l) => [l.label, l.href]));
    // The disclosure the first screen opens its fine print with, in bold, then the disclaimer, word for word.
    expect(within(footer).getByText(SITE.footerLine).tagName).toBe("B");
    expect(footer).toHaveTextContent(`${SITE.footerLine} ${SITE.disclaimer}`);
    expect(within(footer).getByText(SITE.tagline)).toBeInTheDocument();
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
    expect(figures[0]!.getAttribute("class")!.split(" ")).not.toEqual(expect.arrayContaining(["sm:hidden"]));
    expect(c.querySelector("#top figure[data-hero-reason]")).toBeNull();
  });

  it("uses no raster images", () => {
    // The film's poster is its <video>'s own attribute, not an <img> (spec 2026-11-27 section 2).
    expect(setup().querySelectorAll("img")).toHaveLength(0);
  });
});
