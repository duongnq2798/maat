// The promo's captions: the voice's own words, timed by ElevenLabs' character timings (text-to-speech with
// timestamps), burned in by libass as karaoke, each word filling in as it is said. No speech-to-text: the text is the
// exact line sent, so a name such as NVDAc or MARKET_CLOSED is never misheard. The lines are broken and the box is
// sized from the caption font's own glyph widths, read from the font file. Pure functions, tested in CI.

import { FORMATS } from "./formats.mjs";

/**
 * The words of `text` with the time each is said, from an alignment ({ characters, character_start_times_seconds,
 * character_end_times_seconds }). The alignment's characters must spell `text` exactly: the caption shows the words
 * that were sent, never others.
 * @param {string} text
 * @param {{ characters: string[], character_start_times_seconds: number[], character_end_times_seconds: number[] }} alignment
 * @returns {{ word: string, start: number, end: number }[]}
 */
export function wordTimes(text, alignment) {
  const chars = alignment?.characters ?? [];
  const starts = alignment?.character_start_times_seconds ?? [];
  const ends = alignment?.character_end_times_seconds ?? [];
  if (chars.join("") !== text) throw new Error(`the alignment spells "${chars.join("").slice(0, 80)}", not the line sent: "${text.slice(0, 80)}"`);
  if (starts.length !== chars.length || ends.length !== chars.length) throw new Error("the alignment's times do not match its characters");
  const words = [];
  let i = 0;
  while (i < chars.length) {
    if (/\s/.test(chars[i] ?? "")) {
      i++;
      continue;
    }
    const from = i;
    while (i < chars.length && !/\s/.test(chars[i] ?? "")) i++;
    words.push({ word: chars.slice(from, i).join(""), start: Number(starts[from]), end: Number(ends[i - 1]) });
  }
  return words;
}

/** The time a line's sound starts and ends, in seconds from the start of its clip. */
export function lineSpan(words) {
  if (words.length === 0) throw new Error("a line with no words");
  return { start: words[0].start, end: words.at(-1).end };
}

