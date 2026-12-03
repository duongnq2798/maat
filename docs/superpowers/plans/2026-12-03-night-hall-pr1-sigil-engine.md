# Night Hall PR 1: Sigil Engine Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the pure, tested sigil engine that draws each real Decision on Base as a mark seeded by its transaction
hash. The engine comes with the night colour tokens, a React component, a static JSON file, a CLI and a docs page.
No landing page changes yet.

**Architecture:**
- `web/lib/sigil/` holds pure TypeScript with no dependencies:
  - `seed.ts` turns a hash plus `logIndex`, or a scenario string, into 32 bytes;
  - `shape.ts` turns the seed, kind, action and failed-check position into plain geometry;
  - `svg.ts` turns geometry plus a tone into SVG parts and a string;
  - `record.ts` adapts the committed record (`DECISION_PAGES`);
  - `file.ts` builds `/data/sigils.json`;
  - `cli.ts` backs `npm run sigil`.
- `web/components/ui/Sigil.tsx` renders the same parts as JSX.
- `web/components/docs/SigilFigure.tsx` shows the recorded marks on a new docs page.

**Tech Stack:** TypeScript, React 19 (server rendering), Next 16 static export, vitest, Tailwind v4 `@theme`, Fumadocs MDX.

**Spec:** `docs/superpowers/specs/2026-12-03-maat-night-hall-sigils-design.md`, sections 2.1, 3 and 12 (PR 1).

## Global Constraints

- **Commits:** every committed file is in English. Commit with `git -c user.email=59973311+duongnq2798@users.noreply.github.com commit ...` and never change git config. Each commit message ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- **Imports:** no new dependency. Imports in `lib/sigil/*` are only `@/content/*`, `@/brand/mark`, `@/lib/docs/fork-evals-table`, or relative paths. No `viem` in `lib/sigil/{seed,shape,svg}.ts`.
- **Seed:** the transaction hash, lowercased, as 32 bytes, with `logIndex & 0xff` XORed into byte 0 and byte 6, always (spec 3.2).
- **Simulated seed:** FNV-1a 32 of the scenario text, or 1 if that is 0, drives xorshift32 with shifts 13, 17, 5. The stream gives 8 words, each written little-endian (spec 3.2).
- **Coordinates:** viewBox `0 0 120 120`, centre (60, 60). Angles are clockwise from 12 o'clock, with `x = 60 + r·sin θ` and `y = 60 − r·cos θ`. Coordinates are rounded to 2 decimals (spec 3.3).
- **Ticks:**
  - 12 ticks at i × 30°, running outward from r = 50 with length `[2, 4, 6][nibble mod 3]`.
  - Nibble i is the high nibble of byte ⌊i/2⌋ for even i and the low nibble for odd i.
  - Stroke 1.25.
  - A refused ring omits the tick at its gap's centre.
- **Ring:** r = 44, stroke 1.5. It is dashed `3 3` for simulated kinds.
- **Runes:**
  - Stroke k (0-4) reads b0, b1, b2 at bytes 6+3k … 8+3k.
  - a = b0 × 180 / 256 and b = b1 × 180 / 256. If abs(a − b) < 1, then b = (a + 90) mod 180.
  - r = `[18, 26, 34, 40][b2 >> 6]`.
  - Draw the chord, then its mirror x → 120 − x. Stroke 1.5.
- **Heart:** BUY is a disc r 5, SELL a ring r 5, PAY_EXPENSE a 5 × 5 block with rx 1, and anything else a disc r 3.
- **Gap:** refused kinds only. It is 24° wide, centred at: after 0 → 0°, check k → k × 30°, after 7 → 225°, after 9 → 300°. At each end, a solid crack runs from r 44 to r 46.5 with stroke 1.5.
- **Reduced grammar:** at a drawn size of 32 px or less, ticks and runes are dropped and the ring stroke is 6.
- **Text:** no text node and no `<title>` in any sigil SVG. Hash text never appears in the page text.
- **Night tokens:** `--color-night: #080B18`, `--color-night-2: #0F1427`, `--color-night-line: #1F2744`. They go in a new `@theme` block after the instrument block, never inside the pinned block.
- **PALETTE:** gains `night`, `night2`, `nightLine`, `lcd2` `#B4BAC6`, `passLit` `#9DAEFF`, `lampPass` `#4D6BFF`, `refuseLit` `#FF9B66`, `lampRefuse` `#FF5A1F` and `ink3` `#8A90A0`.
- **Accessible names** use the verdict grammar from `verdictText`, plus the sender, for example "Decision 7 · Refused · Market closed (MARKET_CLOSED) · a probe". A bill reads "Paid · All checks passed (OK)".
- **Record size:** nothing is typed as nine. Everything maps over `DECISION_PAGES`.
- **Working rules:** work only in `E:/APP2028/wt-sigil` (branch `feat/sigil-engine`). Its `web/node_modules` is a junction to `E:/APP2028/wt-fg-tally/web/node_modules`. Never touch the main checkout. Never use ports 8571-8579, 4173, 4185 or 4188 except through the repo's own Playwright config.

## Review Focus

1. **Uppercase hashes and a `logIndex` above 255.** A hash typed with uppercase letters (as Basescan sometimes shows it) must draw the same mark. A `logIndex` above 255 must use `& 0xff`, not throw. Both are tested in Task 2.
2. **A refused input with no position, or an `after` value with no angle (for example `after: 3`).** These must throw a clear error, never draw an unbroken ring that reads as allowed. Tested in Task 3.
3. **A future refusal reason in the record.** Every `REASON_AT` code must map to a gap angle, so a new refusal never crashes the build. Tested in Task 3, which iterates all `REASON_AT` entries.
4. **`npm run sigil` with a Decision number outside the record, or bad flags.** It must exit non-zero with a message, never print an empty SVG. Tested in Task 7.
5. **The record growing past nine.** The golden fixtures, the JSON file and the docs table must follow `DECISION_PAGES`. A missing fixture for a new page must fail loudly. Tested in Task 5, which compares the fixture directory to `DECISION_PAGES`.

---

### Task 1: Night tokens and PALETTE keys

**Files:**
- Modify: `web/app/globals.css` (insert after the instrument `@theme` block that ends with `--ease-instrument: ...;\n}`, before `/* springs:start`)
- Modify: `web/brand/mark.ts:2-14` (PALETTE)
- Modify: `web/test/brand.test.ts:110-128` (the `fromCss` map)
- Create: `web/test/night-tokens.test.ts`

**Interfaces:**
- Produces: CSS tokens `--color-night`, `--color-night-2`, `--color-night-line`. `PALETTE.night | night2 | nightLine | lcd2 | passLit | lampPass | refuseLit | lampRefuse | ink3` (hex strings, uppercase).

- [ ] **Step 1: Write the failing test** `web/test/night-tokens.test.ts`

```ts
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(join(__dirname, "../app/globals.css"), "utf8");

const NIGHT = { night: "#080B18", "night-2": "#0F1427", "night-line": "#1F2744" } as const;
const tok = (name: string) => new RegExp(`--color-${name}:\\s*(#[0-9A-Fa-f]{6})\\s*;`).exec(css)?.[1]?.toUpperCase();

// WCAG 2.2 relative luminance and contrast.
const lum = (hex: string) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
};
const ratio = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x! + 0.05) / (y! + 0.05);
};

describe("Night Hall tokens (spec 2026-12-03 section 2.1)", () => {
  it.each(Object.entries(NIGHT))("declares --color-%s: %s once, after the instrument block", (name, hex) => {
    const all = [...css.matchAll(new RegExp(`--color-${name}:\\s*(#[0-9A-Fa-f]{6})\\s*;`, "g"))];
    expect(all).toHaveLength(1);
    expect(all[0]![1]).toBe(hex);
    expect(all[0]!.index).toBeGreaterThan(css.indexOf("--ease-instrument:"));
    expect(all[0]!.index).toBeLessThan(css.indexOf("/* springs:start"));
  });

  // Text pairs need 7:1 (12 px or less, the strictest use); lamp colours are graphics only and need 3:1.
  const TEXT = ["lcd", "lcd-2", "pass-lit", "refuse-lit"] as const;
  const GRAPHIC = ["lamp-pass", "lamp-refuse"] as const;
  const PINNED: Record<string, Record<string, number>> = {
    night: { lcd: 17.81, "lcd-2": 10.06, "pass-lit": 9.27, "refuse-lit": 9.46, "lamp-pass": 4.54, "lamp-refuse": 6.29 },
    "night-2": { lcd: 16.6, "lcd-2": 9.38, "pass-lit": 8.64, "refuse-lit": 8.81, "lamp-pass": 4.23, "lamp-refuse": 5.86 },
  };
  it.each(["night", "night-2"])("holds the spec's contrast on %s", (ground) => {
    const bg = tok(ground)!;
    for (const fg of TEXT) {
      const r = ratio(tok(fg)!, bg);
      expect(r, `${fg} on ${ground}`).toBeGreaterThanOrEqual(7);
      expect(r).toBeCloseTo(PINNED[ground]![fg]!, 1);
    }
    for (const fg of GRAPHIC) {
      const r = ratio(tok(fg)!, bg);
      expect(r, `${fg} on ${ground}`).toBeGreaterThanOrEqual(3);
      expect(r).toBeCloseTo(PINNED[ground]![fg]!, 1);
    }
  });
});
```

- [ ] **Step 2: Run it and watch it fail**

Run: `cd E:/APP2028/wt-sigil/web && npx vitest run test/night-tokens.test.ts`
Expected: FAIL. The `--color-night` matches have length 0.

- [ ] **Step 3: Add the block to `web/app/globals.css`**

Insert this between the instrument block's closing `}` and `/* springs:start`:

```css
/* Night Hall tokens (spec 2026-12-03-maat-night-hall-sigils-design.md, section 2.1), beside the pinned and the
   instrument blocks and never inside them. Tailwind writes a token into the sheet only once a class or a var() uses it. */
