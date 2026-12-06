/**
 * How fast a browser sends eth_getLogs calls to one RPC. base-rpc.publicnode.com counts every eth_getLogs call (a batch of
 * four counts four) against a budget per IP address: about 300 calls at once, then about 5 a second (measured
 * 2026-12-06: 400 single calls sent 20 a second were answered before the first HTTP 429, at 20.4 s, then 25 in every
 * 5 s; four calls a second for 60 s, and 150 eth_blockNumber requests in 6.6 s, got no 429). Past the budget it answers
 * HTTP 429 ("Rate limit exceeded", JSON-RPC code -32005, no Retry-After), and the browser prints every 429 as a console
 * error that no page code can silence. A first visit to /proof makes about 174 eth_getLogs calls and /ask about 181, so
 * two pages opened back to back could spend the whole budget.
 *
 * A pace keeps a copy of that budget on this side, a little smaller (LOGS_BURST calls, refilled at LOGS_PER_SECOND), and
 * sends a request only when the budget holds every call it carries; it also keeps at most LOGS_IN_FLIGHT requests in
 * flight. Every client of a page shares one pace per RPC (`pagePace`), and in a browser the budget is kept in
 * localStorage, so the tabs and pages of one browser spend one budget, as the RPC counts it.
 *
 * When the RPC answers 429 anyway (another tab on the same network, or a budget smaller than measured), the pace cools
 * down: it starts nothing for COOL_MS (or the RPC's Retry-After), counts its budget as spent, and halves how many
 * requests it keeps in flight; each request answered without a 429 after that gives one place back.
 */
export interface Pace {
  /** Runs `task`, which sends `cost` eth_getLogs calls, when the pace allows; its answer or error is passed through. */
  run<T>(task: () => Promise<T>, cost?: number): Promise<T>;
  /** Tells the pace the RPC answered 429: start nothing for `ms`, count the budget as spent, keep fewer in flight. */
  cool(ms?: number): void;
  /** The pace now: places in flight allowed and used, requests waiting, the end of a cool-down, calls in the budget. */
  readonly state: { limit: number; inFlight: number; waiting: number; coolUntil: number; tokens: number };
}

export interface PaceOptions {
  maxInFlight?: number;
  /** Calls the budget holds when full. */
  burst?: number;
  /** Calls the budget gains each second. */
  perSecond?: number;
  coolMs?: number;
  /** Where the budget is kept, so other tabs of the browser spend the same one (null: in memory only). */
  storage?: Storage | null;
  storageKey?: string;
  /** The clock and timer, for tests. */
  now?: () => number;
  setTimer?: (fn: () => void, ms: number) => unknown;
}

/**
 * eth_getLogs requests in flight at once to one RPC, from every client of a page together. Each carries up to
 * LOGS_PER_REQUEST (lib/chain/rpc.ts) calls, which publicnode serves one after another, in 0.3 to 1.5 s. A first visit to
 * /proof had up to 9 in flight before the pace.
 */
export const LOGS_IN_FLIGHT = 6;
/** The calls this side's budget holds when full: 80% of the about 300 publicnode allows at once. */
export const LOGS_BURST = 240;
/** The calls this side's budget gains each second: 80% of the about 5 publicnode allows. */
export const LOGS_PER_SECOND = 4;
/** How long a pace starts nothing after an HTTP 429 without Retry-After. */
export const COOL_MS = 3_000;

/** The budget as kept in storage: calls left at a time (ms since the epoch). */
interface Kept {
  tokens: number;
  at: number;
}

function keptIn(storage: Storage | null, key: string): Kept | null {
  if (!storage) return null;
  try {
    const v = JSON.parse(storage.getItem(key) ?? "null") as Partial<Kept> | null;
    return v && Number.isFinite(v.tokens) && Number.isFinite(v.at) ? { tokens: v.tokens!, at: v.at! } : null;
  } catch {
    return null;
  }
}

