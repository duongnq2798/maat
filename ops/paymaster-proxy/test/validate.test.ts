import { describe, expect, it } from "vitest";
import { readConfig, ENTRY_POINT_V06, MAAT_INBOX, SMART_WALLET_FACTORY_V1, SMART_WALLET_FACTORY_V1_1 } from "../src/config.js";
import { BRIEF_SELECTOR, INVALID_PARAMS, INVALID_REQUEST, validateRpc } from "../src/validate.js";
import {
  OTHER,
  OUR_SUFFIX,
  SENDER,
  WALLET_SUFFIX,
  briefData,
  execute,
  executeBatch,
  initCodeFor,
  rpcBody,
  userOpV06,
  v07Body,
} from "./helpers.js";

const config = readConfig({});
const check = (body: unknown) => validateRpc(body, config);
const accepted = (body: unknown) => {
  const result = check(body);
  expect(result, JSON.stringify(result)).toMatchObject({ ok: true });
  return result;
};
const refused = (body: unknown, reason: RegExp, code = INVALID_PARAMS) => {
  const result = check(body);
  expect(result).toMatchObject({ ok: false, code });
  if (!result.ok) expect(result.message).toMatch(reason);
};

describe("accepts a brief to MaatInbox", () => {
  it("as a v0.6 execute", () => {
    const result = accepted(rpcBody(userOpV06(execute(briefData("Watch NVDA into earnings.")))));
    expect(result).toMatchObject({ method: "pm_getPaymasterData", sender: SENDER.toLowerCase(), id: 1 });
  });

  it("as a v0.7 execute", () => {
    accepted(v07Body(execute(briefData("Watch NVDA into earnings."))));
  });

  it("as an executeBatch with one call", () => {
    accepted(rpcBody(userOpV06(executeBatch([{ target: MAAT_INBOX, value: 0n, data: briefData("one call") }]))));
  });

  it("for the stub method too", () => {
    accepted(rpcBody(userOpV06(execute(briefData("x"))), { method: "pm_getPaymasterStubData" }));
  });

  it("with our Builder Code suffix", () => {
    accepted(rpcBody(userOpV06(execute(briefData("with a suffix", OUR_SUFFIX)))));
  });

  it("with a double suffix: ours, then the wallet's", () => {
    accepted(rpcBody(userOpV06(execute(briefData("two suffixes", `${OUR_SUFFIX}${WALLET_SUFFIX.slice(2)}` as `0x${string}`)))));
  });

  it("with a suffix after the account's callData", () => {
    accepted(rpcBody(userOpV06(`${execute(briefData("outer suffix"))}${OUR_SUFFIX.slice(2)}` as `0x${string}`)));
  });

  it("at 1 byte and at 280 bytes, counting UTF-8 bytes", () => {
    accepted(rpcBody(userOpV06(execute(briefData("a")))));
    accepted(rpcBody(userOpV06(execute(briefData("é".repeat(140))))));
    accepted(rpcBody(userOpV06(execute(briefData("a".repeat(280))))));
  });

  it("from a first brief that deploys the account through either Smart Wallet factory", () => {
    accepted(rpcBody(userOpV06(execute(briefData("first")), { initCode: initCodeFor(SMART_WALLET_FACTORY_V1_1) })));
    accepted(rpcBody(userOpV06(execute(briefData("first")), { initCode: initCodeFor(SMART_WALLET_FACTORY_V1) })));
    accepted(v07Body(execute(briefData("first")), { factory: SMART_WALLET_FACTORY_V1_1, factoryData: "0x1234" }));
  });

  it("with mixed-case hex and addresses", () => {
    const callData = execute(briefData("CASE")).toUpperCase().replace(/^0X/, "0x") as `0x${string}`;
    accepted(rpcBody(userOpV06(callData, { sender: SENDER.toUpperCase().replace(/^0X/, "0x") }), { entryPoint: ENTRY_POINT_V06.toLowerCase() }));
  });
});

