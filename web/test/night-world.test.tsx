import { readFileSync } from "node:fs";
import { render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as landing from "@/app/(site)/page";

const Page = landing.default;

// Read by path: Vitest runs in web/.
const css = readFileSync("app/globals.css", "utf8");
/** The Night Hall section: from its opening comment to the end of the sheet. */
const night = css.slice(css.indexOf("/* Night Hall (spec 2026-12-03 section 2.2)"));

/** Spec 2026-12-03 section 2.2: each light token and what it points at inside the band. */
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

describe("the night world, scoped to the band (spec 2026-12-03 section 2.2; amendment 1, section 1)", () => {
  it("appends one Night Hall section after everything the sheet held", () => {
    expect(css.indexOf("/* Night Hall (spec 2026-12-03 section 2.2)")).toBeGreaterThan(css.indexOf(".wb-page .wb-row:first-child"));
    expect(css.split("/* Night Hall (spec 2026-12-03 section 2.2)")).toHaveLength(2);
  });

  it("remaps every light token inside the band to its night token, by var() only and never a hex", () => {
    const rule = /\[data-world="night"\]\s*\{([^}]*)\}/.exec(night)![1]!;
    for (const [light, value] of Object.entries(REMAP)) {
      expect(rule, light).toContain(`--color-${light}: ${value};`);
    }
    expect([...rule.matchAll(/--color-[a-z0-9-]+:/g)]).toHaveLength(Object.keys(REMAP).length);
    expect(rule).not.toMatch(/#[0-9A-Fa-f]{3,8}\b/);
  });

  it("paints the band's own ground and text", () => {
    const rule = /\[data-world="night"\]\s*\{([^}]*)\}/.exec(night)![1]!;
    expect(rule).toMatch(/\bbackground:\s*var\(--color-night\);/);
    expect(rule).toMatch(/(^|[^-])color:\s*var\(--color-lcd\);/);
  });

  it("never sets the body's ground or the root's scheme: the paper stays bg around the band (amendment 1, section 1.4)", () => {
    expect(night).not.toContain(":root:has(");
    expect(night).not.toMatch(/(^|[\s,])body\s*\{/);
  });

  it("declares the night variant once, for the parts the light pages share", () => {
    expect(css.split('@custom-variant night (&:where([data-world="night"] *));')).toHaveLength(2);
  });

  it("puts exactly one night world on the landing, the #record band, with the rest of the page on paper around it", () => {
    vi.stubGlobal("IntersectionObserver", ScrolledPastIO);
    const { container } = render(<Page />);
    const worlds = container.querySelectorAll("[data-world]");
    expect(worlds).toHaveLength(1);
    const band = worlds[0]!;
    expect(band).toHaveAttribute("data-world", "night");
    expect(band.tagName).toBe("SECTION");
    expect(band.id).toBe("record");
    // The skip link leads the page, and the nav, the hero, the film, the sections after the band, the footer and the
    // ThumbBar all sit outside the band (section 1.3).
    expect(container.firstElementChild).toHaveClass("skip-link");
    for (const sel of ["[data-nav-bar]", "#top", "#film", "#reasons", "footer", "[data-thumb-bar]"]) {
      const el = container.querySelector(sel);
      expect(el, sel).not.toBeNull();
      expect(el!.closest("[data-world]"), sel).toBeNull();
    }
  });

  it("drops the landing's night theme colour, so the layout's white applies (section 1.4)", () => {
    expect(Object.keys(landing)).not.toContain("viewport");
    expect(readFileSync("app/(site)/layout.tsx", "utf8")).toContain('export const viewport: Viewport = { themeColor: "white" };');
  });

  it("leaves the hero's light tick ruler shown, and draws a ruler inside a night world in the hall's line", () => {
    expect(night).not.toContain("#top > [data-ruler]");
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
