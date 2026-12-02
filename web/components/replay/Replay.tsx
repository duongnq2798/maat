"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { Hash } from "viem";
import { Balance } from "@/components/instrument/Balance";
import { ClaudeWords } from "@/components/ui/ClaudeWords";
import { RpcErrorCard } from "@/components/ui/RpcErrorCard";
import { FACTS } from "@/content/facts";
import { formatInt, numberWord } from "@/content/format";
import deployments from "@/content/generated/deployments.json";
import { REASONS } from "@/content/reasons";
import { basescanDecision } from "@/lib/chain/basescan";
import { deploymentConfig } from "@/lib/chain/config";
import { claudeWrote } from "@/lib/chain/rationale";
import { checksLine, groupsOf, readReplays, REPLAY_PLATE, REPLAY_STEPS, type Replay as ReplayData, type ReplayClient, type ReplayStep } from "@/lib/chain/replay";
import { createLedgerClient } from "@/lib/chain/rpc";
import { rpcFailure, type RpcFailure } from "@/lib/chain/rpc-error";
import { NOT_A_TRADE_DOCS, NOT_A_TRADE_LINK } from "@/lib/live/action-checks";
import { isTrade, tipAtMs } from "@/lib/live/weigh";

// "Replay this Decision" (redesign "One Balance", X1; WOW plan V2), in its own chunk: ReplayButton imports this file only
// when a visitor asks for a replay, so /ledger, /ledger/<n> and the landing load none of it before then. The folder sits
// outside the landing stylesheet's @source list (app/globals.css), so it uses only classes the site already has, with
// the Tape's print, the Balance's .weighing schedule and the Weighing's stamp for its motion.

export interface ReplayProps {
  txHash: Hash;
  /** The Decision's log index in its transaction, when the caller knows the row; else the receipt's first Decision. */
  logIndex?: number;
  onClose: () => void;
}

const TITLE: Record<ReplayStep, string> = {
  input: "The transaction's input",
  blob: "The maat:v1 blob, decoded",
  hash: "keccak256, in your browser",
  checks: `The ${numberWord(FACTS.checksPerTrade.value).toLowerCase()} checks`,
  stamp: "The Decision, as the vault logged it",
  basescan: "Check it on Basescan",
};

/** How long each step stays before the next prints, in ms; the checks wait for the beam to tip and settle. */
function dwell(step: ReplayStep, r: ReplayData): number {
  switch (step) {
    case "input":
      return 1_800;
    case "blob":
      return 2_600;
    case "hash":
      return 2_000;
    case "checks":
      return tipAtMs(r.marks) + 1_200;
    case "stamp":
      return 1_800;
    case "basescan":
      return 0;
  }
}

const VAULT = deploymentConfig(deployments)?.vault ?? null;

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * "ready": one replay per Decision the transaction logged, in log order (lib/chain/replay.ts replaysOf), and `at`, the one
 * the steps tell: a transaction that logged two Decisions opens one dialog that names both, never two dialogs.
 */
type State = { phase: "reading" } | { phase: "no-vault" } | ({ phase: "error" } & RpcFailure) | { phase: "ready"; replays: ReplayData[]; at: number };

/** A 32-byte hash in groups of four after a hanging 0x, drawn for the eye, read out once in full. */
function HashGroups({ hash }: { hash: string }) {
  return (
    <span className="font-mono text-[12px] text-ink">
      <span aria-hidden="true" style={{ display: "inline-grid", gridTemplateColumns: "auto minmax(0, 39ch)", columnGap: "1ch" }}>
        <span>0x</span> <span>{groupsOf(hash).join(" ")}</span>
      </span>
      <span className="sr-only">{hash}</span>
    </span>
  );
}

function Pill({ tone, children }: { tone: "accent" | "refuse" | "plain"; children: ReactNode }) {
  const colour = tone === "accent" ? "bg-accent-tint text-accent" : tone === "refuse" ? "bg-refuse-tint text-refuse" : "bg-surface-soft text-ink-2";
  return <span className={`inline-block rounded-md px-2 py-0.5 font-mono text-[11px] font-semibold ${colour}`}>{children}</span>;
}

