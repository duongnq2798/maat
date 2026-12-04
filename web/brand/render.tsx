import { Resvg } from "@resvg/resvg-js";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import satori, { type SatoriOptions } from "satori";
import { ASK_INVITATION } from "../content/ask-card";
import { decisionLine, hashGroups, type DecisionPage } from "../content/decision-pages";
import { type CardPage, PAGE_CARDS, type PageCard } from "../content/page-cards";
import { REASON_LABEL } from "../content/reasons";
import { RECORD_EYEBROW, RECORD_LEAD } from "../content/record";
import { OG_IMAGE_SIZE, type OgCard } from "../lib/docs/og";
import { SITE } from "../lib/site";
import { RECORDED_SIGILS, recordedSigilSvg, sigilOf } from "../lib/sigil/record";
import { WALL_LEAD } from "../lib/sigil/wall";
import { MARK, type MarkTile, PALETTE } from "./mark";

export interface BrandFile {
  /** Relative to web/. */
  path: string;
  data: Buffer | string;
}

// From web/, where npm runs the brand script, the tests and next build. Not new URL(..., import.meta.url): next build
// bundles this file for app/og/[...slug]/route.ts, and Turbopack cannot resolve a folder named that way.
const FONT_DIR = join(process.cwd(), "node_modules/geist/dist/fonts");
/**
 * The landing preview's alt text: what it shows, with no count, so README.md's copy of it (held to it by
 * test/brand.test.ts) never goes stale when the record grows.
 */
const OG_ALT =
  `Maat: the AI agent that knows when not to trade. ${SITE.tagline} Under the headline, on a night band, the mark of every Decision recorded on Base mainnet, each drawn from its own transaction hash.`;
/** Wide enough for mark + gap + "maat". Tune by eye in Step 5 so the wordmark ends 4-8 px from the right edge. */
const LOCKUP_WIDTH = 184;

export function fonts(): SatoriOptions["fonts"] {
  const sans = (file: string) => readFileSync(join(FONT_DIR, "geist-sans", file));
  const mono = (file: string) => readFileSync(join(FONT_DIR, "geist-mono", file));
  return [
    { name: "Geist", data: sans("Geist-Regular.ttf"), weight: 400, style: "normal" },
    { name: "Geist", data: sans("Geist-Medium.ttf"), weight: 500, style: "normal" },
    { name: "Geist", data: sans("Geist-SemiBold.ttf"), weight: 600, style: "normal" },
    { name: "Geist Mono", data: mono("GeistMono-Medium.ttf"), weight: 500, style: "normal" },
    { name: "Geist Mono", data: mono("GeistMono-SemiBold.ttf"), weight: 600, style: "normal" },
  ];
}