@theme {
  --color-night: #080B18;
  --color-night-2: #0F1427;
  --color-night-line: #1F2744;
}

```

- [ ] **Step 4: Extend PALETTE in `web/brand/mark.ts`**

Replace the closing of `PALETTE` (`  feather: "#6E83FF",\n} as const;`) with:

```ts
  feather: "#6E83FF",
  ink3: "#8A90A0",
  lcd2: "#B4BAC6",
  passLit: "#9DAEFF",
  lampPass: "#4D6BFF",
  refuseLit: "#FF9B66",
  lampRefuse: "#FF5A1F",
  night: "#080B18",
  night2: "#0F1427",
  nightLine: "#1F2744",
} as const;
```

- [ ] **Step 5: Extend `fromCss` in `web/test/brand.test.ts`**

After `feather: token("feather"),` add:

```ts
      ink3: token("ink-3"),
      lcd2: token("lcd-2"),
      passLit: token("pass-lit"),
      lampPass: token("lamp-pass"),
      refuseLit: token("refuse-lit"),
      lampRefuse: token("lamp-refuse"),
      night: token("night"),
      night2: token("night-2"),
      nightLine: token("night-line"),
```

- [ ] **Step 6: Run the token, brand and instrument tests**

Run: `npx vitest run test/night-tokens.test.ts test/brand.test.ts test/instrument-tokens.test.ts test/tokens.test.ts test/instrument-contrast.test.ts`
Expected: all PASS. If `brand.test.ts`'s token regex for `night` also matches `night-2`, anchor it. The regex there is `--color-${name}:\s*`, and `--color-night:` does not match `--color-night-2:` because the colon follows the name directly, so no change should be needed.

- [ ] **Step 7: Commit**

```bash
git add web/app/globals.css web/brand/mark.ts web/test/brand.test.ts web/test/night-tokens.test.ts
git commit -m "feat(web): add the Night Hall colour tokens and their PALETTE keys, with pinned contrast"
```

---

### Task 2: Seeds

**Files:**
- Create: `web/lib/sigil/seed.ts`
- Test: `web/test/sigil-seed.test.ts`

**Interfaces:**
- Produces:
  - `decisionSeed(hash: string, logIndex: number): Uint8Array` (32 bytes)
  - `scenarioSeed(text: string): Uint8Array` (32 bytes)
  - `fnv1a32(text: string): number`

- [ ] **Step 1: Write the failing test**

```ts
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
```

- [ ] **Step 2: Run it and watch it fail**

Run: `npx vitest run test/sigil-seed.test.ts`
Expected: FAIL, "Cannot find module '@/lib/sigil/seed'".

- [ ] **Step 3: Implement `web/lib/sigil/seed.ts`**

```ts
/**
 * The 32 bytes a sigil is drawn from (spec 2026-12-03 section 3.2). A recorded Decision's are its transaction hash,
 * lowercased, with its log index folded into bytes 0 and 6 (one feather byte, one rune byte), always, so a mark can be
 * redrawn without knowing how many Decisions its transaction holds. A simulated intent has no hash: its bytes come from
 * the scenario's share text through FNV-1a 32 and xorshift32.
 */
export function decisionSeed(hash: string, logIndex: number): Uint8Array {
  const h = hash.toLowerCase();
  if (!/^0x[0-9a-f]{64}$/.test(h)) throw new Error(`sigil: not a 32-byte hash: ${hash}`);
  const bytes = new Uint8Array(32);
  for (let i = 0; i < 32; i++) bytes[i] = parseInt(h.slice(2 + 2 * i, 4 + 2 * i), 16);
  const x = logIndex & 0xff;
  bytes[0] ^= x;
  bytes[6] ^= x;
  return bytes;
}

