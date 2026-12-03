import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { HttpRequestError, type Address } from "viem";
import { describe, expect, it } from "vitest";
import { PREVIEW_IDLE, previewNotATrade, PreviewForm } from "@/app/(site)/ask/PreviewForm";
import { NOT_A_TRADE_DOCS, NOT_A_TRADE_LINK } from "@/lib/live/action-checks";
import { numberWord } from "@/content/format";
import { FACTS } from "@/content/facts";
import { REASONS, type ReasonCode } from "@/content/reasons";
import type { LedgerClient } from "@/lib/chain/load";
import { reasonDisplay } from "@/lib/chain/reason";
import { basescanBlock } from "@/lib/live/basescan";
import { formatBlock } from "@/lib/live/format";
import { tipAtMs, weighMarks } from "@/lib/live/weigh";

// Redesign "One balance", M1: the free previewIntent on /ask draws the vault's answer as the Balance, as the landing's
// Weighing does, with V1's plate: PREVIEW · eth_call at block N · not a Decision.

const VAULT: Address = "0x00000000000000000000000000000000000Aa001";
const BLOCK = 61_000_000n;
const N = FACTS.checksPerTrade.value;

/** A vault whose previewIntent answers each ask with the next of `answers` (a reason, or an Error to throw). */
function vault(answers: (ReasonCode | Error)[]) {
  const queue = [...answers];
  const client = {
    getBlockNumber: async () => BLOCK,
    readContract: async ({ functionName }: { functionName: string }) => {
      if (functionName === "decimals") return 18;
      if (functionName !== "previewIntent") throw new Error(`unexpected readContract ${functionName}`);
      const next = queue.shift() ?? "OK";
      if (next instanceof Error) throw next;
      return next === "OK" ? 0 : 1 + REASONS.indexOf(next);
    },
  } as unknown as LedgerClient;
  render(<PreviewForm vault={VAULT} client={client} />);
}

const form = () => screen.getByRole("form", { name: "Ask the real vault" });
const figure = () => form().querySelector<HTMLElement>("[data-preview-figure]")!;
const ticks = () => [...figure().querySelectorAll(".balance-tick")].map((t) => t.getAttribute("data-tick"));
const ask = () => fireEvent.click(within(form()).getByRole("button", { name: "Check it against the vault" }));
const answered = (reason: ReasonCode) => waitFor(() => expect(form().querySelector(`[data-preview-reason="${reason}"]`)).not.toBeNull());
const plate = (n: bigint) => `PREVIEW · eth_call at block ${formatBlock(n)} · not a Decision`;

