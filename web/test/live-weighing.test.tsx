import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Balance } from "@/components/instrument/Balance";
import { WEIGH_FAILED, WEIGH_LABEL, WEIGH_READING, Weighing } from "@/components/live/Weighing";
import { REASON_LABEL } from "@/content/reasons";
import { basescanBlock } from "@/lib/live/basescan";
import type { LiveState } from "@/lib/live/freshness";
import { formatBlock } from "@/lib/live/format";
import { BLOCK, readingAt, SAT } from "./helpers/fake-reader";

const live = (status: "live" | "stale" | "behind", reading = readingAt(SAT)): LiveState => ({
  status,
  reading,
  ageMs: 0,
  lagSec: 0,
  refreshFailed: status === "stale",
});

function weigh(state: LiveState, refreshing = false) {
  const { container, rerender } = render(<Weighing state={state} refreshing={refreshing} />);
  const figure = () => container.querySelector<HTMLElement>("[data-weigh-figure]")!;
  const caption = () => container.querySelector<HTMLElement>("[data-weigh-caption]")!;
  const svg = () => figure().querySelector("svg.balance")!;
  const ticks = () => [...svg().querySelectorAll("[data-tick]")].map((t) => t.getAttribute("data-tick"));
  return { container, rerender, figure, caption, svg, ticks };
}

/** The frame before the vault answers: a level beam, every tick unlit, and no verdict in any word. */
function expectNoAnswer(w: ReturnType<typeof weigh>, words: string, data: string) {
  expect(w.figure()).not.toHaveClass("weighing");
  expect(w.figure().style.getPropertyValue("--tip-at")).toBe("");
  expect(w.svg()).toHaveAttribute("data-verdict", "reading");
  expect(w.ticks()).toEqual(Array(9).fill("SKIP"));
  expect(w.caption()).toHaveAttribute("data-weigh", data);
  expect(w.caption()).toHaveTextContent(`${WEIGH_LABEL}${words}`);
  expect(w.caption().textContent).not.toMatch(/Refused|Allowed|PREVIEW|block|opens/);
  expect(w.container.querySelector("[data-weigh-verdict], [data-weigh-plate], [data-weigh-opens], [data-weigh-why], a")).toBeNull();
}

