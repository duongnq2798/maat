import { readFileSync } from "node:fs";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { HallArt, HallGlow } from "@/components/sections/HallArt";
import { Hero } from "@/components/sections/Hero";

// Read by path: Vitest runs in web/.
const css = readFileSync("app/globals.css", "utf8");
const classes = (el: Element) => el.getAttribute("class")!.split(" ");

describe("the hall behind the hero (spec 2026-12-03 section 2.3)", () => {
  it("stands in the hero's grid as its first two children, behind the content and unseen by assistive tech", () => {
    render(<Hero />);
    const grid = document.querySelector("#top > .wrap")!;
    expect(classes(grid)).toEqual(expect.arrayContaining(["relative", "isolate", "grid"]));
    const [art, glow, first] = [grid.children[0]!, grid.children[1]!, grid.children[2]!];
    expect(art).toHaveAttribute("data-hall-art");
    expect(glow).toHaveAttribute("data-hall-glow");
    expect(first.querySelector("h1")).not.toBeNull();
    for (const el of [art, glow]) {
      expect(el).toHaveAttribute("aria-hidden", "true");
      expect(classes(el)).toEqual(expect.arrayContaining(["pointer-events-none", "absolute", "-z-10"]));
      expect(el.textContent).toBe("");
      expect(el.querySelector("title, text, desc")).toBeNull();
    }
  });

  it("spans the hero's grid from the header's top down to the live strip's block, below xl and from it", () => {
    const { container } = render(<HallArt />);
    const art = container.firstElementChild!;
    expect(classes(art)).toEqual(
      expect.arrayContaining([
        "inset-x-0",
        "-top-8",
        "sm:-top-10",
        "xl:-top-6",
        "bottom-0",
        "[grid-column:1/-1]",
        "[grid-row:1/4]",
        "xl:[grid-row:1/3]",
      ]),
    );
  });

  it("lays a faint grid that fades and a floor edge to edge, each line 1 px at any size", () => {
    const { container } = render(<HallArt />);
    const room = container.querySelector("[data-hall-room]")!;
    expect(classes(room)).toEqual(expect.arrayContaining(["absolute", "inset-y-0", "left-[calc(50%_-_50vw)]", "w-screen", "h-full"]));
    expect(room.querySelector("pattern#hall-grid")).toHaveAttribute("patternUnits", "userSpaceOnUse");
    expect(room.querySelector("mask#hall-fade")).not.toBeNull();
    const floor = room.querySelector("path[data-hall-floor]")!;
    expect(floor.closest("svg")).toHaveAttribute("preserveAspectRatio", "none");
    expect(floor).toHaveAttribute("vector-effect", "non-scaling-stroke");
    expect(floor).toHaveAttribute("stroke-width", "1");
    expect(classes(floor)).toContain("stroke-night-line");
  });

  it("draws an arch of two thin lines whose pillars stand in the gutter, 14 px and 8 px outside the text (the pillar ruling)", () => {
    const { container } = render(<HallArt />);
    const outer = container.querySelector('[data-hall-arch="outer"]')!;
    const inner = container.querySelector('[data-hall-arch="inner"]')!;
    expect(classes(outer)).toEqual(expect.arrayContaining(["absolute", "inset-y-0", "-left-3.5", "h-full", "w-[calc(100%_+_28px)]"]));
    expect(classes(inner)).toEqual(expect.arrayContaining(["absolute", "inset-y-0", "-left-2", "h-full", "w-[calc(100%_+_16px)]"]));
    for (const box of [outer, inner]) {
      expect(box).toHaveAttribute("viewBox", "0 0 1000 1000");
      expect(box).toHaveAttribute("preserveAspectRatio", "none");
      expect(box).toHaveAttribute("overflow", "visible");
      const paths = box.querySelectorAll("path");
      expect(paths).toHaveLength(1);
      const p = paths[0]!;
      // The pillars run down each box's edges, x = 0 and x = 1000, so they sit where the box's edges sit.
      expect(p.getAttribute("d")).toMatch(/^M0 1000V\d+A500 \d+ 0 0 1 1000 \d+V1000$/);
      expect(p).toHaveAttribute("vector-effect", "non-scaling-stroke");
      expect(p).toHaveAttribute("stroke-width", "1");
      expect(p).toHaveAttribute("fill", "none");
    }
    expect(classes(outer.querySelector("path")!)).toContain("stroke-night-line");
    expect(classes(inner.querySelector("path")!)).toContain("stroke-lamp-pass");
    expect(inner.querySelector("path")).toHaveAttribute("stroke-opacity", "0.35");
    // No gold, no hex: every colour is a token class (spec 2.3, "not used").
    expect(container.innerHTML).not.toMatch(/#[0-9a-fA-F]{6}\b/);
  });

  it("lays a neutral glow behind the live strip's Balance, which never claims a verdict in the static HTML", () => {
    const { container } = render(<HallGlow />);
    const glow = container.firstElementChild!;
    expect(classes(glow)).toEqual(
      expect.arrayContaining(["hall-glow", "left-[-101px]", "sm:left-[-111px]", "top-[-119px]", "[grid-column:1/2]", "[grid-row:3/4]", "xl:[grid-row:2/3]"]),
    );
    expect(glow).toHaveAttribute("width", "320");
    expect(glow).toHaveAttribute("height", "320");
    expect(glow.querySelector("circle")).toHaveAttribute("fill", "url(#hall-glow-fill)");
    expect(glow.outerHTML).not.toMatch(/lamp-(pass|refuse)/);
    // The glow-base ruling: neutral lcd-2 at 0.12, which shows on night; the spec's night-line at 0.18 measured 1.04:1.
    expect(css).toMatch(/\.hall-glow\s*\{\s*opacity:\s*var\(--hall-glow-opacity, 0\.12\);\s*\}/);
    expect(css).toMatch(/\.hall-glow stop\s*\{\s*stop-color:\s*var\(--hall-glow, var\(--color-lcd-2\)\);\s*\}/);
  });

  it("sets the H1's accent in pass-lit, its words and type unchanged (spec 2.4)", () => {
    render(<Hero />);
    const h1 = screen.getByRole("heading", { level: 1 });
    expect(h1).toHaveTextContent("The AI agent that knows when not to trade.");
    const span = h1.querySelector("span")!;
    expect(classes(span)).toEqual(["text-pass-lit"]);
    expect(span).toHaveTextContent("when not to trade.");
  });
});
