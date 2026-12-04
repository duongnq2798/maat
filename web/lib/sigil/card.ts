import type { Address, Hash } from "viem";
import { PALETTE } from "@/brand/mark";
import { plainBriefText } from "@/lib/chain/inbox";
import { shortAddress } from "@/lib/chain/tokens";
import { decisionSeed } from "./seed";
import { SIGIL, sigilShape } from "./shape";
import { sigilParts } from "./svg";

/**
 * A brief's card (traction plan S5 and T8): the brief's mark, its text as sent, its sender, the transaction the mark is
 * drawn from and its permalink, on the paper of the site's day cards. It is made in the reader's browser, as SVG or PNG,
 * and never minted: decoration, and it says so on its face. 1200 x 675 (16:9, as X shows a picture whole).
 */
export const BRIEF_CARD = {
  width: 1200,
  height: 675,
  /** The mark's drawn size, and where it sits. */
  mark: 400,
  markX: 64,
  markY: 156,
  /** The brief's column: mono 24 px, at most `perLine` code points a line and `maxLines` lines. */
  textX: 528,
  perLine: 40,
  maxLines: 7,
} as const;

const SANS = "Geist, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
const MONO = "'Geist Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";

/** Code points XML 1.0 cannot hold (controls but tab and line feed, U+FFFE/U+FFFF) and lone surrogates. */
const NOT_XML = /[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

/** `text` as XML character data: markup escaped, and every code point XML cannot hold shown as U+FFFD. */
export function xmlText(text: string): string {
  return text
    .replace(NOT_XML, "�")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * `text` in lines of at most `width` code points: the sender's own line breaks kept, lines broken between words, a word
 * longer than a line broken inside it. Past `max` lines, the last one ends in "…" and `cut` is true.
 */
export function wrapPlain(text: string, width: number, max: number): { lines: string[]; cut: boolean } {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    let line: string[] = [];
    for (const word of para.split(/ +/)) {
      let w = [...word];
      if (line.length > 0 && line.length + 1 + w.length <= width) {
        line.push(" ", ...w);
        continue;
      }
      if (line.length > 0) out.push(line.join(""));
      line = [];
      while (w.length > width) {
        out.push(w.slice(0, width).join(""));
        w = w.slice(width);
      }
      line = w;
    }
    out.push(line.join(""));
  }
  while (out.length > 0 && out[out.length - 1] === "") out.pop();
  if (out.length <= max) return { lines: out, cut: false };
  const last = [...out[max - 1]!].slice(0, width - 1).join("").trimEnd();
  return { lines: [...out.slice(0, max - 1), `${last}…`], cut: true };
}

const attr = (a: Record<string, string | number>) =>
  Object.entries(a)
    .map(([k, v]) => ` ${k}="${v}"`)
    .join("");

const text = (x: number, y: number, body: string, a: Record<string, string | number>) =>
  `<text x="${x}" y="${y}" xml:space="preserve"${attr(a)}>${xmlText(body)}</text>`;

export interface BriefCardInput {
  id: number;
  txHash: Hash;
  logIndex: number;
  from: Address;
  /** The brief as the inbox logged it; the card cleans it again (plainBriefText) and writes it as text nodes only. */
  text: string;
  /** The host the permalink is on, "maatonbase.xyz". */
  site: string;
}

/** The card as one standalone SVG string. Its only text nodes are the site's words and the brief, escaped. */
export function briefCardSvg(b: BriefCardInput): string {
  const C = BRIEF_CARD;
  const mono = (size: number, fill: string, extra: Record<string, string | number> = {}) => ({ "font-family": MONO, "font-size": size, fill, ...extra });
  const shape = sigilShape({ seed: decisionSeed(b.txHash, b.logIndex), kind: "brief", size: C.mark });
  const mark = sigilParts(shape, "paper")
    .map((p) => `<${p.tag} data-part="${p.part}"${attr(p.attrs)}/>`)
    .join("");
  const { lines, cut } = wrapPlain(plainBriefText(b.text), C.perLine, C.maxLines);
  const hash = b.txHash.toLowerCase();
  const lineH = 36;
  const textTop = 214;
  const after = textTop + (lines.length - 1) * lineH;
  const parts = [
    `<rect width="${C.width}" height="${C.height}" fill="${PALETTE.paper}"/>`,
    `<rect width="${C.width}" height="6" fill="${PALETTE.accent}"/>`,
    text(64, 60, `MAAT · BRIEF #${b.id} · ON BASE`, mono(15, PALETTE.ink2, { "letter-spacing": 0.6 })),
    text(C.width - 64, 60, `${b.site}/ask#b-${b.id}`, mono(15, PALETTE.accent, { "text-anchor": "end", "font-weight": 500 })),
    `<rect x="64" y="84" width="${C.width - 128}" height="1" fill="${PALETTE.line}"/>`,
    `<svg x="${C.markX}" y="${C.markY}" width="${C.mark}" height="${C.mark}" viewBox="0 0 ${SIGIL.box} ${SIGIL.box}" fill="none" stroke-linecap="round" data-sigil-kind="brief">${mark}</svg>`,
    text(C.textX, 168, "BRIEF TEXT, AS SENT", mono(14, PALETTE.ink2, { "letter-spacing": 0.6 })),
    ...lines.map((l, i) => text(C.textX, textTop + i * lineH, l, mono(24, PALETTE.ink))),
    cut ? text(C.textX, after + 34, "(cut here: the whole brief is at the link)", mono(14, PALETTE.ink2)) : "",
    text(C.textX, 512, `Sent by ${shortAddress(b.from)} · log index ${b.logIndex}`, mono(14, PALETTE.ink2)),
    text(C.textX, 538, "Mark drawn from transaction", mono(14, PALETTE.ink2)),
    text(C.textX, 562, hash.slice(0, 34), mono(14, PALETTE.ink)),
    text(C.textX, 584, hash.slice(34), mono(14, PALETTE.ink)),
    `<rect x="64" y="606" width="${C.width - 128}" height="1" fill="${PALETTE.line}"/>`,
    text(64, 640, "Decoration, not proof: drawn in a browser from the brief's transaction, never minted, not an asset.", {
      "font-family": SANS,
      "font-size": 17,
      fill: PALETTE.ink2,
    }),
  ];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${C.width}" height="${C.height}" viewBox="0 0 ${C.width} ${C.height}">${parts.join("")}</svg>`;
}

/** "maat-brief-7-mark.svg". */
export const briefCardFile = (id: number, ext: "svg" | "png") => `maat-brief-${id}-mark.${ext}`;
