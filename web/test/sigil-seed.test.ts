import { describe, expect, it } from "vitest";
import { decisionSeed, fnv1a32, scenarioSeed } from "@/lib/sigil/seed";

const H = "0xca9e2dfe" + "00".repeat(28);

describe("sigil seeds (spec 3.2)", () => {
  it("reads a hash as 32 bytes, case-insensitively", () => {
    const s = decisionSeed(H, 0);
    expect(s).toHaveLength(32);
    expect([...s.slice(0, 4)]).toEqual([0xca, 0x9e, 0x2d, 0xfe]);
    expect(decisionSeed(H.toUpperCase().replace("0X", "0x"), 0)).toEqual(s);
  });

  it("XORs logIndex & 0xff into bytes 0 and 6, always", () => {
    const a = decisionSeed(H, 0);
    const b = decisionSeed(H, 1);
    expect(b[0]).toBe(a[0]! ^ 1);
    expect(b[6]).toBe(a[6]! ^ 1);
    expect([...b.slice(1, 6)]).toEqual([...a.slice(1, 6)]);
    expect(decisionSeed(H, 257)).toEqual(b);
  });

  it("refuses what is not a 32-byte hash", () => {
    expect(() => decisionSeed("0x1234", 0)).toThrow(/32-byte/);
    expect(() => decisionSeed(`0x${"g".repeat(64)}`, 0)).toThrow(/32-byte/);
  });

  it("FNV-1a 32 matches its published vectors", () => {
    expect(fnv1a32("")).toBe(0x811c9dc5);
    expect(fnv1a32("a")).toBe(0xe40c292c);
    expect(fnv1a32("foobar")).toBe(0xbf9cf968);
  });

  it("expands a scenario into 32 deterministic bytes, little-endian xorshift32 words", () => {
    const s = scenarioSeed("?day=2026-11-26&at=10:30&buy=NVDAc-20");
    expect(s).toHaveLength(32);
    expect(scenarioSeed("?day=2026-11-26&at=10:30&buy=NVDAc-20")).toEqual(s);
    expect(scenarioSeed("?day=2026-11-27&at=10:30&buy=NVDAc-20")).not.toEqual(s);
    // First word by hand: state = fnv1a32(text), one xorshift32 step, written little-endian.
    let x = fnv1a32("?day=2026-11-26&at=10:30&buy=NVDAc-20") || 1;
    x = (x ^ (x << 13)) >>> 0;
    x = (x ^ (x >>> 17)) >>> 0;
    x = (x ^ (x << 5)) >>> 0;
    expect([...s.slice(0, 4)]).toEqual([x & 0xff, (x >>> 8) & 0xff, (x >>> 16) & 0xff, (x >>> 24) & 0xff]);
  });
});
