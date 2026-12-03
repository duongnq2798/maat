import type { ReactNode } from "react";
import { dropsOf as modelDrops, type Artifact, type BannerModel, type FieldRow, type HexLines, type Verdict } from "../../lib/banner/model";
import { capsWidth, heroSquare, labelBox, railDrawing } from "../../lib/banner/rail";
import { CONTENT, FOOTER_CLEARANCE, SIGNAL, type CanvasName } from "../../lib/banner/tokens";
import { DOMAIN, LABEL } from "../../lib/banner/copy";
import {
  At,
  BalanceGlyph,
  CheckRuler,
  Chips,
  Field,
  Footer,
  Frame,
  Hex,
  hexType,
  label,
  labelColumn,
  Paper,
  PAPER_BORDER,
  Perforation,
  Qr,
  QR_FRAME,
  QrFramed,
  qrSize,
  Rail,
  tier,
  type,
  type Theme,
} from "./parts";

// The banner layouts (design.md 2 and 3). Every wide page has the rail across the top, the claim at left with the
// footer under it, and the artifact at right, bottom-aligned; the tall page stacks the same parts. Four families:
//   receipt    (B2, B3, B7): a 616 px claim column and a 760 px paper;
//   wide paper (B4, B5):     a 560 (B4) or 520 (B5) px claim column and an 816 or 856 px paper, for the densest
//                            artifacts (B4's proof line needs the wider column, B5's reply the wider paper);
//   data       (B6):         the QR outside the paper at top right, beside a shorter rail;
//   week       (B1):         the claim and the QR above a full-width week chart.
// `fit.drop` is how far down the drop order (design.md 2.8) the page has gone: 1 the rationale, 2 gas (the other way
// round for a banner that keeps its rationale), 3 the proof line, 4 chips 3-4, 5 the promise. `fit.big` sets the
// headline one size up where the page has the room for it. brand/banner/render.tsx checks every page it draws.

export interface Fit {
  drop: number;
  big?: boolean;
}

export type Page = "wide" | "tall" | "header";

/** The footer's height: the lockup at 40, a 12 px gap, the required line. */
const FOOTER_H = 40 + 12 + 32;
const BODY_GAP = 32;
/** The tall page's fixed gap between the claim and the artifact; the page's slack goes above and below them. */
const TALL_GAP = 32;
/** The headline one size up: the H80 tier at 1600, its 1080 match. */
const BIG = { wide: 80, tall: 72, header: 80 } as const;

/** The claim column and the paper of a wide page: each pair spans the 1424 px body with a 48 px gutter. */
const splitOf = (m: BannerModel) =>
  m.artifact.kind === "brief"
    ? { claim: 520, paper: 856 }
    : m.artifact.kind === "stamp"
      ? { claim: 560, paper: 816 }
      : // B7: the reason and its code share one row in the log's half, under the ink band (visual review).
        m.artifact.kind === "split"
        ? { claim: 596, paper: 780 }
        : { claim: 616, paper: 760 };

function railHeight(m: BannerModel, canvas: CanvasName, width: number, theme: Theme) {
  return railDrawing(m.rail, width, tier(canvas, "L").size, theme.rail).height;
}

/** When the gas row and the rationale drop: a banner that keeps its rationale drops gas first. */
const dropsOf = (m: BannerModel, fit: Fit) => modelDrops(m.keepRationale, fit.drop);

// ---- the claim

/**
 * A word joiner after each inner hyphen: satori would break "re-/checks" there, and Geist has no non-breaking hyphen.
 * It draws nothing; test/banner-render.test.ts strips it before it compares a drawn text with the model.
 */
export const WORD_JOINER = "\u2060";
export const keepHyphens = (s: string) => s.replace(/(\S)-(?=\S)/g, `$1-${WORD_JOINER}`);
/** The sentences of a text: a new one starts after ".", "?" or "!" and a space ("Node.js" stays whole). */
export const sentencesOf = (s: string) => s.split(/(?<=[.?!])\s+/);
/** A grouped number ("64,196,128") is never set with negative tracking: its commas would touch the digits. */
const HAS_GROUPED = /\d,\d/;

/**
 * A line of prose: each sentence a balanced block, the blocks side by side when they fit on one line and stacked when
 * they do not, so a line never ends on the first word of the next sentence ("proposed. The").
 */
function Prose({ text, style, box = {} }: { text: string; style: Record<string, unknown> & { fontSize: number }; box?: Record<string, unknown> }) {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", columnGap: Math.round(style.fontSize * 0.26), flexShrink: 0, ...box }}>
      {sentencesOf(text).map((s, i) => (
        <span key={i} style={{ ...style, ...(HAS_GROUPED.test(s) ? { letterSpacing: "0em" } : {}), flexShrink: 1, maxWidth: "100%", textWrap: "balance" }}>
          {keepHyphens(s)}
        </span>
      ))}
    </div>
  );
}

function Headline({ m, canvas, theme, fit }: { m: BannerModel; canvas: CanvasName; theme: Theme; fit: Fit }) {
  return <Prose text={m.headline} style={type(canvas, "H", theme.text, fit.big ? { fontSize: BIG[canvas] } : {})} />;
}

/**
 * The chips a page shows: chips 3-4 go at drop 4, and a chip that only repeats the proof line (B4's CHECK-TIMESTAMP
 * PASS) stands aside while the proof line itself is drawn, which every page does below drop 3.
 */
export function chipsShown(m: BannerModel, fit: Fit): string[] {
  const proof = m.proofLine !== null && !dropsOf(m, fit).proof;
  const list = proof && m.proofChip !== null ? m.chips.filter((c) => c !== m.proofChip) : m.chips;
  return dropsOf(m, fit).chips34 ? list.slice(0, 2) : list;
}

/** The chips, or the nine-check ruler drawn in their place. */
function ChipsOrChecks({ m, canvas, theme, fit }: { m: BannerModel; canvas: CanvasName; theme: Theme; fit: Fit }) {
  if (m.checks) return <CheckRuler marks={m.checks.marks} caption={m.checks.caption} canvas={canvas} theme={theme} inline={canvas === "tall"} />;
  if (m.chips.length === 0) return null;
  return <Chips chips={chipsShown(m, fit)} canvas={canvas} theme={theme} />;
}

