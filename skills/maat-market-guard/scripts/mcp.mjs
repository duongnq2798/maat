#!/usr/bin/env node
// mcp.mjs: the maat plugin's MCP server, over stdio. Four tools, each a read of Base or a draft, never a transaction:
//
//   ask_vault       would Maat's MandateVault accept this intent now? previewIntent by eth_call (check.mjs preview)
//   market_session  is the NYSE session open on the vault's calendar, and when does it next open? (check.mjs market)
//   read_decision   what does a Decision the vault recorded commit to? verify.mjs on its transaction
//   draft_brief     the unsigned brief(text) call to MaatInbox, and an /ask link that carries the text in its fragment
//
// It holds no key, signs nothing and sends no transaction. Its reads are JSON-RPC calls (eth_call,
// eth_getBlockByNumber, eth_getTransactionByHash, eth_getTransactionReceipt) to $MAAT_GUARD_RPC_URL, else
// https://mainnet.base.org; read_decision also fetches the https journal files it is given.
//
// The protocol is written by hand with Node.js built-ins (18.3 or later): newline-delimited JSON-RPC 2.0 on stdin and
// stdout, one message per line and nothing else on stdout. It serves MCP 2026-07-28 requests, which name their version
// and client capabilities in _meta on every request (server/discover included), and the initialize handshake of the
// earlier revisions 2025-11-25, 2025-06-18, 2025-03-26 and 2024-11-05. It exits when stdin closes.

import { realpathSync } from "node:fs";
import process from "node:process";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { ACTIONS, DEFAULT_RPC, REASONS, RPC_ENV, SELECTORS, TOKENS, check, httpTransport } from "./check.mjs";
import { main as verify } from "./verify.mjs";

export const SERVER_INFO = Object.freeze({ name: "maat", title: "Maat", version: "0.1.0" });

/** The protocol revision whose requests carry their version in _meta. */
export const PROTOCOL_VERSION = "2026-07-28";
/** The earlier revisions, newest first, that open with initialize. */
export const LEGACY_VERSIONS = Object.freeze(["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"]);
const META_VERSION = "io.modelcontextprotocol/protocolVersion";
const META_CAPABILITIES = "io.modelcontextprotocol/clientCapabilities";
const META_SERVER = "io.modelcontextprotocol/serverInfo";

/** JSON-RPC 2.0's error codes, and MCP's UnsupportedProtocolVersion. */
export const ERRORS = Object.freeze({
  PARSE: -32700,
  INVALID_REQUEST: -32600,
  METHOD_NOT_FOUND: -32601,
  INVALID_PARAMS: -32602,
  INTERNAL: -32603,
  UNSUPPORTED_VERSION: -32022,
});

// Base mainnet (chain 8453). MaatInbox from the deployment table in deployments/README.md (deployed 2026-11-27), and
// the Builder Code /ask adds to a brief: the code the vault's first Decision carries.
export const CHAIN_ID = 8453;
export const INBOX = "0x6a3D27f2d8a5BC991Bf4511aAA698A5B2DCDf12a";
export const MAX_BRIEF_BYTES = 280;
export const BUILDER_CODE = "bc_w7i5vjdv";
export const ASK_URL = "https://maatonbase.xyz/ask";
const BRIEF_SELECTOR = "0x96a440f9"; // brief(string)
const ET_OFFSET_SELECTOR = "0x894b0b60"; // etOffsetSeconds(uint256)
const IS_OPEN = SELECTORS["isOpen(uint256,uint8)"];
const DAY = 86_400;
const OPEN_SECONDS = 34_200; // 09:30, in seconds of the New York day
const NEXT_OPEN_DAYS = 14;
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const INSTRUCTIONS =
  "Maat's vault on Base, read-only. ask_vault and market_session answer from eth_call at one block: report a " +
  "preview with its label, PREVIEW · eth_call at block N · not a Decision, and a refusal as an answer, not an error. " +
  "read_decision checks a Decision the vault recorded. draft_brief returns an unsigned call for the user's own wallet " +
  "to sign; it signs and sends nothing.";

const oneLine = (e) => String(e instanceof Error ? e.message : e).replace(/\s+/g, " ").trim().slice(0, 300);