/** FNV-1a, 32 bits, over the text's UTF-8 bytes. */
export function fnv1a32(text: string): number {
  let h = 0x811c9dc5;
  for (const byte of new TextEncoder().encode(text)) {
    h ^= byte;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** Eight xorshift32 words (13, 17, 5) from the text's FNV-1a 32, each written little-endian. */
export function scenarioSeed(text: string): Uint8Array {
  let s = fnv1a32(text) || 1;
  const bytes = new Uint8Array(32);
  for (let w = 0; w < 8; w++) {
    s = (s ^ (s << 13)) >>> 0;
    s = (s ^ (s >>> 17)) >>> 0;
    s = (s ^ (s << 5)) >>> 0;
    bytes[4 * w] = s & 0xff;
    bytes[4 * w + 1] = (s >>> 8) & 0xff;
    bytes[4 * w + 2] = (s >>> 16) & 0xff;
    bytes[4 * w + 3] = (s >>> 24) & 0xff;
  }
  return bytes;
}
```

- [ ] **Step 4: Run the test and watch it pass**

Run: `npx vitest run test/sigil-seed.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add web/lib/sigil/seed.ts web/test/sigil-seed.test.ts
git commit -m "feat(web): seed sigils from a Decision's hash and log index, or from a simulated scenario"
```

---

### Task 3: Shape

**Files:**
- Create: `web/lib/sigil/shape.ts`
- Test: `web/test/sigil-shape.test.ts`

**Interfaces:**
- Consumes: `ActionName` from `@/content/decisions`; `ReasonAt` and `REASON_AT` from `@/content/reasons`; `scenarioSeed` and `decisionSeed` (Task 2, tests only).
- Produces:
  - `type SigilKind = "allowed" | "refused" | "bill" | "simulated-allowed" | "simulated-refused"`
  - `interface SigilInput { seed: Uint8Array; kind: SigilKind; action: ActionName; at?: ReasonAt; size: number }`
  - `interface SigilLine { x1: number; y1: number; x2: number; y2: number }`
  - `type SigilHeart = { kind: "disc"; r: number } | { kind: "ring"; r: number } | { kind: "block"; size: number; radius: number }`
  - `interface SigilShape { kind: SigilKind; reduced: boolean; ring: { r: number; width: number; dashed: boolean; gapCentre: number | null; path: string | null }; ticks: SigilLine[]; runes: SigilLine[]; cracks: SigilLine[]; heart: SigilHeart }`
  - `SIGIL` constants
  - `polar(r, deg): [number, number]`
  - `gapAngle(at: ReasonAt): number`
  - `sigilShape(input: SigilInput): SigilShape`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest";
import { REASON_AT } from "@/content/reasons";
import { decisionSeed, scenarioSeed } from "@/lib/sigil/seed";
import { gapAngle, polar, SIGIL, sigilShape, type SigilInput, type SigilShape } from "@/lib/sigil/shape";

const zero = () => new Uint8Array(32);
const base = (over: Partial<SigilInput> = {}): SigilInput => ({ seed: zero(), kind: "allowed", action: "BUY", size: 120, ...over });
const json = (s: SigilShape) => JSON.stringify(s);
const withByte = (i: number, v: number) => {
  const s = zero();
  s[i] = v;
  return s;
};

describe("sigil shape (spec 3.3)", () => {
  it("is deterministic", () => {
    const seed = decisionSeed(`0x${"ab".repeat(32)}`, 0);
    expect(json(sigilShape(base({ seed })))).toBe(json(sigilShape(base({ seed: seed.slice() }))));
  });

  it("places points clockwise from 12 o'clock, rounded to 2 decimals", () => {
    expect(polar(44, 0)).toEqual([60, 16]);
    expect(polar(44, 90)).toEqual([104, 60]);
    expect(polar(10, 45)).toEqual([67.07, 52.93]);
  });

  it("draws 12 ticks from r 50, lengths 2/4/6 by nibble mod 3", () => {
    const s = sigilShape(base({ seed: withByte(0, 0x12) }));
    expect(s.ticks).toHaveLength(12);
    // tick 0: high nibble 1 → length 4; tick 1: low nibble 2 → length 6; tick 2: nibble 0 → length 2
    expect(s.ticks[0]).toEqual({ x1: 60, y1: 10, x2: 60, y2: 6 });
    expect(s.ticks[1]!.x1).toBe(polar(50, 30)[0]);
    expect([s.ticks[1]!.x2, s.ticks[1]!.y2]).toEqual(polar(56, 30));
    expect([s.ticks[2]!.x2, s.ticks[2]!.y2]).toEqual(polar(52, 60));
  });

  it("changes with every byte the grammar reads, and not with bytes 21-31", () => {
    const plain = json(sigilShape(base()));
    for (let i = 0; i <= 5; i++) expect(json(sigilShape(base({ seed: withByte(i, 0x11) }))), `byte ${i}`).not.toBe(plain);
    for (let i = 6; i <= 20; i++) expect(json(sigilShape(base({ seed: withByte(i, 0x40) }))), `byte ${i}`).not.toBe(plain);
    for (let i = 21; i <= 31; i++) expect(json(sigilShape(base({ seed: withByte(i, 0xff) }))), `byte ${i}`).toBe(plain);
  });

  it("draws 5 mirrored rune chords, never of zero length", () => {
    const s = sigilShape(base());
    expect(s.runes).toHaveLength(10);
    for (let k = 0; k < 5; k++) {
      const [p, m] = [s.runes[2 * k]!, s.runes[2 * k + 1]!];
      expect(m.x1).toBeCloseTo(120 - p.x1, 2);
      expect(m.y1).toBe(p.y1);
      expect(Math.hypot(p.x2 - p.x1, p.y2 - p.y1)).toBeGreaterThan(1);
    }
  });

  it("chooses the rune radius from the top two bits of b2", () => {
    const r = (b2: number) => {
      const l = sigilShape(base({ seed: withByte(8, b2) })).runes[0]!;
      return Math.round(Math.hypot(l.x1 - 60, l.y1 - 60));
    };
    expect([r(0x00), r(0x40), r(0x80), r(0xc0)]).toEqual([18, 26, 34, 40]);
  });

  it("closes allowed and bill rings; dashes simulated ones", () => {
    for (const kind of ["allowed", "bill"] as const) {
      const s = sigilShape(base({ kind }));
      expect(s.ring).toMatchObject({ r: 44, width: 1.5, dashed: false, gapCentre: null, path: null });
      expect(s.cracks).toHaveLength(0);
    }
    expect(sigilShape(base({ kind: "simulated-allowed" })).ring.dashed).toBe(true);
  });

  it("breaks a refused ring once, at its check's angle, with two cracks and the centre tick left out", () => {
    const s = sigilShape(base({ kind: "refused", at: { check: 4 } }));
    expect(s.ring.gapCentre).toBe(120);
    expect(s.ring.path).toMatch(/^M[\d.]+ [\d.]+A44 44 0 1 1 [\d.]+ [\d.]+$/);
    expect(s.cracks).toHaveLength(2);
    expect(s.ticks).toHaveLength(11);
    expect(s.ticks.some((t) => t.x1 === polar(50, 120)[0] && t.y1 === polar(50, 120)[1])).toBe(false);
  });

  it("breaks a simulated-refused ring too, dashed", () => {
    const s = sigilShape(base({ kind: "simulated-refused", at: { check: 8 } }));
    expect(s.ring).toMatchObject({ dashed: true, gapCentre: 240 });
    expect(s.cracks).toHaveLength(2);
  });

  it("gives every distinct REASON_AT position its own angle", () => {
    const byPos = new Map<string, number>();
    for (const at of Object.values(REASON_AT)) byPos.set(JSON.stringify(at), gapAngle(at));
    expect(new Set(byPos.values()).size).toBe(byPos.size);
    expect(gapAngle({ after: 0 })).toBe(0);
    expect(gapAngle({ after: 7 })).toBe(225);
    expect(gapAngle({ after: 9 })).toBe(300);
    expect(gapAngle({ check: 9 })).toBe(270);
  });

  it("refuses a refused kind without a position, and a position with no angle", () => {
    expect(() => sigilShape(base({ kind: "refused" }))).toThrow(/position/);
    expect(() => gapAngle({ after: 3 })).toThrow(/after 3/);
    expect(() => gapAngle({ check: 10 })).toThrow(/check 10/);
  });

  it("draws the heart by action", () => {
    expect(sigilShape(base({ action: "BUY" })).heart).toEqual({ kind: "disc", r: 5 });
    expect(sigilShape(base({ action: "SELL" })).heart).toEqual({ kind: "ring", r: 5 });
    expect(sigilShape(base({ action: "PAY_EXPENSE" })).heart).toEqual({ kind: "block", size: 5, radius: 1 });
    expect(sigilShape(base({ action: "BORROW" })).heart).toEqual({ kind: "disc", r: 3 });
  });

  it("uses the reduced grammar at 32 px and under", () => {
    const s = sigilShape(base({ size: 32, kind: "refused", at: { check: 4 } }));
    expect(s.reduced).toBe(true);
    expect(s.ticks).toHaveLength(0);
    expect(s.runes).toHaveLength(0);
    expect(s.ring.width).toBe(SIGIL.stroke.reducedRing);
    expect(s.cracks).toHaveLength(2);
    expect(sigilShape(base({ size: 33 })).reduced).toBe(false);
  });

  it("keeps every stroke inside r 59 (nothing clips at the viewBox)", () => {
    const kinds = ["allowed", "refused", "bill", "simulated-allowed", "simulated-refused"] as const;
    let worst = 0;
    for (let i = 0; i < 200; i++) {
      const seed = scenarioSeed(`bound-${i}`);
      for (const kind of kinds) {
        const s = sigilShape(base({ seed, kind, at: { check: (i % 9) + 1 } }));
        for (const [lines, w] of [[s.ticks, SIGIL.stroke.tick], [s.runes, SIGIL.stroke.rune], [s.cracks, SIGIL.stroke.crack]] as const)
          for (const l of lines) worst = Math.max(worst, Math.hypot(l.x1 - 60, l.y1 - 60) + w / 2, Math.hypot(l.x2 - 60, l.y2 - 60) + w / 2);
      }
    }
    expect(worst).toBeLessThanOrEqual(59);
  });
});
```

- [ ] **Step 2: Run it and watch it fail**

Run: `npx vitest run test/sigil-shape.test.ts`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement `web/lib/sigil/shape.ts`**

```ts
import type { ActionName } from "@/content/decisions";
import type { ReasonAt } from "@/content/reasons";

/**
 * A sigil's geometry (spec 2026-12-03 section 3.3, normative): pure data that the React component, the satori cards,
 * the CLI and the docs figure all draw, so every surface draws the same lines. Every part is a fact (verdict, action,
 * the check that failed) or a pure function of the seed's bytes 0-20; bytes 21-31 are never read.
 */
export type SigilKind = "allowed" | "refused" | "bill" | "simulated-allowed" | "simulated-refused";

export interface SigilInput {
  /** 32 bytes: decisionSeed(hash, logIndex) or scenarioSeed(text) (lib/sigil/seed.ts). */
  seed: Uint8Array;
  kind: SigilKind;
  action: ActionName;
  /** Where a refusal failed (content/reasons.ts REASON_AT). Required for refused kinds, ignored otherwise. */
  at?: ReasonAt;
  /** The drawn size in CSS px. At SIGIL.reducedMaxPx or less, ticks and runes are dropped. */
  size: number;
}

export interface SigilLine {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export type SigilHeart = { kind: "disc"; r: number } | { kind: "ring"; r: number } | { kind: "block"; size: number; radius: number };

export interface SigilShape {
  kind: SigilKind;
  reduced: boolean;
  /** `path` is the broken ring's arc when there is a gap; a closed ring is a circle and has no path. */
  ring: { r: number; width: number; dashed: boolean; gapCentre: number | null; path: string | null };
  ticks: SigilLine[];
  runes: SigilLine[];
  cracks: SigilLine[];
  heart: SigilHeart;
}

export const SIGIL = {
  box: 120,
  centre: 60,
  ringR: 44,
  tickFrom: 50,
  tickLengths: [2, 4, 6],
  runeRadii: [18, 26, 34, 40],
  gapDeg: 24,
  crackTo: 46.5,
  stroke: { ring: 1.5, tick: 1.25, rune: 1.5, crack: 1.5, reducedRing: 6 },
  reducedMaxPx: 32,
} as const;

const round2 = (v: number) => Math.round(v * 100) / 100 + 0;

/** (r, θ) with θ in degrees clockwise from 12 o'clock, to viewBox coordinates rounded to 2 decimals. */
export function polar(r: number, deg: number): [number, number] {
  const t = (deg * Math.PI) / 180;
  return [round2(SIGIL.centre + r * Math.sin(t)), round2(SIGIL.centre - r * Math.cos(t))];
}

const line = ([x1, y1]: [number, number], [x2, y2]: [number, number]): SigilLine => ({ x1, y1, x2, y2 });
const mirror = (l: SigilLine): SigilLine => ({ x1: round2(SIGIL.box - l.x1), y1: l.y1, x2: round2(SIGIL.box - l.x2), y2: l.y2 });

/** The centre of a refusal's gap: after 0 at 0°, check k at k × 30°, after 7 at 225°, after 9 at 300°. */
export function gapAngle(at: ReasonAt): number {
  if ("check" in at) {
    if (!Number.isInteger(at.check) || at.check < 1 || at.check > 9) throw new Error(`sigil: no gap angle for check ${at.check}`);
    return at.check * 30;
  }
  switch (at.after) {
    case 0:
      return 0;
    case 7:
      return 225;
    case 9:
      return 300;
    default:
      throw new Error(`sigil: no gap angle for after ${at.after}`);
  }
}

const refusedKind = (k: SigilKind) => k === "refused" || k === "simulated-refused";
const simulatedKind = (k: SigilKind) => k === "simulated-allowed" || k === "simulated-refused";

function nibble(seed: Uint8Array, i: number): number {
  const b = seed[i >> 1]!;
  return i % 2 === 0 ? b >> 4 : b & 0x0f;
}

function ticksOf(seed: Uint8Array, gap: number | null): SigilLine[] {
  const out: SigilLine[] = [];
  for (let i = 0; i < 12; i++) {
    const a = i * 30;
    if (gap !== null && a === gap % 360) continue;
    const len = SIGIL.tickLengths[nibble(seed, i) % 3]!;
    out.push(line(polar(SIGIL.tickFrom, a), polar(SIGIL.tickFrom + len, a)));
  }
  return out;
}

function runesOf(seed: Uint8Array): SigilLine[] {
  const out: SigilLine[] = [];
  for (let k = 0; k < 5; k++) {
    const [b0, b1, b2] = [seed[6 + 3 * k]!, seed[7 + 3 * k]!, seed[8 + 3 * k]!];
    const a = (b0 * 180) / 256;
    let b = (b1 * 180) / 256;
    if (Math.abs(a - b) < 1) b = (a + 90) % 180;
    const r = SIGIL.runeRadii[b2 >> 6]!;
    const chord = line(polar(r, a), polar(r, b));
    out.push(chord, mirror(chord));
  }
  return out;
}

function heartOf(action: ActionName): SigilHeart {
  if (action === "BUY") return { kind: "disc", r: 5 };
  if (action === "SELL") return { kind: "ring", r: 5 };
  if (action === "PAY_EXPENSE") return { kind: "block", size: 5, radius: 1 };
  return { kind: "disc", r: 3 };
}

export function sigilShape(input: SigilInput): SigilShape {
  const { seed, kind, action, size } = input;
  if (seed.length !== 32) throw new Error("sigil: the seed must be 32 bytes");
  const reduced = size <= SIGIL.reducedMaxPx;
  let gapCentre: number | null = null;
  if (refusedKind(kind)) {
    if (!input.at) throw new Error(`sigil: a ${kind} sigil needs the position its check failed at`);
    gapCentre = gapAngle(input.at);
  }
  const half = SIGIL.gapDeg / 2;
  const R = SIGIL.ringR;
  let path: string | null = null;
  let cracks: SigilLine[] = [];
  if (gapCentre !== null) {
    const [x1, y1] = polar(R, gapCentre + half);
    const [x2, y2] = polar(R, gapCentre - half);
    path = `M${x1} ${y1}A${R} ${R} 0 1 1 ${x2} ${y2}`;
    cracks = [gapCentre - half, gapCentre + half].map((a) => line(polar(R, a), polar(SIGIL.crackTo, a)));
  }
  return {
    kind,
    reduced,
    ring: { r: R, width: reduced ? SIGIL.stroke.reducedRing : SIGIL.stroke.ring, dashed: simulatedKind(kind), gapCentre, path },
    ticks: reduced ? [] : ticksOf(seed, gapCentre),
    runes: reduced ? [] : runesOf(seed),
    cracks,
    heart: heartOf(action),
  };
}
```

- [ ] **Step 4: Run the test and watch it pass**

Run: `npx vitest run test/sigil-shape.test.ts`
Expected: PASS. If the tick-0 assertion fails on `y1: 10, y2: 6`, check `polar(50, 0)`: it should be `[60, 10]`, and the length-4 end `polar(54, 0)` should be `[60, 6]`. The test encodes the spec, so fix the code, not the test.

- [ ] **Step 5: Commit**

```bash
git add web/lib/sigil/shape.ts web/test/sigil-shape.test.ts
git commit -m "feat(web): draw a sigil's geometry from its seed, kind, action and failed check, by the spec's grammar"
```

---

### Task 4: SVG parts and tones

**Files:**
- Create: `web/lib/sigil/svg.ts`
- Test: `web/test/sigil-svg.test.ts`

**Interfaces:**
- Consumes: `SigilShape` and `SigilKind` (Task 3); `PALETTE` (Task 1).
- Produces:
  - `type SigilTone = "night" | "paper"`
  - `interface SigilPart { part: "ring" | "ticks" | "runes" | "cracks" | "heart"; tag: "circle" | "path" | "rect"; attrs: Record<string, string | number> }`, where attribute names are in SVG (kebab) form
  - `sigilColours(kind: SigilKind, tone: SigilTone): { ring: string; ticks: string; runes: string; heart: string; cracks: string }`
  - `sigilParts(shape: SigilShape, tone: SigilTone): SigilPart[]`
  - `sigilSvg(shape: SigilShape, tone: SigilTone, size: number): string`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest";
import { PALETTE } from "@/brand/mark";
import { scenarioSeed } from "@/lib/sigil/seed";
import { sigilShape } from "@/lib/sigil/shape";
import { sigilColours, sigilParts, sigilSvg } from "@/lib/sigil/svg";

const seed = scenarioSeed("svg");
const refused = sigilShape({ seed, kind: "refused", action: "BUY", at: { check: 4 }, size: 120 });
const allowed = sigilShape({ seed, kind: "allowed", action: "BUY", size: 120 });

describe("sigil SVG (spec 3.3, 3.4)", () => {
  it("colours each kind in each tone from PALETTE only", () => {
    expect(sigilColours("allowed", "night")).toEqual({ ring: PALETTE.lampPass, ticks: PALETTE.lampPass, runes: PALETTE.passLit, heart: PALETTE.passLit, cracks: PALETTE.lampPass });
    expect(sigilColours("refused", "night")).toEqual({ ring: PALETTE.lampRefuse, ticks: PALETTE.lampRefuse, runes: PALETTE.refuseLit, heart: PALETTE.refuseLit, cracks: PALETTE.lampRefuse });
    expect(sigilColours("bill", "night")).toEqual({ ring: PALETTE.lcd2, ticks: PALETTE.lcd2, runes: PALETTE.lcd2, heart: PALETTE.lcd2, cracks: PALETTE.lcd2 });
    expect(sigilColours("simulated-refused", "night")).toEqual({ ring: PALETTE.lcd2, ticks: PALETTE.lcd2, runes: PALETTE.lcd2, heart: PALETTE.refuseLit, cracks: PALETTE.refuseLit });
    expect(sigilColours("allowed", "paper").ring).toBe(PALETTE.accent);
    expect(sigilColours("refused", "paper").ring).toBe(PALETTE.refuse);
    expect(sigilColours("bill", "paper").ring).toBe(PALETTE.ink3);
    expect(sigilColours("simulated-allowed", "paper")).toMatchObject({ ring: PALETTE.ink3, heart: PALETTE.accent });
  });

  it("draws a closed ring as a circle and a broken one as its arc", () => {
    expect(sigilParts(allowed, "night").find((p) => p.part === "ring")).toMatchObject({ tag: "circle", attrs: { r: 44 } });
    expect(sigilParts(refused, "night").find((p) => p.part === "ring")).toMatchObject({ tag: "path", attrs: { d: refused.ring.path } });
  });

  it("dashes a simulated ring", () => {
    const s = sigilShape({ seed, kind: "simulated-allowed", action: "BUY", size: 120 });
    expect(sigilParts(s, "night").find((p) => p.part === "ring")!.attrs["stroke-dasharray"]).toBe("3 3");
  });

  it("writes a hidden, text-free svg of the asked size", () => {
    const svg = sigilSvg(refused, "night", 96);
    expect(svg).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 120 120" width="96" height="96"/);
    expect(svg).toContain('aria-hidden="true"');
    expect(svg).toContain('data-sigil-kind="refused"');
    expect(svg).not.toMatch(/<title|<text|<desc/);
    expect(svg.replace(/<[^>]*>/g, "").trim()).toBe("");
    expect(svg).not.toMatch(/0x[0-9a-f]{40,}/i);
  });

  it("leaves out empty groups (the reduced grammar has no ticks or runes)", () => {
    const small = sigilShape({ seed, kind: "allowed", action: "BUY", size: 20 });
    const parts = sigilParts(small, "night").map((p) => p.part);
    expect(parts).toEqual(["ring", "heart"]);
  });
});
```

- [ ] **Step 2: Run it and watch it fail**

Run: `npx vitest run test/sigil-svg.test.ts`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement `web/lib/sigil/svg.ts`**

```ts
import { PALETTE } from "@/brand/mark";
import type { SigilKind, SigilLine, SigilShape } from "./shape";
import { SIGIL } from "./shape";

/** Night tone for the night ground and hall bands; paper tone for the light pages (spec 3.3, colours by tone). */
export type SigilTone = "night" | "paper";

export interface SigilPart {
  part: "ring" | "ticks" | "runes" | "cracks" | "heart";
  tag: "circle" | "path" | "rect";
  /** SVG attribute names as written in markup (kebab case). Sigil.tsx converts them for React. */
  attrs: Record<string, string | number>;
}

type Colours = { ring: string; ticks: string; runes: string; heart: string; cracks: string };

const all = (c: string): Colours => ({ ring: c, ticks: c, runes: c, heart: c, cracks: c });

export function sigilColours(kind: SigilKind, tone: SigilTone): Colours {
  const night = tone === "night";
  const pass = night ? { line: PALETTE.lampPass, ink: PALETTE.passLit } : { line: PALETTE.accent, ink: PALETTE.accent };
  const refuse = night ? { line: PALETTE.lampRefuse, ink: PALETTE.refuseLit } : { line: PALETTE.refuse, ink: PALETTE.refuse };
  const quiet = night ? PALETTE.lcd2 : PALETTE.ink3;
  switch (kind) {
    case "allowed":
      return { ring: pass.line, ticks: pass.line, runes: pass.ink, heart: pass.ink, cracks: pass.line };
    case "refused":
      return { ring: refuse.line, ticks: refuse.line, runes: refuse.ink, heart: refuse.ink, cracks: refuse.line };
    case "bill":
      return all(quiet);
    case "simulated-allowed":
      return { ...all(quiet), heart: pass.ink, cracks: pass.ink };
    case "simulated-refused":
      return { ...all(quiet), heart: refuse.ink, cracks: refuse.ink };
  }
}

const d = (lines: readonly SigilLine[]) => lines.map((l) => `M${l.x1} ${l.y1}L${l.x2} ${l.y2}`).join("");

/** The parts in paint order: ring, ticks, runes, cracks, heart. Empty groups are left out. */
export function sigilParts(shape: SigilShape, tone: SigilTone): SigilPart[] {
  const c = sigilColours(shape.kind, tone);
  const C = SIGIL.centre;
  const dash = shape.ring.dashed ? { "stroke-dasharray": "3 3" } : {};
  const parts: SigilPart[] = [
    shape.ring.path === null
      ? { part: "ring", tag: "circle", attrs: { cx: C, cy: C, r: shape.ring.r, stroke: c.ring, "stroke-width": shape.ring.width, ...dash } }
      : { part: "ring", tag: "path", attrs: { d: shape.ring.path, stroke: c.ring, "stroke-width": shape.ring.width, ...dash } },
  ];
  if (shape.ticks.length) parts.push({ part: "ticks", tag: "path", attrs: { d: d(shape.ticks), stroke: c.ticks, "stroke-width": SIGIL.stroke.tick } });
  if (shape.runes.length) parts.push({ part: "runes", tag: "path", attrs: { d: d(shape.runes), stroke: c.runes, "stroke-width": SIGIL.stroke.rune } });
  if (shape.cracks.length) parts.push({ part: "cracks", tag: "path", attrs: { d: d(shape.cracks), stroke: c.cracks, "stroke-width": SIGIL.stroke.crack } });
  const h = shape.heart;
  if (h.kind === "disc") parts.push({ part: "heart", tag: "circle", attrs: { cx: C, cy: C, r: h.r, fill: c.heart } });
  else if (h.kind === "ring") parts.push({ part: "heart", tag: "circle", attrs: { cx: C, cy: C, r: h.r, stroke: c.heart, "stroke-width": SIGIL.stroke.ring } });
  else parts.push({ part: "heart", tag: "rect", attrs: { x: C - h.size / 2, y: C - h.size / 2, width: h.size, height: h.size, rx: h.radius, fill: c.heart } });
  return parts;
}

const attr = (a: Record<string, string | number>) =>
  Object.entries(a)
    .map(([k, v]) => ` ${k}="${v}"`)
    .join("");

/** The sigil as one standalone SVG string: no text node, no title, hidden from assistive technology. */
export function sigilSvg(shape: SigilShape, tone: SigilTone, size: number): string {
  const inner = sigilParts(shape, tone)
    .map((p) => `<${p.tag} data-part="${p.part}"${attr(p.attrs)}/>`)
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SIGIL.box} ${SIGIL.box}" width="${size}" height="${size}" fill="none" stroke-linecap="round" aria-hidden="true" focusable="false" data-sigil-kind="${shape.kind}">${inner}</svg>`;
}
```

- [ ] **Step 4: Run the test and watch it pass**

Run: `npx vitest run test/sigil-svg.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add web/lib/sigil/svg.ts web/test/sigil-svg.test.ts
git commit -m "feat(web): render sigil parts in night and paper tones from PALETTE, as a text-free hidden SVG"
```

---

### Task 5: The record's sigils and the golden files

**Files:**
- Create: `web/lib/sigil/record.ts`
- Create: `web/test/sigil-record.test.ts`
- Create: `web/test/fixtures/sigils/decision-<n>.svg` and `decision-<n>-paper.svg`, written by vitest `-u` for every n in `DECISION_PAGES`

**Interfaces:**
- Consumes:
  - `DECISION_PAGES` and `DecisionPage` (`@/content/decision-pages`);
  - `REASON_AT` and `ReasonAt` (`@/content/reasons`);
  - `senderKind` and `SenderKind` (`@/content/weighbook`, line 77 exports the type);
  - `verdictText` (`@/lib/docs/fork-evals-table`);
  - `decisionSeed`, `sigilShape` and `sigilSvg`.
- Produces:
  - `interface RecordedSigil { n: number; hash: \`0x${string}\`; logIndex: number; kind: "allowed" | "refused" | "bill"; action: ActionName; at: ReasonAt | null; sender: SenderKind; verdict: string; name: string }`
  - `sigilOf(p: DecisionPage): RecordedSigil`
  - `RECORDED_SIGILS: readonly RecordedSigil[]`
  - `SENDER_PHRASE: Record<SenderKind, string>`
  - `recordedSigilSvg(s: RecordedSigil, tone: SigilTone, size: number): string`

- [ ] **Step 1: Write the failing test** `web/test/sigil-record.test.ts`

```ts
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import snapshot from "@/content/generated/decisions-snapshot.json";
import { DECISION_PAGES } from "@/content/decision-pages";
import { RECORDED_SIGILS, recordedSigilSvg } from "@/lib/sigil/record";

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
});
```

If `resolveJsonModule` typing of `snapshot.logs` complains, cast it: `(snapshot as { logs: { transactionHash: string }[] }).logs`.

- [ ] **Step 2: Run it and watch it fail**

Run: `npx vitest run test/sigil-record.test.ts`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement `web/lib/sigil/record.ts`**

```ts
import { DECISION_PAGES, type DecisionPage } from "@/content/decision-pages";
import type { ActionName } from "@/content/decisions";
import { REASON_AT, type ReasonAt, type RefusalCode } from "@/content/reasons";
import { senderKind, type SenderKind } from "@/content/weighbook";
import { verdictText } from "@/lib/docs/fork-evals-table";
import { decisionSeed } from "./seed";
import { sigilShape } from "./shape";
import { sigilSvg, type SigilTone } from "./svg";

/** One recorded Decision as its sigil draws it and its link names it (spec 3.4). */
export interface RecordedSigil {
  n: number;
  hash: `0x${string}`;
  logIndex: number;
  kind: "allowed" | "refused" | "bill";
  action: ActionName;
  /** Where a refusal failed; null for an allowed Decision or a bill. */
  at: ReasonAt | null;
  sender: SenderKind;
  /** The verdict in the site's grammar: "Refused · Market closed (MARKET_CLOSED)", a bill "Paid · All checks passed (OK)". */
  verdict: string;
  /** The link's accessible name: "Decision 7 · Refused · Market closed (MARKET_CLOSED) · a probe". */
  name: string;
}

/** Who sent a Decision, as the end of a mark's accessible name. */
export const SENDER_PHRASE: Readonly<Record<SenderKind, string>> = {
  claude: "proposed by Claude",
  owner: "sent by the owner, by hand",
  probe: "a probe",
  bill: "the compute bill",
  code: "sent by the agent's code",
};

export function sigilOf(p: DecisionPage): RecordedSigil {
  const kind = !p.row.allowed ? "refused" : p.bill !== null ? "bill" : "allowed";
  const at = kind === "refused" ? REASON_AT[p.row.reason as RefusalCode] : null;
  if (kind === "refused" && !at) throw new Error(`lib/sigil/record.ts: Decision ${p.n}'s reason ${p.row.reason} has no place on the path`);
  const verdict = kind === "bill" ? verdictText("OK").replace(/^Allowed/, "Paid") : verdictText(p.row.reason);
  const sender = senderKind(p);
  return {
    n: p.n,
    hash: p.log.transactionHash,
    logIndex: p.log.logIndex,
    kind,
    action: p.row.action,
    at,
    sender,
    verdict,
    name: `Decision ${p.n} · ${verdict} · ${SENDER_PHRASE[sender]}`,
  };
}

/** Every recorded Decision's sigil, n = 1 first: maps over DECISION_PAGES, never a typed count. */
export const RECORDED_SIGILS: readonly RecordedSigil[] = DECISION_PAGES.map(sigilOf);

export function recordedSigilSvg(s: RecordedSigil, tone: SigilTone, size: number): string {
  const shape = sigilShape({ seed: decisionSeed(s.hash, s.logIndex), kind: s.kind, action: s.action, ...(s.at ? { at: s.at } : {}), size });
  return sigilSvg(shape, tone, size);
}
```

If `p.row.action` is typed as a string union other than `ActionName`, it is the same union from `content/decisions.ts` `ACTIONS`. Cast it with `as ActionName` only if TypeScript requires it.

- [ ] **Step 4: Write the golden files**

Run: `npx vitest run test/sigil-record.test.ts -u`
Expected: PASS. `web/test/fixtures/sigils/` now holds `decision-1.svg` … `decision-9.svg` and the `-paper` pairs (18 files).

Open `decision-3.svg` and check by eye:
- the ring is a `path` with an arc;
- there are 2 cracks;
- there are 11 ticks;
- the heart is a disc.

- [ ] **Step 5: Run again without `-u`**

Run: `npx vitest run test/sigil-record.test.ts`
Expected: PASS. CI runs without `-u`, so the committed fixtures are the pin.

- [ ] **Step 6: Commit**

```bash
git add web/lib/sigil/record.ts web/test/sigil-record.test.ts web/test/fixtures/sigils
git commit -m "feat(web): draw every recorded Decision's sigil, named in the verdict grammar, with golden files per page"
```

---

### Task 6: The React component

**Files:**
- Create: `web/components/ui/Sigil.tsx`
- Test: `web/test/sigil-component.test.tsx`

**Interfaces:**
- Consumes: `sigilShape`, `sigilParts`, `SigilTone`, `decisionSeed`, `RecordedSigil`.
- Produces:
  - `Sigil(props: { shape: SigilShape; tone: SigilTone; size: number; className?: string }): JSX.Element`
  - `RecordedSigilMark(props: { sigil: RecordedSigil; tone: SigilTone; size: number; className?: string })`, which draws a recorded one, server-side.

- [ ] **Step 1: Write the failing test**

```tsx
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RecordedSigilMark, Sigil } from "@/components/ui/Sigil";
import { RECORDED_SIGILS, recordedSigilSvg } from "@/lib/sigil/record";
import { scenarioSeed } from "@/lib/sigil/seed";
import { sigilShape } from "@/lib/sigil/shape";
import { sigilSvg } from "@/lib/sigil/svg";

