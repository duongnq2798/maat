import {
  decodeAbiParameters,
  decodeFunctionData,
  encodeAbiParameters,
  encodeFunctionData,
  getAddress,
  isAddress,
  parseAbi,
  toFunctionSelector,
  type Hex,
} from "viem";
import { BASE_CHAIN_ID, MAAT_INBOX, MAX_TEXT_BYTES, MAX_TRAILING_BYTES, type ProxyConfig } from "./config.js";

/** The two ERC-7677 methods (https://eips.ethereum.org/EIPS/eip-7677). Nothing else is ever forwarded. */
export const METHODS = ["pm_getPaymasterStubData", "pm_getPaymasterData"] as const;
export type Method = (typeof METHODS)[number];

/** Coinbase Smart Wallet's two call entry points (coinbase/smart-wallet, src/CoinbaseSmartWallet.sol). */
export const SMART_WALLET_ABI = parseAbi([
  "function execute(address target, uint256 value, bytes data)",
  "struct Call { address target; uint256 value; bytes data; }",
  "function executeBatch(Call[] calls)",
]);

/** MaatInbox.brief(string). The selector is computed, not typed in. */
export const BRIEF_SELECTOR = toFunctionSelector("brief(string)");
// string and bytes share one ABI encoding; reading the argument as bytes counts what the contract counts, with no
// UTF-8 decoding in between (MaatInbox checks the length only).
const BRIEF_ARGS = [{ type: "bytes" }] as const;

const INBOX = MAAT_INBOX.toLowerCase();
const HEX = /^0x(?:[0-9a-fA-F]{2})*$/;

export type JsonRpcId = string | number | null;

export interface Accepted {
  ok: true;
  id: JsonRpcId;
  method: Method;
  /** The UserOperation's sender, lowercase. */
  sender: string;
  /** True when a Coinbase Smart Wallet factory deploys the account in this operation. */
  deploys: boolean;
  /**
   * What goes upstream, rebuilt from the checked fields only: no other top-level key, and the wallet's context, if
   * any, replaced by an empty one. The app never sets a context, so none from a caller can steer the upstream.
   */
  request: Record<string, unknown>;
}

export interface Refused {
  ok: false;
  id: JsonRpcId;
  code: number;
  message: string;
}

/** Invalid JSON-RPC request (JSON-RPC 2.0, section 5.1). */
export const INVALID_REQUEST = -32600;
/** Every check below that fails: one code, a plain reason. */
export const INVALID_PARAMS = -32602;

const refuse = (id: JsonRpcId, message: string, code = INVALID_PARAMS): Refused => ({ ok: false, id, code, message });

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function rpcId(value: unknown): JsonRpcId {
  return typeof value === "string" || typeof value === "number" || value === null ? value : null;
}

const byteLength = (hex: string) => (hex.length - 2) / 2;

/** An empty factory: absent, null, "0x" or the zero address. */
function emptyHex(value: unknown): boolean {
  return value === undefined || value === null || value === "0x" || value === "0x0000000000000000000000000000000000000000";
}

/**
 * Where the account comes from: null for an account that already exists, else the factory that deploys it. v0.6 sends
 * `initCode` (factory address, then its calldata); v0.7 sends `factory` and `factoryData`.
 */
function factoryOf(userOp: Record<string, unknown>): { factory: string | null } | { error: string } {
  const { initCode, factory } = userOp;
  const hasInit = !emptyHex(initCode);
  const hasFactory = !emptyHex(factory);
  if (hasInit && hasFactory) return { error: "The UserOperation carries both initCode and factory." };
  if (hasInit) {
    if (typeof initCode !== "string" || !HEX.test(initCode) || byteLength(initCode) < 20) {
      return { error: "initCode is not hex that starts with a factory address." };
    }
    return { factory: initCode.slice(0, 42).toLowerCase() };
  }
  if (hasFactory) {
    if (typeof factory !== "string" || !isAddress(factory, { strict: false })) return { error: "factory is not an address." };
    return { factory: factory.toLowerCase() };
  }
  return { factory: null };
}

/** The brief inside the account call: MaatInbox.brief(string), 1-280 bytes, then the trailing bytes it carries. */
function checkBrief(target: string, value: bigint, data: Hex): { trailing: number } | { error: string } {
  if (target.toLowerCase() !== INBOX) return { error: "Only MaatInbox is sponsored: the call goes to another contract." };
  if (value !== 0n) return { error: "A sponsored brief sends no ETH: the call carries a value." };
  const lower = data.toLowerCase();
  if (!lower.startsWith(BRIEF_SELECTOR)) return { error: "Only MaatInbox.brief(string) is sponsored: the call is another function." };
  let text: Hex;
  try {
    [text] = decodeAbiParameters(BRIEF_ARGS, `0x${lower.slice(10)}`);
  } catch {
    return { error: "The brief's text does not decode." };
  }
  const bytes = byteLength(text);
  if (bytes < 1 || bytes > MAX_TEXT_BYTES) return { error: `A brief is 1 to ${MAX_TEXT_BYTES} bytes; this one is ${bytes}.` };
  // The encoding must be the plain one, with anything extra only at the end: no gaps or offsets that hide bytes.
  const canonical = BRIEF_SELECTOR + encodeAbiParameters(BRIEF_ARGS, [text]).slice(2);
  if (!lower.startsWith(canonical)) return { error: "The brief's encoding is not the plain ABI encoding." };
  return { trailing: byteLength(lower) - byteLength(canonical) };
}

