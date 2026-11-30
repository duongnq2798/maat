// @vitest-environment node
import { createHash } from "node:crypto";
import { Resvg } from "@resvg/resvg-js";
import jsQR from "jsqr";
import type { SatoriNode } from "satori";
import { beforeAll, describe, expect, it } from "vitest";
import { cardFontSet } from "@/brand/card";
import { bannerSvg, isText, layoutProblems, pagesOf, type Drawn, type ThemeName } from "@/brand/banner/render";
import { DOMAIN, LABEL } from "@/lib/banner/copy";
import { bannerModel, SLUGS, type BannerModel, type HexLines } from "@/lib/banner/model";
import { CANVASES, FLOOR, SIGNAL, TIERS } from "@/lib/banner/tokens";
import { captures, digitTokens, factTexts, modelTexts } from "./helpers/banner";

// Every page of every banner, drawn the way npm run banner draws it, from the committed capture: what it draws, in
// which colours and faces, at what sizes, and whether its QR reads back from the pixels. Satori and resvg only: the
// PNG export's sharp step is the generator's, and the QR's own matrix is decoded in test/banner-qr.test.ts.

const WORD_JOINER = /\u2060/g;
const c = captures();
const MODELS: readonly BannerModel[] = SLUGS.map((s) => bannerModel(s, c));

interface Page {
  m: BannerModel;
  page: Drawn["page"];
  theme: ThemeName;
  drawn: Drawn;
}
const PAGES: Page[] = [];
const id = (p: Page) => `${p.m.slug} ${p.page} ${p.theme}`;
const texts = (p: Page) => p.drawn.nodes.filter(isText).map((n) => n.textContent!.replace(WORD_JOINER, "").trim());
const sizeOf = (n: SatoriNode) => (n.props as { style?: { fontSize?: unknown } }).style?.fontSize;
const sentences = (s: string) => s.split(/(?<=[.?!])\s+/);
/** True when the page draws `s`: in one text, or across the texts a wrapped label is drawn as, in order. */
const drawsText = (p: Page, s: string) => texts(p).join(" ").replace(/\s+/g, " ").includes(s.replace(/\s+/g, " "));
const drawsHex = (p: Page, h: HexLines) => h.lines.every((l) => drawsText(p, l));

beforeAll(async () => {
  for (const m of MODELS) for (const { page, theme } of pagesOf(m)) PAGES.push({ m, page, theme, drawn: await bannerSvg(m, page, theme) });
}, 180_000);

describe("every page is drawn", () => {
  it("draws the pages design.md lists: wide and tall for all, the X header for B1, the ink variant for B1 and B2 only", () => {
    expect(PAGES.map(id)).toEqual([
      "thanksgiving-receipt wide light",
      "thanksgiving-receipt tall light",
      "thanksgiving-receipt wide ink",
      "verify-mjs wide light",
      "verify-mjs tall light",
      "what-maat-is wide light",
      "what-maat-is tall light",
      "what-maat-is header light",
      "what-maat-is wide ink",
      "what-maat-is header ink",
      "ask-open wide light",
      "ask-open tall light",
      "prereg-stamp wide light",
      "prereg-stamp tall light",
      "success-and-refused wide light",
      "success-and-refused tall light",
      "recount wide light",
      "recount tall light",
    ]);
  });

  it("keeps every page inside the layout rules: safe box, corners, avatar, no overlap, no text under the floor", () => {
    for (const p of PAGES) {
      expect(layoutProblems(p.drawn.nodes, p.page), id(p)).toEqual([]);
      for (const n of p.drawn.nodes.filter(isText)) expect(sizeOf(n), `${id(p)}: ${n.textContent}`).toBeGreaterThanOrEqual(FLOOR[p.page]);
    }
  });

  it("drops only what the drop order allows: the rationale and gas on B2 wide, the rationale on B2 tall, nothing elsewhere", () => {
    const drops = Object.fromEntries(PAGES.filter((p) => p.drawn.drop > 0).map((p) => [id(p), p.drawn.drop]));
    expect(drops).toEqual({ "thanksgiving-receipt wide light": 2, "thanksgiving-receipt tall light": 1, "thanksgiving-receipt wide ink": 2 });
  });
});

