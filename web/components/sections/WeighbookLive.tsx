"use client";

import { useVault } from "./VaultDecisions";
import { LampFace, lampWords } from "./weighbook-lamp";

export { lampWords };

/**
 * Row 2's plate on the landing, its lamp: whether the row's counts are the ones this build records, read from Base now,
 * or kept because Base could not be read. It reads the landing's one vault read (VaultDecisionsProvider), so it adds no
 * request. The words and the face are weighbook-lamp.tsx's, which /proof's lamp shares.
 */
export function WeighbookLive({ recorded }: { recorded: number }) {
  const view = useVault();
  return <LampFace view={view} recorded={recorded} retry={view.retry} />;
}
