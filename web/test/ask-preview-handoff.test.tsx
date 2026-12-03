import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { Address } from "viem";
import { describe, expect, it } from "vitest";
import { AskApp } from "@/app/(site)/ask/AskApp";
import type { AskConfig } from "@/app/(site)/ask/config";
import { briefFromCheck, CHECK_FIRST, CHECK_SCOPE, FROM_CHECK, HANDOFF_BUTTON, HANDOFF_NOTE } from "@/app/(site)/ask/handoff";
import { PreviewForm } from "@/app/(site)/ask/PreviewForm";
import { ACTIONS } from "@/content/decisions";
import { FACTS } from "@/content/facts";
import { REASON_LABEL, REASONS, type ReasonCode } from "@/content/reasons";
import { checkBrief, MAX_BRIEF_BYTES } from "@/lib/chain/inbox";
import type { LedgerClient } from "@/lib/chain/load";
import type { InjectedWallet } from "@/lib/wallet/eip6963";
import { fakeLedgerClient, hash32 } from "./helpers/fake-ledger";

// Traction plan P0-10 (S2): the free vault check comes first, and its answer hands off into the brief box: "Brief the
// agent about this" fills it with an editable brief about that answer. It never sends: only a wallet click does.

const VAULT: Address = "0x00000000000000000000000000000000000Aa001";
const INBOX: Address = "0x00000000000000000000000000000000000B0001";
const SENDER: Address = "0x00000000000000000000000000000000000A11cE";
const ALL: readonly ReasonCode[] = ["OK", ...REASONS];

/** A ledger client whose vault answers each previewIntent with the next of `answers`. */
function vaultClient(answers: ReasonCode[]): LedgerClient {
  const queue = [...answers];
  const base = fakeLedgerClient({ head: 1n, logs: [] });
  return {
    ...base,
    getBlockNumber: async () => 61_000_000n,
    readContract: async (args: { functionName: string }) => {
      if (args.functionName === "decimals") return 8;
      if (args.functionName === "previewIntent") {
        const next = queue.shift() ?? "OK";
        return next === "OK" ? 0 : 1 + REASONS.indexOf(next as (typeof REASONS)[number]);
      }
      return (base.readContract as (a: { functionName: string }) => Promise<unknown>)(args);
    },
  } as unknown as LedgerClient;
}

/** /ask, open (or not), with one browser wallet that records every request it gets. */
function setup(answers: ReasonCode[], open = true) {
  const requests: string[] = [];
  const wallet: InjectedWallet = {
    info: { uuid: "fake-1", name: "Fake Wallet", icon: "", rdns: "test.fake" },
    provider: {
      request: async ({ method }) => {
        requests.push(method);
        if (method === "eth_requestAccounts" || method === "eth_accounts") return [SENDER];
        throw Object.assign(new Error(`${method} unsupported`), { code: 4200 });
      },
    },
  };
  const config: AskConfig = { open, vault: VAULT, deployTx: hash32(4242), inbox: { inbox: INBOX, deployTx: hash32(4242) }, deployments: [] };
  render(
    <AskApp
      initial={config}
      deps={{
        client: vaultClient(answers),
        fetchConfig: () => new Promise(() => {}),
        team: async () => ({ members: new Set<string>(), complete: true }),
        watch: (onChange) => {
          onChange([wallet]);
          return () => {};
        },
      }}
    />,
  );
  return { requests };
}

const form = () => screen.getByRole("form", { name: "Ask the real vault" });
const check = () => fireEvent.click(within(form()).getByRole("button", { name: "Check it against the vault" }));
const answered = (reason: ReasonCode) => waitFor(() => expect(form().querySelector(`[data-preview-reason="${reason}"]`)).not.toBeNull());
const box = () => screen.getByLabelText("Your brief") as HTMLTextAreaElement;
const handoff = () => within(form()).getByRole("button", { name: HANDOFF_BUTTON });

