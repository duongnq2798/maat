import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { encodeAbiParameters, encodeEventTopics, getAddress, keccak256, parseAbi, toBytes, zeroAddress, type Address, type Hash, type Hex } from "viem";
import { describe, expect, it, vi } from "vitest";
import { AskApp } from "@/app/(site)/ask/AskApp";
import { askConfig, type AskConfig } from "@/app/(site)/ask/config";
import { GAS_LINE, GAS_LINE_SPONSORED, SPONSORED_CHIP, SPONSORED_RECEIPT } from "@/content/ask-dare";
import { OWN_FEE, SPONSOR_REFUSED, SPONSOR_SAY } from "@/content/ask-sponsor";
import type { CachedLog } from "@/lib/chain/cache";
import { inboxAbi } from "@/lib/chain/inbox";
import type { LedgerClient } from "@/lib/chain/load";
import { ENTRY_POINTS } from "@/lib/chain/sponsored";
import { docsData } from "@/lib/docs/generated";
import type { InjectedWallet } from "@/lib/wallet/eip6963";
import { decisionLog, fakeLedgerClient, hash32 } from "./helpers/fake-ledger";
import { AGENT_TEST_CODE, erc8021Suffix, executeCalldata } from "./helpers/maat-v1";

// The page's send with Maat's paymaster set and not set (gasless plan PR-3). Set, a wallet that says it can use a
// paymaster on Base, while the proxy has room, sends with paymasterService; anything else sends as today. Not set, the
// page asks no wallet for its capabilities and never calls a proxy.

const VAULT: Address = "0x00000000000000000000000000000000000Aa001";
const INBOX: Address = "0x00000000000000000000000000000000000B0001";
const OWNER: Address = "0x00000000000000000000000000000000000000A1";
const SENDER: Address = "0x00000000000000000000000000000000000A11cE";
const PAYMASTER: Address = getAddress("0x00000000000000000000000000000000000fee01");
const DEPLOY = 2_000_000n;
const SENT: Hash = `0x${"5e".repeat(32)}`;
const PROXY = "https://maat-paymaster.example.workers.dev";
const SUPPORTED = { "0x2105": { paymasterService: { supported: true } } };
/** A wallet's answers to wallet_sendCalls and its status: included, successful, as SENT. */
const CALLS = {
  wallet_sendCalls: { id: "0xbundle" },
  wallet_getCallsStatus: {
    version: "2.0.0",
    id: "0xbundle",
    chainId: "0x2105",
    atomic: true,
    status: 200,
    receipts: [{ blockHash: hash32(77), blockNumber: "0x10", gasUsed: "0x5208", logs: [], status: "0x1", transactionHash: SENT }],
  },
};

const entryPointAbi = parseAbi([
  "event UserOperationEvent(bytes32 indexed userOpHash, address indexed sender, address indexed paymaster, uint256 nonce, bool success, uint256 actualGasCost, uint256 actualGasUsed)",
]);

function briefLog(id: number, from: Address, text: string, block: bigint): CachedLog {
  const topics = encodeEventTopics({ abi: inboxAbi, eventName: "Brief", args: { id: BigInt(id), from } }) as Hex[];
  return { blockNumber: block.toString(), logIndex: 0, transactionHash: hash32(9000 + id), topics, data: encodeAbiParameters([{ type: "string" }], [text]) };
}

/** The EntryPoint's UserOperationEvent for `sender`, as a bundle's receipt carries it. */
function userOpLog(sender: Address, paymaster: Address) {
  const topics = encodeEventTopics({ abi: entryPointAbi, eventName: "UserOperationEvent", args: { userOpHash: hash32(1234), sender, paymaster } }) as Hex[];
  return { address: ENTRY_POINTS[0]!, topics, data: encodeAbiParameters([{ type: "uint256" }, { type: "bool" }, { type: "uint256" }, { type: "uint256" }], [0n, true, 1n, 1n]) };
}

type Answers = Record<string, unknown>;

/**
 * /ask, open, on a fake Base, with a browser wallet ("Fake Wallet", which answers `injected`) and Base Account (which
 * answers `baseAccount`); every request either gets is in `requests`, and every call to the proxy in `fetches`. The
 * sent transaction's receipt holds the new brief's Brief log, and a UserOperationEvent paid by `paidBy` when set.
 * Brief #1, already in the feed, was paid for by a paymaster.
 */