/** Step 1: the input's bytes, split into the intent, the blob and the suffix, with the first bytes of each in hex. */
function InputStep({ r }: { r: ReplayData }) {
  const hex = r.input.slice(2);
  const bytesAt = (from: number, n: number) => hex.slice(from * 2, (from + n) * 2);
  const blob = r.call?.blob;
  const parts = r.split
    ? [
        { key: "intent", label: "execute(Intent)", bytes: r.split.intent, colour: "var(--color-ink)" },
        {
          key: "blob",
          label: blob?.status === "v1" ? "maat:v1 blob" : blob?.status === "none" ? "no blob" : "not a maat:v1 blob",
          bytes: r.split.blob,
          colour: "var(--color-accent)",
        },
        { key: "suffix", label: r.call?.codes ? "ERC-8021 suffix" : "no suffix", bytes: r.split.suffix, colour: "var(--color-line-strong)" },
      ]
    : [];
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-ink-body">
        {formatInt(r.bytes)} bytes, as Base gave them to your browser (eth_getTransactionByHash).
        {r.call ? null : " They are not a direct execute call, so they carry no blob this page reads."}
      </p>
      {r.split ? (
        <>
          <div aria-hidden="true" className="flex gap-1" style={{ height: 10 }}>
            {parts
              .filter((p) => p.bytes > 0)
              .map((p) => (
                <span key={p.key} data-input-part={p.key} className="rounded-md" style={{ flexGrow: p.bytes, flexBasis: 0, minWidth: 4, background: p.colour }} />
              ))}
          </div>
          <ul className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-[11px] text-ink-2">
            {/* A part of 0 bytes has no segment in the bar above, so its key is an empty outline, never a filled swatch. */}
            {parts.map((p) => (
              <li key={p.key} data-input-key={p.key} data-empty={p.bytes > 0 ? undefined : ""} className="flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="rounded-md"
                  style={{
                    display: "inline-block",
                    width: 10,
                    height: 10,
                    background: p.bytes > 0 ? p.colour : "transparent",
                    boxShadow: p.bytes > 0 ? undefined : `inset 0 0 0 1px ${p.colour}`,
                  }}
                />
                {p.label} · {formatInt(p.bytes)} B
              </li>
            ))}
          </ul>
          <p className="font-mono text-[11px] text-ink-2" style={{ overflowWrap: "anywhere" }}>
            <span className="text-ink">0x{bytesAt(0, 4)}</span> = execute(Intent)
            {r.split.blob > 0 ? (
              <>
                {" · the blob starts "}
                <span className="text-ink">0x{bytesAt(r.split.intent, 8)}</span>
                {blob?.status === "v1" ? <> = &quot;maat:v1:&quot;</> : null}
              </>
            ) : null}
          </p>
        </>
      ) : null}
    </div>
  );
}

