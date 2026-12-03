import { RECORDED_SIGILS, recordedSigilSvg } from "./record";

/**
 * out/data/sigils.json (spec 3.5): each recorded Decision's inputs and its paper-tone sigil, so a builder can check a
 * mark against Basescan without running the site. The grammar itself is the docs page it names.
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
      at: s.at,
      verdict: s.verdict,
      svg: recordedSigilSvg(s, "paper", 120),
    })),
  };
}
