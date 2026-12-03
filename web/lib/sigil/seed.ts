/**
 * The 32 bytes a sigil is drawn from (spec 2026-12-03 section 3.2). A recorded Decision's are its transaction hash,
 * lowercased, with its log index folded into bytes 0 and 6 (one feather byte, one rune byte), always, so a mark can be
 * redrawn without knowing how many Decisions its transaction holds. A simulated intent has no hash: its bytes come from
 * the scenario's share text through FNV-1a 32 and xorshift32.
 */
export function decisionSeed(hash: string, logIndex: number): Uint8Array {
  const h = hash.toLowerCase();
  if (!/^0x[0-9a-f]{64}$/.test(h)) throw new Error(`sigil: not a 32-byte hash: ${hash}`);
  const bytes = new Uint8Array(32);
  for (let i = 0; i < 32; i++) bytes[i] = parseInt(h.slice(2 + 2 * i, 4 + 2 * i), 16);
  const x = logIndex & 0xff;
  bytes[0] = bytes[0]! ^ x;
  bytes[6] = bytes[6]! ^ x;
  return bytes;
}

/** FNV-1a, 32 bits, over the text's UTF-8 bytes. */
export function fnv1a32(text: string): number {
  let h = 0x811c9dc5;
  for (const byte of new TextEncoder().encode(text)) {
    h ^= byte;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** Eight xorshift32 words (13, 17, 5) from the text's FNV-1a 32, each written little-endian. */
export function scenarioSeed(text: string): Uint8Array {
  let s = fnv1a32(text) || 1;
  const bytes = new Uint8Array(32);
  for (let w = 0; w < 8; w++) {
    s = (s ^ (s << 13)) >>> 0;
    s = (s ^ (s >>> 17)) >>> 0;
    s = (s ^ (s << 5)) >>> 0;
    bytes[4 * w] = s & 0xff;
    bytes[4 * w + 1] = (s >>> 8) & 0xff;
    bytes[4 * w + 2] = (s >>> 16) & 0xff;
    bytes[4 * w + 3] = (s >>> 24) & 0xff;
  }
  return bytes;
}
