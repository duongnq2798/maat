import { DatabaseSync } from "node:sqlite";
import { encodeFunctionData, parseAbi, toHex, type Address, type Hex } from "viem";
import { DayCounter, type DayCounterNamespace, type SqlLike } from "../src/caps.js";
import {
  BASE_RPC_FALLBACK_URL,
  BASE_RPC_URL,
  ENTRY_POINT_V06,
  ENTRY_POINT_V07,
  MAAT_INBOX,
  SMART_WALLET_FACTORY_V1_1,
  SMART_WALLET_IMPLEMENTATION_V1_1,
} from "../src/config.js";
import { ERC1967_IMPLEMENTATION_SLOT, SMART_WALLET_PROXY_CODE } from "../src/account.js";
import type { Deps, Env } from "../src/handler.js";
import { SMART_WALLET_ABI } from "../src/validate.js";

const INBOX_ABI = parseAbi(["function brief(string text) returns (uint256)"]);

export const SENDER: Address = "0x1111111111111111111111111111111111111111";
export const OTHER: Address = "0x2222222222222222222222222222222222222222";
// A made-up upstream on a reserved test host. The key segment is fake and only has to be long enough to count as one.
export const UPSTREAM = "https://paymaster.example.test/rpc/v1/base/FakeTestOnlyKey0123456789";

/** The ERC-8021 schema-0 suffix of one Builder Code, laid out like web/lib/wallet/suffix.ts. */
export function erc8021Suffix(code: string): Hex {
  const bytes = toHex(code).slice(2);
  return `0x${bytes}${(bytes.length / 2).toString(16).padStart(2, "0")}00${"8021".repeat(8)}`;
}

export const OUR_SUFFIX = erc8021Suffix("bc_w7i5vjdv");
export const WALLET_SUFFIX = erc8021Suffix("bc_coinbase_wallet_app");

export const briefData = (text: string, suffix: Hex | "" = ""): Hex =>
  `${encodeFunctionData({ abi: INBOX_ABI, functionName: "brief", args: [text] })}${suffix.replace(/^0x/, "")}` as Hex;

export const execute = (data: Hex, target: Address = MAAT_INBOX, value = 0n): Hex =>
  encodeFunctionData({ abi: SMART_WALLET_ABI, functionName: "execute", args: [target, value, data] });

export const executeBatch = (calls: { target: Address; value: bigint; data: Hex }[]): Hex =>
  encodeFunctionData({ abi: SMART_WALLET_ABI, functionName: "executeBatch", args: [calls] });

/** A v0.6 UserOperation as a wallet sends it to pm_* methods: hex quantities, initCode empty for a deployed account. */
export function userOpV06(callData: Hex, over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    sender: SENDER,
    nonce: "0x0",
    initCode: "0x",
    callData,
    callGasLimit: "0x0",
    verificationGasLimit: "0x0",
    preVerificationGas: "0x0",
    maxFeePerGas: "0x0",
    maxPriorityFeePerGas: "0x0",
    paymasterAndData: "0x",
    signature: "0x",
    ...over,
  };
}

/** A v0.7 UserOperation: factory and factoryData replace initCode. */
export function userOpV07(callData: Hex, over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    sender: SENDER,
    nonce: "0x0",
    factory: null,
    factoryData: null,
    callData,
    callGasLimit: "0x0",
    verificationGasLimit: "0x0",
    preVerificationGas: "0x0",
    maxFeePerGas: "0x0",
    maxPriorityFeePerGas: "0x0",
    signature: "0x",
    ...over,
  };
}

/** initCode for a first brief that also deploys the account: factory address, then createAccount's calldata. */
export function initCodeFor(factory: Address = SMART_WALLET_FACTORY_V1_1): Hex {
  const data = encodeFunctionData({
    abi: parseAbi(["function createAccount(bytes[] owners, uint256 nonce)"]),
    functionName: "createAccount",
    args: [["0x" + "ab".repeat(64) as Hex], 0n],
  });
  return `${factory}${data.slice(2)}` as Hex;
}

export function rpcBody(
  userOp: Record<string, unknown>,
  { method = "pm_getPaymasterData", entryPoint = ENTRY_POINT_V06 as string, chainId = "0x2105", id = 1 as unknown } = {},
): Record<string, unknown> {
  return { jsonrpc: "2.0", id, method, params: [userOp, entryPoint, chainId, {}] };
}

export const v07Body = (callData: Hex, over: Record<string, unknown> = {}) =>
  rpcBody(userOpV07(callData, over), { entryPoint: ENTRY_POINT_V07 });