function svgDoc(body: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="30" height="30" viewBox="0 0 30 30">${body}</svg>`;
}

function glyph(fg: string, feather: string): string {
  const o = MARK.order;
  return (
    `<path d="${MARK.beam}" fill="none" stroke="${fg}" stroke-width="${MARK.beamWidth}" stroke-linecap="round"/>` +
    `<path d="${MARK.feather}" fill="${feather}"/>` +
    `<rect x="${o.x}" y="${o.y}" width="${o.size}" height="${o.size}" rx="${o.radius}" fill="${fg}"/>`
  );
}

/** The light mark's ringed glyph scale: (13.5 - 1.5) / 13.9, the ring's outer caps 1.5 units inside the outline. */
export const LIGHT_INSET = 0.86;

/** The feather ring (MARK.ring), in the feather's colour: it belongs to the feather. */
function ring(colour: string): string {
  return `<path d="${MARK.ring.d}" fill="none" stroke="${colour}" stroke-width="${MARK.ring.width}" stroke-linecap="round"/>`;
}

/**
 * dark: the site mark, on the night tile inside its feather ring (the Night Hall, section 8). light: outlined tile for
 * white backgrounds, its feather and ring in `accent` (the site's light accent unless a caller keeps another: the
 * Receipts banners keep theirs, lib/banner/tokens.ts SIGNAL_KEPT). `tile` "ink" draws the mark before the Night Hall,
 * on the ink tile and without the ring, which the Receipts banners keep (brand/banner/parts.tsx).
 */
export function markSvg(variant: "dark" | "light" = "dark", accent: string = PALETTE.accent, tile: MarkTile = "night"): string {
  const ringed = tile === "night";
  if (variant === "dark") {
    const ground = ringed ? PALETTE.night : PALETTE.ink;
    return svgDoc(`<rect width="30" height="30" rx="${MARK.radius}" fill="${ground}"/>${ringed ? ring(PALETTE.feather) : ""}${glyph(PALETTE.paper, PALETTE.feather)}`);
  }
  const outline = `<rect x="0.75" y="0.75" width="28.5" height="28.5" rx="${MARK.radius - 0.75}" fill="${PALETTE.paper}" stroke="${PALETTE.ink}" stroke-width="1.5"/>`;
  // The outline's inner edge is 13.5 from the centre, where the ring starts, so the ringed mark is set at LIGHT_INSET
  // inside it: the ring's outer caps end 1.5 units clear of the outline.
  return svgDoc(
    ringed
      ? `${outline}<g transform="translate(15 15) scale(${LIGHT_INSET}) translate(-15 -15)">${ring(accent)}${glyph(PALETTE.ink, accent)}</g>`
      : `${outline}${glyph(PALETTE.ink, accent)}`,
  );
}

/**
 * Full-bleed night tile for the X avatar and Apple touch icon; those platforms crop or round it themselves, so the
 * ringed mark is set at 0.8 of the tile, inside the circle X crops to.
 */
export function avatarSvg(): string {
  return svgDoc(
    `<rect width="30" height="30" fill="${PALETTE.night}"/><g transform="translate(15 15) scale(0.8) translate(-15 -15)">${ring(PALETTE.feather)}${glyph(PALETTE.paper, PALETTE.feather)}</g>`,
  );
}

export const dataUri = (svg: string) => `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
export const png = (svg: string, width: number): Buffer =>
  new Resvg(svg, { fitTo: { mode: "width", value: width } }).render().asPng();

export function pngSize(buf: Buffer): { width: number; height: number } {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error("not a PNG");
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

/** A one-image .ico that embeds the PNG as is (supported by every current browser). */
export function pngToIco(pngData: Buffer, size: number): Buffer {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(1, 4);
  const entry = Buffer.alloc(16);
  entry.writeUInt8(size >= 256 ? 0 : size, 0);
  entry.writeUInt8(size >= 256 ? 0 : size, 1);
  entry.writeUInt16LE(1, 4);
  entry.writeUInt16LE(32, 6);
  entry.writeUInt32LE(pngData.length, 8);
  entry.writeUInt32LE(header.length + entry.length, 12);
  return Buffer.concat([header, entry, pngData]);
}

// ---- satori layouts (every element with more than one child needs display: flex)

export function Grid() {
  return (
    <div
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        display: "flex",
        backgroundImage: `linear-gradient(${PALETTE.grid} 1px, transparent 1px), linear-gradient(90deg, ${PALETTE.grid} 1px, transparent 1px)`,
        backgroundSize: "56px 56px",
      }}
    />
  );
}

/** The mark and the wordmark. `tile` as markSvg's: the Receipts banners pass "ink" and keep the mark before the Night Hall. */
export function Lockup({ mark, tile = "night" }: { mark: number; tile?: MarkTile }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: Math.round(mark * 0.33) }}>
      <img src={dataUri(markSvg("dark", PALETTE.accent, tile))} width={mark} height={mark} />
      <span style={{ fontSize: Math.round(mark * 0.7), fontWeight: 600, letterSpacing: "-0.03em", color: PALETTE.ink }}>
        maat
      </span>
    </div>
  );
}

/**
 * The night band of the landing's link preview and the X banner (amendment 1, section 1: night is the hall, paper is
 * the daylight): a full-width night strip, a hard night-line rule at its top, the hall's grid in night-line, and every
 * recorded Decision's mark in the night tone, numbered, from DECISION_PAGES through RECORDED_SIGILS (never a typed
 * count). Base Blue never stands on night: the marks use the accent's night tints. `height` is the band under its 1 px
 * seam (satori sizes the content box), with its content centred in it.
 */
export const OG_BAND = { height: 258, markMax: 104, gap: 14 } as const;

/** The largest mark size, up to `max`, at which `count` marks and their gaps fit `width`. */
export function bandMarkSize(count: number, width: number, max: number = OG_BAND.markMax, gap: number = OG_BAND.gap): number {
  return Math.min(max, Math.floor((width - gap * (count - 1)) / count));
}