/** The headline, promise, chips (or checks) and proof line, as many as the fit keeps. */
function Claim({ m, canvas, theme, fit, width, proof = true }: { m: BannerModel; canvas: CanvasName; theme: Theme; fit: Fit; width: number; proof?: boolean }) {
  const tall = canvas === "tall";
  const marks = m.checks !== null || m.chips.length > 0;
  return (
    <div key="claim" style={{ display: "flex", flexDirection: "column", width, flexShrink: 0 }}>
      <Headline m={m} canvas={canvas} theme={theme} fit={fit} />
      {m.promise && !dropsOf(m, fit).promise ? <Prose text={m.promise} style={type(canvas, "P", theme.text2)} box={{ marginTop: tall ? 16 : 20 }} /> : null}
      {marks ? (
        <div style={{ display: "flex", flexDirection: "column", marginTop: tall ? 24 : 28 }}>
          <ChipsOrChecks m={m} canvas={canvas} theme={theme} fit={fit} />
        </div>
      ) : null}
      {proof && m.proofLine && !dropsOf(m, fit).proof ? <ProofLine text={m.proofLine} canvas={canvas} color={theme.proof} width={width} style={{ marginTop: 24 }} /> : null}
    </div>
  );
}

/** A proof line that is a captured command run, as opposed to a model line. */
export const isCommand = (text: string) => text.startsWith("node ");

/**
 * The proof line: a command and its captured result, in mono. It breaks only between the command's words, an option
 * kept with its value, so no line starts with half a flag; the result after the arrow is never split.
 */
function ProofLine({ text, canvas, color, width, style = {} }: { text: string; canvas: CanvasName; color: string; width: number; style?: Record<string, unknown> }) {
  // A model line (B1's mechanism) is a sentence, not a command: it is set in Geist, since mono is for code and data.
  if (!isCommand(text)) return <Prose text={text} style={type(canvas, "P", color, { fontWeight: 600, letterSpacing: "-0.025em" })} box={style} />;
  const perLine = Math.floor(width / (tier(canvas, "D").size * 0.6));
  const arrow = text.indexOf(" → ");
  const command = arrow < 0 ? text : text.slice(0, arrow);
  const words: string[] = [];
  for (const w of command.split(" ")) {
    if (words.length > 0 && words.at(-1)!.startsWith("--") && !words.at(-1)!.includes(" ")) words[words.length - 1] += ` ${w}`;
    else words.push(w);
  }
  if (arrow >= 0) words.push(text.slice(arrow + 1));
  const lines: string[] = [];
  for (const w of words) {
    if (lines.length > 0 && `${lines.at(-1)} ${w}`.length <= perLine) lines[lines.length - 1] += ` ${w}`;
    else lines.push(w);
  }
  return (
    <div style={{ display: "flex", flexDirection: "column", flexShrink: 0, ...style }}>
      {lines.map((l) => (
        <span key={l} style={{ ...type(canvas, "D", color), whiteSpace: "nowrap" }}>
          {l}
        </span>
      ))}
    </div>
  );
}

// ---- receipt parts

/** The rows a page draws: gas goes when the fit drops it, a tall-only row on the tall page only. */
const rowsShown = (rows: readonly FieldRow[], canvas: CanvasName, dropGas: boolean) => rows.filter((r) => !(r.optional && dropGas) && !(r.tallOnly && canvas !== "tall"));

function FieldRows({ rows, canvas, labelW }: { rows: readonly FieldRow[]; canvas: CanvasName; labelW: number }) {
  return (
    <>
      {rows.map((r) => (
        <Field key={r.label} name={r.label} canvas={canvas} labelW={labelW}>
          <span style={{ ...type(canvas, "D", SIGNAL.ink), whiteSpace: "nowrap" }}>{r.value}</span>
        </Field>
      ))}
    </>
  );
}

/**
 * The bottom of a receipt: the fields, the full hash and the scan caption at left, the QR at right, its quiet zone
 * over the paper's padding so its modules line up with the text, 4 px clear of the frame.
 */
function ProofBlock({ qr, caption, canvas, pad, rows, tx }: { qr: string; caption: string; canvas: CanvasName; pad: number; rows: readonly FieldRow[]; tx: HexLines }) {
  const inset = pad - 4;
  const labelW = labelColumn(canvas, [...rows.map((r) => r.label), LABEL.tx]);
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexShrink: 0 }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 6, minHeight: qrSize(qr) - inset, paddingTop: 24 - inset, flexShrink: 0 }}>
        <FieldRows rows={rows} canvas={canvas} labelW={labelW} />
        <Field name={LABEL.tx} canvas={canvas} labelW={labelW}>
          <Hex hex={tx} canvas={canvas} />
        </Field>
        <span style={{ ...label(canvas, SIGNAL.ink2), marginTop: "auto", paddingTop: 4 }}>{caption}</span>
      </div>
      <div style={{ display: "flex", marginRight: -inset, marginBottom: -inset, marginLeft: 8, flexShrink: 0 }}>
        <Qr payload={qr} />
      </div>
    </div>
  );
}

function VerdictRow({ verdict, canvas, glyph = 120 }: { verdict: Verdict; canvas: CanvasName; glyph?: number }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 24, flexShrink: 0 }}>
      <BalanceGlyph verdict={verdict} size={glyph} />
      <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
        <span style={type(canvas, "T1", verdict.tone === "refuse" ? SIGNAL.refuse : SIGNAL.accent)}>{verdict.word}</span>
        <span style={type(canvas, "D", SIGNAL.ink)}>{verdict.reason}</span>
      </div>
    </div>
  );
}

const SenderChip = ({ text, canvas }: { text: string; canvas: CanvasName }) => (
  <span style={{ ...label(canvas, SIGNAL.ink), padding: "0 12px", border: `1.5px solid ${SIGNAL.lineStrong}`, borderRadius: 8 }}>{text}</span>
);

function Row({ children, gap = 16, align = "center", style = {} }: { children: ReactNode; gap?: number; align?: string; style?: Record<string, unknown> }) {
  return <div style={{ display: "flex", justifyContent: "space-between", alignItems: align, gap, flexShrink: 0, ...style }}>{children}</div>;
}

