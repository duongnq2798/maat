// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { memoryStorage } from "@/lib/chain/cache";
import { callsIn, createPace, pacedFetch, retryAfterMs, type PaceOptions } from "@/lib/chain/rpc-pace";

/** A pace on a hand-moved clock: timers fire only when `advance` passes them. */
function clocked(opts: Omit<PaceOptions, "now" | "setTimer"> = {}) {
  let t = 1_000_000;
  const timers: { at: number; fn: () => void }[] = [];
  const pace = createPace({
    ...opts,
    now: () => t,
    setTimer: (fn, ms) => {
      timers.push({ at: t + ms, fn });
    },
  });
  const advance = async (ms: number) => {
    const end = t + ms;
    for (;;) {
      timers.sort((a, b) => a.at - b.at);
      const next = timers[0];
      if (!next || next.at > end) break;
      timers.shift();
      t = next.at;
      next.fn();
      await flush();
    }
    t = end;
    await flush();
  };
  return { pace, advance, now: () => t };
}

const flush = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

/** A task that stays in flight until its `finish` is called. */
function held() {
  const started: number[] = [];
  const finishers: (() => void)[] = [];
  const task = (id: number) => () =>
    new Promise<number>((resolve) => {
      started.push(id);
      finishers.push(() => resolve(id));
    });
  return { started, finish: (i: number) => finishers[i]!(), task };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("createPace", () => {
  it("keeps at most maxInFlight tasks running, and starts the next one as one ends", async () => {
    const { pace } = clocked({ maxInFlight: 2 });
    const h = held();
    const results = [0, 1, 2, 3].map((i) => pace.run(h.task(i)));
    await flush();
    expect(h.started).toEqual([0, 1]);
    expect(pace.state).toMatchObject({ inFlight: 2, waiting: 2 });
    h.finish(0);
    await flush();
    expect(h.started).toEqual([0, 1, 2]);
    h.finish(1);
    h.finish(2);
    await flush();
    h.finish(3);
    await expect(Promise.all(results)).resolves.toEqual([0, 1, 2, 3]);
    expect(pace.state).toMatchObject({ inFlight: 0, waiting: 0 });
  });

  it("sends a request only when the budget holds every call it carries, and refills the budget each second", async () => {
    const { pace, advance } = clocked({ maxInFlight: 10, burst: 8, perSecond: 4 });
    const h = held();
    [0, 1, 2].forEach((i) => void pace.run(h.task(i), 4));
    await flush();
    expect(h.started).toEqual([0, 1]);
    expect(pace.state.tokens).toBe(0);
    await advance(999);
    expect(h.started).toEqual([0, 1]);
    await advance(1);
    expect(h.started).toEqual([0, 1, 2]);
  });

  it("keeps the order requests came in: a large one waiting holds back a small one behind it", async () => {
    const { pace, advance } = clocked({ maxInFlight: 10, burst: 4, perSecond: 1 });
    const h = held();
    void pace.run(h.task(0), 3);
    void pace.run(h.task(1), 4);
    void pace.run(h.task(2), 1);
    await flush();
    expect(h.started).toEqual([0]);
    await advance(3_000);
    expect(h.started).toEqual([0, 1]);
    await advance(1_000);
    expect(h.started).toEqual([0, 1, 2]);
  });

  it("spends one budget with every pace over the same storage, as tabs of one browser do", async () => {
    const storage = memoryStorage();
    const t = 5_000;
    const one = createPace({ burst: 8, perSecond: 4, storage, storageKey: "k", now: () => t });
    const two = createPace({ burst: 8, perSecond: 4, storage, storageKey: "k", now: () => t, setTimer: () => undefined });
    await one.run(() => Promise.resolve(1), 8);
    expect(two.state.tokens).toBe(0);
    let started = false;
    void two.run(async () => {
      started = true;
    }, 1);
    await flush();
    expect(started).toBe(false);
  });

  it("passes a task's error through and frees its place", async () => {
    const { pace } = clocked({ maxInFlight: 1 });
    const failing = pace.run(() => Promise.reject(new Error("boom")));
    const next = pace.run(() => Promise.resolve("next"));
    await expect(failing).rejects.toThrow("boom");
    await expect(next).resolves.toBe("next");
    const thrown = pace.run(() => {
      throw new Error("sync");
    });
    await expect(thrown).rejects.toThrow("sync");
    await expect(pace.run(() => Promise.resolve(1))).resolves.toBe(1);
  });

  it("after a 429 starts nothing for the cool-down, then keeps half as many in flight and earns them back", async () => {
    const { pace, advance } = clocked({ maxInFlight: 4, coolMs: 3_000, burst: 100, perSecond: 10 });
    pace.cool();
    expect(pace.state.limit).toBe(2);
    // The RPC's budget is spent: so is this side's copy, refilled from now.
    expect(pace.state.tokens).toBe(0);
    const h = held();
    [0, 1, 2, 3].forEach((i) => void pace.run(h.task(i)));
    await advance(2_999);
    expect(h.started).toEqual([]);
    await advance(1);
    expect(h.started).toEqual([0, 1]);
    h.finish(0);
    await flush();
    // One answered without a 429 after the cool-down: one place back.
    expect(pace.state.limit).toBe(3);
    expect(h.started).toEqual([0, 1, 2, 3]);
  });

  it("never keeps fewer than one in flight, and takes the longer of two cool-downs", async () => {
    const { pace, now } = clocked({ maxInFlight: 2, coolMs: 1_000 });
    pace.cool(5_000);
    pace.cool();
    pace.cool();
    expect(pace.state.limit).toBe(1);
    expect(pace.state.coolUntil).toBe(now() + 5_000);
  });
});

describe("callsIn", () => {
  it("counts the calls of a batch, and one for anything else", () => {
    expect(callsIn(JSON.stringify([{ id: 0 }, { id: 1 }, { id: 2 }]))).toBe(3);
    expect(callsIn(JSON.stringify({ id: 0 }))).toBe(1);
    expect(callsIn("not json")).toBe(1);
    expect(callsIn(undefined)).toBe(1);
  });
});

describe("retryAfterMs", () => {
  it("reads seconds and HTTP dates, and nothing else", () => {
    expect(retryAfterMs("2")).toBe(2_000);
    expect(retryAfterMs("0.5")).toBe(500);
    expect(retryAfterMs(new Date(10_000).toUTCString(), 4_000)).toBe(6_000);
    expect(retryAfterMs(null)).toBeNull();
    expect(retryAfterMs("soon")).toBeNull();
  });
});

describe("pacedFetch", () => {
  it("cools the pace on HTTP 429, with the RPC's Retry-After when it sends one", async () => {
    const pace = createPace({ maxInFlight: 4 });
    const replies = [new Response("{}", { status: 429, headers: { "retry-after": "2" } }), new Response("{}", { status: 200 })];
    vi.stubGlobal("fetch", async () => replies.shift()!);
    const before = Date.now();
    const res = await pacedFetch(pace)("https://rpc.example", { method: "POST" });
    expect(res.status).toBe(429);
    expect(pace.state.limit).toBe(2);
    expect(pace.state.coolUntil).toBeGreaterThanOrEqual(before + 2_000);
  });

  it("counts the time limit from when the pace sends the request, not from when it joined the line", async () => {
    const pace = createPace({ maxInFlight: 1 });
    const abortedAtSend: boolean[] = [];
    vi.stubGlobal("fetch", async (_: unknown, init?: RequestInit) => {
      abortedAtSend.push(init?.signal?.aborted ?? true);
      await new Promise((r) => setTimeout(r, 30));
      return new Response("[]", { status: 200 });
    });
    const f = pacedFetch(pace, 50);
    // The third waits about 60 ms in line, longer than its 50 ms limit, and still gets its answer.
    const all = await Promise.all([f("https://rpc.example"), f("https://rpc.example"), f("https://rpc.example")]);
    expect(all.map((r) => r.status)).toEqual([200, 200, 200]);
    expect(abortedAtSend).toEqual([false, false, false]);
  });

  it("aborts a request whose answer takes longer than the limit, and one whose caller aborts while it waits", async () => {
    const pace = createPace({ maxInFlight: 1 });
    vi.stubGlobal(
      "fetch",
      (_: unknown, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(init.signal!.reason));
        }),
    );
    const f = pacedFetch(pace, 20);
    const caller = new AbortController();
    const slow = f("https://rpc.example");
    const waiting = f("https://rpc.example", { signal: caller.signal });
    caller.abort(new DOMException("left the page", "AbortError"));
    await expect(slow).rejects.toMatchObject({ name: "TimeoutError" });
    await expect(waiting).rejects.toMatchObject({ name: "AbortError" });
  });
});
