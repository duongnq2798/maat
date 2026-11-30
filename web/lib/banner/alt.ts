import { dropsOf, type BannerModel, type FieldRow, type RailModel } from "./model";

// The alt text of one page of a banner, written from the same model the image is drawn from and from what that page
// drew: its drops (a dropped row is not read out), its canvas (no "at right" on a tall page) and its theme (the ink
// variant draws allowed ticks white outside the paper). It holds the claim, what the artifact shows (the full hash,
// never a short one), what the QR opens, and the required line. X allows 1,000 characters; the parts marked optional
// are left out, last first, until the text fits.

export const ALT_LIMIT = 1000;

/** What a page drew: the fields alt text needs from brand/banner (kept as plain strings here, so lib/ imports no JSX). */
export interface AltPage {
  page: "wide" | "tall" | "header";
  theme: "light" | "ink";
  drop: number;
}

const WIDE: AltPage = { page: "wide", theme: "light", drop: 0 };

const field = (rows: readonly FieldRow[], label: string) => rows.find((r) => r.label === label)?.value;
/** A sentence ends with one stop: none is added after ".", "?", "!" or a closing quote. */
export const sentence = (s: string) => (/[.?!”"]$/.test(s.trim()) ? s.trim() : `${s.trim()}.`);
/**
 * A text quoted mid-sentence: its first letter lowered when it is a word in sentence case ("Refused" → "refused"); a
 * caps label ("THANKSGIVING · NYSE CLOSED") or a code stays as drawn, so no word comes out "tHANKSGIVING".
 */
export const lower = (s: string) => {
  const first = s.split(/\s/)[0] ?? "";
  return /[a-z]/.test(first) ? s.charAt(0).toLowerCase() + s.slice(1) : s;
};
/** A caps label read aloud: its " · " separators as commas. */
const spoken = (s: string) => s.replace(/ · /g, ", ");

/** Which drop steps a page took, as layouts.tsx draws it; the rationale is drawn on the tall page only. */
const dropped = (m: BannerModel, p: AltPage) => {
  const d = dropsOf(m.keepRationale, p.drop);
  return { ...d, rationale: d.rationale || p.page !== "tall" };
};

function railText(m: BannerModel, p: AltPage): string {
  const r: RailModel = m.rail;
  switch (r.kind) {
    case "week": {
      const allowed = p.theme === "ink" && m.artifact.kind !== "week" ? "white" : "blue";
      if (m.artifact.kind === "week") {
        const hero = r.ticks.find((t) => t.hero);
        const marked = hero ? ` A black square marks the ${hero.allowed ? "allowed Decision" : "refusal"} on ${spoken(r.caption)}.` : "";
        return `Chart: ${spoken(r.title)}. Two lanes over the week in New York time: Base, a line that never breaks, with a tick for each Decision (${allowed} allowed, orange refused); under it NYSE, a grey bar for each regular session. ${m.pattern ?? ""}${marked}`;
      }
      return `Top strip: the same week, ${spoken(r.label)}: a tick for each of its Decisions on Base (${allowed} allowed, orange refused) over grey bars for the NYSE sessions; a black square marks this Decision (${spoken(r.caption)}).`;
    }
    case "chain":
      return `Top strip: ${spoken(r.caption)}, one square a row; ${r.labels.map((l) => spoken(l.text)).join("; ")}.`;
    case "span":
      return `Top strip: ${r.nodes.map((n) => spoken(n.text)).join(", then ")}${r.middle ? ` (${r.middle} apart)` : ""}. ${sentence(spoken(r.caption))}`;
    case "lanes":
      return `Top strip: ${spoken(r.caption)}, from ${r.ends[0]} to ${r.ends[1]}, one lane for each of ${r.lanes.map((l) => l.label).join(", ")}.`;
  }
}

function qrText(m: BannerModel): string | null {
  if (!m.qr) return null;
  const what = m.qr.payload.includes("/tx/") ? "that transaction" : `the vault's address, ${m.qr.payload.slice(m.qr.payload.lastIndexOf("/") + 1)}`;
  return `The QR code opens ${what} on basescan.org.`;
}

function artifactText(m: BannerModel, p: AltPage): string[] {
  const a = m.artifact;
  const d = dropped(m, p);
  switch (a.kind) {
    case "receipt": {
      const v = a.verdict;
      const gas = d.gas ? "" : `, gas ${field(a.fields, "GAS")}`;
      return [
        `The receipt, headed ${spoken(a.label)}: a real Base mainnet Decision by Maat's vault. ${a.sender} proposed ${spoken(a.intent)}. The vault ${lower(v.word)} it: ${v.reason}.`,
        ...(a.rationale && !d.rationale ? [`Claude's rationale: ${a.rationale.text}`] : []),
        `Block ${field(a.fields, "BLOCK")}, ${field(a.fields, "UTC")} UTC (${field(a.fields, "ET")} ET)${gas}.`,
        `Transaction ${a.tx.full}.`,
      ];
    }
    case "terminal":
      return [
        `A terminal: ${a.command.map((c) => c.replace(/^\$\s*/, "").trim()).join(" ")} prints (each line trimmed after its check name): ${a.lines.join("; ")}. Then ${a.hero}, ${a.exit}.`,
        `Under it, ${lower(spoken(a.band))}: ${a.strip.verdict.word}, ${a.strip.verdict.reason}, transaction ${a.strip.tx.full}.`,
      ];
    case "week":
      return [];
    case "brief":
      return [
        `The receipt, headed ${spoken(a.header)}${a.brief.clipped ? ", clipped" : ""}: a brief sent on Base mainnet. The brief${a.brief.clipped ? ", its opening sentence cut" : ""}: "${a.brief.text.replace(/^…/, "")}"`,
        `Maat's agent ${lower(a.hero)}: "${a.reply.text}"`,
        `Brief ${a.times.brief}, block ${field(a.fields, "BLOCK")}; reply ${a.times.reply}, ${a.times.gap} later. Transaction ${a.tx.full}.`,
      ];
    case "stamp":
      return [
        `A stamp card, headed ${spoken(a.band)}. ${a.hero}: ${spoken(a.file)}, commit ${a.commit.full}, SHA-256 ${a.sha.full}.`,
        `Block ${field(a.side, "BLOCK")}, ${field(a.side, "UTC")} UTC. ${sentence(a.by)} Transaction ${a.tx.full}.`,
      ];
    case "split":
      return [
        `A card headed ${spoken(a.band)}${p.page === "tall" ? `; ${a.sender} proposed ${spoken(a.intent)}` : ""}. Its receipt: ${a.left.status}, ${a.left.word}. The vault's Decision log: ${a.right.field}, ${lower(a.right.verdict.word)}: ${a.right.verdict.reason}.`,
        `Block ${field(a.fields, "BLOCK")}. Transaction ${a.tx.full}.`,
      ];
    case "recount":
      return [`The output of recount.mjs, headed ${spoken(a.label)}: ${a.lines.join("; ")}.`];
  }
}

/** The chips a page drew, as layouts.tsx chipsShown picks them. */
function chipsOf(m: BannerModel, p: AltPage): string[] {
  const d = dropped(m, p);
  const list = m.proofLine !== null && !d.proof && m.proofChip !== null ? m.chips.filter((c) => c !== m.proofChip) : m.chips;
  return d.chips34 ? list.slice(0, 2) : list;
}

/** The alt text of one page of `m`: 1,000 characters or fewer, the full hash and the required line always in it. */
export function altText(m: BannerModel, p: AltPage = WIDE): string {
  const d = dropped(m, p);
  const chips = chipsOf(m, p);
  const parts: { text: string; optional: number }[] = [
    { text: `Maat banner. Headline: "${m.headline}"`, optional: 0 },
    ...(m.promise && !d.promise ? [{ text: `Under it: "${m.promise}"`, optional: 3 }] : []),
    ...(m.checks ? [{ text: `The vault's nine checks as squares: ${m.checks.caption.map(spoken).join("; ")}.`, optional: 0 }] : []),
    ...(chips.length > 0 ? [{ text: `Chips: ${chips.join(", ")}.`, optional: 4 }] : []),
    ...artifactText(m, p).map((text) => ({ text, optional: 0 })),
    ...(qrText(m) ? [{ text: qrText(m)!, optional: 0 }] : []),
    { text: railText(m, p), optional: m.artifact.kind === "week" ? 0 : 2 },
    ...(m.proofLine && !d.proof ? [{ text: `${m.proofLine.startsWith("node ") ? "Proof line" : "Line"}: ${sentence(spoken(m.proofLine))}`, optional: 1 }] : []),
    { text: `Footer: maatonbase.xyz${m.footerPath ?? ""}. ${sentence(m.footer)}`, optional: 0 },
  ];
  let level = 0;
  for (;;) {
    const text = parts
      .filter((x) => x.optional === 0 || x.optional > level)
      .map((x) => x.text)
      .join(" ")
      .replace(/\s+/g, " ");
    if (text.length <= ALT_LIMIT) return text;
    if (++level > 4) throw new Error(`the alt text of ${m.slug} is ${text.length} characters even without its optional parts`);
  }
}
