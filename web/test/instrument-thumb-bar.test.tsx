import { readFileSync } from "node:fs";
import { act, render } from "@testing-library/react";
import type { ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import Page from "@/app/(site)/page";
import {
  ThumbBar,
  thumbLamp,
  thumbShown,
  thumbWord,
} from "@/components/instrument/ThumbBar";
import { LiveSnapshotProvider } from "@/components/live/LiveSnapshotProvider";
import { LiveStrip } from "@/components/live/LiveStrip";
import { ASK_CTA, THUMB_TRY, TRY_LINK } from "@/content/hero";
import { classify } from "@/lib/live/freshness";
import type { LiveReader } from "@/lib/live/rpc";
import {
  type Answer,
  advance,
  fakeReader,
  FRI,
  installLiveClocks,
  readingAt,
  SAT,
} from "./helpers/fake-reader";
import { failSlot, passingBasket } from "./helpers/live";

installLiveClocks();

const css = readFileSync("app/globals.css", "utf8");

/** An IntersectionObserver the test drives, one entry at a time. */
class FakeIO {
  static all: FakeIO[] = [];
  callback: IntersectionObserverCallback;
  options: IntersectionObserverInit | undefined;
  targets: Element[] = [];
  disconnected = false;
  /** Whether each target was in the root at its last layout. */
  seen = new Map<Element, boolean>();
  constructor(
    callback: IntersectionObserverCallback,
    options?: IntersectionObserverInit,
  ) {
    this.callback = callback;
    this.options = options;
    FakeIO.all.push(this);
  }
  observe(el: Element) {
    this.targets.push(el);
  }
  unobserve() {}
  disconnect() {
    this.disconnected = true;
  }
  takeRecords() {
    return [];
  }
  /** Reports `target` in or out of view, its bottom edge at `bottom` px against a root whose top is `rootTop`. */
  report(target: Element, isIntersecting: boolean, bottom = 0, rootTop = 0) {
    const entry = {
      target,
      isIntersecting,
      boundingClientRect: { bottom } as DOMRectReadOnly,
      rootBounds: { top: rootTop } as DOMRectReadOnly,
    } as IntersectionObserverEntry;
    act(() => this.callback([entry], this as unknown as IntersectionObserver));
  }
  /**
   * Lays `target` out from `top` to `bottom` px and reports it as a real observer with the default threshold does: on
   * its first layout, then only when it enters or leaves the root, the viewport grown by the observer's rootMargin
   * (px only). A jump that leaves a target out of the root on both sides is never reported.
   */
  layout(target: Element, top: number, bottom: number) {
    const margin = (this.options?.rootMargin ?? "0px")
      .split(/\s+/)
      .map((v) => Number.parseFloat(v));
    const marginTop = margin[0] ?? 0;
    const root = {
      top: -marginTop,
      bottom: window.innerHeight + (margin[2] ?? marginTop),
    };
    const isIntersecting = bottom >= root.top && top <= root.bottom;
    if (this.seen.get(target) === isIntersecting) return;
    this.seen.set(target, isIntersecting);
    this.report(target, isIntersecting, bottom, root.top);
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
  FakeIO.all = [];
});

/** The landing's parts the bar knows: both CTAs, the strip, #try, the footer, then the bar, on one provider. */
function Landing({
  reader,
  bar = <ThumbBar />,
}: {
  reader: LiveReader;
  bar?: ReactNode;
}) {
  return (
    <LiveSnapshotProvider reader={reader}>
      <a data-hero-cta="" href="/ask">
        Brief the agent
      </a>
      <a data-hero-cta="" href="#film">
        Watch the film (1:40)
      </a>
      <LiveStrip />
      <section id="try" />
      <footer />
      {bar}
    </LiveSnapshotProvider>
  );
}

async function mount(
  first: Answer = { timestamp: SAT },
  wallSec = SAT + 14,
  observer = true,
  bar?: ReactNode,
) {
  if (observer) vi.stubGlobal("IntersectionObserver", FakeIO);
  vi.setSystemTime(wallSec * 1000);
  const fake = fakeReader(first);
  const { container, unmount } = render(
    <Landing reader={fake.reader} bar={bar} />,
  );
  await advance(0);
  const [brief, film] = [...container.querySelectorAll("[data-hero-cta]")];
  return {
    fake,
    unmount,
    /** The observer that watches the CTAs. */
    io: () =>
      FakeIO.all.find((o) =>
        o.targets.some((t) => t.hasAttribute("data-hero-cta")),
      )!,
    /** The observer that watches #try (and the footer). */
    pageIo: () =>
      FakeIO.all.find((o) => o.targets.some((t) => t.id === "try"))!,
    brief: brief!,
    film: film!,
    section: container.querySelector("#try")!,
    footer: container.querySelector("footer")!,
    bar: () => container.querySelector<HTMLElement>("[data-thumb-bar]"),
  };
}

/** Both CTAs scrolled out above the viewport. */
function scrollPast(ui: Awaited<ReturnType<typeof mount>>) {
  ui.io().report(ui.brief, false, -60);
  ui.io().report(ui.film, false, -8);
}

describe("the ThumbBar (spec 2026-11-23 sections 6.2 and 11 item 12)", () => {
  it("shows only while neither CTA is on screen and neither #try nor the footer is in view", () => {
    expect(
      thumbShown({ ctasAway: true, tryInView: false, footerInView: false }),
    ).toBe(true);
    expect(
      thumbShown({ ctasAway: false, tryInView: false, footerInView: false }),
    ).toBe(false);
    expect(
      thumbShown({ ctasAway: true, tryInView: true, footerInView: false }),
    ).toBe(false);
    expect(
      thumbShown({ ctasAway: true, tryInView: false, footerInView: true }),
    ).toBe(false);
  });

  it("lights its lamp from a live reading only: PASS when the basket passes, REFUSE otherwise", () => {
    const sat = readingAt(SAT, { wallAtReadSec: SAT + 14 });
    const pass = readingAt(FRI, {
      edit: passingBasket,
      wallAtReadSec: FRI + 14,
    });
    expect(thumbLamp(undefined)).toBe("reading");
    expect(thumbLamp({ status: "reading" })).toBe("reading");
    expect(thumbLamp({ status: "error", message: "HTTP 503" })).toBe("reading");
    expect(thumbLamp(classify(sat, false, 0, SAT + 14))).toBe("refuse");
    expect(thumbLamp(classify(pass, false, 0, FRI + 14))).toBe("pass");
    expect(thumbLamp(classify(sat, true, 30_000, SAT + 44))).toBe("reading");
  });

  it("prints the hero line's verdict words, never Allowed, and none while the reading is not live (cold read of 2026-11-28, gap 5)", () => {
    const sat = readingAt(SAT, { wallAtReadSec: SAT + 14 });
    const pass = readingAt(FRI, {
      edit: passingBasket,
      wallAtReadSec: FRI + 14,
    });
    const mixed = readingAt(FRI, {
      edit: (r) => failSlot(passingBasket(r), "NVDAc", "observe"),
      wallAtReadSec: FRI + 14,
    });
    const twoRefused = readingAt(FRI, {
      edit: (r) =>
        failSlot(
          failSlot(passingBasket(r), "NVDAc", "observe"),
          "GOOGLc",
          "observe",
        ),
      wallAtReadSec: FRI + 14,
    });
    expect(thumbWord(undefined)).toBeNull();
    expect(thumbWord({ status: "reading" })).toBeNull();
    expect(thumbWord({ status: "error", message: "HTTP 503" })).toBeNull();
    expect(thumbWord(classify(sat, true, 30_000, SAT + 44))).toBeNull();
    // Every basket stock refused for one reason: the verdict and that reason's label (review of PR #120).
    expect(thumbWord(classify(sat, false, 0, SAT + 14))).toBe(
      "Refused · Market closed",
    );
    expect(thumbWord(classify(pass, false, 0, FRI + 14))).toBe(
      "Market checks pass",
    );
    expect(thumbWord(classify(mixed, false, 0, FRI + 14))).toBe(
      "Refused for NVDAc",
    );
    expect(thumbWord(classify(twoRefused, false, 0, FRI + 14))).toBe(
      "Refused for NVDAc and GOOGLc",
    );
  });

  it("renders nothing until its observer says both hero CTAs are off screen", async () => {
    const ui = await mount();
    expect(ui.bar()).toBeNull();
    ui.io().report(ui.brief, false, -60);
    expect(ui.bar()).toBeNull();
    ui.io().report(ui.film, false, -8);
    const bar = ui.bar()!;
    expect(bar).toHaveAttribute("data-thumb-bar", "shown");
    expect(bar).not.toHaveAttribute("inert");
    // Spec 2026-11-30 (landing "brief the agent first"): the bar links /ask, as the hero's first CTA does.
    const link = bar.querySelector("a")!;
    expect(link).toHaveAttribute("href", "/ask");
    expect(link.textContent).toBe("Brief the agent");
  });

  it("links what the page passes: the simulator, on a landing whose switch keeps /ask closed", async () => {
    const ui = await mount(
      { timestamp: SAT },
      SAT + 14,
      true,
      <ThumbBar {...THUMB_TRY} />,
    );
    scrollPast(ui);
    const link = ui.bar()!.querySelector("a")!;
    expect(link).toHaveAttribute("href", "#try");
    // The hero's simulator link, in words short enough for the bar, that still say it is the simulator, not the vault.
    expect(THUMB_TRY.href).toBe(TRY_LINK.href);
    expect(TRY_LINK.label).toMatch(/simulator/);
    expect(link.textContent).toBe("Try the simulator");
  });

  it("is mounted by the landing with the hero's first CTA while the owner's switch has /ask open, else the simulator's", () => {
    // Since the paper redesign (PLAN section 2) the bar says the hero's dare, "Try to talk it into a bad trade →".
    expect(readFileSync("app/(site)/page.tsx", "utf8")).toContain(
      "<ThumbBar {...(ASK_OPEN ? { label: ASK_CTA.label, arrow: ASK_CTA.arrow } : THUMB_TRY)} />",
    );
  });

  it("is one wide button with no lamp on a page with no reading of its own, as the landing since the paper redesign", async () => {
    vi.stubGlobal("IntersectionObserver", FakeIO);
    const view = render(
      <>
        <a data-hero-cta="" href="/ask">
          Try
        </a>
        <ThumbBar label={ASK_CTA.label} arrow={ASK_CTA.arrow} />
        <footer />
      </>,
    );
    const io = FakeIO.all[0]!;
    io.report(view.container.querySelector("[data-hero-cta]")!, false, -10);
    const bar = view.container.querySelector("[data-thumb-bar]")!;
    expect(bar).toHaveAttribute("data-thumb-bar", "shown");
    expect(bar.querySelector("[data-thumb-verdict], [data-lamp]")).toBeNull();
    const links = [...bar.querySelectorAll("a")];
    expect(links.map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
      [`${ASK_CTA.label} →`, "/ask"],
    ]);
    expect(links[0]!.className.split(" ")).toEqual(
      expect.arrayContaining(["hero-btn", "hero-btn-primary", "w-full"]),
    );
  });

  it("shows while the CTAs are below the screen, as in a phone's first screen since amendment 1, and hides when one comes into view", async () => {
    const ui = await mount();
    ui.io().report(ui.brief, false, 900);
    ui.io().report(ui.film, false, 960);
    expect(ui.bar()).toHaveAttribute("data-thumb-bar", "shown");
    ui.io().report(ui.brief, true, 700);
    expect(ui.bar()).toHaveAttribute("data-thumb-bar", "hidden");
    expect(ui.bar()).toHaveAttribute("inert");
    ui.io().report(ui.brief, false, -60);
    ui.io().report(ui.film, false, -8);
    expect(ui.bar()).toHaveAttribute("data-thumb-bar", "shown");
  });

  it("watches the CTAs, #try and the footer on the screen itself", async () => {
    const ui = await mount();
    expect(ui.io().targets).toEqual([ui.brief, ui.film]);
    expect(ui.io().options?.rootMargin).toBeUndefined();
    expect(ui.pageIo().targets).toEqual([ui.section, ui.footer]);
    expect(ui.pageIo().options?.rootMargin).toBeUndefined();
  });

  it("follows one jump past the CTAs, and one back to them, as a real observer reports", async () => {
    const ui = await mount();
    const fold = window.innerHeight;
    // The first layout, as at 390x844 since amendment 1: both CTAs just below the first screen, #try and the footer
    // far below it. Neither CTA is on screen, so the bar carries the first.
    ui.io().layout(ui.brief, fold + 33, fold + 85);
    ui.io().layout(ui.film, fold + 98, fold + 150);
    ui.pageIo().layout(ui.section, fold + 6000, fold + 7000);
    ui.pageIo().layout(ui.footer, fold + 12_000, fold + 12_400);
    expect(ui.bar()).toHaveAttribute("data-thumb-bar", "shown");
    // One instant jump to #how, as a fragment link under reduced motion or find-in-page makes: no frame in between.
    ui.io().layout(ui.brief, -3199, -3147);
    ui.io().layout(ui.film, -3134, -3082);
    ui.pageIo().layout(ui.section, 2000, 3000);
    expect(ui.bar()).toHaveAttribute("data-thumb-bar", "shown");
    // One jump back to the CTAs, on screen: the bar steps aside; one down again, and it is back.
    ui.io().layout(ui.brief, 300, 352);
    ui.io().layout(ui.film, 300, 352);
    expect(ui.bar()).toHaveAttribute("data-thumb-bar", "hidden");
    ui.io().layout(ui.brief, -3199, -3147);
    ui.io().layout(ui.film, -3134, -3082);
    expect(ui.bar()).toHaveAttribute("data-thumb-bar", "shown");
  });

  it("hides, inert, while #try or the footer is in view, and comes back after", async () => {
    const ui = await mount();
    scrollPast(ui);
    ui.pageIo().report(ui.section, true);
    expect(ui.bar()).toHaveAttribute("data-thumb-bar", "hidden");
    expect(ui.bar()).toHaveAttribute("inert");
    ui.pageIo().report(ui.section, false);
    expect(ui.bar()).toHaveAttribute("data-thumb-bar", "shown");
    ui.pageIo().report(ui.footer, true);
    expect(ui.bar()).toHaveAttribute("data-thumb-bar", "hidden");
    ui.pageIo().report(ui.footer, false);
    expect(ui.bar()).toHaveAttribute("data-thumb-bar", "shown");
  });

  it("lights its lamp from the page's one reading, beside the strip, on one read loop", async () => {
    const ui = await mount();
    scrollPast(ui);
    expect(ui.bar()!.querySelector("[data-lamp]")).toHaveAttribute(
      "data-lamp",
      "refuse",
    );
    // The verdict words of the hero's line, not the instrument's lamp word.
    expect(ui.bar()!.querySelector("[data-thumb-verdict]")!.textContent).toBe(
      "A buy right now: Refused · Market closed",
    );
    expect(ui.bar()!.textContent).not.toMatch(/Basket|REFUSE/);
    expect(ui.fake.multicalls()).toBe(1);
  });

  it("says it has no live reading, its lamp unlit, while the visitor holds the strip's reading (Pause)", async () => {
    const ui = await mount();
    scrollPast(ui);
    const pause = ui
      .bar()!
      .ownerDocument.querySelector<HTMLButtonElement>(
        "[data-readout-keys] button[aria-pressed]",
      )!;
    expect(pause).toHaveAccessibleName("Pause");
    act(() => pause.click());
    expect(ui.bar()!.querySelector("[data-thumb-verdict]")!).toHaveTextContent(
      /^No live reading$/,
    );
    expect(ui.bar()!.querySelector("[data-lamp]")).toHaveAttribute(
      "data-lamp",
      "reading",
    );
    act(() => pause.click());
    expect(ui.bar()!.querySelector("[data-thumb-verdict]")!.textContent).toBe(
      "A buy right now: Refused · Market closed",
    );
  });

  it("renders nothing where IntersectionObserver is missing", async () => {
    const ui = await mount({ timestamp: SAT }, SAT + 14, false);
    expect(ui.bar()).toBeNull();
    expect(FakeIO.all).toHaveLength(0);
  });

  it("disconnects both its observers when the page unmounts", async () => {
    const ui = await mount();
    const [ctaIo, pageIo] = [ui.io(), ui.pageIo()];
    ui.unmount();
    expect(ctaIo.disconnected).toBe(true);
    expect(pageIo.disconnected).toBe(true);
  });

  it(
    "keeps the landing's static HTML free of the bar, of lit lamps and of refusals",
    { timeout: 60_000 },
    () => {
      const html = renderToString(<Page />);
      expect(html).not.toContain("data-thumb-bar");
      expect(html).not.toContain("REFUSE");
      expect(html).not.toMatch(/data-lamp="(pass|refuse)"/);
      // The live strip reads Base on /now since the paper redesign (PLAN section 3), not on the landing.
      expect(html).not.toContain("data-live-strip");
    },
  );

  it("slides over --t-flip, and appears without sliding under reduced motion", () => {
    expect(css).toMatch(
      /\[data-thumb-bar\]\s*\{\s*transition:\s*translate var\(--t-flip\) var\(--ease-instrument\), visibility var\(--t-flip\);\s*\}/,
    );
    expect(css).toMatch(
      /\[data-thumb-bar="hidden"\]\s*\{\s*translate:\s*0 100%;\s*visibility:\s*hidden;\s*\}/,
    );
    expect(css).toMatch(
      /@starting-style\s*\{\s*\[data-thumb-bar="shown"\]\s*\{\s*translate:\s*0 100%;\s*\}\s*\}/,
    );
  });
});
