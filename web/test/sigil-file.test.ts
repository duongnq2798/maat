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
    expect(three).toMatchObject({ kind: "refused", action: "BUY", check: 4, after: null, verdict: "Refused · Market closed (MARKET_CLOSED)" });
    expect(three.svg).toBe(recordedSigilSvg(RECORDED_SIGILS[2]!, "paper", 120));
  });

  it("names the failure position as the script's --check or --after, so each entry redraws itself", () => {
    for (const d of sigilsFile().decisions) {
      const s = RECORDED_SIGILS.find((r) => r.n === d.n)!;
      expect([d.check, d.after], `Decision ${d.n}`).toEqual(s.at === null ? [null, null] : "check" in s.at ? [s.at.check, null] : [null, s.at.after]);
      const where = d.check !== null ? ["--check", String(d.check)] : d.after !== null ? ["--after", String(d.after)] : [];
      const args = ["--hash", d.hash, "--log-index", String(d.logIndex), "--kind", d.kind, "--action", d.action, ...where, "--tone", "paper"];
      expect(sigilFromArgs(args), `Decision ${d.n}`).toBe(d.svg);
    }
  });

  it("gives each part's path data", () => {
    for (const d of sigilsFile().decisions) {
      expect(Object.keys(d.paths)).toEqual(["ring", "ticks", "runes", "cracks"]);
      expect(d.paths.ring, `Decision ${d.n}`).toMatch(/^M[\d.]+ [\d.]+A44 44 /);
      for (const part of ["ticks", "runes"] as const) expect(d.svg, `Decision ${d.n} ${part}`).toContain(`d="${d.paths[part]}"`);
      if (d.kind === "refused") {
        expect(d.svg).toContain(`d="${d.paths.ring}"`);
        expect(d.svg).toContain(`d="${d.paths.cracks}"`);
      } else expect(d.paths.cracks).toBe("");
    }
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
