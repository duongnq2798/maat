import type { BannerModel, Captures, HexLines } from "@/lib/banner/model";
import { fixture } from "@/lib/banner/sources";

/** The committed copy of one keyless read of Base and one run of each read-only script (npm run banner -- capture). */
export const captures = (): Captures => JSON.parse(fixture("captures.json")) as Captures;

const isHex = (v: unknown): v is HexLines => typeof v === "object" && v !== null && "lines" in v && "full" in v && "prefix" in v;

/** Every string a value of the model holds, a hex value also as its lines joined, as a page may set them in pairs. */
function strings(v: unknown, out: string[]): void {
  if (typeof v === "string") out.push(v);
  else if (isHex(v)) {
    out.push(v.full, v.prefix, ...v.lines, v.lines.join(" "));
  } else if (Array.isArray(v)) for (const x of v) strings(x, out);
  else if (typeof v === "object" && v !== null) for (const x of Object.values(v)) strings(x, out);
}

/**
 * Every text the model gives a page or its alt text: the claim, the checks' caption, the rail and the week's pattern,
 * the artifact, the QR caption, the footer and its path. Not the facts' and quotes' `source` notes, which say where a
 * value is from and are never drawn.
 */
export function modelTexts(m: BannerModel): string[] {
  const out: string[] = [];
  strings([m.headline, m.promise, m.chips, m.checks?.caption ?? [], m.proofLine, m.footer, m.footerPath ?? "", m.pattern ?? "", m.rail, m.artifact, m.qr?.caption ?? ""], out);
  return out.filter((s) => s !== "");
}

/** The displays of the model's facts and the words of its quotes: every digit a banner prints is one of these. */
export function factTexts(m: BannerModel): string[] {
  return [...m.facts.map((f) => f.display), ...m.quotes.map((q) => q.text)];
}

/** The runs of hex digits and digits in a text that hold at least one digit: "62,776,552" gives 62, 776 and 552. */
export const digitTokens = (text: string) => text.match(/[0-9a-f]*[0-9][0-9a-f]*/gi) ?? [];