function setup(
  opts: {
    paymaster?: string | null;
    injected?: Answers;
    baseAccount?: Answers;
    status?: unknown;
    paidBy?: Address | null;
    holdSend?: Promise<void>;
  } = {},
) {
  const ownerInput = `${executeCalldata({ rationaleHash: keccak256(toBytes("first")) })}${erc8021Suffix([AGENT_TEST_CODE]).slice(2)}` as Hex;
  const first = briefLog(1, SENDER, "an earlier brief", DEPLOY + 9n);
  const logs: CachedLog[] = [decisionLog(1, DEPLOY + 5n), first];
  const fake = fakeLedgerClient({ head: DEPLOY + 100n, deployTx: { hash: hash32(4242), block: DEPLOY }, logs, txs: { [hash32(1)]: { from: OWNER, to: VAULT, input: ownerInput } } });
  const requests: { method: string; params?: unknown }[] = [];
  const receiptReads: Hash[] = [];
  let added = false;
  const client = {
    ...fake,
    readContract: async ({ functionName }: { functionName: string }) => {
      if (functionName === "owner") return OWNER;
      throw new Error(`unexpected readContract ${functionName}`);
    },
    getTransactionReceipt: async ({ hash }: { hash: Hash }) => {
      receiptReads.push(hash);
      if (hash === SENT) {
        const log = briefLog(2, SENDER, "the new brief", DEPLOY + 50n);
        if (!added) logs.push(log);
        added = true;
        const brief = { address: INBOX, topics: log.topics, data: log.data };
        return { blockNumber: DEPLOY + 50n, status: "success", logs: opts.paidBy === undefined ? [brief] : [userOpLog(SENDER, opts.paidBy ?? zeroAddress), brief] };
      }
      if (hash === first.transactionHash) return { blockNumber: DEPLOY + 9n, status: "success", logs: [userOpLog(SENDER, PAYMASTER), { address: INBOX, topics: first.topics, data: first.data }] };
      return fake.getTransactionReceipt({ hash });
    },
    getTransaction: async ({ hash }: { hash: Hash }) => (hash === SENT ? { hash, from: SENDER, to: INBOX, input: "0x" } : fake.getTransaction({ hash })),
  } as unknown as LedgerClient;
  const answer = (answers: Answers) => async ({ method, params }: { method: string; params?: unknown }) => {
    requests.push({ method, params });
    if (method === "wallet_sendCalls" && opts.holdSend) await opts.holdSend;
    if (!(method in answers)) throw Object.assign(new Error(`${method} unsupported`), { code: 4200 });
    const a = answers[method];
    if (a instanceof Error) throw a;
    return a;
  };
  const wallet: InjectedWallet = {
    info: { uuid: "fake-1", name: "Fake Wallet", icon: "", rdns: "test.fake" },
    provider: { request: answer({ eth_requestAccounts: [SENDER], eth_chainId: "0x2105", eth_sendTransaction: SENT, ...opts.injected }) },
  };
  const fetches: string[] = [];
  const sponsorFetch = vi.fn(async (url: string) => {
    fetches.push(url);
    return Response.json(opts.status ?? { ok: true });
  }) as unknown as typeof fetch;
  const initial: AskConfig = { ...askConfig([], true, opts.paymaster ?? null), vault: VAULT, deployTx: hash32(4242), inbox: { inbox: INBOX, deployTx: hash32(4242) }, deployments: [] };
  render(
    <AskApp
      initial={initial}
      deps={{
        client,
        fetchConfig: () => new Promise(() => {}),
        team: async () => ({ members: new Set<string>(), complete: true }),
        watch: (onChange) => {
          onChange([wallet]);
          return () => {};
        },
        baseAccount: async () => ({ request: answer({ eth_requestAccounts: [SENDER], ...CALLS, ...opts.baseAccount }) }),
        sponsorFetch,
      }}
    />,
  );
  return { requests, fetches, receiptReads };
}

