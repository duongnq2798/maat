/**
 * Attacks on the proxy, one per question a reviewer asks: can anyone get a paymaster signature for anything but one
 * MaatInbox.brief(string) call with value 0, get past the caps, read the upstream URL, or make the upstream (or Base's
 * RPC) do work for a request that fails a check?
 */
import { encodeFunctionData, parseAbi, type Address, type Hex } from "viem";
import { describe, expect, it } from "vitest";
import { COINBASE_DELEGATION_CODE } from "../src/account.js";
import { BASE_RPC_URL, ENTRY_POINT_V07, MAAT_INBOX, SMART_WALLET_IMPLEMENTATION_V1, SMART_WALLET_IMPLEMENTATION_V1_1 } from "../src/config.js";
import { handle, UNAVAILABLE } from "../src/handler.js";
import { INVALID_PARAMS } from "../src/validate.js";
import {
  OTHER,
  SENDER,
  UPSTREAM,
  briefData,
  execute,
  executeBatch,
  fakeChain,
  fakeUpstream,
  initCodeFor,
  post,
  rpcBody,
  setup,
  smartWalletAccount,
  userOpV06,
  userOpV07,
} from "./helpers.js";

const TEXT = "Watch NVDA into earnings.";
const brief = (over: Record<string, unknown> = {}, method = "pm_getPaymasterData", id: unknown = 1) =>
  rpcBody(userOpV06(execute(briefData(TEXT)), over), { method, id });

async function call(ctx: ReturnType<typeof setup>, body: unknown) {
  const response = await handle(post(body), ctx.env, ctx.deps);
  return { response, json: (await response.json()) as Record<string, any> };
}

async function status(ctx: ReturnType<typeof setup>, sender: string) {
  const response = await handle(new Request(`https://maat-paymaster.example.workers.dev/?sender=${sender}`), ctx.env, ctx.deps);
  return (await response.json()) as Record<string, any>;
}

// Any contract can implement execute(address,uint256,bytes) and validateUserOp, then do whatever it likes with a
// sponsored call: the callData would look like a brief while the account burns Maat's gas on something else.
const ATTACKER_ACCOUNT = { code: "0x6080604052348015600f57600080fd5b50" as Hex, slot: `0x${"0".repeat(64)}` as Hex };
const ROGUE_IMPLEMENTATION: Address = "0x3333333333333333333333333333333333333333";

