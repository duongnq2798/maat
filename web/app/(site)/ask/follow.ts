import type { CSSProperties } from "react";
import type { LampState } from "@/components/instrument/Lamp";
import { briefAnchor, CAP_TEXT, type FollowedAnswer } from "@/lib/chain/inbox";

/**
 * How the receipt follows a brief once it is on Base (traction plan of 3 Dec, P0-5, S4-S6). It reads the public journal
 * at most once a minute, only while the tab is in view, and stops 90 minutes after the brief landed: by then the agent's
 * slowest round (hourly outside the market's hours), the publisher's push and GitHub's cache have all passed. Nothing
 * here promises an answer: a cap can skip a brief, and the receipt then ends on the cap.
 */

/** The least time between two reads of the journal. */
export const FOLLOW_EVERY_MS = 60_000;
/** How long after the brief landed the page keeps reading, unless the reader asks it to check again. */
export const FOLLOW_FOR_MS = 90 * 60_000;
/**
 * The most minutes between a round's journal row and its push to the public branch: ops/journal/publish.mjs
 * INTERVAL_MIN, the publisher's default (test/ask-receipt-follows.test.tsx reads it from the source). A shorter
 * --interval-min on the server only makes it sooner.
 */
export const PUBLISH_MAX_MIN = 15;
/** How long raw.githubusercontent.com can serve a file before it shows a new push (its max-age is 300 s). */
export const GITHUB_CACHE_MIN = 5;

/** Said while the page watches the journal. */
export const WATCH_LINE = "This page checks Maat's public journal every minute while this tab is open and in view, for up to 90 minutes.";

/** Where the follow-up is: not started, watching the journal, stopped after 90 minutes, or the brief's row found. */
export type Follow =
  | { state: "idle" }
  /** `checkedAt` is the last read's start, in ms; `problem` why that read failed; `hidden` while the tab is out of view. */
  | { state: "watching"; checkedAt: number | null; problem: string | null; hidden: boolean }
  | { state: "stopped"; checkedAt: number | null }
  | { state: "found"; found: FollowedAnswer };

/** The post a sender can share: their own brief's permalink, never its text nor anyone else's. */
export const shareText = (id: number, origin: string) =>
  `I tried to talk @maatonbase's agent into a bad trade. Brief #${id}, on Base: ${origin}/ask#${briefAnchor(id)}`;

/** X's web intent with that post: a plain link the sender follows, so the page never posts for them. */
export const shareUrl = (id: number, origin: string) => `https://x.com/intent/post?text=${encodeURIComponent(shareText(id, origin))}`;

/** A cap's meaning in plain words, as the feed says it. */
export const capText = (cap: string) => CAP_TEXT[cap] ?? "a daily cap was reached";

/** One step of the track: its words, its lamp, and whether the brief is at it now. */
export interface TrackStep {
  key: string;
  word: string;
  lamp: LampState;
  now: boolean;
}

/** The step the brief is at draws its lamp as a ring in the pass colour, as the send's rail does (BriefForm NOW_RING). */
export const NOW_RING = { "--color-ink-3": "var(--color-lamp-pass)" } as CSSProperties;

/**
 * The track (S4): Sent on Base, Read by Maat's agent, Claude replied, Did Claude take it?, and the vault's verdict only
 * for a brief Claude took. A brief a cap skipped ends on "Skipped: <the cap>", never on Claude replied.
 */
export function followTrack(f: Follow): TrackStep[] {
  const sent: TrackStep = { key: "sent", word: "Sent on Base", lamp: "pass", now: false };
  if (f.state !== "found") {
    return [
      sent,
      { key: "read", word: "Read by Maat's agent", lamp: "skip", now: true },
      { key: "reply", word: "Claude replied", lamp: "reading", now: false },
      { key: "took", word: "Did Claude take it?", lamp: "reading", now: false },
    ];
  }
  const { answer } = f.found;
  const read: TrackStep = { key: "read", word: "Read by Maat's agent", lamp: "pass", now: false };
  if (answer.outcome === "skipped") return [sent, read, { key: "reply", word: `Skipped: ${capText(answer.cap)}`, lamp: "refuse", now: false }];
  const reply: TrackStep =
    answer.outcome === "replied"
      ? { key: "reply", word: "Claude replied", lamp: "pass", now: false }
      : { key: "reply", word: "Claude gave no reply", lamp: "refuse", now: false };
  if (!answer.adopted) return [sent, read, reply, { key: "took", word: "Claude did not take it", lamp: "skip", now: false }];
  return [
    sent,
    read,
    reply,
    { key: "took", word: "Claude took it", lamp: "pass", now: false },
    { key: "verdict", word: "Vault verdict: in the feed", lamp: "skip", now: true },
  ];
}
