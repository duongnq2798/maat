"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Hash } from "viem";
import { followedAnswer } from "@/lib/chain/inbox";
import { readJournal, type JournalRead } from "@/lib/chain/ledger";
import { FOLLOW_EVERY_MS, FOLLOW_FOR_MS, type Follow } from "./follow";

export interface FollowOptions {
  /** Reads the published journal; readJournal by default. */
  read?: () => Promise<JournalRead>;
  /** Called once, when the journal has the brief's row. */
  onFound?: () => void;
  /** The least time between two reads; FOLLOW_EVERY_MS by default. Only tests set it. */
  everyMs?: number;
  /** How long to keep reading; FOLLOW_FOR_MS by default. */
  forMs?: number;
}

const hidden = () => typeof document !== "undefined" && document.visibilityState === "hidden";

/**
 * Follows brief `brief` in the public journal from the moment it is on Base (traction plan S4): one read at once, then
 * one read at least `everyMs` after the last one began, only while the tab is in view (a hidden tab reads nothing and
 * picks up when it is back), until the journal has the brief's row or `forMs` has passed since the brief landed.
 * `again()` starts a fresh window after a stop. A brief of null follows nothing.
 */
export function useBriefFollow(brief: { id: number; txHash: Hash } | null, opts: FollowOptions = {}): Follow & { again: () => void } {
  const [follow, setFollow] = useState<Follow>({ state: "idle" });
  const [run, setRun] = useState(0);
  // The latest options, so a new function from the parent neither restarts the window nor reads sooner.
  const optsRef = useRef(opts);
  optsRef.current = opts;
  const id = brief?.id ?? null;
  const txHash = brief?.txHash ?? null;

  useEffect(() => {
    if (id === null || txHash === null) {
      setFollow({ state: "idle" });
      return;
    }
    const { everyMs = FOLLOW_EVERY_MS, forMs = FOLLOW_FOR_MS } = optsRef.current;
    const read = () => (optsRef.current.read ?? readJournal)();
    const start = Date.now();
    let live = true;
    let busy = false;
    let last: number | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const clear = () => {
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
    };
    const stop = () => {
      live = false;
      clear();
      setFollow({ state: "stopped", checkedAt: last });
    };
    // The next read: a minute after the last one began, never past the window's end, and only in view.
    const schedule = () => {
      clear();
      if (!live || busy || hidden()) return;
      const t = Date.now();
      if (t - start >= forMs) return stop();
      const wait = last === null ? 0 : Math.max(0, last + everyMs - t);
      timer = setTimeout(check, Math.min(wait, start + forMs - t));
    };
    const check = async () => {
      timer = undefined;
      if (!live || busy) return;
      if (Date.now() - start >= forMs) return stop();
      busy = true;
      const at = Date.now();
      last = at;
      const r = await read().catch((e: unknown): JournalRead => ({ state: "error", message: e instanceof Error ? e.message : String(e) }));
      busy = false;
      if (!live) return;
      const found = r.state === "read" ? followedAnswer(r.rows, { id, txHash }) : null;
      if (found) {
        live = false;
        setFollow({ state: "found", found });
        optsRef.current.onFound?.();
        return;
      }
      const problem = r.state === "error" ? r.message : r.state === "absent" ? "journal/index.json is not on GitHub yet" : null;
      setFollow({ state: "watching", checkedAt: at, problem, hidden: hidden() });
      schedule();
    };
    const seen = () => {
      if (!live) return;
      setFollow((f) => (f.state === "watching" ? { ...f, hidden: hidden() } : f));
      if (hidden()) clear();
      else schedule();
    };
    setFollow({ state: "watching", checkedAt: null, problem: null, hidden: hidden() });
    document.addEventListener("visibilitychange", seen);
    schedule();
    return () => {
      live = false;
      clear();
      document.removeEventListener("visibilitychange", seen);
    };
  }, [id, txHash, run]);

  const again = useCallback(() => setRun((n) => n + 1), []);
  return { ...follow, again };
}
