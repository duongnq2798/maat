import { Resvg } from "@resvg/resvg-js";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import jsQR from "jsqr";
import { bannerSvg, FitError, pagesOf, type ThemeName } from "../../brand/banner/render";
import type { Page } from "../../brand/banner/layouts";
import { altText } from "./alt";
import type { BannerModel, Captures } from "./model";
import { CANVASES } from "./tokens";

// Writes a banner's files: the 24-bit RGB PNG master from resvg, then a 256-colour PNG and a JPEG from it, each page's
// alt text and the facts, and reads each QR back from the pixels of the files written, at the sizes X shows them.

/** One MB: X takes larger images, but a banner this flat never needs to be. */
export const MAX_BYTES = 1_000_000;
/** The widths a QR is decoded at: the master, X's large preview (1180 at 2x) and the timeline (504). */
export const DECODE_WIDTHS = [1600, 1180, 504] as const;

export interface Decode {
  file: string;
  width: number;
  /** The text decoded, or null when no QR was found. */
  text: string | null;
  ok: boolean;
}

export interface PageFiles {
  page: Page;
  theme: ThemeName;
  width: number;
  height: number;
  drop: number;
  master: string;
  png8: string;
  jpg: string;
  bytes: { master: number; png8: number; jpg: number };
  /** The largest difference of any channel between the PNG8 and the master, out of 255, and the share of pixels that differ. */
  png8Diff: { max: number; share: number };
  sha256: string;
  decodes: Decode[];
  /** The page's own alt text and its file; null for the X header, which takes none. */
  alt: string | null;
  altFile: string | null;
}

export interface BannerFiles {
  slug: string;
  postId: string;
  factsFile: string;
  qr: string | null;
  pages: PageFiles[];
}

type Sharp = (typeof import("sharp"))["default"];
let sharpModule: Sharp | undefined;
/** sharp, which next installs (an optional dependency of it): only the export uses it, never a test. */
async function sharp(): Promise<Sharp> {
  if (sharpModule) return sharpModule;
  try {
    sharpModule = (await import("sharp")).default;
    return sharpModule;
  } catch {
    throw new Error("sharp is not installed: run npm ci in web/ (next installs it)");
  }
}

/** The stem of one page's files: "thanksgiving-receipt-1600x900", "-ink" for the dark variant. */
export const stemOf = (slug: string, width: number, height: number, theme: ThemeName) => `${slug}-${width}x${height}${theme === "ink" ? "-ink" : ""}`;

/** The SVG as a PNG at its own size. */
export function masterPng(svg: string, width: number): Buffer {
  return new Resvg(svg, { fitTo: { mode: "width", value: width } }).render().asPng();
}

async function rgba(png: Buffer, width?: number): Promise<{ data: Uint8ClampedArray; width: number; height: number }> {
  const s = await sharp();
  let img = s(png).ensureAlpha();
  if (width !== undefined) img = img.resize({ width, kernel: "lanczos3" });
  const { data, info } = await img.raw().toBuffer({ resolveWithObject: true });
  return { data: new Uint8ClampedArray(data.buffer, data.byteOffset, data.byteLength), width: info.width, height: info.height };
}

/** Decodes the QR of a PNG or JPEG file's bytes, scaled to `width`. */
export async function decodeQr(file: Buffer, width: number): Promise<string | null> {
  const img = await rgba(file, width);
  return jsQR(img.data, img.width, img.height, { inversionAttempts: "dontInvert" })?.data ?? null;
}

async function png8Diff(master: Buffer, png8: Buffer): Promise<{ max: number; share: number }> {
  const a = await rgba(master);
  const b = await rgba(png8);
  let max = 0;
  let differ = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    let d = 0;
    for (let k = 0; k < 3; k++) d = Math.max(d, Math.abs(a.data[i + k]! - b.data[i + k]!));
    if (d > 0) differ++;
    if (d > max) max = d;
  }
  return { max, share: differ / (a.data.length / 4) };
}

