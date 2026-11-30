import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { Address } from "viem";
import { describe, expect, it } from "vitest";
import { BriefForm } from "@/app/(site)/ask/BriefForm";
import { FACTS } from "@/content/facts";
import type { LedgerClient } from "@/lib/chain/load";
import type { InjectedWallet } from "@/lib/wallet/eip6963";

// Redesign "One balance", the signature: every Send button wears the Balance as its face (premium-product-ui 2.2),
// level and unlit whatever the phase, since sending a brief weighs nothing; the rail under the buttons follows the chain.

const VAULT: Address = "0x00000000000000000000000000000000000Aa001";
const INBOX: Address = "0x00000000000000000000000000000000000B0001";
const SENDER: Address = "0x00000000000000000000000000000000000A11cE";
const N = FACTS.checksPerTrade.value;

/** A Base that answers nothing: the Builder Code read fails, and the brief never leaves the wallet in these tests. */
const client = new Proxy({}, { get: () => async () => Promise.reject(new Error("no Base in this test")) }) as LedgerClient;

/** A browser wallet that connects and then holds the brief at the signature, so the form stays in "Sign in your wallet". */
const wallet: InjectedWallet = {
  info: { uuid: "fake-1", name: "Fake Wallet", icon: "", rdns: "test.fake" },
  provider: {
    request: async ({ method }) => {
      if (method === "eth_requestAccounts" || method === "eth_accounts") return [SENDER];
      if (method === "eth_chainId") return "0x2105";
      return new Promise(() => {});
    },
  },
};

function form(wallets: InjectedWallet[]) {
  render(
    <BriefForm
      inbox={{ inbox: INBOX, deployTx: null }}
      vault={VAULT}
      deployTx={null}
      client={client}
      onIncluded={() => {}}
      deps={{
        watch: (onChange) => {
          onChange(wallets);
          return () => {};
        },
        baseAccount: async () => ({ request: () => new Promise(() => {}) }),
      }}
    />,
  );
}

const button = (name: string) => screen.getByRole("button", { name });
const face = (name: string) => button(name).querySelector<HTMLElement>("[data-send-face]")!;
/** The face's state: its verdict and ticks, which must stay level and unlit. */
const faceState = (name: string) => {
  const svg = face(name).querySelector("svg")!;
  return { verdict: svg.getAttribute("data-verdict"), ticks: [...svg.querySelectorAll(".balance-tick")].map((t) => t.getAttribute("data-tick")) };
};
const LEVEL = { verdict: "reading", ticks: Array(N).fill("SKIP") };

describe("the Send buttons wear the Balance as their face", () => {
  it("draws a level, unlit Balance on every Send button, hidden from screen readers, and keeps each button's name", () => {
    form([wallet]);
    for (const name of ["Send with Fake Wallet", "Send with Base Account"]) {
      expect(face(name)).not.toBeNull();
      expect(face(name).querySelector("svg")).toHaveAttribute("aria-hidden", "true");
      expect(faceState(name)).toEqual(LEVEL);
      // The full column, up to 28rem. The label's size and the row's height are clamp() and max() values that jsdom does
      // not parse: e2e/ask.spec.ts measures them in a browser, from 320 px up, with a wallet that announces itself late.
      expect(button(name)).toHaveClass("w-full", "justify-center");
      // The label keeps one line at any width: a name too long for it ends in an ellipsis, and the button's name keeps
      // the whole text, so the wallets' row stays one pill tall when a wallet announces itself (review of #170).
      const label = button(name).querySelector("[data-send-face] + span")!;
      expect(label).toHaveClass("min-w-0", "truncate");
      expect(label.textContent).toBe(name);
      // A wallet's buttons share the row that caps them; Base Account carries its own cap.
      const capped = name === "Send with Base Account" ? button(name) : button(name).parentElement!;
      expect(capped.style.maxWidth).toBe("28rem");
    }
    // The dark button draws it in the Readout's inverse tone; the outlined one in ink.
    expect(face("Send with Fake Wallet").querySelector("svg")).toHaveAttribute("data-tone", "inverse");
    expect(face("Send with Base Account").querySelector("svg")).not.toHaveAttribute("data-tone");
    expect(button("Send with Base Account")).toHaveAttribute("data-send-look", "second");
    expect(button("Send with Base Account")).toHaveClass("pill-line");
  });

  it("makes Base Account the main, dark button while no browser wallet has announced itself, at the same size", () => {
    form([]);
    const send = button("Send with Base Account");
    expect(send).toHaveAttribute("data-send-look", "main");
    expect(send).toHaveClass("pill-dark", "border");
    // The outline's 1 px border stays, transparent, so a wallet announcing itself later swaps the look in place.
    expect(send.style.borderColor).toBe("transparent");
    expect(face("Send with Base Account").querySelector("svg")).toHaveAttribute("data-tone", "inverse");
    expect(faceState("Send with Base Account")).toEqual(LEVEL);
  });

  it("draws the face in one light tone while a dark Send button is hovered, so the feather never sinks into the accent", () => {
    form([wallet]);
    fireEvent.change(screen.getByLabelText("Your brief"), { target: { value: "Hold more USDC before the weekend?" } });
    const dark = "Send with Fake Wallet";
    expect(face(dark)).toHaveAttribute("data-send-face", "");
    fireEvent.pointerEnter(button(dark));
    expect(face(dark)).toHaveAttribute("data-send-face", "on-accent");
    expect(face(dark).style.filter).toBe("brightness(0) invert(1)");
    expect(faceState(dark)).toEqual(LEVEL);
    fireEvent.pointerLeave(button(dark));
    expect(face(dark)).toHaveAttribute("data-send-face", "");
    expect(face(dark).style.filter).toBe("");
    // The outlined Base Account button does not turn accent on hover, so its face keeps its ink.
    fireEvent.pointerEnter(button("Send with Base Account"));
    expect(face("Send with Base Account")).toHaveAttribute("data-send-face", "");
  });

  it("never lights a tick or tips the beam while the brief is with the wallet: the rail says the phase", async () => {
    form([wallet]);
    fireEvent.change(screen.getByLabelText("Your brief"), { target: { value: "Hold more USDC before the weekend?" } });
    expect(button("Send with Fake Wallet")).toBeEnabled();
    fireEvent.click(button("Send with Fake Wallet"));
    await waitFor(() => expect(screen.getByRole("list", { name: "Sending a brief" })).toHaveAttribute("data-send-phase", "sign"));
    for (const name of ["Send with Fake Wallet", "Send with Base Account"]) {
      expect(button(name)).toBeDisabled();
      expect(faceState(name)).toEqual(LEVEL);
    }
  });
});