/** "0:00:04.25": an ASS time, to the centisecond. */
export function assTime(seconds) {
  const cs = Math.max(0, Math.round(seconds * 100));
  const h = Math.floor(cs / 360000);
  const m = Math.floor((cs % 360000) / 6000);
  const s = Math.floor((cs % 6000) / 100);
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(cs % 100).padStart(2, "0")}`;
}

/** "&H00120D0B": an ASS colour (alpha, blue, green, red) from "#0B0D12". */
export function assColour(hex) {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) throw new Error(`not a colour: ${hex}`);
  return `&H00${m[3]}${m[2]}${m[1]}`.toUpperCase();
}

/**
 * The advance widths and vertical metrics of a TrueType font, read from the file itself (its head, hhea, OS/2, hmtx and
 * cmap tables), so a caption's lines are broken and its box is sized from the glyphs libass will draw, not from a guess.
 * @param {Uint8Array} bytes a .ttf file
 * @returns {{ unitsPerEm: number, winAscent: number, winDescent: number, advance: (codePoint: number) => number }}
 */
export function fontMetrics(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  /** @type {Record<string, number>} */
  const tables = {};
  for (let i = 0, n = v.getUint16(4); i < n; i++) {
    const at = 12 + i * 16;
    tables[String.fromCharCode(v.getUint8(at), v.getUint8(at + 1), v.getUint8(at + 2), v.getUint8(at + 3))] = v.getUint32(at + 8);
  }
  for (const t of ["head", "hhea", "OS/2", "hmtx", "cmap"]) if (tables[t] === undefined) throw new Error(`the font has no ${t} table`);
  const [head, hhea, os2, hmtx, cmap] = ["head", "hhea", "OS/2", "hmtx", "cmap"].map((t) => /** @type {number} */ (tables[t]));
  const metrics = v.getUint16(hhea + 34);
  const advanceOf = (/** @type {number} */ glyph) => v.getUint16(hmtx + 4 * Math.min(glyph, metrics - 1));
  // The Unicode subtable: format 12 (the full repertoire) when there is one, else format 4 (the BMP).
  let sub = -1;
  for (let i = 0, n = v.getUint16(cmap + 2); i < n; i++) {
    const at = cmap + 4 + i * 8;
    const platform = v.getUint16(at);
    const encoding = v.getUint16(at + 2);
    const offset = cmap + v.getUint32(at + 4);
    const format = v.getUint16(offset);
    if (platform === 3 && encoding === 10 && format === 12) sub = offset;
    else if (platform === 3 && encoding === 1 && format === 4 && sub < 0) sub = offset;
  }
  if (sub < 0) throw new Error("the font has no Unicode cmap");
  /** @type {(cp: number) => number} */
  let glyphOf;
  if (v.getUint16(sub) === 12) {
    const groups = v.getUint32(sub + 12);
    glyphOf = (cp) => {
      for (let g = 0; g < groups; g++) {
        const at = sub + 16 + g * 12;
        const first = v.getUint32(at);
        if (cp >= first && cp <= v.getUint32(at + 4)) return v.getUint32(at + 8) + (cp - first);
      }
      return 0;
    };
  } else {
    const segs = v.getUint16(sub + 6) / 2;
    const ends = sub + 14;
    const starts = ends + segs * 2 + 2;
    const deltas = starts + segs * 2;
    const ranges = deltas + segs * 2;
    glyphOf = (cp) => {
      for (let i = 0; i < segs; i++) {
        if (cp > v.getUint16(ends + i * 2)) continue;
        const first = v.getUint16(starts + i * 2);
        if (cp < first) return 0;
        const range = v.getUint16(ranges + i * 2);
        const delta = v.getInt16(deltas + i * 2);
        if (range === 0) return (cp + delta) & 0xffff;
        const g = v.getUint16(ranges + i * 2 + range + (cp - first) * 2);
        return g === 0 ? 0 : (g + delta) & 0xffff;
      }
      return 0;
    };
  }
  return {
    unitsPerEm: v.getUint16(head + 18),
    winAscent: v.getUint16(os2 + 74),
    winDescent: v.getUint16(os2 + 76),
    advance: (cp) => {
      const g = glyphOf(cp);
      if (g === 0) throw new Error(`the caption font has no glyph for U+${cp.toString(16).toUpperCase().padStart(4, "0")}`);
      return advanceOf(g);
    },
  };
}

/**
 * How wide `text` is in libass at font size `size`, in the script's pixels. libass sizes a font so that its Windows
 * ascent and descent span `size` px, so an em is size * unitsPerEm / (winAscent + winDescent). Kerning is left out, which
 * can only make a line measure a little wider than it draws.
 * @param {ReturnType<typeof fontMetrics>} metrics @param {string} text @param {number} size
 */
export function textWidth(metrics, text, size) {
  let units = 0;
  for (const ch of String(text)) units += metrics.advance(/** @type {number} */ (ch.codePointAt(0)));
  return (units * size) / (metrics.winAscent + metrics.winDescent);
}

/** How much wider a split may run for each line it breaks in mid-phrase rather than after a , . : ; ? or ! */
const MID_PHRASE = 0.15;

/**
 * The words split into the fewest lines that each fit `max` px, and among those splits the most even one (the widest
 * line as narrow as it can be), so a caption never leaves one word alone on its last line when it need not. A break
 * after punctuation is preferred: a split that breaks mid-phrase counts MID_PHRASE wider per such break.
 * @param {string[]} words @param {(line: string) => number} widthOf @param {number} max
 * @returns {string[][]}
 */
export function balancedLines(words, widthOf, max) {
  if (words.length === 0) throw new Error("a caption with no words");
  for (const w of words) if (widthOf(w) > max) throw new Error(`the word "${w}" alone is wider than a caption line`);
  for (let n = 1; n <= words.length; n++) {
    /** @type {{ lines: string[][], score: number } | null} */
    let best = null;
    /** @param {number} from @param {string[][]} lines */
    const walk = (from, lines) => {
      if (lines.length === n - 1) {
        const all = [...lines, words.slice(from)];
        const widest = Math.max(...all.map((l) => widthOf(l.join(" "))));
        const midPhrase = lines.filter((l) => !/[,.:;?!]$/.test(l.at(-1) ?? "")).length;
        const score = widest * (1 + MID_PHRASE * midPhrase);
        if (widest <= max && (best === null || score < best.score - 1e-9)) best = { lines: all, score };
        return;
      }
      for (let to = from + 1; to <= words.length - (n - 1 - lines.length); to++) {
        const line = words.slice(from, to);
        if (widthOf(line.join(" ")) > max) break;
        walk(to, [...lines, line]);
      }
    };
    walk(0, []);
    if (best) return /** @type {{ lines: string[][], score: number }} */ (best).lines;
  }
  throw new Error("the caption does not fit");
}

/**
 * The caption design, the same in both cuts, in each format's pixels: a steady panel in the film's chassis (#0B0D12)
 * across the bottom of the frame from `panelTop` down, under every voiced shot, fading out with the dissolve into the
 * end card; on it the line in the site's Geist SemiBold, centred from `textTop`, each word ink-3 grey (#8A90A0) until
 * it is said and white once it is. Nothing of the page shows beside or under a caption, the panel never blinks
 * between two lines, and in 9:16 it holds the place a phone app draws its own controls over. A shot is framed so that
 * its page ends above the panel. A line is at most `maxWidth` wide and ends at least `appBottom` above the frame's
 * bottom. `size` is libass's font size: an em of size * 1000 / 1350 px for Geist. The film's captions set 42 px ems in
 * 9:16 and 40 px in 16:9; these are a little larger, since the promo is watched on a phone, often with the sound off.
 */
export const KARAOKE_STYLE = Object.freeze({
  font: "Geist SemiBold",
  fontFile: "geist-sans/Geist-SemiBold.ttf",
  said: "#FFFFFF",
  ahead: "#8A90A0",
  panel: "#0B0D12",
  tall: Object.freeze({ size: 62, maxWidth: 940, panelTop: 1430, textTop: 1474, appBottom: 200 }),
  wide: Object.freeze({ size: 56, maxWidth: 1400, panelTop: 860, textTop: 900, appBottom: 40 }),
});
/** A line may use this much of its width, to leave room for the hinting the measure leaves out. */
const WIDTH_USE = 0.97;

/** The [Script Info] and [V4+ Styles] head of a format's ASS file. No line wraps on its own: captionLayout breaks them. */
export function assHeader(format) {
  const f = FORMATS[format];
  const s = /** @type {any} */ (KARAOKE_STYLE)[format];
  if (!f || !s) throw new Error(`unknown format ${format}`);
  const st = KARAOKE_STYLE;
  const style = (/** @type {string} */ name, /** @type {string} */ primary, /** @type {number} */ align) =>
    `Style: ${name},${st.font},${s.size},${assColour(primary)},${assColour(st.ahead)},${assColour(st.panel)},${assColour(st.panel)},0,0,0,0,100,100,0,0,1,0,0,${align},0,0,0,1`;
  return [
    "[Script Info]",
    "ScriptType: v4.00+",
    `PlayResX: ${f.width}`,
    `PlayResY: ${f.height}`,
    "WrapStyle: 2",
    "ScaledBorderAndShadow: yes",
    "YCbCr Matrix: TV.709",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    style("Caption", st.said, 8),
    style("Panel", st.panel, 7),
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
  ].join("\n");
}

const px = (/** @type {number} */ n) => String(Math.round(n * 100) / 100);

/**
 * Where one caption goes: its words in balanced lines that fit (balancedLines), and the top centre of its text.
 * `widthOf` measures a line in the format's pixels at the caption size (textWidth with the font's metrics).
 * @param {string} format @param {string[]} words @param {(line: string) => number} widthOf
 * @returns {{ lines: string[][], text: { x: number, y: number } }}
 */
export function captionLayout(format, words, widthOf) {
  const f = FORMATS[format];
  const s = /** @type {any} */ (KARAOKE_STYLE)[format];
  if (!f || !s) throw new Error(`unknown format ${format}`);
  const lines = balancedLines(words, widthOf, s.maxWidth * WIDTH_USE);
  const bottom = s.textTop + lines.length * s.size;
  if (bottom > f.height - s.appBottom) throw new Error(`a ${format} caption of ${lines.length} lines runs to ${bottom} px, into the frame's bottom ${s.appBottom} px`);
  return { lines, text: { x: f.width / 2, y: s.textTop } };
}

