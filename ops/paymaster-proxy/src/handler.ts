import { checkAccount } from "./account.js";
import { callCounter, utcDay, type DayCounterNamespace, type Limits } from "./caps.js";
import { BASE_RPC_FALLBACK_URL, ConfigError, MAX_BODY_BYTES, readConfig, type ProxyConfig, type ProxyEnv } from "./config.js";
import { INVALID_PARAMS, validateRpc, type JsonRpcId } from "./validate.js";

export interface Env extends ProxyEnv {
  DAY_COUNTER: DayCounterNamespace;
}

/** What the handler takes from the outside world, so tests can set the clock and the upstream. */
export interface Deps {
  now(): number;
  fetch(input: string, init: RequestInit): Promise<Response>;
}

/** JSON-RPC 2.0 parse error. */
export const PARSE_ERROR = -32700;
/** JSON-RPC 2.0 internal error: the proxy or the upstream could not answer. */
export const UNAVAILABLE = -32603;

const UPSTREAM_TIMEOUT_MS = 10_000;
const UNAVAILABLE_MESSAGE = "Maat's paymaster is unavailable right now. Send again to pay the fee from your own wallet.";

const CORS: Record<string, string> = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "*",
  "access-control-max-age": "86400",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "content-type": "application/json", "cache-control": "no-store" },
  });
}

function rpcError(id: JsonRpcId, code: number, message: string, status = 200): Response {
  return json({ jsonrpc: "2.0", id, error: { code, message } }, status);
}

/**
 * Every piece of the upstream URL that could carry its key: the whole URL with and without its scheme, the host and
 * path, any user or password, and every path segment and query value of 12 characters or more.
 */
