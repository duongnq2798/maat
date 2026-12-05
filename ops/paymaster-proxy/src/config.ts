import { getAddress, isAddress, type Address } from "viem";

/** MaatInbox on Base mainnet: the only contract this proxy sponsors (deployments/README.md). */
export const MAAT_INBOX: Address = "0x6a3D27f2d8a5BC991Bf4511aAA698A5B2DCDf12a";

/** Base mainnet, as ERC-7677 sends it: a hex chain id. */
export const BASE_CHAIN_ID = "0x2105";

/** MaatInbox.MAX_BYTES: a brief is 1 to 280 bytes. */
export const MAX_TEXT_BYTES = 280;

/**
 * Bytes allowed after the brief's ABI encoding, summed over the inner call and the account's callData. Our ERC-8021
 * Builder Code suffix rides there, and Coinbase Wallet may add the project's own on top of it
 * (https://docs.base.org/specifications/builder-codes/for-app-developers, read 2026-12-05). MaatInbox's ABI decoding
 * ignores them.
 */
export const MAX_TRAILING_BYTES = 128;

/** A request body larger than this is refused before it is parsed. A real UserOperation is a few kilobytes at most. */
export const MAX_BODY_BYTES = 64 * 1024;

/**
 * The ERC-4337 EntryPoints, from the eth-infinitism release notes
 * (https://github.com/eth-infinitism/account-abstraction/releases, read 2026-12-05). Both hold code on Base mainnet
 * (eth_getCode on https://mainnet.base.org, 2026-12-05: 23,689 B and 16,035 B). Coinbase Smart Wallet uses v0.6.
 */
export const ENTRY_POINT_V06: Address = "0x5FF137D4b0FDCD49DcA30c7CF57E578a026d2789";
export const ENTRY_POINT_V07: Address = "0x0000000071727De22E5E9d8BAf0edAc6f37da032";

/**
 * The Coinbase Smart Wallet factories, v1.1 and v1, from https://github.com/coinbase/smart-wallet (README,
 * "Deployments", read 2026-12-05). Both hold code on Base mainnet (eth_getCode, 2026-12-05: 1,810 B and 1,668 B).
 */
export const SMART_WALLET_FACTORY_V1_1: Address = "0xBA5ED110eFDBa3D005bfC882d75358ACBbB85842";
export const SMART_WALLET_FACTORY_V1: Address = "0x0BA5ED0c6AA8c49038F819E587E2633c4A9F428a";

/**
 * The Coinbase Smart Wallet implementations behind those factories: each factory's implementation() (eth_call on
 * https://mainnet.base.org, 2026-12-05). An account that already exists must point at one of them (src/account.ts).
 */
export const SMART_WALLET_IMPLEMENTATION_V1_1: Address = "0x00000110dCdEdC9581cb5eCB8467282f2926534d";
export const SMART_WALLET_IMPLEMENTATION_V1: Address = "0x000100abaad02f1cfC8Bbe32bD5a564817339E72";

/**
 * The Base mainnet RPC read for an existing sender's code: PublicNode's, no key. From a computer on 2026-12-05 it answered
 * eth_blockNumber in 0.5 to 0.85 s, where Base's own public RPC took 1.2 to 2.7 s, near the read's 3 s timeout, and
 * failed the proxy's read from Cloudflare.
 */
export const BASE_RPC_URL = "https://base-rpc.publicnode.com/";

/** Base's own public RPC, no key: read only when the first RPC fails, so one slow RPC never refuses a brief. */
export const BASE_RPC_FALLBACK_URL = "https://mainnet.base.org/";

export const DEFAULT_ENTRY_POINTS: readonly Address[] = [ENTRY_POINT_V06, ENTRY_POINT_V07];
export const DEFAULT_FACTORIES: readonly Address[] = [SMART_WALLET_FACTORY_V1_1, SMART_WALLET_FACTORY_V1];
export const DEFAULT_IMPLEMENTATIONS: readonly Address[] = [SMART_WALLET_IMPLEMENTATION_V1_1, SMART_WALLET_IMPLEMENTATION_V1];