const dOf = (html: string) => [...html.matchAll(/ d="([^"]+)"/g)].map((m) => m[1]);

describe("Sigil component (spec 3.1)", () => {
  it("draws the same paths as the SVG string", () => {
    const shape = sigilShape({ seed: scenarioSeed("c"), kind: "refused", action: "SELL", at: { after: 7 }, size: 96 });
    const html = renderToStaticMarkup(<Sigil shape={shape} tone="night" size={96} />);
    expect(dOf(html)).toEqual(dOf(sigilSvg(shape, "night", 96)));
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('stroke-width="1.5"');
    expect(html).toContain('width="96"');
  });

  it("draws a recorded Decision as recordedSigilSvg does", () => {
    const s = RECORDED_SIGILS[2]!;
    const html = renderToStaticMarkup(<RecordedSigilMark sigil={s} tone="paper" size={72} className="x" />);
    expect(dOf(html)).toEqual(dOf(recordedSigilSvg(s, "paper", 72)));
    expect(html).toContain('class="x"');
    expect(html).not.toMatch(/0x[0-9a-f]{40,}/i);
  });
});
```

- [ ] **Step 2: Run it and watch it fail**

Run: `npx vitest run test/sigil-component.test.tsx`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement `web/components/ui/Sigil.tsx`**

```tsx
import { createElement } from "react";
import type { RecordedSigil } from "@/lib/sigil/record";
import { decisionSeed } from "@/lib/sigil/seed";
import { SIGIL, sigilShape, type SigilShape } from "@/lib/sigil/shape";
import { sigilParts, type SigilTone } from "@/lib/sigil/svg";