/** Step 2: what the bytes between the intent and the suffix say. */
function BlobStep({ r }: { r: ReplayData }) {
  const blob = r.call?.blob;
  if (!blob) {
    return <p className="text-sm text-ink-body">The input is not a direct execute call, so this page reads no blob from it.</p>;
  }
  if (blob.status === "none") {
    return (
      <p className="text-sm text-ink-body">
        The input ends after the intent{r.call?.codes ? " and its suffix" : ""}: it carries no blob. The vault still logged a rationaleHash; the text it
        commits to is not in this transaction.
      </p>
    );
  }
  if (blob.status === "invalid") return <p className="text-sm text-ink-body">It starts with maat:v1: but breaks a rule: {blob.problem}.</p>;
  if (blob.status === "foreign") return <p className="text-sm text-ink-body">{formatInt(blob.bytes)} bytes that are not a maat:v1 blob. Nothing is decoded from them.</p>;
  const f = blob.fields;
  const head = blob.text.length > 64 ? `${blob.text.slice(0, 63)}…` : blob.text;
  return (
    <div className="flex flex-col gap-3">
      <p className="font-mono text-[11px] text-ink-2" style={{ overflowWrap: "anywhere" }}>
        {head}
      </p>
      {/* Claude's words in Claude's look, as on every page that quotes Claude (components/ui/ClaudeWords.tsx), only where
          Claude wrote them (claudeWrote) and the blob hashes to the logged rationaleHash: a probe's or a compute bill's
          text is the agent's code's, and a blob that does not match is not the text the vault committed to. */}
      {claudeWrote(f) && r.check === "match" ? (
        <ClaudeWords text={f.t} data-replay-sentence="" data-replay-voice="claude" />
      ) : (
        <blockquote data-replay-sentence="" data-replay-voice="code" className="border-l-2 border-line pl-3 text-base text-ink-body">
          {f.t}
        </blockquote>
      )}
      <p className="text-xs text-ink-2">
        {r.check === "mismatch"
          ? "t, as this input carries it: it does not hash to the logged rationaleHash (step 03), so it is not the text the vault committed to, and this page names no writer for it."
          : f.k === "probe"
          ? "t, a probe's note (k is probe): a fixed-time check, written by no model."
          : f.k === "bill"
            ? "t, a compute bill's note (k is bill), written by code, not by a model."
            : `t, the sentence, written by ${f.m}.`}{" "}
        Built at block {formatInt(f.b)}.
      </p>
    </div>
  );
}

/** Step 3: keccak256 of the blob's bytes, computed in this browser, against the rationaleHash the vault logged. */
function HashStep({ r }: { r: ReplayData }) {
  return (
    <div className="flex flex-col gap-3">
      <dl className="flex flex-col gap-2">
        <div className="flex flex-col gap-0.5">
          <dt className="text-xs text-ink-2">keccak256 of the blob, computed now</dt>
          <dd>{r.blobHash ? <HashGroups hash={r.blobHash} /> : <span className="text-sm text-ink-2">No blob, so nothing to hash.</span>}</dd>
        </div>
        <div className="flex flex-col gap-0.5">
          <dt className="text-xs text-ink-2">rationaleHash in the Decision log</dt>
          <dd>
            <HashGroups hash={r.decision!.rationaleHash} />
          </dd>
        </div>
      </dl>
      <p data-replay-hash={r.check} className="flex flex-wrap items-center gap-2 text-sm text-ink-body">
        {r.check === "match" ? (
          <>
            <Pill tone="accent">Match</Pill> The vault logged the hash of exactly this blob, byte for byte.
          </>
        ) : r.check === "mismatch" ? (
          <>
            <Pill tone="refuse">Mismatch</Pill> This blob does not hash to the rationaleHash the vault logged, so it is not the text the vault committed to.
          </>
        ) : (
          <>
            <Pill tone="plain">Nothing to compare</Pill> {r.call ? "The transaction carries no blob." : "The page reads no blob from this input."}
          </>
        )}
      </p>
    </div>
  );
}

/**
 * Step 4: the Balance weighs the Decision again, on V1's schedule: ticks light, the beam tips at the failing check. A
 * payment or a credit action lights no tick, and the line says which of the nine its own list shares, with /ask's
 * link to the docs' list of each.
 */
