import { readFileSync } from "node:fs";
import { render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import Page, { viewport } from "@/app/(site)/page";

// Read by path: Vitest runs in web/.
const css = readFileSync("app/globals.css", "utf8");
/** The Night Hall section: from its opening comment to the end of the sheet. */
const night = css.slice(css.indexOf("/* Night Hall (spec 2026-12-03 section 2.2)"));

/** Spec 2026-12-03 section 2.2: each light token and what it points at inside the wrapper. */
const REMAP: Readonly<Record<string, string>> = {
  bg: "var(--color-night)",
  "surface-head": "var(--color-night)",
  "surface-soft": "var(--color-night-2)",
  ink: "var(--color-lcd)",
  "ink-body": "var(--color-lcd-2)",
  "ink-2": "var(--color-lcd-2)",
  "ink-3": "var(--color-lcd-2)",
  label: "var(--color-lcd-2)",
  line: "var(--color-night-line)",
  "line-soft": "var(--color-night-line)",
  // The plan's ruling: control borders (the second CTA, the simulator's inputs) keep 3:1 on night and night-2.
  "line-strong": "color-mix(in srgb, var(--color-lcd-2) 50%, var(--color-night-2))",
  grid: "var(--color-night-line)",
  accent: "var(--color-pass-lit)",
  "accent-tint": "var(--color-night-2)",
  "accent-soft": "var(--color-night-2)",
  refuse: "var(--color-refuse-lit)",
  "refuse-tint": "var(--color-night-2)",
};

/**
 * jsdom has no IntersectionObserver, and ThumbBar renders nothing until the hero's CTAs have scrolled above the screen.
 * This one reports every target it observes out of view with its bottom above the root, so the bar renders.
 */
class ScrolledPastIO {
  constructor(private readonly callback: IntersectionObserverCallback) {}
  observe(target: Element) {
    const entry = {
      target,
      isIntersecting: false,
      boundingClientRect: { bottom: -1 } as DOMRectReadOnly,
      rootBounds: { top: 0 } as DOMRectReadOnly,
    } as IntersectionObserverEntry;
    this.callback([entry], this as unknown as IntersectionObserver);
  }
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the night world (spec 2026-12-03 section 2.2)", () => {
  it("appends one Night Hall section after everything the sheet held", () => {
    expect(css.indexOf("/* Night Hall (spec 2026-12-03 section 2.2)")).toBeGreaterThan(css.indexOf(".wb-page .wb-row:first-child"));
    expect(css.split("/* Night Hall (spec 2026-12-03 section 2.2)")).toHaveLength(2);
  });

  it("remaps every light token inside the wrapper to its night token, by var() only and never a hex", () => {
    const rule = /\[data-world="night"\]\s*\{([^}]*)\}/.exec(night)![1]!;
    for (const [light, value] of Object.entries(REMAP)) {
      expect(rule, light).toContain(`--color-${light}: ${value};`);
    }
    expect([...rule.matchAll(/--color-[a-z0-9-]+:/g)]).toHaveLength(Object.keys(REMAP).length);
    expect(rule).not.toMatch(/#[0-9A-Fa-f]{3,8}\b/);
  });

  it("paints the wrapper's own ground, so a browser without :has() still reads lcd on night (Review Focus 1)", () => {
    const rule = /\[data-world="night"\]\s*\{([^}]*)\}/.exec(night)![1]!;
    expect(rule).toMatch(/\bbackground:\s*var\(--color-night\);/);
    expect(rule).toMatch(/(^|[^-])color:\s*var\(--color-lcd\);/);
  });

  it("makes the body under the landing night too, and tells the browser its scheme is dark", () => {
    expect(night).toMatch(/:root:has\(\[data-world="night"\]\)\s*\{\s*color-scheme:\s*dark;\s*\}/);
    expect(night).toMatch(
      /:root:has\(\[data-world="night"\]\) body\s*\{\s*background:\s*var\(--color-night\);\s*color:\s*var\(--color-lcd\);\s*\}/,
    );
  });

  it("declares the night variant once, for the parts the light pages share", () => {
    expect(css.split('@custom-variant night (&:where([data-world="night"] *));')).toHaveLength(2);
  });

  it("wraps everything the landing renders in one night world, skip link first", () => {
    vi.stubGlobal("IntersectionObserver", ScrolledPastIO);
    const { container } = render(<Page />);
    const worlds = container.querySelectorAll("[data-world]");
    expect(worlds).toHaveLength(1);
    const world = worlds[0]!;
    expect(world).toHaveAttribute("data-world", "night");
    expect(world.firstElementChild).toHaveClass("skip-link");
    for (const sel of ["[data-nav-bar]", "#main", "#top", "#record", "footer", "[data-thumb-bar]"]) {
      expect(world.querySelector(sel), sel).not.toBeNull();
    }
  });

  it("gives the browser the landing's ground as its theme colour; every other page keeps the layout's white", () => {
    expect(viewport).toEqual({ themeColor: "#080B18" });
    expect(readFileSync("app/(site)/layout.tsx", "utf8")).toContain('export const viewport: Viewport = { themeColor: "white" };');
  });

  it("hides the hero's light tick ruler on night, keeps its node, and draws any other ruler in the hall's line", () => {
    expect(night).toMatch(/\[data-world="night"\] #top > \[data-ruler\]\s*\{\s*display:\s*none;\s*\}/);
    expect(night).toMatch(/\[data-world="night"\] \[data-ruler\]\s*\{\s*--color-tick:\s*var\(--color-night-line\);\s*\}/);
  });

  it("draws every Balance on the night landing as the inverse tone does: lcd strokes and dark unlit ticks", () => {
    expect(night).toMatch(/\[data-world="night"\] \.balance\s*\{\s*--tick-off:\s*var\(--color-chassis-line\);\s*\}/);
    expect(night).toMatch(/\[data-world="night"\] \.balance > path,[\s\S]*?\{\s*stroke:\s*var\(--color-lcd\);\s*\}/);
    expect(night).toMatch(/\[data-world="night"\] \.balance rect\s*\{\s*fill:\s*var\(--color-lcd\);\s*\}/);
  });

  it("shades the time slider's NYSE session in lamp-pass over a night-line track, never night-2 under night-line", () => {
    for (const track of ["::-webkit-slider-runnable-track", "::-moz-range-track"]) {
      const rule = new RegExp(`\\[data-world="night"\\] \\.time-range${track}\\s*\\{([^}]*)\\}`).exec(night);
      expect(rule, track).not.toBeNull();
      expect(rule![1]!.replace(/\s+/g, " ")).toContain(
        "background: linear-gradient( to right, var(--color-night-line) var(--open), var(--color-lamp-pass) var(--open) var(--close), var(--color-night-line) var(--close) );",
      );
    }
  });
});