/** SVG attribute names in markup form → React's. */
const REACT_NAME: Record<string, string> = {
  "stroke-width": "strokeWidth",
  "stroke-dasharray": "strokeDasharray",
  "stroke-linecap": "strokeLinecap",
};

/**
 * A sigil (spec 2026-12-03 section 3), drawn from the same parts as lib/sigil/svg.ts's string so the page and every
 * image draw the same lines. Always aria-hidden: the link around it carries the name (RecordedSigil.name).
 */
export function Sigil({ shape, tone, size, className }: { shape: SigilShape; tone: SigilTone; size: number; className?: string }) {
  return (
    <svg
      viewBox={`0 0 ${SIGIL.box} ${SIGIL.box}`}
      width={size}
      height={size}
      fill="none"
      strokeLinecap="round"
      aria-hidden="true"
      focusable="false"
      data-sigil-kind={shape.kind}
      className={className}
    >
      {sigilParts(shape, tone).map((p) =>
        createElement(p.tag, {
          key: p.part,
          "data-part": p.part,
          ...Object.fromEntries(Object.entries(p.attrs).map(([k, v]) => [REACT_NAME[k] ?? k, v])),
        }),
      )}
    </svg>
  );
}

/** A recorded Decision's sigil, server-rendered from the committed record. */
export function RecordedSigilMark({ sigil, tone, size, className }: { sigil: RecordedSigil; tone: SigilTone; size: number; className?: string }) {
  const shape = sigilShape({
    seed: decisionSeed(sigil.hash, sigil.logIndex),
    kind: sigil.kind,
    action: sigil.action,
    ...(sigil.at ? { at: sigil.at } : {}),
    size,
  });
  return <Sigil shape={shape} tone={tone} size={size} {...(className ? { className } : {})} />;
}
```

- [ ] **Step 4: Run the test and watch it pass**

Run: `npx vitest run test/sigil-component.test.tsx`
Expected: PASS.

- [ ] **Step 5: Check the module rules**

Run: `npx vitest run test/instrument-modules.test.ts test/page.test.tsx`
Expected: PASS. `components/ui` is already in the `@source` brace of `app/globals.css:9`, so no stylesheet change is needed.

- [ ] **Step 6: Commit**

```bash
git add web/components/ui/Sigil.tsx web/test/sigil-component.test.tsx
git commit -m "feat(web): add the Sigil component, drawing the same parts as the SVG string"
```

---

### Task 7: `/data/sigils.json` and `npm run sigil`

**Files:**
- Create: `web/lib/sigil/file.ts`
- Create: `web/lib/sigil/cli.ts`
- Create: `web/app/data/sigils.json/route.ts`
- Create: `web/scripts/sigil.ts`
- Modify: `web/package.json` (scripts: add `"sigil": "tsx scripts/sigil.ts"` after `"snapshot"`)
- Modify: `web/scripts/check-out.ts` (`REQUIRED`: add `"data/sigils.json"` after `"api/search.json"`)
- Test: `web/test/sigil-file.test.ts`

**Interfaces:**
- Consumes: `RECORDED_SIGILS`, `recordedSigilSvg`, `decisionSeed`, `sigilShape`, `sigilSvg`, `ACTIONS`.
- Produces:
  - `sigilsFile(): { v: 1; grammar: string; decisions: Array<{ n; hash; logIndex; kind; action; at; verdict; svg }> }`
  - `sigilFromArgs(argv: readonly string[]): string`, which throws `Error` with a usage message on bad input.

- [ ] **Step 1: Write the failing test**

```ts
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
    expect(sigilFromArgs(["--hash", s.hash, "--kind", "refused", "--action", "BUY", "--check", "4", "--tone", "paper", "--size", "96"])).toBe(
      recordedSigilSvg(s, "paper", 96),
    );
  });

  it("refuses what it cannot draw", () => {
    expect(() => sigilFromArgs([])).toThrow(/usage/i);
    expect(() => sigilFromArgs(["999"])).toThrow(/no recorded Decision 999/);
    expect(() => sigilFromArgs(["--hash", "0x12", "--kind", "allowed", "--action", "BUY"])).toThrow(/32-byte/);
    expect(() => sigilFromArgs(["--hash", `0x${"ab".repeat(32)}`, "--kind", "refused", "--action", "BUY"])).toThrow(/--check or --after/);
    expect(() => sigilFromArgs(["--hash", `0x${"ab".repeat(32)}`, "--kind", "nope", "--action", "BUY"])).toThrow(/--kind/);
    expect(() => sigilFromArgs(["--hash", `0x${"ab".repeat(32)}`, "--kind", "allowed", "--action", "HODL"])).toThrow(/--action/);
  });
});
```

- [ ] **Step 2: Run it and watch it fail**

Run: `npx vitest run test/sigil-file.test.ts`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement `web/lib/sigil/file.ts`**

```ts
import { RECORDED_SIGILS, recordedSigilSvg } from "./record";

