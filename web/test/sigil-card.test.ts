import { describe, expect, it } from "vitest";
import { PALETTE } from "@/brand/mark";
import { plainBriefText } from "@/lib/chain/inbox";
import { BRIEF_CARD, briefCardFile, briefCardSvg, columns, fitBrief, wrapPlain, xmlText } from "@/lib/sigil/card";
import { decisionSeed } from "@/lib/sigil/seed";
import { briefParts, briefShape } from "@/lib/sigil/brief";

const TX = `0x${"5a".repeat(16)}${"c3".repeat(16)}` as const;
const FROM = "0x00000000000000000000000000000000000A11cE" as const;
const card = (text: string, over: Partial<Parameters<typeof briefCardSvg>[0]> = {}) =>
  briefCardSvg({ id: 7, txHash: TX, logIndex: 3, from: FROM, text, site: "maatonbase.xyz", ...over }, PALETTE);
const U = (code: number) => String.fromCodePoint(code);

/** Every text node of the card, in order. */
const texts = (svg: string) => [...new DOMParser().parseFromString(svg, "image/svg+xml").querySelectorAll("text")].map((t) => t.textContent ?? "");

describe("wrapPlain", () => {
  it("wraps at the width between words, keeps the sender's line breaks and hard-breaks a word longer than a line", () => {
    expect(wrapPlain("aaa bbb ccc", 7, 9)).toEqual({ lines: ["aaa bbb", "ccc"], cut: false });
    expect(wrapPlain("one\ntwo", 40, 9)).toEqual({ lines: ["one", "two"], cut: false });
    expect(wrapPlain("abcdefghij", 4, 9)).toEqual({ lines: ["abcd", "efgh", "ij"], cut: false });
  });

  it("counts code points, so an emoji or an astral letter is never split", () => {
    const e = U(0x1f600);
    expect(wrapPlain(`${e}${e}${e}`, 4, 9).lines).toEqual([`${e}${e}`, e]);
    const g = U(0x10348);
    expect(wrapPlain(`${g}${g}${g}`, 2, 9).lines).toEqual([`${g}${g}`, g]);
  });

  it("gives a wide character (CJK, Hangul, fullwidth, emoji) two columns, as a mono face draws it", () => {
    expect(columns("ab")).toBe(2);
    expect(columns("中文")).toBe(4);
    expect(columns("가")).toBe(2);
    expect(columns("Ａ")).toBe(2);
    expect(columns(U(0x1f600))).toBe(2);
    expect(wrapPlain("中文字", 4, 9).lines).toEqual(["中文", "字"]);
    expect(wrapPlain("ab 中文", 5, 9).lines).toEqual(["ab", "中文"]);
    const r = wrapPlain("中".repeat(9), 4, 2);
    expect(r.cut).toBe(true);
    for (const l of r.lines) expect(columns(l)).toBeLessThanOrEqual(4);
  });

  it("cuts at the last line with an ellipsis and says it did", () => {
    const r = wrapPlain("aa bb cc dd ee", 5, 2);
    expect(r.cut).toBe(true);
    expect(r.lines).toHaveLength(2);
    expect(r.lines[1]!.endsWith("…")).toBe(true);
    expect([...r.lines[1]!].length).toBeLessThanOrEqual(5);
  });
});

describe("xmlText", () => {
  it("escapes markup and drops what XML 1.0 cannot hold, so a brief is only ever a text node", () => {
    expect(xmlText(`<a href="x">&'`)).toBe("&lt;a href=&quot;x&quot;&gt;&amp;&apos;");
    expect(xmlText(`a${U(1)}b${U(0xfffe)}c`)).toBe(`a${U(0xfffd)}b${U(0xfffd)}c`);
    expect(xmlText(`x${"\ud800"}y`)).toBe(`x${U(0xfffd)}y`);
  });
});

