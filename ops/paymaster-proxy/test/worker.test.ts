import { describe, expect, it } from "vitest";
import { handle, scrub, secretsOf, UNAVAILABLE } from "../src/handler.js";
import { validateRpc } from "../src/validate.js";
import { readConfig } from "../src/config.js";
import {
  NOON,
  OTHER,
  SENDER,
  UPSTREAM,
  briefData,
  execute,
  fakeNamespace,
  fakeUpstream,
  initCodeFor,
  post,
  rpcBody,
  setup,
  userOpV06,
} from "./helpers.js";

const brief = (sender: string = SENDER, method = "pm_getPaymasterData", id: unknown = 1) =>
  rpcBody(userOpV06(execute(briefData("Watch NVDA into earnings.")), { sender }), { method, id });
const nth = (i: number) => "0x" + (i + 0x1000).toString(16).padStart(40, "0");

async function call(ctx: ReturnType<typeof setup>, body: unknown) {
  const response = await handle(post(body), ctx.env, ctx.deps);
  return { response, json: (await response.json()) as Record<string, any> };
}

async function getStatus(ctx: ReturnType<typeof setup>, query = "") {
  const response = await handle(new Request(`https://maat-paymaster.example.workers.dev/${query}`), ctx.env, ctx.deps);
  return { response, json: (await response.json()) as Record<string, any> };
}

describe("forwarding", () => {
  it("forwards a valid pm_getPaymasterData unchanged and returns the upstream result", async () => {
    const ctx = setup();
    const body = brief();
    const { json, response } = await call(ctx, body);
    expect(response.status).toBe(200);
    expect(json).toEqual({ jsonrpc: "2.0", id: 1, result: { paymasterAndData: "0x" + "ef".repeat(40) } });
    expect(ctx.upstream.calls).toHaveLength(1);
    expect(ctx.upstream.calls[0]!.url).toBe(UPSTREAM);
    expect(ctx.upstream.calls[0]!.body).toEqual(body);
  });

  it("adds the ERC-7677 sponsor name to the stub, and does not count the stub", async () => {
    const ctx = setup();
    for (let i = 0; i < 5; i++) {
      const { json } = await call(ctx, brief(SENDER, "pm_getPaymasterStubData"));
      expect(json.result).toEqual({ paymasterAndData: "0x" + "cd".repeat(20), isFinal: false, sponsor: { name: "Maat" } });
    }
    expect((await getStatus(ctx, `?sender=${SENDER}`)).json).toEqual({ ok: true });
  });

  it("marks the stub as not final, so the wallet always comes back through the counted pm_getPaymasterData", async () => {
    const ctx = setup({
      upstream: fakeUpstream((body) => ({ jsonrpc: "2.0", id: body.id, result: { paymasterAndData: "0x12", isFinal: true } })),
    });
    const { json } = await call(ctx, brief(SENDER, "pm_getPaymasterStubData"));
    expect(json.result).toEqual({ paymasterAndData: "0x12", isFinal: false, sponsor: { name: "Maat" } });
  });

  it("never forwards a request that fails a check, nor any other method", async () => {
    const ctx = setup();
    const bad = [
      { ...brief(), method: "eth_sendUserOperation" },
      rpcBody(userOpV06(execute(briefData("x"), OTHER))),
      rpcBody(userOpV06(execute(briefData("x")), { initCode: initCodeFor(OTHER) })),
      [brief()],
    ];
    for (const body of bad) {
      const { json } = await call(ctx, body);
      expect(json.error.code).toBeLessThan(0);
    }
    expect(ctx.upstream.calls).toHaveLength(0);
  });

  it("answers a body that is not JSON, or too large, without forwarding", async () => {
    const ctx = setup();
    expect((await call(ctx, "{not json")).json.error.code).toBe(-32700);
    const big = await handle(post("x".repeat(70_000)), ctx.env, ctx.deps);
    expect(big.status).toBe(413);
    expect(ctx.upstream.calls).toHaveLength(0);
  });

  it("forwards the parsed request, so a duplicate key cannot mean one thing here and another upstream", async () => {
    const ctx = setup();
    const good = JSON.stringify(brief());
    const twice = good.replace('"method":"pm_getPaymasterData"', '"method":"eth_sendUserOperation","method":"pm_getPaymasterData"');
    await call(ctx, twice);
    expect(ctx.upstream.calls[0]!.body).toMatchObject({ method: "pm_getPaymasterData" });
    expect(JSON.stringify(ctx.upstream.calls[0]!.body)).not.toContain("eth_sendUserOperation");
  });
});