/** What was proposed, and the sender's chip. */
const IntentRow = ({ intent, sender, canvas, style = {} }: { intent: string; sender: string; canvas: CanvasName; style?: Record<string, unknown> }) => (
  <Row style={style}>
    <span style={type(canvas, "D", SIGNAL.ink)}>{intent}</span>
    <SenderChip text={sender.toUpperCase()} canvas={canvas} />
  </Row>
);

// ---- the artifacts

type Of<K extends Artifact["kind"]> = Extract<Artifact, { kind: K }>;
interface ArtifactProps<K extends Artifact["kind"]> {
  m: BannerModel;
  a: Of<K>;
  canvas: CanvasName;
  width: number;
  fit: Fit;
  theme: Theme;
}

const Perf = ({ pad, theme, width, canvas, top = 8 }: { pad: number; theme: Theme; width: number; canvas: CanvasName; top?: number }) => (
  <div style={{ display: "flex", marginTop: top }}>
    <Perforation pad={pad} ground={theme.ground} width={width} canvas={canvas} />
  </div>
);

function Receipt({ m, a, canvas, width, fit, theme }: ArtifactProps<"receipt">) {
  const pad = 24;
  const drops = dropsOf(m, fit);
  return (
    <Paper canvas={canvas} band={a.label} pad={pad} style={{ width }}>
      <IntentRow intent={a.intent} sender={a.sender} canvas={canvas} />
      <div style={{ display: "flex", marginTop: 14 }}>
        <VerdictRow verdict={a.verdict} canvas={canvas} />
      </div>
      {a.rationale && canvas === "tall" && !drops.rationale ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 14 }}>
          <span style={label(canvas, SIGNAL.ink2)}>{a.rationale.label}</span>
          <span style={type(canvas, "D", SIGNAL.ink, { lineHeight: 1.3 })}>{a.rationale.text}</span>
        </div>
      ) : null}
      <Perf pad={pad} theme={theme} width={width} canvas={canvas} />
      <ProofBlock qr={m.qr!.payload} caption={m.qr!.caption} canvas={canvas} pad={pad} rows={rowsShown(a.fields, canvas, drops.gas)} tx={a.tx} />
    </Paper>
  );
}

function Terminal({ m, a, canvas, width }: ArtifactProps<"terminal">) {
  // "pre" keeps the command's continuation indent; the lines are the run's own, trimmed after each check name.
  const tall = canvas === "tall";
  const mono = { ...hexType(canvas, SIGNAL.paper), lineHeight: tall ? 1.16 : 1.1, whiteSpace: "pre" as const };
  const pad = 24;
  const inset = pad - 4;
  // The QR's quiet zone stops 4 px under the strip's band, never over it (visual review).
  const qrTop = Math.round(pad * 0.75) - 4;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: tall ? 12 : 8, width }}>
      {/* Keyed as a paper: the layout rules keep it clear of the rail and its texts inside it. */}
      <div key="paper" style={{ display: "flex", flexDirection: "column", backgroundColor: SIGNAL.ink, borderRadius: 10, padding: `${tall ? 16 : 12}px ${pad}px` }}>
        {a.command.map((c) => (
          <span key={c} style={mono}>
            {c}
          </span>
        ))}
        {/* The intent line, where the terminal is wide enough to print it whole (the tall page). */}
        {a.intent.length * mono.fontSize * 0.6 <= width - 2 * pad ? (
          <span key="intent" style={{ ...mono, color: SIGNAL.ink3, marginTop: 8 }}>
            {a.intent}
          </span>
        ) : null}
        <Row align="stretch" style={{ marginTop: 8 }}>
          <div style={{ display: "flex", flexDirection: "column" }}>
            {a.lines.map((l) => (
              <span key={l} style={{ ...mono, color: l.startsWith("PASS") ? SIGNAL.paper : SIGNAL.ink3 }}>
                {l}
              </span>
            ))}
          </div>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", justifyContent: "space-between" }}>
            <span style={{ ...label(canvas, SIGNAL.ink3), border: `1.5px solid ${SIGNAL.ink2}`, borderRadius: 8, padding: "0 10px" }}>{a.trimmed}</span>
            <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end" }}>
              <span style={type(canvas, "T1", SIGNAL.paper)}>{a.hero}</span>
              <span style={{ ...type(canvas, "D", SIGNAL.ink3), marginTop: 2 }}>{a.exit}</span>
            </div>
          </div>
        </Row>
      </div>
      <Paper canvas={canvas} band={a.band} pad={pad} style={{ width }}>
        {/* No row gap: the QR's own 8 px margin is the gap, so the row never pushes the QR over the paper's frame. */}
        <Row align="flex-end" gap={0}>
          <div style={{ display: "flex", flexDirection: "column", gap: 6, minHeight: qrSize(m.qr!.payload) - 2 * inset, flexShrink: 0 }}>
            <span style={type(canvas, "P", a.strip.verdict.tone === "refuse" ? SIGNAL.refuse : SIGNAL.accent, { fontWeight: 600, lineHeight: 1.1 })}>{a.strip.verdict.word}</span>
            <span style={{ ...hexType(canvas, SIGNAL.ink), whiteSpace: "nowrap", marginBottom: 6 }}>{a.strip.verdict.reason}</span>
            <Field name={LABEL.tx} canvas={canvas} labelW={labelColumn(canvas, [LABEL.tx])}>
              <Hex hex={a.strip.tx} canvas={canvas} />
            </Field>
            <span style={{ ...label(canvas, SIGNAL.ink2), marginTop: "auto" }}>{m.qr!.caption}</span>
          </div>
          <div style={{ display: "flex", margin: `${-qrTop}px ${-inset}px ${-inset}px 8px`, flexShrink: 0 }}>
            <Qr payload={m.qr!.payload} />
          </div>
        </Row>
      </Paper>
    </div>
  );
}

