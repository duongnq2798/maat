// @vitest-environment node
import { describe, expect, it } from "vitest";
import { memoryStorage } from "@/lib/chain/cache";
import { createRpcMemo, MEMO_STORAGE_KEY } from "@/lib/chain/rpc-memo";

const hex = (n: number) => `0x${n.toString(16)}`;
const HEAD = 1_000_000;
const logs = (from: number, to: number, address = "0x00000000000000000000000000000000000000Aa") => ({
  method: "eth_getLogs",
  params: [{ address, fromBlock: hex(from), toBlock: hex(to) }],
});
const tx = (method: string, block: number | null) => ({ method, params: [`0x${"ab".repeat(32)}`], answer: block === null ? null : { blockNumber: hex(block) } });

/** A memo with the head known, and a counter of the requests that reached the RPC. */
function setUp(storage: Storage | null = null) {
  const memo = createRpcMemo({ storage, safety: 150n });
  let sent = 0;
  const ask = (args: { method: string; params?: unknown }, answer: unknown = []) =>
    memo.request(args, async () => {
      sent += 1;
      return structuredClone(answer);
    });
  return { memo, ask, sent: () => sent };
}

describe("createRpcMemo", () => {
  it("asks once for a window of logs at least 150 blocks below the head, whatever case the address is in", async () => {
    const { ask, sent } = setUp();
    await ask({ method: "eth_blockNumber" }, hex(HEAD));
    const first = await ask(logs(900_000, 949_999), [{ logIndex: "0x0" }]);
    const again = await ask(logs(900_000, 949_999, "0x00000000000000000000000000000000000000AA"), [{ logIndex: "0x9" }]);
    expect(again).toEqual(first);
    expect(sent()).toBe(2);
  });

  it("shares one request in flight for identical windows near the head, and asks again once it settled", async () => {
    const { ask, sent } = setUp();
    await ask({ method: "eth_blockNumber" }, hex(HEAD));
    await Promise.all([ask(logs(950_000, HEAD)), ask(logs(950_000, HEAD))]);
    expect(sent()).toBe(2);
    await ask(logs(950_000, HEAD));
    expect(sent()).toBe(3);
  });

  it("never keeps a failed request, so a retry reaches the RPC", async () => {
    const memo = createRpcMemo({ storage: null });
    await memo.request({ method: "eth_blockNumber" }, async () => hex(HEAD));
    let sent = 0;
    const fail = () =>
      memo.request(logs(1, 49_999), async () => {
        sent += 1;
        throw new Error("HTTP 429");
      });
    await expect(fail()).rejects.toThrow("HTTP 429");
    await expect(fail()).rejects.toThrow("HTTP 429");
    expect(sent).toBe(2);
  });

  it("keeps a mined transaction and its receipt, but not one still pending or in the newest blocks", async () => {
    const { ask, sent } = setUp();
    await ask({ method: "eth_blockNumber" }, hex(HEAD));
    const mined = tx("eth_getTransactionReceipt", 10);
    await ask(mined, mined.answer);
    await ask(mined, mined.answer);
    expect(sent()).toBe(2);
    const pending = tx("eth_getTransactionByHash", null);
    await ask(pending, pending.answer);
    await ask(pending, pending.answer);
    expect(sent()).toBe(4);
    const fresh = tx("eth_getTransactionByHash", HEAD - 3);
    await ask(fresh, fresh.answer);
    await ask(fresh, fresh.answer);
    expect(sent()).toBe(6);
  });

  it("keeps nothing while it has seen no head", async () => {
    const { ask, sent } = setUp();
    await ask(logs(1, 49_999));
    await ask(logs(1, 49_999));
    expect(sent()).toBe(2);
  });

  it("starts the next page, or another tab, from the whole windows kept in localStorage", async () => {
    const storage = memoryStorage();
    const one = setUp(storage);
    await one.ask({ method: "eth_blockNumber" }, hex(HEAD));
    await one.ask(logs(900_000, 949_999), [{ logIndex: "0x1" }]);
    await new Promise((r) => setTimeout(r, 0));
    expect(storage.getItem(MEMO_STORAGE_KEY)).toContain("949999");
    const two = setUp(storage);
    await two.ask({ method: "eth_blockNumber" }, hex(HEAD + 10));
    expect(await two.ask(logs(900_000, 949_999), [])).toEqual([{ logIndex: "0x1" }]);
    expect(two.sent()).toBe(1);
  });

  it("keeps a window that ends at the head of its time in memory only: no later read asks for it again", async () => {
    const storage = memoryStorage();
    const one = setUp(storage);
    await one.ask({ method: "eth_blockNumber" }, hex(HEAD));
    await one.ask(logs(950_000, 950_123), []);
    await one.ask(logs(950_000, 950_123), []);
    expect(one.sent()).toBe(2);
    await new Promise((r) => setTimeout(r, 0));
    expect(storage.getItem(MEMO_STORAGE_KEY)).toBeNull();
  });

  it("cuts the stored windows to the ones this page asked for when the store grows too big", async () => {
    const storage = memoryStorage();
    const old: Record<string, unknown> = {};
    for (let i = 0; i < 60; i++) old[`logs:${JSON.stringify(["0xold", [], String(i * 50_000), String(i * 50_000 + 49_999)])}`] = [{ data: "0x" + "a".repeat(40_000) }];
    storage.setItem(MEMO_STORAGE_KEY, JSON.stringify(old));
    const one = setUp(storage);
    await one.ask({ method: "eth_blockNumber" }, hex(HEAD));
    await one.ask(logs(900_000, 949_999), [{ logIndex: "0x1" }]);
    await new Promise((r) => setTimeout(r, 0));
    const kept = JSON.parse(storage.getItem(MEMO_STORAGE_KEY)!) as Record<string, unknown>;
    expect(Object.keys(kept)).toHaveLength(1);
    expect(Object.keys(kept)[0]).toContain("949999");
  });

  it("passes every other method and a block tag such as latest straight through", async () => {
    const { ask, sent } = setUp();
    await ask({ method: "eth_blockNumber" }, hex(HEAD));
    const latest = { method: "eth_getLogs", params: [{ fromBlock: hex(1), toBlock: "latest" }] };
    await ask(latest);
    await ask(latest);
    await ask({ method: "eth_call", params: [{}, "latest"] }, "0x");
    await ask({ method: "eth_call", params: [{}, "latest"] }, "0x");
    expect(sent()).toBe(5);
  });
});