/**
 * out/data/sigils.json (spec 3.5): each recorded Decision's inputs and its paper-tone sigil, so a builder can check a
 * mark against Basescan without running the site. The grammar itself is the docs page it names.
 */
export function sigilsFile() {
  return {
    v: 1 as const,
    grammar: "/docs/concepts/sigils",
    decisions: RECORDED_SIGILS.map((s) => ({
      n: s.n,
      hash: s.hash,
      logIndex: s.logIndex,
      kind: s.kind,
      action: s.action,
      at: s.at,
      verdict: s.verdict,
      svg: recordedSigilSvg(s, "paper", 120),
    })),
  };
}
```

- [ ] **Step 4: Implement `web/lib/sigil/cli.ts`**

```ts
import { parseArgs } from "node:util";
import { ACTIONS, type ActionName } from "@/content/decisions";
import type { ReasonAt } from "@/content/reasons";
import { RECORDED_SIGILS, recordedSigilSvg } from "./record";
import { decisionSeed } from "./seed";
import { sigilShape, type SigilKind } from "./shape";
import { sigilSvg, type SigilTone } from "./svg";

const USAGE = [
  "usage: npm run sigil -- <n>",
  "       npm run sigil -- --hash <0x…> [--log-index <i>] --kind <allowed|refused|bill> --action <ACTION> [--check <1-9> | --after <0|7|9>]",
  "       either form takes [--tone night|paper] [--size <px>] (default night, 120)",
].join("\n");

