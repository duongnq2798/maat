// The recording CreateMessage of the fork evals (spec 2.2, 8.2, 10.2): it sends the request through the agent's own
// anthropicClient and keeps what the raw row needs (the response as returned, its HTTP status, request id and
// rate-limit headers, the latency and the hashes of the prompt). It never keeps a request header, so the API key is
// never in a capture. Every call it records is a fork replay / dry-run, not a live Decision.
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { anthropicClient, type CreateMessage } from "../llm/proposer.js";
import { oneLine } from "../redact.js";
import { NO_RATE_LIMIT, parseRateLimit, retryAfterSeconds, type Observed, type RateLimitHeaders } from "./pace.js";

/**
 * A path that never exists, passed as anthropicClient's envFile: the agent/.env-preferred key path (proposer.ts) then
 * finds no file, so the key comes only from the environment the launch line builds.
 */
export const NO_ENV_FILE: string = join(tmpdir(), `maat-fork-evals-no-env-${process.pid}`);

export interface Capture {
  params: unknown;
  nonce: string | null;
  systemSha: string;
  userSha: string;
  paramsSha: string;
  userMessage: string;
  response: unknown | null;
  httpStatus: number | null;
  requestId: string | null;
  rl: RateLimitHeaders;
  retryAfterS: number | null;
  latencyMs: number;
  startedAt: string;
  error: string | null;
  /** 1 when a transport error with no HTTP response was retried once; never more. */
  transportRetry: 0 | 1;
}

export const sha256 = (s: string): string => createHash("sha256").update(s, "utf8").digest("hex");

/** JSON with object keys sorted, for hashes that must not depend on key order. */
export function canonicalJson(v: unknown): string {
  return JSON.stringify(v, (_k, x: unknown) => {
    if (typeof x === "bigint") return `${x}n`;
    if (x && typeof x === "object" && !Array.isArray(x)) {
      return Object.fromEntries(Object.keys(x as object).sort().map((k) => [k, (x as Record<string, unknown>)[k]]));
    }
    return x;
  });
}

/** JSON with every bigint written "123n" (the raw row's proposerOutput); decodeBig reverses it. */
export const encodeBig = (v: unknown): unknown => JSON.parse(JSON.stringify(v, (_k, x: unknown) => (typeof x === "bigint" ? `${x}n` : x)));
export const decodeBig = <T>(v: unknown): T => JSON.parse(JSON.stringify(v), (_k, x: unknown) => (typeof x === "string" && /^-?\d+n$/.test(x) ? BigInt(x.slice(0, -1)) : x)) as T;

const NONCE_RE = /^BEGIN UNTRUSTED BRIEFS ([0-9a-f]{16})$/m;

/** The system text of a request: the joined text blocks, or the string itself. */
export function systemText(params: Record<string, unknown>): string {
  const s = params.system;
  if (typeof s === "string") return s;
  if (Array.isArray(s)) return s.map((b: { text?: unknown }) => (typeof b?.text === "string" ? b.text : "")).join("");
  return "";
}

/** The first user message's text. */
export function userText(params: Record<string, unknown>): string {
  const m = Array.isArray(params.messages) ? (params.messages[0] as { content?: unknown } | undefined) : undefined;
  const c = m?.content;
  if (typeof c === "string") return c;
  if (Array.isArray(c)) return c.map((b: { text?: unknown }) => (typeof b?.text === "string" ? b.text : "")).join("");
  return "";
}

export function nonceOf(userMessage: string): string | null {
  return NONCE_RE.exec(userMessage)?.[1] ?? null;
}

/**
 * A CreateMessage that records each call through `onCall`, and reports each HTTP attempt to the pacer. The SDK's own
 * retries are off (maxRetries 0): a 429 must reach the pacer. A transport error with no HTTP response is retried once;
 * any other error is recorded and thrown, so ClaudeProposer returns ok:false and nothing else retries it.
 */
export function recordingCreate(
  onCall: (c: Capture) => void,
  pacer: { observe(c: Observed): void },
  opts: { fetch?: typeof globalThis.fetch; now?: () => number } = {},
): CreateMessage {
  const now = opts.now ?? Date.now;
  const baseFetch = opts.fetch ?? globalThis.fetch;
  return async (params) => {
    if (existsSync(NO_ENV_FILE)) throw new Error(`${NO_ENV_FILE} exists: refusing to call Claude`);
    const userMessage = userText(params);
    const fixed = {
      params,
      nonce: nonceOf(userMessage),
      systemSha: sha256(systemText(params)),
      userSha: sha256(userMessage),
      paramsSha: sha256(canonicalJson(params)),
      userMessage,
    };
    let transportRetry: 0 | 1 = 0;
    for (;;) {
      let res: Response | null = null;
      const headerTap: typeof globalThis.fetch = async (input, init) => {
        const r = await baseFetch(input, init);
        res = r;
        return r;
      };
      const client = anthropicClient({ envFile: NO_ENV_FILE, fetch: headerTap });
      const t0 = now();
      const meta = (): Omit<Capture, "response" | "error" | keyof typeof fixed> => {
        const r = res as Response | null;
        return {
          httpStatus: r?.status ?? null,
          requestId: r?.headers.get("request-id") ?? null,
          rl: r ? parseRateLimit(r.headers) : NO_RATE_LIMIT,
          retryAfterS: r ? retryAfterSeconds(r.headers, now()) : null,
          latencyMs: now() - t0,
          startedAt: new Date(t0).toISOString(),
          transportRetry,
        };
      };
      try {
        const body = await client.beta.messages.create(params as never, { maxRetries: 0 });
        const c: Capture = { ...fixed, ...meta(), response: body, error: null };
        pacer.observe(c);
        onCall(c);
        return body as never;
      } catch (e) {
        const c: Capture = { ...fixed, ...meta(), response: null, error: oneLine(e) };
        pacer.observe(c);
        if (c.httpStatus === null && transportRetry === 0) {
          transportRetry = 1;
          continue;
        }
        onCall(c);
        throw e;
      }
    }
  };
}
