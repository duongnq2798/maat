import type { Address, Hash } from "viem";
import { plainBriefText } from "@/lib/chain/inbox";
import { shortAddress } from "@/lib/chain/tokens";
import { briefParts, briefShape, type Palette } from "./brief";
import { decisionSeed } from "./seed";
import { SIGIL } from "./shape";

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
  /** The brief's column, 608 px wide, and the band its lines may fill, from the top of its first to its last baseline. */
  textX: 528,
  textTop: 200,
  textBottom: 470,
  /**
   * The brief's type, largest first: the card takes the largest size the whole brief fits at, so a short brief fills the
   * column and the longest the inbox takes (280 bytes) still fits. `per` is the columns a line holds at a mono advance
   * of 0.6 em in 608 px (a wide character takes two, columns()); `lines` how many fit between textTop and textBottom.
   */
  tiers: [
    { size: 40, lh: 52, per: 25, lines: 5 },
    { size: 32, lh: 42, per: 31, lines: 6 },
    { size: 26, lh: 35, per: 38, lines: 7 },
    { size: 22, lh: 30, per: 45, lines: 8 },
  ],
} as const;

export type BriefTier = (typeof BRIEF_CARD.tiers)[number];

/** The brief in the largest tier it fits whole; past the smallest, cut in it with an ellipsis. */
export function fitBrief(text: string): { tier: BriefTier; lines: string[]; cut: boolean } {
  for (const tier of BRIEF_CARD.tiers) {
    const r = wrapPlain(text, tier.per, tier.lines);
    if (!r.cut) return { tier, ...r };
  }
  const tier = BRIEF_CARD.tiers[BRIEF_CARD.tiers.length - 1]!;
  return { tier, ...wrapPlain(text, tier.per, tier.lines - 1) };
}

/** From the label's baseline to the top of the brief's first line. */
const LABEL_GAP = 30;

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
 * Code points a mono face draws two columns wide: CJK, Hangul, kana, fullwidth forms and emoji. Counted as one, a brief
 * in any of them would run off the card's column.
 */
const WIDE =
  /[ᄀ-ᅟ⺀-〾ぁ-㏿㐀-䶿一-鿿ꀀ-꓏ꥠ-꥿가-힣豈-﫿︰-﹏＀-｠￠-￦\u{1F000}-\u{1FAFF}\u{20000}-\u{3FFFD}]|\p{Extended_Pictographic}/u;

/** The columns a code point takes in a mono line: two for a wide one, one for any other. */
const colOf = (ch: string) => (WIDE.test(ch) ? 2 : 1);

/** The columns `text` takes in a mono line. */
export const columns = (text: string) => [...text].reduce((n, ch) => n + colOf(ch), 0);

/**
 * `text` in lines of at most `width` columns (columns(): a wide character takes two): the sender's own line breaks
 * kept, lines broken between words, a word longer than a line broken inside it, never inside a code point. Past `max`
 * lines, the last one ends in "…" and `cut` is true.
 */
export function wrapPlain(text: string, width: number, max: number): { lines: string[]; cut: boolean } {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    let line = "";
    for (const word of para.split(/ +/).filter((w) => w !== "")) {
      if (line !== "" && columns(line) + 1 + columns(word) <= width) {
        line += ` ${word}`;
        continue;
      }
      if (line !== "") out.push(line);
      line = "";
      for (const ch of word) {
        if (line !== "" && columns(line) + colOf(ch) > width) {
          out.push(line);
          line = "";
        }
        line += ch;
      }
    }
    out.push(line);
  }
  while (out.length > 0 && out[out.length - 1] === "") out.pop();
  if (out.length <= max) return { lines: out, cut: false };
  let last = "";
  for (const ch of out[max - 1]!) {
    if (columns(last) + colOf(ch) > width - 1) break;
    last += ch;
  }
  return { lines: [...out.slice(0, max - 1), `${last.trimEnd()}…`], cut: true };
}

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
const attr = (a: Record<string, string | number>) =>
  Object.entries(a)
    .map(([k, v]) => ` ${k}="${v}"`)
    .join("");

