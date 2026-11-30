// Renders the "Receipts" post banners (docs in lib/banner/model.ts and brand/banner/): every value is read from a
// committed file or a keyless Base mainnet read, the read-only verify.mjs, check-timestamp.mjs and recount.mjs runs
// are captured, and the build stops with no output when any of it disagrees with the repository. The images go to the
// build-in-public folder at the repo root, which git ignores, unless --out names another.
//
// Usage (in web/): npm run banner -- <slug|all> [--variant ink] [--out DIR] [--captures FILE]
//                  npm run banner -- capture --out FILE
//   --variant ink   also draws the dark variants the models allow (the owner's call)
//   --captures FILE draws from a saved capture instead of reading Base now
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DECODE_WIDTHS, MAX_BYTES, sheetPng, writeBanner, type BannerFiles } from "../lib/banner/export";
import { captureLive, gitStampCheck } from "../lib/banner/live";
import { bannerModel, SLUGS, type Captures, type Slug } from "../lib/banner/model";
import { REPO_ROOT, stampTable } from "../lib/banner/sources";

const USAGE = "usage: npm run banner -- <slug|all> [--variant ink] [--out DIR] [--captures FILE]\n       npm run banner -- capture --out FILE";

function args(argv: string[]) {
  const out: { target?: string; variant: "light" | "ink"; out?: string; captures?: string } = { variant: "light" };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    const value = () => {
      const v = argv[++i];
      if (v === undefined || v.startsWith("--")) throw new Error(`${a} needs a value\n${USAGE}`);
      return v;
    };
    if (a === "--variant") {
      const v = value();
      if (v !== "ink") throw new Error(`--variant takes ink\n${USAGE}`);
      out.variant = "ink";
    } else if (a === "--out") out.out = value();
    else if (a === "--captures") out.captures = value();
    else if (a.startsWith("--")) throw new Error(`unknown option ${a}\n${USAGE}`);
    else if (out.target === undefined) out.target = a;
    else throw new Error(`one target only\n${USAGE}`);
  }
  if (out.target === undefined) throw new Error(USAGE);
  return out;
}

const today = () => new Date().toISOString().slice(0, 10);

function readme(results: BannerFiles[], c: Captures, sheets: string[]): string {
  const lines = [
    "# Post banners",
    "",
    `Rendered by \`npm run banner\` (web/scripts/banner.ts) from reads made at ${c.at}, Base head block ${c.reads.head}. This folder is git-ignored.`,
    "Every value on an image is listed in its facts file with the committed file or keyless read it comes from; the",
    "build stops with no output when a live read disagrees with the repository.",
    "",
    "Re-render (in web/): `npm run banner -- all --variant ink --out <this folder>`.",
    "",
    "The -ink files are the dark variant built from the Signal tokens (ink as the ground): the owner's call, never the only output.",
    "",
    `QR codes are decoded back from the written files with jsQR at ${DECODE_WIDTHS.join(", ")} px wide (the master) and at full size (the PNG8 and the JPEG).`,
    `Every file is under ${MAX_BYTES.toLocaleString("en-US")} bytes.`,
    "",
    `Review sheets: ${sheets.map((s) => `\`${s}\``).join(", ")}.`,
    "",
  ];
  for (const r of results) {
    lines.push(`## ${r.slug}`, "", `- Post: ${r.postId}`, `- QR opens: ${r.qr ?? "no QR"}`, `- Alt text (\`${r.altFile}\`, ${r.alt.length} characters):`, "", `  > ${r.alt}`, "", `- Facts and sources: \`${r.factsFile}\``, "");
    lines.push("| File | Size | Drop | Bytes (PNG / PNG8 / JPEG) | PNG8 vs master | QR decode |", "|---|---|---|---|---|---|");
    for (const p of r.pages) {
      const qr = p.decodes.length === 0 ? "no QR" : p.decodes.map((d) => `${d.file === p.master ? d.width : d.file.endsWith(".jpg") ? "jpg" : "png8"} ${d.ok ? "ok" : d.text === null ? "not found" : "WRONG"}`).join(", ");
      lines.push(
        `| \`${p.master}\`, \`${p.png8}\`, \`${p.jpg}\` | ${p.width}x${p.height}${p.theme === "ink" ? " ink" : ""} | ${p.drop} | ${p.bytes.master} / ${p.bytes.png8} / ${p.bytes.jpg} | max ${p.png8Diff.max}, ${(p.png8Diff.share * 100).toFixed(2)}% of pixels | ${qr} |`,
      );
    }
    lines.push("", "Value sources:", "");
    const facts = JSON.parse(readFileSync(join(outDir, r.factsFile), "utf8")) as { facts: { key: string; display: string; source: string }[]; quotes: { text: string; source: string }[] };
    for (const f of facts.facts) lines.push(`- \`${f.key}\` = ${JSON.stringify(f.display)}: ${f.source}`);
    for (const q of facts.quotes) lines.push(`- quote ${JSON.stringify(q.text)}: ${q.source}`);
    lines.push("");
  }
  return `${lines.join("\n")}\n`;
}

let outDir = "";

async function main() {
  const a = args(process.argv.slice(2));
  if (a.target === "capture") {
    if (!a.out) throw new Error(`capture needs --out FILE\n${USAGE}`);
    const c = await captureLive((l) => console.log(l));
    writeFileSync(a.out, `${JSON.stringify(c, null, 2)}\n`);
    console.log(`captures written to ${a.out}`);
    return;
  }
  const slugs: readonly Slug[] = a.target === "all" ? SLUGS : SLUGS.includes(a.target as Slug) ? [a.target as Slug] : [];
  if (slugs.length === 0) throw new Error(`unknown banner ${a.target}: one of ${SLUGS.join(", ")} or all\n${USAGE}`);
  outDir = a.out ?? join(REPO_ROOT, ".superpowers/build-in-public/banners", today());
  const c: Captures = a.captures ? (JSON.parse(readFileSync(a.captures, "utf8")) as Captures) : await captureLive((l) => console.log(l));
  if (slugs.includes("prereg-stamp")) {
    // The stamp's file as git holds it at the README's commit, and that commit's time, are checked here too.
    const g = gitStampCheck();
    const t = stampTable();
    if (g.sha256 !== t.sha256 || g.committedAt !== t.committedAt) throw new Error(`git holds prereg.json at ${t.commit} as ${g.sha256} (${g.committedAt}), the README says ${t.sha256} (${t.committedAt})`);
  }
  const models = slugs.map((s) => bannerModel(s, c));
  const themes = a.variant === "ink" ? (["light", "ink"] as const) : (["light"] as const);
  const results: BannerFiles[] = [];
  for (const m of models) results.push(await writeBanner(m, c, outDir, themes, (l) => console.log(l)));
  writeFileSync(join(outDir, "captures.json"), `${JSON.stringify(c, null, 2)}\n`);
  const pages = results.flatMap((r) => r.pages.map((p) => ({ file: p.master, width: p.width, height: p.height })));
  writeFileSync(join(outDir, "sheet.png"), sheetPng(outDir, pages, [504, 320]));
  writeFileSync(join(outDir, "contact-sheet.png"), sheetPng(outDir, pages, [400], 4));
  writeFileSync(join(outDir, "README.md"), readme(results, c, ["sheet.png", "contact-sheet.png"]));
  console.log(`${results.reduce((n, r) => n + r.pages.length, 0)} pages written to ${outDir}`);
}

main().catch((e: unknown) => {
  console.error(`banner: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});