function Brief({ m, a, canvas, width, fit, theme }: ArtifactProps<"brief">) {
  const pad = 24;
  const tall = canvas === "tall";
  return (
    <Paper canvas={canvas} band={a.header} bandRight={a.brief.clipped ? LABEL.clipped : undefined} pad={pad} style={{ width }}>
      {/* The brief at left as it was sent, the hero word at right: the question, then the answer. */}
      <Row align="flex-end" gap={24}>
        <span style={{ ...type(canvas, "D", SIGNAL.ink), flexShrink: 1 }}>{a.brief.text}</span>
        <span style={type(canvas, "T1", SIGNAL.accent)}>{a.hero}</span>
      </Row>
      <span style={{ ...label(canvas, SIGNAL.ink2), marginTop: tall ? 10 : 4 }}>{a.reply.label}</span>
      <span style={{ ...type(canvas, "P", SIGNAL.ink, { fontSize: 26, lineHeight: 1.22 }), marginTop: tall ? 4 : 2 }}>{a.reply.text}</span>
      <Perf pad={pad} theme={theme} width={width} canvas={canvas} top={tall ? 8 : 0} />
      <ProofBlock qr={m.qr!.payload} caption={m.qr!.caption} canvas={canvas} pad={pad} rows={rowsShown(a.fields, canvas, dropsOf(m, fit).gas)} tx={a.tx} />
    </Paper>
  );
}

/** Four-group lines joined in pairs: a wide row holds eight groups and keeps the grid. */
const pairs = (hex: HexLines): HexLines => ({
  ...hex,
  lines: hex.lines.reduce<string[]>((out, l, i) => (i % 2 === 0 ? [...out, l] : [...out.slice(0, -1), `${out.at(-1)} ${l}`]), []),
});

function Stamp({ m, a, canvas, width, fit }: ArtifactProps<"stamp">) {
  const pad = 24;
  const inset = pad - 4;
  const labelW = labelColumn(canvas, [LABEL.file, LABEL.commit, LABEL.sha256, LABEL.tx, ...a.side.map((r) => r.label)]);
  return (
    <Paper canvas={canvas} band={a.band} pad={pad} style={{ width }}>
      <Row align="flex-start">
        <div style={{ display: "flex", flexDirection: "column", gap: 8, minHeight: qrSize(m.qr!.payload) - inset - 8 }}>
          <span style={type(canvas, "T1", SIGNAL.accent)}>{a.hero}</span>
          <span style={{ ...type(canvas, "F", SIGNAL.ink2), marginBottom: 6 }}>{a.by}</span>
          <FieldRows rows={rowsShown(a.side, canvas, dropsOf(m, fit).gas)} canvas={canvas} labelW={labelW} />
          <span style={{ ...label(canvas, SIGNAL.ink2), marginTop: "auto" }}>{m.qr!.caption}</span>
        </div>
        <div style={{ display: "flex", margin: `-8px ${-inset}px 0 8px`, flexShrink: 0 }}>
          <Qr payload={m.qr!.payload} />
        </div>
      </Row>
      <div style={{ display: "flex", flexDirection: "column", gap: canvas === "tall" ? 6 : 8, marginTop: canvas === "tall" ? 4 : 8 }}>
        <Field name={LABEL.file} canvas={canvas} labelW={labelW}>
          <span style={{ ...type(canvas, "D", SIGNAL.ink), whiteSpace: "nowrap" }}>{a.file}</span>
        </Field>
        <Field name={LABEL.commit} canvas={canvas} labelW={labelW}>
          <Hex hex={pairs(a.commit)} canvas={canvas} />
        </Field>
        <Field name={LABEL.sha256} canvas={canvas} labelW={labelW}>
          <Hex hex={pairs(a.sha)} canvas={canvas} />
        </Field>
        <Field name={LABEL.tx} canvas={canvas} labelW={labelW}>
          <Hex hex={pairs(a.tx)} canvas={canvas} />
        </Field>
      </div>
    </Paper>
  );
}

function Split({ m, a, canvas, width, fit, theme }: ArtifactProps<"split">) {
  const pad = 24;
  const tall = canvas === "tall";
  const t1 = tier(canvas, "T1").size;
  return (
    <Paper canvas={canvas} band={a.band} pad={pad} style={{ width }}>
      {/* What was proposed, where the tall page has the room (visual review). */}
      {tall ? <IntentRow intent={a.intent} sender={a.sender} canvas={canvas} style={{ marginBottom: 16 }} /> : null}
      <div style={{ display: "flex", gap: tall ? 24 : 16 }}>
        <div style={{ display: "flex", flexDirection: "column", width: tall ? 300 : 236, flexShrink: 0, gap: 6 }}>
          <span style={label(canvas, SIGNAL.ink2)}>{a.left.label}</span>
          <span style={type(canvas, "D", SIGNAL.ink)}>{a.left.status}</span>
          <span style={{ ...type(canvas, "T1", SIGNAL.ink, { fontSize: Math.round(t1 * (tall ? 0.62 : 0.54)) }), marginTop: 6 }}>{a.left.word}</span>
        </div>
        <div style={{ display: "flex", width: 2, backgroundColor: SIGNAL.lineStrong, flexShrink: 0 }} />
        <div style={{ display: "flex", flexDirection: "column", flexGrow: 1, gap: tall ? 4 : 0 }}>
          <span style={label(canvas, SIGNAL.ink2)}>{a.right.label}</span>
          <span style={type(canvas, "D", SIGNAL.ink)}>{a.right.field}</span>
          <span style={{ ...type(canvas, "T1", a.right.verdict.tone === "refuse" ? SIGNAL.refuse : SIGNAL.accent), marginTop: tall ? 4 : 0 }}>{a.right.verdict.word}</span>
          {/* The reason in two rows on the tall page, so its code never wraps alone in the narrow half (visual review);
              one row at 1600, where the band takes the height. */}
          {tall ? (
            <>
              <span style={type(canvas, "D", SIGNAL.ink)}>{a.right.verdict.label}</span>
              <span style={label(canvas, SIGNAL.ink2)}>{a.right.verdict.code}</span>
            </>
          ) : (
            <div style={{ display: "flex", alignItems: "flex-end", gap: 16 }}>
              <span style={{ ...type(canvas, "D", SIGNAL.ink), whiteSpace: "nowrap" }}>{a.right.verdict.label}</span>
              <span style={{ ...label(canvas, SIGNAL.ink2), whiteSpace: "nowrap", paddingBottom: 2 }}>{a.right.verdict.code}</span>
            </div>
          )}
        </div>
      </div>
      <Perf pad={pad} theme={theme} width={width} canvas={canvas} top={tall ? 8 : 0} />
      <ProofBlock qr={m.qr!.payload} caption={m.qr!.caption} canvas={canvas} pad={pad} rows={rowsShown(a.fields, canvas, dropsOf(m, fit).gas)} tx={a.tx} />
    </Paper>
  );
}