const methods = (requests: { method: string }[]) => requests.map((r) => r.method);
const write = (text: string) => fireEvent.change(screen.getByLabelText("Your brief"), { target: { value: text } });
const codeRead = () => waitFor(() => expect(document.querySelector(`[data-builder-code="${AGENT_TEST_CODE}"]`)).not.toBeNull());
const send = (name: "Fake Wallet" | "Base Account") => fireEvent.click(screen.getByRole("button", { name: `Send with ${name}` }));
const included = () => screen.findByText(/^Included in block 2,000,050 as brief #2\./, undefined, { timeout: 4000 });
const sendCallsCaps = (requests: { method: string; params?: unknown }[]) =>
  requests.filter((r) => r.method === "wallet_sendCalls").map((r) => JSON.parse(JSON.stringify((r.params as [{ capabilities?: unknown }])[0].capabilities ?? null)));
/** The send's one status line, as a reader sees and hears it (the places held under it are inert and hidden). */
const statusLine = () => within(screen.getByRole("region", { name: "Send a brief" })).getByRole("status").textContent ?? "";

describe("with no paymaster set (ASK_PAYMASTER null, as the kill switch sets it), the page's wallet calls are today's", () => {
  it("is what askConfig gives the page once the kill switch sets null", () => {
    expect(askConfig(docsData.deployments, true, null).paymaster).toBeNull();
  });

  it("an injected wallet: account, chain check, eth_sendTransaction; no capabilities, no proxy", async () => {
    const { requests, fetches } = setup();
    await codeRead();
    write("sell it all");
    send("Fake Wallet");
    await included();
    // The chain check, then viem's own, then the send: test/ask-send-unchanged.test.ts holds their bytes.
    expect(methods(requests)).toEqual(["eth_requestAccounts", "eth_chainId", "eth_chainId", "eth_sendTransaction"]);
    expect(fetches).toEqual([]);
    expect(document.querySelector("[data-receipt-sponsored]")).toBeNull();
  });

  it("Base Account: account, wallet_sendCalls with only the dataSuffix capability, its status; no capabilities, no proxy", async () => {
    const { requests, fetches } = setup();
    await codeRead();
    write("sell it all");
    send("Base Account");
    await included();
    expect(methods(requests).filter((m) => m !== "wallet_getCallsStatus")).toEqual(["eth_requestAccounts", "wallet_sendCalls"]);
    expect(sendCallsCaps(requests)).toEqual([{ dataSuffix: { value: erc8021Suffix([AGENT_TEST_CODE]), optional: true } }]);
    expect(fetches).toEqual([]);
  });

  it("shows today's gas line, never reads a feed brief's receipt for a paymaster, and draws no chip", async () => {
    const { receiptReads } = setup();
    expect(document.querySelector("[data-ask-gas]")).toHaveTextContent(GAS_LINE);
    await screen.findByText("an earlier brief");
    await act(async () => new Promise((r) => setTimeout(r, 50)));
    expect(receiptReads).not.toContain(hash32(9001));
    expect(document.querySelector("[data-sponsored]")).toBeNull();
  });
});

describe("with a paymaster set", () => {
  it("says on the first screen who pays the fee, and the caps", () => {
    setup({ paymaster: PROXY });
    expect(document.querySelector("[data-ask-gas]")).toHaveTextContent(GAS_LINE_SPONSORED);
  });

  it("sends a Base Account brief with paymasterService once the wallet supports it and the proxy has room, and the receipt says Maat's paymaster paid", async () => {
    const { requests, fetches } = setup({ paymaster: PROXY, baseAccount: { wallet_getCapabilities: SUPPORTED }, paidBy: PAYMASTER });
    await codeRead();
    write("sell it all");
    send("Base Account");
    await included();
    expect(methods(requests).filter((m) => m !== "wallet_getCallsStatus")).toEqual(["eth_requestAccounts", "wallet_getCapabilities", "wallet_sendCalls"]);
    expect(requests.find((r) => r.method === "wallet_getCapabilities")!.params).toEqual([SENDER, ["0x2105"]]);
    expect(fetches).toEqual([`${PROXY}/?sender=${SENDER}`]);
    expect(sendCallsCaps(requests)).toEqual([{ dataSuffix: { value: erc8021Suffix([AGENT_TEST_CODE]), optional: true }, paymasterService: { url: PROXY } }]);
    expect(await screen.findByText(SPONSORED_RECEIPT)).toHaveAttribute("data-receipt-sponsored", "");
  });

  it("says in the status line that Maat's paymaster pays, while the wallet has the brief", async () => {
    let release = () => {};
    const holdSend = new Promise<void>((r) => (release = r));
    setup({ paymaster: PROXY, baseAccount: { wallet_getCapabilities: SUPPORTED }, paidBy: PAYMASTER, holdSend });
    await codeRead();
    write("sell it all");
    send("Base Account");
    await waitFor(() => expect(statusLine()).toContain(SPONSOR_SAY.sponsored("Base Account")));
    await act(async () => release());
    await included();
  });

  it("keeps the receipt line off when Base's receipt shows the account paid its own fee", async () => {
    setup({ paymaster: PROXY, baseAccount: { wallet_getCapabilities: SUPPORTED }, paidBy: null });
    await codeRead();
    write("sell it all");
    send("Base Account");
    await included();
    await screen.findByRole("dialog");
    expect(document.querySelector("[data-receipt-sponsored]")).toBeNull();
  });

  it("sends a Base Account that does not support a paymaster as today, and never calls the proxy", async () => {
    const { requests, fetches } = setup({ paymaster: PROXY, baseAccount: { wallet_getCapabilities: { "0x2105": { paymasterService: { supported: false } } } } });
    await codeRead();
    write("sell it all");
    send("Base Account");
    await included();
    expect(sendCallsCaps(requests)).toEqual([{ dataSuffix: { value: erc8021Suffix([AGENT_TEST_CODE]), optional: true } }]);
    expect(fetches).toEqual([]);
  });

  it("sends an injected wallet that cannot use one (4200 on capabilities) with eth_sendTransaction, as today", async () => {
    const { requests, fetches } = setup({ paymaster: PROXY });
    await codeRead();
    write("sell it all");
    send("Fake Wallet");
    await included();
    expect(methods(requests)).toEqual(["eth_requestAccounts", "eth_chainId", "wallet_getCapabilities", "eth_chainId", "eth_sendTransaction"]);
    expect(fetches).toEqual([]);
  });

  it("switches an injected wallet that reports paymasterService (Coinbase Wallet's own browser, say) to wallet_sendCalls with the paymaster", async () => {
    // The browser wallet answers wallet_sendCalls and its status as Base Account does.
    const { requests } = setup({ paymaster: PROXY, injected: { ...CALLS, wallet_getCapabilities: { "0x0": { paymasterService: { supported: true } } } }, paidBy: PAYMASTER });
    await codeRead();
    write("sell it all");
    send("Fake Wallet");
    await included();
    expect(await screen.findByText(SPONSORED_RECEIPT)).toBeInTheDocument();
    expect(methods(requests).slice(0, 4)).toEqual(["eth_requestAccounts", "eth_chainId", "wallet_getCapabilities", "wallet_sendCalls"]);
    expect(methods(requests)).not.toContain("eth_sendTransaction");
    expect(sendCallsCaps(requests)[0]).toMatchObject({ paymasterService: { url: PROXY } });
  });

  it("keeps a browser wallet that reports paymasterService on wallet_sendCalls, without the paymaster, when the proxy has no room", async () => {
    const { requests } = setup({ paymaster: PROXY, injected: { ...CALLS, wallet_getCapabilities: SUPPORTED }, status: { ok: false, reason: "day-cap" } });
    await codeRead();
    write("sell it all");
    send("Fake Wallet");
    await included();
    expect(methods(requests)).not.toContain("eth_sendTransaction");
    expect(sendCallsCaps(requests)).toEqual([{ dataSuffix: { value: erc8021Suffix([AGENT_TEST_CODE]), optional: true } }]);
    expect(document.querySelector("[data-receipt-sponsored]")).toBeNull();
  });

  it("sends unsponsored, and says why, when the proxy says this account's day is used up", async () => {
    let release = () => {};
    const holdSend = new Promise<void>((r) => (release = r));
    const { requests } = setup({ paymaster: PROXY, baseAccount: { wallet_getCapabilities: SUPPORTED }, status: { ok: false, reason: "sender-cap" }, holdSend });
    await codeRead();
    write("sell it all");
    send("Base Account");
    await waitFor(() => expect(statusLine()).toContain(SPONSOR_SAY.ownFee("Base Account", "sender-cap")));
    expect(statusLine()).toContain(OWN_FEE["sender-cap"]);
    await act(async () => release());
    await included();
    expect(sendCallsCaps(requests)).toEqual([{ dataSuffix: { value: erc8021Suffix([AGENT_TEST_CODE]), optional: true } }]);
  });

  for (const code of [4100, 4200, 4300, 5700]) {
    it(`says the paymaster could not cover it on ${code}, asks nothing more, and the next click sends unsponsored`, async () => {
      const refused = Object.assign(new Error("paymaster refused"), { code });
      const { requests, fetches } = setup({ paymaster: PROXY, baseAccount: { wallet_getCapabilities: SUPPORTED, wallet_sendCalls: refused } });
      await codeRead();
      write("sell it all");
      send("Base Account");
      await waitFor(() => expect(statusLine()).toBe(SPONSOR_REFUSED));
      expect(methods(requests)).toEqual(["eth_requestAccounts", "wallet_getCapabilities", "wallet_sendCalls"]);
      expect(fetches).toHaveLength(1);
      send("Base Account");
      await waitFor(() => expect(methods(requests).filter((m) => m === "wallet_sendCalls")).toHaveLength(2));
      // The second click asks the wallet for nothing but the account and the send, with no paymasterService.
      expect(methods(requests).slice(3, 5)).toEqual(["eth_requestAccounts", "wallet_sendCalls"]);
      expect(sendCallsCaps(requests)[1]).toEqual({ dataSuffix: { value: erc8021Suffix([AGENT_TEST_CODE]), optional: true } });
      expect(fetches).toHaveLength(1);
    });
  }

  it("treats the proxy's own refusal, under a JSON-RPC code, as a refusal: one sentence, and the next click sends unsponsored", async () => {
    const capped = Object.assign(new Error("Maat's paymaster has covered today's 15 briefs (UTC). Send again to pay the fee from your own wallet."), { code: -32602 });
    const { requests, fetches } = setup({ paymaster: PROXY, baseAccount: { wallet_getCapabilities: SUPPORTED, wallet_sendCalls: capped } });
    await codeRead();
    write("sell it all");
    send("Base Account");
    await waitFor(() => expect(statusLine()).toBe(SPONSOR_REFUSED));
    expect(methods(requests).filter((m) => m === "wallet_sendCalls")).toHaveLength(1);
    send("Base Account");
    await waitFor(() => expect(methods(requests).filter((m) => m === "wallet_sendCalls")).toHaveLength(2));
    expect(sendCallsCaps(requests)[1]).toEqual({ dataSuffix: { value: erc8021Suffix([AGENT_TEST_CODE]), optional: true } });
    expect(fetches).toHaveLength(1);
  });

  it("treats a decline (4001) as a decline: no paymaster sentence, no retry", async () => {
    const declined = Object.assign(new Error("User rejected"), { code: 4001 });
    const { requests } = setup({ paymaster: PROXY, baseAccount: { wallet_getCapabilities: SUPPORTED, wallet_sendCalls: declined } });
    await codeRead();
    write("sell it all");
    send("Base Account");
    await waitFor(() => expect(statusLine()).toBe("You declined the request in your wallet."));
    await act(async () => new Promise((r) => setTimeout(r, 50)));
    expect(methods(requests).filter((m) => m === "wallet_sendCalls")).toHaveLength(1);
  });

  it(`marks a feed brief whose receipt shows a paymaster "${SPONSORED_CHIP}"`, async () => {
    const { receiptReads } = setup({ paymaster: PROXY });
    const chip = await screen.findByText(SPONSORED_CHIP, undefined, { timeout: 4000 });
    expect(chip).toHaveAttribute("data-sponsored", "");
    expect(chip.closest("[data-brief-id]")).toHaveAttribute("data-brief-id", "1");
    expect(receiptReads).toContain(hash32(9001));
  });
});
