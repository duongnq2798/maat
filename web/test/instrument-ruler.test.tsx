import { readFileSync } from "node:fs";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { RULER, Ruler } from "@/components/instrument/Ruler";

// Read from web/, where vitest runs: under jsdom, import.meta.url is not a file URL.
const css = readFileSync("app/globals.css", "utf8");

describe("Ruler (components/instrument/Ruler.tsx)", () => {
  it("is an empty aria-hidden div", () => {
    const { container } = render(<Ruler className="mt-8" />);
    const ruler = container.firstElementChild as HTMLElement;
    expect(ruler.tagName).toBe("DIV");
    expect(ruler).toHaveAttribute("aria-hidden", "true");
    expect(ruler).toHaveAttribute("data-ruler", "");
    expect(ruler.className).toBe("ruler mt-8");
    expect(ruler.childNodes).toHaveLength(0);
  });

  it("draws a minor tick every 8 px and a major one every 56 px, 12 px tall", () => {
    expect(RULER).toEqual({ minorPx: 8, majorPx: 56, heightPx: 12 });
    const block = /\.ruler\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(block).toContain(`height: ${RULER.heightPx}px;`);
    expect(block).toContain(`repeating-linear-gradient(to right, var(--color-tick) 0 1px, transparent 1px ${RULER.majorPx}px)`);
    expect(block).toContain(`repeating-linear-gradient(to right, var(--color-tick) 0 1px, transparent 1px ${RULER.minorPx}px)`);
    expect(block).toContain(`background-size: 100% ${RULER.heightPx}px, 100% ${RULER.heightPx / 2}px;`);
  });
});