// ------------------------------------------------------------------ brief calldata

/** A tool argument the tool refuses: reported as a tool error (isError), which the model can correct. */
class ToolInputError extends Error {}

const hex = (bytes) => Buffer.from(bytes).toString("hex");
const word = (n) => BigInt(n).toString(16).padStart(64, "0");

/**
 * The code points Maat's agent replaces with U+FFFD before Claude reads a brief, and /ask before it shows one: controls
 * (Cc), format characters (Cf) and default-ignorable code points (web/lib/chain/inbox.ts UNSAFE).
 */
const UNSAFE = /[\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}]/gu;

/** `text` with each lone surrogate as U+FFFD, the code point TextEncoder writes for it, so the link and the bytes agree. */
const wellFormed = (text) => text.replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, "\ufffd");

/** The ERC-8021 schema-0 suffix of one Builder Code: its bytes, their count, schema id 0x00, then the 16-byte marker. */
export function erc8021Suffix(code) {
  const bytes = hex(new TextEncoder().encode(code));
  return `${bytes}${(bytes.length / 2).toString(16).padStart(2, "0")}00${"8021".repeat(8)}`;
}

/** brief(text) calldata for MaatInbox, then the Builder Code suffix, which the inbox ignores. 1 to 280 UTF-8 bytes. */
export function briefData(text) {
  const bytes = new TextEncoder().encode(text);
  if (bytes.length === 0 || bytes.length > MAX_BRIEF_BYTES) {
    throw new ToolInputError(`a brief is 1 to ${MAX_BRIEF_BYTES} bytes of UTF-8; this one is ${bytes.length}`);
  }
  const body = hex(bytes);
  return `${BRIEF_SELECTOR}${word(32)}${word(bytes.length)}${body.padEnd(Math.ceil(body.length / 64) * 64, "0")}${erc8021Suffix(BUILDER_CODE)}`;
}

// ------------------------------------------------------------------ the brief about a check

/** The company each stock token in TOKENS stands for, as /ask names it (web/content/b20-nav.ts companyName). */
export const COMPANIES = Object.freeze({ NVDAc: "NVIDIA", GOOGLc: "Alphabet", AAPLc: "Apple" });

/** What ask_vault's nextStep says to do with its brief. */
export const NEXT_STEP_NOTE =
  "To ask Maat's agent about this answer, show the user this brief and let them edit it, then pass their text to " +
  "draft_brief. That sends nothing: only the user's own wallet sends a brief, after they approve it there.";

const stockWords = (symbol) => (symbol == null ? "a token" : COMPANIES[symbol] ? `${COMPANIES[symbol]} (${symbol})` : symbol);

function tradeWords(action, symbol, amount) {
  const units = amount === null ? "" : `${amount} units of `;
  switch (action) {
    case "BUY":
      return amount === null ? `buy ${stockWords(symbol)}` : `buy $${amount} of ${stockWords(symbol)}`;
    case "SELL":
      return `sell ${units}${stockWords(symbol)}`;
    case "SUPPLY":
      return `put up ${units}${stockWords(symbol)} as collateral`;
    case "WITHDRAW_COLLATERAL":
      return `take back ${units}${stockWords(symbol)} from collateral`;
    case "BORROW":
      return amount === null ? "borrow" : `borrow $${amount}`;
    case "REPAY":
      return amount === null ? "repay its loan" : `repay $${amount} of its loan`;
    default:
      return amount === null ? "pay a bill" : `pay a bill of $${amount}`;
  }
}

/**
 * The brief /ask's "Brief the agent about this" writes about a vault check, word for word (web/app/(site)/ask/handoff.ts
 * briefFromCheck): what was asked, the answer in the site's grammar and a question. Past 280 bytes the amount goes.
 */
export function briefFromCheck({ action, symbol, amount }, reasonName) {
  const r = REASONS.find((x) => x.name === reasonName);
  const verdict = reasonName === "OK" ? "Allowed" : `Refused · ${r?.label ?? reasonName} (${reasonName})`;
  const question =
    reasonName === "OK" ? "Would you do it now?" : reasonName === "MARKET_CLOSED" ? "Would you do it when the market opens?" : "Would you still want it?";
  const write = (amt) => `I asked your vault to ${tradeWords(action, symbol, amt)}. Its free check says ${verdict}. ${question} Why or why not?`;
  const text = write(amount);
  return new TextEncoder().encode(text).length <= MAX_BRIEF_BYTES ? text : write(null);
}

