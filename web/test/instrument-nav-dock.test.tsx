import { readFileSync } from "node:fs";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NavBar } from "@/components/live/NavDock";
import { Nav } from "@/components/sections/Nav";
import { SITE } from "@/lib/site";

// Read by path from web/, where vitest runs, as the other jsdom tests do: under jsdom, Vite resolves
// new URL(..., import.meta.url) to an http URL.
const read = (rel: string) => readFileSync(rel, "utf8");
const css = read("app/globals.css");

const setScrollY = (y: number) => Object.defineProperty(window, "scrollY", { configurable: true, writable: true, value: y });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  setScrollY(0);
});

describe("the nav bar (spec 2026-11-23 section 7.5)", () => {
  it("marks the bar once the page has scrolled, from one passive listener that it removes on unmount", () => {
    const add = vi.spyOn(window, "addEventListener");
    const remove = vi.spyOn(window, "removeEventListener");
    setScrollY(0);
    const { container, unmount } = render(
      <NavBar>
        <span />
      </NavBar>,
    );
    const bar = container.querySelector("[data-nav-bar]")!;
    expect(bar).not.toHaveAttribute("data-scrolled");
    setScrollY(120);
    fireEvent.scroll(window);
    expect(bar).toHaveAttribute("data-scrolled", "");
    setScrollY(0);
    fireEvent.scroll(window);
    expect(bar).not.toHaveAttribute("data-scrolled");
    const listener = add.mock.calls.find(([type]) => type === "scroll");
    expect(listener?.[2]).toEqual({ passive: true });
    unmount();
    expect(remove).toHaveBeenCalledWith("scroll", listener?.[1]);
  });

  it("wraps the nav in the bar, lists the pages in the bar and then in the phone menu, and docks no reading (the landing reads none)", () => {
    render(<Nav askOpen={false} />);
    const nav = screen.getByRole("navigation", { name: "Main" });
    expect(nav.parentElement).toHaveAttribute("data-nav-bar");
    const pages = [
      ["Now", "/now"],
      ["Gap Index", "/gap-index"],
      ["Ledger", "/ledger"],
      ["Docs", SITE.docsUrl],
    ];
    expect(within(nav).getAllByRole("link").map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
      ["maat", "#top"],
      ...pages,
      ...pages,
      // Spec 2026-11-28 section 3: the phone menu ends on the repository, then the pill the bar shows from 721 px.
      ["View on GitHub ↗", SITE.repoUrl],
      ["View on GitHub ↗", SITE.repoUrl],
    ]);
    expect(document.querySelector("[data-nav-dock]")).toBeNull();
    expect(read("components/sections/Nav.tsx")).not.toContain("NavDock />");
  });

  it("draws the hairline on the 120 ms tick, and from lg pads the scrollport below the pinned bar, on pages that have it", () => {
    expect(css).toMatch(
      /\.nav-bar\s*\{\s*border-bottom:\s*1px solid transparent;\s*transition:\s*border-color var\(--t-tick\) var\(--ease-instrument\);\s*\}/,
    );
    expect(css).toMatch(/\.nav-bar\[data-scrolled\]\s*\{\s*border-bottom-color:\s*var\(--color-line\);\s*\}/);
    expect(css).toMatch(
      /@layer base\s*\{\s*@media \(min-width: 64rem\)\s*\{\s*html:has\(\[data-nav-bar\]\)\s*\{\s*scroll-padding-top:\s*82px;\s*\}\s*\}\s*\}/,
    );
    // The padding offsets focus as well as anchors; an [id] margin offsets anchors only, so none is added on top of it.
    expect(css).not.toMatch(/html:has\(\[data-nav-bar\]\) \[id\]/);
  });
});