function ChecksStep({ r, play }: { r: ReplayData; play: boolean }) {
  const d = r.decision!;
  const parts = checksLine(r);
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
      <div aria-hidden="true" className={play ? "weighing" : undefined} style={{ "--tip-at": `${tipAtMs(r.marks)}ms` } as CSSProperties}>
        <Balance verdict={d.allowed ? "allowed" : "refused"} checks={r.marks} size={88} />
      </div>
      <div className="flex min-w-0 flex-col gap-2" style={{ flex: "1 1 14rem" }}>
        <p data-replay-checks="" className="font-mono text-[12px] text-ink-body">
          {/* Each part is an inline block: the line breaks between parts first, so a run such as 05-09 and its words
              stay together, and a part wider than the line (a WITHDRAW_COLLATERAL's at 320 px) wraps inside itself
              instead of running past the dialog's edge, with text-wrap: pretty so its last line never holds one word.
              That is an inline style: app/globals.css does not @source components/replay, so a text-pretty class
              would never be generated. The dot after a part is in its block, after a no-break space, so a dot never
              starts a line or stands on one alone. */}
          {parts.map((part, i) => (
            <span key={part}>
              <span className="inline-block" style={{ textWrap: "pretty" }}>{i < parts.length - 1 ? `${part} ·` : part}</span>
              {i < parts.length - 1 ? " " : null}
            </span>
          ))}
        </p>
        {isTrade(d.action) ? null : (
          <a href={NOT_A_TRADE_DOCS} className="tap self-start text-sm font-medium">
            {NOT_A_TRADE_LINK}
          </a>
        )}
      </div>
    </div>
  );
}

/** Step 5: the stamp, the log's own fields, and why the receipt says Success. */
function StampStep({ r, play }: { r: ReplayData; play: boolean }) {
  const d = r.decision!;
  const code = d.reason === "OK" ? 0 : REASONS.indexOf(d.reason) + 1;
  return (
    <div className="flex flex-col gap-2">
      <p>
        <span
          data-replay-stamp={d.allowed ? "allowed" : "refused"}
          className={`${play ? "weigh-stamp " : ""}inline-block rounded-lg px-2.5 py-1 text-xs font-semibold ${d.allowed ? "bg-accent-tint text-accent" : "bg-refuse-tint text-refuse"}`}
          style={{ "--tip-at": "0ms" } as CSSProperties}
        >
          {d.allowed ? "Allowed" : "Refused"} · {d.reason}
        </span>
      </p>
      <p className="font-mono text-[12px] text-ink-body">
        Block {formatInt(Number(r.block))} · log {formatInt(d.logIndex)} · allowed={String(d.allowed)}, reason {code} = {d.reason}
      </p>
      <p data-replay-status={r.status} className="text-sm text-ink-body">
        Receipt status {r.status === "success" ? "1" : "0"}
        {r.status === "success"
          ? d.allowed
            ? ", so Basescan shows Success."
            : ", so Basescan shows Success: the vault logs a refusal instead of reverting, and a revert would leave no Decision log."
          : ": the transaction reverted."}
      </p>
    </div>
  );
}

function BasescanStep({ r }: { r: ReplayData }) {
  return (
    <div className="flex flex-col gap-2">
      <a href={basescanDecision(r.txHash)} target="_blank" rel="noopener noreferrer" className="tap self-start text-sm font-medium">
        The Decision log on Basescan<span aria-hidden="true"> ↗</span>
      </a>
      <p className="text-xs text-ink-2">Every step above is drawn from what Base answered your browser just now. Nothing was sent.</p>
    </div>
  );
}

const BUTTON =
  "min-h-11 cursor-pointer rounded-full border border-line-strong bg-white px-[18px] py-2.5 text-sm font-medium text-ink hover:border-ink disabled:cursor-not-allowed disabled:opacity-50";

/**
 * The replay, in a modal dialog over the page, so nothing on the page moves when it opens or grows: the transaction's
 * input, the blob decoded, keccak256 in the browser against the logged rationaleHash, the nine ticks on the Balance, the
 * Decision's stamp and its Basescan Logs tab. Every step is in the dialog at its final size from the first answer on,
 * hidden until it prints, so the dialog does not grow while it plays. Pause stops the timer and every animation inside
 * the dialog (WAAPI), and Play resumes both where they stopped; Step prints the next step, Restart plays it again. A
 * transaction that logged more than one Decision names each in the header and replays the one picked. Under reduced
 * motion it is a static list of every step, at once.
 */