function Recount({ a, canvas, width }: { a: Of<"recount">; canvas: CanvasName; width: number }) {
  // The lines as recount.mjs prints them, at the L size on both pages: the tall page needs the height for the QR row
  // and the command above the paper (visual review), and 22 px at 1080 shows larger on a phone than 24 px at 1600.
  const line = canvas === "tall" ? { ...hexType(canvas, SIGNAL.ink), lineHeight: 1.3 } : { ...hexType(canvas, SIGNAL.ink), lineHeight: 1.25 };
  return (
    <Paper canvas={canvas} band={a.label} pad={canvas === "tall" ? 28 : 24} style={{ width }}>
      <div style={{ display: "flex", flexDirection: "column" }}>
        {a.lines.map((l) => (
          <span key={l} style={{ ...line, whiteSpace: "nowrap" }}>
            {l}
          </span>
        ))}
      </div>
    </Paper>
  );
}

function ArtifactOf({ m, canvas, width, fit, theme }: { m: BannerModel; canvas: CanvasName; width: number; fit: Fit; theme: Theme }) {
  const a = m.artifact;
  const p = { m, canvas, width, fit, theme };
  switch (a.kind) {
    case "receipt":
      return <Receipt {...p} a={a} />;
    case "terminal":
      return <Terminal {...p} a={a} />;
    case "brief":
      return <Brief {...p} a={a} />;
    case "stamp":
      return <Stamp {...p} a={a} />;
    case "split":
      return <Split {...p} a={a} />;
    case "recount":
      return <Recount a={a} canvas={canvas} width={width} />;
    case "week":
      return <WeekChart m={m} canvas={canvas} width={width} />;
  }
}

// ---- the week chart (B1): Base never closes; NYSE does

const LEGEND_KEY_GAP = 10;
const LEGEND_GAP = 28;
const LEGEND_BAND_W = 32;
/** The legend's drawn width at a label size: each key's swatch, its gap and its text, and the gaps between keys. */
const legendWidth = (size: number, tickW: number) =>
  2 * (tickW + LEGEND_KEY_GAP) + LEGEND_BAND_W + LEGEND_KEY_GAP + [LABEL.allowedKey, LABEL.refusedKey, LABEL.nyseKey].reduce((s, t) => s + capsWidth(t, size), 0) + 2 * LEGEND_GAP;

/** The legend's keys: the two tick colours and the session band, drawn as the chart draws them. */
function Legend({ canvas, tick, band }: { canvas: CanvasName; tick: { w: number; h: number }; band: number }) {
  const key = (swatch: ReactNode, text: string) => (
    <div key={text} style={{ display: "flex", alignItems: "center", gap: LEGEND_KEY_GAP }}>
      {swatch}
      <span style={label(canvas, SIGNAL.ink2)}>{text}</span>
    </div>
  );
  const bar = (fill: string) => <div style={{ display: "flex", width: tick.w, height: tick.h, backgroundColor: fill }} />;
  return (
    <div key="legend" style={{ display: "flex", gap: LEGEND_GAP, alignItems: "center" }}>
      {key(bar(SIGNAL.accent), LABEL.allowedKey)}
      {key(bar(SIGNAL.refuse), LABEL.refusedKey)}
      {key(<div style={{ display: "flex", width: LEGEND_BAND_W, height: band, backgroundColor: SIGNAL.ink2 }} />, LABEL.nyseKey)}
    </div>
  );
}

