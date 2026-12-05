import { getAddress } from "viem";
import { describe, expect, it } from "vitest";
import { ERC1967_IMPLEMENTATION_SLOT, SMART_WALLET_PROXY_CODE } from "../src/account.js";
import { keccak256, toHex } from "viem";
import {
  BASE_RPC_URL,
  ConfigError,
  DEFAULT_DAILY_MAX,
  DEFAULT_PER_SENDER_MAX,
  ENTRY_POINT_V06,
  ENTRY_POINT_V07,
  MAAT_INBOX,
  SMART_WALLET_FACTORY_V1,
  SMART_WALLET_FACTORY_V1_1,
  SMART_WALLET_IMPLEMENTATION_V1,
  SMART_WALLET_IMPLEMENTATION_V1_1,
  readConfig,
} from "../src/config.js";

describe("the addresses typed in", () => {
  it("are the published ones, with valid checksums", () => {
    // eth-infinitism/account-abstraction releases v0.6.0 and v0.7.0; coinbase/smart-wallet README, Deployments;
    // deployments/README.md for MaatInbox. All read 2026-12-05, and all hold code on Base mainnet that day.
    const expected = {
      ENTRY_POINT_V06: "0x5FF137D4b0FDCD49DcA30c7CF57E578a026d2789",
      ENTRY_POINT_V07: "0x0000000071727De22E5E9d8BAf0edAc6f37da032",
      SMART_WALLET_FACTORY_V1_1: "0xBA5ED110eFDBa3D005bfC882d75358ACBbB85842",
      SMART_WALLET_FACTORY_V1: "0x0BA5ED0c6AA8c49038F819E587E2633c4A9F428a",
      MAAT_INBOX: "0x6a3D27f2d8a5BC991Bf4511aAA698A5B2DCDf12a",
    };
    const actual = { ENTRY_POINT_V06, ENTRY_POINT_V07, SMART_WALLET_FACTORY_V1_1, SMART_WALLET_FACTORY_V1, MAAT_INBOX };
    expect(actual).toEqual(expected);
    for (const address of Object.values(actual)) expect(getAddress(address)).toBe(address);
  });

  it("pin the smart wallet implementations and the proxy code every Coinbase Smart Wallet holds", () => {
    // implementation() of factories v1.1 and v1, and eth_getCode of a v1.1 wallet, on Base mainnet, 2026-12-05. Each
    // factory's initCodeHash() equals keccak256 of the init code below, so v1 wallets hold the same proxy code.
    expect(SMART_WALLET_IMPLEMENTATION_V1_1).toBe("0x00000110dCdEdC9581cb5eCB8467282f2926534d");
    expect(SMART_WALLET_IMPLEMENTATION_V1).toBe("0x000100abaad02f1cfC8Bbe32bD5a564817339E72");
    for (const address of [SMART_WALLET_IMPLEMENTATION_V1_1, SMART_WALLET_IMPLEMENTATION_V1]) expect(getAddress(address)).toBe(address);
    const initCode = (implementation: string) => `0x603d3d8160223d3973${implementation.slice(2).toLowerCase()}60095155f3${SMART_WALLET_PROXY_CODE.slice(2)}` as const;
    expect(keccak256(initCode(SMART_WALLET_IMPLEMENTATION_V1_1))).toBe("0xa53d9968113cdf38ec78edc985b30bcb1a274ddaa221624c1d15604f70b0761a");
    expect(keccak256(initCode(SMART_WALLET_IMPLEMENTATION_V1))).toBe("0x5153041b4b8e36c84ca233b2fb610f85b8831b5e56a365618f507f8784fe034e");
    expect(BigInt(ERC1967_IMPLEMENTATION_SLOT)).toBe(BigInt(keccak256(toHex("eip1967.proxy.implementation"))) - 1n);
  });
});

describe("readConfig", () => {
  it("defaults: on, 3 per sender, 15 a day, v0.6 and v0.7, both factories, no upstream", () => {
    const config = readConfig({});
    expect(config).toMatchObject({ off: false, perSenderMax: DEFAULT_PER_SENDER_MAX, dailyMax: DEFAULT_DAILY_MAX, upstream: null });
    expect(DEFAULT_PER_SENDER_MAX).toBe(3);
    expect(DEFAULT_DAILY_MAX).toBe(15);
    expect([...config.entryPoints]).toEqual([ENTRY_POINT_V06.toLowerCase(), ENTRY_POINT_V07.toLowerCase()]);
    expect([...config.factories]).toEqual([SMART_WALLET_FACTORY_V1_1.toLowerCase(), SMART_WALLET_FACTORY_V1.toLowerCase()]);
    expect([...config.implementations]).toEqual([SMART_WALLET_IMPLEMENTATION_V1_1.toLowerCase(), SMART_WALLET_IMPLEMENTATION_V1.toLowerCase()]);
    expect(config.rpc).toBe(BASE_RPC_URL);
  });

  it("reads overrides", () => {
    const config = readConfig({
      PER_SENDER_MAX: "2",
      DAILY_MAX: " 10 ",
      ENTRY_POINTS: ENTRY_POINT_V07,
      FACTORIES: `${SMART_WALLET_FACTORY_V1}, 0x1111111111111111111111111111111111111111`,
      UPSTREAM_PAYMASTER_URL: "https://example.com/rpc/key",
    });
    expect(config).toMatchObject({ perSenderMax: 2, dailyMax: 10, upstream: "https://example.com/rpc/key" });
    expect([...config.entryPoints]).toEqual([ENTRY_POINT_V07.toLowerCase()]);
    expect(config.factories.size).toBe(2);
  });

  it("treats anything but empty or 0 in SPONSOR_OFF as off", () => {
    expect(readConfig({ SPONSOR_OFF: "1" }).off).toBe(true);
    expect(readConfig({ SPONSOR_OFF: "yes" }).off).toBe(true);
    expect(readConfig({ SPONSOR_OFF: "0" }).off).toBe(false);
    expect(readConfig({ SPONSOR_OFF: " " }).off).toBe(false);
  });

  it("throws on malformed values rather than guess", () => {
    expect(() => readConfig({ DAILY_MAX: "-1" })).toThrow(ConfigError);
    expect(() => readConfig({ PER_SENDER_MAX: "three" })).toThrow(ConfigError);
    expect(() => readConfig({ ENTRY_POINTS: "0x12" })).toThrow(ConfigError);
    expect(() => readConfig({ FACTORIES: " , " })).toThrow(ConfigError);
    expect(() => readConfig({ UPSTREAM_PAYMASTER_URL: "http://example.com/key" })).toThrow(ConfigError);
    expect(() => readConfig({ UPSTREAM_PAYMASTER_URL: "not a url" })).toThrow(ConfigError);
    expect(() => readConfig({ BASE_RPC_URL: "http://mainnet.base.org" })).toThrow(ConfigError);
    expect(() => readConfig({ IMPLEMENTATIONS: "0x12" })).toThrow(ConfigError);
  });
});