export function Replay({ txHash, logIndex, onClose }: ReplayProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [state, setState] = useState<State>({ phase: "reading" });
  const [attempt, setAttempt] = useState(0);
  const [run, setRun] = useState(0);
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [still] = useState(prefersReducedMotion);
  const last = REPLAY_STEPS.length - 1;
  // The wait of the step on screen: when it started and how long it was set for, so Pause can keep what is left of it,
  // and Play waits only that, as the animations Pause held resume where they stopped (review V2: Play waited the step's
  // full dwell again). Step, Restart and a new read drop what Pause kept.
  const waiting = useRef<{ from: number; ms: number } | null>(null);
  const held = useRef<{ step: number; run: number; ms: number } | null>(null);

  useEffect(() => {
    const d = dialog.current;
    if (d && !d.open) d.showModal();
    const closed = () => onClose();
    d?.addEventListener("close", closed);
    return () => d?.removeEventListener("close", closed);
  }, [onClose]);

  useEffect(() => {
    let live = true;
    setState({ phase: "reading" });
    if (!VAULT) {
      setState({ phase: "no-vault" });
      return;
    }
    readReplays(createLedgerClient() as unknown as ReplayClient, txHash, VAULT).then(
      (replays) => {
        if (!live) return;
        const at = logIndex === undefined ? 0 : replays.findIndex((r) => r.decision!.logIndex === logIndex);
        held.current = null;
        setState({ phase: "ready", replays, at: Math.max(at, 0) });
        setStep(still ? last : 0);
        setPlaying(!still);
      },
      (e) => live && setState({ phase: "error", ...rpcFailure(e) }),
    );
    return () => {
      live = false;
    };
  }, [txHash, logIndex, attempt, still, last]);

  const replay = state.phase === "ready" ? state.replays[state.at]! : null;
  useEffect(() => {
    if (!replay || !playing) return;
    if (step >= last) {
      setPlaying(false);
      return;
    }
    const kept = held.current;
    const ms = kept && kept.step === step && kept.run === run ? kept.ms : dwell(REPLAY_STEPS[step]!, replay);
    held.current = null;
    waiting.current = { from: performance.now(), ms };
    const timer = setTimeout(() => {
      waiting.current = null;
      setStep((s) => Math.min(s + 1, last));
    }, ms);
    return () => clearTimeout(timer);
  }, [replay, playing, step, last, run]);

  // The step that prints stays in view: the dialog scrolls it up under its header (title, REPLAY plate and controls,
  // which stay at the top) when it is not wholly in view, so the Balance tips and the stamp lands where the visitor is
  // looking, on a phone as on a laptop. Restart goes back to the top. Under reduced motion every step is there at once
  // and nothing scrolls.
  const head = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const d = dialog.current;
    const li = list.current?.children[step] as HTMLElement | undefined;
    if (!replay || still || !d || !li) return;
    const box = d.getBoundingClientRect();
    const under = box.top + d.clientTop + (head.current?.offsetHeight ?? 0);
    const at = li.getBoundingClientRect();
    if (at.top >= under && at.bottom <= box.top + d.clientTop + d.clientHeight) return;
    d.scrollTo({ top: step === 0 ? 0 : d.scrollTop + at.top - under, behavior: "smooth" });
  }, [replay, still, step, run]);

  const animations = () => dialog.current?.getAnimations?.({ subtree: true }) ?? [];
  // Pause holds only what is still running, and Play resumes only what Pause held: play() on an animation that has
  // finished rewinds it, which would print every step already shown again.
  const pause = () => {
    const w = waiting.current;
    held.current = w ? { step, run, ms: Math.max(0, w.ms - (performance.now() - w.from)) } : null;
    waiting.current = null;
    setPlaying(false);
    for (const a of animations()) if (a.playState === "running") a.pause();
  };
  const play = () => {
    for (const a of animations()) if (a.playState === "paused") a.play();
    if (step >= last) restart();
    else setPlaying(true);
  };
  const next = () => {
    held.current = null;
    waiting.current = null;
    setPlaying(false);
    for (const a of animations()) a.finish();
    setStep((s) => Math.min(s + 1, last));
  };
  const restart = () => {
    held.current = null;
    waiting.current = null;
    setRun((n) => n + 1);
    setStep(0);
    setPlaying(true);
  };
  // Another Decision of the same transaction: its steps from the first, from the answers already read.
  const choose = (at: number) => {
    if (state.phase !== "ready" || at === state.at) return;
    held.current = null;
    waiting.current = null;
    setState({ ...state, at });
    setRun((n) => n + 1);
    setStep(still ? last : 0);
    setPlaying(!still);
  };
  const replays = state.phase === "ready" ? state.replays : [];

  // A child of <body>, not of the button's row: a row's column sets mono type and right alignment, which a dialog
  // inside it would inherit.
  return createPortal(
    <dialog
      ref={dialog}
      aria-labelledby="replay-title"
      aria-describedby="replay-plate"
      data-replay={state.phase}
      className="text-ink"
      style={{
        width: "min(100vw - 24px, 46rem)",
        maxWidth: "none",
        // The top margin, then 12 px under the dialog: its bottom edge and last line stay on screen.
        maxHeight: "calc(100dvh - max(12px, 4vh) - 12px)",
        margin: "max(12px, 4vh) auto auto",
        padding: 0,
        border: "1px solid var(--color-line)",
        borderRadius: 12,
        background: "var(--color-bg)",
        overflow: "auto",
        // A swipe past the dialog's end on a phone stays in the dialog instead of scrolling the page under it.
        overscrollBehavior: "contain",
      }}
    >
      {/* The backdrop dims the page enough that the dialog reads as one surface over it. A style element of the
          replay's own chunk: the site's stylesheet, which the landing loads, gains nothing. */}
      <style>{"dialog[data-replay]::backdrop{background:rgb(11 13 18 / 0.5)}"}</style>
      {/* The header stays at the top while the steps scroll under it, so the REPLAY plate is in every frame of the
          replay and Pause is always in reach. */}
      <div
        ref={head}
        className="flex flex-col gap-3 border-b border-line px-5 py-4"
        style={{ position: "sticky", top: 0, zIndex: 1, background: "var(--color-bg)" }}
      >
        <div className="flex items-center justify-between gap-4">
          <h2 id="replay-title" className="text-lg font-semibold tracking-[-0.01em] text-ink">
            Replay this Decision
          </h2>
          <button type="button" onClick={() => dialog.current?.close()} className={BUTTON}>
            Close
          </button>
        </div>
        {/* The plate wraps only between its parts, as V1's PREVIEW plate does. */}
        <p id="replay-plate" data-replay-plate="" className="font-mono text-[11px] text-ink-2">
          {REPLAY_PLATE.split(" · ").map((part, i) => (
            <span key={part}>
              {i > 0 ? " · " : null}
              <span className="whitespace-nowrap">{part}</span>
            </span>
          ))}
        </p>
        {replays.length > 1 ? (
          // A transaction that logged more than one Decision: the dialog names each, with its log and verdict, and
          // replays the one picked; the input, the blob and the hash are the transaction's, the checks and the stamp
          // that Decision's. The chips are /ledger's filter chips (DecisionTimeline), whose classes the site has.
          <div data-replay-decisions="" className="flex flex-col gap-2">
            <p className="text-sm text-ink-body">This transaction logged {formatInt(replays.length)} Decisions. Replaying:</p>
            <div role="group" aria-label="Decisions in this transaction" className="flex flex-wrap items-center gap-2">
              {replays.map((r, i) => {
                const d = r.decision!;
                const on = state.phase === "ready" && state.at === i;
                return (
                  <button
                    key={d.logIndex}
                    type="button"
                    aria-pressed={on}
                    data-replay-decision={d.logIndex}
                    onClick={() => choose(i)}
                    className={`min-h-11 cursor-pointer rounded-full border px-[18px] py-2.5 text-sm font-medium ${
                      on ? "border-ink bg-ink text-white" : "border-line-strong bg-white text-ink hover:border-ink"
                    }`}
                  >
                    Log {formatInt(d.logIndex)} · {d.allowed ? "Allowed" : "Refused"} · {d.reason}
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}
        {replay && !still ? (
          <div role="group" aria-label="Replay controls" className="flex flex-wrap items-center gap-2">
            {playing ? (
              <button type="button" onClick={pause} className={BUTTON}>
                Pause
              </button>
            ) : (
              <button type="button" onClick={play} className={BUTTON}>
                {step >= last ? "Play again" : "Play"}
              </button>
            )}
            <button type="button" onClick={next} disabled={step >= last} className={BUTTON}>
              Step
            </button>
            <button type="button" onClick={restart} className={BUTTON}>
              Restart
            </button>
            <span className="font-mono text-[12px] text-ink-2">
              Step {step + 1} of {REPLAY_STEPS.length}
            </span>
          </div>
        ) : null}
      </div>
      <p aria-live="polite" className="sr-only">
        {replay ? (still ? `Replay ready: ${REPLAY_STEPS.length} steps, all shown.` : `Step ${step + 1} of ${REPLAY_STEPS.length}: ${TITLE[REPLAY_STEPS[step]!]}`) : ""}
      </p>
      {state.phase === "reading" ? (
        <p data-replay-reading="" className="px-5 py-4 text-sm text-ink-2">
          Reading the transaction and its receipt from Base…
        </p>
      ) : state.phase === "no-vault" ? (
        <p role="alert" className="px-5 py-4 text-sm text-ink-2">
          No vault is recorded in this build&apos;s deployments table, so there is nothing to replay.
        </p>
      ) : state.phase === "error" ? (
        <div className="px-5 py-4">
          <RpcErrorCard
            title="The replay could not read this Decision from Base."
            note="Nothing was replayed; the Decision is still on Basescan."
            message={state.message}
            code={state.code}
            onRetry={() => setAttempt((n) => n + 1)}
            links={
              <a href={basescanDecision(txHash)} target="_blank" rel="noopener noreferrer" className="tap text-sm font-medium">
                The transaction on Basescan<span aria-hidden="true"> ↗</span>
              </a>
            }
          />
        </div>
      ) : (
        <ol ref={list} key={run} data-replay-steps="" aria-label="Replay steps" className="m-0 list-none p-0">
          {REPLAY_STEPS.map((id, i) => {
            const shown = i <= step;
            const live = shown && !still;
            // A step not yet shown keeps its title, quieter (ink-2 and medium weight, which still read at AA, where an
            // opacity would not), and the place of its body, so the list never grows while it plays; its body prints in
            // with the Tape's print when its turn comes (padding-left 0 inline: the tape's 10 px indent is for rows with
            // a rule, and this body has none).
            return (
              <li key={id} data-replay-step={id} data-shown={shown ? "" : undefined} className="flex flex-col gap-2 border-b border-line-soft px-5 py-4">
                <h3 className={`flex items-baseline gap-3 text-sm ${shown ? "font-semibold text-ink" : "font-medium text-ink-2"}`}>
                  <span className="font-mono text-[11px] text-ink-2">{String(i + 1).padStart(2, "0")}</span>
                  {TITLE[id]}
                  {shown ? null : <span className="sr-only"> (not yet shown)</span>}
                </h3>
                <div
                  data-fresh={live ? "" : undefined}
                  aria-hidden={shown ? undefined : true}
                  className="tape-row border-l-0"
                  style={shown ? { paddingLeft: 0 } : { paddingLeft: 0, visibility: "hidden" }}
                >
                  {id === "input" ? (
                    <InputStep r={replay!} />
                  ) : id === "blob" ? (
                    <BlobStep r={replay!} />
                  ) : id === "hash" ? (
                    <HashStep r={replay!} />
                  ) : id === "checks" ? (
                    <ChecksStep r={replay!} play={live} />
                  ) : id === "stamp" ? (
                    <StampStep r={replay!} play={live} />
                  ) : (
                    <BasescanStep r={replay!} />
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </dialog>,
    document.body,
  );
}