/**
 * One caption: the line's words at `at` seconds into the cut (where its clip is placed), shown from its first sound to
 * `hold` after its last, never past `until`, in its layout's lines (captionLayout). Each word fills in over the time
 * from its start to the next word's (\kf, in centiseconds), so the fill follows the voice.
 * @param {{ words: { word: string, start: number, end: number }[], at: number, until: number, hold: number, layout: ReturnType<typeof captionLayout> }} o
 */
export function dialogue({ words, at, until, hold, layout }) {
  for (const w of words) if (/[{}\\]/.test(w.word)) throw new Error(`a caption word cannot hold { } or \\: ${w.word}`);
  if (layout.lines.flat().join(" ") !== words.map((w) => w.word).join(" ")) throw new Error("the caption's lines do not hold its words in order");
  const { start, end } = lineSpan(words);
  const from = at + start;
  const to = Math.min(until, at + end + hold);
  if (!(to > from)) throw new Error(`a caption from ${from} s to ${to} s has no time on screen`);
  // Centiseconds from the event's start: each word's \kf runs to the next word's start, the last to its own end.
  const cs = (/** @type {number} */ t) => Math.round((at + t - from) * 100);
  const breaks = new Set();
  let count = 0;
  for (const line of layout.lines.slice(0, -1)) breaks.add((count += line.length) - 1);
  const text = words
    .map((w, i) => {
      const next = words[i + 1];
      const d = Math.max(1, (next ? cs(next.start) : cs(w.end)) - cs(w.start));
      return `{\\kf${d}}${w.word}${next ? (breaks.has(i) ? "\\N" : " ") : ""}`;
    })
    .join("");
  return `Dialogue: 1,${assTime(from)},${assTime(to)},Caption,,0,0,0,,{\\an8\\pos(${px(layout.text.x)},${px(layout.text.y)})}${text}`;
}