/** Every file of one banner, written to `dir`. Throws when a file is over a MB or a QR does not read back. */
export async function writeBanner(m: BannerModel, captures: Captures, dir: string, themes: readonly ThemeName[] = ["light", "ink"], log: (line: string) => void = () => {}): Promise<BannerFiles> {
  mkdirSync(dir, { recursive: true });
  const s = await sharp();
  const pages: PageFiles[] = [];
  for (const { page, theme } of pagesOf(m).filter((p) => themes.includes(p.theme))) {
    const { width, height } = CANVASES[page];
    const stem = stemOf(m.slug, width, height, theme);
    const drawn = await bannerSvg(m, page, theme).catch((e: unknown) => {
      // The last drawing of a page that does not fit, to look at; it is never one of the banner's files.
      if (e instanceof FitError) writeFileSync(join(dir, `${stem}.failed.png`), masterPng(e.drawn.svg, width));
      throw e;
    });
    // The master is RGB, no alpha channel: a plainly named file an owner may upload as it is (growth review).
    const master = await s(masterPng(drawn.svg, width)).removeAlpha().png({ compressionLevel: 9 }).toBuffer();
    const png8 = await s(master).png({ palette: true, colours: 256, dither: 0, compressionLevel: 9, effort: 10 }).toBuffer();
    const jpg = await s(master).jpeg({ quality: 94, chromaSubsampling: "4:4:4", mozjpeg: true }).toBuffer();
    const files = { master: `${stem}.png`, png8: `${stem}-png8.png`, jpg: `${stem}.jpg` };
    writeFileSync(join(dir, files.master), master);
    writeFileSync(join(dir, files.png8), png8);
    writeFileSync(join(dir, files.jpg), jpg);
    const bytes = { master: master.length, png8: png8.length, jpg: jpg.length };
    for (const [k, n] of Object.entries(bytes)) if (n > MAX_BYTES) throw new Error(`${files[k as keyof typeof files]} is ${n} bytes, over ${MAX_BYTES}`);
    const decodes: Decode[] = [];
    if (m.qr && page !== "header") {
      for (const [file, buf] of [
        [files.master, master],
        [files.png8, png8],
        [files.jpg, jpg],
      ] as const) {
        const ws = file === files.master ? DECODE_WIDTHS.map((w) => Math.round((w / 1600) * width)) : [width];
        for (const w of ws) {
          const text = await decodeQr(buf, w);
          decodes.push({ file, width: w, text, ok: text === m.qr.payload });
        }
      }
      const must = decodes.filter((d) => d.width >= Math.round((1180 / 1600) * width));
      if (must.some((d) => !d.ok)) throw new Error(`the QR of ${stem} does not read back: ${JSON.stringify(must.filter((d) => !d.ok))}`);
    }
    const alt = page === "header" ? null : altText(m, { page, theme, drop: drawn.drop });
    const altFile = alt === null ? null : `${stem}.alt.txt`;
    if (alt !== null && altFile !== null) writeFileSync(join(dir, altFile), `${alt}\n`);
    const p: PageFiles = {
      page,
      theme,
      width,
      height,
      drop: drawn.drop,
      ...files,
      bytes,
      png8Diff: await png8Diff(master, png8),
      sha256: createHash("sha256").update(master).digest("hex"),
      decodes,
      alt,
      altFile,
    };
    pages.push(p);
    log(`${files.master}: drop ${p.drop}, ${bytes.master} / ${bytes.png8} / ${bytes.jpg} bytes, QR ${decodes.map((d) => `${d.width}:${d.ok ? "ok" : "no"}`).join(" ") || "none"}`);
  }
  const factsFile = `${m.slug}.facts.json`;
  writeFileSync(
    join(dir, factsFile),
    `${JSON.stringify({ slug: m.slug, postId: m.postId, readAt: captures.at, headBlock: captures.reads.head, qr: m.qr, facts: m.facts, quotes: m.quotes, pages }, null, 2)}\n`,
  );
  return { slug: m.slug, postId: m.postId, factsFile, qr: m.qr?.payload ?? null, pages };
}

// ---- the review sheets

function fontFiles(): string[] {
  const dir = join(process.cwd(), "node_modules/geist/dist/fonts");
  return [join(dir, "geist-sans/Geist-Medium.ttf"), join(dir, "geist-mono/GeistMono-Medium.ttf")];
}

const b64 = (file: string) => readFileSync(file).toString("base64");
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

/**
 * One review image: each PNG named in `rows` drawn at each of `widths`, side by side, with its file name above. It is
 * a working sheet for the owner, not a banner, so it is drawn plainly in the same tokens.
 */
export function sheetPng(dir: string, rows: { file: string; width: number; height: number }[], widths: readonly number[], columns = 1): Buffer {
  const pad = 32;
  const labelH = 34;
  const cellW = widths.reduce((a, w) => a + w + pad, 0);
  const cells = rows.map((r) => ({ ...r, h: Math.round((r.height / r.width) * widths[0]!) }));
  const lines: { y: number; h: number; items: typeof cells }[] = [];
  let y = pad;
  for (let i = 0; i < cells.length; i += columns) {
    const items = cells.slice(i, i + columns);
    const h = Math.max(...items.map((c) => c.h)) + labelH;
    lines.push({ y, h, items });
    y += h + pad;
  }
  const W = pad + columns * cellW;
  const H = y;
  const body = lines
    .flatMap((line) =>
      line.items.flatMap((c, k) => {
        let x = pad + k * cellW;
        const href = `data:image/png;base64,${b64(join(dir, c.file))}`;
        const out = [`<text x="${x}" y="${line.y + 22}" font-family="Geist Mono" font-size="18" fill="#5A6170">${esc(c.file)}</text>`];
        for (const w of widths) {
          const h = Math.round((c.height / c.width) * w);
          out.push(`<rect x="${x - 1}" y="${line.y + labelH - 1}" width="${w + 2}" height="${h + 2}" fill="#D5D8DF"/>`);
          out.push(`<image x="${x}" y="${line.y + labelH}" width="${w}" height="${h}" href="${href}"/>`);
          x += w + pad;
        }
        return out;
      }),
    )
    .join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="#F6F7F9"/>${body}</svg>`;
  return new Resvg(svg, { font: { fontFiles: fontFiles(), loadSystemFonts: false, defaultFontFamily: "Geist Mono" }, fitTo: { mode: "original" } }).render().asPng();
}
