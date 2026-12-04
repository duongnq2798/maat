// @vitest-environment node
import type { SatoriNode } from "satori";
import { describe, expect, it } from "vitest";
import { GET, generateStaticParams } from "@/app/og/ledger/[n]/route";
import { decisionOgSvg, pngSize } from "@/brand/render";
import { DECISION_PAGES, decisionLine, hashGroups } from "@/content/decision-pages";
import { recordedSigilSvg, RECORDED_SIGILS } from "@/lib/sigil/record";

// The link preview of each recorded Decision's page: drawn when the site is built from the committed record, in the
// page cards' look, and every value it shows is one that cannot go stale, the record of a past Decision.

type Box = { left: number; top: number; right: number; bottom: number };

const card = async (n: number) => {
  const texts: ({ text: string } & Box)[] = [];
  const images: ({ src: string } & Box)[] = [];
  const svg = await decisionOgSvg(DECISION_PAGES[n - 1]!, (node: SatoriNode) => {
    const box = { left: node.left, top: node.top, right: node.left + node.width, bottom: node.top + node.height };
    if (node.textContent) texts.push({ text: node.textContent, ...box });
    if (node.type === "img") images.push({ src: String(node.props.src), ...box });
  });
  return { svg, texts, images, drawn: texts.map((t) => t.text).join(" ") };
};

const svgOf = (src: string) => Buffer.from(src.replace(/^data:image\/svg\+xml;base64,/, ""), "base64").toString("utf8");

describe("a recorded Decision's card", () => {
  it("is drawn for every page, at /og/ledger/<n>.png", () => {
    expect(generateStaticParams()).toEqual(DECISION_PAGES.map((p) => ({ n: `${p.n}.png` })));
  });

  for (const p of DECISION_PAGES) {
    it(`shows Decision ${p.n}'s verdict, sender, block, time and whole hash, inside the margins, and says it is recorded`, async () => {
      const { svg, texts, drawn } = await card(p.n);
      expect(svg.startsWith("<svg")).toBe(true);
      for (const part of [
        `Recorded Decision ${p.n}`,
        // A paid compute bill is PAID, never ALLOWED, which reads as a trade.
        p.row.allowed ? (p.bill !== null ? "PAID" : "ALLOWED") : `REFUSED`,
        decisionLine(p),
        `Sender: ${p.sender}`,
        `Block ${Number(p.log.blockNumber).toLocaleString("en-US")}`,
        `${p.row.timeLabel} ET`,
        `0x ${hashGroups(p.log.transactionHash).join(" ")}`,
        "Recorded from Base mainnet",
      ])
        expect(drawn, part).toContain(part);
      if (!p.row.allowed) expect(drawn).toContain(p.row.reason);
      // The verdict once, on the badge: the Decision's line under it does not say it again.
      expect(drawn).not.toMatch(/(Allowed|Refused):/);
      // Claude's sentence only where the calldata carries one; a probe says what it is, in its note's own words.
      if (p.claude) expect(drawn).toContain(p.claude.text.split(" ").slice(0, 6).join(" "));
      else if (p.probe) {
        expect(drawn).toContain("A probe: a fixed-time check the owner scheduled, not a Claude proposal");
        expect(drawn).toContain(p.probe.split(" ").slice(0, 6).join(" "));
        expect(drawn).not.toContain("Claude's reason");
      } else if (p.bill) {
        // A compute bill says its code wrote its note, a cost and not income, in the note's own words.
        expect(drawn).toContain("The agent's compute bill, a note its code wrote: a cost, not income");
        expect(drawn).toContain(p.bill.split(" ").slice(0, 6).join(" "));
        expect(drawn).not.toContain("Claude's reason");
        expect(drawn).not.toContain("ALLOWED");
      } else expect(drawn).not.toMatch(/Claude/);
      for (const t of texts) {
        expect(t.left, t.text).toBeGreaterThanOrEqual(72);
        expect(t.right, t.text).toBeLessThanOrEqual(1200 - 72);
        expect(t.top, t.text).toBeGreaterThanOrEqual(56);
        expect(t.bottom, t.text).toBeLessThanOrEqual(630 - 56);
      }
    }, 30_000);
  }

  // The Night Hall, section 8: the Decision's mark at 220 px, in the box x 908-1128 at the top right, beside the heading
  // and the badge; the text beside it keeps to an 804 px column, and nothing runs under it.
  for (const p of DECISION_PAGES) {
    it(`draws Decision ${p.n}'s own mark at the top right, at 220 px, with no text under it`, async () => {
      const { texts, images } = await card(p.n);
      const marks = images.filter((i) => svgOf(i.src).includes("data-sigil-kind"));
      expect(marks).toHaveLength(1);
      const mark = marks[0]!;
      expect(mark).toMatchObject({ left: 908, right: 1128 });
      expect(mark.bottom - mark.top).toBe(220);
      expect(mark.top).toBe(56);
      // The mark this Decision's hash draws, in the paper tone of the card's white ground, at the full grammar.
      expect(svgOf(mark.src)).toBe(recordedSigilSvg(RECORDED_SIGILS[p.n - 1]!, "paper", 220));
      for (const t of texts) {
        const beside = t.top < mark.bottom && t.bottom > mark.top;
        if (beside) expect(t.right, t.text).toBeLessThanOrEqual(72 + 804);
      }
    }, 30_000);
  }

  it("is a 1200 x 630 PNG its static route serves, and no route for a number the record does not hold", async () => {
    const res = await GET(new Request("http://localhost/og/ledger/1.png"), { params: Promise.resolve({ n: "1.png" }) });
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(pngSize(Buffer.from(await res.arrayBuffer()))).toEqual({ width: 1200, height: 630 });
    await expect(GET(new Request("http://localhost/og/ledger/99.png"), { params: Promise.resolve({ n: "99.png" }) })).rejects.toThrow();
  }, 30_000);
});