describe("refuses", () => {
  const ok = () => userOpV06(execute(briefData("fine")));

  it("any other method", () => {
    for (const method of ["eth_sendUserOperation", "pm_sponsorUserOperation", "eth_call", "", 7]) {
      refused({ ...rpcBody(ok()), method }, /Only pm_getPaymasterStubData and pm_getPaymasterData/);
    }
  });

  it("a batch, a non-object or a wrong jsonrpc version", () => {
    refused([rpcBody(ok())], /Batch/, INVALID_REQUEST);
    refused("pm_getPaymasterData", /not a JSON-RPC request/, INVALID_REQUEST);
    refused({ ...rpcBody(ok()), jsonrpc: "1.0" }, /jsonrpc/, INVALID_REQUEST);
  });

  it("malformed params", () => {
    refused({ ...rpcBody(ok()), params: [ok(), ENTRY_POINT_V06] }, /params must be/);
    refused({ ...rpcBody(ok()), params: {} }, /params must be/);
    refused(rpcBody("not an object" as unknown as Record<string, unknown>), /not an object/);
    refused(rpcBody(userOpV06(execute(briefData("x")), { sender: "0x123" })), /sender is not an address/);
  });

  it("the wrong chain", () => {
    for (const chainId of ["0x1", "0x14a34", "8453", 8453]) refused(rpcBody(ok(), { chainId: chainId as string }), /Only Base mainnet/);
  });

  it("an unknown EntryPoint", () => {
    refused(rpcBody(ok(), { entryPoint: "0x4337084d9e255ff0702461cf8895ce9e3b5ff108" }), /EntryPoint/);
    refused(rpcBody(ok(), { entryPoint: "nope" }), /EntryPoint/);
  });

  it("an unknown factory, or initCode that is not a factory", () => {
    refused(rpcBody(userOpV06(execute(briefData("x")), { initCode: initCodeFor(OTHER) })), /factory that is not/);
    refused(v07Body(execute(briefData("x")), { factory: OTHER, factoryData: "0x" }), /factory that is not/);
    refused(rpcBody(userOpV06(execute(briefData("x")), { initCode: "0x1234" })), /initCode/);
    refused(
      rpcBody(userOpV06(execute(briefData("x")), { initCode: initCodeFor(), factory: SMART_WALLET_FACTORY_V1_1 })),
      /both initCode and factory/,
    );
  });

  it("the wrong target", () => {
    refused(rpcBody(userOpV06(execute(briefData("x"), OTHER))), /another contract/);
  });

  it("a value", () => {
    refused(rpcBody(userOpV06(execute(briefData("x"), MAAT_INBOX, 1n))), /value/);
  });

  it("the wrong selector, in the account call or in the inner call", () => {
    refused(rpcBody(userOpV06(("0xdeadbeef" + execute(briefData("x")).slice(10)) as `0x${string}`)), /not a Coinbase Smart Wallet/);
    refused(rpcBody(userOpV06(execute(("0xa9059cbb" + briefData("x").slice(10)) as `0x${string}`))), /another function/);
    refused(rpcBody(userOpV06("0x" as `0x${string}`)), /not a Coinbase Smart Wallet/);
    refused(rpcBody(userOpV06("0xzz" as `0x${string}`)), /not hex/);
  });

  it("an empty brief, or one over 280 bytes", () => {
    refused(rpcBody(userOpV06(execute(briefData("")))), /1 to 280 bytes; this one is 0/);
    refused(rpcBody(userOpV06(execute(briefData("a".repeat(281))))), /this one is 281/);
    refused(rpcBody(userOpV06(execute(briefData("é".repeat(141))))), /this one is 282/);
  });

  it("more than 128 trailing bytes", () => {
    const tail = ("0x" + "00".repeat(129)) as `0x${string}`;
    refused(rpcBody(userOpV06(execute(briefData("x", tail)))), /At most 128 bytes/);
    // 100 inside and 29 outside: the allowance is shared.
    const inner = execute(briefData("x", ("0x" + "00".repeat(100)) as `0x${string}`));
    refused(rpcBody(userOpV06(`${inner}${OUR_SUFFIX.slice(2)}` as `0x${string}`)), /this call has 129/);
  });

  it("two calls, or none, in a batch", () => {
    const call = { target: MAAT_INBOX, value: 0n, data: briefData("x") };
    refused(rpcBody(userOpV06(executeBatch([call, call]))), /exactly one call; this one carries 2/);
    refused(rpcBody(userOpV06(executeBatch([]))), /carries 0/);
  });

  it("an encoding that hides bytes between the selector and the text", () => {
    // execute(target, 0, data) with the bytes offset pointing 32 bytes further on, past a padding word.
    const full = execute(briefData("hidden"));
    const words = full.slice(10).match(/.{64}/g)!;
    const offset = (BigInt("0x" + words[2]!) + 32n).toString(16).padStart(64, "0");
    const shifted = (full.slice(0, 10) + words[0] + words[1] + offset + "00".repeat(32) + words.slice(3).join("")) as `0x${string}`;
    refused(rpcBody(userOpV06(shifted)), /not the plain ABI encoding/);
  });

  it("computes the brief selector that MaatInbox's ABI gives", () => {
    expect(BRIEF_SELECTOR).toBe(briefData("x").slice(0, 10));
  });
});
