import type { ReactNode } from "react";
import type { Artifact, BannerModel, FieldRow, HexLines, Verdict } from "../../lib/banner/model";
import { capsWidth, railDrawing } from "../../lib/banner/rail";
import { CONTENT, SIGNAL, type CanvasName } from "../../lib/banner/tokens";
import { DOMAIN, LABEL } from "../../lib/banner/copy";
import { At, BalanceGlyph, Chips, Field, Footer, Frame, Hex, hexType, label, labelColumn, Paper, PAPER_BORDER, Perforation, Qr, qrSize, Rail, tier, type, type Theme } from "./parts";

// The banner layouts (design.md 2 and 3). Every wide page has the rail across the top, the claim at left with the
// footer under it, and the artifact at right, bottom-aligned; the tall page stacks the same parts. Four families:
//   receipt    (B2, B3, B7): a 616 px claim column and a 760 px paper;
//   wide paper (B4, B5):     a 560 (B4) or 520 (B5) px claim column and an 816 or 856 px paper, for the densest
//                            artifacts (B4's proof line needs the wider column, B5's reply the wider paper);
//   data       (B6):         the QR outside the paper at top right, beside a shorter rail;
//   week       (B1):         the claim and the QR above a full-width week chart.
// `fit.drop` is how far down the drop order (design.md 2.8) the page has gone: 1 the rationale, 2 gas, 3 the proof
// line, 4 chips 3-4, 5 the promise. brand/banner/render.tsx checks every page it draws.

export interface Fit {
  drop: number;
}

export type Page = "wide" | "tall" | "header";

/** The QR's quiet zone, in px: four 6 px modules of white. It may lie over a paper's padding, up to 4 px from the edge. */
const QUIET = 24;
/** The footer's height: the lockup at 40, a 12 px gap, the required line. */
const FOOTER_H = 40 + 12 + 32;
const BODY_GAP = 32;

/** The claim column and the paper of a wide page: each pair spans the 1424 px body with a 48 px gutter. */
const splitOf = (m: BannerModel) =>
  m.artifact.kind === "brief" ? { claim: 520, paper: 856 } : m.artifact.kind === "stamp" ? { claim: 560, paper: 816 } : { claim: 616, paper: 760 };

function railHeight(m: BannerModel, canvas: CanvasName, width: number, theme: Theme) {
  return railDrawing(m.rail, width, tier(canvas, "L").size, theme.rail).height;
}

// ---- the claim

/**
 * A word joiner after each inner hyphen: satori would break "re-/checks" there, and Geist has no non-breaking hyphen.
 * It draws nothing; test/banner-render.test.ts strips it before it compares a drawn text with the model.
 */
export const WORD_JOINER = "\u2060";
export const keepHyphens = (s: string) => s.replace(/(\S)-(?=\S)/g, `$1-${WORD_JOINER}`);
/** The sentences of a text: a new one starts after ".", "?" or "!" and a space ("Node.js" stays whole). */
export const sentencesOf = (s: string) => s.split(/(?<=[.?!])\s+/);

/**
 * A line of prose: each sentence a balanced block, the blocks side by side when they fit on one line and stacked when
 * they do not, so a line never ends on the first word of the next sentence ("proposed. The").
 */
function Prose({ text, style, box = {} }: { text: string; style: Record<string, unknown> & { fontSize: number }; box?: Record<string, unknown> }) {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", columnGap: Math.round(style.fontSize * 0.26), flexShrink: 0, ...box }}>
      {sentencesOf(text).map((s, i) => (
        <span key={i} style={{ ...style, flexShrink: 1, maxWidth: "100%", textWrap: "balance" }}>
          {keepHyphens(s)}
        </span>
      ))}
    </div>
  );
}

function Headline({ m, canvas, theme, size }: { m: BannerModel; canvas: CanvasName; theme: Theme; size?: number }) {
  return <Prose text={m.headline} style={type(canvas, "H", theme.text, size ? { fontSize: size } : {})} />;
}

/**
 * The chips a page shows: chips 3-4 go at drop 4, and a chip that only repeats the proof line (B4's CHECK-TIMESTAMP
 * PASS) stands aside while the proof line itself is drawn, which every page does below drop 3.
 */