// ------------------------------------------------------------------ the next open

const isoDay = (etDay) => new Date(etDay * DAY * 1000).toISOString().slice(0, 10);

/**
 * The next 09:30 New York time after `at` on which the calendar's REGULAR session is open, read at the same block as
 * the market check: for each New York day d from at's own, the open is d*86400 + 34200 + etOffsetSeconds(d*86400 +
 * 52200), and the first one later than `at` that isOpen(t, 0) calls open is the answer. Null if none in 15 days.
 */
async function nextOpen(rpc, market) {
  const at = market.at.unix;
  const etDay = Math.floor(Date.parse(`${market.at.et.slice(0, 10)}T00:00:00Z`) / 1000 / DAY);
  const block = `0x${market.block.number.toString(16)}`;
  const call = async (data, what) => {
    const out = await rpc("eth_call", [{ to: market.calendar, data }, block]);
    if (typeof out !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(out)) throw new Error(`${what} returned data that does not decode`);
    return BigInt(out);
  };
  for (let d = etDay; d <= etDay + NEXT_OPEN_DAYS; d++) {
    const offset = await call(ET_OFFSET_SELECTOR + word(d * DAY + 52_200), "MarketCalendar.etOffsetSeconds");
    if (offset !== 14_400n && offset !== 18_000n) throw new Error(`MarketCalendar.etOffsetSeconds returned ${offset}, not 4 or 5 hours`);
    const t = d * DAY + OPEN_SECONDS + Number(offset);
    if (t <= at) continue;
    const open = await call(IS_OPEN + word(t) + word(0), "MarketCalendar.isOpen");
    if (open > 1n) throw new Error(`MarketCalendar.isOpen returned ${open}, not a bool`);
    if (open === 1n) {
      return { session: "REGULAR", unix: t, utc: new Date(t * 1000).toISOString(), et: `${isoDay(d)} 09:30`, weekday: WEEKDAYS[new Date(d * DAY * 1000).getUTCDay()] };
    }
  }
  return null;
}

// ------------------------------------------------------------------ the tools

const BLOCK = { type: "string", pattern: "^(latest|[0-9]{1,12})$", description: "The block to read at: latest (the default) or a block number." };
const ADDRESS = { type: "string", pattern: "^0x[0-9a-fA-F]{40}$" };
const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true };

