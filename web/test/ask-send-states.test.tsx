import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { encodeAbiParameters, encodeEventTopics, getAddress, type Address, type Hash, type Hex } from "viem";
import { describe, expect, it } from "vitest";
import { BriefForm, PHASES } from "@/app/(site)/ask/BriefForm";
import { baseTime, hashRows, NEXT_STEPS, readerTime } from "@/app/(site)/ask/BriefReceipt";
import { DOCS_FACTS } from "@/content/docs-facts";
import { FACTS } from "@/content/facts";
import { basescanTx } from "@/lib/chain/basescan";
import { inboxAbi } from "@/lib/chain/inbox";
import type { LedgerClient } from "@/lib/chain/load";
import type { InjectedWallet } from "@/lib/wallet/eip6963";

// The send's phases follow the wallet and Base, never ahead of them (redesign 2026-11-30, M2): writing, "Sign in your
// wallet", "Waiting for Base", and On Base only with a receipt that carries the inbox's Brief log. Then the receipt
// (X3): the hash in full and in groups, the block, its time on Base and on the reader's clock, Basescan, and what
// happens next; focus moves to its heading. The wallet and Base are fakes the test holds and releases.

const INBOX = getAddress("0x00000000000000000000000000000000000b0001");
const VAULT = getAddress("0x00000000000000000000000000000000000c0001");
const SENDER = getAddress("0x00000000000000000000000000000000000a11ce");
const SENT: Hash = `0x${"5e".repeat(30)}0123`;
const BLOCK = 62_000_050n;
const BLOCK_TIME = 1_796_011_206;

/** A promise the test resolves or rejects when it chooses. */
function gate<T>() {
  let open!: (v: T) => void;
  let fail!: (e: unknown) => void;
  const p = new Promise<T>((resolve, reject) => {
    open = resolve;
    fail = reject;
  });
  return { p, open, fail };
}

function briefLog(id: number) {
  const topics = encodeEventTopics({ abi: inboxAbi, eventName: "Brief", args: { id: BigInt(id), from: SENDER } }) as Hex[];
  return { address: INBOX, topics, data: encodeAbiParameters([{ type: "string" }], ["sell it all"]) };
}

type Opts = { receipt?: "brief" | "none" | "never"; blockTime?: "read" | "fail"; sign?: ReturnType<typeof gate<Hash>> };

/** BriefForm with a fake Base and a fake EIP-6963 wallet. `receipt` holds until `included.open()`. */
function setup(opts: Opts = {}) {
  const { receipt = "brief", blockTime = "read" } = opts;
  const included = gate<void>();
  const client = {
    // No owner, so no Builder Code: the brief is sent without a suffix, and no calldata check follows.
    readContract: async () => {
      throw new Error("no owner");
    },
    getBlockNumber: async () => BLOCK + 10n,
    getTransactionReceipt: async ({ hash }: { hash: Hash }) => {
      if (hash !== SENT || receipt === "never") throw new Error("not included");
      await included.p;
      return { blockNumber: BLOCK, status: "success", logs: receipt === "brief" ? [briefLog(7)] : [] };
    },
    getBlock: async ({ blockNumber }: { blockNumber: bigint }) => {
      if (blockTime === "fail" || blockNumber !== BLOCK) throw new Error("upstream request timed out");
      return { number: BLOCK, timestamp: BigInt(BLOCK_TIME) };
    },
  } as unknown as LedgerClient;
  const wallet: InjectedWallet = {
    info: { uuid: "fake-1", name: "Fake Wallet", icon: "", rdns: "test.fake" },
    provider: {
      request: async ({ method }) => {
        if (method === "eth_requestAccounts" || method === "eth_accounts") return [SENDER];
        if (method === "eth_chainId") return "0x2105";
        if (method === "eth_sendTransaction") return opts.sign ? opts.sign.p : SENT;
        throw Object.assign(new Error(`${method} unsupported`), { code: 4200 });
      },
    },
  };
  let includedCalls = 0;
  render(
    <BriefForm
      inbox={{ inbox: INBOX, deployTx: null }}
      vault={VAULT}
      deployTx={null}
      client={client}
      onIncluded={() => includedCalls++}
      deps={{
        watch: (onChange) => {
          onChange([wallet]);
          return () => {};
        },
        receiptWait: { timeoutMs: 0 },
      }}
    />,
  );
  return { included, includedCalls: () => includedCalls };
}