export function secretsOf(upstream: string): string[] {
  const url = new URL(upstream);
  const parts = [upstream, upstream.replace(/^https:\/\//, ""), url.host + url.pathname, url.username, url.password];
  for (const segment of url.pathname.split("/")) parts.push(segment);
  for (const value of url.searchParams.values()) parts.push(value);
  const long = parts.filter((part) => part.length >= 12);
  return [...new Set(long)].sort((a, b) => b.length - a.length);
}

/** An upstream message made safe to show: no part of the upstream URL, no link at all, at most 300 characters. */
export function scrub(message: string, upstream: string): string {
  let text = message;
  // Case-insensitive: a case-changed copy of a secret is still the secret.
  for (const secret of secretsOf(upstream)) text = text.replace(new RegExp(escapeRegExp(secret), "gi"), "[redacted]");
  text = text.replace(/https?:\/\/\S+/gi, "[link removed]").replace(/\s+/g, " ").trim();
  return text.length > 300 ? `${text.slice(0, 297)}...` : text;
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function leaks(serialized: string, upstream: string): boolean {
  const lower = serialized.toLowerCase();
  return secretsOf(upstream).some((secret) => lower.includes(secret.toLowerCase()));
}

function capMessage(reason: string, limits: Limits): string {
  return reason === "sender-cap"
    ? `Maat's paymaster has covered this account's ${limits.perSenderMax} briefs for today (UTC). Send again to pay the fee from your own wallet.`
    : `Maat's paymaster has covered today's ${limits.dailyMax} briefs (UTC). Send again to pay the fee from your own wallet.`;
}

async function readBody(request: Request): Promise<string | null> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > MAX_BODY_BYTES) return null;
  const text = await request.text();
  return new TextEncoder().encode(text).length > MAX_BODY_BYTES ? null : text;
}

async function status(url: URL, env: Env, deps: Deps): Promise<Response> {
  const raw = url.searchParams.get("sender");
  let sender: string | null = null;
  if (raw !== null) {
    if (!/^0x[0-9a-fA-F]{40}$/.test(raw)) return json({ ok: false, reason: "bad-sender" }, 400);
    sender = raw.toLowerCase();
  }
  let config: ProxyConfig;
  try {
    config = readConfig(env);
  } catch {
    return json({ ok: false, reason: "unavailable" });
  }
  if (config.off) return json({ ok: false, reason: "off" });
  if (config.upstream === null) return json({ ok: false, reason: "unavailable" });
  try {
    const result = await callCounter(env.DAY_COUNTER, utcDay(deps.now()), "peek", sender, config);
    return json(result.ok ? { ok: true } : { ok: false, reason: (result as { reason: string }).reason });
  } catch {
    return json({ ok: false, reason: "unavailable" });
  }
}

async function rpc(request: Request, env: Env, deps: Deps): Promise<Response> {
  const text = await readBody(request);
  if (text === null) return rpcError(null, -32600, `The body is larger than ${MAX_BODY_BYTES} bytes.`, 413);
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return rpcError(null, PARSE_ERROR, "The body is not JSON.");
  }
  const earlyId = typeof body === "object" && body !== null && !Array.isArray(body) ? (body as { id?: unknown }).id : null;
  const id: JsonRpcId = typeof earlyId === "string" || typeof earlyId === "number" ? earlyId : null;

  let config: ProxyConfig;
  try {
    config = readConfig(env);
  } catch (error) {
    // The owner sees the reason in `wrangler tail`; the caller only learns that sponsorship is unavailable.
    if (error instanceof ConfigError) console.error(`config: ${error.message}`);
    return rpcError(id, UNAVAILABLE, UNAVAILABLE_MESSAGE);
  }
  if (config.off) return rpcError(id, INVALID_PARAMS, "Maat's paymaster is switched off. Send again to pay the fee from your own wallet.");

  const checked = validateRpc(body, config);
  if (!checked.ok) return rpcError(checked.id, checked.code, checked.message);
  const upstream = config.upstream;
  if (upstream === null) return rpcError(checked.id, UNAVAILABLE, UNAVAILABLE_MESSAGE);

  // An account that already exists must be a Coinbase Smart Wallet (src/account.ts), read before any slot is taken.
  if (!checked.deploys) {
    const rpcs = config.rpc === BASE_RPC_FALLBACK_URL ? [config.rpc] : [config.rpc, BASE_RPC_FALLBACK_URL];
    const account = await checkAccount(checked.sender, rpcs, config.implementations, deps.fetch);
    if (account === "unavailable") {
      console.error("unavailable: no Base RPC could be read for the account check");
      return rpcError(checked.id, UNAVAILABLE, UNAVAILABLE_MESSAGE);
    }
    if (account === "other-account") {
      return rpcError(checked.id, INVALID_PARAMS, "Only a Coinbase Smart Wallet is sponsored: this sender is another kind of account.");
    }
  }

  // Caps count signatures, so they apply to pm_getPaymasterData only; the stub call is for gas estimates.
  const signs = checked.method === "pm_getPaymasterData";
  const day = utcDay(deps.now());
  if (signs) {
    let taken;
    try {
      taken = await callCounter(env.DAY_COUNTER, day, "take", checked.sender, config);
    } catch (error) {
      console.error(`unavailable: the day counter failed: ${error instanceof Error ? error.message : "unknown"}`);
      return rpcError(checked.id, UNAVAILABLE, UNAVAILABLE_MESSAGE);
    }
    if (!taken.ok) return rpcError(checked.id, INVALID_PARAMS, capMessage((taken as { reason: string }).reason, config));
  }
  const giveBack = async () => {
    if (!signs) return;
    try {
      await callCounter(env.DAY_COUNTER, day, "give-back", checked.sender, config);
    } catch {
      // The slot stays taken: the safe side of a cap.
    }
  };

  let answer: unknown;
  let upstreamStatus = 0;
  try {
    const response = await deps.fetch(upstream, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(checked.request),
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
    upstreamStatus = response.status;
    answer = JSON.parse(await response.text());
  } catch (error) {
    // A network error's message can name the URL, so none of it is passed on or logged: only its kind and the status.
    console.error(`unavailable: upstream ${checked.method} gave no JSON (HTTP ${upstreamStatus || "none"}, ${error instanceof Error ? error.name : "unknown"})`);
    await giveBack();
    return rpcError(checked.id, UNAVAILABLE, UNAVAILABLE_MESSAGE);
  }

  const reply = typeof answer === "object" && answer !== null && !Array.isArray(answer) ? (answer as Record<string, unknown>) : {};
  if ("error" in reply || !("result" in reply)) {
    await giveBack();
    const error = typeof reply.error === "object" && reply.error !== null ? (reply.error as Record<string, unknown>) : {};
    const code = Number.isInteger(error.code) ? (error.code as number) : UNAVAILABLE;
    const message = typeof error.message === "string" && error.message.trim() !== "" ? scrub(error.message, upstream) : "it gave no reason.";
    return rpcError(checked.id, code, `Maat's paymaster could not cover this brief: ${message}`);
  }

  let result = reply.result;
  if (!signs && typeof result === "object" && result !== null && !Array.isArray(result)) {
    // ERC-7677 lets the stub name its sponsor, which the wallet can show. isFinal is always false, so a wallet never
    // treats stub data as final and always comes back through pm_getPaymasterData, where the caps are counted.
    result = { ...(result as Record<string, unknown>), isFinal: false, sponsor: { name: "Maat" } };
  }
  const out = { jsonrpc: "2.0", id: checked.id, result };
  const serialized = JSON.stringify(out);
  if (leaks(serialized, upstream)) {
    console.error(`unavailable: the upstream's ${checked.method} answer held part of its URL, so it was withheld`);
    await giveBack();
    return rpcError(checked.id, UNAVAILABLE, UNAVAILABLE_MESSAGE);
  }
  return new Response(serialized, { status: 200, headers: { ...CORS, "content-type": "application/json", "cache-control": "no-store" } });
}

export async function handle(request: Request, env: Env, deps: Deps): Promise<Response> {
  const url = new URL(request.url);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (url.pathname !== "/") return json({ error: "not found" }, 404);
  if (request.method === "GET") return status(url, env, deps);
  if (request.method === "POST") return rpc(request, env, deps);
  return json({ error: "method not allowed" }, 405);
}