function WeekChart({ m, canvas, width }: { m: BannerModel; canvas: CanvasName; width: number }) {
  const rail = m.rail;
  if (rail.kind !== "week") throw new Error("the week chart draws a week rail");
  const header = canvas === "header";
  const stacked = canvas === "tall";
  const size = tier(canvas, "L").size;
  const pad = header ? 10 : stacked ? 28 : 24;
  // The header names its lanes on the lines themselves, at a clear end; the others in a column, or over the lines.
  const laneLabelW = stacked || header ? 0 : Math.max(capsWidth(LABEL.base, size), capsWidth(LABEL.nyse, size)) + 24;
  const inner = width - 2 * pad - 2 * PAPER_BORDER - laneLabelW;
  const x = (t: number) => Math.round(((t - rail.from) / (rail.to - rail.from)) * inner);
  // The tall page gives the week its height, and its marks their size: the chart is B1's artifact there.
  // The header's caption row clears the Base lane's own name, which sits on the line at its clear end.
  const lane = header ? 54 : stacked ? 84 : 56;
  const nyseLane = header ? 42 : stacked ? 56 : 48;
  const top = header ? 42 : stacked ? 70 : 38;
  const tick = header ? { w: 4, h: 34, hero: 12, band: 22, day: 16 } : stacked ? { w: 6, h: 48, hero: 16, band: 28, day: 24 } : { w: 4, h: 32, hero: 12, band: 22, day: 16 };
  const heroW = tick.w + 2;
  const sorted = [...rail.ticks].sort((a, b) => a.at - b.at);
  const xs: number[] = [];
  for (const t of sorted) xs.push(xs.length > 0 && x(t.at) - xs.at(-1)! < tick.w * 2.5 ? xs.at(-1)! + tick.w * 2.5 : x(t.at));
  const dayW = inner / rail.days.length;
  // A day's label: "MON 23 NOV" when every one fits its day, else "MON 23" with clear space between, else the day's
  // name over its date.
  const long = rail.days.every((d) => capsWidth(d.label, size) + 12 <= dayW);
  const short = rail.days.every((d) => capsWidth(d.short, size) + 16 <= dayW);
  const hero = sorted.findIndex((t) => t.hero);
  const heroX = xs[hero] ?? 0;
  const capW = labelBox(rail.caption, size);
  const capLeft = heroX + 16 + capW <= inner ? heroX + 16 : heroX - 16 - capW;
  // At 1600 the legend shares the caption's row, left of the hero's leader, when the caption reads to the right of
  // it: the plate stays short enough to clear the QR's caption above it. Else it gets its own row under the days.
  const legendTick = { w: tick.w, h: Math.round(tick.h * 0.6) };
  const legendBand = Math.round(tick.band * 0.6);
  const legendUp = canvas === "wide" && capLeft > heroX && legendWidth(size, tick.w) + 16 <= heroX - 10;
  const laneText = (text: string) => <span style={{ ...label(canvas, SIGNAL.ink2), width: laneLabelW }}>{text}</span>;
  const laneName = (text: string, y: number) => <span style={{ ...label(canvas, SIGNAL.ink2), position: "absolute", left: 0, top: y, whiteSpace: "nowrap" }}>{text}</span>;
  const lineY = top + lane / 2;
  const tickTop = lineY - tick.h / 2;
  const sq = heroSquare(heroX, tickTop, tick.hero, 4);
  /** A lane name's row: its text, then 8 px clear of the lane's tallest mark. */
  const nameRow = Math.round(size * 1.25) + 8;
  /**
   * The header's lane names sit on their lines, on a white mask, at whichever end of the week no mark reaches: the
   * Decisions' lane names whose they are and the month, the NYSE lane is named over the weekend.
   */
  const inlineName = (text: string, marks: readonly { from: number; to: number }[], y: number) => {
    const w = labelBox(text, size);
    const clear = (l: number) => marks.every((mk) => mk.to + 8 <= l || mk.from - 8 >= l + w);
    const left = clear(0) ? 0 : clear(inner - w) ? inner - w : null;
    if (left === null) throw new Error(`the header's lane name "${text}" has no clear end`);
    return <span style={{ ...label(canvas, SIGNAL.ink2), position: "absolute", left, top: y, whiteSpace: "nowrap", backgroundColor: SIGNAL.paper, padding: "0 4px" }}>{text}</span>;
  };
  return (
    <Paper canvas={canvas} band={header ? undefined : rail.title} pad={pad} style={{ width }}>
      {/* The Base lane: one line that never breaks, carrying the hero sender's Decisions. */}
      <div style={{ display: "flex", alignItems: "flex-end", height: top + lane }}>
        {stacked || header ? null : <div style={{ display: "flex", height: lane, alignItems: "center" }}>{laneText(LABEL.base)}</div>}
        <div style={{ display: "flex", position: "relative", width: inner, height: top + lane }}>
          {stacked ? laneName(LABEL.base, tickTop - nameRow) : null}
          <span style={{ ...label(canvas, SIGNAL.ink), position: "absolute", left: capLeft, top: 0, whiteSpace: "nowrap", padding: "0 4px" }}>{rail.caption}</span>
          {legendUp ? (
            <div style={{ display: "flex", position: "absolute", left: 0, top: 0 }}>
              <Legend canvas={canvas} tick={legendTick} band={legendBand} />
            </div>
          ) : null}
          {hero >= 0 ? <div style={{ display: "flex", position: "absolute", left: heroX, top: 15, width: 1, height: Math.max(0, sq.y - 15), backgroundColor: SIGNAL.ink3 }} /> : null}
          {hero >= 0 ? <div style={{ display: "flex", position: "absolute", left: capLeft > heroX ? heroX : heroX - 9, top: 15, width: 10, height: 1, backgroundColor: SIGNAL.ink3 }} /> : null}
          <div style={{ display: "flex", position: "absolute", left: 0, top: lineY - 1, width: inner, height: 2, backgroundColor: SIGNAL.ink }} />
          {header ? inlineName(rail.label, sorted.map((_, i) => ({ from: xs[i]! - tick.w, to: xs[i]! + tick.w })), lineY - Math.round(size * 0.625)) : null}
          {sorted.map((t, i) => {
            const w = t.hero ? heroW : tick.w;
            return <div key={i} style={{ display: "flex", position: "absolute", left: xs[i]! - w / 2, top: tickTop, width: w, height: tick.h, backgroundColor: t.allowed ? SIGNAL.accent : SIGNAL.refuse }} />;
          })}
          {hero >= 0 ? <div style={{ display: "flex", position: "absolute", left: sq.x, top: sq.y, width: sq.size, height: sq.size, backgroundColor: SIGNAL.ink }} /> : null}
        </div>
      </div>
      {/* The NYSE lane: the regular sessions of that week, in New York time. */}
      <div style={{ display: "flex", alignItems: "center", height: (stacked ? nameRow : 0) + nyseLane, marginTop: header ? 0 : stacked ? 8 : 6 }}>
        {stacked || header ? null : laneText(LABEL.nyse)}
        <div style={{ display: "flex", position: "relative", width: inner, height: (stacked ? nameRow : 0) + nyseLane }}>
          {stacked ? laneName(LABEL.nyse, 0) : null}
          <div style={{ display: "flex", position: "absolute", left: 0, top: (stacked ? nameRow : 0) + nyseLane / 2, width: inner, height: 1, backgroundColor: SIGNAL.ink3 }} />
          {rail.bands.map((b, i) => (
            <div key={i} style={{ display: "flex", position: "absolute", left: x(b.from), top: (stacked ? nameRow : 0) + nyseLane / 2 - tick.band / 2, width: Math.max(3, x(b.to) - x(b.from)), height: tick.band, backgroundColor: SIGNAL.ink2 }} />
          ))}
          {rail.days.slice(1).map((d) => (
            <div key={d.at} style={{ display: "flex", position: "absolute", left: x(d.at) - 1, top: (stacked ? nameRow : 0) + nyseLane / 2 - tick.day / 2, width: 2, height: tick.day, backgroundColor: SIGNAL.ink3 }} />
          ))}
          {header ? inlineName(LABEL.nyse, rail.bands.map((b) => ({ from: x(b.from), to: x(b.to) })), nyseLane / 2 - Math.round(size * 0.625)) : null}
        </div>
      </div>
      <div style={{ display: "flex", marginTop: header ? 4 : 8 }}>
        {stacked || header ? null : <div style={{ display: "flex", width: laneLabelW, flexShrink: 0 }} />}
        {rail.days.map((d) =>
          long || short ? (
            <span key={d.at} style={{ ...label(canvas, SIGNAL.ink2), width: dayW, textAlign: "center" }}>
              {long ? d.label : d.short}
            </span>
          ) : (
            <div key={d.at} style={{ display: "flex", flexDirection: "column", alignItems: "center", width: dayW, flexShrink: 0 }}>
              {d.short.split(" ").map((part) => (
                <span key={part} style={label(canvas, SIGNAL.ink2)}>
                  {part}
                </span>
              ))}
            </div>
          ),
        )}
      </div>
      {header || legendUp ? null : (
        <div style={{ display: "flex", marginTop: stacked ? 20 : 14, paddingLeft: laneLabelW }}>
          <Legend canvas={canvas} tick={legendTick} band={legendBand} />
        </div>
      )}
    </Paper>
  );
}

