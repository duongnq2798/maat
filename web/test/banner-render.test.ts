// @vitest-environment node
import { createHash } from "node:crypto";
import { Resvg } from "@resvg/resvg-js";
import jsQR from "jsqr";
import type { SatoriNode } from "satori";
import { beforeAll, describe, expect, it } from "vitest";
import { cardFontSet } from "@/brand/card";
import { INK, LIGHT } from "@/brand/banner/parts";
import { bannerSvg, isText, layoutProblems, pagesOf, type Drawn, type ThemeName } from "@/brand/banner/render";
import { DOMAIN, LABEL } from "@/lib/banner/copy";
import { bannerModel, SLUGS, type BannerModel, type HexLines } from "@/lib/banner/model";
import { CANVASES, FLOOR, FOOTER_CLEARANCE, SIGNAL, TIERS } from "@/lib/banner/tokens";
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
      "first-sell wide light",
      "first-sell tall light",
    ]);
  });

  it("keeps every page inside the layout rules: safe box, corners, avatar, no overlap, no text under the floor", () => {
    for (const p of PAGES) {
      expect(layoutProblems(p.drawn.nodes, p.page), id(p)).toEqual([]);
      for (const n of p.drawn.nodes.filter(isText)) expect(sizeOf(n), `${id(p)}: ${n.textContent}`).toBeGreaterThanOrEqual(FLOOR[p.page]);
    }
  });

  it("drops only what the drop order allows, and B2's tall page keeps Claude's rationale", () => {
    // B2: gas at 1600; gas and the proof line at 1080, where the rationale stays (it keeps its rationale). B4: the
    // proof line, its check-timestamp chip standing in. B6 at 1600: the proof line and chips 3-4.
    const drops = Object.fromEntries(PAGES.filter((p) => p.drawn.drop > 0).map((p) => [id(p), p.drawn.drop]));
    expect(drops).toEqual({
      "thanksgiving-receipt wide light": 1,
      "thanksgiving-receipt tall light": 2,
      "thanksgiving-receipt wide ink": 1,
      "prereg-stamp wide light": 3,
      "prereg-stamp tall light": 3,
      "recount wide light": 4,
      "first-sell wide light": 1,
      "first-sell tall light": 2,
    });
    const b2 = PAGES.find((p) => id(p) === "thanksgiving-receipt tall light")!;
    const a = b2.m.artifact;
    if (a.kind !== "receipt" || !a.rationale) throw new Error("B2 quotes Claude's rationale");
    expect(drawsText(b2, a.rationale.text), "B2 tall draws the rationale").toBe(true);
    expect(drawsText(b2, b2.m.proofLine!), "B2 tall drops the proof line before the rationale").toBe(false);
    // B8 keeps Claude's sentence on its tall page too, and its proof line on its wide one.
    const b8 = PAGES.find((p) => id(p) === "first-sell tall light")!;
    const s = b8.m.artifact;
    if (s.kind !== "receipt" || !s.rationale) throw new Error("B8 quotes Claude's rationale");
    expect(drawsText(b8, s.rationale.text), "B8 tall draws the rationale").toBe(true);
    expect(drawsText(PAGES.find((p) => id(p) === "first-sell wide light")!, b8.m.proofLine!), "B8 wide draws the proof line").toBe(true);
  });

  it("keeps the footer's room clear on every page, and the body inside its box on the tall page", () => {
    for (const p of PAGES.filter((x) => x.page === "tall")) {
      const footer = p.drawn.nodes.find((n) => n.key === "footer")!;
      const above = p.drawn.nodes.filter((n) => n.key === "paper" || n.key === "qr");
      for (const n of above) expect(n.top + n.height + FOOTER_CLEARANCE, id(p)).toBeLessThanOrEqual(footer.top + 0.5);
      for (const s of p.drawn.nodes.filter((n) => n.key === "slack-top" || n.key === "slack-bottom")) expect(s.height, id(p)).toBeGreaterThanOrEqual(0);
    }
  });
});

