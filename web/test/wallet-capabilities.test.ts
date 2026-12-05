import { numberToHex, type Address } from "viem";
import { BASE_CHAIN_ID } from "@/lib/chain/config";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BASE_HEX, CAPABILITIES_TIMEOUT_MS, paymasterSupported, readCapabilities, supportsPaymaster } from "@/lib/wallet/capabilities";
import type { Eip1193Provider } from "@/lib/wallet/eip6963";

// The paymaster support check (gasless plan §2.3, PR-1): wallet_getCapabilities (EIP-5792) per wallet, read as
// ERC-7677's paymasterService.supported under Base (0x2105) or every chain (0x0). Any error or a 3 s hang means "not
// supported", so the page falls back to today's send.

const ACCOUNT: Address = "0x00000000000000000000000000000000000A11cE";

/** A provider that answers wallet_getCapabilities with `answer` and records every request. */
function wallet(answer: (params: unknown) => unknown) {
  const requests: { method: string; params?: unknown }[] = [];
  const provider: Eip1193Provider = {
    request: async ({ method, params }) => {
      requests.push({ method, params });
      if (method !== "wallet_getCapabilities") throw Object.assign(new Error(`${method} is not supported`), { code: 4200 });
      return answer(params);
    },
  };
  return { provider, requests };
}

const rpcError = (code: number, message: string) => Object.assign(new Error(message), { code });

afterEach(() => {
  vi.useRealTimers();
});

describe("paymasterSupported: the capability parse", () => {
  it("keys Base as wallet_getCapabilities does, the hex of BASE_CHAIN_ID", () => {
    expect(BASE_HEX).toBe(numberToHex(BASE_CHAIN_ID));
  });

  it("is true when Base (0x2105) reports paymasterService.supported", () => {
    expect(paymasterSupported({ "0x2105": { paymasterService: { supported: true } } })).toBe(true);
  });

  it("is true when every chain (0x0) reports it", () => {
    expect(paymasterSupported({ "0x0": { paymasterService: { supported: true } }, "0x1": {} })).toBe(true);
  });

  it("is false when Base is missing: an unsupported chain is omitted, not an error (EIP-5792)", () => {
    expect(paymasterSupported({ "0x1": { paymasterService: { supported: true } } })).toBe(false);
    expect(paymasterSupported({})).toBe(false);
  });

  it("is false when the wallet says supported: false, or anything but the boolean true", () => {
    expect(paymasterSupported({ "0x2105": { paymasterService: { supported: false } } })).toBe(false);
    expect(paymasterSupported({ "0x2105": { paymasterService: { supported: "true" } } })).toBe(false);
    expect(paymasterSupported({ "0x2105": { paymasterService: true } })).toBe(false);
    expect(paymasterSupported({ "0x2105": { atomic: { status: "supported" } } })).toBe(false);
  });

  it("is false for an answer that is not an object", () => {
    for (const answer of [null, undefined, "0x2105", 42, [], true]) expect(paymasterSupported(answer)).toBe(false);
  });
});

describe("readCapabilities: what the wallet answers, raw, for the readout", () => {
  it("asks for the account's capabilities on Base only, and keeps the raw answer", async () => {
    const raw = { "0x2105": { paymasterService: { supported: true }, atomic: { status: "supported" } } };
    const { provider, requests } = wallet(() => raw);
    expect(await readCapabilities(provider, ACCOUNT)).toEqual({ ok: true, raw, paymaster: true });
    expect(requests).toEqual([{ method: "wallet_getCapabilities", params: [ACCOUNT, ["0x2105"]] }]);
  });

  it("keeps the code and message of a 4100 (account not connected)", async () => {
    const { provider } = wallet(() => Promise.reject(rpcError(4100, "Unauthorized")));
    expect(await readCapabilities(provider, ACCOUNT)).toEqual({ ok: false, code: 4100, message: "Unauthorized", timedOut: false });
  });

  it("keeps the code and message of a 4200 (method not supported)", async () => {
    const { provider } = wallet(() => Promise.reject(rpcError(4200, "The method wallet_getCapabilities is not supported")));
    expect(await readCapabilities(provider, ACCOUNT)).toEqual({
      ok: false,
      code: 4200,
      message: "The method wallet_getCapabilities is not supported",
      timedOut: false,
    });
  });

  it("gives up after 3 s when the wallet never answers", async () => {
    vi.useFakeTimers();
    const { provider } = wallet(() => new Promise(() => {}));
    const read = readCapabilities(provider, ACCOUNT);
    await vi.advanceTimersByTimeAsync(CAPABILITIES_TIMEOUT_MS - 1);
    let settled = false;
    void read.then(() => (settled = true));
    await Promise.resolve();
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await read).toEqual({ ok: false, message: "The wallet did not answer within 3 s.", timedOut: true });
    expect(CAPABILITIES_TIMEOUT_MS).toBe(3000);
  });

  it("survives a provider whose request throws synchronously", async () => {
    const provider: Eip1193Provider = {
      request: () => {
        throw new Error("boom");
      },
    };
    expect(await readCapabilities(provider, ACCOUNT)).toEqual({ ok: false, message: "boom", timedOut: false });
  });
});

describe("supportsPaymaster: the yes or no a send path asks", () => {
  it("is true only when Base or every chain reports support", async () => {
    expect(await supportsPaymaster(wallet(() => ({ "0x2105": { paymasterService: { supported: true } } })).provider, ACCOUNT)).toBe(true);
    expect(await supportsPaymaster(wallet(() => ({ "0x0": { paymasterService: { supported: true } } })).provider, ACCOUNT)).toBe(true);
    expect(await supportsPaymaster(wallet(() => ({ "0x1": { paymasterService: { supported: true } } })).provider, ACCOUNT)).toBe(false);
  });

  it("is false on 4100 and 4200, never a throw", async () => {
    expect(await supportsPaymaster(wallet(() => Promise.reject(rpcError(4100, "Unauthorized"))).provider, ACCOUNT)).toBe(false);
    expect(await supportsPaymaster(wallet(() => Promise.reject(rpcError(4200, "Unsupported"))).provider, ACCOUNT)).toBe(false);
  });

  it("is false when the wallet hangs past the 3 s timeout", async () => {
    vi.useFakeTimers();
    const answer = supportsPaymaster(wallet(() => new Promise(() => {})).provider, ACCOUNT);
    await vi.advanceTimersByTimeAsync(CAPABILITIES_TIMEOUT_MS);
    expect(await answer).toBe(false);
  });

  it("clears its timer once the wallet answers, so nothing fires later", async () => {
    vi.useFakeTimers();
    await supportsPaymaster(wallet(() => ({})).provider, ACCOUNT);
    expect(vi.getTimerCount()).toBe(0);
  });
});
