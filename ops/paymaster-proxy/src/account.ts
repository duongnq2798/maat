/**
 * Is the sender a Coinbase Smart Wallet? The callData checks only say what the account is asked to do. An account's
 * own code decides what it does: any contract can offer execute(address,uint256,bytes) and validateUserOp, then spend
 * the sponsored gas on something else. So an account that already exists must hold the code Coinbase's factories
 * deploy, pointing at one of Coinbase's implementations. An account deployed in the same operation needs no read: the
 * EntryPoint makes the factory create it, and the factory check in validate.ts only allows Coinbase's factories.
 * A Base Account made today is not such a proxy but an EIP-7702 account: an address whose code delegates to Coinbase's
 * EIP7702Proxy, which reads the same ERC-1967 slot from the account's own storage. Both kinds must point at one of
 * Coinbase's implementations.
 */
import type { Deps } from "./handler.js";

/**
 * The runtime code of every Coinbase Smart Wallet: Solady's ERC-1967 proxy, which reads its implementation from the
 * ERC-1967 slot. Read with eth_getCode from a wallet the v1.1 factory deployed (0xe45d6b6c64c83c4f242553984094dce8cd754b16,
 * Base mainnet, 2026-12-05). Both factories' initCodeHash() equals keccak256 of Solady's ERC-1967 init code around this
 * runtime and their implementation(), so wallets from v1 and v1.1 hold the same code.
 */
export const SMART_WALLET_PROXY_CODE =
  "0x363d3d373d3d363d7f360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc545af43d6000803e6038573d6000fd5b3d6000f3";

/**
 * Coinbase's EIP7702Proxy on Base mainnet: a verified contract named EIP7702Proxy
 * (https://basescan.org/address/0x7702cb554e6bfb442cb743a7df23154544a7176c, read 2026-12-05). A Base Account the owner
 * created at keys.coinbase.com on 2026-12-05 (0x79aa653a48c052e565ae5354ffe9bfce9f472dbe) holds exactly the code below,
 * and its ERC-1967 slot points at Coinbase Smart Wallet implementation v1 (eth_getCode and eth_getStorageAt on
 * https://mainnet.base.org, 2026-12-05). The proxy forwards every call to that implementation, so the account runs
 * Coinbase Smart Wallet's own execute() and validateUserOp.
 */
export const COINBASE_EIP7702_PROXY = "0x7702cb554e6bfb442cb743a7df23154544a7176c";

/** EIP-7702 delegation code: 0xef0100 followed by the delegate's address. Only Coinbase's delegate is accepted. */
export const COINBASE_DELEGATION_CODE = `0xef0100${COINBASE_EIP7702_PROXY.slice(2)}`;

/** bytes32(uint256(keccak256("eip1967.proxy.implementation")) - 1) */
export const ERC1967_IMPLEMENTATION_SLOT = "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc";

const RPC_TIMEOUT_MS = 3_000;
const WORD = /^0x[0-9a-f]{64}$/;

export type AccountCheck = "ok" | "other-account" | "unavailable";

async function read(rpcUrl: string, fetch: Deps["fetch"], method: string, params: unknown[]): Promise<string> {
  const response = await fetch(rpcUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    signal: AbortSignal.timeout(RPC_TIMEOUT_MS),
  });
  const answer = (await response.json()) as { result?: unknown };
  if (typeof answer?.result !== "string") throw new Error(`${method} gave no result`);
  return answer.result.toLowerCase();
}

/**
 * Reads the sender's code and ERC-1967 slot at the latest block. `implementations` holds lowercase addresses. Any
 * failure to read is "unavailable", and the caller refuses: the check fails closed.
 */
export async function checkAccount(
  sender: string,
  rpcUrls: readonly string[],
  implementations: ReadonlySet<string>,
  fetch: Deps["fetch"],
): Promise<AccountCheck> {
  let code = "";
  let slot = "";
  let read_ = false;
  // Each RPC in turn, until one answers both reads.
  for (const rpcUrl of rpcUrls) {
    try {
      [code, slot] = await Promise.all([
        read(rpcUrl, fetch, "eth_getCode", [sender, "latest"]),
        read(rpcUrl, fetch, "eth_getStorageAt", [sender, ERC1967_IMPLEMENTATION_SLOT, "latest"]),
      ]);
      read_ = true;
      break;
    } catch {
      // The next RPC, if any.
    }
  }
  if (!read_) return "unavailable";
  if (code !== SMART_WALLET_PROXY_CODE && code !== COINBASE_DELEGATION_CODE) return "other-account";
  if (!WORD.test(slot) || !slot.startsWith("0x000000000000000000000000")) return "other-account";
  return implementations.has(`0x${slot.slice(26)}`) ? "ok" : "other-account";
}