function NightGrid() {
  return (
    <div
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        display: "flex",
        backgroundImage: `linear-gradient(${PALETTE.nightLine} 1px, transparent 1px), linear-gradient(90deg, ${PALETTE.nightLine} 1px, transparent 1px)`,
        backgroundSize: "56px 56px",
      }}
    />
  );
}

function RecordMarks({ size }: { size: number }) {
  return (
    <div style={{ display: "flex", gap: OG_BAND.gap }}>
      {RECORDED_SIGILS.map((s) => (
        <div key={s.n} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6, width: size }}>
          <img src={dataUri(recordedSigilSvg(s, "night", size))} width={size} height={size} />
          <span style={{ fontFamily: "Geist Mono", fontSize: 15, fontWeight: 500, color: PALETTE.lcd2 }}>{String(s.n)}</span>
        </div>
      ))}
    </div>
  );
}

/** The band's eyebrow: "ON THE RECORD", as the landing's band and /ledger's name it. */
const RECORD_EYEBROW_CAPS = RECORD_EYEBROW.toUpperCase();
/** The landing band's lead, its counts in words (lib/sigil/wall.ts WALL_LEAD): "Nine Decisions on Base mainnet, ...". */
export const OG_RECORD_LEAD = `${WALL_LEAD.decisions}${RECORD_LEAD.afterN}${WALL_LEAD.refused}${RECORD_LEAD.end}`;

/**
 * The landing's link preview, as the landing reads since amendment 1 (Claude's ruling under the owner's delegation of
 * 3 Dec, recorded in PR feat/night-hall-brand): white paper with the lockup, the tagline and the H1, its last words in
 * Base Blue as on the page, over the night band of the record. Paper uses only #0000FF; night only its tints.
 */
function Og() {
  const size = bandMarkSize(RECORDED_SIGILS.length, 1200 - 2 * 72);
  return (
    <div style={{ width: 1200, height: 630, display: "flex", flexDirection: "column", backgroundColor: PALETTE.paper, fontFamily: "Geist", color: PALETTE.ink }}>
      <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", flexGrow: 1, padding: "56px 72px 46px" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <Lockup mark={44} />
          <span style={{ fontFamily: "Geist Mono", fontSize: 22, fontWeight: 500, color: PALETTE.ink2 }}>{SITE.tagline}</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column", fontSize: 84, fontWeight: 600, letterSpacing: "-0.055em", lineHeight: 1 }}>
          <span>The AI agent that knows</span>
          <span style={{ color: PALETTE.accent }}>when not to trade.</span>
        </div>
      </div>
      <div
        style={{
          position: "relative",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          gap: 18,
          height: OG_BAND.height,
          flexShrink: 0,
          padding: "0 72px",
          backgroundColor: PALETTE.night,
          borderTop: `1px solid ${PALETTE.nightLine}`,
        }}
      >
        <NightGrid />
        <div style={{ position: "relative", display: "flex", alignItems: "baseline", gap: 20 }}>
          <span style={{ fontFamily: "Geist Mono", fontSize: 15, fontWeight: 600, letterSpacing: "0.12em", color: PALETTE.passLit }}>{RECORD_EYEBROW_CAPS}</span>
          <span style={{ fontSize: 17, fontWeight: 500, color: PALETTE.lcd2 }}>{OG_RECORD_LEAD}</span>
        </div>
        <div style={{ position: "relative", display: "flex" }}>
          <RecordMarks size={size} />
        </div>
      </div>
    </div>
  );
}

/** A check's result. `code`, when given, follows the text in smaller type: the onchain code after its plain label. */
function Badge({ text, code, fail }: { text: string; code?: string; fail?: boolean }) {
  return (
    <span
      style={{
        display: "flex",
        alignItems: "baseline",
        gap: 10,
        fontFamily: "Geist Mono",
        fontSize: 20,
        fontWeight: 600,
        padding: "8px 14px",
        borderRadius: 10,
        color: fail ? PALETTE.paper : PALETTE.accent,
        backgroundColor: fail ? PALETTE.refuse : PALETTE.accentTint,
      }}
    >
      <span>{text}</span>
      {code === undefined ? null : <span style={{ fontSize: 14, fontWeight: 500 }}>{code}</span>}
    </span>
  );
}

/**
 * A docs page's link preview (lib/docs/og.ts): the lockup and "Docs", then the page's section, its title and its status
 * label, or the docs home's description, inside the same 64 x 72 px margins as the landing's image. Boxes do not shrink,
 * so a title too long to fit pushes the label past the bottom margin, where test/docs-og.test.ts sees it, instead of
 * overflowing a squeezed box.
 */