describe("the Weighing (WOW plan V1)", () => {
  it("draws the inverse Balance, hidden from screen readers, and says the intent it weighs", () => {
    const w = weigh({ status: "reading" });
    expect(w.figure()).toHaveAttribute("aria-hidden", "true");
    expect(w.svg()).toHaveAttribute("data-tone", "inverse");
    expect(WEIGH_LABEL).toBe("BUY NVDAc (NVIDIA) · $1");
    expect(w.caption().querySelector("[data-weigh-intent]")).toHaveTextContent(WEIGH_LABEL);
  });

  it("shows no verdict before the vault answers: reading Base…", () => {
    expect(WEIGH_READING).toBe("reading Base…");
    expectNoAnswer(weigh({ status: "reading" }), WEIGH_READING, "reading");
  });

  it("shows no verdict while a read the visitor asked for is in flight", () => {
    expectNoAnswer(weigh(live("live"), true), WEIGH_READING, "reading");
  });

  it("says reading Base…, not that the vault did not answer, while Retry reads again after a failed first read", () => {
    expectNoAnswer(weigh({ status: "error", message: "both public RPCs failed" }, true), WEIGH_READING, "reading");
  });

  it("says the vault did not answer when the read failed, or when the vault alone did not answer", () => {
    expect(WEIGH_FAILED).toBe("the vault did not answer");
    expectNoAnswer(weigh({ status: "error", message: "both public RPCs failed" }), WEIGH_FAILED, "failed");
    expectNoAnswer(weigh(live("live", readingAt(SAT, { preview: null }))), WEIGH_FAILED, "failed");
  });

  it("weighs a refusal: checks 01 to 03 lit, the beam tipped at check 04, the stamp, the next open and the plate", () => {
    const w = weigh(live("live"));
    expect(w.figure()).toHaveClass("weighing");
    expect(w.figure().style.getPropertyValue("--tip-at")).toBe("620ms");
    expect(w.svg()).toHaveAttribute("data-verdict", "refused");
    expect(w.ticks()).toEqual(["PASS", "PASS", "PASS", "FAIL", "SKIP", "SKIP", "SKIP", "SKIP", "SKIP"]);
    expect(w.caption()).toHaveAttribute("data-weigh", "MARKET_CLOSED");
    const stamp = w.caption().querySelector<HTMLElement>("[data-weigh-verdict]")!;
    expect(stamp).toHaveAttribute("data-weigh-verdict", "refused");
    expect(stamp).toHaveTextContent("Refused · MARKET_CLOSED");
    expect(stamp).toHaveClass("weigh-stamp");
    expect(stamp.style.getPropertyValue("--tip-at")).toBe("620ms");
    // Saturday 21 Nov 2026, 10:00 ET: the market opens on Monday.
    expect(w.caption().querySelector("[data-weigh-opens]")).toHaveTextContent("opens Mon 09:30 ET");
    expect(w.caption().querySelector("[data-weigh-opens] .weigh-hatch")).toHaveAttribute("aria-hidden", "true");
    expect(w.caption().querySelector("[data-weigh-plate]")!.textContent).toBe(
      `PREVIEW · eth_call at block ${formatBlock(BLOCK)} · not a Decision`,
    );
    // The hatch says when the market opens, so the refusal's plain words are not repeated beside it.
    expect(w.caption().querySelector("[data-weigh-why]")).toBeNull();
  });

  it("links the plate's block number, the eth_call's block, to Basescan in a new tab (redesign H2)", () => {
    const w = weigh(live("live"));
    const links = w.caption().querySelectorAll("a");
    expect(links).toHaveLength(1);
    const link = links[0]!;
    expect(link.closest("[data-weigh-plate]")).not.toBeNull();
    expect(link).toHaveAttribute("href", basescanBlock(BLOCK));
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(link).toHaveTextContent(formatBlock(BLOCK));
    // Its name holds the words it shows (WCAG 2.5.3), and says where it goes.
    expect(link).toHaveAccessibleName(`Block ${formatBlock(BLOCK)} on Basescan`);
    // Only the number keeps its line: the plate may break between "block" and the number, never inside either.
    expect(link).toHaveClass("whitespace-nowrap");
    expect(link.closest("[data-weigh-plate]")!.textContent).toContain(`at block ${link.textContent} · not`);
  });

  it("weighs a refusal past the market checks in plain words too: CONCENTRATION lights 01 to 08 and tips at check 09", () => {
    // What the vault answered on a fork of Base moved into Monday's session (2026-11-30, 10:00 ET), since the 25% caps.
    const w = weigh(live("live", readingAt(SAT, { preview: "CONCENTRATION" })));
    expect(w.svg()).toHaveAttribute("data-verdict", "refused");
    expect(w.ticks()).toEqual([...Array(8).fill("PASS"), "FAIL"]);
    expect(w.figure().style.getPropertyValue("--tip-at")).toBe("1420ms");
    expect(w.caption().querySelector("[data-weigh-verdict]")).toHaveTextContent("Refused · CONCENTRATION");
    expect(w.caption().querySelector("[data-weigh-why]")).toHaveTextContent(REASON_LABEL.CONCENTRATION);
    expect(REASON_LABEL.CONCENTRATION).toBe("Too much in one stock");
    expect(w.caption().querySelector("[data-weigh-opens]")).toBeNull();
  });

  it("weighs an allowed intent: all nine lit, the beam level, no next open", () => {
    const w = weigh(live("live", readingAt(SAT, { preview: "OK" })));
    expect(w.svg()).toHaveAttribute("data-verdict", "allowed");
    expect(w.ticks()).toEqual(Array(9).fill("PASS"));
    expect(w.figure().style.getPropertyValue("--tip-at")).toBe("1580ms");
    expect(w.caption().querySelector("[data-weigh-verdict]")).toHaveTextContent("Allowed · OK");
    expect(w.caption().querySelector("[data-weigh-opens], [data-weigh-why]")).toBeNull();
  });

  it("keeps the last answer, with its own block, while the line is not live", () => {
    for (const status of ["stale", "behind"] as const) {
      const w = weigh(live(status));
      expect(w.caption()).toHaveAttribute("data-weigh", "MARKET_CLOSED");
      expect(w.caption().querySelector("[data-weigh-plate]")).toHaveTextContent(`block ${formatBlock(BLOCK)}`);
      w.container.remove();
    }
  });

  it("replays the weighing for a new answer, and moves only the block number for the same answer at a new block", () => {
    const w = weigh(live("live"));
    const first = w.figure();
    w.rerender(<Weighing state={live("live", readingAt(SAT, { block: BLOCK + 1n }))} refreshing={false} />);
    expect(w.figure()).toBe(first);
    expect(w.caption().querySelector("[data-weigh-plate]")).toHaveTextContent(`block ${formatBlock(BLOCK + 1n)}`);
    w.rerender(<Weighing state={live("live", readingAt(SAT, { block: BLOCK + 2n, preview: "OK" }))} refreshing={false} />);
    expect(w.figure()).not.toBe(first);
    expect(w.figure()).toHaveClass("weighing");
  });
});

describe("the Balance's tones", () => {
  const nine = Array(9).fill("PASS");
  it("draws in ink by default, and marks the inverse tone for the dark Readout", () => {
    const ink = render(<Balance verdict="allowed" checks={nine} />).container.querySelector("svg")!;
    expect(ink).not.toHaveAttribute("data-tone");
    const inverse = render(<Balance verdict="allowed" checks={nine} tone="inverse" />).container.querySelector("svg")!;
    expect(inverse).toHaveAttribute("data-tone", "inverse");
  });

  it("draws the reading frame level: no verdict yet", () => {
    const svg = render(<Balance verdict="reading" checks={Array(9).fill("SKIP")} />).container.querySelector("svg")!;
    expect(svg).toHaveAttribute("data-verdict", "reading");
  });
});
