import { readFileSync } from "node:fs";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { HallArt, HallGlow } from "@/components/sections/HallArt";
import { Hero } from "@/components/sections/Hero";
import { SigilWall } from "@/components/sections/SigilWall";

// Read by path: Vitest runs in web/.
const css = readFileSync("app/globals.css", "utf8");
const classes = (el: Element) => el.getAttribute("class")!.split(" ");

describe("the hall behind the wall of marks (spec 2026-12-03 section 2.3; amendment 1, section 1.2)", () => {
  it("stands in the band's hall box, behind the heading and the wall, and unseen by assistive tech", () => {
    render(<SigilWall />);
    const band = document.querySelector("#record")!;
    expect(band).toHaveAttribute("data-world", "night");
    const hall = band.querySelector("[data-hall]")!;
    expect(classes(hall)).toEqual(
      expect.arrayContaining(["relative", "isolate"]),
    );
    const [art, heading, wall] = [
      hall.children[0]!,
      hall.children[1]!,
      hall.children[2]!,
    ];
    expect(art).toHaveAttribute("data-hall-art");
    expect(heading.querySelector("h2#record-title")).not.toBeNull();
    // The glow leads the wall's own box, centred on the list of marks.
    expect(classes(wall)).toContain("relative");
    const glow = wall.children[0]!;
    expect(glow).toHaveAttribute("data-hall-glow");
    expect(wall.children[1]).toHaveAttribute(
      "aria-label",
      "Every recorded Decision",
    );
    for (const el of [art, glow]) {
      expect(el).toHaveAttribute("aria-hidden", "true");
      expect(classes(el)).toEqual(
        expect.arrayContaining(["pointer-events-none", "absolute", "-z-10"]),
      );
      expect(el.textContent).toBe("");
      expect(el.querySelector("title, text, desc")).toBeNull();
    }
    // The art's top reaches the band's top edge: the band's top padding, 28 px and 80 px from md.
    expect(classes(band.querySelector(".wrap")!)).toEqual(
      expect.arrayContaining(["py-7", "md:py-20"]),
    );
  });

  it("has left the hero: no hall part behind #top, whose grid is its content alone", () => {
    render(<Hero />);
    expect(
      document.querySelector("#top [data-hall-art], #top [data-hall-glow]"),
    ).toBeNull();
    expect(classes(document.querySelector("#top > .hero")!)).not.toContain(
      "isolate",
    );
  });

  it("spans from the band's top edge to 10 px under the wall", () => {
    const { container } = render(<HallArt />);
    const art = container.firstElementChild!;
    expect(classes(art)).toEqual(
      expect.arrayContaining([
        "inset-x-0",
        "-top-7",
        "md:-top-20",
        "-bottom-2.5",
      ]),
    );
  });

  it("lays a faint grid that fades and a floor of light edge to edge, lit at its middle and faded at both ends", () => {
    const { container } = render(<HallArt />);
    const room = container.querySelector("[data-hall-room]")!;
    expect(classes(room)).toEqual(
      expect.arrayContaining([
        "absolute",
        "inset-y-0",
        "left-[calc(50%_-_50vw)]",
        "w-screen",
        "h-full",
      ]),
    );
    expect(room.querySelector("pattern#hall-grid")).toHaveAttribute(
      "patternUnits",
      "userSpaceOnUse",
    );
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
    expect(stops.map((st) => Number(st.getAttribute("stop-opacity")))).toEqual([
      0, 0.7, 0,
    ]);
    for (const st of stops)
      expect(classes(st)).toContain("[stop-color:var(--color-lamp-pass)]");
  });

  it("draws an arch of two thin lines whose pillars stand in the gutter, 14 px and 8 px outside the wall (the pillar ruling)", () => {
    const { container } = render(<HallArt />);
    const outer = container.querySelector('[data-hall-arch="outer"]')!;
    const inner = container.querySelector('[data-hall-arch="inner"]')!;
    expect(classes(outer)).toEqual(
      expect.arrayContaining([
        "absolute",
        "top-2",
        "md:top-4",
        "bottom-0",
        "-left-3.5",
        "w-[calc(100%_+_28px)]",
      ]),
    );
    // The outer crown starts 8 px under the band's top rule (16 px from md); the inner line runs 6 px inside the outer
    // one, its crown 6 px lower.
    expect(classes(inner)).toEqual(
      expect.arrayContaining([
        "absolute",
        "top-3.5",
        "md:top-[22px]",
        "bottom-0",
        "-left-2",
        "w-[calc(100%_+_16px)]",
      ]),
    );
    for (const box of [outer, inner]) {
      // The crown: a half ellipse across its box, stretched to the arch's width and the rise's height, 1 px at any size.
      const crown = box.querySelector("path")!;
      expect(box.querySelectorAll("path")).toHaveLength(1);
      expect(crown.getAttribute("d")).toBe("M0 100A500 100 0 0 1 1000 100");
      expect(crown.closest("svg")).toHaveAttribute("viewBox", "0 0 1000 100");
      expect(crown.closest("svg")).toHaveAttribute(
        "preserveAspectRatio",
        "none",
      );
      expect(crown).toHaveAttribute("vector-effect", "non-scaling-stroke");
      // The crown's rise is a height in px, the same as the pillars' top, so the arch keeps its shape at every height of
      // the band and its crown rises over the heading, never through it.
      const rise = classes(crown.closest("svg")!).filter(
        (c) => /^(md:)?h-/.test(c) && c !== "h-full",
      );
      // Both lines meet their pillars 4 px into the eyebrow's line box (the band's top padding less the box's start, plus
      // 4); the inner box starts 6 px lower, so it rises 6 px less.
      expect(rise).toEqual(
        box === outer ? ["h-6", "md:h-[68px]"] : ["h-[18px]", "md:h-[62px]"],
      );
      const pillars = [...box.querySelectorAll("line[data-hall-pillar]")];
      expect(pillars).toHaveLength(2);
      const top = classes(pillars[0]!.closest("svg")!.parentElement!).filter(
        (c) => /^(md:)?top-/.test(c),
      );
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
    for (const el of outer.querySelectorAll("path, line"))
      expect(classes(el)).toContain("stroke-night-line");
    // The inner line's ruling: lamp-pass at 0.45, 1.8:1 on night, where the spec's 0.35 measured 1.53:1 drawn crisp.
    for (const el of inner.querySelectorAll("path, line")) {
      expect(classes(el)).toContain("stroke-lamp-pass");
      expect(el).toHaveAttribute("stroke-opacity", "0.45");
    }
    // No gold, no hex: every colour is a token class (spec 2.3, "not used").
    expect(container.innerHTML).not.toMatch(/#[0-9a-fA-F]{6}/);
  });

  it("lays a neutral glow centred behind the wall, which never claims a verdict in the static HTML", () => {
    const { container } = render(<HallGlow />);
    const glow = container.firstElementChild!;
    expect(classes(glow)).toEqual(
      expect.arrayContaining([
        "hall-glow",
        "left-1/2",
        "top-1/2",
        "-translate-x-1/2",
        "-translate-y-1/2",
      ]),
    );
    expect(glow).toHaveAttribute("width", "560");
    expect(glow).toHaveAttribute("height", "560");
    expect(glow.querySelector("circle")).toHaveAttribute(
      "fill",
      "url(#hall-glow-fill)",
    );
    expect(glow.outerHTML).not.toMatch(/lamp-(pass|refuse)/);
    // The glow-base ruling: neutral lcd-2 at 0.12, which shows on night; the spec's night-line at 0.18 measured 1.04:1.
    expect(css).toMatch(
      /\.hall-glow\s*\{\s*opacity:\s*var\(--hall-glow-opacity, 0\.12\);\s*\}/,
    );
    expect(css).toMatch(
      /\.hall-glow stop\s*\{\s*stop-color:\s*var\(--hall-glow, var\(--color-lcd-2\)\);\s*\}/,
    );
  });

  it("sets the H1's accent in the paper's accent, Base Blue, its words and type unchanged (amendment 1, section 12)", () => {
    render(<Hero />);
    const h1 = screen.getByRole("heading", { level: 1 });
    expect(h1).toHaveTextContent("The AI agent that knows when not to trade.");
    // Its last two set lines (the paper hero sets the H1 in four, PLAN section 2).
    const span = h1.querySelector(".text-accent")!;
    expect(classes(span)).toEqual(["text-accent"]);
    expect(span).toHaveTextContent("when not to trade.");
  });
});