describe("briefFromCheck: the brief a vault check hands to the send form", () => {
  it("says what was asked in plain words, the verdict in the site's grammar, and asks the agent why", () => {
    expect(briefFromCheck({ action: "BUY", symbol: "NVDAc", amount: "5" }, "MARKET_CLOSED")).toBe(
      "I asked your vault to buy $5 of NVIDIA (NVDAc). Its free check says Refused · Market closed (MARKET_CLOSED). Would you do it when the market opens? Why or why not?",
    );
    expect(briefFromCheck({ action: "SELL", symbol: "AAPLc", amount: "2.5" }, "OK")).toBe(
      "I asked your vault to sell 2.5 units of Apple (AAPLc). Its free check says Allowed. Would you do it now? Why or why not?",
    );
    expect(briefFromCheck({ action: "BUY", symbol: "GOOGLc", amount: "900" }, "SIZE_LIMIT")).toBe(
      "I asked your vault to buy $900 of Alphabet (GOOGLc). Its free check says Refused · Over the size limit (SIZE_LIMIT). Would you still want it? Why or why not?",
    );
    expect(briefFromCheck({ action: "PAY_EXPENSE", symbol: "USDC", amount: "3" }, "PAYEE_NOT_ALLOWED")).toMatch(/^I asked your vault to pay a bill of \$3\. /);
    expect(briefFromCheck({ action: "BUY", symbol: null, amount: null }, "OK")).toMatch(/^I asked your vault to buy a token\. /);
  });

  it("fits every brief in 280 bytes, for every action, token and answer, even with the longest amount the form takes", () => {
    const amounts = [null, "20", `${"9".repeat(30)}.${"9".repeat(18)}`];
    for (const action of ACTIONS)
      for (const symbol of [...FACTS.basket.value, "USDC", null])
        for (const amount of amounts)
          for (const reason of ALL) {
            const text = briefFromCheck({ action, symbol, amount }, reason);
            const c = checkBrief(text);
            expect(c.ok, `${action} ${symbol} ${amount} ${reason}: ${c.bytes} bytes`).toBe(true);
            expect(c.bytes).toBeLessThanOrEqual(MAX_BRIEF_BYTES);
            // Plain words: no eth_call, no previewIntent, no address.
            expect(text).not.toMatch(/eth_call|previewIntent|0x[0-9a-f]/i);
            expect(text).toContain(reason === "OK" ? "says Allowed." : `says Refused · ${REASON_LABEL[reason]} (${reason}).`);
          }
  });
});

describe("/ask: the free vault check comes first and hands off into the brief (P0-10)", () => {
  it("offers the check from the first screen, by a link beside the brief's byte count to its section", () => {
    setup([]);
    const link = screen.getByRole("link", { name: CHECK_FIRST });
    expect(link).toHaveAttribute("href", "#check");
    const section = document.getElementById("check")!;
    expect(section.tagName).toBe("SECTION");
    expect(within(section).getByRole("form", { name: "Ask the real vault" })).toBeInTheDocument();
    expect(within(section).getByRole("heading", { level: 2 })).toHaveTextContent("Check a trade first, for free");
    // It checks Maat's own vault, not the reader's money.
    expect(form()).toHaveTextContent(CHECK_SCOPE);
  });

  it("fills the brief box with an editable brief about the answer, focuses it, and sends nothing", async () => {
    const { requests } = setup(["MARKET_CLOSED"]);
    expect(within(form()).queryByRole("button", { name: HANDOFF_BUTTON })).toBeNull();
    check();
    await answered("MARKET_CLOSED");
    expect(handoff()).toHaveAccessibleDescription(HANDOFF_NOTE);
    fireEvent.click(handoff());
    const expected = briefFromCheck({ action: "BUY", symbol: "NVDAc", amount: "20" }, "MARKET_CLOSED");
    await waitFor(() => expect(box().value).toBe(expected));
    expect(box()).toHaveFocus();
    expect(box()).not.toHaveAttribute("readonly");
    expect(document.querySelector("[data-brief-from-check]")).toHaveTextContent(FROM_CHECK);
    expect(box()).toHaveAccessibleDescription(expect.stringContaining(FROM_CHECK));
    // Still the reader's: an edit changes it and drops the note; Send waits for the wallet click.
    fireEvent.change(box(), { target: { value: `${expected} Be honest.` } });
    expect(box().value).toBe(`${expected} Be honest.`);
    expect(document.querySelector("[data-brief-from-check]")).toBeNull();
    expect(screen.getByRole("button", { name: "Send with Fake Wallet" })).toBeEnabled();
    expect(requests).toEqual([]);
  });

  it("writes the brief from what was asked, not from a field edited after the answer, and again on a second click", async () => {
    setup(["OK"]);
    const amount = within(form()).getByLabelText(/^Amount/);
    fireEvent.change(amount, { target: { value: "7" } });
    check();
    await answered("OK");
    fireEvent.change(amount, { target: { value: "70000" } });
    fireEvent.click(handoff());
    const expected = briefFromCheck({ action: "BUY", symbol: "NVDAc", amount: "7" }, "OK");
    await waitFor(() => expect(box().value).toBe(expected));
    fireEvent.change(box(), { target: { value: "my own words" } });
    fireEvent.click(handoff());
    await waitFor(() => expect(box().value).toBe(expected));
  });

  it("offers no handoff while /ask does not send briefs", async () => {
    setup(["MARKET_CLOSED"], false);
    check();
    await answered("MARKET_CLOSED");
    expect(within(form()).queryByRole("button", { name: HANDOFF_BUTTON })).toBeNull();
    expect(screen.queryByRole("link", { name: CHECK_FIRST })).toBeNull();
  });

  it("holds the handoff's place while the vault is asked, so the button appearing moves nothing under it", async () => {
    render(<PreviewForm vault={VAULT} client={vaultClient(["FEED_STALE"])} onBrief={() => {}} />);
    check();
    await answered("FEED_STALE");
    // Each laid-out answer in the place carries the button too, inert and hidden: one live button only.
    expect(within(form()).getAllByRole("button", { name: HANDOFF_BUTTON })).toHaveLength(1);
    const hidden = form().querySelectorAll("[inert] button");
    expect(hidden.length).toBe(ALL.length);
  });
});