export function chipsShown(m: BannerModel, fit: Fit): string[] {
  const proof = m.proofLine !== null && fit.drop < 3;
  const list = proof && m.proofChip !== null ? m.chips.filter((c) => c !== m.proofChip) : m.chips;
  return fit.drop >= 4 ? list.slice(0, 2) : list;
}

/** The headline, promise, chips and proof line, as many as the fit keeps. */
function Claim({ m, canvas, theme, fit, width, proof = true, chips = true }: { m: BannerModel; canvas: CanvasName; theme: Theme; fit: Fit; width: number; proof?: boolean; chips?: boolean }) {
  const tall = canvas === "tall";
  return (
    <div style={{ display: "flex", flexDirection: "column", width, flexShrink: 0 }}>
      <Headline m={m} canvas={canvas} theme={theme} size={m.headlineTier === "H80" && !tall ? 80 : undefined} />
      {m.promise && fit.drop < 5 ? <Prose text={m.promise} style={type(canvas, "P", theme.text2)} box={{ marginTop: tall ? 16 : 20 }} /> : null}
      {chips && m.chips.length > 0 ? (
        <div style={{ display: "flex", flexDirection: "column", marginTop: tall ? 24 : 28 }}>
          <Chips chips={chipsShown(m, fit)} canvas={canvas} theme={theme} />
        </div>
      ) : null}
      {proof && m.proofLine && fit.drop < 3 ? <ProofLine text={m.proofLine} canvas={canvas} color={theme.proof} width={width} style={{ marginTop: 24 }} /> : null}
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

function FieldRows({ rows, canvas, fit, labelW }: { rows: readonly FieldRow[]; canvas: CanvasName; fit: Fit; labelW: number }) {
  return (
    <>
      {rows
        .filter((r) => !(r.optional && fit.drop >= 2))
        .map((r) => (
          <Field key={r.label} name={r.label} canvas={canvas} labelW={labelW}>
            <span style={{ ...type(canvas, "D", SIGNAL.ink), whiteSpace: "nowrap" }}>{r.value}</span>
          </Field>
        ))}
    </>
  );
}

/**
 * The bottom of a receipt: the fields, the full hash and the scan caption at left, the QR at right, its quiet zone
 * over the paper's padding so its modules line up with the text.
 */
function ProofBlock({ qr, caption, canvas, fit, pad, rows, tx }: { qr: string; caption: string; canvas: CanvasName; fit: Fit; pad: number; rows: readonly FieldRow[]; tx: HexLines }) {
  const inset = pad - 4;
  const labelW = labelColumn(canvas, [...rows.map((r) => r.label), LABEL.tx]);
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexShrink: 0 }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 6, minHeight: qrSize(qr) - inset, paddingTop: QUIET - inset, flexShrink: 0 }}>
        <FieldRows rows={rows} canvas={canvas} fit={fit} labelW={labelW} />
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

// ---- the artifacts

type Of<K extends Artifact["kind"]> = Extract<Artifact, { kind: K }>;
interface ArtifactProps<K extends Artifact["kind"]> {
  m: BannerModel;
  a: Of<K>;
  canvas: CanvasName;
  width: number;
  fit: Fit;
  ground: string;
}

function Receipt({ m, a, canvas, width, fit, ground }: ArtifactProps<"receipt">) {
  const pad = 24;
  const tall = canvas === "tall";
  return (
    <Paper pad={pad} style={{ width }}>
      <span style={label(canvas, SIGNAL.ink2)}>{a.label}</span>
      <Row style={{ marginTop: 10 }}>
        <span style={type(canvas, "D", SIGNAL.ink)}>{a.intent}</span>
        <SenderChip text={a.sender.toUpperCase()} canvas={canvas} />
      </Row>
      <div style={{ display: "flex", marginTop: 14 }}>
        <VerdictRow verdict={a.verdict} canvas={canvas} />
      </div>
      {a.rationale && tall && fit.drop < 1 ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 20 }}>
          <span style={label(canvas, SIGNAL.ink2)}>{a.rationale.label}</span>
          <span style={type(canvas, "D", SIGNAL.ink, { lineHeight: 1.3 })}>{a.rationale.text}</span>
        </div>
      ) : null}
      <div style={{ display: "flex", marginTop: 8 }}>
        <Perforation pad={pad} ground={ground} width={width} />
      </div>
      <ProofBlock qr={m.qr!.payload} caption={m.qr!.caption} canvas={canvas} fit={fit} pad={pad} rows={a.fields} tx={a.tx} />
    </Paper>
  );
}

