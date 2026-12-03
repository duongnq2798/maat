import { describe, expect, it } from "vitest";
import { DECISION_PAGES } from "@/content/decision-pages";
import { sigilFromArgs } from "@/lib/sigil/cli";
import { sigilsFile } from "@/lib/sigil/file";
import { RECORDED_SIGILS, recordedSigilSvg } from "@/lib/sigil/record";

describe("/data/sigils.json (spec 3.5)", () => {
  it("lists every recorded Decision with its inputs and its paper svg", () => {
    const f = sigilsFile();
    expect(f.v).toBe(1);
    expect(f.grammar).toBe("/docs/concepts/sigils");
    expect(f.decisions.map((d) => d.n)).toEqual(DECISION_PAGES.map((p) => p.n));
    const three = f.decisions.find((d) => d.n === 3)!;
    expect(three).toMatchObject({ kind: "refused", action: "BUY", at: { check: 4 }, verdict: "Refused · Market closed (MARKET_CLOSED)" });
    expect(three.svg).toBe(recordedSigilSvg(RECORDED_SIGILS[2]!, "paper", 120));
  });
});

describe("npm run sigil (spec 3.5)", () => {
  it("draws Decision n from the record", () => {
    expect(sigilFromArgs(["3"])).toBe(recordedSigilSvg(RECORDED_SIGILS[2]!, "night", 120));
  });

  it("draws any mark from flags, the same as the record does", () => {
    const s = RECORDED_SIGILS[2]!;
    expect(sigilFromArgs(["--hash", s.hash, "--log-index", String(s.logIndex), "--kind", "refused", "--action", "BUY", "--check", "4"])).toBe(
      recordedSigilSvg(s, "night", 120),
    );
    expect(
      sigilFromArgs(["--hash", s.hash, "--log-index", String(s.logIndex), "--kind", "refused", "--action", "BUY", "--check", "4", "--tone", "paper", "--size", "96"]),
    ).toBe(recordedSigilSvg(s, "paper", 96));
  });

  it("reads --log-index into the seed, 0 when it is left out", () => {
    const s = RECORDED_SIGILS[2]!;
    const flags = ["--hash", s.hash, "--kind", "refused", "--action", "BUY", "--check", "4"];
    expect(sigilFromArgs(flags)).toBe(recordedSigilSvg({ ...s, logIndex: 0 }, "night", 120));
    expect(sigilFromArgs(flags)).not.toBe(sigilFromArgs([...flags, "--log-index", "1"]));
  });

  it("refuses what it cannot draw", () => {
    expect(() => sigilFromArgs([])).toThrow(/usage/i);
    expect(() => sigilFromArgs(["999"])).toThrow(/no recorded Decision 999/);
    expect(() => sigilFromArgs(["--hash", "0x12", "--kind", "allowed", "--action", "BUY"])).toThrow(/32-byte/);
    expect(() => sigilFromArgs(["--hash", `0x${"ab".repeat(32)}`, "--kind", "refused", "--action", "BUY"])).toThrow(/--check or --after/);
    expect(() => sigilFromArgs(["--hash", `0x${"ab".repeat(32)}`, "--kind", "nope", "--action", "BUY"])).toThrow(/--kind/);
    expect(() => sigilFromArgs(["--hash", `0x${"ab".repeat(32)}`, "--kind", "allowed", "--action", "HODL"])).toThrow(/--action/);
    expect(() => sigilFromArgs(["--hash", `0x${"ab".repeat(32)}`, "--log-index", "x", "--kind", "allowed", "--action", "BUY"])).toThrow(/--log-index/);
  });
});
