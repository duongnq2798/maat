import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { BaseError, type Address } from "viem";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DIAG_LEAD, DIAG_TITLE, READ_LABEL, WalletDiag, baseAccount, clean, errorText, providerFlags } from "@/app/(site)/ask/WalletDiag";
import { baseAccountProvider, resetBaseAccountProvider } from "@/lib/wallet/base-account";
import { plainBriefText } from "@/lib/chain/inbox";
import { walletErrorText } from "@/lib/wallet/send";
import type { Eip1193Provider } from "@/lib/wallet/eip6963";

// /ask?diag=1 (gasless plan §2.4, PR-1): a read-only readout of what this browser's wallet injects and reports, for the
// owner's check inside Coinbase Wallet (formerly the Base App). It reads; it never asks a wallet to sign or send.

const sdk = vi.hoisted(() => ({ options: [] as unknown[] }));
vi.mock("@base-org/account/browser", () => ({
  createBaseAccountSDK: (options: unknown) => {
    sdk.options.push(options);
    return { getProvider: () => ({ request: async () => null }) };
  },
}));

const ACCOUNT: Address = "0x00000000000000000000000000000000000A11cE";
/** The only methods the readout may ever ask a wallet: no send, no signature. */
const READ_ONLY = new Set(["eth_chainId", "eth_requestAccounts", "wallet_getCapabilities"]);
/** Words /ask never says (gasless plan, "Honest copy on /ask"): sponsored gas is never an incentive. */
const BANNED = /\b(rewards?|bonus(es)?|earn(s|ed|ing)?|airdrops?)\b|free gas|gasless giveaway|base mini ?app/i;

type Handler = (params: unknown) => unknown;

/** A provider that answers from `handlers`, records every request, and fails anything else with 4200. */
function fakeProvider(handlers: Record<string, Handler | unknown>, flags: Record<string, unknown> = {}) {
  const requests: { method: string; params?: unknown }[] = [];
  const provider = {
    ...flags,
    request: async ({ method, params }: { method: string; params?: unknown }) => {
      requests.push({ method, params });
      if (!(method in handlers)) throw Object.assign(new Error(`${method} is not supported`), { code: 4200 });
      const h = handlers[method];
      return typeof h === "function" ? (h as Handler)(params) : h;
    },
  } as Eip1193Provider & Record<string, unknown>;
  return { provider, requests };
}

const SMART = {
  eth_chainId: "0x2105",
  eth_requestAccounts: [ACCOUNT],
  wallet_getCapabilities: { "0x2105": { paymasterService: { supported: true }, atomic: { status: "supported" } } },
};

function setEthereum(provider: unknown) {
  Object.defineProperty(window, "ethereum", { value: provider, configurable: true, writable: true });
}

function announce(name: string, rdns: string, provider: Eip1193Provider, uuid = `uuid-${rdns}`) {
  const info = { uuid, name, icon: "", rdns };
  const send = () => window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail: Object.freeze({ info, provider }) }));
  window.addEventListener("eip6963:requestProvider", send);
  return () => window.removeEventListener("eip6963:requestProvider", send);
}

const undo: (() => void)[] = [];

afterEach(() => {
  cleanup();
  undo.splice(0).forEach((f) => f());
  delete (window as { ethereum?: unknown }).ethereum;
  vi.restoreAllMocks();
});

describe("the helpers the lazy chunk repeats, so it shares no module with the page, match their originals", () => {
  it("clean is plainBriefText", () => {
    for (const text of ["plain", `a${String.fromCodePoint(0x202e)}b`, "zero\u200bwidth", "tab\tnew\nline", "tag\u{E0041}", "soft\u00adhyphen", "emoji 🙂"]) {
      expect(clean(text)).toBe(plainBriefText(text));
    }
  });

  it("baseAccount creates the SDK with baseAccountProvider's options", async () => {
    sdk.options.length = 0;
    resetBaseAccountProvider();
    await baseAccountProvider();
    await baseAccount();
    expect(sdk.options).toHaveLength(2);
    expect(sdk.options[1]).toEqual(sdk.options[0]);
  });

  it("errorText is walletErrorText", () => {
    const cases: unknown[] = [
      Object.assign(new Error("User rejected"), { code: 4001 }),
      new Error("nested", { cause: { code: 4001 } }),
      new BaseError("Short message.", { details: "long details" }),
      new Error("Plain failure"),
      "a string",
      42,
    ];
    for (const e of cases) expect(errorText(e)).toBe(walletErrorText(e));
  });
});