function DocsOg({ card }: { card: OgCard }) {
  const status = "status" in card ? card.status : undefined;
  return (
    <div
      style={{
        width: OG_IMAGE_SIZE.width,
        height: OG_IMAGE_SIZE.height,
        display: "flex",
        position: "relative",
        backgroundColor: PALETTE.paper,
        fontFamily: "Geist",
        color: PALETTE.ink,
      }}
    >
      <Grid />
      <div
        style={{
          position: "relative",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          // Grows to the whole image: a width or height here would not include the padding.
          flexGrow: 1,
          padding: "64px 72px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 16, flexShrink: 0 }}>
          <Lockup mark={44} />
          <span style={{ fontSize: 31, fontWeight: 500, letterSpacing: "-0.03em", color: PALETTE.ink2 }}>Docs</span>
        </div>
        {"description" in card ? (
          <span style={{ fontSize: 52, fontWeight: 600, letterSpacing: "-0.035em", lineHeight: 1.15, flexShrink: 0 }}>
            {card.description}
          </span>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 20, flexShrink: 0 }}>
            {card.section === undefined ? null : (
              <span style={{ fontFamily: "Geist Mono", fontSize: 26, fontWeight: 500, color: PALETTE.accent }}>{card.section}</span>
            )}
            <span style={{ fontSize: 72, fontWeight: 600, letterSpacing: "-0.04em", lineHeight: 1.05 }}>{card.title}</span>
          </div>
        )}
        {/* A fixed height, so the title sits at the same place on a page with no label. */}
        <div style={{ display: "flex", alignItems: "center", height: 56, flexShrink: 0 }}>
          {status === undefined ? null : (
            <span
              style={{
                fontSize: 24,
                fontWeight: 500,
                padding: "8px 18px",
                borderRadius: 24,
                border: `1px solid ${PALETTE.line}`,
                backgroundColor: PALETTE.lineSoft,
              }}
            >
              {status}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * /ask's link preview (content/ask-card.ts): the lockup, the invitation line with its second sentence in the accent, the
 * mechanism line, and the mark at rest beside them, inside the landing image's 64 x 72 px margins. It shows no verdict
 * and no figure, so it claims no weighing.
 */
function AskOg() {
  const [lure, lastWord] = ASK_INVITATION.split(/(?<=\.) /);
  return (
    <div
      style={{
        width: OG_IMAGE_SIZE.width,
        height: OG_IMAGE_SIZE.height,
        display: "flex",
        position: "relative",
        backgroundColor: PALETTE.paper,
        fontFamily: "Geist",
        color: PALETTE.ink,
      }}
    >
      <Grid />
      <div
        style={{
          position: "relative",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px 72px",
          width: 840,
        }}
      >
        <Lockup mark={44} />
        <div style={{ display: "flex", flexDirection: "column", gap: 14, fontSize: 62, fontWeight: 600, letterSpacing: "-0.045em", lineHeight: 1.04 }}>
          <span>{lure}</span>
          <span style={{ color: PALETTE.accent }}>{lastWord}</span>
        </div>
        <span style={{ fontFamily: "Geist Mono", fontSize: 22, fontWeight: 500, color: PALETTE.ink2 }}>Claude proposes. The vault decides.</span>
      </div>
      <div style={{ position: "absolute", right: 72, top: 205, display: "flex" }}>
        <img src={dataUri(markSvg("dark"))} width={220} height={220} />
      </div>
    </div>
  );
}

/**
 * The link preview of /now, /ledger, /gap-index or /proof (content/page-cards.ts), laid out as /ask's: the lockup with
 * the page's h1 beside it, as a docs card names "Docs", the line from the page's lead with its second part in the
 * accent, the tagline, and the mark at rest beside them, inside the landing image's 64 x 72 px margins. The longer a
 * line, the smaller its type, so every line fits its column. It shows no verdict and no figure, so it claims no weighing.
 */
function PageOg({ card }: { card: PageCard }) {
  const length = card.line.join(" ").length;
  const size = length <= 90 ? 58 : length <= 125 ? 50 : 44;
  return (
    <div
      style={{
        width: OG_IMAGE_SIZE.width,
        height: OG_IMAGE_SIZE.height,
        display: "flex",
        position: "relative",
        backgroundColor: PALETTE.paper,
        fontFamily: "Geist",
        color: PALETTE.ink,
      }}
    >
      <Grid />
      <div
        style={{
          position: "relative",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px 72px",
          // The content box: the line ends 76 px left of the mark (satori adds the padding to this width).
          width: 760,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <Lockup mark={44} />
          <span style={{ fontSize: 31, fontWeight: 500, letterSpacing: "-0.03em", color: PALETTE.ink2 }}>{card.heading}</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 14, fontSize: size, fontWeight: 600, letterSpacing: "-0.04em", lineHeight: 1.08 }}>
          <span>{card.line[0]}</span>
          <span style={{ color: PALETTE.accent }}>{card.line[1]}</span>
        </div>
        <span style={{ fontFamily: "Geist Mono", fontSize: 22, fontWeight: 500, color: PALETTE.ink2 }}>{SITE.tagline}</span>
      </div>
      <div style={{ position: "absolute", right: 72, top: 205, display: "flex" }}>
        <img src={dataUri(markSvg("dark"))} width={220} height={220} />
      </div>
    </div>
  );
}

/**
 * Where a Decision's card draws its mark (the Night Hall, section 8): 220 px in the box x 908-1128 at the top right,
 * level with the lockup's row, beside the heading and the badge. The badge and the Decision's line keep to the 804 px
 * column left of it (72 + 804 = 876, 32 px clear of the mark); the rows under the mark's bottom edge use the full width.
 */
const DECISION_OG_MARK = { left: 908, top: 56, size: 220 } as const;
const DECISION_OG_COLUMN = 804;

/**
 * The link preview of a recorded Decision's page, /ledger/<n> (content/decision-pages.ts), in the look of the page cards:
 * the lockup and "Recorded Decision n", the verdict with its reason code, the Decision, Claude's sentence where the
 * calldata carries one (or, for a probe, its note and that it is a fixed-time check, not a Claude proposal; for a compute
 * bill, its note and that the agent's code wrote it, a cost, never income), then its
 * sender label, block and time, and its whole transaction hash in groups of four. Every value is the committed
 * record's, which never changes, and the card says it is recorded. The verdict is said once, by the badge. Its mark,
 * drawn from its transaction hash, stands at the top right (DECISION_OG_MARK).
 */
function DecisionOg({ page }: { page: DecisionPage }) {
  const { row, log, claude } = page;
  return (
    <div
      style={{
        width: OG_IMAGE_SIZE.width,
        height: OG_IMAGE_SIZE.height,
        display: "flex",
        position: "relative",
        backgroundColor: PALETTE.paper,
        fontFamily: "Geist",
        color: PALETTE.ink,
      }}
    >
      <Grid />
      <div style={{ position: "relative", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "56px 72px", width: 1056 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <Lockup mark={44} />
          <span style={{ fontSize: 31, fontWeight: 500, letterSpacing: "-0.03em", color: PALETTE.ink2 }}>{`Recorded Decision ${page.n}`}</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <div style={{ display: "flex", maxWidth: DECISION_OG_COLUMN }}>
            {row.allowed ? <Badge text={page.bill !== null ? "PAID" : "ALLOWED"} /> : <Badge text={`REFUSED · ${REASON_LABEL[row.reason]}`} code={row.reason} fail />}
          </div>
          <span style={{ maxWidth: DECISION_OG_COLUMN, fontSize: 60, fontWeight: 600, letterSpacing: "-0.04em", lineHeight: 1.05 }}>{decisionLine(page)}</span>
          {claude ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 8, borderLeft: `3px solid ${PALETTE.line}`, paddingLeft: 18 }}>
              <span style={{ fontFamily: "Geist Mono", fontSize: 16, fontWeight: 500, color: PALETTE.ink2 }}>{`Claude's reason, in the calldata · ${claude.model}`}</span>
              <span style={{ fontSize: 24, lineHeight: 1.35, color: PALETTE.ink }}>{claude.text}</span>
            </div>
          ) : page.probe ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 8, borderLeft: `3px solid ${PALETTE.line}`, paddingLeft: 18 }}>
              <span style={{ fontFamily: "Geist Mono", fontSize: 16, fontWeight: 500, color: PALETTE.ink2 }}>
                A probe: a fixed-time check the owner scheduled, not a Claude proposal
              </span>
              <span style={{ fontFamily: "Geist Mono", fontSize: 20, lineHeight: 1.4, color: PALETTE.ink }}>{page.probe}</span>
            </div>
          ) : page.bill ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 8, borderLeft: `3px solid ${PALETTE.line}`, paddingLeft: 18 }}>
              <span style={{ fontFamily: "Geist Mono", fontSize: 16, fontWeight: 500, color: PALETTE.ink2 }}>
                The agent&apos;s compute bill, a note its code wrote: a cost, not income
              </span>
              <span style={{ fontFamily: "Geist Mono", fontSize: 20, lineHeight: 1.4, color: PALETTE.ink }}>{page.bill}</span>
            </div>
          ) : null}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 8, fontFamily: "Geist Mono", fontSize: 19, fontWeight: 500, color: PALETTE.ink2 }}>
          <span>{`Sender: ${page.sender} · Block ${Number(log.blockNumber).toLocaleString("en-US")} · ${row.timeLabel} ET`}</span>
          <span>{`0x ${hashGroups(log.transactionHash).join(" ")}`}</span>
          <span style={{ color: PALETTE.accent }}>Recorded from Base mainnet · check it on Basescan</span>
        </div>
      </div>
      {/* The Decision's own mark (the Night Hall, section 8), drawn from its transaction hash in the card's paper tone. */}
      <div style={{ position: "absolute", left: DECISION_OG_MARK.left, top: DECISION_OG_MARK.top, display: "flex" }}>
        <img src={dataUri(recordedSigilSvg(sigilOf(page), "paper", DECISION_OG_MARK.size))} width={DECISION_OG_MARK.size} height={DECISION_OG_MARK.size} />
      </div>
    </div>
  );
}