describe("a signature for anything but a brief from a Coinbase Smart Wallet", () => {
  it("is refused when the sender is some other contract that only mimics execute()", async () => {
    for (const method of ["pm_getPaymasterData", "pm_getPaymasterStubData"]) {
      const ctx = setup({ chain: fakeChain({ accounts: { [SENDER.toLowerCase()]: ATTACKER_ACCOUNT } }) });
      const { json } = await call(ctx, brief({}, method));
      expect(json.error).toMatchObject({ code: INVALID_PARAMS });
      expect(json.error.message).toMatch(/Only a Coinbase Smart Wallet is sponsored/);
      expect(ctx.upstream.calls).toHaveLength(0);
    }
  });

  it("is refused when a smart wallet was upgraded to an implementation that is not Coinbase's", async () => {
    const ctx = setup({ chain: fakeChain({ accounts: { [SENDER.toLowerCase()]: smartWalletAccount(ROGUE_IMPLEMENTATION) } }) });
    expect((await call(ctx, brief())).json.error.message).toMatch(/Only a Coinbase Smart Wallet is sponsored/);
    expect(ctx.upstream.calls).toHaveLength(0);
  });

  it("is accepted for a Base Account that delegates to Coinbase's EIP7702Proxy and runs Coinbase's implementation", async () => {
    for (const implementation of [SMART_WALLET_IMPLEMENTATION_V1, SMART_WALLET_IMPLEMENTATION_V1_1]) {
      const account = { code: COINBASE_DELEGATION_CODE as Hex, slot: smartWalletAccount(implementation).slot };
      const ctx = setup({ chain: fakeChain({ accounts: { [SENDER.toLowerCase()]: account } }) });
      expect((await call(ctx, brief())).json.result).toBeDefined();
      expect(ctx.upstream.calls).toHaveLength(1);
    }
  });

  it("is refused for a Base Account delegated to Coinbase's EIP7702Proxy but pointed at an implementation that is not Coinbase's", async () => {
    for (const slot of [smartWalletAccount(ROGUE_IMPLEMENTATION).slot, `0x${"0".repeat(64)}` as Hex]) {
      const account = { code: COINBASE_DELEGATION_CODE as Hex, slot };
      const ctx = setup({ chain: fakeChain({ accounts: { [SENDER.toLowerCase()]: account } }) });
      expect((await call(ctx, brief())).json.error.message).toMatch(/Only a Coinbase Smart Wallet is sponsored/);
      expect(ctx.upstream.calls).toHaveLength(0);
    }
  });

  it("is refused for an EIP-7702 account delegated anywhere else and for an address with no code and no factory", async () => {
    const delegated = { code: `0xef0100${"44".repeat(20)}` as Hex, slot: smartWalletAccount().slot };
    const empty = { code: "0x" as Hex, slot: `0x${"0".repeat(64)}` as Hex };
    for (const account of [delegated, empty]) {
      const ctx = setup({ chain: fakeChain({ accounts: { [SENDER.toLowerCase()]: account } }) });
      expect((await call(ctx, brief())).json.error.message).toMatch(/Only a Coinbase Smart Wallet is sponsored/);
      expect(ctx.upstream.calls).toHaveLength(0);
    }
  });

  it("does not spend a cap slot on a refused account", async () => {
    const ctx = setup({ chain: fakeChain({ accounts: { [SENDER.toLowerCase()]: ATTACKER_ACCOUNT } }) });
    for (let i = 0; i < 20; i++) await call(ctx, brief());
    expect([...ctx.namespace.days.keys()]).toEqual([]);
    expect(await status(ctx, SENDER)).toEqual({ ok: true });
  });

  it("reads Base's own RPC when the first RPC fails, and refuses nothing for it", async () => {
    const base = fakeChain();
    const chain = { ...base, fetch: ((url, init) => (url === BASE_RPC_URL ? Promise.reject(new TypeError("fetch failed")) : base.fetch(url, init))) as typeof base.fetch };
    const ctx = setup({ chain });
    expect((await call(ctx, brief())).json.result).toBeDefined();
    expect(ctx.upstream.calls).toHaveLength(1);
  });

  it("fails closed when Base's RPC cannot be read", async () => {
    const ctx = setup({ chain: fakeChain({ down: true }) });
    expect((await call(ctx, brief())).json.error.code).toBe(UNAVAILABLE);
    expect(ctx.upstream.calls).toHaveLength(0);
  });

  it("reads the code and the ERC-1967 slot of the sender, and nothing else", async () => {
    const ctx = setup();
    expect((await call(ctx, brief())).json.result).toBeDefined();
    expect(ctx.chain.calls.map((c) => c.method).sort()).toEqual(["eth_getCode", "eth_getStorageAt"]);
    for (const c of ctx.chain.calls) expect(String(c.params[0]).toLowerCase()).toBe(SENDER.toLowerCase());
  });

  it("skips the read for a first brief, whose account Coinbase's factory deploys in the same operation", async () => {
    const ctx = setup({ chain: fakeChain({ down: true }) });
    const { json } = await call(ctx, brief({ initCode: initCodeFor() }));
    expect(json.result).toBeDefined();
    expect(ctx.chain.calls).toHaveLength(0);
  });

  it("is refused for any other account function, even one that would reach MaatInbox", async () => {
    const ctx = setup();
    const other = parseAbi(["function executeWithoutChainIdValidation(bytes[] calls)", "function upgradeToAndCall(address, bytes)"]);
    const callDatas: Hex[] = [
      encodeFunctionData({ abi: other, functionName: "executeWithoutChainIdValidation", args: [[execute(briefData(TEXT))]] }),
      encodeFunctionData({ abi: other, functionName: "upgradeToAndCall", args: [MAAT_INBOX, briefData(TEXT)] }),
      executeBatch([{ target: MAAT_INBOX, value: 1n, data: briefData(TEXT) }]),
      executeBatch([
        { target: MAAT_INBOX, value: 0n, data: briefData(TEXT) },
        { target: OTHER, value: 0n, data: "0x" },
      ]),
      execute(briefData(TEXT), MAAT_INBOX, 1n),
      execute(`0xa9059cbb${"00".repeat(64)}`, MAAT_INBOX),
    ];
    for (const callData of callDatas) {
      const { json } = await call(ctx, rpcBody(userOpV06(callData)));
      expect(json.error?.code, callData.slice(0, 10)).toBe(INVALID_PARAMS);
    }
    expect(ctx.upstream.calls).toHaveLength(0);
    expect(ctx.chain.calls).toHaveLength(0);
  });
});