const KINDS: readonly SigilKind[] = ["allowed", "refused", "bill"];

/** The CLI's logic: argv after the script name → one SVG string. Throws with a message on anything it cannot draw. */
export function sigilFromArgs(argv: readonly string[]): string {
  const { values, positionals } = parseArgs({
    args: [...argv],
    allowPositionals: true,
    options: {
      hash: { type: "string" },
      "log-index": { type: "string" },
      kind: { type: "string" },
      action: { type: "string" },
      check: { type: "string" },
      after: { type: "string" },
      tone: { type: "string" },
      size: { type: "string" },
    },
  });
  const tone = (values.tone ?? "night") as SigilTone;
  if (tone !== "night" && tone !== "paper") throw new Error(`--tone must be night or paper\n${USAGE}`);
  const size = Number(values.size ?? 120);
  if (!Number.isInteger(size) || size < 8) throw new Error(`--size must be a whole number of px, 8 or more\n${USAGE}`);

  if (positionals.length === 1 && values.hash === undefined) {
    const n = Number(positionals[0]);
    const s = RECORDED_SIGILS.find((x) => x.n === n);
    if (!s) throw new Error(`no recorded Decision ${positionals[0]} (the record has 1 to ${RECORDED_SIGILS.length})`);
    return recordedSigilSvg(s, tone, size);
  }
  if (values.hash === undefined) throw new Error(USAGE);

  const kind = values.kind as SigilKind;
  if (!KINDS.includes(kind)) throw new Error(`--kind must be one of ${KINDS.join(", ")}\n${USAGE}`);
  const action = values.action as ActionName;
  if (!(ACTIONS as readonly string[]).includes(action)) throw new Error(`--action must be one of ${ACTIONS.join(", ")}\n${USAGE}`);
  let at: ReasonAt | undefined;
  if (values.check !== undefined) at = { check: Number(values.check) };
  else if (values.after !== undefined) at = { after: Number(values.after) };
  if (kind === "refused" && !at) throw new Error(`a refused mark needs --check or --after\n${USAGE}`);
  const seed = decisionSeed(values.hash, Number(values["log-index"] ?? 0));
  return sigilSvg(sigilShape({ seed, kind, action, ...(at ? { at } : {}), size }), tone, size);
}
```

- [ ] **Step 5: Implement the route `web/app/data/sigils.json/route.ts`**

```ts
import { sigilsFile } from "@/lib/sigil/file";

// out/data/sigils.json: every recorded Decision's sigil inputs and drawing (spec 2026-12-03 section 3.5), static.
export const dynamic = "force-static";