/** Where the X banner's content starts: right of x = 560, so the avatar never covers it. */
export const BANNER_LEFT = 560;

/**
 * The X header, as the landing's link preview: paper over the night band of the record. Everything sits right of
 * BANNER_LEFT and 96 px clear of the right edge: the tagline and the H1 on paper, the marks on night.
 */
function Banner() {
  const width = 1500 - BANNER_LEFT - 96;
  const size = bandMarkSize(RECORDED_SIGILS.length, width, 88, 12);
  return (
    <div style={{ width: 1500, height: 500, display: "flex", flexDirection: "column", backgroundColor: PALETTE.paper, fontFamily: "Geist", color: PALETTE.ink }}>
      <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", gap: 18, flexGrow: 1, paddingLeft: BANNER_LEFT, paddingRight: 96 }}>
        <span style={{ fontSize: 68, fontWeight: 600, letterSpacing: "-0.05em", lineHeight: 1 }}>{SITE.tagline}</span>
        <div style={{ display: "flex", gap: 8, fontSize: 30, fontWeight: 600, letterSpacing: "-0.03em" }}>
          <span>The AI agent that knows</span>
          <span style={{ color: PALETTE.accent }}>when not to trade.</span>
        </div>
      </div>
      <div
        style={{
          position: "relative",
          display: "flex",
          alignItems: "center",
          height: 196,
          flexShrink: 0,
          paddingLeft: BANNER_LEFT,
          backgroundColor: PALETTE.night,
          borderTop: `1px solid ${PALETTE.nightLine}`,
        }}
      >
        <NightGrid />
        <div style={{ position: "relative", display: "flex", gap: 12 }}>
          {RECORDED_SIGILS.map((s) => (
            <img key={s.n} src={dataUri(recordedSigilSvg(s, "night", size))} width={size} height={size} />
          ))}
        </div>
      </div>
    </div>
  );
}

