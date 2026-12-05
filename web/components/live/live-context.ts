import { createContext, useContext } from "react";
import type { LiveState } from "@/lib/live/freshness";

/** What every live surface on a page reads: the one snapshot, its refresh, and HOLD. */
export interface LiveSnapshotValue {
  state: LiveState;
  refresh: () => void;
  refreshing: boolean;
  /** True while the visitor holds the reading (HoldKey): no read, no timer, a frozen frame. */
  hold: boolean;
  setHold: (hold: boolean) => void;
}

/**
 * The page's one live snapshot, as LiveSnapshotProvider gives it. The context and its two hooks live apart from the
 * provider so that a surface which only reads it (the landing's ThumbBar, on a page with no provider since the paper
 * redesign) does not bring the provider's reader, its RPC client and the vault's checks into that page's JavaScript.
 */
export const LiveSnapshotContext = createContext<LiveSnapshotValue | null>(null);

/** The page's live snapshot. Throws outside a LiveSnapshotProvider: a live surface must never start a loop of its own. */
export function useLive(): LiveSnapshotValue {
  const live = useContext(LiveSnapshotContext);
  if (live === null) throw new Error("useLive needs a LiveSnapshotProvider above it");
  return live;
}

/** The page's live snapshot, or null where no provider runs (a page that reads no chain shows its unlit frame). */
export function useLiveIfAny(): LiveSnapshotValue | null {
  return useContext(LiveSnapshotContext);
}