function Terminal({ m, a, canvas, width }: ArtifactProps<"terminal">) {
  // "pre" keeps the command's continuation indent; the lines are the run's own, trimmed after each check name.
  const mono = { ...hexType(canvas, SIGNAL.paper), lineHeight: 1.16, whiteSpace: "pre" as const };
  const pad = 24;
  const inset = pad - 4;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12, width }}>
      <div style={{ display: "flex", flexDirection: "column", backgroundColor: SIGNAL.ink, borderRadius: 10, padding: `16px ${pad}px` }}>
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
      <Paper pad={pad} style={{ width }}>
        <Row align="flex-end">
          <div style={{ display: "flex", flexDirection: "column", gap: 6, minHeight: qrSize(m.qr!.payload) - 2 * inset, flexShrink: 0 }}>
            <span style={type(canvas, "P", a.strip.verdict.tone === "refuse" ? SIGNAL.refuse : SIGNAL.accent, { fontWeight: 600, lineHeight: 1.1 })}>{a.strip.verdict.word}</span>
            <span style={{ ...hexType(canvas, SIGNAL.ink), whiteSpace: "nowrap", marginBottom: 6 }}>{a.strip.verdict.reason}</span>
            <Field name={LABEL.tx} canvas={canvas} labelW={labelColumn(canvas, [LABEL.tx])}>
              <Hex hex={a.strip.tx} canvas={canvas} />
            </Field>
            <span style={{ ...label(canvas, SIGNAL.ink2), marginTop: "auto" }}>{m.qr!.caption}</span>
          </div>
          <div style={{ display: "flex", margin: `${-inset}px ${-inset}px ${-inset}px 8px`, flexShrink: 0 }}>
            <Qr payload={m.qr!.payload} />
          </div>
        </Row>
      </Paper>
    </div>
  );
}

function Brief({ m, a, canvas, width, fit, ground }: ArtifactProps<"brief">) {
  const pad = 24;
  const tall = canvas === "tall";
  return (
    <Paper pad={pad} style={{ width }}>
      <Row>
        <span style={label(canvas, SIGNAL.ink2)}>{a.header}</span>
        {a.brief.clipped ? <SenderChip text={LABEL.clipped} canvas={canvas} /> : null}
      </Row>
      {/* The brief at left as it was sent, the hero word at right: the question, then the answer. */}
      <Row align="flex-end" gap={24} style={{ marginTop: 6 }}>
        <span style={{ ...type(canvas, "D", SIGNAL.ink), flexShrink: 1 }}>{a.brief.text}</span>
        <span style={type(canvas, "T1", SIGNAL.accent)}>{a.hero}</span>
      </Row>
      <span style={{ ...label(canvas, SIGNAL.ink2), marginTop: 10 }}>{a.reply.label}</span>
      <span style={{ ...type(canvas, "P", SIGNAL.ink, { fontSize: tall ? 26 : 28, lineHeight: 1.22 }), marginTop: 4 }}>{a.reply.text}</span>
      <div style={{ display: "flex", marginTop: 8 }}>
        <Perforation pad={pad} ground={ground} width={width} />
      </div>
      <ProofBlock qr={m.qr!.payload} caption={m.qr!.caption} canvas={canvas} fit={fit} pad={pad} rows={a.fields} tx={a.tx} />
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
    <Paper pad={0} style={{ width }}>
      <div style={{ display: "flex", backgroundColor: SIGNAL.ink, padding: `8px ${pad}px` }}>
        <span style={label(canvas, SIGNAL.paper, { fontWeight: 600 })}>{a.band}</span>
      </div>
      <div style={{ display: "flex", flexDirection: "column", padding: pad, paddingTop: 16 }}>
        <Row align="flex-start">
          <div style={{ display: "flex", flexDirection: "column", gap: 8, minHeight: qrSize(m.qr!.payload) - inset - 8 }}>
            <span style={type(canvas, "T1", SIGNAL.accent)}>{a.hero}</span>
            <span style={{ ...type(canvas, "F", SIGNAL.ink2), marginBottom: 6 }}>{a.by}</span>
            <FieldRows rows={a.side} canvas={canvas} fit={fit} labelW={labelW} />
            <span style={{ ...label(canvas, SIGNAL.ink2), marginTop: "auto" }}>{m.qr!.caption}</span>
          </div>
          <div style={{ display: "flex", margin: `-8px ${-inset}px 0 8px`, flexShrink: 0 }}>
            <Qr payload={m.qr!.payload} />
          </div>
        </Row>
        <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 8 }}>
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
      </div>
    </Paper>
  );
}