describe("caps", () => {
  it("signs a sender's 3rd and refuses the 4th, with a plain reason", async () => {
    const ctx = setup();
    for (let i = 0; i < 3; i++) expect((await call(ctx, brief())).json.result).toBeDefined();
    const { json } = await call(ctx, brief());
    expect(json.error.message).toMatch(/covered this account's 3 briefs for today/);
    expect(ctx.upstream.calls).toHaveLength(3);
    expect((await getStatus(ctx, `?sender=${SENDER}`)).json).toEqual({ ok: false, reason: "sender-cap" });
    expect((await getStatus(ctx, `?sender=${OTHER}`)).json).toEqual({ ok: true });
  });

  it("signs the 15th of the day and refuses the 16th", async () => {
    const ctx = setup();
    for (let i = 0; i < 15; i++) expect((await call(ctx, brief(nth(i)))).json.result).toBeDefined();
    const { json } = await call(ctx, brief(nth(15)));
    expect(json.error.message).toMatch(/covered today's 15 briefs/);
    expect((await getStatus(ctx)).json).toEqual({ ok: false, reason: "day-cap" });
  });

  it("starts again at UTC midnight", async () => {
    const ctx = setup({ now: Date.UTC(2026, 11, 6, 23, 59, 59, 999) });
    for (let i = 0; i < 3; i++) await call(ctx, brief());
    expect((await call(ctx, brief())).json.error).toBeDefined();
    ctx.clock.now = Date.UTC(2026, 11, 7, 0, 0, 0, 0);
    expect((await call(ctx, brief())).json.result).toBeDefined();
    expect([...ctx.namespace.days.keys()]).toEqual(["2026-12-06", "2026-12-07"]);
  });

  it("lets 10 parallel requests from one sender through exactly 3 times", async () => {
    const ctx = setup({ namespace: fakeNamespace({ jitter: true }), upstream: fakeUpstream(undefined, { jitter: true }) });
    const results = await Promise.all(Array.from({ length: 10 }, (_, i) => call(ctx, brief(SENDER, "pm_getPaymasterData", i))));
    expect(results.filter((r) => r.json.result).length).toBe(3);
    expect(ctx.upstream.calls).toHaveLength(3);
  });

  it("lets 20 parallel requests from 20 senders through exactly 15 times", async () => {
    const ctx = setup({ namespace: fakeNamespace({ jitter: true }), upstream: fakeUpstream(undefined, { jitter: true }) });
    const results = await Promise.all(Array.from({ length: 20 }, (_, i) => call(ctx, brief(nth(i), "pm_getPaymasterData", i))));
    expect(results.filter((r) => r.json.result).length).toBe(15);
    expect(ctx.upstream.calls).toHaveLength(15);
  });

  it("gives a slot back when the upstream does not sign", async () => {
    const refuse = fakeUpstream((body) => ({ jsonrpc: "2.0", id: body.id, error: { code: -32000, message: "max per user op spend limit" } }));
    const ctx = setup({ upstream: refuse });
    for (let i = 0; i < 5; i++) expect((await call(ctx, brief())).json.error.message).toMatch(/max per user op spend limit/);
    expect((await getStatus(ctx, `?sender=${SENDER}`)).json).toEqual({ ok: true });
  });

  it("follows PER_SENDER_MAX and DAILY_MAX from the environment", async () => {
    const ctx = setup({ env: { PER_SENDER_MAX: "1", DAILY_MAX: "2" } });
    expect((await call(ctx, brief(nth(1)))).json.result).toBeDefined();
    expect((await call(ctx, brief(nth(1)))).json.error.message).toMatch(/account's 1 briefs/);
    expect((await call(ctx, brief(nth(2)))).json.result).toBeDefined();
    expect((await call(ctx, brief(nth(3)))).json.error.message).toMatch(/today's 2 briefs/);
  });

  it("fails closed when the counter cannot be reached", async () => {
    const ctx = setup({ namespace: fakeNamespace({ broken: true }) });
    expect((await call(ctx, brief())).json.error.code).toBe(UNAVAILABLE);
    expect(ctx.upstream.calls).toHaveLength(0);
    expect((await getStatus(ctx)).json).toEqual({ ok: false, reason: "unavailable" });
  });
});

describe("switches", () => {
  it("SPONSOR_OFF refuses every call within one request, stub included, and the status says off", async () => {
    const ctx = setup({ env: { SPONSOR_OFF: "1" } });
    expect((await call(ctx, brief())).json.error.message).toMatch(/switched off/);
    expect((await call(ctx, brief(SENDER, "pm_getPaymasterStubData"))).json.error.message).toMatch(/switched off/);
    expect(ctx.upstream.calls).toHaveLength(0);
    expect((await getStatus(ctx, `?sender=${SENDER}`)).json).toEqual({ ok: false, reason: "off" });
  });

  it("refuses everything while the upstream secret is unset", async () => {
    const ctx = setup({ env: { UPSTREAM_PAYMASTER_URL: undefined } });
    expect((await call(ctx, brief())).json.error.code).toBe(UNAVAILABLE);
    expect((await getStatus(ctx)).json).toEqual({ ok: false, reason: "unavailable" });
  });

  it("refuses everything when a var is malformed", async () => {
    const ctx = setup({ env: { DAILY_MAX: "lots" } });
    expect((await call(ctx, brief())).json.error.code).toBe(UNAVAILABLE);
    expect(ctx.upstream.calls).toHaveLength(0);
  });
});

describe("the upstream URL never leaks", () => {
  const key = new URL(UPSTREAM).pathname.split("/").pop()!;

  it("from an upstream error whose message holds the URL or the key", async () => {
    const messages = [
      `request to ${UPSTREAM} failed`,
      `invalid key ${key}`,
      `bad project ${key.toLowerCase()} at ${UPSTREAM.toUpperCase()}`,
      `see https://elsewhere.example/docs?ref=${encodeURIComponent(UPSTREAM)}`,
    ];
    for (const message of messages) {
      const ctx = setup({ upstream: fakeUpstream((body) => ({ jsonrpc: "2.0", id: body.id, error: { code: -32001, message, data: UPSTREAM } })) });
      const { response, json } = await call(ctx, brief());
      const text = JSON.stringify(json);
      expect(text.toLowerCase()).not.toContain(key.toLowerCase());
      expect(text).not.toContain("paymaster.example.test");
      expect(json.error.code).toBe(-32001);
      expect(response.headers.get("access-control-allow-origin")).toBe("*");
    }
  });

  it("from a result that echoes it, a non-JSON answer or a network error", async () => {
    const answers = [
      (body: Record<string, unknown>) => ({ jsonrpc: "2.0", id: body.id, result: { paymasterAndData: "0x", note: UPSTREAM } }),
      () => `<html>502 from ${UPSTREAM}</html>`,
      () => {
        throw new TypeError(`fetch failed: ${UPSTREAM}`);
      },
    ];
    for (const answer of answers) {
      const ctx = setup({ upstream: fakeUpstream(answer) });
      const { json } = await call(ctx, brief());
      expect(JSON.stringify(json).toLowerCase()).not.toContain(key.toLowerCase());
      expect(json.error.code).toBe(UNAVAILABLE);
    }
  });

  it("scrub keeps a useful reason and drops every URL", () => {
    expect(scrub("target address not in allowed contracts", UPSTREAM)).toBe("target address not in allowed contracts");
    expect(scrub(`x ${UPSTREAM} y`, UPSTREAM)).not.toMatch(/https?:|FakeTestOnlyKey/i);
    expect(scrub("a".repeat(400), UPSTREAM)).toHaveLength(300);
    expect(secretsOf(UPSTREAM)).toContain(key);
  });
});

describe("HTTP", () => {
  it("answers the CORS preflight from any origin", async () => {
    const ctx = setup();
    const response = await handle(
      new Request("https://maat-paymaster.example.workers.dev/", {
        method: "OPTIONS",
        headers: { origin: "https://keys.coinbase.com", "access-control-request-method": "POST", "access-control-request-headers": "content-type" },
      }),
      ctx.env,
      ctx.deps,
    );
    expect(response.status).toBe(204);
    expect(response.headers.get("access-control-allow-origin")).toBe("*");
    expect(response.headers.get("access-control-allow-methods")).toContain("POST");
    expect(response.headers.get("access-control-allow-headers")).toBe("*");
    expect(response.headers.get("access-control-allow-credentials")).toBeNull();
  });

  it("puts CORS and no-store on every answer, and refuses other paths and methods", async () => {
    const ctx = setup();
    const ok = await getStatus(ctx);
    expect(ok.response.headers.get("access-control-allow-origin")).toBe("*");
    expect(ok.response.headers.get("cache-control")).toBe("no-store");
    expect((await handle(new Request("https://x.workers.dev/other"), ctx.env, ctx.deps)).status).toBe(404);
    expect((await handle(new Request("https://x.workers.dev/", { method: "PUT", body: "{}" }), ctx.env, ctx.deps)).status).toBe(405);
  });

  it("refuses a malformed sender in the status call", async () => {
    const { response, json } = await getStatus(setup(), "?sender=0x12");
    expect(response.status).toBe(400);
    expect(json).toEqual({ ok: false, reason: "bad-sender" });
  });
});

describe("CPU", () => {
  it("validates a request well inside Workers Free's 10 ms", () => {
    const config = readConfig({});
    const body = rpcBody(userOpV06(execute(briefData("é".repeat(140))), { initCode: initCodeFor() }));
    for (let i = 0; i < 20; i++) validateRpc(body, config); // warm up
    const times: number[] = [];
    for (let i = 0; i < 200; i++) {
      const start = performance.now();
      const result = validateRpc(body, config);
      times.push(performance.now() - start);
      expect(result.ok).toBe(true);
    }
    times.sort((x, y) => x - y);
    const median = times[100]!;
    // Measured at about 0.05 ms on a laptop. The bound leaves room for a busy CI runner and still sits far under 10 ms.
    expect(median).toBeLessThan(2);
  });
});

it("uses noon on 6 Dec 2026 as the default clock in these tests", () => {
  expect(new Date(NOON).toISOString()).toBe("2026-12-06T12:00:00.000Z");
});