describe("the free preview on /ask weighs the vault's answer on the Balance (M1)", () => {
  it("draws a level Balance with every tick unlit before the first answer, and says what the drawing will mean", () => {
    vault([]);
    expect(figure()).toHaveAttribute("data-preview-figure", "level");
    expect(figure()).toHaveAttribute("aria-hidden", "true");
    expect(figure()).not.toHaveClass("weighing");
    expect(figure().querySelector("svg")).toHaveAttribute("data-verdict", "reading");
    expect(ticks()).toEqual(Array(N).fill("SKIP"));
    expect(within(form()).getByRole("status")).toHaveTextContent(PREVIEW_IDLE);
    expect(within(form()).getByRole("status")).not.toHaveTextContent(/Allowed|Refused|PREVIEW/);
  });

  it("lights the checks a refused trade passed, tips the beam at the check that refused it, and stamps it under V1's plate", async () => {
    vault(["MARKET_CLOSED"]);
    ask();
    await answered("MARKET_CLOSED");
    const marks = weighMarks("MARKET_CLOSED");
    // MARKET_CLOSED is check 4's: three ticks lit, the fourth the refusal, the rest never run.
    expect(marks.slice(0, 4)).toEqual(["PASS", "PASS", "PASS", "FAIL"]);
    expect(ticks()).toEqual(marks);
    expect(figure()).toHaveAttribute("data-preview-figure", "refused");
    expect(figure()).toHaveClass("weighing");
    expect(figure().style.getPropertyValue("--tip-at")).toBe(`${tipAtMs(marks)}ms`);
    expect(figure().querySelector("svg")).toHaveAttribute("data-verdict", "refused");

    const status = within(form()).getByRole("status");
    expect(status).toHaveTextContent("BUY NVDAc, 20 USDC: the vault would refuse it.");
    const stamp = status.querySelector<HTMLElement>("[data-preview-verdict]")!;
    expect(stamp).toHaveAttribute("data-preview-verdict", "refused");
    expect(stamp).toHaveTextContent("Refused · MARKET_CLOSED");
    expect(stamp).toHaveClass("weigh-stamp", "text-refuse");
    // The stamp prints on the figure's schedule: once the beam has swung.
    expect(stamp.style.getPropertyValue("--tip-at")).toBe(`${tipAtMs(marks)}ms`);
    const d = reasonDisplay("MARKET_CLOSED");
    expect(status).toHaveTextContent(`${d.label}. ${d.meaning}`);
    expect(status.querySelector("[data-preview-not-a-trade]")).toBeNull();

    // V1's label, word for word, with the eth_call's block on Basescan.
    const p = status.querySelector("[data-preview-plate]")!;
    expect(p.textContent).toBe(plate(BLOCK));
    const link = within(p as HTMLElement).getByRole("link", { name: `Block ${formatBlock(BLOCK)} on Basescan` });
    expect(link).toHaveAttribute("href", basescanBlock(BLOCK));
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("lights all nine for a trade the vault would allow, and leaves the beam level", async () => {
    vault(["OK"]);
    ask();
    await answered("OK");
    expect(ticks()).toEqual(Array(N).fill("PASS"));
    expect(figure()).toHaveAttribute("data-preview-figure", "allowed");
    expect(figure().querySelector("svg")).toHaveAttribute("data-verdict", "allowed");
    const status = within(form()).getByRole("status");
    expect(status.querySelector("[data-preview-verdict]")).toHaveTextContent("Allowed · OK");
    expect(status.querySelector("[data-preview-verdict]")).toHaveClass("text-accent");
    expect(status).toHaveTextContent("the vault would allow it.");
    expect(status.querySelector("[data-preview-plate]")!.textContent).toBe(plate(BLOCK));
  });

  it("lights no tick for an action that is not a trade, and says why", async () => {
    vault(["OK"]);
    fireEvent.change(within(form()).getByLabelText("Action"), { target: { value: "SUPPLY" } });
    expect(within(form()).getByLabelText<HTMLSelectElement>("Action").value).toBe("SUPPLY");
    ask();
    await answered("OK");
    expect(ticks()).toEqual(Array(N).fill("SKIP"));
    expect(figure()).toHaveAttribute("data-preview-figure", "allowed");
    expect(within(form()).getByRole("status")).toHaveTextContent(previewNotATrade("SUPPLY"));
    // The count is the facts' own, spelt out: no number typed by hand.
    expect(previewNotATrade("SUPPLY")).toContain(`a trade's path through the ${numberWord(N).toLowerCase()} checks`);
    // Never "the nine do not run": a payment or a credit action can meet some of them (PAY_EXPENSE meets SIZE_LIMIT).
    expect(previewNotATrade("PAY_EXPENSE")).not.toMatch(/do not run|none of/);
    const docs = within(form().querySelector<HTMLElement>("[data-preview-not-a-trade]")!).getByRole("link", { name: NOT_A_TRADE_LINK });
    expect(docs).toHaveAttribute("href", NOT_A_TRADE_DOCS);
  });

  it("keeps the beam level and names no verdict when the vault could not be asked", async () => {
    vault([new HttpRequestError({ url: "https://base-rpc.publicnode.com", status: 503, details: "Service Unavailable" })]);
    ask();
    await within(form()).findByText("The vault could not be asked.");
    // The RPC error card, inside the status line, which announces it: the card adds no alert of its own.
    const card = form().querySelector<HTMLElement>("[data-preview-error]")!;
    expect(card).toHaveAttribute("data-rpc-error", "RPC_ERROR");
    expect(card.querySelector("[role=alert]")).toBeNull();
    expect(card.querySelector("[data-rpc-upstream] bdi")).toHaveTextContent(/^HTTP request failed\. Status 503\. Service Unavailable$/);
    expect(figure()).toHaveAttribute("data-preview-figure", "level");
    expect(figure()).not.toHaveClass("weighing");
    expect(ticks()).toEqual(Array(N).fill("SKIP"));
    const status = within(form()).getByRole("status");
    expect(status.querySelector("[data-preview-verdict], [data-preview-plate]")).toBeNull();
    expect(status).not.toHaveTextContent(/Allowed|Refused|would allow|would refuse/);
  });

  it("weighs every new answer afresh, even one with the same reason", async () => {
    vault(["MARKET_CLOSED", "MARKET_CLOSED"]);
    ask();
    await answered("MARKET_CLOSED");
    const first = figure();
    ask();
    await waitFor(() => expect(figure()).not.toBe(first));
    await answered("MARKET_CLOSED");
    expect(figure()).toHaveClass("weighing");
    expect(figure()).toHaveAttribute("data-preview-figure", "refused");
  });
});
