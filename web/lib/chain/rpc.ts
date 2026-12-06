import { createPublicClient, fallback, http, type Transport } from "viem";
import { base } from "viem/chains";
import type { LedgerClient } from "./load";
import { pageMemo, type RpcMemo } from "./rpc-memo";
import { pacedFetch, pagePace, type Pace } from "./rpc-pace";

/**
 * Keyless Base RPCs the browser can call, in order. base-rpc.publicnode.com answers eth_getLogs over 50,000 blocks
 * with CORS open to any origin; mainnet.base.org caps eth_getLogs at 200 blocks and rate-limits hard, so it is the
 * fallback (both measured 2026-11-20).
 */
export const DEFAULT_RPCS = ["https://base-rpc.publicnode.com", "https://mainnet.base.org"] as const;

/**
 * The RPCs the ledger page tries: NEXT_PUBLIC_BASE_RPC_URL first when it is an https URL, then the defaults. The
 * variable is read literally so Next.js inlines it at build time; anything set there ships to every visitor.
 */
export function rpcUrls(env: { NEXT_PUBLIC_BASE_RPC_URL?: string } = { NEXT_PUBLIC_BASE_RPC_URL: process.env.NEXT_PUBLIC_BASE_RPC_URL }): string[] {
  const custom = env.NEXT_PUBLIC_BASE_RPC_URL?.trim() ?? "";
  const first = isHttps(custom) ? [custom] : [];
  return [...new Set([...first, ...DEFAULT_RPCS])];
}

function isHttps(value: string): boolean {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * RPCs whose eth_getLogs limit is far below the smallest chunk the ledger scans (`MIN_SPAN` in load.ts). They still
 * serve every other read; for logs they are skipped, so a failed chunk reports the error of the RPC that could have
 * served it (a rate limit stays a rate limit) instead of their range limit, which would split the chunk.
 */
const NO_LOG_SCAN: ReadonlySet<string> = new Set(["https://mainnet.base.org"]);

/** True unless `url` is one of the RPCs the ledger never asks for logs (NO_LOG_SCAN). */
export const scansLogs = (url: string): boolean => !NO_LOG_SCAN.has(url);

/**
 * eth_getLogs calls per HTTP request. base-rpc.publicnode.com limits how many requests one browser may send: a first
 * visit to /proof sent it 220 requests, about 170 of them one window of 50,000 blocks each, and the next page opened got
 * HTTP 429 (measured 2026-12-06). It serves the eth_getLogs of one batch one after another, so a batch stays small: on
 * /proof, 4 to a request read everything in 58 requests and about 7.4 s, 8 in 37 requests and about 9.4 s, one in 220
 * requests and 5.7 s (2026-12-06, local production build).
 */
export const LOGS_PER_REQUEST = 4;

/**
 * One RPC, with eth_getLogs calls batched LOGS_PER_REQUEST to a request and every other call batched 50 to one. The
 * two kinds never share a request: viem keeps one batch queue per URL, so the logs go to the same URL with a fragment,
 * which never leaves the browser. The logs' requests go out at `pace` (lib/chain/rpc-pace.ts), which every client of
 * the page shares, so the page never sends the RPC more log reads at once than it serves without HTTP 429.
 */
function logsApart(url: string, pace: Pace, methods?: { exclude: string[] }): Transport {
  const batched = http(url, { batch: { batchSize: 50 }, methods });
  // The pace keeps the time limit, counted from when it sends the request (rpc-pace.ts pacedFetch), so viem keeps none.
  const logs = http(`${url}#logs`, { batch: { batchSize: LOGS_PER_REQUEST }, methods, fetchFn: pacedFetch(pace), timeout: 0 });
  return (config) => {
    const transport = batched(config);
    const forLogs = logs(config);
    return { ...transport, request: ((args, options) => (args.method === "eth_getLogs" ? forLogs : transport).request(args, options)) as typeof transport.request };
  };
}

/**
 * `transport` with every request asked of `memo` first (lib/chain/rpc-memo.ts): an answer that cannot change is read once
 * per page session, and identical requests in flight share one answer.
 */
function remembered(transport: Transport, memo: RpcMemo): Transport {
  return (config) => {
    const inner = transport(config);
    return {
      ...inner,
      request: ((args, options) => memo.request(args, () => inner.request(args, options))) as typeof inner.request,
    };
  };
}

/**
 * How long a call that failed on every RPC waits before its one retry, unless the RPC's Retry-After says otherwise: a
 * quick retry after a rate limit (HTTP 429) only meets it again, and adds to what the RPC counts.
 */
export const RETRY_DELAY_MS = 1_000;

/**
 * A read-only Base client over `urls`, falling back in order, with the eth_getLogs calls batched LOGS_PER_REQUEST to a
 * request and the other JSON-RPC calls batched apart from them. A call that fails on every RPC is retried once, after
 * RETRY_DELAY_MS; the scan retries a failed chunk once more on its own. Every client shares the page session's memo
 * (`memo`), so no read that cannot change is asked twice, and each RPC's eth_getLogs pace (`pace`), so the page's log
 * reads together stay under the rate that RPC serves.
 */
export function createLedgerClient(urls: readonly string[] = rpcUrls(), memo: RpcMemo = pageMemo(), pace: (url: string) => Pace = pagePace): LedgerClient {
  return createPublicClient({
    chain: base,
    transport: remembered(
      fallback(
        urls.map((u) => logsApart(u, pace(u), !scansLogs(u) ? { exclude: ["eth_getLogs"] } : undefined)),
        { retryCount: 1, retryDelay: RETRY_DELAY_MS },
      ),
      memo,
    ),
  }) as unknown as LedgerClient;
}
