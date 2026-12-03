// @vitest-environment node
import { describe, expect, it } from "vitest";
import { FACTS } from "@/content/facts";
import { bpsText } from "@/content/format";
import addresses from "@/content/generated/base-addresses.json";
import { LIVE_CAP, mandateRows } from "@/content/mandate";
import { sharedMaxWeightBps } from "@/lib/chain/treasury";
import txs from "./fixtures/decision-txs.json";
import { readRepo } from "./helpers/solidity";

it("renders the 12 mandate rows with a plain-English label, the onchain field and its value", () => {
  expect(mandateRows(FACTS.mandate.value).map((r) => [r.label, r.k, r.v])).toEqual([
    ["Trading session", "sessionMode", "REGULAR"],
    ["Oldest official price it will use", "maxStaleness", "25 h"],
    ["Trading price vs official price", "maxPremiumBps", "1% (100 bps)"],
    ["Slippage per swap", "maxSlippageBps", "1.5% (150 bps)"],
    ["Trading price averaged over", "twapWindow", "30 min"],
    ["Pause after a split", "multiplierCooldown", "24 h"],
    ["Per-trade cap", "perTradeCapUsd", "$50"],
    ["Daily cap", "dailyCapUsd", "$100"],
    ["Weight per stock", "maxWeightBps", "40% (4000 bps)"],
    ["Loan safety margin, floor", "minHealthFactor", "1.5"],
    ["Loan safety margin, target", "targetHealthFactor", "2.0"],
    ["Extra loan safety before the weekend", "deriskWindow", "8 h before Fri 20:00 ET"],
  ]);
});

it("names only fields that exist in the Mandate or TokenConfig structs", () => {
  const types = readRepo("contracts/src/Types.sol");
  const fields = (name: string) => {
    const body = new RegExp(`struct ${name}\\s*\\{([^}]*)\\}`).exec(types)?.[1];
    if (body === undefined) throw new Error(`struct ${name} not found in contracts/src/Types.sol`);
    // Drop line comments first: "// WAD; ..." would otherwise read as a field.
    return [...body.replace(/\/\/[^\n]*/g, "").matchAll(/\b(\w+)\s*;/g)].map((m) => m[1]);
  };
  const known = [...fields("Mandate"), ...fields("TokenConfig")];
  for (const r of mandateRows(FACTS.mandate.value)) expect(known, r.k).toContain(r.k);
});

it("holds the live vault's weight cap to the committed keyless reads, lowered from the default", () => {
  const caps = txs.caps;
  expect(LIVE_CAP).toEqual({ bps: caps.after, block: caps.block, blockTime: caps.blockTime });
  // The change took the default (contracts/script/MaatConfig.sol, FACTS.mandate) down, for every stock of the basket.
  expect(caps.before).toBe(FACTS.mandate.value.maxWeightBps);
  expect(LIVE_CAP.bps).toBeLessThan(caps.before);
  const stock = (name: string) => addresses.find((a) => a.name === name)!.value.toLowerCase();
  expect([...caps.stocks].sort()).toEqual(FACTS.basket.value.map((s) => stock(s.toUpperCase())).sort());
});

it("formats a cap in basis points and in percent", () => {
  expect(bpsText(LIVE_CAP.bps)).toBe(`${txs.caps.after / 100}% (${txs.caps.after} bps)`);
  expect(bpsText(150)).toBe("1.5% (150 bps)");
});

describe("the weight cap every stock shares", () => {
  const cap = (...v: (number | null)[]) => v.map((x) => ({ maxWeightBps: x === null ? ({ ok: false } as const) : ({ ok: true, value: x } as const) }));
  it("is the one cap when every listed stock has it", () => {
    expect(sharedMaxWeightBps(cap(2500, 2500, 2500))).toBe(2500);
  });
  it("is null when no stock is listed, one cap was not read, or two differ", () => {
    expect(sharedMaxWeightBps([])).toBeNull();
    expect(sharedMaxWeightBps(cap(2500, null, 2500))).toBeNull();
    expect(sharedMaxWeightBps(cap(null))).toBeNull();
    expect(sharedMaxWeightBps(cap(2500, 4000, 2500))).toBeNull();
  });
});
