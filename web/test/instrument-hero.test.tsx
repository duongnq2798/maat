import { readFileSync } from "node:fs";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Hero } from "@/components/sections/Hero";
import { ASK_INVITATION } from "@/content/ask-card";
import {
  ASK_CTA,
  HERO_SUB,
  heroCtas,
  RECORD_CTA,
  TRY_LINK,
} from "@/content/hero";
import { SITE } from "@/lib/site";

const css = readFileSync("app/globals.css", "utf8");
/** The hero's own rules, which the landing inlines (components/sections/hero-css.ts), as written. */
const heroCss = readFileSync("components/sections/hero-css.ts", "utf8");
const hero = () => document.getElementById("top")!;
const classes = (el: Element) => el.getAttribute("class")!.split(" ");
/** The body of the first CSS rule for `selector` (outside any media query, as the file lists it first). */
const rule = (selector: string) => {
  const at = heroCss.indexOf(`\n  ${selector} {`);
  expect(at).toBeGreaterThan(-1);
  return heroCss.slice(at, heroCss.indexOf("}", at));
};

describe("the hero (paper redesign, PLAN sections 1 and 2)", () => {
  it("draws no ruler, grid or glow: the paper is the ground", () => {
    render(<Hero />);
    expect(hero().querySelector("[data-ruler]")).toBeNull();
    expect(hero().querySelector(".grid-bg")).toBeNull();
    expect(hero().querySelector(".hero-glow")).toBeNull();
  });

  it("sets the H1 in four unbroken lines, sized by its column, weight 650, line-height .92 and -0.055em, its words unchanged", () => {
    render(<Hero />);
    const h1 = screen.getByRole("heading", { level: 1 });
    expect(classes(h1)).toContain("hero-h1");
    expect(h1).toHaveTextContent("The AI agent that knows when not to trade.");
    expect(
      [...h1.querySelectorAll(".ln")].map((l) => l.textContent!.trim()),
    ).toEqual(["The AI agent", "that knows", "when not", "to trade."]);
    // The last two lines in Base Blue.
    expect(h1.querySelector(".text-accent")!.textContent).toBe(
      "when not to trade.",
    );
    const h = rule(".hero-h1");
    expect(h).toContain("font-size: clamp(44px, min(17.4cqi, 13.2vh), 150px)");
    expect(h).toContain("font-weight: 650");
    expect(h).toContain("line-height: 0.92");
    expect(h).toContain("letter-spacing: -0.055em");
    expect(rule(".hero-h1 .ln")).toContain("white-space: nowrap");
    // Container units of the text column, so "The AI agent" always fits it.
    expect(rule(".hero-text")).toContain("container-type: inline-size");
  });

  it("says the subline under the H1, its yes in Base Blue and its no in ember, said in words too", () => {
    render(<Hero />);
    const sub = hero().querySelector("[data-hero-sub]")!;
    expect(sub.textContent).toBe(HERO_SUB);
    expect(HERO_SUB).toBe(
      "Claude suggests stock trades. A public rulebook it can't change says yes or no. Every answer stays on Base for anyone to check.",
    );
    expect(sub.querySelector(".text-accent")!.textContent).toBe("yes");
    expect(sub.querySelector(".text-refuse")!.textContent).toBe("no");
    // The site's description stays the meta description; the hero does not repeat it.
    expect(hero()).not.toHaveTextContent(SITE.description);
  });

  it("dares the visitor first, in /ask's own words, then points down to the record", () => {
    expect(ASK_CTA).toEqual({
      label: "Try to talk it into a bad trade",
      href: "/ask",
      arrow: "→",
    });
    expect(
      ASK_INVITATION.startsWith(
        ASK_CTA.label.replace(" it ", " Maat's agent "),
      ),
    ).toBe(true);
    expect(heroCtas(true)).toEqual([ASK_CTA, RECORD_CTA]);
    expect(RECORD_CTA).toEqual({
      label: "See the record",
      href: "#record",
      arrow: "↓",
    });
    // While the owner's switch keeps /ask closed the nav does not link it (test/top.test.tsx), and nor does the hero.
    expect(heroCtas(false)).toEqual([RECORD_CTA]);
    render(<Hero />);
    const ctas = [
      ...hero().querySelectorAll<HTMLAnchorElement>("[data-hero-cta]"),
    ];
    expect(ctas.map((a) => a.getAttribute("href"))).toEqual(
      heroCtas().map((c) => c.href),
    );
    expect(ctas.map((a) => classes(a))).toEqual([
      ["hero-btn", "hero-btn-primary"],
      ["hero-btn", "hero-btn-quiet"],
    ]);
    // The arrow is drawn, not read: each link's name is its label.
    expect(screen.getByRole("link", { name: ASK_CTA.label })).toBe(ctas[0]);
    expect(screen.getByRole("link", { name: RECORD_CTA.label })).toBe(ctas[1]);
    expect(ctas[0]!.querySelector('[aria-hidden="true"]')).toHaveTextContent(
      "→",
    );
    expect(ctas[1]!.querySelector('[aria-hidden="true"]')).toHaveTextContent(
      "↓",
    );
    // 50 px tall: past the 44 px target, on paper's pill.
    expect(rule(".hero-btn")).toContain("min-height: 50px");
    // The simulator keeps its own words for the ThumbBar while /ask is closed.
    expect(TRY_LINK.href).toBe("#try");
  });

  it("keeps the fine print on the first screen at every width: own treasury only, not offered to US persons", () => {
    render(<Hero />);
    const fine = hero().querySelector("[data-fine]")!;
    expect(fine.tagName).toBe("P");
    expect(fine.textContent).toBe(
      `${SITE.footerLine} Unaudited, small on purpose.`,
    );
    expect(SITE.footerLine).toBe(
      "Own treasury only. Not offered to US persons.",
    );
    // Only its second sentence hides on a phone; the first never does.
    const phone = heroCss.slice(
      heroCss.indexOf("@media (max-width: 640px) {\n    .hero {"),
    );
    const hidden = phone.slice(0, phone.indexOf("display: none"));
    expect(hidden).toContain(".hero-fine-x");
    expect(hidden).not.toMatch(/\.hero-fine[,\s]/);
  });

  it("sets .h2 at clamp(32px, 3.6vw, 52px) and -0.045em, balanced", () => {
    expect(css).toMatch(
      /\.h2\s*\{\s*margin:\s*0;\s*font-size:\s*clamp\(32px, 3\.6vw, 52px\);\s*line-height:\s*1\.02;\s*letter-spacing:\s*-0\.045em;\s*font-weight:\s*600;\s*text-wrap:\s*balance;\s*\}/,
    );
  });
});

describe("the hero's own stylesheet (components/sections/hero-css.ts)", () => {
  it("ships only on the landing, in the components layer, and leaves the shared stylesheet", async () => {
    const { HERO_CSS } = await import("@/components/sections/hero-css");
    // The shared stylesheet's own layer order comes first, so a utility class still wins over the hero's rules.
    expect(
      HERO_CSS.startsWith(
        "@layer theme,base,components,utilities;@layer components{.frame{",
      ),
    ).toBe(true);
    expect(HERO_CSS).not.toMatch(/\/\*|\n/);
    // A pseudo-class after a descendant space keeps its space: ".st-stamp :is(...)" is not ".st-stamp:is(...)".
    expect(HERO_CSS).toContain(".st-stamp :is(");
    expect(css).not.toMatch(/\.hero-h1\s*\{|\.st-scale\s*\{|\.rt-row\s*\{/);
    // Hero renders it once, hoisted into the head: no other page renders Hero.
    expect(readFileSync("components/sections/Hero.tsx", "utf8")).toContain(
      '<style href="hero-paper" precedence="default">',
    );
  });
});
