import { fireEvent, render, screen, within } from "@testing-library/react";
import type { Address } from "viem";
import { describe, expect, it } from "vitest";
import { cardHost } from "@/app/(site)/ask/BriefCard";
import { BRIEF_MARK_PX, BriefFeed } from "@/app/(site)/ask/BriefFeed";
import { weighings, type Brief, type WeighingSources } from "@/lib/chain/inbox";
import { PALETTE } from "@/brand/mark";
import { briefParts, briefShape } from "@/lib/sigil/brief";
import { partsSvg } from "@/lib/sigil/svg";
import { briefCardSvg } from "@/lib/sigil/card";
import { decisionSeed } from "@/lib/sigil/seed";
import { hash32 } from "./helpers/fake-ledger";

const ALICE: Address = "0x00000000000000000000000000000000000A11cE";
const BOB: Address = "0x0000000000000000000000000000000000000B0b";
const brief = (id: number, from: Address, text: string, logIndex = 0): Brief => ({ id, from, text, blockNumber: BigInt(100 + id), txHash: hash32(9000 + id), logIndex });
const sources = (list: readonly Brief[]): WeighingSources => ({
  briefs: list,
  hidden: [],
  journal: { state: "absent" },
  verdicts: { state: "read", byBrief: new Map(), complete: true },
  team: { state: "read", members: new Set(), complete: true },
});
const HOSTILE = '<img src=x onerror="alert(1)"><a href="https://evil.example">claim</a>';

describe("each brief's mark in the feed (traction plan T8)", () => {
  it("draws the sigil engine's brief kind from the row's own transaction hash and log index, hidden from assistive technology", async () => {
    const list = [brief(1, ALICE, "one", 4), brief(2, BOB, "two", 0)];
    render(<BriefFeed items={weighings(sources(list))} />);
    const rows = screen.getAllByRole("listitem");
    for (const [row, b] of [[rows[0]!, list[1]!], [rows[1]!, list[0]!]] as const) {
      const svg = await waitForMark(row);
      expect(svg).toHaveAttribute("aria-hidden", "true");
      expect(svg).toHaveAttribute("data-sigil-kind", "brief");
      const want = partsSvg("brief", briefParts(briefShape(decisionSeed(b.txHash, b.logIndex), BRIEF_MARK_PX), "paper", PALETTE), BRIEF_MARK_PX);
      const runes = want.match(/data-part="runes" d="([^"]+)"/)![1];
      expect(svg!.querySelector('[data-part="runes"]')).toHaveAttribute("d", runes);
    }
  });

  it("keeps the mark's box while its chunk loads, so the row never moves", () => {
    render(<BriefFeed items={weighings(sources([brief(1, ALICE, "one")]))} />);
    const box = screen.getByRole("listitem").querySelector<HTMLElement>("[data-brief-mark]")!;
    expect(box.style.width).toBe(`${BRIEF_MARK_PX}px`);
    expect(box.style.height).toBe(`${BRIEF_MARK_PX}px`);
  });
});

/** The row's mark once its lazy chunk has loaded. */
async function waitForMark(row: HTMLElement): Promise<SVGElement> {
  const box = row.querySelector("[data-brief-mark]")!;
  for (let i = 0; i < 100 && !box.querySelector("svg"); i++) await new Promise((r) => setTimeout(r, 20));
  return box.querySelector("svg")!;
}

describe("Save mark: the brief's card, made in the browser", () => {
  it("opens and closes a card per row, says it is decoration, and offers PNG and SVG", async () => {
    render(<BriefFeed items={weighings(sources([brief(1, ALICE, "one"), brief(2, BOB, "two")]))} />);
    const [row2, row1] = screen.getAllByRole("listitem");
    const open = within(row1!).getByRole("button", { name: /^Save mark of brief #1, a decoration drawn from its transaction$/ });
    expect(open).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(open);
    expect(open).toHaveAttribute("aria-expanded", "true");
    const panel = document.getElementById(open.getAttribute("aria-controls")!)!;
    expect(row1).toContainElement(panel);
    await within(panel).findByRole("button", { name: "Save PNG" });
    expect(within(panel).getByRole("button", { name: "Save SVG" })).toBeInTheDocument();
    expect(panel).toHaveTextContent("Save this brief's mark (PNG or SVG). Drawn from its transaction hash. It is decoration, not proof.");
    expect(within(row2!).queryByRole("button", { name: "Save PNG" })).toBeNull();
    fireEvent.click(within(row1!).getByRole("button", { name: /^Hide mark of brief #1/ }));
    expect(within(row1!).queryByRole("button", { name: "Save PNG" })).toBeNull();
  });

  it("says \"your\" on the connected wallet's own brief", async () => {
    render(<BriefFeed items={weighings(sources([brief(1, ALICE, "one")]))} mine={ALICE} />);
    fireEvent.click(screen.getByRole("button", { name: /^Save mark of brief #1/ }));
    expect(await screen.findByText(/^Save your brief's mark \(PNG or SVG\)\. Drawn from your transaction hash\./)).toBeInTheDocument();
  });

  it("previews the card as an image of the escaped SVG, so the brief's markup never reaches the page", async () => {
    const b = brief(3, ALICE, HOSTILE, 2);
    render(<BriefFeed items={weighings(sources([b]))} />);
    fireEvent.click(screen.getByRole("button", { name: /^Save mark of brief #3/ }));
    const img = await screen.findByRole("img", { name: "The card for brief #3: its mark, its text as sent, its sender and its transaction" });
    const src = img.getAttribute("src")!;
    expect(src.startsWith("data:image/svg+xml;charset=utf-8,")).toBe(true);
    const svg = decodeURIComponent(src.slice(src.indexOf(",") + 1));
    expect(svg).toBe(briefCardSvg({ id: 3, txHash: b.txHash, logIndex: 2, from: ALICE, text: HOSTILE, site: cardHost() }, PALETTE));
    const row = screen.getByRole("listitem");
    expect(row.querySelectorAll("[onerror], a[href^='https://evil']")).toHaveLength(0);
  });
});

describe("the card's permalink host", () => {
  it("is the public site the build is for, and this page's own host without one", () => {
    const was = process.env.NEXT_PUBLIC_SITE_URL;
    try {
      process.env.NEXT_PUBLIC_SITE_URL = "https://maatonbase.xyz";
      expect(cardHost()).toBe("maatonbase.xyz");
      delete process.env.NEXT_PUBLIC_SITE_URL;
      expect(cardHost()).toBe(window.location.host);
    } finally {
      if (was === undefined) delete process.env.NEXT_PUBLIC_SITE_URL;
      else process.env.NEXT_PUBLIC_SITE_URL = was;
    }
  });
});
