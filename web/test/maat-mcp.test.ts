// @vitest-environment node
import { spawn } from "node:child_process";
import { createServer as createHttpServer, request as httpRequest, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { encodeAbiParameters, keccak256, pad, toBytes, toFunctionSelector, type Hex } from "viem";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { etOffsetSeconds, holidayName, isoOfDay, localTime, nextOpen, regularSession, sessionWindow } from "@/content/calendar";
import { briefFromFragment, inboxDeployment, MAX_BRIEF_BYTES, plainBriefText } from "@/lib/chain/inbox";
import { docsData } from "@/lib/docs/generated";
import { briefFromCheck } from "@/app/(site)/ask/handoff";
import { companyName } from "@/content/b20-nav";
import { REASON_LABEL, type ReasonCode } from "@/content/reasons";
import { briefTxData, erc8021Suffix } from "@/lib/wallet/suffix";
import { suffixCode } from "../../scripts/brief.mjs";
import * as guard from "../../skills/maat-market-guard/scripts/check.mjs";
import * as mcp from "../../skills/maat-market-guard/scripts/mcp.mjs";
import * as verifyScript from "../../skills/maat-market-guard/scripts/verify.mjs";
import decisionTxs from "./fixtures/decision-txs.json";
import { REPO_ROOT, readRepo } from "./helpers/solidity";

// skills/maat-market-guard/scripts/mcp.mjs is the maat plugin's MCP server: MCP over stdio written by hand, four tools
// that read Base or draft a brief and never send. These tests run it as Claude Code does, a child process fed one
// JSON-RPC message per line, against a fake Base on a loopback port: no network. The fake answers the calendar from
// web/content/calendar.ts and Decision reads from the recorded transaction in fixtures/decision-txs.json.

// Each test starts the server as a child process, one or more times: slow on a busy machine.
vi.setConfig({ testTimeout: 60_000 });

const SCRIPT = join(REPO_ROOT, "skills/maat-market-guard/scripts/mcp.mjs");
const MODERN = "2026-07-28";
const META = { "io.modelcontextprotocol/protocolVersion": MODERN, "io.modelcontextprotocol/clientCapabilities": {} };

// ------------------------------------------------------------------ a fake Base

const VAULT = guard.ADDRESSES.MandateVault.toLowerCase();
const CALENDAR = guard.ADDRESSES.MarketCalendar.toLowerCase();
const EXECUTOR = "0x00000000000000000000000000000000000e0e01";
const TX = "0xca9e2dfe58cea6dc033292a1733a64658e702c3de25627ee7af136d42a38bed6";
const txs = decisionTxs.txs as unknown as Record<string, { from: string; to: string; input: string }>;
const unix = (iso: string) => Date.parse(iso) / 1000;

/** The fake chain's blocks: each has the time a test asks about. */
const BLOCKS: Record<number, number> = {
  1001: unix("2026-11-25T22:00:00Z"), // Wed 17:00 ET, after the close; Thursday is Thanksgiving
  1002: unix("2026-11-28T12:00:00Z"), // Saturday
  1003: unix("2026-12-01T15:00:00Z"), // Tue 10:00 ET, in the session
  1004: unix("2026-10-30T21:00:00Z"), // Fri 17:00 EDT; New York leaves daylight saving on Sunday
  1005: unix("2026-11-30T05:03:00Z"), // Mon 00:03 ET, before the open
  1006: unix("2027-03-12T21:30:00Z"), // Fri 16:30 EST; New York enters daylight saving on Sunday
};
const LATEST = 1005;

const word = (v: bigint | number | boolean) => BigInt(v).toString(16).padStart(64, "0");
const addressWord = (a: string) => a.slice(2).toLowerCase().padStart(64, "0");
const arg = (data: string, i: number) => BigInt(`0x${data.slice(10 + 64 * i, 74 + 64 * i)}`);

/** The receipt's Decision log, as MandateVault emits it for the recorded refusal: id and token indexed. */
function decisionLog(input: string) {
  const d = verifyScript.decodeExecuteInput(input) as unknown as { id: Hex; rationaleHash: Hex };
  return {
    address: VAULT,
    topics: [keccak256(toBytes("Decision(bytes32,uint8,address,uint256,bool,uint8,bytes32)")), d.id, pad(guard.TOKENS.NVDAc as Hex)],
    data: encodeAbiParameters([{ type: "uint8" }, { type: "uint256" }, { type: "bool" }, { type: "uint8" }, { type: "bytes32" }], [0, 5_000_000n, false, 6, d.rationaleHash]),
  };
}

const methods: string[] = [];

function answer(method: string, params: unknown[]): unknown {
  methods.push(method);
  if (method === "eth_getBlockByNumber") {
    const n = params[0] === "latest" ? LATEST : Number(BigInt(params[0] as string));
    const ts = BLOCKS[n];
    if (ts === undefined) return null;
    return { number: `0x${n.toString(16)}`, hash: `0x${word(n)}`, timestamp: `0x${ts.toString(16)}` };
  }
  if (method === "eth_getTransactionByHash") {
    const t = txs[params[0] as string];
    return t ? { hash: params[0], from: t.from, to: t.to, input: t.input } : null;
  }
  if (method === "eth_getTransactionReceipt") {
    const t = txs[params[0] as string];
    return t ? { transactionHash: params[0], status: "0x1", blockNumber: "0x3b8a7c8", logs: [decisionLog(t.input)] } : null;
  }
  if (method !== "eth_call") throw new Error(`method ${method} is not served`);
  const [{ to, from, data }, tag] = params as [{ to: string; from?: string; data: string }, string];
  const ts = BLOCKS[tag === "latest" ? LATEST : Number(BigInt(tag))]!;
  const selector = data.slice(0, 10);
  if (to === VAULT && selector === "0x39b1b96d") return `0x${word(0).repeat(8)}${addressWord(CALENDAR)}${word(0).repeat(5)}`; // mandate()
  if (to === VAULT && selector === "0xc34c08e5") return `0x${addressWord(EXECUTOR)}`; // executor()
  if (to === VAULT && selector === "0x8da5cb5b") return `0x${addressWord(decisionTxs.owner)}`; // owner()
  if (to === VAULT && selector === "0x0ee774db") {
    // previewIntent: the fake vault runs only its calendar check, and only for its executor.
    if (from !== EXECUTOR) throw new Error(`previewIntent from ${from}, not the executor`);
    return `0x${word(regularSession(ts).open ? 0 : 6)}`;
  }
  if (to === CALENDAR && selector === "0x3fef6f98") {
    if (arg(data, 1) !== 0n) throw new Error("only the REGULAR session is served");
    return `0x${word(regularSession(Number(arg(data, 0))).open)}`;
  }
  if (to === CALENDAR && selector === "0x55688aef") {
    const l = localTime(Number(arg(data, 0)));
    return `0x${word(l.etDay)}${word(l.weekday)}${word(l.minuteOfDay)}`;
  }
  if (to === CALENDAR && selector === "0x7597eede") return `0x${word(holidayName(Number(arg(data, 0))) !== undefined)}`;
  if (to === CALENDAR && selector === "0xc829aa23") {
    const close = sessionWindow(Number(arg(data, 0)))?.closeMin;
    return `0x${word(close !== undefined && close !== 960 ? close : 0)}`;
  }
  if (to === CALENDAR && selector === "0x894b0b60") return `0x${word(etOffsetSeconds(Number(arg(data, 0))))}`;
  throw new Error(`eth_call ${selector} to ${to} is not served`);
}

let rpc: Server;
let rpcUrl = "";

beforeAll(async () => {
  rpc = createHttpServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const { id, method, params } = JSON.parse(body) as { id: number; method: string; params: unknown[] };
      let out: unknown;
      try {
        out = { jsonrpc: "2.0", id, result: answer(method, params) };
      } catch (e) {
        out = { jsonrpc: "2.0", id, error: { code: -32601, message: (e as Error).message } };
      }
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(out));
    });
  });
  await new Promise<void>((resolve) => rpc.listen(0, "127.0.0.1", resolve));
  rpcUrl = `http://127.0.0.1:${(rpc.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((resolve) => rpc.close(() => resolve())));

/**
 * fetch for the fake Base alone, for the tests that run the scripts in this process: test/setup.ts turns the global
 * fetch off. It refuses any URL but the fake's.
 */
const loopbackFetch = (async (url: string, init: { body?: string } = {}) => {
  if (!url.startsWith(rpcUrl)) throw new TypeError(`only ${rpcUrl} is served`);
  const { status, text } = await new Promise<{ status: number; text: string }>((resolve, reject) => {
    const req = httpRequest(url, { method: "POST", headers: { "content-type": "application/json" } }, (res) => {
      let body = "";
      res.setEncoding("utf8").on("data", (c: string) => (body += c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, text: body }));
    });
    req.on("error", reject).end(init.body);
  });
  return { ok: status >= 200 && status < 300, status, json: async () => JSON.parse(text), text: async () => text };
}) as unknown as typeof fetch;

// ------------------------------------------------------------------ a session

type Response = { jsonrpc: string; id?: string | number; result?: Record<string, unknown>; error?: { code: number; message: string; data?: unknown } };

/** Runs mcp.mjs, writes `lines` to its stdin one per line, closes stdin and returns every line it printed. */
async function session(lines: (string | object)[], env: Record<string, string> = {}) {
  const child = spawn(process.execPath, [SCRIPT], { env: { ...process.env, MAAT_GUARD_RPC_URL: rpcUrl, ...env }, stdio: ["pipe", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.setEncoding("utf8").on("data", (d: string) => (stdout += d));
  child.stderr.setEncoding("utf8").on("data", (d: string) => (stderr += d));
  for (const l of lines) child.stdin.write(`${typeof l === "string" ? l : JSON.stringify(l)}\n`);
  child.stdin.end();
  const code = await new Promise<number | null>((resolve) => child.on("close", resolve));
  const printed = stdout.split("\n").filter((l) => l !== "");
  return { code, stderr, printed, responses: printed.map((l) => JSON.parse(l) as Response) };
}

const byId = (responses: Response[], id: string | number) => {
  const r = responses.find((x) => x.id === id);
  expect(r, `no response ${id}`).toBeDefined();
  return r!;
};
const call = (id: number, name: string, args: unknown) => ({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args, _meta: META } });
const structured = (r: Response) => {
  expect(r.error).toBeUndefined();
  expect(r.result?.isError, JSON.stringify(r.result?.content)).toBe(false);
  return r.result!.structuredContent as Record<string, any>;
};
const toolError = (r: Response) => {
  expect(r.result?.isError).toBe(true);
  return (r.result!.content as { text: string }[])[0]!.text;
};

// ------------------------------------------------------------------ the protocol

describe("mcp.mjs over stdio: MCP 2026-07-28", () => {
  it("answers server/discover with its version, its tools capability and its name in _meta", async () => {
    const { code, responses, printed } = await session([{ jsonrpc: "2.0", id: "d", method: "server/discover", params: { _meta: META } }]);
    expect(code).toBe(0);
    expect(printed).toHaveLength(1);
    const r = byId(responses, "d").result!;
    expect(r.resultType).toBe("complete");
    expect(r.supportedVersions).toEqual([MODERN]);
    expect(r.capabilities).toEqual({ tools: {} });
    expect(r._meta).toEqual({ "io.modelcontextprotocol/serverInfo": mcp.SERVER_INFO });
    expect(r.instructions).toContain("PREVIEW · eth_call at block N · not a Decision");
  });

  it("lists four tools, each read-only, with a closed input schema", async () => {
    const { responses } = await session([{ jsonrpc: "2.0", id: 1, method: "tools/list", params: { _meta: META } }]);
    const r = byId(responses, 1).result!;
    expect(r.resultType).toBe("complete");
    const tools = r.tools as { name: string; inputSchema: Record<string, any>; annotations: Record<string, unknown> }[];
    expect(tools.map((t) => t.name)).toEqual(["ask_vault", "market_session", "read_decision", "draft_brief"]);
    expect(tools).toEqual(mcp.TOOL_DEFINITIONS);
    for (const t of tools) {
      expect(t.name).toMatch(/^[A-Za-z0-9_.-]{1,128}$/);
      expect(t.inputSchema.type).toBe("object");
      expect(t.inputSchema.additionalProperties).toBe(false);
      for (const k of t.inputSchema.required ?? []) expect(Object.keys(t.inputSchema.properties)).toContain(k);
      expect(t.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false });
    }
    expect(tools[0]!.inputSchema.properties.action.enum).toEqual([...guard.ACTIONS]);
    expect(tools[3]!.annotations.openWorldHint).toBe(false);
  });

  it("rejects a request with no version, a version it does not serve, or no client capabilities", async () => {
    const { responses } = await session([
      { jsonrpc: "2.0", id: 1, method: "tools/list" },
      { jsonrpc: "2.0", id: 2, method: "tools/list", params: { _meta: { ...META, "io.modelcontextprotocol/protocolVersion": "1900-01-01" } } },
      { jsonrpc: "2.0", id: 3, method: "tools/list", params: { _meta: { "io.modelcontextprotocol/protocolVersion": MODERN } } },
    ]);
    expect(byId(responses, 1).error?.code).toBe(-32602);
    expect(byId(responses, 2).error).toEqual({ code: -32022, message: "Unsupported protocol version", data: { supported: [MODERN], requested: "1900-01-01" } });
    expect(byId(responses, 3).error?.code).toBe(-32602);
  });

  it("answers JSON-RPC mistakes with their codes, and notifications and stray responses with nothing", async () => {
    const { code, responses, printed } = await session([
      "not json",
      [{ jsonrpc: "2.0", id: 9, method: "ping", params: { _meta: META } }],
      { jsonrpc: "2.0", id: null, method: "ping" },
      { jsonrpc: "1.0", id: 4, method: "ping", params: { _meta: META } },
      { jsonrpc: "2.0", id: 5, method: "resources/list", params: { _meta: META } },
      { jsonrpc: "2.0", id: 6, method: "tools/call", params: { name: "sign_anything", arguments: {}, _meta: META } },
      { jsonrpc: "2.0", id: 7, method: "tools/call", params: { name: "draft_brief", arguments: "hi", _meta: META } },
      { jsonrpc: "2.0", id: 8, method: "tools/list", params: { cursor: "2", _meta: META } },
      { jsonrpc: "2.0", id: 10, method: "ping", params: { _meta: META } },
      { jsonrpc: "2.0", method: "notifications/initialized" },
      { jsonrpc: "2.0", id: 11, result: {} },
    ]);
    expect(code).toBe(0);
    expect(printed).toHaveLength(9);
    const unnumbered = responses.filter((r) => r.id === undefined).map((r) => r.error?.code);
    expect(unnumbered.sort()).toEqual([-32700, -32600, -32600].sort());
    expect(byId(responses, 4).error?.code).toBe(-32600);
    expect(byId(responses, 5).error?.code).toBe(-32601);
    expect(byId(responses, 6).error).toEqual({ code: -32602, message: "Unknown tool: sign_anything" });
    expect(byId(responses, 7).error?.code).toBe(-32602);
    expect(byId(responses, 8).error?.code).toBe(-32602);
    expect(byId(responses, 10).result).toEqual({ resultType: "complete", _meta: { "io.modelcontextprotocol/serverInfo": mcp.SERVER_INFO } });
  });
});

describe("mcp.mjs over stdio: the initialize handshake of earlier revisions", () => {
  it("agrees on the client's revision, or its newest, then serves requests with no _meta and no resultType", async () => {
    const init = (id: number, protocolVersion: string) => ({
      jsonrpc: "2.0",
      id,
      method: "initialize",
      params: { protocolVersion, capabilities: {}, clientInfo: { name: "test", version: "1" } },
    });
    for (const [asked, agreed] of [
      ["2025-06-18", "2025-06-18"],
      ["2024-11-05", "2024-11-05"],
      ["2099-01-01", "2025-11-25"],
    ]) {
      const { responses } = await session([init(1, asked!), { jsonrpc: "2.0", method: "notifications/initialized" }]);
      expect(byId(responses, 1).result).toEqual({ protocolVersion: agreed, capabilities: { tools: {} }, serverInfo: mcp.SERVER_INFO, instructions: expect.any(String) });
    }
    const { responses } = await session([
      init(1, "2025-11-25"),
      { jsonrpc: "2.0", method: "notifications/initialized" },
      { jsonrpc: "2.0", id: 2, method: "tools/list" },
      { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "draft_brief", arguments: { text: "hello" } } },
      { jsonrpc: "2.0", id: 4, method: "server/discover" },
    ]);
    expect(byId(responses, 2).result).toEqual({ tools: mcp.TOOL_DEFINITIONS });
    expect(byId(responses, 3).result).not.toHaveProperty("resultType");
    expect(byId(responses, 3).result?.isError).toBe(false);
    expect(byId(responses, 4).error?.code).toBe(-32601);
  });
});

// ------------------------------------------------------------------ the tools

describe("the four tools, on a fake Base", () => {
  it("ask_vault runs previewIntent from the executor and labels the answer a preview", async () => {
    const { responses } = await session([
      call(1, "ask_vault", { action: "BUY", token: "NVDAc", amount: "5", block: "1001" }),
      call(2, "ask_vault", { action: "BUY", token: "NVDAc", amount: "5", block: "1003" }),
      call(3, "ask_vault", { action: "BUY", token: "NVDAc", amount: "5", rpc: "https://evil.example" }),
      call(4, "ask_vault", { action: "BUY", amount: "5" }),
    ]);
    const closed = structured(byId(responses, 1));
    expect(closed).toMatchObject({ check: "preview", allowed: false, reason: 6, reasonName: "MARKET_CLOSED", from: EXECUTOR, block: { number: 1001 } });
    expect(closed.intent).toMatchObject({ action: "BUY", actionId: 0, token: guard.TOKENS.NVDAc.toLowerCase(), amount: "5000000" });
    expect(closed.provenance).toBe("PREVIEW · eth_call at block 1001 · not a Decision");
    expect(structured(byId(responses, 2))).toMatchObject({ allowed: true, reason: 0, reasonName: "OK", provenance: "PREVIEW · eth_call at block 1003 · not a Decision" });
    expect(toolError(byId(responses, 3))).toContain('takes no argument "rpc"');
    expect(toolError(byId(responses, 4))).toContain("--token is required for BUY");
  });

  it("ask_vault hands its answer to draft_brief as /ask does: the same editable brief, never sent (P0-10)", async () => {
    const { responses } = await session([
      call(1, "ask_vault", { action: "BUY", token: "NVDAc", amount: "5", block: "1001" }),
      call(2, "ask_vault", { action: "SELL", token: "AAPLc", raw: "1", block: "1003" }),
    ]);
    const closed = structured(byId(responses, 1));
    expect(closed.nextStep).toEqual({
      tool: "draft_brief",
      text: briefFromCheck({ action: "BUY", symbol: "NVDAc", amount: "5" }, "MARKET_CLOSED"),
      note: mcp.NEXT_STEP_NOTE,
    });
    expect(closed.nextStep.text).toContain("Refused · Market closed (MARKET_CLOSED)");
    // A raw amount is the onchain integer: the brief leaves the amount out rather than misstate it.
    expect(structured(byId(responses, 2)).nextStep.text).toBe(briefFromCheck({ action: "SELL", symbol: "AAPLc", amount: null }, "OK"));
    expect(mcp.NEXT_STEP_NOTE).toMatch(/edit/);
    expect(mcp.NEXT_STEP_NOTE).toMatch(/sends nothing|nothing is sent/i);
    // Every reason's label is the site's, so the two briefs agree word for word.
    expect(guard.REASONS.slice(1).map((r: { name: string; label: string }) => [r.name, r.label])).toEqual(
      guard.REASONS.slice(1).map((r: { name: string }) => [r.name, REASON_LABEL[r.name as ReasonCode]]),
    );
    for (const [symbol, company] of Object.entries(mcp.COMPANIES)) expect(company).toBe(companyName(symbol));
  });

  it("market_session names the next 09:30 open as the site's calendar does, over holidays and daylight saving", async () => {
    const blocks = Object.keys(BLOCKS);
    const { responses } = await session([...blocks.map((b, i) => call(i, "market_session", { block: b })), call(99, "market_session", { block: "1003", at: "2026-12-24T19:00:00Z" })]);
    blocks.forEach((b, i) => {
      const s = structured(byId(responses, i));
      const at = BLOCKS[Number(b)]!;
      expect(s.open).toBe(regularSession(at).open);
      expect(s.provenance).toBe(`MarketCalendar by eth_call at block ${b}`);
      const next = nextOpen(at);
      expect(s.nextOpen).toEqual({
        session: "REGULAR",
        unix: next,
        utc: new Date(next * 1000).toISOString(),
        et: `${isoOfDay(localTime(next).etDay)} 09:30`,
        weekday: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][localTime(next).weekday],
      });
    });
    expect(structured(byId(responses, 0)).nextOpen.utc).toBe("2026-11-27T14:30:00.000Z"); // past Thanksgiving
    expect(structured(byId(responses, 3)).nextOpen.utc).toBe("2026-11-02T14:30:00.000Z"); // 09:30 EST
    expect(structured(byId(responses, 5)).nextOpen.utc).toBe("2027-03-15T13:30:00.000Z"); // 09:30 EDT
    const eve = structured(byId(responses, 99));
    expect(eve).toMatchObject({ open: false, closedBecause: "early-close", earlyClose: "13:00" });
    expect(eve.nextOpen.utc).toBe("2026-12-28T14:30:00.000Z"); // past Christmas and the weekend
  });

  it("read_decision prints what verify.mjs prints for the same transaction", async () => {
    const { responses } = await session([call(1, "read_decision", { tx: TX }), call(2, "read_decision", { tx: TX, journal: ["journal/2026-11-27.jsonl"] })]);
    const lines: string[] = [];
    const errors: string[] = [];
    const exit = await verifyScript.main([`--tx=${TX}`, `--rpc=${rpcUrl}`], {
      out: (s: string) => lines.push(s),
      err: (s: string) => errors.push(s),
      fetchImpl: loopbackFetch,
    });
    expect(exit, errors.join(" ")).toBe(0);
    expect(structured(byId(responses, 1))).toEqual({ tx: TX, verdict: "PASS", exitCode: 0, lines });
    expect(lines).toContain("PASS decision  the Decision log's rationaleHash is the intent's");
    expect(toolError(byId(responses, 2))).toContain("journal[0]");
  });

  it("draft_brief returns the site's calldata, value 0 to MaatInbox, and an /ask link with the text in its fragment", async () => {
    const texts = ["Hold more USDC before the long weekend?", "日本株も見て 🚀", "x".repeat(MAX_BRIEF_BYTES), "two\nlines", `a${String.fromCodePoint(0x202e)}b`];
    const { responses } = await session([...texts.map((text, i) => call(i, "draft_brief", { text })), call(10, "draft_brief", { text: "x".repeat(MAX_BRIEF_BYTES + 1) }), call(11, "draft_brief", { text: "" })]);
    const inbox = inboxDeployment(docsData.deployments);
    texts.forEach((text, i) => {
      const d = structured(byId(responses, i));
      expect(d).toMatchObject({ chainId: 8453, to: inbox!.inbox, value: "0x0", bytes: new TextEncoder().encode(text).length, builderCode: mcp.BUILDER_CODE });
      expect(d.data).toBe(briefTxData(text, erc8021Suffix(mcp.BUILDER_CODE)));
      const url = new URL(d.askUrl);
      expect(`${url.origin}${url.pathname}`).toBe("https://maatonbase.xyz/ask");
      expect(url.search).toBe("");
      expect(briefFromFragment(url.hash)).toBe(plainBriefText(text));
      expect("warning" in d).toBe(plainBriefText(text) !== text);
    });
    expect(toolError(byId(responses, 10))).toContain("longer than 280");
    expect(toolError(byId(responses, 11))).toContain("text is empty");
  });

  it("makes only read calls, and none on bad input", async () => {
    methods.length = 0;
    await session([call(1, "ask_vault", { action: "FLY" }), call(2, "market_session", { at: "tomorrow" }), call(3, "draft_brief", { text: "hi" })]);
    expect(methods).toEqual([]);
    await session([call(1, "ask_vault", { action: "SELL", token: "NVDAc", raw: "1" }), call(2, "market_session", {}), call(3, "read_decision", { tx: TX })]);
    expect(new Set(methods)).toEqual(new Set(["eth_getBlockByNumber", "eth_call", "eth_getTransactionByHash", "eth_getTransactionReceipt"]));
  });
});

// ------------------------------------------------------------------ in process

describe("createServer", () => {
  it("drops the answer to a request the client cancelled while it ran", async () => {
    let release = () => {};
    const held = new Promise<void>((r) => (release = r));
    const fetchImpl = (async (url: string, init: RequestInit) => {
      await held;
      return loopbackFetch(url, init);
    }) as typeof fetch;
    const server = mcp.createServer({ env: { MAAT_GUARD_RPC_URL: rpcUrl }, fetchImpl });
    const pending = server.handle(call(1, "market_session", { block: "1001" }));
    await server.handle({ jsonrpc: "2.0", method: "notifications/cancelled", params: { requestId: 1 } });
    release();
    expect(await pending).toBeNull();
    const again = (await server.handle(call(1, "market_session", { block: "1001" }))) as Response | null;
    expect(again?.result?.isError, JSON.stringify(again?.result?.content)).toBe(false);
  });
});

// ------------------------------------------------------------------ the file

describe("mcp.mjs, the file", () => {
  const src = readRepo("skills/maat-market-guard/scripts/mcp.mjs");

  it("imports only Node.js built-ins and the plugin's own two scripts", () => {
    const from = [...src.matchAll(/^import [^;]* from "([^"]+)";$/gm)].map((m) => m[1]);
    expect(from.length).toBeGreaterThan(0);
    for (const f of from) expect(f).toMatch(/^(node:[a-z_/]+|\.\/check\.mjs|\.\/verify\.mjs)$/);
  });

  it("calls the calendar's etOffsetSeconds and the inbox's brief by their selectors", () => {
    expect(src).toContain(`const ET_OFFSET_SELECTOR = "${toFunctionSelector("etOffsetSeconds(uint256)")}";`);
    expect(src).toContain(`const BRIEF_SELECTOR = "${toFunctionSelector("brief(string)")}";`);
    expect(readRepo("contracts/src/MarketCalendar.sol")).toContain("function etOffsetSeconds(uint256 ts) public pure returns (uint256)");
  });

  it("never asks a wallet or a node to sign or send", () => {
    expect(src).not.toMatch(/eth_send|eth_sign|personal_sign|signTypedData|privateKey|wallet_sendCalls/i);
  });

  it("sends tool definitions as large as the README says", () => {
    const bytes = Buffer.byteLength(JSON.stringify(mcp.TOOL_DEFINITIONS));
    expect(readRepo("README.md").replace(/\s+/g, " ")).toContain(`as \`tools/list\` sends them, are ${bytes.toLocaleString("en-US")} bytes of JSON`);
  });

  it("drafts briefs for the deployed MaatInbox with the Builder Code on the vault's first Decision", () => {
    expect(mcp.INBOX).toBe(inboxDeployment(docsData.deployments)!.inbox);
    const first = txs["0xdfdb6739912a73542d90129bd7269a939dc8b2d47a869f56d9ab5e3a02e86c3b"]!;
    expect(first.from).toBe(decisionTxs.owner);
    expect(suffixCode(first.input)).toBe(mcp.BUILDER_CODE);
    expect(mcp.CHAIN_ID).toBe(8453);
    expect(mcp.MAX_BRIEF_BYTES).toBe(MAX_BRIEF_BYTES);
  });
});