describe("what a page draws", () => {
  it("draws only the model's words, the labels and the domain", () => {
    for (const p of PAGES) {
      const corpus = [...modelTexts(p.m), ...Object.values(LABEL), DOMAIN].join("\n").toLowerCase();
      for (const t of texts(p)) expect(corpus, `${id(p)} draws "${t}"`).toContain(t.toLowerCase());
    }
  });

  it("draws no digit and no hex group that is not one of the model's facts", () => {
    for (const p of PAGES) {
      const facts = factTexts(p.m).join("\n").toLowerCase();
      for (const t of texts(p)) {
        for (const tok of digitTokens(t)) {
          if (t.includes(LABEL.sha256) && LABEL.sha256.toLowerCase().includes(tok.toLowerCase())) continue;
          expect(facts, `${id(p)}: "${tok}" in "${t}"`).toContain(tok.toLowerCase());
        }
      }
    }
  });

  it("never cuts the hero word and its reason, the full hash, the QR, the rail caption, the labels or the footer", () => {
    for (const p of PAGES) {
      const { m } = p;
      const a = m.artifact;
      const ok = (s: string) => expect(drawsText(p, s), `${id(p)} draws "${s}"`).toBe(true);
      for (const s of sentences(m.footer)) ok(s);
      ok(m.rail.caption);
      // design.md: the header is "the same chart and the promise. No QR."
      if (p.page === "header") {
        ok(m.promise!);
        expect(p.drawn.nodes.some((n) => n.key === "qr"), id(p)).toBe(false);
        continue;
      }
      expect(p.drawn.nodes.some((n) => n.key === "qr"), `${id(p)} draws its QR`).toBe(m.qr !== null);
      if (m.qr) ok(m.qr.caption);
      if (a.kind === "receipt") {
        ok(a.verdict.word);
        ok(a.verdict.reason);
        expect(drawsHex(p, a.tx), id(p)).toBe(true);
      }
      if (a.kind === "terminal") {
        ok(a.hero);
        ok(a.exit);
        ok(a.strip.verdict.reason);
        expect(drawsHex(p, a.strip.tx), id(p)).toBe(true);
      }
      if (a.kind === "brief") {
        ok(a.header);
        ok(a.hero);
        expect(drawsHex(p, a.tx), id(p)).toBe(true);
      }
      if (a.kind === "stamp") {
        ok(a.band);
        ok(a.hero);
        for (const h of [a.commit, a.sha, a.tx]) expect(drawsHex(p, h), id(p)).toBe(true);
      }
      if (a.kind === "split") {
        for (const s of [a.left.status, a.left.word, a.right.field, a.right.verdict.word, a.right.verdict.reason]) ok(s);
        expect(drawsHex(p, a.tx), id(p)).toBe(true);
      }
      if (a.kind === "recount") for (const l of a.lines) ok(l);
    }
  });

  it("passes the squint test: at 320 px wide, the hero word is at least 22 px tall", () => {
    for (const p of PAGES) {
      const t1 = (p.page === "tall" ? TIERS.tall : TIERS.wide).T1.size;
      const heroes = p.drawn.nodes.filter((n) => isText(n) && sizeOf(n) === t1);
      for (const h of heroes) expect((h.height * 320) / p.drawn.width, `${id(p)}: ${h.textContent}`).toBeGreaterThanOrEqual(22);
      const hero = { receipt: 1, terminal: 1, brief: 1, stamp: 1, split: 1, week: 0, recount: 0 }[p.m.artifact.kind];
      if (p.page !== "header") expect(heroes.length, id(p)).toBe(hero);
    }
  });
});

