"use client";

import { createContext, useContext } from "react";
import { LampFace, type LampView } from "@/components/sections/weighbook-lamp";

/** /proof's read of the vault, as row 2's lamp shows it; `total` is null until a read lands. */
export interface ProofLampRead {
  status: LampView["status"];
  total: number | null;
  head: string | null;
}

/** Before ProofApp's count lands, and in the static HTML. */
export const READING_LAMP: ProofLampRead = { status: "reading", total: null, head: null };

/**
 * What /proof's count read of the vault's Decision logs, for the Weighbook under the H1: ProofApp provides it from the
 * same read as "The counts" (no extra request).
 */
export const ProofLampContext = createContext<ProofLampRead>(READING_LAMP);

/**
 * Row 2's plate on /proof. The row's counts are the ones this build records; once the page's count has read the vault's
 * Decision logs, the lamp says to which block, and how many Decisions Base holds beyond the recorded ones ("+k since
 * build"), so the plate never disagrees with the live counts further down the page. A failed read says so; the counts'
 * own error card, below, carries the retry.
 */
export function ProofLamp({ recorded }: { recorded: number }) {
  const read = useContext(ProofLampContext);
  return <LampFace view={{ status: read.status, total: read.total ?? recorded, head: read.head }} recorded={recorded} />;
}