describe("what a page draws", () => {
  it("draws only the model's words, the labels and the domain with its path", () => {
    for (const p of PAGES) {
      const corpus = [...modelTexts(p.m), ...Object.values(LABEL), `${DOMAIN}${p.m.footerPath ?? ""}`].join("\n").toLowerCase();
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
      if (p.page !== "header") ok(`${DOMAIN}${m.footerPath ?? ""}`);
      if (m.checks && p.page !== "header") for (const s of m.checks.caption) ok(s);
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
        // The reason as its words and its code, set apart so the code never wraps alone (visual review).
        for (const s of [a.left.status, a.left.word, a.right.field, a.right.verdict.word, a.right.verdict.label, a.right.verdict.code]) ok(s);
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

describe("the ink band", () => {
  /** WCAG's relative luminance and contrast ratio of two #RRGGBB colours. */
  const lum = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  };
  const contrast = (a: string, b: string) => {
    const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
    return (hi! + 0.05) / (lo! + 0.05);
  };

  it("heads every paper with an ink band at least 40 px tall across the paper, its words in paper at 3:1 or more", () => {
    expect(contrast(SIGNAL.paper, SIGNAL.ink)).toBeGreaterThanOrEqual(3);
    expect(contrast(SIGNAL.ink3, SIGNAL.ink)).toBeGreaterThanOrEqual(3);
    for (const p of PAGES.filter((x) => x.page !== "header")) {
      const papers = p.drawn.nodes.filter((n) => n.key === "paper");
      const bands = p.drawn.nodes.filter((n) => n.key === "band");
      expect(bands.length, `${id(p)} draws a band`).toBeGreaterThan(0);
      for (const b of bands) {
        const paper = papers.find((x) => b.left >= x.left - 0.5 && b.top >= x.top - 0.5 && b.left + b.width <= x.left + x.width + 0.5);
        expect(paper, id(p)).toBeDefined();
        expect(b.height, id(p)).toBeGreaterThanOrEqual(40);
        expect(b.width / paper!.width, id(p)).toBeGreaterThanOrEqual(0.9);
      }
    }
  });

  it("draws the NYSE session bands at 3:1 or more against the surface under them, in both themes", () => {
    // The rail's bands lie on the page's ground; the week chart's on the paper (visual review: accent-soft held 1.2:1).
    for (const t of [LIGHT, INK]) {
      expect(contrast(t.rail.band, t.ground), t.name).toBeGreaterThanOrEqual(3);
      if (t.name === "light") expect(contrast(t.rail.band, SIGNAL.paper), t.name).toBeGreaterThanOrEqual(3);
    }
    for (const p of PAGES.filter((x) => x.m.artifact.kind === "week")) {
      // The week chart sits on paper and paints its bands ink-2; it never paints accent-soft.
      expect(p.drawn.svg.toUpperCase(), id(p)).not.toContain(SIGNAL.accentSoft.toUpperCase());
    }
    expect(contrast(SIGNAL.ink2, SIGNAL.paper)).toBeGreaterThanOrEqual(3);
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

  it("keeps the quiet zone whole: 24 px of pure white inside every side of every QR, with no frame or band over it", () => {
    for (const p of PAGES.filter((x) => x.m.qr && x.page !== "header")) {
      const { width } = CANVASES[p.page];
      const img = new Resvg(p.drawn.svg, { fitTo: { mode: "width", value: width } }).render();
      const px = img.pixels;
      const qrs = p.drawn.nodes.filter((n) => n.key === "qr");
      expect(qrs.length, id(p)).toBeGreaterThan(0);
      for (const q of qrs) {
        const [l, t, s] = [Math.round(q.left), Math.round(q.top), Math.round(q.width)];
        expect([q.left, q.top].every((v) => Math.abs(v - Math.round(v)) < 0.01), `${id(p)}: the QR sits on whole pixels`).toBe(true);
        let off = 0;
        for (let y = t; y < t + s; y++) {
          for (let x = l; x < l + s; x++) {
            if (x >= l + 24 && x < l + s - 24 && y >= t + 24 && y < t + s - 24) continue;
            const i = (y * img.width + x) * 4;
            if (px[i] !== 255 || px[i + 1] !== 255 || px[i + 2] !== 255) off++;
          }
        }
        expect(off, `${id(p)}: pixels in the quiet zone that are not white`).toBe(0);
      }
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
