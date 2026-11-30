import qrcode from "qrcode-generator";
import { QR_MODULE, QR_QUIET, SIGNAL } from "./tokens";

// The banner's QR code: byte mode, error correction M, the smallest version that holds the payload, drawn as integer
// modules with a 4-module quiet zone of paper. Its payload is always a Basescan page, never this site or its repo, so a
// stranger checks the record on an explorer we do not run. test/banner-qr.test.ts decodes the matrix and the drawing.

const BASESCAN = "https://basescan.org";
const TX = /^0x[0-9a-f]{64}$/;
const ADDRESS = /^0x[0-9a-fA-F]{40}$/;

/** "https://basescan.org/tx/<hash>": the hash in lowercase, with no query, fragment or tracker. */
export function txPayload(hash: string): string {
  const h = hash.toLowerCase();
  if (!TX.test(h)) throw new Error(`not a transaction hash: ${hash}`);
  return `${BASESCAN}/tx/${h}`;
}

/** "https://basescan.org/address/<address>", the address as deployments/README.md writes it. */
export function addressPayload(address: string): string {
  if (!ADDRESS.test(address)) throw new Error(`not an address: ${address}`);
  return `${BASESCAN}/address/${address}`;
}

/** The payload of a QR a banner may draw: a Basescan tx or address page, and nothing else. */
export function isBasescanPayload(payload: string): boolean {
  const m = /^https:\/\/basescan\.org\/(tx|address)\/(0x[0-9a-fA-F]+)$/.exec(payload);
  if (!m) return false;
  return m[1] === "tx" ? TX.test(m[2]!) : ADDRESS.test(m[2]!);
}

export interface QrMatrix {
  payload: string;
  version: number;
  /** Modules per side, without the quiet zone. */
  size: number;
  /** dark[row][col]. */
  dark: boolean[][];
}

/** The QR of `payload` at error correction M, in byte mode, at the smallest version (1-10) that holds it. */
export function qrMatrix(payload: string): QrMatrix {
  if (!isBasescanPayload(payload)) throw new Error(`a banner QR opens a Basescan tx or address page, not ${payload}`);
  for (let version = 1; version <= 10; version++) {
    const qr = qrcode(version as Parameters<typeof qrcode>[0], "M");
    qr.addData(payload, "Byte");
    try {
      qr.make();
    } catch {
      continue;
    }
    const size = qr.getModuleCount();
    const dark = Array.from({ length: size }, (_, r) => Array.from({ length: size }, (_, c) => qr.isDark(r, c)));
    return { payload, version, size, dark };
  }
  throw new Error(`${payload} does not fit a version 10 QR code`);
}

/** The drawn side in px: the modules and the quiet zone on both sides. */
export const qrSide = (m: QrMatrix, module = QR_MODULE) => (m.size + 2 * QR_QUIET) * module;

/**
 * The QR as a standalone SVG: a paper square, then one ink rect per run of dark modules in a row, on whole pixels with
 * crisp edges, so a PNG of it decodes at any integer scale.
 */
export function qrSvg(m: QrMatrix, module = QR_MODULE): string {
  const side = qrSide(m, module);
  const rects: string[] = [];
  for (let r = 0; r < m.size; r++) {
    let c = 0;
    while (c < m.size) {
      if (!m.dark[r]![c]) {
        c++;
        continue;
      }
      const start = c;
      while (c < m.size && m.dark[r]![c]) c++;
      rects.push(`<rect x="${(start + QR_QUIET) * module}" y="${(r + QR_QUIET) * module}" width="${(c - start) * module}" height="${module}"/>`);
    }
  }
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${side}" height="${side}" viewBox="0 0 ${side} ${side}" shape-rendering="crispEdges">` +
    `<rect width="${side}" height="${side}" fill="${SIGNAL.paper}"/><g fill="${SIGNAL.ink}">${rects.join("")}</g></svg>`
  );
}