/** `PALETTE` is brand/mark.ts's, passed in (see Palette in brief.ts for why this module does not import it). */
export function briefCardSvg(b: BriefCardInput, PALETTE: Palette): string {
  const C = BRIEF_CARD;
  const mono = (size: number, fill: string, extra: Record<string, string | number> = {}) => ({ "font-family": MONO, "font-size": size, fill, ...extra });
  const mark = briefParts(briefShape(decisionSeed(b.txHash, b.logIndex), C.mark), "paper", PALETTE)
    .map((p) => `<${p.tag} data-part="${p.part}"${attr(p.attrs)}/>`)
    .join("");
  const { tier, lines, cut } = fitBrief(plainBriefText(b.text));
  const hash = b.txHash.toLowerCase();
  // The label and the brief as one block, centred on the band beside the mark (its top at 156, its foot at 556), so a
  // short brief sits level with the mark instead of leaving the column empty below it.
  const rows = lines.length + (cut ? 1 : 0);
  const block = LABEL_GAP + Math.round(tier.size * 0.8) + (rows - 1) * tier.lh;
  const top = C.textTop - LABEL_GAP + Math.max(0, Math.round((C.textBottom - C.textTop + LABEL_GAP - block) / 2));
  const first = top + LABEL_GAP + Math.round(tier.size * 0.8);
  const parts = [
    `<rect width="${C.width}" height="${C.height}" fill="${PALETTE.paper}"/>`,
    `<rect width="${C.width}" height="6" fill="${PALETTE.accent}"/>`,
    text(64, 58, `MAAT · BRIEF #${b.id} · ON BASE`, mono(17, PALETTE.ink2, { "letter-spacing": 0.6 })),
    text(C.width - 64, 58, `${b.site}/ask#b-${b.id}`, mono(17, PALETTE.accent, { "text-anchor": "end", "font-weight": 500 })),
    `<rect x="64" y="84" width="${C.width - 128}" height="1" fill="${PALETTE.line}"/>`,
    `<svg x="${C.markX}" y="${C.markY}" width="${C.mark}" height="${C.mark}" viewBox="0 0 ${SIGIL.box} ${SIGIL.box}" fill="none" stroke-linecap="round" data-sigil-kind="brief">${mark}</svg>`,
    text(C.textX, top, "BRIEF TEXT, AS SENT", mono(15, PALETTE.ink2, { "letter-spacing": 0.6 })),
    ...lines.map((l, i) => text(C.textX, first + i * tier.lh, l, mono(tier.size, PALETTE.ink))),
    cut ? text(C.textX, first + lines.length * tier.lh, "(cut here: the whole brief is at the link)", mono(16, PALETTE.ink2)) : "",
    text(C.textX, 506, `Sent by ${shortAddress(b.from)} · log index ${b.logIndex}`, mono(16, PALETTE.ink2)),
    text(C.textX, 532, "Mark drawn from transaction", mono(16, PALETTE.ink2)),
    text(C.textX, 558, hash.slice(0, 34), mono(16, PALETTE.ink)),
    text(C.textX, 582, hash.slice(34), mono(16, PALETTE.ink)),
    `<rect x="64" y="606" width="${C.width - 128}" height="1" fill="${PALETTE.line}"/>`,
    text(64, 640, "Decoration, not proof: drawn in a browser from the brief's transaction, never minted, not an asset.", {
      "font-family": SANS,
      "font-size": 19,
      fill: PALETTE.ink2,
    }),
  ];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${C.width}" height="${C.height}" viewBox="0 0 ${C.width} ${C.height}">${parts.join("")}</svg>`;
}

/** "maat-brief-7-mark.svg". */
export const briefCardFile = (id: number, ext: "svg" | "png") => `maat-brief-${id}-mark.${ext}`;
