import type { BannerModel, FieldRow, RailModel } from "./model";

// The alt text of a banner, written from the same model the image is drawn from: the claim, what the artifact shows
// (the full hash, never a short one), what the QR opens, and the required line. X allows 1,000 characters; the parts
// marked optional are left out, last first, until the text fits.

export const ALT_LIMIT = 1000;

const field = (rows: readonly FieldRow[], label: string) => rows.find((r) => r.label === label)?.value;
const sentence = (s: string) => (/[.?!”"]$/.test(s) ? s : `${s}.`);
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
/** "BUY GOOGLc · $4.68" read aloud: "BUY GOOGLc, $4.68". */
const spoken = (s: string) => s.replace(/ · /g, ", ");

function railText(r: RailModel): string {
  switch (r.kind) {
    case "week":
      return `Top strip: the NYSE sessions of that week in New York time, and the vault's recorded Decisions on Base, blue allowed, orange refused; the marked one is this Decision (${lower(r.caption)}).`;
    case "chain":
      return `Top strip: ${lower(r.caption)}, one cell a row; ${r.labels.map((l) => lower(l.text)).join("; ")}.`;
    case "span":
      return `Top strip: ${r.nodes.map((n) => lower(n.text)).join(", then ")}${r.middle ? ` (${lower(r.middle)} apart)` : ""}. ${sentence(lower(r.caption))}`;
    case "lanes":
      return `Top strip: ${lower(r.caption)}, from ${lower(r.ends[0])} to ${lower(r.ends[1])}, one lane for each of ${r.lanes.map((l) => lower(l.label)).join(", ")}.`;
  }
}

function qrText(m: BannerModel): string | null {
  if (!m.qr) return null;
  const what = m.qr.payload.includes("/tx/") ? "that transaction" : "the vault's address";
  return `The QR code opens ${what} on basescan.org.`;
}

function artifactText(m: BannerModel): string[] {
  const a = m.artifact;
  switch (a.kind) {
    case "receipt": {
      const v = a.verdict;
      return [
        `Right: a receipt for a real Base mainnet Decision by Maat's vault. ${a.sender} proposed ${spoken(a.intent)}. The vault ${lower(v.word)} it: ${v.reason}.`,
        `Block ${field(a.fields, "BLOCK")}, ${field(a.fields, "UTC")} UTC (${field(a.fields, "ET")} ET), gas ${field(a.fields, "GAS")}.`,
        `Transaction ${a.tx.full}.`,
      ];
    }
    case "terminal":
      return [
        `Right: a terminal. ${a.command.map((c) => c.replace(/^\$\s*/, "").trim()).join(" ")} prints: ${a.lines.join("; ")}. Then ${a.hero}, ${a.exit}.`,
        `Below it, the Decision it checked: ${a.strip.verdict.word}, ${a.strip.verdict.reason}, transaction ${a.strip.tx.full}.`,
      ];
    case "week":
      return [];
    case "brief":
      return [
        `Right: ${lower(a.header.replace(/ · /g, ", "))}, sent on Base mainnet from the owner wallet. Brief, its opening sentence cut: "${a.brief.text.replace(/^…/, "")}"`,
        `Maat's agent ${lower(a.hero)}: "${a.reply.text}"`,
        `Brief ${a.times.brief}, block ${field(a.fields, "BLOCK")}; reply ${a.times.reply}, ${a.times.gap} later. Transaction ${a.tx.full}.`,
      ];
    case "stamp":
      return [
        `Right: a stamp card, labelled ${lower(a.band.replace(/ · /g, ", "))}. ${a.hero}: ${a.file}, commit ${a.commit.full}, SHA-256 ${a.sha.full}.`,
        `Block ${field(a.side, "BLOCK")}, ${field(a.side, "UTC")} UTC. ${sentence(a.by)} Transaction ${a.tx.full}.`,
      ];
    case "split":
      return [
        `Right: one transaction read two ways. Its receipt: ${a.left.status}, ${a.left.word}. The vault's Decision log: ${a.right.field}, ${lower(a.right.verdict.word)}: ${a.right.verdict.reason}.`,
        `Block ${field(a.fields, "BLOCK")}. Transaction ${a.tx.full}.`,
      ];
    case "recount":
      return [`Right: the output of recount.mjs, ${lower(a.label.replace(/ · /g, ", "))}: ${a.lines.join("; ")}.`];
  }
}

/** The alt text of `m`: 1,000 characters or fewer, the full hash and the required line always in it. */
export function altText(m: BannerModel): string {
  const parts: { text: string; optional: number }[] = [
    { text: `Maat banner. Headline: "${m.headline}"`, optional: 0 },
    ...(m.promise ? [{ text: `Below: "${m.promise}"`, optional: 3 }] : []),
    ...(m.chips.length > 0 ? [{ text: `Chips: ${m.chips.join(", ")}.`, optional: 4 }] : []),
    ...artifactText(m).map((text) => ({ text, optional: 0 })),
    ...(qrText(m) ? [{ text: qrText(m)!, optional: 0 }] : []),
    { text: railText(m.rail), optional: 2 },
    ...(m.proofLine ? [{ text: `Proof line: ${m.proofLine}.`, optional: 1 }] : []),
    { text: sentence(m.footer), optional: 0 },
  ];
  let level = 0;
  for (;;) {
    const text = parts
      .filter((p) => p.optional === 0 || p.optional > level)
      .map((p) => p.text)
      .join(" ");
    if (text.length <= ALT_LIMIT) return text;
    if (++level > 4) throw new Error(`the alt text of ${m.slug} is ${text.length} characters even without its optional parts`);
  }
}
