"use client";

import { useState } from "react";
import { briefAnchor } from "@/lib/chain/inbox";

/** Brief N's permalink on this site, /ask#b-N: the feed's row with that id. Always /ask, whatever the page's query. */
export const briefUrl = (id: number) => `${window.location.origin}/ask#${briefAnchor(id)}`;

/** The look of the receipt's Copy hash, with its 44 px target (.tap); the feed's Save mark wears it too. */
export const COPY = "tap cursor-pointer rounded-md border border-line-strong bg-white px-2 py-0.5 text-xs text-ink hover:border-ink";

/**
 * Copies brief N's permalink. The button reads "Copy link" and, to a screen reader, "Copy link to brief #N". A copy is
 * said in a polite live line; a refused copy shows the link as plain text, to select by hand. Never a link itself: the
 * feed's rows hold no link but the site's own to a Decision.
 */
export function CopyBriefLink({ id }: { id: number }) {
  const [copied, setCopied] = useState<"no" | "yes" | "failed">("no");
  const [url, setUrl] = useState("");
  return (
    <>
      <button
        type="button"
        onClick={() => {
          const link = briefUrl(id);
          setUrl(link);
          const write = navigator.clipboard?.writeText(link) ?? Promise.reject(new Error("no clipboard"));
          void write.then(
            () => setCopied("yes"),
            () => setCopied("failed"),
          );
        }}
        className={COPY}
      >
        {copied === "yes" ? "Copied " : "Copy link "}
        <span className="sr-only">{copied === "yes" ? `link to brief #${id}` : `to brief #${id}`}</span>
      </button>
      <span
        aria-live="polite"
        data-link-copied={copied}
        className={copied === "failed" ? "basis-full font-mono text-[12px] text-refuse [overflow-wrap:anywhere]" : "sr-only"}
      >
        {copied === "yes" ? `Link to brief #${id} copied.` : copied === "failed" ? `Copy failed. The link is ${url}` : ""}
      </span>
    </>
  );
}