/**
 * The caption panel of a format: the chassis across the frame's bottom from its panelTop, from `from` to `to`
 * seconds, fading out over its last `fadeOut` seconds (the dissolve into the end card).
 * @param {string} format @param {{ from: number, to: number, fadeOut: number }} o
 */
export function panelEvent(format, { from, to, fadeOut }) {
  const f = FORMATS[format];
  const s = /** @type {any} */ (KARAOKE_STYLE)[format];
  if (!f || !s) throw new Error(`unknown format ${format}`);
  const h = f.height - s.panelTop;
  return `Dialogue: 0,${assTime(from)},${assTime(to)},Panel,,0,0,0,,{\\an7\\pos(0,${s.panelTop})\\fad(0,${Math.round(fadeOut * 1000)})\\p1}m 0 0 l ${f.width} 0 l ${f.width} ${h} l 0 ${h}{\\p0}`;
}

/**
 * A format's whole ASS file: the panel, then one caption per voiced shot, each laid out with `widthOf`. `cues` are
 * { words, at, until } in cut order. A line too long for the format's caption lines is shown in pages (captionPages):
 * a page stays until the next page's first word is said, and the last page holds as a whole line does.
 * @param {string} format @param {{ words: { word: string, start: number, end: number }[], at: number, until: number }[]} cues
 * @param {number} hold @param {(line: string) => number} widthOf @param {{ from: number, to: number, fadeOut: number }} panel
 */
export function assFile(format, cues, hold, widthOf, panel) {
  const events = [panelEvent(format, panel)];
  for (const c of cues) {
    let from = 0;
    for (const count of captionPages(format, c.words.map((w) => w.word), widthOf)) {
      const words = c.words.slice(from, from + count);
      from += count;
      const next = c.words[from];
      const until = next ? Math.min(c.until, c.at + next.start) : c.until;
      events.push(dialogue({ words, at: c.at, until, hold: next ? Infinity : hold, layout: captionLayout(format, words.map((w) => w.word), widthOf) }));
    }
  }
  return `${[assHeader(format), ...events].join("\n")}\n`;
}

/** How many caption lines fit between a format's textTop and its appBottom (3 in 9:16, 2 in 16:9). */
export function maxCaptionLines(format) {
  const f = FORMATS[format];
  const s = /** @type {any} */ (KARAOKE_STYLE)[format];
  if (!f || !s) throw new Error(`unknown format ${format}`);
  return Math.floor((f.height - s.appBottom - s.textTop) / s.size);
}

/**
 * The pages a line is captioned in, as word counts in order. A line that fits the format's lines (maxCaptionLines) is
 * one page, captioned exactly as before. A longer one is cut into pages of as many words as fit, each ending after a
 * sentence (or else a phrase) when that keeps at least half the words that would fit.
 * @param {string} format @param {string[]} words @param {(line: string) => number} widthOf
 * @returns {number[]}
 */
export function captionPages(format, words, widthOf) {
  const s = /** @type {any} */ (KARAOKE_STYLE)[format];
  if (!s) throw new Error(`unknown format ${format}`);
  const most = maxCaptionLines(format);
  const fits = (/** @type {string[]} */ w) => {
    try {
      return balancedLines(w, widthOf, s.maxWidth * WIDTH_USE).length <= most;
    } catch {
      return false;
    }
  };
  /** @type {number[]} */
  const pages = [];
  let from = 0;
  while (from < words.length) {
    let longest = 0;
    while (from + longest < words.length && fits(words.slice(from, from + longest + 1))) longest++;
    if (longest === 0) throw new Error(`the word "${words[from]}" does not fit a caption`);
    let take = longest;
    if (from + longest < words.length) {
      const endsWith = (/** @type {RegExp} */ re) => {
        for (let n = longest; n >= Math.ceil(longest / 2); n--) if (re.test(words[from + n - 1] ?? "")) return n;
        return 0;
      };
      take = endsWith(/[.?!:;]$/) || endsWith(/,$/) || longest;
    }
    pages.push(take);
    from += take;
  }
  return pages;
}
