import { encodeAbiParameters, encodeEventTopics, getAddress, parseAbi, zeroAddress, type Address, type Hash, type Hex } from "viem";
import { describe, expect, it, vi } from "vitest";
import { ENTRY_POINTS, paymasterOf, SPONSOR_CHECKS, sponsoredBriefs, USER_OPERATION_EVENT } from "@/lib/chain/sponsored";
import type { Brief, ReceiptLog } from "@/lib/chain/inbox";
import type { Eip1193Provider } from "@/lib/wallet/eip6963";
import { sendBriefCalls } from "@/lib/wallet/send";
import { paymasterRefused, REFUSAL_CODES, sponsorPlan, sponsorStatus } from "@/lib/wallet/sponsor";

const ACCOUNT: Address = "0x00000000000000000000000000000000000A11cE";
const OTHER: Address = getAddress("0x00000000000000000000000000000000000b0b00");
const INBOX: Address = "0x00000000000000000000000000000000000B0001";
const PAYMASTER: Address = getAddress("0x00000000000000000000000000000000000fee01");
const PROXY = "https://maat-paymaster.example.workers.dev";

/** IEntryPoint's event, written out from the eth-infinitism interface so the test checks the module's topic0. */
const entryPointAbi = parseAbi([
  "event UserOperationEvent(bytes32 indexed userOpHash, address indexed sender, address indexed paymaster, uint256 nonce, bool success, uint256 actualGasCost, uint256 actualGasUsed)",
]);

/** A UserOperationEvent as an EntryPoint's receipt log carries it. */
function userOpLog(sender: Address, paymaster: Address, address: Address = ENTRY_POINTS[0]!): ReceiptLog {
  const topics = encodeEventTopics({ abi: entryPointAbi, eventName: "UserOperationEvent", args: { userOpHash: `0x${"11".repeat(32)}`, sender, paymaster } }) as Hex[];
  return { address, topics, data: encodeAbiParameters([{ type: "uint256" }, { type: "bool" }, { type: "uint256" }, { type: "uint256" }], [0n, true, 3_300_000_000_000n, 550_000n]) };
}

describe("paymasterOf: who paid a smart account's fee, from the EntryPoint's UserOperationEvent", () => {
  it("computes the event's topic0 from its signature", () => {
    expect(userOpLog(ACCOUNT, PAYMASTER).topics[0]).toBe(USER_OPERATION_EVENT);
  });

  it("gives the paymaster of the sender's user operation on EntryPoint v0.6", () => {
    expect(paymasterOf([userOpLog(ACCOUNT, PAYMASTER)], ACCOUNT)).toBe(PAYMASTER);
  });

  it("reads EntryPoint v0.7 the same way", () => {
    expect(paymasterOf([userOpLog(ACCOUNT, PAYMASTER, ENTRY_POINTS[1])], getAddress(ACCOUNT.toLowerCase()))).toBe(PAYMASTER);
  });

  it("gives null for the zero paymaster: the account paid its own fee", () => {
    expect(paymasterOf([userOpLog(ACCOUNT, zeroAddress)], ACCOUNT)).toBeNull();
  });

  it("gives null for another sender's user operation in the same bundle", () => {
    expect(paymasterOf([userOpLog(OTHER, PAYMASTER)], ACCOUNT)).toBeNull();
    expect(paymasterOf([userOpLog(OTHER, PAYMASTER), userOpLog(ACCOUNT, PAYMASTER)], ACCOUNT)).toBe(PAYMASTER);
  });

  it("gives null for a browser wallet's plain transaction, whose receipt holds only the Brief log", () => {
    expect(paymasterOf([{ address: INBOX, topics: [`0x${"22".repeat(32)}`], data: "0x" }], ACCOUNT)).toBeNull();
    expect(paymasterOf([], ACCOUNT)).toBeNull();
  });

  it("ignores the same event from any address that is not an EntryPoint, so no contract can fake one", () => {
    expect(paymasterOf([userOpLog(ACCOUNT, PAYMASTER, INBOX)], ACCOUNT)).toBeNull();
  });

  it("names the same EntryPoints as the paymaster proxy", () => {
    expect(ENTRY_POINTS).toEqual(["0x5FF137D4b0FDCD49DcA30c7CF57E578a026d2789", "0x0000000071727De22E5E9d8BAf0edAc6f37da032"]);
  });
});