export function createPace(opts: PaceOptions = {}): Pace {
  const max = Math.max(1, opts.maxInFlight ?? LOGS_IN_FLIGHT);
  const burst = Math.max(1, opts.burst ?? LOGS_BURST);
  const perMs = Math.max(1e-6, opts.perSecond ?? LOGS_PER_SECOND) / 1000;
  const coolDefault = opts.coolMs ?? COOL_MS;
  const storage = opts.storage ?? null;
  const key = opts.storageKey ?? "maat:rpc-pace:v1";
  const now = opts.now ?? (() => Date.now());
  const setTimer = opts.setTimer ?? ((fn: () => void, ms: number) => setTimeout(fn, ms));

  let limit = max;
  let inFlight = 0;
  let coolUntil = 0;
  let timerAt = Number.POSITIVE_INFINITY;
  let mem: Kept = { tokens: burst, at: now() };
  const queue: { cost: number; start: () => void }[] = [];

  /** Calls in the budget at `t`: the stored budget when another tab spent from it last, else this one's. */
  const tokensAt = (t: number): number => {
    const k = keptIn(storage, key) ?? mem;
    // A time ahead of this clock (another tab's, or a clock set back) counts as now.
    const elapsed = Math.max(0, t - k.at);
    return Math.min(burst, Math.max(0, k.tokens) + elapsed * perMs);
  };
  const keep = (tokens: number, t: number) => {
    mem = { tokens, at: t };
    if (!storage) return;
    try {
      storage.setItem(key, JSON.stringify(mem));
    } catch {
      // Full or blocked: this tab keeps its own count.
    }
  };

  const wake = (at: number) => {
    if (at >= timerAt) return;
    timerAt = at;
    setTimer(() => {
      timerAt = Number.POSITIVE_INFINITY;
      pump();
    }, Math.max(0, at - now()));
  };

  const pump = () => {
    while (queue.length > 0 && inFlight < limit) {
      const t = now();
      if (t < coolUntil) return wake(coolUntil);
      const job = queue[0]!;
      const cost = Math.min(job.cost, burst);
      const tokens = tokensAt(t);
      if (tokens < cost) return wake(t + Math.ceil((cost - tokens) / perMs));
      keep(tokens - cost, t);
      queue.shift();
      inFlight++;
      job.start();
    }
  };

  return {
    run<T>(task: () => Promise<T>, cost = 1): Promise<T> {
      return new Promise<T>((resolve, reject) => {
        const start = () => {
          let settled = false;
          const done = () => {
            if (settled) return;
            settled = true;
            inFlight--;
            pump();
          };
          let p: Promise<T>;
          try {
            p = task();
          } catch (e) {
            done();
            reject(e);
            return;
          }
          p.then(
            (v) => {
              if (now() >= coolUntil && limit < max) limit++;
              done();
              resolve(v);
            },
            (e: unknown) => {
              done();
              reject(e);
            },
          );
        };
        queue.push({ cost: Math.max(0, cost), start });
        pump();
      });
    },
    cool(ms = coolDefault) {
      const t = now();
      coolUntil = Math.max(coolUntil, t + Math.max(0, ms));
      limit = Math.max(1, Math.floor(limit / 2));
      keep(0, t);
    },
    get state() {
      return { limit, inFlight, waiting: queue.length, coolUntil, tokens: tokensAt(now()) };
    },
  };
}

/** Milliseconds a Retry-After header asks for (seconds or an HTTP date), or null when it has none that parses. */
export function retryAfterMs(value: string | null, now: number = Date.now()): number | null {
  if (!value) return null;
  const s = value.trim();
  if (/^\d+(\.\d+)?$/.test(s)) return Math.round(Number(s) * 1000);
  const at = Date.parse(s);
  return Number.isNaN(at) ? null : Math.max(0, at - now);
}

/** How many JSON-RPC calls a request body carries: the length of a batch, else one. */
export function callsIn(body: unknown): number {
  if (typeof body !== "string") return 1;
  try {
    const parsed: unknown = JSON.parse(body);
    return Array.isArray(parsed) ? parsed.length : 1;
  } catch {
    return 1;
  }
}

/** How long a paced request may take once the pace has started it: viem's own default timeout. */
export const PACED_TIMEOUT_MS = 10_000;

/**
 * A fetch that sends each request through `pace`, at the cost of the calls it carries, and cools the pace when the answer
 * is HTTP 429. The request's time limit (`timeoutMs`) runs from when the pace starts it, not from when it joined the
 * line, so the transport that uses it sets its own timeout to 0; a signal the caller passes still aborts it, waiting or
 * sent. The global fetch is looked up on each call, so a test that replaces it is seen.
 */
export function pacedFetch(pace: Pace, timeoutMs: number = PACED_TIMEOUT_MS): typeof fetch {
  return ((input: RequestInfo | URL, init?: RequestInit) => {
    const outer = init?.signal ?? null;
    return pace.run(async () => {
      if (outer?.aborted) throw outer.reason ?? new DOMException("The request was aborted.", "AbortError");
      const controller = new AbortController();
      outer?.addEventListener("abort", () => controller.abort(outer.reason), { once: true });
      // Left to fire after the body is read: an abort then changes nothing. Under Node it never holds a script open.
      const timer: unknown = setTimeout(() => controller.abort(new DOMException("The request timed out.", "TimeoutError")), timeoutMs);
      (timer as { unref?: () => void }).unref?.();
      const res = await globalThis.fetch(input, { ...init, signal: controller.signal });
      if (res.status === 429) pace.cool(retryAfterMs(res.headers.get("retry-after")) ?? undefined);
      return res;
    }, callsIn(init?.body));
  }) as typeof fetch;
}

function localStore(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

const pagePaces = new Map<string, Pace>();
/**
 * The pace every client of the page shares for `url`'s eth_getLogs requests, created on first use, with its budget in
 * localStorage under the RPC's host, so the browser's other tabs spend the same budget. Outside a browser each call gets
 * a pace of its own, in memory, as pageMemo (rpc-memo.ts) gives each client its own memo there.
 */
export function pagePace(url: string): Pace {
  if (typeof window === "undefined") return createPace();
  let p = pagePaces.get(url);
  if (!p) {
    let host = url;
    try {
      host = new URL(url).host;
    } catch {
      // Not a URL: the key takes it as it is.
    }
    pagePaces.set(url, (p = createPace({ storage: localStore(), storageKey: `maat:rpc-pace:v1:${host}` })));
  }
  return p;
}