/** SQLite in memory behind the slice of SqlStorage that src/caps.ts uses. */
export function memorySql(): SqlLike {
  const db = new DatabaseSync(":memory:");
  return {
    exec(query: string, ...bindings: unknown[]) {
      const statement = db.prepare(query);
      const params = bindings as (string | number)[];
      if (/^\s*select/i.test(query)) {
        const rows = statement.all(...params) as Record<string, unknown>[];
        return { toArray: () => rows };
      }
      statement.run(...params);
      return { toArray: () => [] };
    },
  };
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** One DayCounter per name, as Cloudflare keeps one Durable Object per id. `jitter` delays each call a random 0-5 ms. */
export function fakeNamespace({ jitter = false, broken = false } = {}): DayCounterNamespace & { days: Map<string, DayCounter> } {
  const days = new Map<string, DayCounter>();
  return {
    days,
    idFromName: (name: string) => name,
    get: (id: unknown) => ({
      async fetch(input: Request | string, init?: RequestInit) {
        if (broken) throw new Error("Durable Object unreachable");
        if (jitter) await pause(Math.random() * 5);
        const name = String(id);
        let counter = days.get(name);
        if (counter === undefined) {
          counter = new DayCounter({ storage: { sql: memorySql() } });
          days.set(name, counter);
        }
        return counter.fetch(new Request(input, init));
      },
    }),
  };
}

export interface UpstreamCall {
  url: string;
  body: unknown;
}

/** A stand-in upstream paymaster that records what it was sent and answers with `answer`. */
export function fakeUpstream(answer: (body: Record<string, unknown>) => unknown | Promise<unknown> = defaultAnswer, { jitter = false } = {}) {
  const calls: UpstreamCall[] = [];
  const fetch: Deps["fetch"] = async (url, init) => {
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    calls.push({ url, body });
    if (jitter) await pause(Math.random() * 5);
    const out = await answer(body);
    return new Response(typeof out === "string" ? out : JSON.stringify(out), { status: 200 });
  };
  return { calls, fetch };
}

export function defaultAnswer(body: Record<string, unknown>): unknown {
  const result =
    body.method === "pm_getPaymasterStubData"
      ? { paymasterAndData: "0x" + "cd".repeat(20), isFinal: false }
      : { paymasterAndData: "0x" + "ef".repeat(40) };
  return { jsonrpc: "2.0", id: body.id, result };
}

export interface ChainAccount {
  code: Hex;
  /** The 32-byte word in the ERC-1967 implementation slot. */
  slot: Hex;
}

/** What a Coinbase Smart Wallet looks like on chain: the proxy code, and an implementation in the ERC-1967 slot. */
export const smartWalletAccount = (implementation: Address = SMART_WALLET_IMPLEMENTATION_V1_1): ChainAccount => ({
  code: SMART_WALLET_PROXY_CODE,
  slot: `0x${implementation.slice(2).toLowerCase().padStart(64, "0")}`,
});

/**
 * A stand-in Base RPC that answers eth_getCode and eth_getStorageAt. Every address is a Coinbase Smart Wallet unless
 * `accounts` says otherwise; `down` makes every call fail.
 */
export function fakeChain({ accounts = {} as Record<string, ChainAccount>, down = false } = {}) {
  const calls: { method: string; params: unknown[] }[] = [];
  const fetch: Deps["fetch"] = async (_url, init) => {
    const body = JSON.parse(String(init.body)) as { id: number; method: string; params: unknown[] };
    calls.push({ method: body.method, params: body.params });
    if (down) throw new TypeError("fetch failed");
    const address = String(body.params[0]).toLowerCase();
    const account = accounts[address] ?? smartWalletAccount();
    let result: string;
    if (body.method === "eth_getCode") result = account.code;
    else if (body.method === "eth_getStorageAt" && String(body.params[1]).toLowerCase() === ERC1967_IMPLEMENTATION_SLOT) result = account.slot;
    else if (body.method === "eth_getStorageAt") result = `0x${"0".repeat(64)}`;
    else return new Response(JSON.stringify({ jsonrpc: "2.0", id: body.id, error: { code: -32601, message: "no" } }));
    return new Response(JSON.stringify({ jsonrpc: "2.0", id: body.id, result }));
  };
  return { calls, fetch };
}

export const NOON = Date.UTC(2026, 11, 6, 12, 0, 0);

export function setup({
  env = {} as Partial<Env>,
  now = NOON,
  upstream = fakeUpstream(),
  namespace = fakeNamespace(),
  chain = fakeChain(),
} = {}) {
  const clock = { now };
  const fullEnv: Env = { UPSTREAM_PAYMASTER_URL: UPSTREAM, DAY_COUNTER: namespace, ...env };
  const rpc = new URL(fullEnv.BASE_RPC_URL?.trim() || BASE_RPC_URL).toString();
  const deps: Deps = {
    now: () => clock.now,
    fetch: (url, init) => (url === rpc || url === BASE_RPC_FALLBACK_URL ? chain.fetch(url, init) : upstream.fetch(url, init)),
  };
  return { env: fullEnv, deps, clock, upstream, namespace, chain };
}

export function post(body: unknown): Request {
  return new Request("https://maat-paymaster.example.workers.dev/", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}
