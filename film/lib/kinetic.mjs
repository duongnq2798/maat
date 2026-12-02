// The promo's type cards: HTML in the site's Geist, moving only on the site's own motion tokens (web/app/globals.css:
// --ease-needle, the spring sampled into linear(), --ease-settle, --t-weigh, --t-flip and --stagger), and filmed by the
// same stepper as the site's screens (lib/stepper.mjs), so their frames are exact. A card carries words and, where a
// number appears, a number filled from a source: film/promo.json holds the words, and web/test/film-captions.test.ts
// fails on a digit or a spelled-out number typed into them.

import { FOOTER, documentHtml, esc } from "./cards.mjs";

/** The motion tokens the cards use, read from the site's stylesheet so the two never drift. */
export const MOTION_TOKENS = Object.freeze(["--ease-needle", "--ease-settle", "--ease-instrument", "--t-weigh", "--t-flip", "--stagger"]);

/** Each motion token's first value in web/app/globals.css (the @theme value, not the @supports fallback after it). */
export function siteMotion(globalsCss) {
  /** @type {Record<string, string>} */
  const out = {};
  for (const name of MOTION_TOKENS) {
    const m = new RegExp(`${name}:\\s*([^;]+);`).exec(String(globalsCss));
    if (!m) throw new Error(`web/app/globals.css has no ${name}`);
    out[name] = m[1].trim();
  }
  if (!out["--ease-needle"].startsWith("linear(")) throw new Error("--ease-needle is no longer the spring sampled into linear()");
  return out;
}

/** The cards' :root block: the site's motion tokens as they are. */
const tokensCss = (motion) => `:root{${Object.entries(motion).map(([k, v]) => `${k}:${v}`).join(";")}}`;

/**
 * The cards' entrances, all on the site's tokens: a word rises a little on the needle spring and settles; a line
 * fades up on the settle spring; the footer fades in. Each runs once and holds its end (both), and the base style is
 * the end frame, so a still of the card shows its words.
 */
const KINETIC_CSS = `
@keyframes rise{from{opacity:0;translate:0 .42em}}
@keyframes up{from{opacity:0;translate:0 .6em}}
@keyframes fade{from{opacity:0}}
.w{display:inline-block;animation:rise var(--t-weigh) var(--ease-needle) both;animation-delay:calc(var(--at) + var(--i) * var(--stagger))}
.up{animation:up var(--t-weigh) var(--ease-settle) both;animation-delay:var(--at)}
.fade{animation:fade var(--t-flip) var(--ease-instrument) both;animation-delay:var(--at)}
`;

/** Words wrapped for the rise, each with its index, so the stagger is --stagger per word (30 ms on the site). */
export function risingWords(text, at) {
  const words = String(text).split(/\s+/).filter(Boolean);
  return words.map((w, i) => `<span class="w" style="--i:${i};--at:${at}ms">${esc(w)}</span>`).join(" ");
}

/** When each part of the end card starts to move, in ms after the card's first frame. */
export const END_CARD_AT = Object.freeze({ lockup: 0, signOff: 120, url: 560, foot: 820 });
/**
 * The v2 plans' pacing of the same card: what Maat is, the address, the legal line and the disclosure are all drawn
 * within the card's first two seconds, so a muted viewer can read every one of them for the rest of the card (film
 * review of 2 Dec: typed in last, they were whole for under two seconds); the sign-off keeps rising a word at a time
 * across its first three seconds, so the card still moves while it is read: freezedetect (lib/freeze.mjs) counts every
 * half second in which the frame barely changes (`*Stagger`: ms between words).
 */
export const END_CARD_V2_AT = Object.freeze({ lockup: 0, signOff: 250, signOffStagger: 600, what: 300, url: 500, foot: 700, footStagger: 40, disclosure: 1100, disclosureStagger: 40 });

/** The end card's sizes per format, in CSS px of the format's viewport. */
const END_SIZE = {
  wide: { pad: 160, gap: 36, mark: 76, lockup: 56, h1: 112, url: 44, small: 24 },
  tall: { pad: 32, gap: 22, mark: 40, lockup: 30, h1: 54, url: 24, small: 13 },
};

/**
 * The promo's last frame: the mark and "maat", the sign-off, where to brief Maat's agent, then the footer a trade asset
 * carries and the AI disclosure. No caption is burned over it: the sign-off is the line said over it, set in type.
 * `words.legal`, when the plan's words give it (the v2 plans: "Own treasury only. Not offered to US persons." and
 * more), replaces the trade footer, word for word; `words.what`, when given, says what Maat is under the sign-off, so a
 * clip shared without its post still says it.
 * `at` sets when each part starts (END_CARD_AT, or END_CARD_V2_AT, whose disclosure fades in on its own beat).
 * @param {{ format: string, fontsDir?: string, mark: string, motion: Record<string, string>, words: { signOff: string, url: string, disclosure: string, legal?: string, what?: string }, at?: { lockup: number, signOff: number, url: number, foot: number, what?: number, disclosure?: number, signOffStagger?: number, footStagger?: number, disclosureStagger?: number } }} o
 */