// ---- pages

/** A column whose content sits at the bottom of the content box. */
const BottomOf = ({ children, canvas, x, w, bottom }: { children: ReactNode; canvas: CanvasName; x: number; w: number; bottom?: number }) => (
  <div style={{ position: "absolute", left: x, top: 0, width: w, height: bottom ?? CONTENT[canvas].bottom, display: "flex", flexDirection: "column", justifyContent: "flex-end" }}>{children}</div>
);

/** The room under a QR standing on the ground for its scan caption on one line. */
const QR_CAPTION_W = 480;

/** A framed QR's outer side: the QR, and its frame and inner margin each side. */
const framedSide = (payload: string) => qrSize(payload) + 2 * QR_FRAME;

function Wide({ m, theme, fit }: { m: BannerModel; theme: Theme; fit: Fit }) {
  const canvas = "wide" as const;
  const c = CONTENT[canvas];
  const w = c.right - c.left;
  const { claim, paper } = splitOf(m);
  const railH = railHeight(m, canvas, w, theme);
  return (
    <Frame canvas={canvas} theme={theme}>
      <At x={c.left} y={c.top} w={w}>
        <Rail model={m.rail} canvas={canvas} width={w} theme={theme} />
      </At>
      <At x={c.left} y={c.top + railH + BODY_GAP} w={claim}>
        <Claim m={m} canvas={canvas} theme={theme} fit={fit} width={claim} />
      </At>
      <At x={c.left} y={c.bottom - FOOTER_H} w={claim}>
        <FooterBox m={m} canvas={canvas} theme={theme} />
      </At>
      <BottomOf canvas={canvas} x={c.right - paper} w={paper}>
        <ArtifactOf m={m} canvas={canvas} width={paper} fit={fit} theme={theme} />
      </BottomOf>
    </Frame>
  );
}

const FooterBox = ({ m, canvas, theme, inline = false }: { m: BannerModel; canvas: CanvasName; theme: Theme; inline?: boolean }) => (
  <div key="footer" style={{ display: "flex" }}>
    <Footer canvas={canvas} theme={theme} line={m.footer} path={m.footerPath} inline={inline} />
  </div>
);

/** B6 at 1600: the vault's QR at top right, outside the paper, its caption under it; the nine lines get the whole paper. */
function DataWide({ m, theme, fit }: { m: BannerModel; theme: Theme; fit: Fit }) {
  const canvas = "wide" as const;
  const c = CONTENT[canvas];
  const side = framedSide(m.qr!.payload);
  const railW = c.right - c.left - side - 48;
  const railH = railHeight(m, canvas, railW, theme);
  return (
    <Frame canvas={canvas} theme={theme}>
      <At x={c.left} y={c.top} w={railW}>
        <Rail model={m.rail} canvas={canvas} width={railW} theme={theme} />
      </At>
      <At x={c.right - side} y={c.top} w={side} style={{ alignItems: "flex-end" }}>
        <QrFramed payload={m.qr!.payload} />
      </At>
      <At x={c.right - 760} y={c.top + side + 12} w={760} style={{ alignItems: "flex-end" }}>
        <span style={label(canvas, theme.text2)}>{m.qr!.caption}</span>
      </At>
      <At x={c.left} y={c.top + railH + BODY_GAP} w={616}>
        <Claim m={m} canvas={canvas} theme={theme} fit={fit} width={616} />
      </At>
      <At x={c.left} y={c.bottom - FOOTER_H} w={616}>
        <FooterBox m={m} canvas={canvas} theme={theme} />
      </At>
      <BottomOf canvas={canvas} x={c.right - 760} w={760}>
        <ArtifactOf m={m} canvas={canvas} width={760} fit={fit} theme={theme} />
      </BottomOf>
    </Frame>
  );
}

/** B1 at 1600: the claim and the vault's QR above a full-width week; the mechanism line beside the footer. */
function WeekWide({ m, theme, fit }: { m: BannerModel; theme: Theme; fit: Fit }) {
  const canvas = "wide" as const;
  const c = CONTENT[canvas];
  const side = framedSide(m.qr!.payload);
  const w = c.right - c.left;
  return (
    <Frame canvas={canvas} theme={theme}>
      <At x={c.left} y={c.top} w={w - side - 64}>
        <Claim m={m} canvas={canvas} theme={theme} fit={fit} width={w - side - 64} proof={false} />
      </At>
      {/* The scan caption on one line under the QR, ending on its right edge: two lines would crowd the week below. */}
      <At x={c.right - QR_CAPTION_W} y={c.top} w={QR_CAPTION_W} style={{ alignItems: "flex-end" }}>
        <QrFramed payload={m.qr!.payload} />
        <span style={{ ...label(canvas, theme.text2), marginTop: 12, whiteSpace: "nowrap" }}>{m.qr!.caption}</span>
      </At>
      <BottomOf canvas={canvas} x={c.left} w={w}>
        <WeekChart m={m} canvas={canvas} width={w} />
        {/* The footer at left; the mechanism line at right, level with the lockup so it clears the corner and ends
            on the week's right edge. */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginTop: 28 }}>
          <FooterBox m={m} canvas={canvas} theme={theme} />
          {m.proofLine && !dropsOf(m, fit).proof ? <ProofLine text={m.proofLine} canvas={canvas} color={theme.proof} width={760} style={{ alignItems: "flex-end" }} /> : null}
        </div>
      </BottomOf>
    </Frame>
  );
}

