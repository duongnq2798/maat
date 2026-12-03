import { readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import snapshot from "@/content/generated/decisions-snapshot.json";
import { DECISION_PAGES } from "@/content/decision-pages";
import { RECORDED_SIGILS, recordedSigilSvg } from "@/lib/sigil/record";
import { scenarioSeed } from "@/lib/sigil/seed";
import { sigilShape } from "@/lib/sigil/shape";
import { sigilSvg, type SigilTone } from "@/lib/sigil/svg";

describe("the record's sigils (spec 3.4, 3.6)", () => {
  it("has one sigil per recorded Decision, in page order", () => {
    expect(RECORDED_SIGILS.map((s) => s.n)).toEqual(DECISION_PAGES.map((p) => p.n));
  });

  it("holds every hash to the committed snapshot", () => {
    const hashes = new Set(snapshot.logs.map((l: { transactionHash: string }) => l.transactionHash.toLowerCase()));
    for (const s of RECORDED_SIGILS) expect(hashes.has(s.hash.toLowerCase()), `Decision ${s.n}`).toBe(true);
  });

  // The record is append-only, so its first nine stay as they were at block 64,939,215.
  it("draws the first nine as the record says: 5 allowed trades, 1 bill, 3 refused at the market check", () => {
    const first = RECORDED_SIGILS.slice(0, 9);
    expect(first.map((s) => s.kind)).toEqual(["refused", "allowed", "refused", "allowed", "allowed", "allowed", "refused", "allowed", "bill"]);
    expect(first.filter((s) => s.kind === "refused").every((s) => JSON.stringify(s.at) === JSON.stringify({ check: 4 }))).toBe(true);
  });

  it("names each mark in the verdict grammar, with its sender", () => {
    const by = (n: number) => RECORDED_SIGILS.find((s) => s.n === n)!.name;
    expect(by(1)).toBe("Decision 1 · Refused · Market closed (MARKET_CLOSED) · sent by the owner, by hand");
    expect(by(3)).toBe("Decision 3 · Refused · Market closed (MARKET_CLOSED) · proposed by Claude");
    expect(by(4)).toBe("Decision 4 · Allowed · All checks passed (OK) · proposed by Claude");
    expect(by(7)).toBe("Decision 7 · Refused · Market closed (MARKET_CLOSED) · a probe");
    expect(by(9)).toBe("Decision 9 · Paid · All checks passed (OK) · the compute bill");
  });

  it.each(DECISION_PAGES.map((p) => p.n))("matches the golden files of Decision %i", async (n) => {
    const s = RECORDED_SIGILS.find((x) => x.n === n)!;
    await expect(recordedSigilSvg(s, "night", 120)).toMatchFileSnapshot(`fixtures/sigils/decision-${n}.svg`);
    await expect(recordedSigilSvg(s, "paper", 120)).toMatchFileSnapshot(`fixtures/sigils/decision-${n}-paper.svg`);
  });

  it("keeps exactly one golden pair per recorded Decision", () => {
    const files = readdirSync(join(__dirname, "fixtures/sigils")).sort();
    const want = DECISION_PAGES.flatMap((p) => [`decision-${p.n}-paper.svg`, `decision-${p.n}.svg`]).sort();
    expect(files).toEqual(want);
  });

  it("draws no two recorded marks alike", () => {
    const svgs = RECORDED_SIGILS.map((s) => recordedSigilSvg(s, "night", 120));
    expect(new Set(svgs).size).toBe(svgs.length);
  });

  it("never draws a simulated seed the same as any recorded mark (spec 3.6)", () => {
    // The kind attribute is dropped before comparing, so the check is on the drawing itself, not on its label.
    const drawing = (svg: string) => svg.replace(/ data-sigil-kind="[^"]*"/, "");
    const scenarios = ["", "?day=2026-11-26&at=10:30&buy=NVDAc-20", "?day=2026-11-27&at=15:59&sell=TSLAc-5", "?day=2026-11-28&at=09:00&buy=AAPLc-1"];
    const positions = [{ check: 4 }, ...RECORDED_SIGILS.flatMap((s) => (s.at ? [s.at] : []))];
    for (const tone of ["night", "paper"] as SigilTone[]) {
      for (const size of [120, 28]) {
        const recorded = new Set(RECORDED_SIGILS.map((s) => drawing(recordedSigilSvg(s, tone, size))));
        for (const text of scenarios) {
          const seed = scenarioSeed(text);
          for (const action of ["BUY", "SELL", "PAY_EXPENSE"] as const) {
            const simulated = [
              sigilShape({ seed, kind: "simulated-allowed", action, size }),
              ...positions.map((at) => sigilShape({ seed, kind: "simulated-refused", action, at, size })),
            ];
            for (const shape of simulated) expect(recorded.has(drawing(sigilSvg(shape, tone, size))), `${shape.kind} ${text} ${action} ${tone} ${size}`).toBe(false);
          }
        }
      }
    }
  });
});
