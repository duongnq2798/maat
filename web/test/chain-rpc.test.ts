// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { createLedgerClient, DEFAULT_RPCS, LOGS_PER_REQUEST } from "@/lib/chain/rpc";
import { createRpcMemo } from "@/lib/chain/rpc-memo";
import { createPace } from "@/lib/chain/rpc-pace";
import { scanLogs } from "@/lib/chain/scan";
import { FAKE_VAULT } from "./helpers/fake-ledger";

// The real viem transport stack under createLedgerClient, with fetch replaced: each endpoint answers HTTP 200 and
// puts its refusals in the JSON-RPC error field, as public RPCs do.
type Rpc = { id: number; method: string; params: unknown[] };
type Answer = { result: unknown } | { error: { code: number; message: string } };

const PUBLICNODE = DEFAULT_RPCS[0];
const BASE_ORG = DEFAULT_RPCS[1];
// mainnet.base.org refuses eth_getLogs over more than 200 blocks, which no scan chunk is.
const baseOrg = (rpc: Rpc): Answer =>
  rpc.method === "eth_getLogs" ? { error: { code: -32000, message: "eth_getLogs is limited to a 200 range" } } : { result: "0x10" };

function fakeRpcs(answer: Record<string, (rpc: Rpc) => Answer>) {
  const seen: { url: string; method: string }[] = [];
  /** Each HTTP request: its URL and the methods of the JSON-RPC calls it carried. */
  const requests: { url: string; methods: string[] }[] = [];
  vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit) => {
    // The fragment the logs' queue carries (lib/chain/rpc.ts logsApart) never reaches the server.
    const url = String(input instanceof Request ? input.url : input).replace(/#.*$/, "").replace(/\/$/, "");
    const body = JSON.parse(String(init?.body)) as Rpc | Rpc[];
    requests.push({ url, methods: (Array.isArray(body) ? body : [body]).map((r) => r.method) });
    const reply = (rpc: Rpc) => {
      seen.push({ url, method: rpc.method });
      return { jsonrpc: "2.0", id: rpc.id, ...answer[url]!(rpc) };
    };
    const out = Array.isArray(body) ? body.map(reply) : reply(body);
    return new Response(JSON.stringify(out), { status: 200, headers: { "content-type": "application/json" } });
  });
  const calls = (url: string, method: string) => seen.filter((s) => s.url === url && s.method === method).length;
  return { calls, requests };
}

const span = (rpc: Rpc) => {
  const [filter] = rpc.params as [{ fromBlock: string; toBlock: string }];
  return Number(BigInt(filter.toBlock) - BigInt(filter.fromBlock)) + 1;
};