/**
 * The tall page: the rail, then the claim and the artifact as one column with a fixed gap between them, and the
 * page's slack split above and below them (no hole in the middle of the page: visual review). B1 and B6 set their
 * headline at full width and their QR beside the promise and chips.
 */
function Tall({ m, theme, fit }: { m: BannerModel; theme: Theme; fit: Fit }) {
  const canvas = "tall" as const;
  const c = CONTENT[canvas];
  const w = c.right - c.left;
  const week = m.artifact.kind === "week";
  // B1 and B6 carry the vault's address: its QR sits beside the promise, outside the paper.
  const qrBeside = week || m.artifact.kind === "recount";
  const side = m.qr ? framedSide(m.qr.payload) : 0;
  const railH = week ? 0 : railHeight(m, canvas, w, theme);
  const top = week ? c.top : c.top + railH + BODY_GAP;
  /** The bottom of the body: above the footer's row and its clearance. */
  const bottom = c.bottom - 40 - FOOTER_CLEARANCE;
  // The proof line goes under the artifact, except B6's command, which goes with its chips.
  const proofUnder = m.proofLine !== null && !dropsOf(m, fit).proof && m.artifact.kind !== "recount";
  const slack = (key: string) => <div key={key} style={{ display: "flex", flexGrow: 1, flexShrink: 1, minHeight: 0 }} />;
  return (
    <Frame canvas={canvas} theme={theme}>
      {week ? null : (
        <At x={c.left} y={c.top} w={w}>
          <Rail model={m.rail} canvas={canvas} width={w} theme={theme} />
        </At>
      )}
      <At x={c.left} y={top} w={w} h={bottom - top}>
        {slack("slack-top")}
        {qrBeside ? (
          <div key="claim" style={{ display: "flex", flexDirection: "column", flexShrink: 0 }}>
            <Headline m={m} canvas={canvas} theme={theme} fit={fit} />
            {/* The QR's caption on one line under it, ending on its right edge, as the wide page sets it: it stays
                with the code it names, whatever the height of the column beside it. */}
            <Row align="flex-start" gap={24} style={{ marginTop: 24 }}>
              <div style={{ display: "flex", flexDirection: "column", width: w - side - 24, gap: 24 }}>
                {m.promise && !dropsOf(m, fit).promise ? <Prose text={m.promise} style={type(canvas, "P", theme.text2)} /> : null}
                <ChipsOrChecks m={m} canvas={canvas} theme={theme} fit={fit} />
                {m.proofLine && !dropsOf(m, fit).proof && !proofUnder && isCommand(m.proofLine) ? <ProofLine text={m.proofLine} canvas={canvas} color={theme.proof} width={w - side - 24} /> : null}
              </div>
              <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", width: side }}>
                <QrFramed payload={m.qr!.payload} />
                <span style={{ ...label(canvas, theme.text2), marginTop: 12, whiteSpace: "nowrap" }}>{m.qr!.caption}</span>
              </div>
            </Row>
          </div>
        ) : (
          <Claim m={m} canvas={canvas} theme={theme} fit={fit} width={w} proof={false} />
        )}
        <div style={{ display: "flex", flexDirection: "column", marginTop: TALL_GAP, flexShrink: 0 }}>
          <ArtifactOf m={m} canvas={canvas} width={w} fit={fit} theme={theme} />
          {proofUnder ? <ProofLine text={m.proofLine!} canvas={canvas} color={theme.proof} width={w} style={{ marginTop: 20 }} /> : null}
        </div>
        {slack("slack-bottom")}
      </At>
      <At x={c.left} y={c.bottom - 40} w={w}>
        <FooterBox m={m} canvas={canvas} theme={theme} inline />
      </At>
    </Frame>
  );
}

/**
 * The X header (1500x500), set for the size X shows it (about 390 px wide on a phone): the promise large across the
 * top, where the avatar does not reach; the week under it, clear of the avatar; the required line and the domain at
 * the foot. No QR.
 */
function Header({ m, theme }: { m: BannerModel; theme: Theme }) {
  const canvas = "header" as const;
  const c = CONTENT[canvas];
  const chartX = 440;
  /** The footer's row: the F tier (28 px here) at its line height. */
  const footH = Math.ceil(tier(canvas, "F").size * 1.3);
  return (
    <Frame canvas={canvas} theme={theme}>
      <At x={c.left} y={c.top} w={c.right - c.left}>
        <Prose text={m.promise!} style={type(canvas, "P", theme.text, { fontSize: 60, fontWeight: 600, letterSpacing: "-0.03em", lineHeight: 1.04 })} />
      </At>
      {/* The week sits on the footer, 16 px clear of it, whatever its labels' height. */}
      <BottomOf canvas={canvas} x={chartX} w={c.right - chartX} bottom={c.bottom - footH - 16}>
        <WeekChart m={m} canvas={canvas} width={c.right - chartX} />
      </BottomOf>
      <At x={chartX} y={c.bottom - footH} w={c.right - 16 - chartX} column={false} style={{ justifyContent: "space-between", alignItems: "flex-end" }}>
        <span style={type(canvas, "F", theme.text2)}>{m.footer}</span>
        <span style={label(canvas, theme.text2, { textTransform: "none", letterSpacing: "0.02em" })}>{DOMAIN}</span>
      </At>
    </Frame>
  );
}

/** The page of one banner at one canvas. */
export function BannerPage({ m, page, theme, fit }: { m: BannerModel; page: Page; theme: Theme; fit: Fit }) {
  if (page === "header") return <Header m={m} theme={theme} />;
  if (page === "tall") return <Tall m={m} theme={theme} fit={fit} />;
  if (m.artifact.kind === "week") return <WeekWide m={m} theme={theme} fit={fit} />;
  if (m.artifact.kind === "recount") return <DataWide m={m} theme={theme} fit={fit} />;
  return <Wide m={m} theme={theme} fit={fit} />;
}