describe("sponsoredBriefs: the feed's briefs whose fee a paymaster paid", () => {
  const brief = (id: number, from: Address, tx: number): Brief => ({ id, from, text: "x", blockNumber: BigInt(id), txHash: `0x${tx.toString(16).padStart(64, "0")}` as Hash, logIndex: 0 });

  it("reads each transaction's receipt once and marks only the briefs a paymaster paid for", async () => {
    const reads: Hash[] = [];
    const logs: Record<string, ReceiptLog[]> = { 1: [userOpLog(ACCOUNT, PAYMASTER)], 2: [], 3: [userOpLog(ACCOUNT, PAYMASTER), userOpLog(OTHER, zeroAddress)] };
    const client = {
      getTransactionReceipt: async ({ hash }: { hash: Hash }) => {
        reads.push(hash);
        const key = String(Number(BigInt(hash)));
        if (key === "4") throw new Error("not found");
        return { logs: logs[key] ?? [] };
      },
    } as never;
    const ids = await sponsoredBriefs(client, [brief(1, ACCOUNT, 1), brief(2, OTHER, 2), brief(3, ACCOUNT, 3), brief(4, OTHER, 3), brief(5, ACCOUNT, 4)]);
    expect([...ids].sort()).toEqual([1, 3]);
    expect(reads).toHaveLength(4);
  });

  it(`checks at most the newest ${SPONSOR_CHECKS} briefs`, async () => {
    const reads: Hash[] = [];
    const client = { getTransactionReceipt: async ({ hash }: { hash: Hash }) => (reads.push(hash), { logs: [userOpLog(ACCOUNT, PAYMASTER)] }) } as never;
    const many = Array.from({ length: SPONSOR_CHECKS + 5 }, (_, i) => brief(i + 1, ACCOUNT, i + 1));
    const ids = await sponsoredBriefs(client, many);
    expect(ids.size).toBe(SPONSOR_CHECKS);
    expect(ids.has(1)).toBe(false);
    expect(ids.has(SPONSOR_CHECKS + 5)).toBe(true);
  });
});

