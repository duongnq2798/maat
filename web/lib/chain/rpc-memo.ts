import { CACHE_SAFETY_BLOCKS } from "./cache";
import { LOG_CHUNK } from "./scan";

/**
 * What a page session remembers of the public RPCs' answers, so the same read is not asked twice: by two parts of one
 * page (on /proof, the team trace and the ledger both read the vault's logs), by two pages opened one after the other
 * (/proof, then /ask), or by a retry. It keeps only answers that cannot change: logs of blocks at least
 * CACHE_SAFETY_BLOCKS below the newest head this session has seen, which is the margin the ledger's own browser cache
 * keeps for a reorg, and a mined transaction, its receipt or a block in those blocks. Anything newer is only shared
 * while one identical request is in flight. A failed request is never kept, so a retry asks the RPC again.
 *
 * Logs of a window that ends at a whole multiple of LOG_CHUNK blocks, the windows every scan asks for again (scan.ts
 * planChunks), are also kept in localStorage, as the ledger's own cache is (cache.ts), so a reload, the next page or
 * another tab of the same browser starts from them: base-rpc.publicnode.com counts every eth_getLogs call against one
 * budget per IP address (rpc-pace.ts), and a window read once never has to be read again. The newest window, which
 * ends at the head, differs at every head and stays in memory, as does the rest, which a client-side navigation keeps.
 * Nothing here decides what a page counts: an answer taken from here is the one the RPC gave for the same request.
 */
export interface RpcMemo {
  /** Answers `args` from memory when it can, else through `send`, remembering the answer when it cannot change. */
  request(args: { method: string; params?: unknown }, send: () => Promise<unknown>): Promise<unknown>;
}

/**
 * The localStorage key of the kept logs, a map from request key to the RPC's raw logs. v1 was the same map in
 * sessionStorage, with windows of any end.
 */
export const MEMO_STORAGE_KEY = "maat:rpc-logs:v2";
/**
 * Above this many characters the kept logs are cut to the windows this page session asked for; if still above, they
 * are not written (they stay in memory).
 */
const MAX_STORED_CHARS = 2_000_000;

const HEX_NUMBER = /^0x[0-9a-fA-F]+$/;
const HASH = /^0x[0-9a-fA-F]{64}$/;

interface Filter {
  address?: unknown;
  topics?: unknown;
  fromBlock?: unknown;
  toBlock?: unknown;
  blockHash?: unknown;
}

const lower = (v: unknown): unknown => (typeof v === "string" ? v.toLowerCase() : Array.isArray(v) ? v.map(lower) : v);
const blockOf = (v: unknown): bigint | null => (typeof v === "string" && HEX_NUMBER.test(v) ? BigInt(v) : null);

/** The window `filter` reads and its key, or null for a request this memo does not keep (a tag such as "latest"). */
function logsKey(filter: Filter): { key: string; to: bigint } | null {
  const from = blockOf(filter.fromBlock);
  const to = blockOf(filter.toBlock);
  if (from === null || to === null || filter.blockHash !== undefined) return null;
  const address = Array.isArray(filter.address) ? [...(lower(filter.address) as string[])].sort() : lower(filter.address ?? null);
  // A trailing null topic matches anything, so `[]`, `[null]` and no topics at all are one filter (viem sends `[]`).
  const topics = Array.isArray(filter.topics) ? [...(lower(filter.topics) as unknown[])] : [];
  while (topics.length > 0 && topics.at(-1) === null) topics.pop();
  return { key: `logs:${JSON.stringify([address, topics, from.toString(), to.toString()])}`, to };
}