/** Three paymaster signatures per sender a day: one retry after a decline. The agent reads 2 per sender a day. */
export const DEFAULT_PER_SENDER_MAX = 3;
/** Fifteen a day in all, so 5 of the agent's 20 daily reads stay for self-paid briefs even under a flood. */
export const DEFAULT_DAILY_MAX = 15;

/** What the Worker reads from its environment: vars from wrangler.toml, secrets the owner sets, and the binding. */
export interface ProxyEnv {
  /** The upstream ERC-7677 paymaster URL. It holds the client key: a secret only the owner sets. */
  UPSTREAM_PAYMASTER_URL?: string;
  /** "1" refuses every call. Set as a secret so it works without a redeploy. */
  SPONSOR_OFF?: string;
  PER_SENDER_MAX?: string;
  DAILY_MAX?: string;
  /** Comma-separated overrides of the defaults above. */
  ENTRY_POINTS?: string;
  FACTORIES?: string;
  IMPLEMENTATIONS?: string;
  /** An https Base mainnet RPC to read an existing sender's code. Empty means BASE_RPC_URL. */
  BASE_RPC_URL?: string;
}

export interface ProxyConfig {
  upstream: string | null;
  off: boolean;
  perSenderMax: number;
  dailyMax: number;
  /** Lowercase addresses. */
  entryPoints: ReadonlySet<string>;
  /** Lowercase addresses. */
  factories: ReadonlySet<string>;
  /** Lowercase addresses. */
  implementations: ReadonlySet<string>;
  rpc: string;
}

/** Thrown when a var is set but malformed. The proxy then refuses everything rather than guess. */
export class ConfigError extends Error {}

function count(value: string | undefined, fallback: number, name: string): number {
  if (value === undefined || value.trim() === "") return fallback;
  const text = value.trim();
  if (!/^\d{1,4}$/.test(text)) throw new ConfigError(`${name} must be a whole number from 0 to 9999`);
  return Number(text);
}

function addresses(value: string | undefined, fallback: readonly Address[], name: string): ReadonlySet<string> {
  if (value === undefined || value.trim() === "") return new Set(fallback.map((a) => a.toLowerCase()));
  const list = value.split(",").map((part) => part.trim()).filter((part) => part !== "");
  if (list.length === 0) throw new ConfigError(`${name} lists no address`);
  for (const item of list) {
    if (!isAddress(item, { strict: false })) throw new ConfigError(`${name} holds a value that is not an address`);
  }
  return new Set(list.map((item) => getAddress(item).toLowerCase()));
}

function httpsUrl(value: string | undefined, name: string): string | null {
  if (value === undefined || value.trim() === "") return null;
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw new ConfigError(`${name} is not a URL`);
  }
  if (url.protocol !== "https:") throw new ConfigError(`${name} must use https`);
  return url.toString();
}

export function readConfig(env: ProxyEnv): ProxyConfig {
  const off = (env.SPONSOR_OFF ?? "").trim();
  return {
    upstream: httpsUrl(env.UPSTREAM_PAYMASTER_URL, "UPSTREAM_PAYMASTER_URL"),
    // Anything but empty or "0" counts as off: a typo in the kill switch must not leave sponsorship on.
    off: off !== "" && off !== "0",
    perSenderMax: count(env.PER_SENDER_MAX, DEFAULT_PER_SENDER_MAX, "PER_SENDER_MAX"),
    dailyMax: count(env.DAILY_MAX, DEFAULT_DAILY_MAX, "DAILY_MAX"),
    entryPoints: addresses(env.ENTRY_POINTS, DEFAULT_ENTRY_POINTS, "ENTRY_POINTS"),
    factories: addresses(env.FACTORIES, DEFAULT_FACTORIES, "FACTORIES"),
    implementations: addresses(env.IMPLEMENTATIONS, DEFAULT_IMPLEMENTATIONS, "IMPLEMENTATIONS"),
    rpc: httpsUrl(env.BASE_RPC_URL, "BASE_RPC_URL") ?? BASE_RPC_URL,
  };
}
