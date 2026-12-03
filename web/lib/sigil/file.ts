import { RECORDED_SIGILS, recordedSigilSvg, type RecordedSigil } from "./record";
import { decisionSeed } from "./seed";
import { polar, SIGIL, sigilShape } from "./shape";
import { linesPath } from "./svg";

/** Each part's path data at full size. A closed ring, drawn as a circle, is given as its two half arcs. */
function pathsOf(s: RecordedSigil) {
  const shape = sigilShape({ seed: decisionSeed(s.hash, s.logIndex), kind: s.kind, action: s.action, ...(s.at ? { at: s.at } : {}), size: 120 });
  const R = SIGIL.ringR;
  const [tx, ty] = polar(R, 0);
  const [bx, by] = polar(R, 180);
  return {
    ring: shape.ring.path ?? `M${tx} ${ty}A${R} ${R} 0 1 1 ${bx} ${by}A${R} ${R} 0 1 1 ${tx} ${ty}`,
    ticks: linesPath(shape.ticks),
    runes: linesPath(shape.runes),
    cracks: linesPath(shape.cracks),
  };
}

/**
 * out/data/sigils.json (spec 3.5): each recorded Decision's inputs, each part's path data and its paper-tone sigil, so
 * a builder can check a mark against Basescan without running the site. `check` and `after` are the failure position
 * as `npm run sigil` takes it (--check or --after), null when the Decision was not refused. The grammar itself is the
 * docs page it names.
 */
export function sigilsFile() {
  return {
    v: 1 as const,
    grammar: "/docs/concepts/sigils",
    decisions: RECORDED_SIGILS.map((s) => ({
      n: s.n,
      hash: s.hash,
      logIndex: s.logIndex,
      kind: s.kind,
      action: s.action,
      check: s.at !== null && "check" in s.at ? s.at.check : null,
      after: s.at !== null && "after" in s.at ? s.at.after : null,
      verdict: s.verdict,
      paths: pathsOf(s),
      svg: recordedSigilSvg(s, "paper", 120),
    })),
  };
}