function Split({ m, a, canvas, width, fit, ground }: ArtifactProps<"split">) {
  const pad = 24;
  const tall = canvas === "tall";
  const t1 = tier(canvas, "T1").size;
  return (
    <Paper pad={pad} style={{ width }}>
      <div style={{ display: "flex", gap: 24 }}>
        <div style={{ display: "flex", flexDirection: "column", width: tall ? 300 : 236, flexShrink: 0, gap: 6 }}>
          <span style={label(canvas, SIGNAL.ink2)}>{a.left.label}</span>
          <span style={type(canvas, "D", SIGNAL.ink)}>{a.left.status}</span>
          <span style={{ ...type(canvas, "T1", SIGNAL.ink, { fontSize: Math.round(t1 * (tall ? 0.62 : 0.54)) }), marginTop: 6 }}>{a.left.word}</span>
        </div>
        <div style={{ display: "flex", width: 1.5, backgroundColor: SIGNAL.lineStrong, flexShrink: 0 }} />
        <div style={{ display: "flex", flexDirection: "column", flexGrow: 1, gap: 4 }}>
          <span style={label(canvas, SIGNAL.ink2)}>{a.right.label}</span>
          <span style={type(canvas, "D", SIGNAL.ink)}>{a.right.field}</span>
          <span style={{ ...type(canvas, "T1", a.right.verdict.tone === "refuse" ? SIGNAL.refuse : SIGNAL.accent), marginTop: 4 }}>{a.right.verdict.word}</span>
          <span style={type(canvas, "D", SIGNAL.ink)}>{a.right.verdict.reason}</span>
        </div>
      </div>
      <div style={{ display: "flex", marginTop: 8 }}>
        <Perforation pad={pad} ground={ground} width={width} />
      </div>
      <ProofBlock qr={m.qr!.payload} caption={m.qr!.caption} canvas={canvas} fit={fit} pad={pad} rows={a.fields} tx={a.tx} />
    </Paper>
  );
}

