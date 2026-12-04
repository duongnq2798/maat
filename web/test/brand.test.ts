// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { SatoriNode } from "satori";
import { beforeAll, describe, expect, it } from "vitest";
import { MARK, PALETTE } from "@/brand/mark";
import { BANNER_LEFT, type BrandFile, LIGHT_INSET, markSvg, OG_BAND, OG_RECORD_LEAD, ogSvg, pngSize, renderBrand, xBannerSvg } from "@/brand/render";
import { DECISION_PAGES } from "@/content/decision-pages";
import { RECORD_EYEBROW } from "@/content/record";
import { SITE } from "@/lib/site";
import { decisionSeed } from "@/lib/sigil/seed";

const WEB = fileURLToPath(new URL("../", import.meta.url));
let files: BrandFile[] = [];
const file = (path: string) => {
  const f = files.find((x) => x.path === path);
  if (!f) throw new Error(`not rendered: ${path}`);
  return f;
};

/** Draws an image with satori's node callback and returns a finder for the box of each text it drew, and its images. */
async function drawnText(draw: (onNode: (node: SatoriNode) => void) => Promise<string>) {
  const boxes: { text: string; left: number; top: number; right: number; bottom: number }[] = [];
  const images: { src: string; left: number; top: number; right: number; bottom: number }[] = [];
  await draw((n) => {
    const box = { left: n.left, top: n.top, right: n.left + n.width, bottom: n.top + n.height };
    if (n.textContent) boxes.push({ text: n.textContent, ...box });
    if (n.type === "img") images.push({ src: String((n.props as { src?: unknown }).src), ...box });
  });
  const at = (text: string) => {
    const box = boxes.find((b) => b.text === text);
    if (!box) throw new Error(`not drawn: "${text}"; drawn: ${boxes.map((b) => `"${b.text}"`).join(", ")}`);
    return box;
  };
  return Object.assign(at, { boxes, images });
}

const decoded = (src: string) => Buffer.from(src.replace(/^data:image\/svg\+xml;base64,/, ""), "base64").toString("utf8");

beforeAll(async () => {
  files = await renderBrand();
}, 60_000);