describe("briefCardSvg: the card a sender saves (traction plan S5)", () => {
  it("is a 1200 x 675 SVG that parses, with the brief's own mark drawn from its hash and log index", () => {
    const svg = card("hello");
    const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
    expect(doc.querySelector("parsererror")).toBeNull();
    expect(svg).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="1200" height="675" viewBox="0 0 1200 675"/);
    const runes = briefParts(briefShape(decisionSeed(TX, 3), BRIEF_CARD.mark), "paper", PALETTE).find((p) => p.part === "runes")!;
    expect(svg).toContain(`d="${runes.attrs.d}"`);
    expect(svg).toContain('data-sigil-kind="brief"');
  });

  it("writes the brief as plain text: markup, links and hidden code points stay inert", () => {
    const hostile = `<script>alert(1)</script><a href="https://evil.example">x</a> invoice${U(0x202e)}fdp.exe`;
    const svg = card(hostile);
    // Only the card's own elements, and no attribute that links, loads or runs anything.
    const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
    const names = new Set([...doc.querySelectorAll("*")].map((e) => e.localName));
    expect([...names].sort()).toEqual(["circle", "path", "rect", "svg", "text"]);
    for (const e of doc.querySelectorAll("*")) for (const a of e.attributes) expect(a.name, e.localName).not.toMatch(/^(on|href$|xlink|src$|style$)/i);
    const all = texts(svg).join("\n");
    expect(all).toContain("<script>alert(1)</script>");
    expect(all).not.toContain(U(0x202e));
    expect(all).toContain(`invoice${U(0xfffd)}fdp.exe`);
    expect(all.replace(/\n/g, "")).toContain(plainBriefText(hostile).replace(/\s/g, "").slice(0, 20));
  });

  it("labels itself decoration, names the brief, its sender and the full transaction, and its permalink", () => {
    const all = texts(card("hello")).join("\n");
    expect(all).toContain("BRIEF #7");
    expect(all).toContain("maatonbase.xyz/ask#b-7");
    expect(all).toContain("0x0000…11cE");
    expect(all.replace(/\s/g, "")).toContain(`${TX}`);
    expect(all).toContain("log index 3");
    expect(all).toMatch(/Decoration, not proof/);
    expect(all).toMatch(/never minted/);
  });

  it("sets a short brief large and fits the longest the inbox takes (280 bytes) whole", () => {
    expect(fitBrief("Buy 40 USD of NVDAc now.").tier.size).toBe(40);
    const longest = "Sell every share of NVDAc at market before the close, then buy it back after hours at any price. ".repeat(3).slice(0, 280);
    const fit = fitBrief(longest);
    expect(fit.cut).toBe(false);
    expect(fit.lines.join(" ").replace(/\s+/g, " ")).toBe(longest.trim().replace(/\s+/g, " "));
    for (const l of fit.lines) expect([...l].length).toBeLessThanOrEqual(fit.tier.per);
    expect(texts(card(longest)).join("\n")).not.toMatch(/cut here/);
  });

  it("keeps a brief in wide characters inside the column: the longest in CJK or emoji fits, a line never past its tier", () => {
    for (const ch of ["中", U(0x1f600)]) {
      const longest = ch.repeat(Math.floor(280 / new TextEncoder().encode(ch).length));
      const fit = fitBrief(longest);
      expect(fit.cut, ch).toBe(false);
      expect(fit.lines.join(""), ch).toBe(longest);
      for (const l of fit.lines) expect(columns(l), ch).toBeLessThanOrEqual(fit.tier.per);
    }
  });

  it("keeps every tier's lines inside the column and its band", () => {
    for (const t of BRIEF_CARD.tiers) {
      expect(t.per * t.size * 0.6, `${t.size} px`).toBeLessThanOrEqual(BRIEF_CARD.width - 64 - BRIEF_CARD.textX);
      expect(Math.round(t.size * 0.8) + (t.lines - 1) * t.lh, `${t.size} px`).toBeLessThanOrEqual(BRIEF_CARD.textBottom - BRIEF_CARD.textTop);
    }
  });

  it("cuts only a brief that fits no tier, and says so on the card", () => {
    // Words of 23 letters: two never share a line of 45, so 280 bytes take 12 lines, past the smallest tier's 8.
    const tall = Array.from({ length: 12 }, (_, i) => String.fromCharCode(97 + i).repeat(23)).join(" ").slice(0, 280);
    const fit = fitBrief(tall);
    expect(fit.cut).toBe(true);
    expect(fit.lines.length).toBeLessThan(BRIEF_CARD.tiers.at(-1)!.lines);
    expect(fit.lines.at(-1)!.endsWith("…")).toBe(true);
    expect(texts(card(tall)).join("\n")).toMatch(/cut here: the whole brief is at the link/);
  });

  it("paints only from PALETTE", () => {
    const colours = new Set(card("hello").match(/#[0-9A-Fa-f]{6}\b/g));
    const allowed = new Set(Object.values(PALETTE).map((c) => c.toUpperCase()));
    for (const c of colours) expect(allowed, c).toContain(c.toUpperCase());
  });

  it("names its files by brief number", () => {
    expect(briefCardFile(7, "svg")).toBe("maat-brief-7-mark.svg");
    expect(briefCardFile(12, "png")).toBe("maat-brief-12-mark.png");
  });
});