export function promoEndCardHtml({ format, fontsDir, mark, motion, words, at = END_CARD_AT }) {
  const s = END_SIZE[format];
  if (!s) throw new Error(`unknown format ${format}`);
  const svg = String(mark ?? "").trim();
  if (!/^<svg[\s>][^]*<\/svg>$/.test(svg)) throw new Error("the end card needs the mark: pass the contents of web/brand/src/mark.svg");
  const css = `${tokensCss(motion)}
${KINETIC_CSS}
.frame{padding:${s.gap}px ${s.pad}px;gap:${s.gap}px;align-items:flex-start;justify-content:safe center}
.lockup{display:flex;align-items:center;gap:${Math.round(s.mark / 4)}px;font-weight:700;font-size:${s.lockup}px;letter-spacing:-.02em;line-height:1}
.lockup svg{display:block;flex:none;width:${s.mark}px;height:${s.mark}px}
h1{font-size:${s.h1}px;line-height:1.02;letter-spacing:-.035em;font-weight:600;text-wrap:balance;max-width:${format === "wide" ? 1400 : 476}px}
.what{font-size:${s.url}px;line-height:1.3;color:var(--ink2);text-wrap:balance}
.url{font-size:${s.url}px;font-weight:500;letter-spacing:-.01em;color:var(--accent)}
.foot{align-self:stretch;display:flex;flex-direction:column;gap:${Math.round(s.gap / 3)}px;margin-top:${Math.round(s.gap / 2)}px;padding-top:${s.gap}px;border-top:1px solid var(--line)}
.foot p{font-size:${s.small}px;color:var(--ink2);text-wrap:balance}`;
  const a = at;
  /** A part's words, risen one by one at its own stagger when `at` gives one, else as plain text. */
  const staggered = (/** @type {string} */ text, /** @type {number} */ start, /** @type {number | undefined} */ stagger) => (stagger === undefined ? esc(text) : `<span style="--stagger:${stagger}ms">${risingWords(text, start)}</span>`);
  const disclosure = a.disclosure === undefined ? `<p>${esc(words.disclosure)}</p>` : `<p class="fade" style="--at:${a.disclosure}ms">${staggered(words.disclosure, a.disclosure, a.disclosureStagger)}</p>`;
  return documentHtml({
    format,
    fontsDir,
    css,
    body: `<div class="frame"><div class="lockup fade" style="--at:${a.lockup}ms">${svg}<span>maat</span></div><h1${a.signOffStagger === undefined ? "" : ` style="--stagger:${a.signOffStagger}ms"`}>${risingWords(words.signOff, a.signOff)}</h1>${words.what ? `<p class="what fade" style="--at:${a.what ?? a.url}ms">${esc(words.what)}</p>` : ""}<p class="url up" style="--at:${a.url}ms">${esc(words.url)}</p><div class="foot fade" style="--at:${a.foot}ms"><p>${staggered(words.legal ?? FOOTER, a.foot, a.footStagger)}</p>${disclosure}</div></div>`,
  });
}

/** How far a placeholder slate's content stays above the frame's bottom, for the caption burned in under it (CSS px). */
export const SLATE_CAPTION_ROOM = Object.freeze({ wide: 280, tall: 330 });

/**
 * A slate for a slot that has no screen yet, in a local dry run only: a dashed box in the refusal colour, tagged
 * PLACEHOLDER, naming the shot and what it waits for. --final never renders one.
 * @param {{ format: string, fontsDir?: string, motion: Record<string, string>, title: string, waitsFor: string, words: { tag: string, note: string } }} o
 */
export function placeholderSlateHtml({ format, fontsDir, motion, title, waitsFor, words }) {
  const wide = format === "wide";
  if (format !== "wide" && format !== "tall") throw new Error(`unknown format ${format}`);
  const css = `${tokensCss(motion)}
${KINETIC_CSS}
.frame{padding:${wide ? "80px 220px" : "40px 32px"};padding-bottom:${SLATE_CAPTION_ROOM[format]}px;justify-content:safe center}
.placeholder{display:flex;flex-direction:column;gap:${wide ? 26 : 16}px;padding:${wide ? "56px 64px" : "28px 24px"}}
.tag{align-self:flex-start;font-size:${wide ? 24 : 13}px;padding:${wide ? "6px 12px" : "3px 8px"}}
h2{font-size:${wide ? 64 : 32}px;line-height:1.08;letter-spacing:-.03em;font-weight:600;text-wrap:balance}
p{font-size:${wide ? 30 : 17}px;line-height:1.4;color:var(--ink2);text-wrap:pretty}
.note{font-size:${wide ? 24 : 13}px;color:var(--refuse);font-weight:500}`;
  return documentHtml({
    format,
    fontsDir,
    css,
    body: `<div class="frame"><div class="placeholder up" style="--at:0ms"><span class="tag ph">${esc(words.tag)}</span><h2>${esc(title)}</h2><p>Waits for ${esc(waitsFor)}.</p><p class="note">${esc(words.note)}</p></div></div>`,
  });
}

/** The words a card shows, for the text rules in the web unit tests and the frame check in the capture. */
export function cardWords({ words, title, waitsFor }) {
  return [words?.signOff, words?.what, words?.url, words?.legal, words?.disclosure, words?.tag, words?.note, title, waitsFor].filter((x) => typeof x === "string");
}