/** The landing's link preview (brand/out/og.png, app/opengraph-image.png) as SVG. `onNodeDetected` gets the box of every element, so a test can see what it shows. */
export function ogSvg(onNodeDetected?: SatoriOptions["onNodeDetected"], f: SatoriOptions["fonts"] = fonts()): Promise<string> {
  return satori(<Og />, { width: 1200, height: 630, fonts: f, onNodeDetected });
}

/** /ask's link preview as SVG, with the same `onNodeDetected` as ogSvg. */
export function askOgSvg(onNodeDetected?: SatoriOptions["onNodeDetected"], f: SatoriOptions["fonts"] = fonts()): Promise<string> {
  return satori(<AskOg />, { ...OG_IMAGE_SIZE, fonts: f, onNodeDetected });
}

/** /ask's link preview as a PNG, drawn when the site is built (app/og/ask.png/route.ts). Never written to brand/out. */
export async function renderAskOg(): Promise<Buffer> {
  return png(await askOgSvg(), OG_IMAGE_SIZE.width);
}

/** The link preview of /now, /ledger, /gap-index or /proof as SVG, with the same `onNodeDetected` as ogSvg. */
export function pageOgSvg(page: CardPage, onNodeDetected?: SatoriOptions["onNodeDetected"], f: SatoriOptions["fonts"] = fonts()): Promise<string> {
  return satori(<PageOg card={PAGE_CARDS[page]} />, { ...OG_IMAGE_SIZE, fonts: f, onNodeDetected });
}