describe("brand assets (spec §6)", () => {
  it.each([
    ["brand/out/favicon-32.png", 32, 32],
    ["brand/out/icon-512.png", 512, 512],
    ["brand/out/apple-icon-180.png", 180, 180],
    ["brand/out/og.png", 1200, 630],
    ["brand/out/x-avatar.png", 400, 400],
    ["brand/out/x-banner.png", 1500, 500],
    ["app/icon.png", 512, 512],
    ["app/apple-icon.png", 180, 180],
    ["app/opengraph-image.png", 1200, 630],
  ])("%s is %ix%i", (path, w, h) => {
    expect(pngSize(file(path).data as Buffer)).toEqual({ width: w, height: h });
  });

  it("favicon.ico wraps the 32px PNG", () => {
    const ico = file("app/favicon.ico").data as Buffer;
    expect([ico.readUInt16LE(0), ico.readUInt16LE(2), ico.readUInt16LE(4)]).toEqual([0, 1, 1]);
    expect(ico.readUInt8(6)).toBe(32);
    expect(ico.readUInt32LE(18)).toBe(22);
    expect(ico.subarray(22, 30)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  });

  it("SVGs stand alone: same geometry as the site mark, wordmark drawn as paths", () => {
    for (const p of ["brand/src/mark.svg", "brand/src/mark-light.svg"]) {
      const svg = file(p).data as string;
      expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"');
      expect(svg).toContain(MARK.beam);
      expect(svg).toContain(MARK.feather);
    }
    expect(file("brand/src/lockup.svg").data).not.toContain("<text");
  });

  it("the committed OG alt text has no trailing newline, and says what the card shows without a count", () => {
    // Reads the file on disk: the in-memory string cannot catch a newline added when it was written.
    const alt = readFileSync(join(WEB, "app/opengraph-image.alt.txt"), "utf8");
    expect(alt).toBe(
      `Maat: the AI agent that knows when not to trade. ${SITE.tagline} Under the headline, on a night band, the mark of every Decision recorded on Base mainnet, each drawn from its own transaction hash.`,
    );
    expect(alt).not.toMatch(/\d/);
  });

  it("the README's og.png alt is the card's own alt text", () => {
    const readme = readFileSync(join(WEB, "../README.md"), "utf8");
    const alt = /<img src="web\/brand\/out\/og\.png" alt="([^"]*)"/.exec(readme)?.[1];
    expect(alt).toBe(readFileSync(join(WEB, "app/opengraph-image.alt.txt"), "utf8"));
  });

  it("the OG card is the paper landing: the lockup, the tagline and the H1 on paper, the H1's last words in Base Blue", async () => {
    const at = await drawnText((onNode) => ogSvg(onNode));
    const tagline = at(SITE.tagline);
    const first = at("The AI agent that knows");
    const last = at("when not to trade.");
    // Og(): 72 px side margins.
    for (const box of [tagline, first, last]) {
      expect(box.left).toBeGreaterThanOrEqual(72);
      expect(box.right).toBeLessThanOrEqual(1200 - 72);
    }
    expect(last.top, "the blue line is the H1's second").toBeGreaterThanOrEqual(first.bottom - 1);
    expect(tagline.bottom, "the tagline is on the lockup's row, above the H1").toBeLessThan(first.top);
    const svg = await ogSvg();
    expect(svg).toContain(`fill="${PALETTE.accent}"`);
  }, 30_000);

  it("the OG card's night band draws every recorded Decision's mark, numbered, under the H1, with no Base Blue on night", async () => {
    const at = await drawnText((onNode) => ogSvg(onNode));
    const marks = at.images.filter((i) => decoded(i.src).includes('viewBox="0 0 120 120"'));
    expect(marks).toHaveLength(DECISION_PAGES.length);
    const h1 = at("when not to trade.");
    const lead = at(OG_RECORD_LEAD);
    expect(lead.top, "the band's lead is under the H1").toBeGreaterThan(h1.bottom);
    for (const m of marks) {
      expect(m.top).toBeGreaterThan(lead.bottom);
      expect(m.left).toBeGreaterThanOrEqual(72);
      expect(m.right).toBeLessThanOrEqual(1200 - 72);
      expect(m.bottom).toBeLessThanOrEqual(630);
      expect(decoded(m.src).toUpperCase(), "Base Blue never stands on night").not.toContain(PALETTE.accent.toUpperCase());
    }
    // Each mark carries its Decision's number under it.
    for (const [i, p] of DECISION_PAGES.entries()) {
      const label = at.boxes.find((b) => b.text === String(p.n) && b.top >= marks[i]!.bottom);
      expect(label, `Decision ${p.n}'s number`).toBeDefined();
    }
    // The band's content sits in its middle: as much night above the eyebrow as under the numbers.
    const bandTop = 630 - OG_BAND.height; // under the 1 px seam
    const numbers = at.boxes.filter((b) => DECISION_PAGES.some((p) => b.text === String(p.n)) && b.top >= marks[0]!.bottom);
    const above = Math.min(at(RECORD_EYEBROW.toUpperCase()).top, lead.top) - bandTop;
    const below = 630 - Math.max(...numbers.map((b) => b.bottom));
    expect(Math.abs(above - below), `night above ${above} px, under ${below} px`).toBeLessThanOrEqual(6);
  }, 30_000);

  it("the X banner draws the tagline, the H1 and every recorded mark right of x = 560", async () => {
    const at = await drawnText((onNode) => xBannerSvg(onNode));
    expect(BANNER_LEFT).toBe(560);
    const marks = at.images.filter((i) => decoded(i.src).includes('viewBox="0 0 120 120"'));
    expect(marks).toHaveLength(DECISION_PAGES.length);
    for (const box of [at(SITE.tagline), at("The AI agent that knows"), at("when not to trade."), ...marks]) {
      expect(box.left).toBeGreaterThanOrEqual(BANNER_LEFT);
      expect(box.right).toBeLessThanOrEqual(1500 - 96);
    }
    for (const m of marks) expect(decoded(m.src).toUpperCase()).not.toContain(PALETTE.accent.toUpperCase());
  }, 30_000);

  it("committed SVGs and alt text match a fresh render (run npm run brand after changing the mark)", () => {
    for (const p of [
      "brand/src/mark.svg",
      "brand/src/mark-light.svg",
      "brand/src/lockup.svg",
      "app/opengraph-image.alt.txt",
    ]) {
      expect(readFileSync(join(WEB, p), "utf8"), p).toBe(file(p).data);
    }
  });

  it("the feather ring is redrawn from Decision 2, the vault's first Yes (the Night Hall, section 8)", () => {
    const first = DECISION_PAGES.find((p) => p.row.allowed);
    expect(first?.n).toBe(MARK.ring.decision);
    const seed = decisionSeed(first!.log.transactionHash, first!.log.logIndex);
    const nibble = (i: number) => (i % 2 === 0 ? seed[i >> 1]! >> 4 : seed[i >> 1]! & 0x0f);
    const r2 = (v: number) => Math.round(v * 100) / 100;
    const c = MARK.size / 2;
    const want: number[][] = [];
    for (let i = 0; i < 12; i++) {
      const a = (i * 30 * Math.PI) / 180;
      const at = (r: number) => [r2(c + r * Math.sin(a)), r2(c - r * Math.cos(a))];
      want.push([...at(MARK.ring.from), ...at(MARK.ring.from - MARK.ring.lengths[nibble(i) % 3]!)]);
    }
    // Reads the path's ticks back: each an absolute M and one relative l, h or v. A number may start with its sign or
    // its point, as in "l-.4.69", so the pattern names a number's own form.
    const NUM = String.raw`-?(?:\d+(?:\.\d+)?|\.\d+)`;
    const tick = new RegExp(`M(${NUM}) (${NUM})([lhv])(${NUM})(?: ?(${NUM}))?`, "g");
    const got = [...MARK.ring.d.matchAll(tick)].map((m) => {
      const [x, y, dx] = [Number(m[1]), Number(m[2]), Number(m[4])];
      const [ex, ey] = m[3] === "h" ? [x + dx, y] : m[3] === "v" ? [x, y + dx] : [x + dx, y + Number(m[5])];
      return [x, y, r2(ex), r2(ey)];
    });
    expect(MARK.ring.d.replace(tick, ""), "nothing but the ticks").toBe("");
    expect(got).toEqual(want);
  });

  it("the ring stays clear of the beam and the order block, and inside the tile", () => {
    const cap = MARK.ring.width / 2;
    const inner = MARK.ring.from - Math.max(...MARK.ring.lengths) - cap;
    const outer = MARK.ring.from + cap;
    // The glyph's farthest points from the centre: the crossbar's ends (7, 10) and (23, 10) with the stroke's half.
    const glyph = Math.hypot(15 - 7, 15 - 10) + MARK.beamWidth / 2;
    expect(inner).toBeGreaterThan(glyph);
    expect(outer).toBeLessThan(MARK.size / 2);
    // The light mark's outline (1.5 wide, at 0.75) has its inner edge 13.5 from the centre: the inset ring keeps 1.5 clear.
    expect(outer * LIGHT_INSET).toBeLessThanOrEqual(MARK.size / 2 - 1.5 - 1.5);
  });

  it("the site mark stands on the night tile inside its ring; the ink tile keeps the mark before it, for the Receipts banners", () => {
    const night = markSvg("dark");
    expect(night).toContain(`fill="${PALETTE.night}"`);
    expect(night).toContain(`<path d="${MARK.ring.d}" fill="none" stroke="${PALETTE.feather}"`);
    expect(file("brand/src/mark.svg").data).toBe(night);
    const ink = markSvg("dark", PALETTE.accent, "ink");
    expect(ink).toContain(`fill="${PALETTE.ink}"`);
    expect(ink).not.toContain(MARK.ring.d);
    expect(markSvg("light", "#123456", "ink")).not.toContain(MARK.ring.d);
    expect(markSvg("light")).toContain(`stroke="${PALETTE.accent}"`);
  });

  it("PALETTE matches the CSS tokens", () => {
    const css = readFileSync(join(WEB, "app/globals.css"), "utf8");
    const token = (name: string) => new RegExp(`--color-${name}:\\s*(#[0-9A-Fa-f]{6})`).exec(css)?.[1]?.toUpperCase();
    const fromCss = {
      paper: token("bg"),
      ink: token("ink"),
      ink2: token("ink-2"),
      line: token("line"),
      lineSoft: token("line-soft"),
      grid: token("grid"),
      accent: token("accent"),
      accentTint: token("accent-tint"),
      refuse: token("refuse"),
      refuseTint: token("refuse-tint"),
      feather: token("feather"),
      ink3: token("ink-3"),
      lcd2: token("lcd-2"),
      passLit: token("pass-lit"),
      lampPass: token("lamp-pass"),
      refuseLit: token("refuse-lit"),
      lampRefuse: token("lamp-refuse"),
      night: token("night"),
      night2: token("night-2"),
      nightLine: token("night-line"),
    };
    // Every PALETTE key is compared, so a key added to PALETTE without a token here fails.
    expect(Object.keys(fromCss).sort()).toEqual(Object.keys(PALETTE).sort());
    expect(fromCss).toEqual(PALETTE);
  });
});
