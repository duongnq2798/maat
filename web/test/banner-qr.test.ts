// @vitest-environment node
import { Resvg } from "@resvg/resvg-js";
import jsQR from "jsqr";
import { describe, expect, it } from "vitest";
import { bannerModel, SLUGS } from "@/lib/banner/model";
import { addressPayload, isBasescanPayload, qrMatrix, qrSide, qrSvg, txPayload, type QrMatrix } from "@/lib/banner/qr";
import { QR_MODULE, QR_QUIET } from "@/lib/banner/tokens";
import { captures } from "./helpers/banner";

// A banner's QR opens a Basescan page and nothing else, and reads back: first from the encoder's own matrix, drawn here
// module by module into pixels with no renderer in between, then from resvg's drawing of the SVG the banner embeds.

const TX = "0xca9e2dfe58cea6dc033292a1733a64658e702c3de25627ee7af136d42a38bed6";
const VAULT = "0x3F956072d18ddD20d5eFb74e9CCabf8Deade699b";

/** The matrix as RGBA pixels: `module` px a module, a quiet zone of paper around it, black on white. */
function pixels(m: QrMatrix, module: number): { data: Uint8ClampedArray; side: number } {
  const side = (m.size + 2 * QR_QUIET) * module;
  const data = new Uint8ClampedArray(side * side * 4).fill(255);
  for (let r = 0; r < m.size; r++) {
    for (let col = 0; col < m.size; col++) {
      if (!m.dark[r]![col]) continue;
      for (let y = 0; y < module; y++) {
        for (let x = 0; x < module; x++) {
          const i = (((r + QR_QUIET) * module + y) * side + (col + QR_QUIET) * module + x) * 4;
          data[i] = data[i + 1] = data[i + 2] = 0;
        }
      }
    }
  }
  return { data, side };
}
const decodeMatrix = (m: QrMatrix, module: number) => {
  const { data, side } = pixels(m, module);
  return jsQR(data, side, side, { inversionAttempts: "dontInvert" })?.data ?? null;
};

describe("the payload", () => {
  it("is a Basescan tx page with the hash in lowercase, or an address page with the address as written", () => {
    expect(txPayload(TX.toUpperCase().replace("0X", "0x"))).toBe(`https://basescan.org/tx/${TX}`);
    expect(addressPayload(VAULT)).toBe(`https://basescan.org/address/${VAULT}`);
    expect(() => txPayload("0x1234")).toThrow(/not a transaction hash/);
    expect(() => addressPayload(TX)).toThrow(/not an address/);
  });

  it("is never this site, its repository, another explorer, or a Basescan page with a query or a fragment", () => {
    for (const bad of [
      "https://maatonbase.xyz/ledger",
      "https://github.com/example/repo",
      `https://etherscan.io/tx/${TX}`,
      `http://basescan.org/tx/${TX}`,
      `https://basescan.org/tx/${TX}?utm_source=x`,
      `https://basescan.org/tx/${TX}#eventlog`,
      `https://basescan.org/address/${TX}`,
      `https://sepolia.basescan.org/tx/${TX}`,
    ]) {
      expect(isBasescanPayload(bad), bad).toBe(false);
      expect(() => qrMatrix(bad), bad).toThrow(/Basescan/);
    }
  });

  it("is a Basescan page on every banner that draws a QR", () => {
    const c = captures();
    for (const slug of SLUGS) {
      const m = bannerModel(slug, c);
      expect(m.qr, slug).not.toBeNull();
      expect(isBasescanPayload(m.qr!.payload), slug).toBe(true);
    }
  });
});

describe("the matrix", () => {
  it("takes the smallest version that holds the payload at error correction M: 6 for a tx page, 5 for an address", () => {
    const tx = qrMatrix(txPayload(TX));
    const address = qrMatrix(addressPayload(VAULT));
    expect([tx.version, tx.size, qrSide(tx)]).toEqual([6, 41, 294]);
    expect([address.version, address.size, qrSide(address)]).toEqual([5, 37, 270]);
    expect(QR_MODULE).toBe(6);
  });

  it("decodes, as drawn from the encoder's own matrix, to its payload at 6, 3 and 2 px a module", () => {
    for (const payload of [txPayload(TX), addressPayload(VAULT)]) {
      const m = qrMatrix(payload);
      for (const module of [6, 3, 2]) expect(decodeMatrix(m, module), `${payload} at ${module} px`).toBe(payload);
    }
  });

  it("decodes from resvg's drawing of the SVG a banner embeds, whose every rect sits on whole pixels", () => {
    for (const payload of [txPayload(TX), addressPayload(VAULT)]) {
      const m = qrMatrix(payload);
      const svg = qrSvg(m);
      for (const x of svg.matchAll(/<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/g)) {
        expect(x.slice(1).every((v) => Number.isInteger(Number(v)) && Number(v) % QR_MODULE === 0), x[0]).toBe(true);
      }
      const img = new Resvg(svg).render();
      expect(img.width).toBe(qrSide(m));
      expect(jsQR(new Uint8ClampedArray(img.pixels), img.width, img.height, { inversionAttempts: "dontInvert" })?.data).toBe(payload);
    }
  });
});
