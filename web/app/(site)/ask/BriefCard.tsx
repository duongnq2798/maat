"use client";

import { createElement, useMemo, useState } from "react";
import type { Address, Hash } from "viem";
import { BRIEF_PALETTE, briefParts, briefShape } from "@/lib/sigil/brief";
import { briefCardFile, briefCardSvg, BRIEF_CARD } from "@/lib/sigil/card";
import { decisionSeed } from "@/lib/sigil/seed";
import { SIGIL } from "@/lib/sigil/shape";

/** SVG attribute names in markup form → React's, as components/ui/Sigil.tsx maps them. */
const REACT_NAME: Record<string, string> = { "stroke-width": "strokeWidth", "stroke-dasharray": "strokeDasharray" };

/**
 * A brief's mark (traction plan T8): the sigil engine's "brief" kind (lib/sigil/brief.ts), seeded by
 * decisionSeed(txHash, logIndex) of its Brief log, drawn on paper. aria-hidden, as every sigil: the row's head names the brief in words, and the mark is
 * decoration. This module loads in its own chunk once the feed has a brief (BriefFeed.tsx), so /ask's first scripts
 * stay as they were.
 */
export function BriefMark({ txHash, logIndex, size }: { txHash: Hash; logIndex: number; size: number }) {
  const parts = useMemo(() => briefParts(briefShape(decisionSeed(txHash, logIndex), size), "paper", BRIEF_PALETTE), [txHash, logIndex, size]);
  return (
    <svg
      viewBox={`0 0 ${SIGIL.box} ${SIGIL.box}`}
      width={size}
      height={size}
      fill="none"
      strokeLinecap="round"
      aria-hidden="true"
      focusable="false"
      data-sigil-kind="brief"
      className="block"
    >
      {parts.map((p) =>
        createElement(p.tag, {
          key: p.part,
          "data-part": p.part,
          ...Object.fromEntries(Object.entries(p.attrs).map(([k, v]) => [REACT_NAME[k] ?? k, v])),
        }),
      )}
    </svg>
  );
}

/** Hands the reader a file the page made: an <a download> on a blob URL, clicked once, then let go. */
function saveFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.rel = "noopener";
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** The card's SVG drawn at twice its size on a canvas, as PNG. Nothing leaves the browser. */
async function pngOf(svg: string): Promise<Blob> {
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = BRIEF_CARD.width * 2;
    canvas.height = BRIEF_CARD.height * 2;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("no canvas");
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((done, fail) => canvas.toBlob((b) => (b ? done(b) : fail(new Error("no png"))), "image/png"));
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * The host the card's permalink names: the public site this build is for (NEXT_PUBLIC_SITE_URL, inlined at build), so a
 * card saved from a preview deployment still points at the site; this page's own host when the build has none.
 */
export function cardHost(): string {
  const site = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  try {
    if (site) return new URL(site).host;
  } catch {
    // A malformed value falls through to the page's host.
  }
  return window.location.host;
}

type Saved = { state: "idle" } | { state: "making" } | { state: "saved"; name: string } | { state: "failed" };

/**
 * "Save your brief's mark" (traction plan S5): a preview of the card (lib/sigil/card.ts), made in this browser from the
 * brief's transaction hash and its text as sent, and two buttons that hand it over as PNG or SVG. The brief reaches the
 * card only as escaped text nodes, and the preview is an <img>, which runs nothing. The card is never minted, and both
 * the lead line and the card say it is decoration, not proof.
 */
export function BriefCard({ id, txHash, logIndex, from, text, yours }: { id: number; txHash: Hash; logIndex: number; from: Address; text: string; yours: boolean }) {
  const svg = useMemo(() => briefCardSvg({ id, txHash, logIndex, from, text, site: cardHost() }, BRIEF_PALETTE), [id, txHash, logIndex, from, text]);
  const src = useMemo(() => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`, [svg]);
  const [saved, setSaved] = useState<Saved>({ state: "idle" });
  const png = () => {
    setSaved({ state: "making" });
    pngOf(svg).then(
      (blob) => {
        const name = briefCardFile(id, "png");
        saveFile(blob, name);
        setSaved({ state: "saved", name });
      },
      () => setSaved({ state: "failed" }),
    );
  };
  const svgFile = () => {
    const name = briefCardFile(id, "svg");
    saveFile(new Blob([svg], { type: "image/svg+xml" }), name);
    setSaved({ state: "saved", name });
  };
  const status =
    saved.state === "making"
      ? "Drawing the PNG…"
      : saved.state === "saved"
        ? `Handed ${saved.name} to your browser's downloads.`
        : saved.state === "failed"
          ? "This browser could not draw the PNG. Save the SVG instead."
          : "";
  return (
    <div data-brief-card={id} className="flex max-w-[720px] flex-col gap-3 rounded-[14px] border border-line bg-white p-4">
      <p className="m-0 text-[14px] leading-normal text-ink-body">
        {yours ? "Save your brief's mark" : "Save this brief's mark"} (PNG or SVG). Drawn from {yours ? "your" : "its"} transaction hash. It is
        decoration, not proof.
      </p>
      {/* A data: SVG the page just made, shown as an image: an <img> runs nothing inside it. */}
      <img
        src={src}
        width={BRIEF_CARD.width}
        height={BRIEF_CARD.height}
        alt={`The card for brief #${id}: its mark, its text as sent, its sender and its transaction`}
        className="block h-auto w-full rounded-[10px] border border-line"
      />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <button type="button" onClick={png} disabled={saved.state === "making"} className="pill-line cursor-pointer">
          Save PNG
        </button>
        <button type="button" onClick={svgFile} className="pill-line cursor-pointer">
          Save SVG
        </button>
        <span aria-live="polite" data-card-saved={saved.state} className={`text-[13px] ${saved.state === "failed" ? "text-refuse" : "text-ink-2"}`}>
          {status}
        </span>
      </div>
    </div>
  );
}