describe("providerFlags: what window.ethereum says it is", () => {
  it("always names isCoinbaseWallet and isMetaMask, then any other boolean is* flag, own or inherited", () => {
    class Base {
      get isCoinbaseBrowser() {
        return true;
      }
    }
    const p = Object.assign(Object.create(Base.prototype), { isCoinbaseWallet: true, isFoo: "yes", other: true, request: () => null });
    expect(providerFlags(p)).toEqual({ isCoinbaseWallet: true, isMetaMask: null, isCoinbaseBrowser: true });
  });

  it("survives a provider whose properties throw", () => {
    const p = new Proxy(
      {},
      {
        get: () => {
          throw new Error("no");
        },
      },
    );
    expect(providerFlags(p)).toEqual({ isCoinbaseWallet: null, isMetaMask: null });
  });
});

describe("WalletDiag", () => {
  it("names what it is for in plain words, and promises only what it does", () => {
    render(<WalletDiag />);
    expect(screen.getByRole("heading", { level: 2, name: DIAG_TITLE })).toBeTruthy();
    expect(DIAG_LEAD).toContain("Coinbase Wallet (formerly the Base App)");
    expect(DIAG_LEAD).toMatch(/never asks your wallet to sign or send/);
    expect(screen.getByRole("button", { name: READ_LABEL })).toBeTruthy();
    expect(READ_LABEL).toBe("Read wallet (no send)");
  });

  it("lists the EIP-6963 announcements, window.ethereum's flags and its chain, before any tap", async () => {
    const injected = fakeProvider({ eth_chainId: "0x2105" }, { isCoinbaseWallet: true, isMetaMask: false });
    setEthereum(injected.provider);
    undo.push(announce("Coinbase Wallet", "com.coinbase.wallet", injected.provider));
    undo.push(announce("Other Wallet", "test.other", fakeProvider({}).provider));
    render(<WalletDiag />);

    const announced = await screen.findByRole("list", { name: "Wallets announced (EIP-6963)" });
    await waitFor(() => expect(within(announced).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Coinbase Wallet · com.coinbase.wallet", "Other Wallet · test.other"]));
    await waitFor(() => expect(screen.getByTestId("diag-chain").textContent).toBe("0x2105 (Base)"));
    expect(screen.getByTestId("diag-flags").textContent).toBe("isCoinbaseWallet: true · isMetaMask: false");
    expect(injected.requests.map((r) => r.method)).toEqual(["eth_chainId"]);
  });

  it("says plainly when there is no wallet at all, and still offers Base Account", async () => {
    render(<WalletDiag />);
    await waitFor(() => expect(screen.getByTestId("diag-announced").textContent).toBe("None announced"));
    expect(screen.getByTestId("diag-ethereum").textContent).toBe("Not present");
    expect(screen.getByTestId("diag-chain").textContent).toBe("No injected wallet to ask");
    expect(screen.getByRole("radio", { name: "Base Account" })).toBeTruthy();
  });

  it("reads the account and the raw capabilities on a tap, and asks the wallet nothing but reads", async () => {
    const injected = fakeProvider(SMART, { isCoinbaseWallet: true });
    setEthereum(injected.provider);
    render(<WalletDiag />);
    await waitFor(() => expect(screen.getByTestId("diag-chain").textContent).toBe("0x2105 (Base)"));
    fireEvent.click(screen.getByRole("button", { name: READ_LABEL }));

    await waitFor(() => expect(screen.getByTestId("diag-account").textContent).toContain(ACCOUNT));
    expect(screen.getByTestId("diag-account").querySelector('[aria-hidden="true"]')?.textContent).toBe("0x 0000 0000 0000 0000 0000 0000 0000 0000 000A 11cE");
    expect(screen.getByTestId("diag-paymaster").textContent).toContain("Supported on Base");
    expect(JSON.parse(screen.getByTestId("diag-capabilities").textContent!)).toEqual(SMART.wallet_getCapabilities);
    expect(screen.getByText("Read. Nothing was signed or sent.")).toBeTruthy();
    for (const r of injected.requests) expect(READ_ONLY.has(r.method), r.method).toBe(true);
    expect(injected.requests.find((r) => r.method === "wallet_getCapabilities")?.params).toEqual([ACCOUNT, ["0x2105"]]);
  });

  it("shows a wallet's refusal with its code, and a wallet without paymaster support as not reported", async () => {
    const injected = fakeProvider({
      eth_chainId: "0x2105",
      eth_requestAccounts: [ACCOUNT],
      wallet_getCapabilities: () => Promise.reject(Object.assign(new Error("Method not supported"), { code: 4200 })),
    });
    setEthereum(injected.provider);
    render(<WalletDiag />);
    fireEvent.click(screen.getByRole("button", { name: READ_LABEL }));
    await waitFor(() => expect(screen.getByTestId("diag-capabilities").textContent).toBe("Error 4200: Method not supported"));
    expect(screen.getByTestId("diag-paymaster").textContent).toContain("Not reported");
  });

  it("cleans and cuts a wallet's error text, on screen and in the copied readout", async () => {
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    const rlo = String.fromCodePoint(0x202e);
    const injected = fakeProvider({
      eth_chainId: "0x2105",
      eth_requestAccounts: [ACCOUNT],
      wallet_getCapabilities: () => Promise.reject(Object.assign(new Error(`No${rlo}pe ${"x".repeat(5000)}`), { code: 4100 })),
    });
    setEthereum(injected.provider);
    render(<WalletDiag />);
    fireEvent.click(screen.getByRole("button", { name: READ_LABEL }));
    await waitFor(() => expect(screen.getByTestId("diag-capabilities").textContent).toMatch(/^Error 4100: No�pe x+…$/));
    expect(screen.getByTestId("diag-capabilities").textContent!.length).toBeLessThanOrEqual(320);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Copy readout" }));
    });
    const report = JSON.parse((writeText.mock.calls[0] as unknown as [string])[0]) as { read: { capabilitiesError: string } };
    expect(report.read.capabilitiesError).toBe(screen.getByTestId("diag-capabilities").textContent);
    expect(report.read.capabilitiesError).not.toContain(rlo);
  });

  it("cuts a long connection error to size", async () => {
    const injected = fakeProvider({
      eth_chainId: "0x2105",
      eth_requestAccounts: () => Promise.reject(new Error(`Broken ${"y".repeat(5000)}`)),
    });
    setEthereum(injected.provider);
    const { container } = render(<WalletDiag />);
    fireEvent.click(screen.getByRole("button", { name: READ_LABEL }));
    await waitFor(() => expect(container.querySelector("[data-diag-status]")?.textContent).toMatch(/^Broken y+…$/));
    expect(container.querySelector("[data-diag-status]")!.textContent!.length).toBeLessThanOrEqual(301);
  });

  it("says when the visitor declines the connection, and reads nothing more", async () => {
    const injected = fakeProvider({
      eth_chainId: "0x2105",
      eth_requestAccounts: () => Promise.reject(Object.assign(new Error("User rejected"), { code: 4001 })),
    });
    setEthereum(injected.provider);
    render(<WalletDiag />);
    fireEvent.click(screen.getByRole("button", { name: READ_LABEL }));
    expect(await screen.findByText("You declined the request in your wallet.")).toBeTruthy();
    expect(injected.requests.map((r) => r.method)).not.toContain("wallet_getCapabilities");
  });

  it("copies the whole readout as JSON, and says so", async () => {
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    const injected = fakeProvider(SMART, { isCoinbaseWallet: true });
    setEthereum(injected.provider);
    undo.push(announce("Coinbase Wallet", "com.coinbase.wallet", injected.provider));
    render(<WalletDiag />);
    fireEvent.click(screen.getByRole("button", { name: READ_LABEL }));
    await waitFor(() => expect(screen.getByTestId("diag-account").textContent).toContain(ACCOUNT));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Copy readout" }));
    });

    expect(writeText).toHaveBeenCalledTimes(1);
    const report = JSON.parse((writeText.mock.calls[0] as unknown as [string])[0]) as Record<string, unknown>;
    expect(report).toMatchObject({
      announced: [{ name: "Coinbase Wallet", rdns: "com.coinbase.wallet" }],
      ethereum: { present: true, flags: { isCoinbaseWallet: true, isMetaMask: null } },
      chainId: "0x2105",
      read: { wallet: "Coinbase Wallet", account: ACCOUNT, capabilities: SMART.wallet_getCapabilities, paymaster: true },
    });
    expect(typeof report.time).toBe("string");
    // Said on screen, not only to a screen reader: a sighted visitor sees the copy worked.
    expect(screen.getByText("Readout copied.").className).not.toContain("sr-only");
  });

  it("cleans a wallet's name before showing it, so it cannot hide or reorder text", async () => {
    const p = fakeProvider({});
    undo.push(announce(`Evil${String.fromCodePoint(0x202e)}gnp`, "x.evil", p.provider));
    render(<WalletDiag />);
    const announced = await screen.findByRole("list", { name: "Wallets announced (EIP-6963)" });
    await waitFor(() => expect(within(announced).getByRole("listitem").textContent).toBe(`Evil${String.fromCodePoint(0xfffd)}gnp · x.evil`));
  });

  it("says none of the words /ask never says", async () => {
    const injected = fakeProvider(SMART, { isCoinbaseWallet: true });
    setEthereum(injected.provider);
    const { container } = render(<WalletDiag />);
    fireEvent.click(screen.getByRole("button", { name: READ_LABEL }));
    await waitFor(() => expect(screen.getByTestId("diag-account").textContent).toContain(ACCOUNT));
    expect(container.textContent).not.toMatch(BANNED);
  });
});