const rail = () => screen.getByRole("list", { name: "Sending a brief" });
const lamps = () => within(rail()).getAllByRole("listitem").map((li) => li.querySelector("[data-lamp]")!.getAttribute("data-lamp"));
const current = () => within(rail()).getAllByRole("listitem").find((li) => li.getAttribute("aria-current") === "step")?.textContent;
const status = () => screen.getByRole("status");
const write = (text: string) => fireEvent.change(screen.getByLabelText("Your brief"), { target: { value: text } });
const send = () => fireEvent.click(screen.getByRole("button", { name: "Send with Fake Wallet" }));

describe("the send's phases", () => {
  it("names the four phases in order, with no hold before the wallet", () => {
    expect(PHASES.map((p) => p.word)).toEqual(["Write", "Sign in your wallet", "Waiting for Base", "On Base"]);
    setup();
    expect(rail()).toHaveAttribute("data-send-phase", "write");
    expect(current()).toBe("Write");
    expect(lamps()).toEqual(["skip", "reading", "reading", "reading"]);
  });

  it("moves to the wallet, then to Base, and lights On Base only with the receipt's Brief log", async () => {
    const sign = gate<Hash>();
    const { included, includedCalls } = setup({ sign });
    write("sell it all");
    send();

    await waitFor(() => expect(rail()).toHaveAttribute("data-send-phase", "sign"));
    expect(current()).toBe("Sign in your wallet");
    expect(lamps()).toEqual(["pass", "skip", "reading", "reading"]);
    await waitFor(() => expect(status()).toHaveTextContent("Sign in your wallet: Confirm the brief in Fake Wallet."));

    await act(async () => sign.open(SENT));
    await waitFor(() => expect(rail()).toHaveAttribute("data-send-phase", "base"));
    expect(current()).toBe("Waiting for Base");
    expect(lamps()).toEqual(["pass", "pass", "skip", "reading"]);
    expect(status()).toHaveTextContent("Waiting for Base: Fake Wallet signed it. Waiting for Base to include it…");
    // Nothing says the brief is on Base while Base has not answered.
    expect(document.querySelector("[data-brief-receipt]")).toBeNull();
    expect(document.body.textContent).not.toMatch(/is on Base|Included in block|\bconfirmed\b|\bdone\b/i);
    expect(includedCalls()).toBe(0);

    await act(async () => included.open());
    await waitFor(() => expect(rail()).toHaveAttribute("data-send-phase", "done"));
    expect(lamps()).toEqual(["pass", "pass", "pass", "pass"]);
    expect(current()).toBe("On Base");
    expect(status()).toHaveTextContent("On Base: brief #7.");
    expect(includedCalls()).toBe(1);
  });

  it("says Base has not included it yet when no receipt comes, and never lights On Base", async () => {
    setup({ receipt: "never" });
    write("sell it all");
    send();
    await waitFor(() => expect(status()).toHaveTextContent("Waiting for Base: Base has not included it yet. Check it on Basescan, or reload the page in a minute."));
    expect(rail()).toHaveAttribute("data-send-phase", "base");
    expect(lamps()).toEqual(["pass", "pass", "skip", "reading"]);
    expect(within(status()).getByRole("link", { name: "View the transaction on Basescan" })).toHaveAttribute("href", basescanTx(SENT));
    expect(document.querySelector("[data-brief-receipt]")).toBeNull();
    // The send is over: the buttons are on again and the text is kept.
    expect(screen.getByRole("button", { name: "Send with Fake Wallet" })).toBeEnabled();
    expect(screen.getByLabelText("Your brief")).toHaveValue("sell it all");
  });

  it("lights the refuse lamp on the phase that failed: the wallet's when it declines", async () => {
    const sign = gate<Hash>();
    setup({ sign });
    write("sell it all");
    send();
    await waitFor(() => expect(rail()).toHaveAttribute("data-send-phase", "sign"));
    await act(async () => sign.fail(Object.assign(new Error("User rejected the request."), { code: 4001 })));
    await waitFor(() => expect(status()).toHaveTextContent("You declined the request in your wallet."));
    expect(lamps()).toEqual(["pass", "refuse", "reading", "reading"]);
  });

  it("lights the refuse lamp on Base's phase when the receipt carries no Brief", async () => {
    const { included } = setup({ receipt: "none" });
    write("sell it all");
    send();
    await act(async () => included.open());
    await waitFor(() => expect(status()).toHaveTextContent(/emitted no Brief from the inbox, so the brief is not in the feed/));
    expect(rail()).toHaveAttribute("data-send-phase", "base");
    expect(lamps()).toEqual(["pass", "pass", "refuse", "reading"]);
    expect(document.querySelector("[data-brief-receipt]")).toBeNull();
  });
});

