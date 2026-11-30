"use client";

import { useCallback, useEffect, useRef, useState, type ComponentType } from "react";
import type { Hash } from "viem";
import type { ReplayProps } from "./Replay";

type ReplayView = ComponentType<ReplayProps>;

/** The replay's chunk (./Replay.tsx), fetched once per page: on the first press, or as a pointer or focus nears it. */
let chunk: Promise<ReplayView> | null = null;
function loadReplay(): Promise<ReplayView> {
  chunk ??= import("./Replay").then(
    (m) => m.Replay,
    (e: unknown) => {
      chunk = null;
      throw e;
    },
  );
  return chunk;
}
const warm = () => void loadReplay().catch(() => {});

/**
 * "Replay this Decision" (redesign "One Balance", X1): a button that loads the replay only when asked for, with
 * import(), and opens it in a dialog over the page. `autoOpen` opens it at once, for a link to a live Decision's row
 * (/ledger#0x…). `compact` is the row's short label beside its Basescan link; the Decision pages say it in full.
 */
export function ReplayButton({ txHash, logIndex, autoOpen = false, compact = false }: { txHash: Hash; logIndex?: number; autoOpen?: boolean; compact?: boolean }) {
  const [View, setView] = useState<ReplayView | null>(null);
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const start = useCallback(() => {
    setOpen(true);
    setFailed(false);
    loadReplay().then(
      (v) => setView(() => v),
      () => {
        setOpen(false);
        setFailed(true);
      },
    );
  }, []);
  useEffect(() => {
    if (autoOpen) start();
  }, [autoOpen, start]);
  const close = useCallback(() => {
    setOpen(false);
    opener.current?.focus();
  }, []);
  const loading = open && View === null;
  const label = failed ? "Replay did not load · try again" : loading ? "Loading the replay…" : compact ? "Replay" : "Replay this Decision";
  return (
    <>
      <button
        ref={opener}
        type="button"
        aria-haspopup="dialog"
        aria-label={compact && !failed && !loading ? `Replay this Decision, transaction ${txHash.slice(0, 10)}…, from Base` : undefined}
        aria-busy={loading || undefined}
        data-replay-open={txHash}
        onClick={start}
        onPointerEnter={warm}
        onFocus={warm}
        className={
          compact
            ? "tap cursor-pointer text-accent"
            : "min-h-11 cursor-pointer self-start rounded-full border border-line-strong bg-white px-[18px] py-2.5 text-sm font-medium text-ink hover:border-ink"
        }
      >
        {label}
        {compact || failed || loading ? null : <span aria-hidden="true"> →</span>}
      </button>
      {open && View ? <View txHash={txHash} logIndex={logIndex} onClose={close} /> : null}
    </>
  );
}
