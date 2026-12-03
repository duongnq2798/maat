import { readFileSync } from "node:fs";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Hero } from "@/components/sections/Hero";
import { ASK_CTA, FILM_CTA, HERO_DEFINITION, HERO_PLAIN, heroCtas, TRY_LINK } from "@/content/hero";
import { SITE } from "@/lib/site";

const css = readFileSync("app/globals.css", "utf8");
const hero = () => document.getElementById("top")!;
const classes = (el: Element) => el.getAttribute("class")!.split(" ");

describe("the hero (spec 2026-11-23 sections 6.1, 6.2 and 9.1)", () => {
  it("draws the tick ruler where the masked grid was", () => {
    render(<Hero />);
    const ruler = hero().querySelector(":scope > [data-ruler]");
    expect(ruler).not.toBeNull();
    expect(ruler).toHaveAttribute("aria-hidden", "true");
    expect(hero().querySelector(".grid-bg")).toBeNull();
    // The desktop glow meant nothing, so the landing's second pass took it out (redesign "One balance", Q8).
    expect(hero().querySelector(".hero-glow")).toBeNull();
  });

  it("sets the H1 at clamp(44px,5.4vw,78px), line-height .96 and -0.055em, balanced, with its words unchanged", () => {
    render(<Hero />);
    const h1 = screen.getByRole("heading", { level: 1 });
    // Balanced so no width leaves "trade." alone on the last line (review finding #36 of 2026-11-28).
    expect(classes(h1)).toEqual(
      expect.arrayContaining([
        "text-[clamp(44px,5.4vw,78px)]",
        "leading-[0.96]",
        "tracking-[-0.055em]",
        "font-semibold",
        "[text-wrap:balance]",
      ]),
    );
    expect(h1).toHaveTextContent("The AI agent that knows when not to trade.");
  });

  it("says the plain line under the H1, then the finding, what Maat is, who it is for, the CTAs, the key, the Weighbook and the live strip", () => {
    render(<Hero />);
    // Since the Night Hall's amendment 1 (ruling A3, section 4 L1) the DOM follows a phone's order: the H1, the plain
    // line (story plan R4), the finding (test/hero-finding.test.tsx), the definition, the audience, the CTAs and the
    // evidence key, then the Weighbook and the live strip with its text links. From xl the grid places them.
    const h1 = screen.getByRole("heading", { level: 1 });
    const plain = h1.nextElementSibling!;
    expect(plain).toHaveAttribute("data-hero-plain");
    expect(plain).toHaveTextContent(HERO_PLAIN);
    const finding = plain.nextElementSibling!;
    expect(finding).toHaveAttribute("data-hero-finding");
    const definition = finding.nextElementSibling!;
    expect(definition).toHaveAttribute("data-hero-definition");
    expect(definition.tagName).toBe("P");
    expect(definition).toHaveTextContent(HERO_DEFINITION);
    // Cold read of 2026-11-28, gap 1: who Maat is for, as the definition's second half, its builders linked.
    const audience = definition.nextElementSibling!;
    expect(audience.tagName).toBe("P");
    expect(audience).toHaveAttribute("data-hero-audience");
    expect(audience.textContent).toBe("For agent builders, not investors: only the owner can fund the vault.");
    const audienceLinks = [...audience.querySelectorAll("a")];
    expect(audienceLinks).toHaveLength(1);
    expect(audienceLinks[0]).toHaveAttribute("href", "#agents");
    expect(classes(audienceLinks[0]!)).toContain("tap");
    const ctas = audience.nextElementSibling!;
    expect(ctas.querySelectorAll(":scope > [data-hero-cta]")).toHaveLength(2);
    const key = ctas.nextElementSibling!;
    expect(key).toHaveAttribute("data-hero-key");
    // The key ends the hero's first row; the Weighbook heads its second (each row its own grid).
    expect(key.nextElementSibling).toBeNull();
    const weighbook = key.parentElement!.nextElementSibling!.firstElementChild!;
    expect(weighbook).toHaveAttribute("data-weighbook");
    expect(hero().querySelector("[data-hero-steps]")).toBeNull();
    const strip = weighbook.nextElementSibling!.firstElementChild!;
    expect(strip).toHaveAttribute("data-live-strip");
    // The text links end the strip's block.
    const row = strip.nextElementSibling!;
    expect(row.querySelector('a[href="#try"]')).not.toBeNull();
    expect(row.nextElementSibling).toBeNull();
    // The site's description stays the meta description; the hero no longer repeats it.
    expect(hero()).not.toHaveTextContent(SITE.description);
  });

  it("sets both CTAs 48 px and side by side on phones where both fit, 44 px from sm, the evidence key next", () => {
    render(<Hero />);
    const ctas = [...hero().querySelectorAll<HTMLAnchorElement>("[data-hero-cta]")];
    expect(ctas.map((a) => a.getAttribute("href"))).toEqual(heroCtas().map((c) => c.href));
    expect(ctas.map((a) => a.className.split(" ")[0])).toEqual(["pill-dark", "pill-line"]);
    // The arrow is drawn, not read: each link's name is its label, and "Brief the agent" is /ask's own H1.
    expect(screen.getByRole("link", { name: ASK_CTA.label })).toBe(ctas[0]);
    expect(screen.getByRole("link", { name: FILM_CTA.label })).toBe(ctas[1]);
    expect(ctas[0]!.querySelector('[aria-hidden="true"]')).toHaveTextContent("→");
    expect(ctas[1]!.querySelector('[aria-hidden="true"]')).toBeNull();
    // Side by side wherever both fit, each growing to fill a phone's row; stacked where they do not fit (360 px).
    const group = ctas[0]!.parentElement!;
    expect(classes(group)).toEqual(expect.arrayContaining(["flex", "flex-wrap", "gap-3"]));
    expect(classes(group)).not.toContain("flex-col");
    for (const a of ctas) expect(classes(a)).toEqual(expect.arrayContaining(["min-h-12", "grow", "sm:min-h-11", "sm:grow-0", "justify-center"]));
    expect(group.nextElementSibling).toHaveAttribute("data-hero-key");
  });

  it("opens /ask with the first CTA and the film band with the second, and the simulator from a text link (spec 2026-11-30)", () => {
    expect(heroCtas(true)).toEqual([
      { label: "Brief the agent", href: "/ask", arrow: "→" },
      { label: "Watch the film (1:40)", href: "#film" },
    ]);
    // While the owner's switch keeps /ask closed the nav does not link it (test/top.test.tsx), and nor does the hero.
    expect(heroCtas(false)).toEqual([FILM_CTA]);
    // The simulator runs in the browser, not on the vault, and its link says so.
    expect(TRY_LINK).toEqual({ label: "Try to make it say no in the simulator", href: "#try", arrow: "↓" });
    render(<Hero />);
    const row = hero().querySelector('a[href="#try"]')!.parentElement!;
    expect([...row.querySelectorAll("a")].map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
      ["Try to make it say no in the simulator ↓", "#try"],
      ["Run the tests in 5 minutes →", SITE.quickstartUrl],
    ]);
    for (const a of row.querySelectorAll("a")) expect(classes(a)).toEqual(["tap"]);
    // 24 px between wrapped rows, so neither link's 44 px tap area reaches the other.
    expect(classes(row)).toEqual(expect.arrayContaining(["flex", "flex-wrap", "gap-6"]));
    expect(screen.getByRole("link", { name: TRY_LINK.label })).toHaveAttribute("href", "#try");
  });

  it("keeps the engine card alone in its cell, with no round note copied into the build (first-glance plan, PR B)", () => {
    render(<Hero />);
    const card = hero().querySelector("[data-hero-card]")!;
    // The card is the column's only child: the note that sat under it quoted one round, days old when a judge read it.
    expect(card.parentElement!.children).toHaveLength(1);
    expect(hero().querySelector("[data-hero-note]")).toBeNull();
    expect(hero()).not.toHaveTextContent("last round recorded in this build");
    expect(hero()).not.toHaveTextContent("Newer rounds on /now");
  });

  it("sets .h2 at clamp(32px, 3.6vw, 52px) and -0.045em, balanced", () => {
    expect(css).toMatch(
      /\.h2\s*\{\s*margin:\s*0;\s*font-size:\s*clamp\(32px, 3\.6vw, 52px\);\s*line-height:\s*1\.02;\s*letter-spacing:\s*-0\.045em;\s*font-weight:\s*600;\s*text-wrap:\s*balance;\s*\}/,
    );
  });
});