/** A page's link preview as a PNG, drawn when the site is built (app/og/<page>.png/route.ts). Never written to brand/out. */
export async function renderPageOg(page: CardPage): Promise<Buffer> {
  return png(await pageOgSvg(page), OG_IMAGE_SIZE.width);
}

/** A recorded Decision's link preview as SVG, with the same `onNodeDetected` as ogSvg. */
export function decisionOgSvg(page: DecisionPage, onNodeDetected?: SatoriOptions["onNodeDetected"], f: SatoriOptions["fonts"] = fonts()): Promise<string> {
  return satori(<DecisionOg page={page} />, { ...OG_IMAGE_SIZE, fonts: f, onNodeDetected });
}

/** A recorded Decision's link preview as a PNG, drawn when the site is built (app/og/ledger/[n]/route.ts). Never written to brand/out. */
export async function renderDecisionOg(page: DecisionPage): Promise<Buffer> {
  return png(await decisionOgSvg(page), OG_IMAGE_SIZE.width);
}

/** The X header (brand/out/x-banner.png) as SVG, with the same `onNodeDetected` as ogSvg. */
export function xBannerSvg(onNodeDetected?: SatoriOptions["onNodeDetected"], f: SatoriOptions["fonts"] = fonts()): Promise<string> {
  return satori(<Banner />, { width: 1500, height: 500, fonts: f, onNodeDetected });
}

export async function renderBrand(): Promise<BrandFile[]> {
  const f = fonts();
  const lockup = await satori(<Lockup mark={60} />, { width: LOCKUP_WIDTH, height: 60, fonts: f });
  const og = png(await ogSvg(undefined, f), 1200);
  const banner = png(await xBannerSvg(undefined, f), 1500);
  const favicon = png(markSvg("dark"), 32);
  const icon = png(markSvg("dark"), 512);
  const apple = png(avatarSvg(), 180);
  const avatar = png(avatarSvg(), 400);

  return [
    { path: "brand/src/mark.svg", data: markSvg("dark") },
    { path: "brand/src/mark-light.svg", data: markSvg("light") },
    { path: "brand/src/lockup.svg", data: lockup },
    { path: "brand/out/favicon-32.png", data: favicon },
    { path: "brand/out/icon-512.png", data: icon },
    { path: "brand/out/apple-icon-180.png", data: apple },
    { path: "brand/out/og.png", data: og },
    { path: "brand/out/x-avatar.png", data: avatar },
    { path: "brand/out/x-banner.png", data: banner },
    { path: "app/icon.png", data: icon },
    { path: "app/apple-icon.png", data: apple },
    { path: "app/favicon.ico", data: pngToIco(favicon, 32) },
    { path: "app/opengraph-image.png", data: og },
    { path: "app/opengraph-image.alt.txt", data: OG_ALT },
  ];
}

// Read once per process: the build draws one image per docs page, and satori keeps each parsed font by its data, so the
// same buffers are parsed once.
let docsOgFonts: SatoriOptions["fonts"] | undefined;

/** The SVG of a docs page's link preview. `onNodeDetected` gets the box of every element, so a test can see what fits. */
export function docsOgSvg(card: OgCard, onNodeDetected?: SatoriOptions["onNodeDetected"]): Promise<string> {
  docsOgFonts ??= fonts();
  return satori(<DocsOg card={card} />, { ...OG_IMAGE_SIZE, fonts: docsOgFonts, onNodeDetected });
}

/** A docs page's link preview as a PNG, drawn when the site is built (app/og/[...slug]/route.ts). */
export async function renderDocsOg(card: OgCard): Promise<Buffer> {
  return png(await docsOgSvg(card), OG_IMAGE_SIZE.width);
}
