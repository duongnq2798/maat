import { BaseError, HttpRequestError, LimitExceededRpcError, TimeoutError } from "viem";

/**
 * Why a read of Base failed, as the RPC error card names it (redesign "One Balance", L3). Each code has its own hint and
 * its own section of the troubleshooting page, so the card's docs link is chosen by the code alone, never taken from the
 * RPC's message. DATA_ERROR is the one code that is not the RPC's: a file this site serves did not load, or what came
 * back failed one of the page's own checks.
 */
export type RpcErrorCode = "RATE_LIMITED" | "TIMEOUT" | "UNREACHABLE" | "RPC_ERROR" | "DATA_ERROR";

export const RPC_ERROR_CODES: readonly RpcErrorCode[] = ["RATE_LIMITED", "TIMEOUT", "UNREACHABLE", "RPC_ERROR", "DATA_ERROR"];

/** A failed read: its code, and the RPC's own words, which the card shows apart, as untrusted text. */
export interface RpcFailure {
  code: RpcErrorCode;
  message: string;
}

/** The troubleshooting section of each code: one heading per code, named by the code (content/docs/help/troubleshooting.mdx). */
export const RPC_ERROR_DOCS: Record<RpcErrorCode, string> = {
  RATE_LIMITED: "/docs/help/troubleshooting#rate_limited",
  TIMEOUT: "/docs/help/troubleshooting#timeout",
  UNREACHABLE: "/docs/help/troubleshooting#unreachable",
  RPC_ERROR: "/docs/help/troubleshooting#rpc_error",
  DATA_ERROR: "/docs/help/troubleshooting#data_error",
};

/** What to do, by code: the card's hint when the page gives none of its own. */
export const RPC_ERROR_HINT: Record<RpcErrorCode, string> = {
  RATE_LIMITED: "The public RPC is limiting how often this browser can read it. Wait a minute, then retry.",
  TIMEOUT: "The RPC took too long to answer. Retry in a moment.",
  UNREACHABLE: "Your browser could not reach the RPC. Check your connection, or an extension that blocks requests, then retry.",
  RPC_ERROR: "The RPC answered with an error. Retry in a moment; if it keeps failing, the docs say how to read Base with your own RPC.",
  DATA_ERROR:
    "This is not an error of the RPC: a file this site serves did not load, or what came back failed one of this page's checks. Retry in a moment; if it keeps failing, the docs say what to check.",
};

// "HTTP 429" or "status 429", never a bare 429: a block number such as 64,051,429 is not a rate limit.
const RATE = /\b(?:http|status:?) 429\b|too many requests|rate[ -]?limit|exceeds defined limit|limit exceeded/i;
const SLOW = /took too long|timed? ?out\b|timeout/i;
const OFFLINE = /failed to fetch|fetch failed|networkerror|network error|load failed|err_(?:internet|network|name|connection)/i;

/** The code a message names, for a failure that reached the page only as text (a read that wrapped the RPC's error). */
export function rpcErrorCodeOf(message: string): RpcErrorCode {
  if (RATE.test(message)) return "RATE_LIMITED";
  if (SLOW.test(message)) return "TIMEOUT";
  if (OFFLINE.test(message)) return "UNREACHABLE";
  return "RPC_ERROR";
}

/** Every error in `e`'s cause chain, outermost first. */
function chain(e: unknown): unknown[] {
  const out: unknown[] = [];
  for (let x: unknown = e; x !== null && x !== undefined && !out.includes(x); x = (x as { cause?: unknown }).cause) out.push(x);
  return out;
}

/** The RPC's own words for `e`: viem's short message, with the HTTP status and details it holds; any other error's message. */
export function rpcErrorText(e: unknown): string {
  if (!(e instanceof BaseError)) return e instanceof Error ? e.message : String(e);
  const http = chain(e).find((x): x is HttpRequestError => x instanceof HttpRequestError);
  const parts = [e.shortMessage];
  // viem's short message already says "HTTP request failed.", so the status is not called HTTP a second time.
  if (http?.status !== undefined) parts.push(`Status ${http.status}.`);
  const details = http?.details ?? e.details;
  if (details && details !== e.shortMessage) parts.push(details);
  return parts.join(" ");
}

/**
 * The code of a failed read, from the error viem threw: HTTP 429 or JSON-RPC -32005 is RATE_LIMITED, viem's timeout is
 * TIMEOUT, a request that never got an HTTP answer is UNREACHABLE, and any other answer is RPC_ERROR; another error of
 * viem's is named by its words (rpcErrorCodeOf). An error with no error of viem's in its cause chain is not the RPC's
 * (the site's own file, or a check of what Base returned, such as VaultCheckError): DATA_ERROR.
 */
export function rpcErrorCode(e: unknown): RpcErrorCode {
  const errors = chain(e);
  if (errors.some((x) => x instanceof LimitExceededRpcError || (x instanceof HttpRequestError && x.status === 429))) return "RATE_LIMITED";
  if (errors.some((x) => x instanceof TimeoutError)) return "TIMEOUT";
  const http = errors.find((x): x is HttpRequestError => x instanceof HttpRequestError);
  if (http) return http.status === undefined ? "UNREACHABLE" : "RPC_ERROR";
  const viem = errors.find((x): x is BaseError => x instanceof BaseError);
  return viem ? rpcErrorCodeOf(rpcErrorText(viem)) : "DATA_ERROR";
}

/** A failed read as the card shows it: its code and the RPC's own words. */
export function rpcFailure(e: unknown): RpcFailure {
  return { code: rpcErrorCode(e), message: rpcErrorText(e) };
}
