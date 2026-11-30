import { plainBriefText } from "@/lib/chain/inbox";

/** The machine's voice (premium-product-ui law 4): Geist Mono, ink, wrapping anywhere a long word needs. */
export const UNTRUSTED = "block whitespace-pre-wrap font-mono text-[14px] leading-relaxed text-ink [overflow-wrap:anywhere]";

type DataAttrs = { [k: `data-${string}`]: string | number | undefined };

/**
 * Text from outside the product, a stranger's brief, through the one component that may show it (redesign "One balance",
 * voices): cleaned again by plainBriefText, so a hidden or reordering code point shows as U+FFFD; isolated in a <bdi> with
 * dir="auto", so a right-to-left brief cannot reorder the page around it; and written as a string child, which React
 * writes as one text node: never markup, never a link, never Markdown. It speaks only in the machine's mono, never in the
 * product's sans or in Claude's quote (components/ui/ClaudeWords.tsx). A brief is at most MAX_BRIEF_BYTES long: the
 * inbox reverts a longer one, so nothing here cuts it.
 */
export function UntrustedText({ text, ...data }: { text: string } & DataAttrs) {
  return (
    <bdi {...data} dir="auto" className={UNTRUSTED}>
      {plainBriefText(text)}
    </bdi>
  );
}
