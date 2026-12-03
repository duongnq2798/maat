import type { ReactNode } from "react";
import { plainBriefText } from "@/lib/chain/inbox";
import { RPC_ERROR_DOCS, RPC_ERROR_HINT, rpcErrorCodeOf, type RpcErrorCode } from "@/lib/chain/rpc-error";

/** The longest run of the RPC's words the card prints: one line of an error is enough to search for, a body is not. */
export const UPSTREAM_MAX = 200;

/** The RPC's own words as the card prints them: the first line, cleaned of hidden and reordering code points, and cut. */
export function upstreamText(message: string): string {
  const line = plainBriefText(message.split("\n")[0] ?? "").trim();
  return line.length > UPSTREAM_MAX ? `${line.slice(0, UPSTREAM_MAX - 1)}…` : line;
}

type DataAttrs = { [k: `data-${string}`]: string | undefined };

export interface RpcErrorCardProps {
  /** What happened, in the page's words: "The briefs could not be read from Base." Unused when `bare`. */
  title?: string;
  /** What the failure means for this page ("No brief line has a number."); the code's own hint follows it. */
  note?: ReactNode;
  /** The RPC's own words: untrusted text, printed apart in the machine's voice, never as markup or a link. */
  message: string;
  /** The failure's code; named from `message` when the page has only the text. */
  code?: RpcErrorCode;
  onRetry: () => void;
  /** More ways out beside Retry, such as the transaction on Basescan. */
  links?: ReactNode;
  /**
   * Inside a box that already says what failed (/ask's count notice): no frame, no title and no hint, only the code,
   * its docs link, the RPC's words and Retry, so nothing contradicts the box.
   */
  bare?: boolean;
  /** False where the card sits in a live region of its own (/ask's preview), so the failure is announced once. */
  announce?: boolean;
  /** The card's own box, for a page that moves focus to it after a Retry (the ledger), so a keyboard is not left on <body>. */
  focusRef?: (el: HTMLElement | null) => void;
  /**
   * For a copy laid out invisible to hold the card's place (the ledger's StripPlace): every word the card prints itself
   * goes through this, and its docs link has nowhere to go, so the static HTML that carries the copy says no read of
   * Base failed. The ledger passes components/ledger/filler, as wide as the words; `note` and `links` come as they are.
   */
  say?: (text: string) => string;
}

/**
 * One card for a read of Base that failed, on /ask, /proof and /ledger (redesign "One Balance", L3): the title says
 * what happened, the hint what to do, then the code, a docs link chosen by the code alone (never a URL from the
 * message), the RPC's own words in Geist Mono as untrusted text, and Retry. It names no verdict and shows no number:
 * the page beside it shows "—" where a read failed, never an endless "…".
 */
export function RpcErrorCard({ title, note, message, code, onRetry, links, bare = false, announce = true, focusRef, say, ...data }: RpcErrorCardProps & DataAttrs) {
  const c = code ?? rpcErrorCodeOf(message);
  const words = upstreamText(message);
  const put = say ?? ((text: string) => text);
  const body = (
    <>
      <p data-rpc-upstream="" className={`${bare ? "" : "mt-2 "}font-mono text-xs text-ink-2 [overflow-wrap:anywhere]`}>
        <span data-rpc-code={c} className="font-semibold text-ink">
          {put(c)}
        </span>
        {words ? (
          <>
            <span aria-hidden="true">{" · "}</span>
            <span className="sr-only">{put(c === "DATA_ERROR" ? ", the error says: " : ", the RPC said: ")}</span>
            <bdi dir="auto">{put(words)}</bdi>
          </>
        ) : null}
      </p>
      {/* 24 px between wrapped rows: a link's 44 px tap area (.tap) reaches 12 px past its line, so on a phone the
          rows' tap areas meet and never overlap each other or Retry. */}
      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-6 text-sm">
        <button type="button" onClick={onRetry} className="pill-dark px-4 py-2">
          {put("Retry")}
        </button>
        <a href={say ? undefined : RPC_ERROR_DOCS[c]} className="tap whitespace-nowrap font-medium">
          {put(`What ${c} means`)}
          <span aria-hidden="true"> →</span>
        </a>
        {links}
      </div>
    </>
  );
  if (bare) {
    return (
      <div {...data} data-rpc-error={c} data-rpc-bare="">
        {body}
      </div>
    );
  }
  return (
    <div {...data} ref={focusRef} tabIndex={-1} data-rpc-error={c} className="rounded-xl border border-refuse-hatch bg-refuse-tint px-5 py-4 outline-none">
      {/* The lamp is one line tall, so it stays on the title's first line when a long title wraps on a phone. */}
      <p role={announce ? "alert" : undefined} className="flex items-start gap-2 text-sm font-semibold text-refuse">
        {/* The refuse lamp of components/instrument/Lamp, drawn by the .lamp class alone: importing Lamp would make the
            landing share one more module with /ask and /proof, and move the landing's chunks. */}
        <span aria-hidden="true" data-lamp="refuse" className="lamp inline-flex h-5 items-center" />
        {title === undefined ? null : put(title)}
      </p>
      <p className="mt-1 max-w-[760px] text-sm text-ink">
        {note}
        {note ? " " : null}
        {put(RPC_ERROR_HINT[c])}
      </p>
      {body}
    </div>
  );
}