function localStore(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

/**
 * A memo over `storage` (the browser's localStorage by default; null keeps everything in memory). `safety` is how many
 * blocks below the newest head seen an answer must be to be kept.
 */
export function createRpcMemo(opts: { storage?: Storage | null; safety?: bigint } = {}): RpcMemo {
  const storage = opts.storage !== undefined ? opts.storage : localStore();
  const safety = opts.safety ?? CACHE_SAFETY_BLOCKS;
  let head = -1n;
  const inflight = new Map<string, Promise<unknown>>();
  const kept = new Map<string, unknown>();
  let stored: Record<string, unknown> | null = null;
  /** The stored windows this page session asked for: what stays when the store grows past MAX_STORED_CHARS. */
  const touched = new Set<string>();
  let writing = false;

  const stable = (block: bigint) => head >= 0n && block <= head - safety;
  const noteHead = (block: bigint | null) => {
    if (block !== null && block > head) head = block;
  };

  const storedLogs = (): Record<string, unknown> => {
    if (stored) return stored;
    stored = {};
    try {
      const raw = storage?.getItem(MEMO_STORAGE_KEY);
      const parsed: unknown = raw ? JSON.parse(raw) : null;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        for (const [k, v] of Object.entries(parsed)) if (k.startsWith("logs:") && Array.isArray(v)) stored[k] = v;
      }
    } catch {
      // A blocked or broken store: start empty.
    }
    return stored;
  };
  const persist = () => {
    if (!storage || writing) return;
    writing = true;
    // One write for every window that settles in the same turn.
    setTimeout(() => {
      writing = false;
      try {
        let text = JSON.stringify(storedLogs());
        if (text.length > MAX_STORED_CHARS) {
          stored = Object.fromEntries(Object.entries(storedLogs()).filter(([k]) => touched.has(k)));
          text = JSON.stringify(stored);
        }
        if (text.length <= MAX_STORED_CHARS) storage.setItem(MEMO_STORAGE_KEY, text);
      } catch {
        // Full or blocked: the logs stay in memory.
      }
    }, 0);
  };

  const shared = (key: string, send: () => Promise<unknown>, keep: (answer: unknown) => boolean, onKeep?: (answer: unknown) => void) => {
    if (kept.has(key)) return Promise.resolve(structuredClone(kept.get(key)));
    let p = inflight.get(key);
    if (!p) {
      p = send().then(
        (answer) => {
          inflight.delete(key);
          if (keep(answer)) {
            kept.set(key, answer);
            onKeep?.(answer);
          }
          return answer;
        },
        (e: unknown) => {
          inflight.delete(key);
          throw e;
        },
      );
      inflight.set(key, p);
    }
    return p.then((answer) => structuredClone(answer));
  };

  return {
    request({ method, params }, send) {
      const list = Array.isArray(params) ? params : [];
      switch (method) {
        case "eth_blockNumber":
          return send().then((n) => {
            noteHead(blockOf(n));
            return n;
          });
        case "eth_getLogs": {
          const at = logsKey((list[0] ?? {}) as Filter);
          if (!at) return send();
          noteHead(at.to);
          const lasting = (at.to + 1n) % LOG_CHUNK === 0n;
          if (lasting) touched.add(at.key);
          if (lasting && stable(at.to) && !kept.has(at.key)) {
            const saved = storedLogs()[at.key];
            if (saved !== undefined) kept.set(at.key, saved);
          }
          return shared(at.key, send, (logs) => Array.isArray(logs) && stable(at.to), (logs) => {
            if (!lasting) return;
            storedLogs()[at.key] = logs;
            persist();
          });
        }
        case "eth_getTransactionByHash":
        case "eth_getTransactionReceipt": {
          const hash = list[0];
          if (typeof hash !== "string" || !HASH.test(hash)) return send();
          return shared(`${method}:${hash.toLowerCase()}`, send, (r) => {
            const block = r && typeof r === "object" ? blockOf((r as { blockNumber?: unknown }).blockNumber) : null;
            return block !== null && stable(block);
          });
        }
        case "eth_getBlockByNumber": {
          const block = blockOf(list[0]);
          if (block === null) {
            return send().then((b) => {
              if (b && typeof b === "object") noteHead(blockOf((b as { number?: unknown }).number));
              return b;
            });
          }
          return shared(`${method}:${JSON.stringify([block.toString(), list[1] ?? false])}`, send, (b) => b !== null && typeof b === "object" && stable(block));
        }
        default:
          return send();
      }
    },
  };
}

let sessionMemo: RpcMemo | null = null;
/**
 * The memo every client of the page shares (lib/chain/rpc.ts createLedgerClient), created on first use. Outside a browser
 * each client gets a memo of its own, so a script that checks one RPC's answers against another's never compares an
 * answer with itself.
 */
export function pageMemo(): RpcMemo {
  if (typeof window === "undefined") return createRpcMemo({ storage: null });
  return (sessionMemo ??= createRpcMemo());
}