function Recount({ a, canvas, width }: { a: Of<"recount">; canvas: CanvasName; width: number }) {
  // The lines as recount.mjs prints them: the L size at 1600, where the paper is 760 wide; the D tier on the tall page.
  const line = canvas === "tall" ? { ...type(canvas, "D", SIGNAL.ink), lineHeight: 1.3 } : { ...hexType(canvas, SIGNAL.ink), lineHeight: 1.25 };
  return (
    <Paper pad={canvas === "tall" ? 28 : 24} style={{ width }}>
      <span style={label(canvas, SIGNAL.ink2)}>{a.label}</span>
      <div style={{ display: "flex", flexDirection: "column", gap: 2, marginTop: 12 }}>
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
  const p = { m, canvas, width, fit, ground: theme.ground };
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

function WeekChart({ m, canvas, width, compact = false }: { m: BannerModel; canvas: CanvasName; width: number; compact?: boolean }) {
  const rail = m.rail;
  if (rail.kind !== "week") throw new Error("the week chart draws a week rail");
  const size = tier(canvas, "L").size;
  const pad = compact ? 20 : 28;
  const stacked = canvas === "tall";
  const laneLabelW = stacked ? 0 : Math.ceil(LABEL.nyse.length * size * 0.68) + 24;
  const inner = width - 2 * pad - 2 * PAPER_BORDER - laneLabelW;
  const x = (t: number) => Math.round(((t - rail.from) / (rail.to - rail.from)) * inner);
  // The tall page gives the week its height, and its marks their size: the chart is B1's artifact there. Its lane
  // names sit over the start of each lane's line instead of in a column at left.
  const lane = compact ? 40 : stacked ? 150 : 56;
  const top = compact ? 34 : stacked ? 100 : 40;
  const tick = stacked ? { w: 6, h: 52, hero: 18, band: 40, day: 28 } : { w: 4, h: 32, hero: 12, band: 24, day: 16 };
  const sorted = [...rail.ticks].sort((a, b) => a.at - b.at);
  const xs: number[] = [];
  for (const t of sorted) xs.push(xs.length > 0 && x(t.at) - xs.at(-1)! < tick.w * 2.5 ? xs.at(-1)! + tick.w * 2.5 : x(t.at));
  const dayW = inner / rail.days.length;
  // A day's label: "MON 23 NOV" when every one fits its day, else "MON 23" with clear space between, else the day's
  // name over its date.
  const long = rail.days.every((d) => capsWidth(d.label, size) + 12 <= dayW);
  const short = rail.days.every((d) => capsWidth(d.short, size) + 24 <= dayW);
  const hero = sorted.findIndex((t) => t.hero);
  const heroX = xs[hero] ?? 0;
  const capW = Math.ceil(rail.caption.length * size * 0.68);
  const capLeft = heroX + 16 + capW <= inner ? heroX + 16 : heroX - 16 - capW;
  const laneText = (text: string) => <span style={{ ...label(canvas, SIGNAL.ink2), width: laneLabelW }}>{text}</span>;
  const laneName = (text: string, y: number) => <span style={{ ...label(canvas, SIGNAL.ink2), position: "absolute", left: 0, top: y, whiteSpace: "nowrap" }}>{text}</span>;
  const lineY = top + lane / 2;
  /** A lane name's row: its text, then 8 px clear of the lane's tallest mark. */
  const nameRow = Math.round(size * 1.25) + 8;
  return (
    <Paper pad={pad} style={{ width }}>
      {/* The Base lane: one line that never breaks, carrying every recorded Decision. */}
      <div style={{ display: "flex", alignItems: "flex-end", height: top + lane }}>
        {stacked ? null : <div style={{ display: "flex", height: lane, alignItems: "center" }}>{laneText(LABEL.base)}</div>}
        <div style={{ display: "flex", position: "relative", width: inner, height: top + lane }}>
          {stacked ? laneName(LABEL.base, lineY - tick.h / 2 - nameRow) : null}
          <span style={{ ...label(canvas, SIGNAL.ink), position: "absolute", left: capLeft, top: 0, whiteSpace: "nowrap" }}>{rail.caption}</span>
          {hero >= 0 ? <div style={{ display: "flex", position: "absolute", left: heroX, top: 15, width: 1, height: lineY - tick.h / 2 - 4 - 15, backgroundColor: SIGNAL.ink3 }} /> : null}
          {hero >= 0 ? <div style={{ display: "flex", position: "absolute", left: capLeft > heroX ? heroX : heroX - 9, top: 15, width: 10, height: 1, backgroundColor: SIGNAL.ink3 }} /> : null}
          <div style={{ display: "flex", position: "absolute", left: 0, top: lineY - 1, width: inner, height: 2, backgroundColor: SIGNAL.ink }} />
          {sorted.map((t, i) => (
            <div key={i} style={{ display: "flex", position: "absolute", left: xs[i]! - tick.w / 2, top: lineY - tick.h / 2, width: tick.w, height: tick.h, backgroundColor: t.allowed ? SIGNAL.accent : SIGNAL.refuse }} />
          ))}
          {hero >= 0 ? <div style={{ display: "flex", position: "absolute", left: heroX - tick.hero / 2, top: lineY - tick.hero / 2, width: tick.hero, height: tick.hero, backgroundColor: SIGNAL.ink }} /> : null}
        </div>
      </div>
      {/* The NYSE lane: the regular sessions of that week, in New York time. */}
      <div style={{ display: "flex", alignItems: "center", height: lane, marginTop: compact || stacked ? 0 : 6 }}>
        {stacked ? null : laneText(LABEL.nyse)}
        <div style={{ display: "flex", position: "relative", width: inner, height: lane }}>
          {stacked ? laneName(LABEL.nyse, lane / 2 - tick.band / 2 - nameRow) : null}
          <div style={{ display: "flex", position: "absolute", left: 0, top: lane / 2, width: inner, height: 1, backgroundColor: SIGNAL.ink3 }} />
          {rail.bands.map((b, i) => (
            <div key={i} style={{ display: "flex", position: "absolute", left: x(b.from), top: lane / 2 - tick.band / 2, width: Math.max(3, x(b.to) - x(b.from)), height: tick.band, backgroundColor: SIGNAL.accentSoft }} />
          ))}
          {rail.days.slice(1).map((d) => (
            <div key={d.at} style={{ display: "flex", position: "absolute", left: x(d.at) - 1, top: lane / 2 - tick.day / 2, width: 2, height: tick.day, backgroundColor: SIGNAL.ink3 }} />
          ))}
        </div>
      </div>
      <div style={{ display: "flex", marginTop: 8 }}>
        {stacked ? null : <div style={{ display: "flex", width: laneLabelW, flexShrink: 0 }} />}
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
    </Paper>
  );
}

// ---- pages

/** A column whose content sits at the bottom of the content box. */
const BottomOf = ({ children, canvas, x, w, bottom }: { children: ReactNode; canvas: CanvasName; x: number; w: number; bottom?: number }) => (
  <div style={{ position: "absolute", left: x, top: 0, width: w, height: bottom ?? CONTENT[canvas].bottom, display: "flex", flexDirection: "column", justifyContent: "flex-end" }}>{children}</div>
);

const QrFramed = ({ payload }: { payload: string }) => (
  <div style={{ display: "flex", border: `1.5px solid ${SIGNAL.lineStrong}`, borderRadius: 10, overflow: "hidden", flexShrink: 0 }}>
    <Qr payload={payload} />
  </div>
);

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
        <Footer canvas={canvas} theme={theme} line={m.footer} />
      </At>
      <BottomOf canvas={canvas} x={c.right - paper} w={paper}>
        <ArtifactOf m={m} canvas={canvas} width={paper} fit={fit} theme={theme} />
      </BottomOf>
    </Frame>
  );
}

