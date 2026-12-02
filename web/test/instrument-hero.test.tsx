import { readFileSync } from "node:fs";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Hero } from "@/components/sections/Hero";
import { ASK_CTA, FILM_CTA, HERO_DEFINITION, heroCtas, TRY_LINK } from "@/content/hero";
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

  it("says what Maat is right under the H1, who it is for, then the CTAs, the live strip and its three steps, each a 44 px link to How it works", () => {
    render(<Hero />);
    // Spec 2026-11-27 section 1, reordered by spec 2026-11-30 (landing "brief the agent first"): the definition, the
    // audience, the CTAs, then the one live line and the steps under it.
    const h1 = screen.getByRole("heading", { level: 1 });
    const definition = h1.nextElementSibling!;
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
    expect(ctas.querySelectorAll("[data-hero-cta]")).toHaveLength(2);
    const strip = ctas.nextElementSibling!;
    expect(strip).toHaveAttribute("data-live-strip");
    const steps = strip.nextElementSibling!;
    expect(steps.tagName).toBe("OL");
    expect(steps).toHaveAttribute("data-hero-steps");
    // Balanced like the H1, so a narrow column never ends a label on one word (review finding #36 of 2026-11-28).
    expect(classes(steps)).toEqual(expect.arrayContaining(["grid", "grid-cols-3", "[text-wrap:balance]"]));
    const links = [...steps.querySelectorAll("a")];
    expect(links.map((a) => a.getAttribute("href"))).toEqual(["#how", "#how", "#how"]);
    for (const a of links) expect(classes(a)).toContain("min-h-11");
    // The text links end the left column.
    const row = steps.nextElementSibling!;
    expect(row.querySelector('a[href="#try"]')).not.toBeNull();
    expect(row.nextElementSibling).toBeNull();
    // The site's description stays the meta description; the hero no longer repeats it.
    expect(hero()).not.toHaveTextContent(SITE.description);
  });

  it("puts both CTAs right before the live strip: 52 px and stacked on phones, 44 px in a row from sm", () => {
    render(<Hero />);
    const ctas = [...hero().querySelectorAll<HTMLAnchorElement>("[data-hero-cta]")];
    expect(ctas.map((a) => a.getAttribute("href"))).toEqual(heroCtas().map((c) => c.href));
    expect(ctas.map((a) => a.className.split(" ")[0])).toEqual(["pill-dark", "pill-line"]);
    for (const a of ctas) expect(classes(a)).toEqual(expect.arrayContaining(["min-h-[52px]", "sm:min-h-11", "justify-center"]));
    // The arrow is drawn, not read: each link's name is its label, and "Brief the agent" is /ask's own H1.
    expect(screen.getByRole("link", { name: ASK_CTA.label })).toBe(ctas[0]);
    expect(screen.getByRole("link", { name: FILM_CTA.label })).toBe(ctas[1]);
    expect(ctas[0]!.querySelector('[aria-hidden="true"]')).toHaveTextContent("→");
    expect(ctas[1]!.querySelector('[aria-hidden="true"]')).toBeNull();
    const group = ctas[0]!.parentElement!;
    expect(classes(group)).toEqual(expect.arrayContaining(["flex", "flex-col", "sm:flex-row"]));
    expect(group.nextElementSibling).toHaveAttribute("data-live-strip");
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

  it("keeps the engine card alone in the right column, with no round note copied into the build (first-glance plan, PR B)", () => {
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