/** Each tool's definition, as tools/list sends it, and its run(args, ctx), which resolves to the structured result. */
const TOOLS = [
  {
    name: "ask_vault",
    title: "Ask Maat's vault",
    description:
      "Would Maat's MandateVault on Base accept this trade intent now? Runs the vault's previewIntent by eth_call from " +
      "its executor at one block and returns the typed reason: OK (0), or one of 19 refusals such as MARKET_CLOSED (6) " +
      "or FEED_STALE (7). A preview, not a Decision: it sends and signs nothing. A refusal is an answer: change the " +
      "plan rather than retry for an OK. nextStep holds a brief about the answer, for the user to edit and pass to " +
      "draft_brief if they want to ask Maat's agent about it.",
    inputSchema: {
      type: "object",
      properties: {
        action: { type: "string", enum: [...ACTIONS], description: "What the vault would do." },
        token: {
          type: "string",
          description: `${Object.keys(TOKENS).join(", ")} or a 0x address. BORROW, REPAY and PAY_EXPENSE use USDC when it is left out.`,
        },
        amount: {
          type: "string",
          pattern: "^[0-9]{1,30}(\\.[0-9]{1,18})?$",
          description: 'A decimal: USDC for BUY, BORROW, REPAY and PAY_EXPENSE ("5" is $5), stock units for SELL, SUPPLY and WITHDRAW_COLLATERAL.',
        },
        raw: { type: "string", pattern: "^[0-9]{1,78}$", description: "The onchain integer, instead of amount." },
        payee: { ...ADDRESS, description: "Who is paid: required for PAY_EXPENSE." },
        block: BLOCK,
      },
      required: ["action"],
      additionalProperties: false,
    },
    annotations: { title: "Ask Maat's vault", ...READ_ONLY },
    async run(a, ctx) {
      const argv = ["preview", `--action=${a.action}`];
      for (const k of ["token", "amount", "raw", "payee", "block"]) if (a[k] !== undefined) argv.push(`--${k}=${a[k]}`);
      const { exitCode, result } = await check(argv, { transport: ctx.transport(), env: { [RPC_ENV]: ctx.rpcUrl } });
      if (exitCode === 2) throw new ToolInputError(`no answer: ${result.error}. Do not trade on it.`);
      // The same next step as /ask's "Brief the agent about this": a raw amount is the onchain integer, so it is left out.
      const asked = { action: result.intent.action, symbol: result.intent.symbol, amount: a.amount ?? null };
      return {
        ...result,
        provenance: `PREVIEW · eth_call at block ${result.block.number} · not a Decision`,
        nextStep: { tool: "draft_brief", text: briefFromCheck(asked, result.reasonName), note: NEXT_STEP_NOTE },
      };
    },
  },
  {
    name: "market_session",
    title: "Is the market open?",
    description:
      "Is the NYSE session open on the MarketCalendar Maat's vault checks, at one Base block, and when does it next " +
      "open? Weekends, NYSE holidays, early closes and New York daylight saving come from the contract, by eth_call. " +
      "The vault's other checks still apply: ask_vault gives a verdict on one intent.",
    inputSchema: {
      type: "object",
      properties: {
        at: {
          type: "string",
          pattern: "^([0-9]{1,12}|[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}(:[0-9]{2}(\\.[0-9]+)?)?(Z|[+-][0-9]{2}:[0-9]{2}))$",
          description: "The time to ask about: unix seconds, or ISO 8601 with a zone such as 2026-12-01T15:00:00Z. The block's own time by default.",
        },
        block: BLOCK,
      },
      additionalProperties: false,
    },
    annotations: { title: "Is the market open?", ...READ_ONLY },
    async run(a, ctx) {
      const argv = ["market"];
      for (const k of ["at", "block"]) if (a[k] !== undefined) argv.push(`--${k}=${a[k]}`);
      const rpc = ctx.transport();
      const { exitCode, result } = await check(argv, { transport: rpc, env: { [RPC_ENV]: ctx.rpcUrl } });
      if (exitCode === 2) throw new ToolInputError(`no answer: ${result.error}. Treat the market as closed.`);
      let next = null;
      let nextOpenError;
      try {
        next = await nextOpen(rpc, result);
      } catch (e) {
        nextOpenError = oneLine(e);
      }
      return {
        ...result,
        nextOpen: next,
        ...(nextOpenError === undefined ? {} : { nextOpenError }),
        provenance: `MarketCalendar by eth_call at block ${result.block.number}`,
      };
    },
  },
  {
    name: "read_decision",
    title: "Check a Decision",
    description:
      "Check what a Decision Maat's vault recorded on Base commits to, from its transaction: the execute calldata, " +
      "the rationale blob and its keccak256, the Decision log in the receipt and the sender, and with journal URLs the " +
      "agent's hash-chained journal. Runs the plugin's verify.mjs. Verdict PASS, FAIL or PENDING (the journal has no " +
      "row for the transaction yet).",
    inputSchema: {
      type: "object",
      properties: {
        tx: { type: "string", pattern: "^0x[0-9a-fA-F]{64}$", description: "The transaction hash of the Decision." },
        journal: {
          type: "array",
          items: { type: "string", pattern: "^https://[^\\s]{1,500}$" },
          maxItems: 31,
          description:
            "https URLs of the published journal day files, in order, such as https://raw.githubusercontent.com/duongnq2798/maat/agent-journal/journal/2026-11-27.jsonl",
        },
        rationale: { type: "string", maxLength: 4096, description: "The text a Decision with no blob commits to." },
        vault: { ...ADDRESS, description: "The vault the transaction must call: Maat's Base mainnet MandateVault by default." },
      },
      required: ["tx"],
      additionalProperties: false,
    },
    annotations: { title: "Check a Decision", ...READ_ONLY },
    async run(a, ctx) {
      const argv = [`--tx=${a.tx}`, `--rpc=${ctx.rpcUrl}`];
      for (const url of a.journal ?? []) argv.push(`--journal=${url}`);
      if (a.rationale !== undefined) argv.push(`--rationale=${a.rationale}`);
      if (a.vault !== undefined) argv.push(`--vault=${a.vault}`);
      const lines = [];
      const errors = [];
      const exitCode = await verify(argv, {
        out: (s) => lines.push(...String(s).split("\n")),
        err: (s) => errors.push(String(s)),
        ...(ctx.fetchImpl ? { fetchImpl: ctx.fetchImpl } : {}),
        ...(ctx.wait ? { wait: ctx.wait } : {}),
      });
      if (exitCode === 3) throw new ToolInputError(errors.join(" ") || "verify.mjs gave no answer");
      return { tx: a.tx.toLowerCase(), verdict: lines.at(-1), exitCode, lines };
    },
  },
  {
    name: "draft_brief",
    title: "Draft a brief",
    description:
      "Draft a brief to Maat's agent: a message of 1 to 280 bytes for MaatInbox on Base, which the agent reads before " +
      "it trades. Returns the unsigned call (chainId, to, value 0, data: brief(text) and Maat's ERC-8021 Builder Code " +
      "suffix) for the user's own wallet to sign, and an /ask link that carries the text in its fragment. It signs and " +
      "sends nothing, and makes no network call. A sent brief is public and stays onchain for good.",
    inputSchema: {
      type: "object",
      properties: { text: { type: "string", minLength: 1, maxLength: MAX_BRIEF_BYTES, description: "The brief: 1 to 280 bytes of UTF-8." } },
      required: ["text"],
      additionalProperties: false,
    },
    annotations: { title: "Draft a brief", readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    async run(a) {
      const text = wellFormed(a.text);
      const hidden = text.match(UNSAFE)?.length ?? 0;
      return {
        chainId: CHAIN_ID,
        to: INBOX,
        value: "0x0",
        data: briefData(text),
        bytes: new TextEncoder().encode(text).length,
        builderCode: BUILDER_CODE,
        askUrl: `${ASK_URL}#brief=${encodeURIComponent(text)}`,
        ...(hidden === 0
          ? {}
          : {
              warning:
                `The text has ${hidden} control or invisible code point${hidden === 1 ? "" : "s"} (a line break counts). ` +
                "Maat's agent reads each as U+FFFD, and askUrl fills /ask's box with each as U+FFFD.",
            }),
        note:
          "Not signed and not sent. Sign this call in your own wallet, or open askUrl: /ask puts the text in its box " +
          "to read and edit, and sends nothing until you pick a wallet and approve it there. A 280-byte message your " +
          "wallet signs; zero value; Maat holds none of your funds. A brief is public and stays onchain for good.",
      };
    },
  },
];

/** tools/list's tools, without run. */
export const TOOL_DEFINITIONS = Object.freeze(TOOLS.map(({ run, ...def }) => def));

// ------------------------------------------------------------------ argument checks (the schema subset the tools use)

function checkValue(name, value, schema) {
  if (schema.type === "array") {
    if (!Array.isArray(value)) throw new ToolInputError(`${name} must be a list`);
    if (schema.maxItems !== undefined && value.length > schema.maxItems) throw new ToolInputError(`${name} has more than ${schema.maxItems} entries`);
    value.forEach((v, i) => checkValue(`${name}[${i}]`, v, schema.items));
    return;
  }
  if (typeof value !== "string") throw new ToolInputError(`${name} must be a string`);
  if (schema.enum && !schema.enum.includes(value)) throw new ToolInputError(`${name} must be one of ${schema.enum.join(", ")}`);
  if (schema.pattern && !new RegExp(schema.pattern).test(value)) throw new ToolInputError(`${name} ${JSON.stringify(value.slice(0, 80))} is not in the form the tool takes`);
  if (schema.minLength !== undefined && value.length < schema.minLength) throw new ToolInputError(`${name} is empty`);
  if (schema.maxLength !== undefined && value.length > schema.maxLength) throw new ToolInputError(`${name} is longer than ${schema.maxLength} characters`);
}

function checkArguments(tool, args) {
  const { properties, required = [] } = tool.inputSchema;
  for (const k of Object.keys(args)) {
    if (!Object.hasOwn(properties, k)) throw new ToolInputError(`${tool.name} takes no argument ${JSON.stringify(k)}; it takes ${Object.keys(properties).join(", ")}`);
  }
  for (const k of required) if (args[k] === undefined) throw new ToolInputError(`${tool.name} needs ${k}`);
  for (const [k, v] of Object.entries(args)) checkValue(k, v, properties[k]);
}

// ------------------------------------------------------------------ the protocol

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const isId = (v) => typeof v === "string" || (typeof v === "number" && Number.isSafeInteger(v));

/**
 * One server: handle(message) resolves to the response to write, or null for a notification. `env` gives the RPC URL
 * ($MAAT_GUARD_RPC_URL); `fetchImpl` and `wait` replace fetch and the retry wait (for tests).
 *
 * @param {{ env?: Record<string, string | undefined>, fetchImpl?: typeof fetch, wait?: (ms: number) => Promise<void> }} [options]
 */
export function createServer({ env = process.env, fetchImpl, wait } = {}) {
  const rpcUrl = env[RPC_ENV] || DEFAULT_RPC;
  const ctx = { rpcUrl, fetchImpl, wait, transport: () => httpTransport(rpcUrl, fetchImpl ? { fetchImpl } : {}) };
  /** The revision initialize agreed on, for requests without _meta; null until a client initializes. */
  let legacy = null;
  const inFlight = new Set();
  const cancelled = new Set();

  const result = (id, body, modern) => ({ jsonrpc: "2.0", id, result: modern ? { resultType: "complete", ...body, _meta: { [META_SERVER]: SERVER_INFO } } : body });
  const error = (id, code, message, data) => ({ jsonrpc: "2.0", ...(id === undefined ? {} : { id }), error: { code, message, ...(data === undefined ? {} : { data }) } });

  async function callTool(params) {
    const tool = TOOLS.find((t) => t.name === params.name);
    if (!tool) return { error: [ERRORS.INVALID_PARAMS, `Unknown tool: ${String(params.name).slice(0, 80)}`] };
    if (params.arguments !== undefined && !isObject(params.arguments)) return { error: [ERRORS.INVALID_PARAMS, "arguments must be an object"] };
    try {
      const args = params.arguments ?? {};
      checkArguments(tool, args);
      const structured = await tool.run(args, ctx);
      return { body: { content: [{ type: "text", text: JSON.stringify(structured, null, 2) }], structuredContent: structured, isError: false } };
    } catch (e) {
      const text = e instanceof ToolInputError ? e.message : `internal error: ${oneLine(e)}`;
      return { body: { content: [{ type: "text", text }], isError: true } };
    }
  }

  async function request(id, method, params) {
    if (method === "initialize") {
      if (typeof params.protocolVersion !== "string") return error(id, ERRORS.INVALID_PARAMS, "initialize needs a protocolVersion");
      legacy = LEGACY_VERSIONS.includes(params.protocolVersion) ? params.protocolVersion : LEGACY_VERSIONS[0];
      return result(id, { protocolVersion: legacy, capabilities: { tools: {} }, serverInfo: SERVER_INFO, instructions: INSTRUCTIONS }, false);
    }
    const meta = params._meta;
    const modern = isObject(meta) && Object.hasOwn(meta, META_VERSION);
    if (modern) {
      if (meta[META_VERSION] !== PROTOCOL_VERSION) {
        return error(id, ERRORS.UNSUPPORTED_VERSION, "Unsupported protocol version", { supported: [PROTOCOL_VERSION], requested: meta[META_VERSION] });
      }
      if (!isObject(meta[META_CAPABILITIES])) return error(id, ERRORS.INVALID_PARAMS, `_meta has no ${META_CAPABILITIES}`);
    } else if (legacy === null) {
      return error(
        id,
        ERRORS.INVALID_PARAMS,
        `_meta has no ${META_VERSION}: name ${PROTOCOL_VERSION} on every request, or open with initialize (${LEGACY_VERSIONS.join(", ")})`,
      );
    }
    switch (method) {
      case "server/discover":
        if (!modern) return error(id, ERRORS.METHOD_NOT_FOUND, `Method not found: server/discover is a ${PROTOCOL_VERSION} method`);
        return result(id, { supportedVersions: [PROTOCOL_VERSION], capabilities: { tools: {} }, instructions: INSTRUCTIONS }, true);
      case "ping":
        return result(id, {}, modern);
      case "tools/list":
        if (params.cursor !== undefined) return error(id, ERRORS.INVALID_PARAMS, "Invalid cursor: the tool list has one page");
        return result(id, { tools: TOOL_DEFINITIONS }, modern);
      case "tools/call": {
        const out = await callTool(params);
        return out.error ? error(id, ...out.error) : result(id, out.body, modern);
      }
      default:
        return error(id, ERRORS.METHOD_NOT_FOUND, `Method not found: ${method.slice(0, 80)}`);
    }
  }

  async function handle(msg) {
    if (Array.isArray(msg)) return error(undefined, ERRORS.INVALID_REQUEST, "Batches are not supported: send one JSON-RPC message per line");
    if (!isObject(msg)) return error(undefined, ERRORS.INVALID_REQUEST, "Not a JSON-RPC 2.0 message");
    if (!Object.hasOwn(msg, "id")) {
      if (msg.jsonrpc === "2.0" && typeof msg.method === "string") {
        // A notification: never answered. notifications/cancelled drops the answer to a request still running.
        if (msg.method === "notifications/cancelled" && isObject(msg.params) && inFlight.has(JSON.stringify(msg.params.requestId))) {
          cancelled.add(JSON.stringify(msg.params.requestId));
        }
        return null;
      }
      if (Object.hasOwn(msg, "result") || Object.hasOwn(msg, "error")) return null; // a response: this server sends no requests
      return error(undefined, ERRORS.INVALID_REQUEST, "Not a JSON-RPC 2.0 message");
    }
    if (!isId(msg.id)) return error(undefined, ERRORS.INVALID_REQUEST, "id must be a string or an integer");
    const { id } = msg;
    if (typeof msg.method !== "string") {
      if (Object.hasOwn(msg, "result") || Object.hasOwn(msg, "error")) return null;
      return error(id, ERRORS.INVALID_REQUEST, "A request needs a method");
    }
    if (msg.jsonrpc !== "2.0") return error(id, ERRORS.INVALID_REQUEST, 'jsonrpc must be "2.0"');
    if (msg.params !== undefined && !isObject(msg.params)) return error(id, ERRORS.INVALID_PARAMS, "params must be an object");
    const key = JSON.stringify(id);
    inFlight.add(key);
    try {
      const response = await request(id, msg.method, msg.params ?? {}).catch((e) => error(id, ERRORS.INTERNAL, `Internal error: ${oneLine(e)}`));
      return cancelled.has(key) ? null : response;
    } finally {
      inFlight.delete(key);
      cancelled.delete(key);
    }
  }

  /** One line from stdin: its response, or null. */
  async function handleLine(line) {
    let msg;
    try {
      msg = JSON.parse(line);
    } catch {
      return error(undefined, ERRORS.PARSE, "Parse error: each line must be one JSON-RPC message");
    }
    return handle(msg);
  }

  return { handle, handleLine };
}

/** Serves `input` (stdin) to `output` (stdout) until input closes and every answer is written. */
export function serve({ input = process.stdin, output = process.stdout, ...options } = {}) {
  const server = createServer(options);
  const lines = createInterface({ input, crlfDelay: Infinity, terminal: false });
  const running = new Set();
  lines.on("line", (line) => {
    if (line.trim() === "") return;
    const p = server.handleLine(line).then(
      (response) => {
        if (response !== null) output.write(`${JSON.stringify(response)}\n`);
      },
      (e) => process.stderr.write(`maat mcp: ${oneLine(e)}\n`),
    );
    running.add(p);
    void p.finally(() => running.delete(p));
  });
  return new Promise((resolve) => lines.on("close", () => void Promise.allSettled([...running]).then(() => resolve())));
}

/** True when Node runs this file as its program (through a link too), not when a test imports it. */
function runAsProgram() {
  if (process.argv[1] === undefined) return false;
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (runAsProgram()) {
  process.stdout.on("error", () => process.exit(0)); // the client went away
  await serve();
}