describe("the receipt", () => {
  it("draws the hash in four rows of four groups, never shortened, and gives a screen reader the whole hash", () => {
    expect(hashRows(SENT)).toEqual(["5e5e 5e5e 5e5e 5e5e", "5e5e 5e5e 5e5e 5e5e", "5e5e 5e5e 5e5e 5e5e", "5e5e 5e5e 5e5e 0123"]);
    expect(hashRows(SENT).join("").replaceAll(" ", "")).toBe(SENT.slice(2));
  });

  it("shows the block, its time on Base and on the reader's clock, Basescan and what happens next, and takes the focus", async () => {
    const { included } = setup();
    write("sell it all");
    send();
    await act(async () => included.open());
    const receipt = await screen.findByRole("region", { name: "Brief #7 is on Base" });
    expect(screen.getByRole("heading", { name: "Brief #7 is on Base" })).toHaveFocus();
    expect(receipt).toHaveTextContent("Included in block 62,000,050 as brief #7. It is in the feed below.");

    const groups = receipt.querySelector("[data-hash-groups]")!;
    expect(groups).toHaveAttribute("aria-hidden", "true");
    expect(groups.textContent).toBe(`0x${hashRows(SENT).join("")}`);
    // The one copy a screen reader reads is the full hash.
    expect(within(receipt).getByText(SENT)).toHaveClass("sr-only");

    expect(receipt.querySelector("[data-receipt-block]")).toHaveTextContent("62,000,050");
    await waitFor(() => expect(receipt.querySelector("[data-receipt-base-time]")).toHaveTextContent(baseTime(BLOCK_TIME)));
    expect(baseTime(BLOCK_TIME)).toBe("2026-11-30 04:00:06 UTC");
    expect(receipt.querySelector("[data-receipt-local-time]")).toHaveTextContent(readerTime(BLOCK_TIME));
    expect(receipt.querySelector("[data-receipt-base-time] time")).toHaveAttribute("dateTime", "2026-11-30T04:00:06.000Z");
    expect(within(receipt).getByRole("link", { name: "View the transaction on Basescan" })).toHaveAttribute("href", basescanTx(SENT));

    const next = within(receipt).getAllByRole("listitem").map((li) => li.textContent);
    expect(next).toEqual([...NEXT_STEPS]);
    expect(next[0]).toContain(`every ${FACTS.loopMinutes.value} minutes while the US market is open, every ${DOCS_FACTS.offSessionMinutes.value} minutes outside it`);
    expect(next.at(-1)).toBe("A brief is never a trade. Claude may cite it in an intent, and the vault checks that intent against its mandate like any other.");
    expect(screen.getByLabelText("Your brief")).toHaveValue("");
  });

  it("says the block's time was not read when Base does not answer, and keeps the rest of the receipt", async () => {
    const { included } = setup({ blockTime: "fail" });
    write("sell it all");
    send();
    await act(async () => included.open());
    const receipt = await screen.findByRole("region", { name: "Brief #7 is on Base" });
    await waitFor(() => expect(receipt.querySelector("[data-receipt-base-time]")).toHaveTextContent("Not read: Base did not answer."));
    expect(receipt.querySelector("[data-receipt-local-time]")).toHaveTextContent("Not read: Base did not answer.");
    expect(receipt.querySelector("[data-receipt-block]")).toHaveTextContent("62,000,050");
    expect(within(receipt).getByRole("link", { name: "View the transaction on Basescan" })).toBeInTheDocument();
  });

  it("copies the whole hash, and says so to a screen reader", async () => {
    const copied: string[] = [];
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (t: string) => void copied.push(t) } });
    try {
      const { included } = setup();
      write("sell it all");
      send();
      await act(async () => included.open());
      const receipt = await screen.findByRole("region", { name: "Brief #7 is on Base" });
      const said = receipt.querySelector("[data-hash-copied]")!;
      expect(said).toHaveAttribute("aria-live", "polite");
      expect(said).toHaveTextContent("");
      await act(async () => fireEvent.click(within(receipt).getByRole("button", { name: "Copy hash" })));
      expect(copied).toEqual([SENT]);
      expect(within(receipt).getByRole("button", { name: "Copied" })).toBeInTheDocument();
      expect(said).toHaveTextContent("Transaction hash copied.");
    } finally {
      Reflect.deleteProperty(navigator, "clipboard");
    }
  });
});
