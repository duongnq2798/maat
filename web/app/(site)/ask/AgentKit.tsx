"use client";

import { useState, type ReactNode } from "react";
import type { Address } from "viem";
import { ScrollPre } from "@/components/docs/ScrollRegion";
import { agentKit, KIT_REPO, KIT_TITLE, MCP_SERVER } from "./agent-kit";

/** The look of a Copy button, the receipt's own, with its 44 px target (.tap). */
const COPY = "tap shrink-0 cursor-pointer rounded-md border border-line-strong bg-white px-2 py-0.5 text-xs text-ink hover:border-ink";

/** A snippet's frame: dark, as the site's commands are; long hex wraps anywhere rather than scrolling. */
const PRE = "m-0 rounded-xl bg-ink px-4 py-3 font-mono text-[12px] leading-[1.65] text-line";

function CopySnippet({ text, what }: { text: string; what: string }) {
  const [state, setState] = useState<"no" | "yes" | "failed">("no");
  return (
    <>
      <button
        type="button"
        className={COPY}
        onClick={() => {
          const write = navigator.clipboard?.writeText(text) ?? Promise.reject(new Error("no clipboard"));
          void write.then(
            () => setState("yes"),
            () => setState("failed"),
          );
        }}
      >
        {state === "yes" ? "Copied" : "Copy"}
        <span className="sr-only"> {what}</span>
      </button>
      <span aria-live="polite" className={state === "failed" ? "basis-full text-[12px] text-refuse" : "sr-only"}>
        {state === "yes" ? `${what} copied.` : state === "failed" ? "Copy failed: select it and copy it by hand." : ""}
      </span>
    </>
  );
}

function Snippet({
  name,
  title,
  badge,
  code,
  wrap = false,
  children,
}: {
  name: string;
  title: string;
  badge?: string;
  code: string;
  /** Hex and JSON wrap anywhere; code keeps its lines and scrolls sideways. */
  wrap?: boolean;
  children: ReactNode;
}) {
  return (
    <div data-kit-snippet={name} {...(badge ? { "data-kit-untested": "" } : {})} className="flex min-w-0 flex-col gap-2">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <h4 className="m-0 text-[14px] font-semibold text-ink">{title}</h4>
        {badge ? <span className="rounded-full border border-refuse px-2 py-px font-mono text-[11px] text-refuse">{badge}</span> : null}
        <span className="flex-1" />
        <CopySnippet text={code} what={title} />
      </div>
      <div className="m-0 text-[13px] leading-relaxed text-ink-body">{children}</div>
      <ScrollPre label={title} className={`${PRE} ${wrap ? "whitespace-pre-wrap [overflow-wrap:anywhere]" : "overflow-x-auto whitespace-pre"}`}>
        {code}
      </ScrollPre>
    </div>
  );
}

/**
 * The agent kit (traction plan P0-9, S3b), under "For builders": the brief in the box as code that a builder's own
 * wallet or agent signs. Every snippet is built from the box, or from a sample while it holds no brief the inbox takes,
 * and carries the Builder Code only once the page has read it, as its own Send does. Nothing here asks for a key.
 */
export function AgentKit({ inbox, text, code }: { inbox: Address; text: string; code: string | null }) {
  const kit = agentKit({ inbox, text, code });
  return (
    <section aria-labelledby="agent-kit-title" className="flex flex-col gap-4 border-t border-line pt-4">
      <div className="flex flex-col gap-1.5">
        <h3 id="agent-kit-title" className="m-0 text-[16px] font-semibold text-ink">
          {KIT_TITLE}
        </h3>
        <p className="m-0 text-[13px] leading-relaxed text-ink-body">
          A brief is one call, <code>brief(text)</code> to MaatInbox on Base, so your own code can send it too. Your wallet signs it: nothing here asks for a key or holds one. It sends no money; the wallet
          pays only the network fee. A brief sent this way is the same as one sent here: public for good, in the feed below, under the same daily caps.
        </p>
        <p data-kit-text={kit.sample ? "sample" : "yours"} className="m-0 text-[13px] leading-relaxed text-ink-2">
          {kit.sample ? `Each snippet carries a sample brief, “${kit.text}”, until you write yours in the box above.` : "Each snippet carries the brief in the box above, and follows it as you edit."}{" "}
          {kit.suffix ? `It ends with the Builder Code ${code}, as this page's Send does.` : "It goes without the Builder Code, as this page's Send would right now."}
        </p>
      </div>

      <Snippet name="cast" title="Terminal, with Foundry" code={kit.cast} wrap>
        Signed by your own keystore (or <code>--ledger</code>). <code>node scripts/brief.mjs &quot;&lt;text&gt;&quot;</code> in{" "}
        <a href={KIT_REPO} className="underline underline-offset-2">
          the repository
        </a>{" "}
        prints this same line, after it checks the size and simulates the brief from your address.
      </Snippet>

      <Snippet name="viem" title="TypeScript, with viem" code={kit.viem}>
        For an agent with a funded wallet: <code>account</code> is its own signer.
      </Snippet>

      <Snippet name="ethereum" title="Any browser wallet, no library" code={kit.ethereum}>
        Straight to <code>window.ethereum</code>. This page falls back to it as well: when no wallet announces itself, a wallet that only sets <code>window.ethereum</code> shows up above as
        &ldquo;Send with Browser wallet&rdquo;.
      </Snippet>

      <Snippet name="mcp" title="Claude Code or Cursor, over MCP" code={kit.mcp}>
        The repository&rsquo;s stdio MCP server, <code>{MCP_SERVER}</code>, has a <code>draft_brief</code> tool: it returns this same unsigned call and an /ask link, and signs nothing. Your
        agent&rsquo;s own wallet signs. Add it to your MCP config:
      </Snippet>

      <Snippet name="bankr" title="Bankr" badge="Not yet tested" code={kit.bankr} wrap>
        Not yet tested: nobody has sent a brief from a Bankr wallet yet. Bankr&rsquo;s arbitrary transaction takes a JSON of <code>to</code>, <code>data</code>, <code>value</code> and{" "}
        <code>chainId</code>. Before you confirm, check that <code>to</code> is MaatInbox, <code>value</code> is 0 and the chain is Base (8453).
      </Snippet>
    </section>
  );
}
