"use client";

import { type ReactNode, useState } from "react";
import type { LiveReader } from "@/lib/live/rpc";
import { LiveSnapshotContext } from "./live-context";
import { useLiveSnapshot } from "./useLiveSnapshot";

export { type LiveSnapshotValue, useLive, useLiveIfAny } from "./live-context";

/**
 * Runs exactly one useLiveSnapshot for the page (spec 2026-11-23 section 3.8) and gives it to every live surface under
 * it: the strip and its Weighing, HoldKey, the ThumbBar's lamp. Each reading also asks the vault for its preview of
 * WEIGH_INTENT at the reading's block, which the Weighing draws. HOLD is state here, and turns the hook's `active` off.
 * The context and its hooks are live-context.ts's; `reader` is for tests.
 */
export function LiveSnapshotProvider({ reader, children }: { reader?: LiveReader; children: ReactNode }) {
  const [hold, setHold] = useState(false);
  const { state, refresh, refreshing } = useLiveSnapshot({ reader, active: !hold, weigh: true });
  return <LiveSnapshotContext value={{ state, refresh, refreshing, hold, setHold }}>{children}</LiveSnapshotContext>;
}
