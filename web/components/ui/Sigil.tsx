import { type CSSProperties, createElement } from "react";
import type { RecordedSigil } from "@/lib/sigil/record";
import { decisionSeed } from "@/lib/sigil/seed";
import { SIGIL, sigilShape, type SigilShape } from "@/lib/sigil/shape";
import { sigilParts, type SigilTone } from "@/lib/sigil/svg";

/** SVG attribute names in markup form → React's. */
const REACT_NAME: Record<string, string> = {
  "stroke-width": "strokeWidth",
  "stroke-dasharray": "strokeDasharray",
  "stroke-linecap": "strokeLinecap",
};

/**
 * A sigil (spec 2026-12-03 section 3), drawn from the same parts as lib/sigil/svg.ts's string so the page and every
 * image draw the same lines. Always aria-hidden: the link around it carries the name (RecordedSigil.name).
 */
export function Sigil({ shape, tone, size, className, style }: { shape: SigilShape; tone: SigilTone; size: number; className?: string; style?: CSSProperties }) {
  return (
    <svg
      viewBox={`0 0 ${SIGIL.box} ${SIGIL.box}`}
      width={size}
      height={size}
      fill="none"
      strokeLinecap="round"
      aria-hidden="true"
      focusable="false"
      data-sigil-kind={shape.kind}
      className={className}
      style={style}
    >
      {sigilParts(shape, tone).map((p) =>
        createElement(p.tag, {
          key: p.part,
          "data-part": p.part,
          ...Object.fromEntries(Object.entries(p.attrs).map(([k, v]) => [REACT_NAME[k] ?? k, v])),
        }),
      )}
    </svg>
  );
}

/** A recorded Decision's sigil, server-rendered from the committed record. */
export function RecordedSigilMark({
  sigil,
  tone,
  size,
  className,
  style,
}: {
  sigil: RecordedSigil;
  tone: SigilTone;
  size: number;
  className?: string;
  /** A drawn size other than `size` (an inline width and height), which keeps the grammar `size` chooses. */
  style?: CSSProperties;
}) {
  const shape = sigilShape({
    seed: decisionSeed(sigil.hash, sigil.logIndex),
    kind: sigil.kind,
    action: sigil.action,
    ...(sigil.at ? { at: sigil.at } : {}),
    size,
  });
  return <Sigil shape={shape} tone={tone} size={size} {...(className ? { className } : {})} {...(style ? { style } : {})} />;
}