// A fresh memo per client, so no test takes another's answers.
const scan = (client = createLedgerClient([...DEFAULT_RPCS], createRpcMemo({ storage: null }))) =>
  scanLogs({
    from: 1n,
    to: 99_999n,
    minSpan: 6_250n,
    maxFailed: 3,
    getLogs: async (r) => client.getLogs({ address: FAKE_VAULT, fromBlock: r.from, toBlock: r.to }),
  });

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("createLedgerClient", () => {
  it("treats a rate limit inside HTTP 200 as a failed chunk: no split, no detour to an RPC that cannot serve it", async () => {
    const rpc = fakeRpcs({
      [PUBLICNODE]: (r) => (r.method === "eth_getLogs" ? { error: { code: -32005, message: "rate limit exceeded" } } : { result: "0x10" }),
      [BASE_ORG]: baseOrg,
    });
    const result = await scan();
    expect(result.scanned).toBeNull();
    expect(result.failed).toEqual([
      { from: 50_000n, to: 99_999n },
      { from: 1n, to: 49_999n },
    ]);
    expect(rpc.calls(BASE_ORG, "eth_getLogs")).toBe(0);
    // Two tries per call (one retry) and the scan's own retry of each chunk: at most 4 per chunk.
    expect(rpc.calls(PUBLICNODE, "eth_getLogs")).toBeLessThanOrEqual(8);
  }, 20_000);

  it("splits a chunk the RPC refuses for its range, and reads it all", async () => {
    const rpc = fakeRpcs({
      [PUBLICNODE]: (r) =>
        r.method !== "eth_getLogs"
          ? { result: "0x10" }
          : span(r) > 25_000
            ? { error: { code: -32000, message: "exceed maximum block range: 25000" } }
            : { result: [] },
      [BASE_ORG]: baseOrg,
    });
    const result = await scan();
    expect(result.scanned).toEqual({ from: 1n, to: 99_999n });
    expect(result.failed).toEqual([]);
    expect(rpc.calls(BASE_ORG, "eth_getLogs")).toBe(0);
  }, 20_000);

  it("batches eth_getLogs LOGS_PER_REQUEST to a request, apart from every other read", async () => {
    // base-rpc.publicnode.com serves the eth_getLogs of one batch one after another, so a batch of them stays small.
    const rpc = fakeRpcs({ [PUBLICNODE]: (r) => (r.method === "eth_getLogs" ? { result: [] } : { result: "0x10" }), [BASE_ORG]: baseOrg });
    const client = createLedgerClient([...DEFAULT_RPCS], createRpcMemo({ storage: null }));
    const windows = Array.from({ length: 2 * LOGS_PER_REQUEST }, (_, i) => ({ fromBlock: BigInt(i * 50_000 + 1), toBlock: BigInt((i + 1) * 50_000) }));
    await Promise.all([
      ...windows.map((w) => client.getLogs({ address: FAKE_VAULT, ...w })),
      ...Array.from({ length: 6 }, (_, i) => client.getBytecode({ address: `0x${(i + 1).toString(16).padStart(40, "0")}` })),
    ]);
    const logs = rpc.requests.filter((r) => r.methods.includes("eth_getLogs"));
    expect(logs).toHaveLength(2);
    expect(logs.every((r) => r.url === PUBLICNODE && r.methods.length === LOGS_PER_REQUEST && r.methods.every((m) => m === "eth_getLogs"))).toBe(true);
    const others = rpc.requests.filter((r) => !r.methods.includes("eth_getLogs"));
    expect(others).toHaveLength(1);
    expect(others[0]!.methods.length).toBeGreaterThan(1);
  }, 20_000);

  it("asks once per page session for a window of logs the ledger and the team trace both read", async () => {
    const rpc = fakeRpcs({ [PUBLICNODE]: (r) => (r.method === "eth_getLogs" ? { result: [] } : { result: "0x100000" }), [BASE_ORG]: baseOrg });
    const memo = createRpcMemo({ storage: null });
    const ledger = createLedgerClient([...DEFAULT_RPCS], memo);
    await ledger.getBlockNumber();
    await ledger.getLogs({ address: FAKE_VAULT, fromBlock: 1n, toBlock: 49_999n });
    // The trace's raw request: the address lowercased and no topics, on another client of the same page.
    const trace = createLedgerClient([...DEFAULT_RPCS], memo) as unknown as { request: (a: unknown) => Promise<unknown> };
    await trace.request({ method: "eth_getLogs", params: [{ address: FAKE_VAULT.toLowerCase(), fromBlock: "0x1", toBlock: "0xc34f" }] });
    expect(rpc.calls(PUBLICNODE, "eth_getLogs")).toBe(1);
  }, 20_000);

  it("sends the eth_getLogs requests of every client sharing a pace no more than its limit at a time", async () => {
    let inFlight = 0;
    let most = 0;
    let logsRequests = 0;
    vi.stubGlobal("fetch", async (_input: string | URL | Request, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as Rpc | Rpc[];
      const calls = Array.isArray(body) ? body : [body];
      const logs = calls.some((c) => c.method === "eth_getLogs");
      if (logs) {
        logsRequests++;
        most = Math.max(most, ++inFlight);
        await new Promise((r) => setTimeout(r, 15));
        inFlight--;
      }
      const out = calls.map((c) => ({ jsonrpc: "2.0", id: c.id, result: c.method === "eth_getLogs" ? [] : "0x10" }));
      return new Response(JSON.stringify(Array.isArray(body) ? out : out[0]), { status: 200, headers: { "content-type": "application/json" } });
    });
    const pace = createPace({ maxInFlight: 2 });
    const clients = [0, 1, 2].map(() => createLedgerClient([...DEFAULT_RPCS], createRpcMemo({ storage: null }), () => pace));
    const windows = Array.from({ length: 6 * LOGS_PER_REQUEST }, (_, i) => ({ fromBlock: BigInt(i * 50_000 + 1), toBlock: BigInt((i + 1) * 50_000) }));
    await Promise.all(windows.map((w, i) => clients[i % 3]!.getLogs({ address: FAKE_VAULT, ...w })));
    expect(logsRequests).toBeGreaterThanOrEqual(6);
    expect(most).toBe(2);
  }, 20_000);

  it("cools the logs' pace when the RPC answers HTTP 429, and reads the window on the retry", async () => {
    let n = 0;
    vi.stubGlobal("fetch", async (_input: string | URL | Request, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as Rpc | Rpc[];
      const calls = Array.isArray(body) ? body : [body];
      if (calls.some((c) => c.method === "eth_getLogs") && n++ === 0) {
        return new Response(JSON.stringify(calls.map((c) => ({ jsonrpc: "2.0", id: c.id, error: { code: -32005, message: "Rate limit exceeded" } }))), {
          status: 429,
          headers: { "content-type": "application/json", "retry-after": "0.05" },
        });
      }
      const out = calls.map((c) => ({ jsonrpc: "2.0", id: c.id, result: c.method === "eth_getLogs" ? [] : "0x10" }));
      return new Response(JSON.stringify(Array.isArray(body) ? out : out[0]), { status: 200, headers: { "content-type": "application/json" } });
    });
    const pace = createPace({ maxInFlight: 4 });
    const client = createLedgerClient([...DEFAULT_RPCS], createRpcMemo({ storage: null }), () => pace);
    await expect(client.getLogs({ address: FAKE_VAULT, fromBlock: 1n, toBlock: 50_000n })).resolves.toEqual([]);
    expect(n).toBe(2);
    // Halved by the 429, and one place earned back by the answer after the cool-down.
    expect(pace.state.limit).toBe(3);
  }, 20_000);

  it("still falls back to mainnet.base.org for the other reads", async () => {
    const rpc = fakeRpcs({
      [PUBLICNODE]: () => ({ error: { code: -32603, message: "internal error" } }),
      [BASE_ORG]: baseOrg,
    });
    await expect(createLedgerClient([...DEFAULT_RPCS]).getBlockNumber()).resolves.toBe(16n);
    expect(rpc.calls(BASE_ORG, "eth_blockNumber")).toBeGreaterThan(0);
  }, 20_000);
});
