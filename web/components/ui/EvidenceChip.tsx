import { EVIDENCE, evidenceOf, type Surface } from "@/content/evidence";

/**
 * The evidence chip (story plan of 2026-12-03, P0-6): REAL, REHEARSAL or SIMULATION in words, then its plain gloss, so
 * the kind is never told by colour alone. Its ring says it again by shape (app/globals.css .ev): a filled dot for real,
 * a hollow one for a rehearsal, a dashed ring for a simulation. Its colours are the semantic tokens, so the night remap
 * applies. The kind comes from the surface (content/evidence.ts), never from the caller. `gloss={false}` prints the word
 * alone, where a label beside it already says the rest ("fork replay / dry-run, not a live Decision").
 */
export function EvidenceChip({ surface, gloss = true }: { surface: Surface; gloss?: boolean }) {
  const kind = evidenceOf(surface);
  const { word, gloss: words } = EVIDENCE[kind];
  return (
    <span data-evidence={kind} className="ev">
      {word}
      {gloss ? <span>{` · ${words}`}</span> : null}
    </span>
  );
}