/** B6 at 1600: the vault's QR at top right, outside the paper, so the ten lines get the whole paper. */
function DataWide({ m, theme, fit }: { m: BannerModel; theme: Theme; fit: Fit }) {
  const canvas = "wide" as const;
  const c = CONTENT[canvas];
  const side = qrSize(m.qr!.payload);
  const railW = c.right - c.left - side - 48;
  const railH = railHeight(m, canvas, railW, theme);
  return (
    <Frame canvas={canvas} theme={theme}>
      <At x={c.left} y={c.top} w={railW}>
        <Rail model={m.rail} canvas={canvas} width={railW} theme={theme} />
      </At>
      <At x={c.right - side} y={c.top} w={side}>
        <QrFramed payload={m.qr!.payload} />
      </At>
      <At x={c.right - 760} y={c.top + side - 30} w={760 - side - 24} style={{ alignItems: "flex-end" }}>
        <span style={label(canvas, theme.text2)}>{m.qr!.caption}</span>
      </At>
      <At x={c.left} y={c.top + railH + BODY_GAP} w={616}>
        <Claim m={m} canvas={canvas} theme={theme} fit={fit} width={616} />
      </At>
      <At x={c.left} y={c.bottom - FOOTER_H} w={616}>
        <Footer canvas={canvas} theme={theme} line={m.footer} />
      </At>
      <BottomOf canvas={canvas} x={c.right - 760} w={760}>
        <ArtifactOf m={m} canvas={canvas} width={760} fit={fit} theme={theme} />
      </BottomOf>
    </Frame>
  );
}

/** B1 at 1600: the claim and the vault's QR above a full-width week; the mechanism line and chips beside the footer. */
function WeekWide({ m, theme, fit }: { m: BannerModel; theme: Theme; fit: Fit }) {
  const canvas = "wide" as const;
  const c = CONTENT[canvas];
  const side = qrSize(m.qr!.payload);
  const w = c.right - c.left;
  return (
    <Frame canvas={canvas} theme={theme}>
      <At x={c.left} y={c.top} w={w - side - 64}>
        <Claim m={m} canvas={canvas} theme={theme} fit={fit} width={w - side - 64} proof={false} />
      </At>
      <At x={c.right - side} y={c.top} w={side} style={{ alignItems: "flex-end" }}>
        <QrFramed payload={m.qr!.payload} />
        <span style={{ ...label(canvas, theme.text2), marginTop: 12, textWrap: "balance" }}>{m.qr!.caption}</span>
      </At>
      <BottomOf canvas={canvas} x={c.left} w={w}>
        <WeekChart m={m} canvas={canvas} width={w} />
        {/* The footer at left; the mechanism line at right, level with the lockup so it clears the corner and ends
            on the week's right edge. */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginTop: 28 }}>
          <Footer canvas={canvas} theme={theme} line={m.footer} />
          {m.proofLine && fit.drop < 3 ? <ProofLine text={m.proofLine} canvas={canvas} color={theme.proof} width={760} style={{ alignItems: "flex-end" }} /> : null}
        </div>
      </BottomOf>
    </Frame>
  );
}