/**
 * The account's callData: execute(MaatInbox, 0, brief) or executeBatch with that one call, and at most
 * MAX_TRAILING_BYTES after the encodings. Returns null when it passes, else a plain reason.
 */
export function checkCallData(callData: unknown): string | null {
  if (typeof callData !== "string" || !HEX.test(callData)) return "callData is not hex.";
  const lower = callData.toLowerCase() as Hex;
  let decoded;
  try {
    decoded = decodeFunctionData({ abi: SMART_WALLET_ABI, data: lower });
  } catch {
    return "callData is not a Coinbase Smart Wallet execute or executeBatch call.";
  }
  let call: { target: string; value: bigint; data: Hex };
  if (decoded.functionName === "execute") {
    const [target, value, data] = decoded.args;
    call = { target, value, data };
  } else {
    const [calls] = decoded.args;
    if (calls.length !== 1) return `executeBatch must carry exactly one call; this one carries ${calls.length}.`;
    call = calls[0]!;
  }
  const canonical = encodeFunctionData({ abi: SMART_WALLET_ABI, ...decoded } as Parameters<typeof encodeFunctionData>[0]);
  if (!lower.startsWith(canonical.toLowerCase())) return "callData's encoding is not the plain ABI encoding.";
  const brief = checkBrief(call.target, call.value, call.data);
  if ("error" in brief) return brief.error;
  const trailing = brief.trailing + byteLength(lower) - byteLength(canonical);
  if (trailing > MAX_TRAILING_BYTES) return `At most ${MAX_TRAILING_BYTES} bytes may follow the brief; this call has ${trailing}.`;
  return null;
}

/**
 * Checks one parsed JSON-RPC body, in the order of the plan (PLAN.md section 2.1): method, chain, EntryPoint, account
 * deployment, callData. The kill switch and the caps are the caller's.
 */
export function validateRpc(body: unknown, config: Pick<ProxyConfig, "entryPoints" | "factories">): Accepted | Refused {
  if (Array.isArray(body)) return refuse(null, "Batch requests are not accepted: send one request.", INVALID_REQUEST);
  if (!isObject(body)) return refuse(null, "The body is not a JSON-RPC request.", INVALID_REQUEST);
  const id = rpcId(body.id);
  if (body.jsonrpc !== "2.0") return refuse(id, 'jsonrpc must be "2.0".', INVALID_REQUEST);

  // 1. Method.
  const method = body.method;
  if (typeof method !== "string" || !(METHODS as readonly string[]).includes(method)) {
    return refuse(id, "Only pm_getPaymasterStubData and pm_getPaymasterData are served.");
  }
  const params = body.params;
  if (!Array.isArray(params) || params.length < 3 || params.length > 4) {
    return refuse(id, "params must be [userOp, entryPoint, chainId, context?].");
  }
  const [userOp, entryPoint, chainId] = params as unknown[];

  // 2. Chain.
  if (typeof chainId !== "string" || chainId.toLowerCase() !== BASE_CHAIN_ID) {
    return refuse(id, `Only Base mainnet (${BASE_CHAIN_ID}) is sponsored.`);
  }

  // 3. EntryPoint.
  if (typeof entryPoint !== "string" || !isAddress(entryPoint, { strict: false }) || !config.entryPoints.has(entryPoint.toLowerCase())) {
    return refuse(id, "The EntryPoint is not one this proxy serves.");
  }

  if (!isObject(userOp)) return refuse(id, "The UserOperation is not an object.");
  const sender = userOp.sender;
  if (typeof sender !== "string" || !isAddress(sender, { strict: false })) return refuse(id, "The UserOperation's sender is not an address.");

  // 4. Account deployment.
  const deploy = factoryOf(userOp);
  if ("error" in deploy) return refuse(id, deploy.error);
  if (deploy.factory !== null && !config.factories.has(deploy.factory)) {
    return refuse(id, "The account would be deployed by a factory that is not a Coinbase Smart Wallet factory.");
  }

  // 5. callData.
  const reason = checkCallData(userOp.callData);
  if (reason !== null) return refuse(id, reason);

  const forwarded = params.length === 4 && params[3] !== undefined ? [userOp, entryPoint, chainId, {}] : [userOp, entryPoint, chainId];
  return {
    ok: true,
    id,
    method: method as Method,
    sender: getAddress(sender).toLowerCase(),
    deploys: deploy.factory !== null,
    request: { jsonrpc: "2.0", id, method, params: forwarded },
  };
}
