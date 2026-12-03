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

  it("lays a faint grid that fades and a floor of light edge to edge, lit at its middle and faded at both ends", () => {
    const { container } = render(<HallArt />);
    const room = container.querySelector("[data-hall-room]")!;
    expect(classes(room)).toEqual(expect.arrayContaining(["absolute", "inset-y-0", "left-[calc(50%_-_50vw)]", "w-screen", "h-full"]));
    expect(room.querySelector("pattern#hall-grid")).toHaveAttribute("patternUnits", "userSpaceOnUse");
    expect(room.querySelector("mask#hall-fade")).not.toBeNull();
    // The floor runs along the room's last whole pixel row, 1 px, so it is one crisp line.
    const floor = room.querySelector("line[data-hall-floor]")!;
    expect(floor).toHaveAttribute("y1", "100%");
    expect(floor).toHaveAttribute("y2", "100%");
    expect(floor).toHaveAttribute("transform", "translate(0 -0.5)");
    expect(floor).toHaveAttribute("stroke-width", "1");
    // Not a divider: dividers are night-line from edge to edge; the floor is lamp-pass light that fades out at both ends.
    expect(floor).toHaveAttribute("stroke", "url(#hall-floor-light)");
    const light = room.querySelector("linearGradient#hall-floor-light")!;
    expect(light).toHaveAttribute("gradientUnits", "userSpaceOnUse");
    const stops = [...light.querySelectorAll("stop")];
    expect(stops.map((st) => Number(st.getAttribute("stop-opacity")))).toEqual([0, 0.7, 0]);
    for (const st of stops) expect(classes(st)).toContain("[stop-color:var(--color-lamp-pass)]");
  });

  it("draws an arch of two thin lines whose pillars stand in the gutter, 14 px and 8 px outside the text (the pillar ruling)", () => {
    const { container } = render(<HallArt />);
    const outer = container.querySelector('[data-hall-arch="outer"]')!;
    const inner = container.querySelector('[data-hall-arch="inner"]')!;
    expect(classes(outer)).toEqual(expect.arrayContaining(["absolute", "top-0", "bottom-0", "-left-3.5", "w-[calc(100%_+_28px)]"]));
    // The inner line runs 6 px inside the outer one, its crown 6 px lower.
    expect(classes(inner)).toEqual(expect.arrayContaining(["absolute", "top-1.5", "bottom-0", "-left-2", "w-[calc(100%_+_16px)]"]));
    for (const box of [outer, inner]) {
      // The crown: a half ellipse across its box, stretched to the arch's width and the rise's height, 1 px at any size.
      const crown = box.querySelector("path")!;
      expect(box.querySelectorAll("path")).toHaveLength(1);
      expect(crown.getAttribute("d")).toBe("M0 100A500 100 0 0 1 1000 100");
      expect(crown.closest("svg")).toHaveAttribute("viewBox", "0 0 1000 100");
      expect(crown.closest("svg")).toHaveAttribute("preserveAspectRatio", "none");
      expect(crown).toHaveAttribute("vector-effect", "non-scaling-stroke");
      // The crown's rise is a height in px, the same as the pillars' top, so the arch keeps its shape at every height of
      // the hero and its crown rises over the text, never through it.
      const rise = classes(crown.closest("svg")!).filter((c) => /^(sm:|xl:)?h-/.test(c) && c !== "h-full");
      // Both lines meet their pillars 12 px into the H1's leading; the inner box starts 6 px lower, so it rises 6 px less.
      expect(rise).toEqual(box === outer ? ["h-11", "sm:h-[52px]", "xl:h-9"] : ["h-[38px]", "sm:h-[46px]", "xl:h-[30px]"]);
      const pillars = [...box.querySelectorAll("line[data-hall-pillar]")];
      expect(pillars).toHaveLength(2);
      const top = classes(pillars[0]!.closest("svg")!.parentElement!).filter((c) => /^(sm:|xl:)?top-/.test(c));
      expect(top).toEqual(rise.map((c) => c.replace("h-", "top-")));
      // Each pillar is centred on a whole pixel, half a pixel in from its box's edge: one crisp pixel wide.
      expect(pillars[0]).toHaveAttribute("x1", "0.5");
      expect(pillars[0]).toHaveAttribute("x2", "0.5");
      expect(pillars[1]).toHaveAttribute("x1", "100%");
      expect(pillars[1]).toHaveAttribute("transform", "translate(-0.5 0)");
      for (const el of [crown, ...pillars]) {
        expect(el).toHaveAttribute("stroke-width", "1");
        expect(el).toHaveAttribute("fill", "none");
      }
    }
    for (const el of outer.querySelectorAll("path, line")) expect(classes(el)).toContain("stroke-night-line");
    // The inner line's ruling: lamp-pass at 0.45, 1.8:1 on night, where the spec's 0.35 measured 1.53:1 drawn crisp.
    for (const el of inner.querySelectorAll("path, line")) {
      expect(classes(el)).toContain("stroke-lamp-pass");
      expect(el).toHaveAttribute("stroke-opacity", "0.45");
    }
    // No gold, no hex: every colour is a token class (spec 2.3, "not used").
    expect(container.innerHTML).not.toMatch(/#[0-9a-fA-F]{6}/);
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
