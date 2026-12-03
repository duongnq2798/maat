import snapshot from "./generated/decisions-snapshot.json" with { type: "json" };
import tally from "./generated/journal-tally.json" with { type: "json" };
import { formatInt } from "./format";
import { etWhen } from "./hero-finding";

/**
 * The hero's "as of" line under the evidence key (Night Hall amendment 1, section 4 L1, item 6): the block the
 * Decisions were recorded to (content/generated/decisions-snapshot.json) and the time of the agent journal's newest
 * round this build counts (content/generated/journal-tally.json asOf), in New York time. Both are read from their
 * files, so a data refresh moves the line with the figures it dates. No-break spaces bind "New York time", so the zone
 * never wraps apart (review of PR #229).
 */
export const HERO_AS_OF = `Recorded to block ${formatInt(Number(snapshot.block))}. Agent journal as of ${etWhen(Math.floor(Date.parse(tally.asOf) / 1000))} New York time.`;
