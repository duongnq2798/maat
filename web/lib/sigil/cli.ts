import { parseArgs } from "node:util";
import { ACTIONS, type ActionName } from "../../content/decisions";
import type { ReasonAt } from "../../content/reasons";
import { RECORDED_SIGILS, recordedSigilSvg } from "./record";
import { decisionSeed } from "./seed";
import { PALETTE } from "../../brand/mark";
import { briefParts, briefShape } from "./brief";
import { sigilShape, type SigilKind } from "./shape";
import { partsSvg, sigilSvg, type SigilTone } from "./svg";

const USAGE = [
  "usage: npm run sigil -- <n>",
  "       npm run sigil -- --hash <0x…> [--log-index <i>] --kind <allowed|refused|bill> --action <ACTION> [--check <1-9> | --after <0|7|9>]",
  "       npm run sigil -- --hash <0x…> [--log-index <i>] --kind brief   (a brief's mark: its Brief log's hash and index)",
  "       either form takes [--tone night|paper] [--size <px>] (default night, 120)",
].join("\n");

const KINDS: readonly SigilKind[] = ["allowed", "refused", "bill", "brief"];

/** The CLI's logic: argv after the script name → one SVG string. Throws with a message on anything it cannot draw. */
export function sigilFromArgs(argv: readonly string[]): string {
  const { values, positionals } = parseArgs({
    args: [...argv],
    allowPositionals: true,
    options: {
      hash: { type: "string" },
      "log-index": { type: "string" },
      kind: { type: "string" },
      action: { type: "string" },
      check: { type: "string" },
      after: { type: "string" },
      tone: { type: "string" },
      size: { type: "string" },
    },
  });
  const tone = (values.tone ?? "night") as SigilTone;
  if (tone !== "night" && tone !== "paper") throw new Error(`--tone must be night or paper\n${USAGE}`);
  const size = Number(values.size ?? 120);
  if (!Number.isInteger(size) || size < 8) throw new Error(`--size must be a whole number of px, 8 or more\n${USAGE}`);

  if (positionals.length === 1 && values.hash === undefined) {
    const n = Number(positionals[0]);
    const s = RECORDED_SIGILS.find((x) => x.n === n);
    if (!s) throw new Error(`no recorded Decision ${positionals[0]} (the record has 1 to ${RECORDED_SIGILS.length})`);
    return recordedSigilSvg(s, tone, size);
  }
  if (values.hash === undefined) throw new Error(USAGE);

  const kind = values.kind as SigilKind;
  if (!KINDS.includes(kind)) throw new Error(`--kind must be one of ${KINDS.join(", ")}\n${USAGE}`);
  const action = values.action as ActionName | undefined;
  if (kind !== "brief" && !(ACTIONS as readonly string[]).includes(action ?? "")) throw new Error(`--action must be one of ${ACTIONS.join(", ")}\n${USAGE}`);
  let at: ReasonAt | undefined;
  if (values.check !== undefined) at = { check: Number(values.check) };
  else if (values.after !== undefined) at = { after: Number(values.after) };
  if (kind === "refused" && !at) throw new Error(`a refused mark needs --check or --after\n${USAGE}`);
  const logIndex = Number(values["log-index"] ?? 0);
  if (!Number.isInteger(logIndex) || logIndex < 0) throw new Error(`--log-index must be a whole number, 0 or more
${USAGE}`);
  const seed = decisionSeed(values.hash, logIndex);
  if (kind === "brief") return partsSvg("brief", briefParts(briefShape(seed, size), tone, PALETTE), size);
  return sigilSvg(sigilShape({ seed, kind, action: action!, ...(at ? { at } : {}), size }), tone, size);
}