describe("what goes upstream", () => {
  it("is rebuilt from the checked fields: no extra keys, and the wallet's context replaced by an empty one", async () => {
    const ctx = setup();
    const body = { ...brief(), extra: "x", params: [userOpV06(execute(briefData(TEXT))), "0x5FF137D4b0FDCD49DcA30c7CF57E578a026d2789", "0x2105", { sponsorshipPolicyId: "someone-elses" }] };
    expect((await call(ctx, body)).json.result).toBeDefined();
    const sent = ctx.upstream.calls[0]!.body as Record<string, unknown>;
    expect(Object.keys(sent).sort()).toEqual(["id", "jsonrpc", "method", "params"]);
    expect((sent.params as unknown[])[3]).toEqual({});
  });

  it("leaves the context out when the wallet sent none", async () => {
    const ctx = setup();
    const body = brief();
    body.params = (body.params as unknown[]).slice(0, 3);
    await call(ctx, body);
    expect((ctx.upstream.calls[0]!.body as { params: unknown[] }).params).toHaveLength(3);
  });

  it("is never sent, and Base's RPC is never read, for a hundred requests that fail a check", async () => {
    const ctx = setup();
    for (let i = 0; i < 100; i++) {
      await call(ctx, rpcBody(userOpV06(execute(briefData(`${TEXT} ${i}`), OTHER))));
      await call(ctx, { ...brief(), method: "eth_sendUserOperation" });
    }
    expect(ctx.upstream.calls).toHaveLength(0);
    expect(ctx.chain.calls).toHaveLength(0);
  });
});

describe("the caps", () => {
  it("count one sender once, whatever the letter case of its address", async () => {
    const ctx = setup();
    const mixed = "0xAbCdEf0123456789aBcDeF0123456789AbCdEf01";
    for (const sender of [mixed, mixed.toLowerCase(), mixed.toUpperCase().replace("0X", "0x")]) {
      expect((await call(ctx, brief({ sender }))).json.result).toBeDefined();
    }
    expect((await call(ctx, brief({ sender: mixed }))).json.error.message).toMatch(/covered this account's 3 briefs/);
  });

  it("count one sender once across EntryPoint v0.6 and v0.7", async () => {
    const ctx = setup();
    await call(ctx, brief());
    await call(ctx, brief());
    await call(ctx, rpcBody(userOpV07(execute(briefData(TEXT))), { entryPoint: ENTRY_POINT_V07 }));
    expect((await call(ctx, brief())).json.error.message).toMatch(/covered this account's 3 briefs/);
  });

  it("are not refilled by a stub call, a refused call or an upstream error between signatures", async () => {
    let refuse = false;
    const ctx = setup({
      upstream: fakeUpstream((body) =>
        refuse ? { jsonrpc: "2.0", id: body.id, error: { code: -32000, message: "no" } } : { jsonrpc: "2.0", id: body.id, result: { paymasterAndData: "0x01" } },
      ),
    });
    for (let i = 0; i < 3; i++) {
      await call(ctx, brief({}, "pm_getPaymasterStubData"));
      expect((await call(ctx, brief())).json.result).toBeDefined();
      refuse = true;
      await call(ctx, brief());
      refuse = false;
    }
    expect((await call(ctx, brief())).json.error.message).toMatch(/covered this account's 3 briefs/);
  });
});

describe("the upstream URL", () => {
  it("is never in the status answer, a refusal or a cap message", async () => {
    const ctx = setup({ env: { PER_SENDER_MAX: "1" } });
    const texts = [
      JSON.stringify(await status(ctx, SENDER)),
      JSON.stringify((await call(ctx, brief())).json),
      JSON.stringify((await call(ctx, brief())).json),
      JSON.stringify((await call(ctx, rpcBody(userOpV06(execute(briefData(TEXT), OTHER))))).json),
    ];
    const host = new URL(UPSTREAM).host;
    for (const text of texts) {
      expect(text).not.toContain(host);
      expect(text).not.toContain("FakeTestOnlyKey");
    }
  });
});