export function GET() {
  return new Response(`${JSON.stringify(sigilsFile(), null, 2)}\n`, {
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}
```

- [ ] **Step 6: Implement the script `web/scripts/sigil.ts`**

```ts
// npm run sigil -- <n> | --hash <0x…> --kind … --action … [--check|--after] [--tone] [--size]: prints one sigil's SVG.
import { sigilFromArgs } from "../lib/sigil/cli";

try {
  process.stdout.write(`${sigilFromArgs(process.argv.slice(2))}\n`);
} catch (e) {
  process.stderr.write(`${e instanceof Error ? e.message : String(e)}\n`);
  process.exit(1);
}
```

If `scripts/*.ts` cannot resolve `@/` aliases under `tsx`, use the same import style the neighbouring scripts use. Check `web/scripts/brand.ts`'s first imports and copy their form.

- [ ] **Step 7: Register the npm script and the check:out file**

In `web/package.json` scripts, after `"snapshot": "tsx scripts/decisions-snapshot.ts",`, add:

```json
    "sigil": "tsx scripts/sigil.ts",
```

In `web/scripts/check-out.ts`, in `REQUIRED`, after `"api/search.json",`, add:

```ts
  "data/sigils.json",
```

- [ ] **Step 8: Run the tests and the script**

Run: `npx vitest run test/sigil-file.test.ts`
Expected: PASS.

Run: `npm run sigil -- 3 | head -c 120`
Expected: it prints `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="120" ...`.

Run: `npm run sigil -- 999; echo "exit $?"`
Expected: the message "no recorded Decision 999 …" and `exit 1`.

- [ ] **Step 9: Commit**

```bash
git add web/lib/sigil/file.ts web/lib/sigil/cli.ts web/app/data/sigils.json web/scripts/sigil.ts web/package.json web/scripts/check-out.ts web/test/sigil-file.test.ts
git commit -m "feat(web): publish /data/sigils.json and npm run sigil, so any mark can be redrawn from Basescan"
```

---

### Task 8: The docs page "How a sigil is drawn"

**Files:**
- Create: `web/content/docs/concepts/sigils.mdx`
- Modify: `web/content/docs/concepts/meta.json` (append `"sigils"` to `pages`)
- Create: `web/components/docs/SigilFigure.tsx`
- Modify: `web/lib/docs/data-components.ts` (append `"SigilFigure"` to `DATA_COMPONENTS`)
- Modify: `web/components/docs/mdx.tsx` (import and register `SigilFigure` beside `ReasonTable`)
- Modify: `web/lib/docs/component-text.ts` (add a `SigilFigure` renderer beside `ReasonTable: reasonTable`)
- Test: `web/test/sigil-docs.test.tsx`

**Interfaces:**
- Consumes: `RECORDED_SIGILS` and `RecordedSigilMark` (Tasks 5 and 6), plus `mdTable` and `code` from `component-text.ts` (already defined there).
- Produces: `SigilFigure()` (no props), and the docs route `/docs/concepts/sigils`.

- [ ] **Step 1: Write the failing test**

```tsx
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SigilFigure } from "@/components/docs/SigilFigure";
import { DATA_COMPONENTS } from "@/lib/docs/data-components";
import { RECORDED_SIGILS } from "@/lib/sigil/record";

describe("docs: How a sigil is drawn (spec 3.5)", () => {
  it("is registered as a data component", () => {
    expect(DATA_COMPONENTS).toContain("SigilFigure");
  });

  it("draws every recorded Decision with its name and a link to its page", () => {
    const html = renderToStaticMarkup(<SigilFigure />);
    for (const s of RECORDED_SIGILS) {
      expect(html).toContain(`href="/ledger/${s.n}"`);
      expect(html).toContain(s.verdict.replace(/&/g, "&amp;"));
    }
    expect((html.match(/data-sigil-kind=/g) ?? []).length).toBe(RECORDED_SIGILS.length);
  });

  it("publishes the grammar's numbers on the page", () => {
    const mdx = readFileSync(join(__dirname, "../content/docs/concepts/sigils.mdx"), "utf8");
    for (const s of ["r = 44", "r = 50", "24°", "k × 30°", "225°", "300°", "18, 26, 34, 40", "bytes 21 to 31", "<SigilFigure />"]) expect(mdx).toContain(s);
  });
});
```

- [ ] **Step 2: Run it and watch it fail**

Run: `npx vitest run test/sigil-docs.test.tsx`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement `web/components/docs/SigilFigure.tsx`**

```tsx
import { RecordedSigilMark } from "@/components/ui/Sigil";
import { RECORDED_SIGILS } from "@/lib/sigil/record";

/** The recorded Decisions' sigils in paper tone, each linking its /ledger page, for the docs page on the grammar. */
export function SigilFigure() {
  return (
    <ul className="not-prose my-6 grid list-none grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-4 p-0">
      {RECORDED_SIGILS.map((s) => (
        <li key={s.n} className="m-0">
          <a href={`/ledger/${s.n}`} aria-label={s.name} className="flex flex-col items-center gap-2 rounded-lg border border-fd-border p-3 no-underline">
            <RecordedSigilMark sigil={s} tone="paper" size={96} />
            <span className="text-sm font-medium">Decision {s.n}</span>
            <span className="text-center text-xs text-fd-muted-foreground">{s.verdict}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}
```

`fd-*` classes are Fumadocs' tokens and come with docs.css. If another docs component uses different border or muted token names, copy those names from `components/docs/content.tsx`.

- [ ] **Step 4: Register it**

In `web/lib/docs/data-components.ts`, append `"SigilFigure",` after `"MarketWeek",`.

In `web/components/docs/mdx.tsx`:
- add `import { SigilFigure } from "./SigilFigure";` next to the other imports;
- add `SigilFigure,` to the components map, next to `ReasonTable,`.

In `web/lib/docs/component-text.ts`:
- add `import { RECORDED_SIGILS } from "@/lib/sigil/record";`, matching that file's import style (if it uses relative imports, use `../sigil/record`);
- add this renderer next to `reasonTable`:

```ts
const sigilFigure: Render = () =>
  mdTable(
    ["Decision", "Transaction", "Log", "Kind", "Action", "Failed at", "Verdict"],
    RECORDED_SIGILS.map((s) => [
      link(`Decision ${s.n}`, `/ledger/${s.n}`),
      code(s.hash),
      String(s.logIndex),
      s.kind,
      code(s.action),
      s.at === null ? "" : "check" in s.at ? `check ${s.at.check}` : `after ${s.at.after}`,
      s.verdict,
    ]),
  );
```

Then add `SigilFigure: sigilFigure,` to the map next to `ReasonTable: reasonTable,`.

`lib/docs/data-components.ts` says to use relative imports only, because `source.config.ts` loads it outside Next. `component-text.ts` may have the same rule, so check its header comment. If it does, import `../sigil/record`. If the chain under it (`content/weighbook.ts` and onward) uses `@/` aliases that the fumadocs bundler cannot resolve, the build will say so. In that case, compute the table from a small generated JSON instead, `content/generated/sigils.json`, written by `npm run docs:gen` from `sigilsFile()`, and import that JSON from `component-text.ts`.

- [ ] **Step 5: Write the page `web/content/docs/concepts/sigils.mdx`**

````mdx
---
title: How a sigil is drawn
description: The rules that draw each recorded Decision as a mark from its transaction hash, so anyone can redraw one from Basescan.
type: reference
audience: [watcher, developer, evaluator]
status: live
lastReviewed: 2026-12-03
sources:
  - web/lib/sigil/seed.ts
  - web/lib/sigil/shape.ts
  - web/lib/sigil/svg.ts
  - web/lib/sigil/record.ts
  - web/content/reasons.ts
next: [concepts/refusal-codes, concepts/nine-checks]
---

Every [Decision](/docs/help/glossary#decision) the vault has recorded on Base is drawn on the site as a sigil: a ring, twelve feather ticks, five mirrored runes and a heart. The verdict, the action and the check that failed are facts from the Decision log. Everything else is a pure function of the transaction hash, so the same hash always draws the same mark, and you can redraw any of them yourself.

<SigilFigure />

## The seed

The seed is the transaction hash, lowercased, read as 32 bytes. The Decision's log index, masked to one byte, is XORed into byte 0 and byte 6. Every recorded Decision so far has log index 0, so its seed is its hash. Bytes 21 to 31 are not read.

## The rules

The drawing is 120 by 120 units, centred at (60, 60). Angles run clockwise from 12 o'clock. A point at radius r and angle θ is x = 60 + r·sin θ, y = 60 − r·cos θ, rounded to two decimals.

| Part | Read from | Rule |
|---|---|---|
| Feather ticks | bytes 0 to 5 | Tick i (0 to 11) sits at i × 30°. Nibble i is the high nibble of byte ⌊i/2⌋ for even i, the low nibble for odd i. The tick runs outward from r = 50 by 2, 4 or 6 units, chosen by the nibble mod 3. |
| Ring | the verdict | A circle at r = 44. Closed when the vault allowed the action or paid a bill. Broken when it refused. |
| Runes | bytes 6 to 20 | Stroke k (0 to 4) reads three bytes b0, b1, b2 from byte 6 + 3k. Angles a = b0 × 180 / 256 and b = b1 × 180 / 256; if they are within 1° of each other, b moves 90° on. The radius is 18, 26, 34, 40 by the top two bits of b2. The chord from (r, a) to (r, b) is drawn with its mirror across the vertical axis. |
| Heart | the action | `BUY` a filled disc of radius 5, `SELL` a ring of radius 5, `PAY_EXPENSE` a 5 by 5 block. |
| Gap | the check that failed | A refused ring has a 24° gap centred where the refusal sits on the path ([the nine checks](/docs/concepts/nine-checks)): check k at k × 30°, after 0 at 0°, after 7 at 225°, after 9 at 300°. A short crack marks each end, and the tick at the gap's centre is left out. |

Colours carry the verdict: blue for allowed, ember for refused, silver for a compute bill. The words always say it too: every mark on the site links to its Decision's page, named in full, for example "Refused · Market closed (MARKET_CLOSED)".

## Redraw one

From a checkout of the repository:

```bash
cd web
npm run sigil -- 3
npm run sigil -- --hash 0x… --kind refused --action BUY --check 4
```

The first command draws recorded Decision 3. The second draws any mark from its inputs, read off the Decision log on Basescan. The same inputs for every recorded Decision, with each drawing, are at [`/data/sigils.json`](/data/sigils.json).

Sigils are drawings of Decisions, not assets: nothing is minted and no transaction is sent to draw one.
````

Append `"sigils"` to `pages` in `web/content/docs/concepts/meta.json`, after `"treasury-loop"`.

- [ ] **Step 6: Run the docs test and the whole docs suite**

Run: `npx vitest run test/sigil-docs.test.tsx`
Expected: PASS.

Run: `npx vitest run test/docs`. If no such folder exists, run `npx vitest run -t docs`.
Expected: PASS. If a docs test needs generated data (for example a page count, a `tests.json` line count, or the search index), run `npm run docs:gen` and include the changed files under `web/content/generated/` in the commit. Fix only what the failing assertion names. If a glossary or frontmatter test rejects a field, use the value it expects, as `refusal-codes.mdx` does.

- [ ] **Step 7: Commit**

```bash
git add web/content/docs/concepts/sigils.mdx web/content/docs/concepts/meta.json web/components/docs/SigilFigure.tsx web/lib/docs/data-components.ts web/components/docs/mdx.tsx web/lib/docs/component-text.ts web/test/sigil-docs.test.tsx web/content/generated
git commit -m "docs(web): add How a sigil is drawn, with every recorded mark and the normative grammar"
```

---

### Task 9: Verify the whole branch and open the PR

**Files:** none new.

- [ ] **Step 1: Typecheck and the full unit suite**

Run: `cd E:/APP2028/wt-sigil/web && npm run typecheck && npx vitest run`
Expected: typecheck is clean, and every test passes (about 4,537 plus the new ones). If a flake from load appears (memory: vitest flakes under load), rerun only that file once and report it.

- [ ] **Step 2: Build and check the export**

Take the shared build lock as earlier sessions did: `/e/APP2028/.next-build-lock-a`, or `-b` if `-a` is taken. Then run:

`NEXT_PUBLIC_SITE_URL=https://maatonbase.xyz npx next build --webpack && node scripts/fix-export-segments.mjs out && NEXT_PUBLIC_SITE_URL=https://maatonbase.xyz npm run check:out`

Expected:
- the build succeeds;
- `out/data/sigils.json` exists;
- `out/docs/concepts/sigils.html` exists;
- check:out passes.

- [ ] **Step 3: The docs and weight e2e on the export**

Run the docs e2e with the repo's local e2e config (memory: port 4173 is taken, so use the local config used before):

`npx playwright test e2e/docs.spec.ts e2e/docs-a11y.spec.ts e2e/weight.spec.ts`

Expected: PASS. The landing's weight must be unchanged, because nothing on `/` changed and the night tokens are unused there. If `/` moves by more than 50 B, find out why before going on.

- [ ] **Step 4: Push and open the PR**

```bash
git push -u origin feat/sigil-engine
gh pr create --base main --title "feat(web): the sigil engine, every recorded Decision drawn from its hash" --body "<summary of tasks 1-8, the test counts from steps 1-3, and: Spec docs/superpowers/specs/2026-12-03-maat-night-hall-sigils-design.md section 3; plan docs/superpowers/plans/2026-12-03-night-hall-pr1-sigil-engine.md. Ends with: 🤖 Generated with [Claude Code](https://claude.com/claude-code)>"
```

If `docs/night-hall-spec` has not merged into `main` yet, wait for it first. The branch is stacked on it.

- [ ] **Step 5: Merge after a green `summary`**

Run: `gh pr checks <n> --watch`, then `gh pr merge <n> --merge`.
Expected: `summary` passes, and the PR merges. Never use `--admin` and never force-push.

---

## PRs 2-6

Each is planned in its own file when the PR before it merges, against the code as it then stands. The interfaces those
PRs consume from this one are fixed here:

| Interface | From |
|---|---|
| `RECORDED_SIGILS`, `RecordedSigil`, `SENDER_PHRASE`, `recordedSigilSvg` | `lib/sigil/record.ts` |
| `Sigil`, `RecordedSigilMark` | `components/ui/Sigil.tsx` |
| `sigilShape`, `SigilKind`, `SIGIL`, `gapAngle` | `lib/sigil/shape.ts` |
| `sigilSvg`, `sigilParts`, `sigilColours`, `SigilTone` | `lib/sigil/svg.ts` |
| `decisionSeed`, `scenarioSeed` | `lib/sigil/seed.ts` |
| tokens `night`, `night-2`, `night-line`, and the nine new `PALETTE` keys | `app/globals.css`, `brand/mark.ts` |

| Plan file | PR |
|---|---|
| `2026-12-0x-night-hall-pr2-world.md` | wrapper, remap, exceptions, `HallArt`, `SigilWall` |
| `…-pr3-motion.md` | the first-screen strip, the beats, How it works |
| `…-pr4-bands.md` | the bands, timeline marks, the per-Decision OG mark |
| `…-pr5-brand.md` | the ringed mark, `npm run brand`, og.png, the X files, the lexicon |
| `…-pr6-try.md` | weigh one yourself |