describe("sponsorStatus: the proxy's GET ?sender=", () => {
  const answer = (body: unknown, status = 200) => vi.fn(async () => new Response(typeof body === "string" ? body : JSON.stringify(body), { status })) as unknown as typeof fetch;

  it("asks the proxy about the sender, with no cache, and takes { ok: true }", async () => {
    const f = answer({ ok: true });
    expect(await sponsorStatus(PROXY, ACCOUNT, f)).toEqual({ ok: true });
    expect(vi.mocked(f).mock.calls[0]![0]).toBe(`${PROXY}/?sender=${ACCOUNT}`);
    expect(vi.mocked(f).mock.calls[0]![1]).toMatchObject({ cache: "no-store" });
  });

  it("keeps each reason the proxy gives", async () => {
    for (const reason of ["sender-cap", "day-cap", "off", "unavailable"] as const) expect(await sponsorStatus(PROXY, ACCOUNT, answer({ ok: false, reason }))).toEqual({ ok: false, reason });
  });

  it("says unavailable for an unknown reason, an HTTP error, a body that is not JSON or a failed fetch", async () => {
    const no = { ok: false, reason: "unavailable" };
    expect(await sponsorStatus(PROXY, ACCOUNT, answer({ ok: false, reason: "bad-sender" }))).toEqual(no);
    expect(await sponsorStatus(PROXY, ACCOUNT, answer({ ok: true }, 500))).toEqual(no);
    expect(await sponsorStatus(PROXY, ACCOUNT, answer("<html>"))).toEqual(no);
    expect(await sponsorStatus(PROXY, ACCOUNT, answer({ ok: "yes" }))).toEqual(no);
    expect(await sponsorStatus(PROXY, ACCOUNT, (async () => Promise.reject(new TypeError("Failed to fetch"))) as typeof fetch)).toEqual(no);
  });

  it("gives up after its timeout and says unavailable", async () => {
    vi.useFakeTimers();
    try {
      const hang = ((_: unknown, init?: RequestInit) =>
        new Promise((_, reject) => init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError"))))) as typeof fetch;
      const read = sponsorStatus(PROXY, ACCOUNT, hang, 3000);
      await vi.advanceTimersByTimeAsync(3000);
      expect(await read).toEqual({ ok: false, reason: "unavailable" });
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("sponsorPlan: the wallet first, the proxy only for a wallet that can use a paymaster", () => {
  const wallet = (caps: unknown) => {
    const methods: string[] = [];
    const provider: Eip1193Provider = {
      request: async ({ method }) => {
        methods.push(method);
        if (method === "wallet_getCapabilities") {
          if (caps instanceof Error) throw caps;
          return caps;
        }
        throw Object.assign(new Error(`${method} unsupported`), { code: 4200 });
      },
    };
    return { provider, methods };
  };
  const supported = { "0x2105": { paymasterService: { supported: true } } };

  it("sponsors when the wallet supports a paymaster on Base and the proxy has room", async () => {
    const fetchImpl = vi.fn(async () => Response.json({ ok: true })) as unknown as typeof fetch;
    expect(await sponsorPlan(wallet(supported).provider, ACCOUNT, PROXY, { fetchImpl })).toEqual({ sponsored: true });
  });

  it("does not call the proxy for a wallet that cannot use a paymaster, or that errs", async () => {
    for (const caps of [{}, { "0x2105": { paymasterService: { supported: false } } }, Object.assign(new Error("no"), { code: 4200 })]) {
      const fetchImpl = vi.fn() as unknown as typeof fetch;
      expect(await sponsorPlan(wallet(caps).provider, ACCOUNT, PROXY, { fetchImpl })).toEqual({ sponsored: false, why: "wallet" });
      expect(fetchImpl).not.toHaveBeenCalled();
    }
  });

  it("says why when the proxy has no room", async () => {
    const fetchImpl = vi.fn(async () => Response.json({ ok: false, reason: "sender-cap" })) as unknown as typeof fetch;
    expect(await sponsorPlan(wallet(supported).provider, ACCOUNT, PROXY, { fetchImpl })).toEqual({ sponsored: false, why: "sender-cap" });
  });
});

describe("paymasterRefused: the wallet's codes for a paymaster that did not pay, never a decline", () => {
  it("is true for 4100, 4200, 4300 and 5700, false for 4001 and anything else", () => {
    expect(REFUSAL_CODES).toEqual([4100, 4200, 4300, 5700]);
    for (const code of REFUSAL_CODES) expect(paymasterRefused({ code })).toBe(true);
    expect(paymasterRefused({ code: 4001 })).toBe(false);
    expect(paymasterRefused({ code: -32603 })).toBe(false);
    expect(paymasterRefused(new Error("boom"))).toBe(false);
    expect(paymasterRefused(null)).toBe(false);
  });

  it("is true for the proxy's own refusal under any code, as a wallet passes its message on, and never with a decline", () => {
    // ops/paymaster-proxy answers a cap, the off switch or an upstream refusal with -32602 or -32603 and a message that
    // starts "Maat's paymaster"; a wallet may pass that on under its own code rather than one of REFUSAL_CODES.
    const capped = Object.assign(new Error("Maat's paymaster has covered today's 15 briefs (UTC). Send again to pay the fee from your own wallet."), { code: -32602 });
    expect(paymasterRefused(capped)).toBe(true);
    expect(paymasterRefused({ code: -32603, message: "Internal error", cause: { message: "Maat's paymaster could not cover this brief: budget used up" } })).toBe(true);
    expect(paymasterRefused({ shortMessage: "failed", details: "Maat's paymaster is switched off. Send again to pay the fee from your own wallet." })).toBe(true);
    expect(paymasterRefused({ code: 4001, message: "Maat's paymaster pays the network fee. User rejected." })).toBe(false);
    expect(paymasterRefused({ code: -32603, message: "Internal error" })).toBe(false);
  });

  it("finds the proxy's refusal under viem's wrapping of a real wallet_sendCalls", async () => {
    const provider: Eip1193Provider = {
      request: async () => {
        throw Object.assign(new Error("Maat's paymaster has covered this account's 3 briefs for today (UTC)."), { code: -32602 });
      },
    };
    const e = await sendBriefCalls({ provider, account: ACCOUNT, inbox: INBOX, text: "hi", suffix: null, paymaster: PROXY }).catch((x: unknown) => x);
    expect(paymasterRefused(e)).toBe(true);
  });

  it("finds the wallet's code under viem's wrapping of a real wallet_sendCalls", async () => {
    for (const code of [...REFUSAL_CODES, 4001]) {
      const provider: Eip1193Provider = {
        request: async () => {
          throw Object.assign(new Error("paymaster said no"), { code });
        },
      };
      const sent = sendBriefCalls({ provider, account: ACCOUNT, inbox: INBOX, text: "hi", suffix: null, paymaster: PROXY });
      const e = await sent.catch((x: unknown) => x);
      expect(paymasterRefused(e)).toBe(code !== 4001);
    }
  });
});