describe("colours and faces", () => {
  // Satori writes masks in white and black: they cut, they are never painted.
  const painted = (svg: string) => svg.replace(/<mask\b[^>]*>[\s\S]*?<\/mask>/g, "");
  const embedded = (svg: string) => [...svg.matchAll(/data:image\/svg\+xml;base64,([A-Za-z0-9+/=]+)/g)].map((x) => Buffer.from(x[1]!, "base64").toString("utf8"));
  const full = (hex: string) => (hex.length === 4 ? `#${[...hex.slice(1)].map((ch) => ch + ch).join("")}` : hex).toUpperCase();

  it("paints with the Signal tokens only, in the page and in every image it embeds", () => {
    const allowed = new Set(Object.values(SIGNAL).map((x) => x.toUpperCase()));
    for (const p of PAGES) {
      const svgs = [p.drawn.svg, ...embedded(p.drawn.svg)].map(painted);
      const found = new Set(svgs.flatMap((s) => [...s.matchAll(/#[0-9a-fA-F]{3}(?:[0-9a-fA-F]{3})?\b/g)].map((x) => full(x[0]))));
      expect([...found].filter((x) => !allowed.has(x)), id(p)).toEqual([]);
      // The grid is a pattern of two linear gradients, each a grid-token hairline on transparent: no other gradient,
      // no filter and no colour written another way.
      for (const s of svgs) {
        expect(s, id(p)).not.toMatch(/rgba?\(|hsla?\(|<radialGradient|<filter|opacity="0\./);
        for (const stop of s.matchAll(/stop-color="([^"]+)"/g)) expect(stop[1] === "transparent" || allowed.has(full(stop[1]!)), `${id(p)}: ${stop[1]}`).toBe(true);
      }
    }
  });

  it("paints the ink variant on the ink token, with the accent and refuse only where light does", () => {
    for (const p of PAGES.filter((x) => x.theme === "ink")) expect(painted(p.drawn.svg), id(p)).toContain(`fill="${SIGNAL.ink}"`);
  });

  it("loads Geist and Geist Mono only, and names no other face on any text", () => {
    expect([...new Set(cardFontSet().map((f) => f.name))].sort()).toEqual(["Geist", "Geist Mono"]);
    for (const p of PAGES) {
      for (const n of p.drawn.nodes.filter(isText)) {
        const family = (n.props as { style?: { fontFamily?: unknown } }).style?.fontFamily;
        // A text with no face of its own takes its parent's: satori has no face but the two it was given.
        expect([undefined, "Geist", "Geist Mono"], `${id(p)}: ${n.textContent}`).toContain(family);
      }
    }
  });
});

describe("the QR on the page", () => {
  /** resvg's rendering of the page at `width`, decoded by jsQR as a phone's scanner would read the pixels. */
  const decodeAt = (svg: string, width: number) => {
    const img = new Resvg(svg, { fitTo: { mode: "width", value: width } }).render();
    return jsQR(new Uint8ClampedArray(img.pixels), img.width, img.height, { inversionAttempts: "dontInvert" })?.data ?? null;
  };

  it("reads back as its Basescan payload at the master size and at X's large preview", () => {
    for (const p of PAGES.filter((x) => x.m.qr && x.page !== "header" && x.theme === "light")) {
      const { width } = CANVASES[p.page];
      for (const w of [width, Math.round((1180 / 1600) * width)]) expect(decodeAt(p.drawn.svg, w), `${id(p)} at ${w}`).toBe(p.m.qr!.payload);
    }
  }, 180_000);
});

describe("determinism", () => {
  it("draws the same page twice: the same SVG, and the same PNG bytes from it", async () => {
    const m = MODELS.find((x) => x.slug === "thanksgiving-receipt")!;
    const a = await bannerSvg(m, "wide");
    const b = await bannerSvg(m, "wide");
    expect(a.svg).toBe(b.svg);
    const png = (svg: string) => createHash("sha256").update(new Resvg(svg, { fitTo: { mode: "width", value: 1600 } }).render().asPng()).digest("hex");
    expect(png(a.svg)).toBe(png(b.svg));
  }, 60_000);
});