function Tall({ m, theme, fit }: { m: BannerModel; theme: Theme; fit: Fit }) {
  const canvas = "tall" as const;
  const c = CONTENT[canvas];
  const w = c.right - c.left;
  const week = m.artifact.kind === "week";
  // B1 and B6 carry the vault's address: its QR sits beside the claim, outside the paper.
  const qrBeside = week || m.artifact.kind === "recount";
  const side = m.qr ? qrSize(m.qr.payload) : 0;
  const railH = week ? 0 : railHeight(m, canvas, w, theme);
  const top = week ? c.top : c.top + railH + BODY_GAP;
  /** The bottom of the body: above the footer's row. */
  const bottom = c.bottom - 40 - 28;
  return (
    <Frame canvas={canvas} theme={theme}>
      {week ? null : (
        <At x={c.left} y={c.top} w={w}>
          <Rail model={m.rail} canvas={canvas} width={w} theme={theme} />
        </At>
      )}
      {qrBeside ? (
        <At x={c.left} y={top} w={w} h={bottom - top} style={{ justifyContent: "space-between" }}>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <Row align="flex-start" gap={24}>
              <Claim m={m} canvas={canvas} theme={theme} fit={fit} width={w - side - 3 - 24} proof={false} chips={false} />
              <div style={{ display: "flex", flexDirection: "column", gap: 12, width: side + 3 }}>
                <QrFramed payload={m.qr!.payload} />
                <span style={{ ...label(canvas, theme.text2), textWrap: "balance" }}>{m.qr!.caption}</span>
              </div>
            </Row>
            {m.chips.length > 0 ? (
              <div style={{ display: "flex", flexDirection: "column", marginTop: 28 }}>
                <Chips chips={chipsShown(m, fit)} canvas={canvas} theme={theme} />
              </div>
            ) : null}
          </div>
          {/* The artifact and the line under it stay together, at the bottom of the body. */}
          <div style={{ display: "flex", flexDirection: "column" }}>
            <ArtifactOf m={m} canvas={canvas} width={w} fit={fit} theme={theme} />
            {m.proofLine && fit.drop < 3 ? <ProofLine text={m.proofLine} canvas={canvas} color={theme.proof} width={w} style={{ marginTop: 28 }} /> : null}
          </div>
        </At>
      ) : (
        <>
          <At x={c.left} y={top} w={w}>
            <Claim m={m} canvas={canvas} theme={theme} fit={fit} width={w} proof={false} />
          </At>
          <BottomOf canvas={canvas} x={c.left} w={w} bottom={bottom}>
            <ArtifactOf m={m} canvas={canvas} width={w} fit={fit} theme={theme} />
            {m.proofLine && fit.drop < 3 ? <ProofLine text={m.proofLine} canvas={canvas} color={theme.proof} width={w} style={{ marginTop: 20 }} /> : null}
          </BottomOf>
        </>
      )}
      <At x={c.left} y={c.bottom - 40} w={w}>
        <Footer canvas={canvas} theme={theme} line={m.footer} inline />
      </At>
    </Frame>
  );
}

/** The X header (1500x500): the promise over the week, clear of the avatar at bottom left. No QR. */
function Header({ m, theme }: { m: BannerModel; theme: Theme }) {
  const canvas = "header" as const;
  const c = CONTENT[canvas];
  const w = c.right - c.left;
  return (
    <Frame canvas={canvas} theme={theme}>
      <At x={c.left} y={c.top} w={w}>
        <span style={type(canvas, "P", theme.text, { fontSize: 40, fontWeight: 600, letterSpacing: "-0.03em", lineHeight: 1.1 })}>{m.promise}</span>
        <div style={{ display: "flex", marginTop: 20 }}>
          <WeekChart m={m} canvas={canvas} width={w} compact />
        </div>
      </At>
      <At x={c.left} y={c.bottom - 32} w={w} column={false} style={{ justifyContent: "space-between" }}>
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
