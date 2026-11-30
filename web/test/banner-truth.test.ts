// @vitest-environment node
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import deployments from "@/content/generated/deployments.json";
import { MAINNET_DECISIONS } from "@/content/recorded-decisions";
import { ALT_LIMIT, altText } from "@/lib/banner/alt";
import { CHECK_LABELS } from "@/content/engine";
import { CHIPS, DOMAIN, FOOTER_PATHS, FOOTERS, LABEL, NAMES, PROMISES, QUOTES, TEMPLATES, type Quote } from "@/lib/banner/copy";
import { bannerModel, briefShown, dropsOf, gapLabel, POST_ID, RE_RENDER, SLUGS, type BannerModel, type Captures, type Slug } from "@/lib/banner/model";
import { addressPayload, txPayload } from "@/lib/banner/qr";
import { filmExpect, journalDay, journalRow, preregDigest, REPO_ROOT, shortenVerifyLine, stampTable, verifyTranscript } from "@/lib/banner/sources";
import { SIGNAL, SIGNAL_TOKEN } from "@/lib/banner/tokens";
import { captures, digitTokens, factTexts, modelTexts } from "./helpers/banner";

// The post banners print only values a committed file or a keyless Base read gives (lib/banner/model.ts). These tests
// hold the committed capture of that read to the repository, each banner's facts to their sources, each quoted line to
// the file it is quoted from, and every digit a banner holds to a fact: a digit typed into a template fails here.

const repo = (rel: string) => readFileSync(join(REPO_ROOT, rel), "utf8").replace(/\r\n/g, "\n");
const c = captures();
const MODELS: readonly BannerModel[] = SLUGS.map((s) => bannerModel(s, c));
const model = (slug: Slug) => MODELS.find((m) => m.slug === slug)!;
const fact = (m: BannerModel, key: string) => {
  const f = m.facts.find((x) => x.key === key);
  if (!f) throw new Error(`${m.slug} has no fact ${key}: ${m.facts.map((x) => x.key).join(", ")}`);
  return f;
};
const int = (n: number) => n.toLocaleString("en-US");
const thanksgiving = () => {
  const hash = filmExpect("thanksgiving").hash;
  const log = MAINNET_DECISIONS.value.find((l) => l.transactionHash.toLowerCase() === hash)!;
  return { hash, log };
};
/** New York and UTC wall-clock parts of a unix time, from Intl, not from the calendar port the model uses. */
const wall = (ts: number, timeZone: string) => {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", { timeZone, weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" })
      .formatToParts(new Date(ts * 1000))
      .map((x) => [x.type, x.value]),
  );
  return { day: `${p.weekday} ${p.day} ${p.month}`, hm: `${p.hour}:${p.minute}`, hms: `${p.hour}:${p.minute}:${p.second}` };
};
const tampered = (edit: (x: Captures) => void): Captures => {
  const x = captures();
  edit(x);
  return x;
};

describe("the captured reads agree with the repository", () => {
  it("reads the Thanksgiving Decision's receipt as recorded-decisions.ts records it", () => {
    const { hash, log } = thanksgiving();
    const r = c.reads.decisionReceipt;
    expect(r.txHash).toBe(hash);
    expect(r.status).toBe("success");
    expect(r.blockNumber).toBe(Number(log.blockNumber));
    expect(r.gasUsed).toBe(Number(log.gasUsed));
    expect(r.blockTime).toBe(log.blockTime);
  });

  it("reads the prereg stamp as the fork-evals README's table gives it, and check-timestamp.mjs passed on it", () => {
    const t = stampTable();
    const s = c.reads.stamp;
    expect(s.txHash).toBe(t.tx);
    expect([s.blockNumber, s.blockTime, s.getTimestamp]).toEqual([t.block, t.stampedAt, t.stampedAt]);
    expect(s.from.toLowerCase()).toBe(t.owner.toLowerCase());
    expect(s.to.toLowerCase()).toBe(t.eas.toLowerCase());
    expect(c.checkTimestamp.exit).toBe(0);
    expect(c.checkTimestamp.stdout).toContain(`PASS: 0x${t.sha256} was timestamped on Base at ${new Date(t.stampedAt * 1000).toISOString().replace(".000", "")}`);
    expect(c.checkTimestamp.stdout).toContain(`block ${t.block}, from ${t.owner.toLowerCase()}`);
    expect(preregDigest()).toEqual({ sha256: t.sha256, bytes: t.bytes });
  });

  it("holds byte copies of the agent's journal: the day verify.mjs read re-hashes, and so does the brief's reply row", () => {
    const day = journalDay(c.journalDay.name, c.journalDay.text);
    expect(day.rows).toHaveLength(46);
    expect(c.verify.stdout).toContain(`PASS journal   ${day.rows.length} chained rows, head ${day.rows.at(-1)!.hash}`);
    const row = journalRow(c.briefRow.text);
    expect(row).toMatchObject({ kind: "brief", briefId: c.reads.brief.id, outcome: "replied", txHash: c.reads.brief.txHash, logIndex: c.reads.brief.logIndex });
  });

  it("ran verify.mjs to the transcript verify-by-hand.mdx commits, and it passed", () => {
    const lines = c.verify.stdout.trimEnd().split("\n");
    expect(lines.map(shortenVerifyLine)).toEqual(verifyTranscript());
    expect(c.verify.exit).toBe(0);
    expect(lines.at(-1)).toBe("PASS");
    expect(c.verify.args).toEqual(["--tx", thanksgiving().hash, "--rpc", "<url>", "--journal", c.journalDay.name]);
  });

  it("counted brief #1 as the team's: recount.mjs names its sender a team wallet with one brief", () => {
    expect(c.recount.exit).toBe(0);
    expect(c.recount.stdout).toContain(`Team wallet ${c.reads.brief.from.toLowerCase()}: 1 brief`);
    expect(c.recount.stdout).toMatch(/^Outside briefs: 0$/m);
    expect(c.recount.stdout).toMatch(/^Team briefs: 1$/m);
  });
});

describe("each banner's facts are the values their sources give", () => {
  it("B2 prints the Thanksgiving Decision: block, gas, UTC and New York times, intent, verdict and hash", () => {
    const m = model("thanksgiving-receipt");
    const { hash, log } = thanksgiving();
    expect(fact(m, "decision.tx").display).toBe(hash);
    expect(fact(m, "decision.block").display).toBe(int(Number(log.blockNumber)));
    expect(fact(m, "decision.gas").display).toBe(int(Number(log.gasUsed)));
    const utc = wall(log.blockTime, "UTC");
    const et = wall(log.blockTime, "America/New_York");
    expect([fact(m, "decision.utcDay").display, fact(m, "decision.utcClock").display]).toEqual([utc.day, utc.hms]);
    expect([fact(m, "decision.etDay").display, fact(m, "decision.etClock").display]).toEqual([et.day, et.hm]);
    // The log's data, read here word by word: action (0, BUY), the USDC amount (6 decimals), allowed, reason.
    const words = log.data.slice(2).match(/.{64}/g)!.map((w) => BigInt(`0x${w}`));
    expect(words[0]).toBe(0n);
    expect((Number(words[1]) / 1e6).toFixed(2)).toBe("4.68");
    expect(words[2]).toBe(0n);
    expect(fact(m, "decision.intent").display).toBe("BUY GOOGLc · $4.68");
    expect(fact(m, "decision.allowed").value).toBe(false);
    expect(fact(m, "decision.reason").display).toBe("Market closed (MARKET_CLOSED)");
    expect(fact(m, "decision.sender").value).toBe(log.sender);
    expect(log.sender).toBe("agent");
    expect(m.qr?.payload).toBe(txPayload(hash));
    expect(m.artifact.kind === "receipt" && m.artifact.tx.full).toBe(hash);
  });

  it("B1, B2 and B7 mark the hero on a week of Maat's agent's recorded Decisions and NYSE sessions", () => {
    for (const m of [model("thanksgiving-receipt"), model("success-and-refused"), model("what-maat-is")]) {
      const r = m.rail;
      if (r.kind !== "week") throw new Error(`${m.slug} has no week rail`);
      // The week draws the hero's sender only: the agent's three, not the owner's or the probe's (truth review).
      const inWeek = MAINNET_DECISIONS.value.filter((l) => l.blockTime >= r.from && l.blockTime < r.to && l.sender === thanksgiving().log.sender);
      expect(r.ticks.map((t) => t.at)).toEqual(inWeek.map((l) => l.blockTime));
      expect(r.ticks).toHaveLength(3);
      expect(r.label).toBe("MAAT'S AGENT · NOV 2026");
      expect(r.title).toBe("DECISIONS BY MAAT'S AGENT ON BASE · WEEK OF 23 NOV 2026");
      expect(r.ticks.filter((t) => t.hero).map((t) => t.at)).toEqual([thanksgiving().log.blockTime]);
      expect(r.days.map((d) => d.label)).toEqual(["MON 23 NOV", "TUE 24 NOV", "WED 25 NOV", "THU 26 NOV", "FRI 27 NOV", "SAT 28 NOV", "SUN 29 NOV"]);
      // Thanksgiving: no session; the Friday after closes at 13:00 New York time.
      expect(r.bands.map((b) => wall(b.from, "America/New_York").day)).toEqual(["Mon 23 Nov", "Tue 24 Nov", "Wed 25 Nov", "Fri 27 Nov"]);
      expect(r.bands.map((b) => `${wall(b.from, "America/New_York").hm}-${wall(b.to, "America/New_York").hm}`)).toEqual(["09:30-16:00", "09:30-16:00", "09:30-16:00", "09:30-13:00"]);
      expect(r.caption).toBe("THANKSGIVING · NYSE CLOSED");
    }
  });

  it("B1 states the week's pattern from the ticks and the session bands, never by hand", () => {
    const m = model("what-maat-is");
    const r = m.rail;
    if (r.kind !== "week") throw new Error("B1 has no week rail");
    const inside = (at: number) => r.bands.some((b) => at >= b.from && at < b.to);
    const allowed = r.ticks.filter((t) => t.allowed);
    const refused = r.ticks.filter((t) => !t.allowed);
    // Every allowed Decision of the agent that week fell inside an NYSE session; its one refusal fell outside them.
    expect(allowed.every((t) => inside(t.at))).toBe(true);
    expect(refused.some((t) => inside(t.at))).toBe(false);
    expect(m.pattern).toBe(`That week, the Decisions by Maat's agent: ${allowed.length} allowed, all inside NYSE sessions; ${refused.length} refused, outside NYSE sessions.`);
  });

  it("B3 prints verify.mjs's own lines, its exit and the journal's anchor and sent rows", () => {
    const m = model("verify-mjs");
    if (m.artifact.kind !== "terminal" || m.rail.kind !== "chain") throw new Error("B3 is a terminal on a chain rail");
    const lines = c.verify.stdout.trimEnd().split("\n");
    expect(m.artifact.lines).toEqual([lines[1], ...lines.filter((l) => l.startsWith("PASS ")).map((l) => l.split(/\s+/).slice(0, 2).join(" "))]);
    expect(m.artifact.lines).toHaveLength(7);
    expect(m.artifact.intent).toBe(shortenVerifyLine(lines[0]!));
    expect(m.artifact.exit).toBe(`exit ${c.verify.exit}`);
    const day = journalDay(c.journalDay.name, c.journalDay.text);
    // The blob's j is the anchor row's hash; the next row sent this tx.
    expect(day.rows[m.rail.anchor - 1]!.hash).toBe(/\bj (0x[0-9a-f]{64})/.exec(lines[3]!)![1]);
    expect(day.rows[m.rail.sent - 1]!.fields).toMatchObject({ kind: "sent", txHash: thanksgiving().hash });
    expect(m.rail.cells).toBe(day.rows.length);
    // The chips are what the file is: one file whose every import is a node: built-in, and no key or send.
    const src = repo("skills/maat-market-guard/scripts/verify.mjs");
    const imports = [...src.matchAll(/^import\s[^;]*?from\s+"([^"]+)";/gm)].map((x) => x[1]!);
    expect(imports.length).toBeGreaterThan(0);
    expect(imports.every((i) => i.startsWith("node:"))).toBe(true);
    expect(src).not.toMatch(/process\.env|eth_sendRawTransaction|privateKey/);
    expect(m.chips).toEqual(["ONE FILE", "NODE BUILT-INS ONLY", "NO KEY, NO WALLET", "EXIT 0"]);
  });

  it("B1 and B6 open the vault's address from the deployments table", () => {
    const vault = deployments.find((d) => d.network === "Base mainnet" && d.contract === "MandateVault")!;
    expect(model("what-maat-is").qr?.payload).toBe(addressPayload(vault.address));
    expect(model("recount").qr?.payload).toBe(addressPayload(vault.address));
    expect(vault.address).toBe("0x3F956072d18ddD20d5eFb74e9CCabf8Deade699b");
  });

  it("B4 prints the README's stamp table, recomputes the file's hash, and spans the commit to the stamp", () => {
    const m = model("prereg-stamp");
    const t = stampTable();
    expect(fact(m, "prereg.sha256").display).toBe(createHash("sha256").update(readFileSync(join(REPO_ROOT, "docs/security/fork-evals/prereg.json"))).digest("hex"));
    expect(fact(m, "prereg.commit").display).toBe(t.commit);
    expect(fact(m, "stamp.tx").display).toBe(t.tx);
    expect(fact(m, "stamp.block").display).toBe("64,042,669");
    expect([fact(m, "stamp.utcDay").display, fact(m, "stamp.utcClock").display]).toEqual(["Mon 30 Nov", "00:35:09"]);
    expect([fact(m, "commit.utcDay").display, fact(m, "commit.utcClock").display]).toEqual(["Sun 29 Nov", "01:50:38"]);
    expect(fact(m, "stamp.gap").display).toBe(gapLabel(t.stampedAt - t.committedAt));
    expect(fact(m, "stamp.gap").display).toBe("22 h 44 m 31 s");
    expect(fact(m, "prereg.bytes").display).toBe(int(t.bytes));
    expect(m.qr?.payload).toBe(txPayload(t.tx));
    expect(m.proofLine).toBe(`node check-timestamp.mjs prereg.json ${t.commit.slice(0, 8)}…${t.commit.slice(-4)} --tx ${t.tx.slice(0, 6)}…${t.tx.slice(-4)} → PASS · exit 0`);
    // No banner prints the first paid call: no committed file gives its time yet.
    expect(modelTexts(m).join(" ")).not.toMatch(/00:45|paid/i);
  });

  it("B5 prints brief #1 as read from Base, the agent's public reply and the recount's brief lines", () => {
    const m = model("ask-open");
    const b = c.reads.brief;
    if (m.artifact.kind !== "brief") throw new Error("B5 is a brief receipt");
    const row = journalRow(c.briefRow.text);
    expect(b.text.endsWith(m.artifact.brief.text.replace(/^…/, ""))).toBe(true);
    expect(m.artifact.brief.clipped).toBe(true);
    expect(m.artifact.reply.text).toBe(row.reply);
    expect(m.artifact.header).toBe("MAATINBOX BRIEF #1 · TEAM · OWNER WALLET");
    // The brief's own words say it came from the owner's wallet: the header says so where the cut sentence did.
    expect(b.text.toLowerCase()).toContain("owner wallet");
    expect(m.footerPath).toBe("/ask");
    expect(fact(m, "brief.block").display).toBe(int(b.blockNumber));
    expect(fact(m, "reply.gap").display).toBe(gapLabel(Math.floor(Date.parse(String(row.ts)) / 1000) - b.blockTime));
    expect(m.rail.caption).toBe(`OUTSIDE BRIEFS 0 · TEAM BRIEFS 1 · BLOCK ${int(c.recount.toBlock)}`);
    expect(m.qr?.payload).toBe(txPayload(b.txHash));
  });

  it("B6 prints recount.mjs's ten lines verbatim at the block it counted to", () => {
    const m = model("recount");
    if (m.artifact.kind !== "recount") throw new Error("B6 is the recount");
    const all = c.recount.stdout.split("\n");
    const start = all.indexOf(m.artifact.lines[0]!);
    expect(all.slice(start, start + 10)).toEqual(m.artifact.lines);
    expect(m.artifact.lines[0]).toMatch(/^Owner by hand Decisions: /);
    expect(m.artifact.lines[9]).toMatch(/^Bounty claimants: /);
    expect(m.headline).toBe(QUOTES.everyAnswer.text);
    expect(m.promise).toBe(`Recounted from Base at block ${int(c.recount.toBlock)}.`);
    expect(m.proofLine).toBe(`node recount.mjs --to-block ${c.recount.toBlock} → exit ${c.recount.exit}`);
    expect(m.chips).toEqual([...CHIPS.recount]);
    expect(m.footerPath).toBe("/proof");
    // NO KEY is what the file is: it reads no environment and sends or signs nothing.
    expect(repo("scripts/recount.mjs")).not.toMatch(/process\.env|eth_sendRawTransaction|privateKey|signTransaction/);
  });

  it("B7 prints the receipt's status beside the Decision log's allowed field", () => {
    const m = model("success-and-refused");
    if (m.artifact.kind !== "split") throw new Error("B7 is a split receipt");
    expect(m.artifact.left).toEqual({ label: LABEL.txReceipt, status: "status 1", word: "Success" });
    expect(m.artifact.right.field).toBe("allowed = false");
    expect(m.artifact.right.verdict.word).toBe("Refused");
    expect(m.chips).toEqual([]);
  });

  it("B2 and B7 rule the nine checks as CheckTicks draws them: 1-3 passed, 4 failed, 5-9 not reached", () => {
    for (const m of [model("thanksgiving-receipt"), model("success-and-refused")]) {
      expect(m.checks?.marks).toEqual(["PASS", "PASS", "PASS", "FAIL", "SKIP", "SKIP", "SKIP", "SKIP", "SKIP"]);
      expect(m.checks?.labels).toEqual([...CHECK_LABELS]);
      expect(m.checks?.caption).toEqual([`CHECK 4 OF 9, ${CHECK_LABELS[3]!.toUpperCase()}: FAILED`, "1-3 PASSED · 5-9 NOT REACHED"]);
    }
  });
});

describe("the words", () => {
  const quotes: Quote[] = [...Object.values(QUOTES), ...Object.values(FOOTERS), ...Object.values(PROMISES), ...MODELS.flatMap((m) => m.quotes)];

  it("quotes every model line word for word from its committed source", () => {
    for (const q of quotes) {
      // A source note may name the constant after the file: "web/content/record.ts RECORD_MOMENTS quote".
      const src = repo(q.source.split(" ")[0]!).replace(/\s+/g, " ");
      if (q.phrase === undefined) expect(src, `${q.text} in ${q.source}`).toContain(q.text);
      else {
        expect(q.text.toLowerCase(), q.text).toContain(q.phrase.toLowerCase());
        expect(src.toLowerCase(), `${q.phrase} in ${q.source}`).toContain(q.phrase.toLowerCase());
      }
    }
    for (const n of NAMES) expect(repo(n.source).toLowerCase()).toContain(n.text.toLowerCase().replace("-", ""));
  });

  it("holds no digit in any template, label or chip", () => {
    for (const t of TEMPLATES) expect(t, t).not.toMatch(/\d/);
  });

  it("makes every digit and hex group a banner holds out of its facts", () => {
    for (const m of MODELS) {
      const facts = factTexts(m).join("\n").toLowerCase();
      const names = NAMES.map((n) => n.text.toLowerCase());
      for (const text of modelTexts(m)) {
        for (const tok of digitTokens(text)) {
          if (names.some((n) => n.includes(tok.toLowerCase()) && text.toLowerCase().includes(n))) continue;
          expect(facts, `${m.slug}: "${tok}" in "${text}" is not a fact`).toContain(tok.toLowerCase());
        }
      }
    }
  });

  it("never prints a user, ANTc, an RPC host, a URL or a repository path", () => {
    for (const m of MODELS) {
      for (const text of modelTexts(m)) {
        const t = text;
        expect(t, `${m.slug}: ${t}`).not.toMatch(/\buser|\bANTc\b|https?:|mainnet\.base\.org|publicnode|\b(?:web|docs|lib|content|scripts|skills|ops)\/\w/i);
      }
    }
  });

  it("carries the footer voice.md requires for what each image shows, and the labels that never drop", () => {
    const kinds = Object.fromEntries(MODELS.map((m) => [m.slug, m.footerKind]));
    expect(kinds).toEqual({
      "thanksgiving-receipt": "trade",
      "verify-mjs": "trade",
      "what-maat-is": "trade",
      "ask-open": "trade",
      "prereg-stamp": "stamp",
      "success-and-refused": "trade",
      recount: "data",
    });
    for (const m of MODELS) expect(m.footer).toBe(FOOTERS[m.footerKind].text);
    const stamp = model("prereg-stamp").artifact;
    expect(stamp.kind === "stamp" && stamp.band).toBe(LABEL.stampBand);
    expect(model("prereg-stamp").footer).toBe("Not traction and not an outside brief.");
    expect(model("thanksgiving-receipt").headline).toBe("Maat's agent proposed. The vault refused.");
    expect(DOMAIN).toBe("maatonbase.xyz");
    expect(Object.keys(POST_ID).sort()).toEqual([...SLUGS].sort());
  });

  it("points a footer only at a page the site has, and says which banners move with Base", () => {
    const paths = Object.fromEntries(MODELS.map((m) => [m.slug, m.footerPath]));
    expect(paths).toEqual({ "thanksgiving-receipt": null, "verify-mjs": null, "what-maat-is": null, "ask-open": FOOTER_PATHS.ask, "prereg-stamp": null, "success-and-refused": null, recount: FOOTER_PATHS.proof });
    for (const p of Object.values(FOOTER_PATHS)) expect(existsSync(join(REPO_ROOT, "web/app/(site)", p, "page.tsx")), p).toBe(true);
    expect([...RE_RENDER].sort()).toEqual(["ask-open", "recount"]);
  });

  it("names only chips the subject has, and lets B4's proof line stand for its check-timestamp chip", () => {
    expect(model("thanksgiving-receipt").chips).toEqual([]);
    expect(model("prereg-stamp").chips).toEqual([...CHIPS.stamp]);
    expect(model("prereg-stamp").proofChip).toBe("CHECK-TIMESTAMP PASS");
    for (const m of MODELS.filter((x) => x.slug !== "prereg-stamp")) expect(m.proofChip).toBeNull();
  });

  it("writes each page's alt text: 1,000 characters or fewer, the full hash, the QR's host and the footer, in sentences", () => {
    for (const m of MODELS) {
      for (const page of ["wide", "tall"] as const) {
        for (const drop of [0, 1, 2, 3, 4, 5]) {
          const alt = altText(m, { page, theme: "light", drop });
          const at = `${m.slug} ${page} drop ${drop}`;
          expect(alt.length, at).toBeLessThanOrEqual(ALT_LIMIT);
          expect(alt, at).toContain(m.headline);
          expect(alt, at).toContain(m.footer);
          expect(alt, at).toContain(`${DOMAIN}${m.footerPath ?? ""}`);
          if (m.qr) expect(alt, at).toContain("basescan.org");
          if (m.qr?.payload.includes("/tx/")) expect(alt, at).toContain(m.qr.payload.slice("https://basescan.org/tx/".length));
          // Read aloud: no doubled stop, no caps label run into a lower-case letter ("tHE"), no "·" left to read.
          expect(alt, at).not.toMatch(/\.\.(?!\.)|\b[a-z][A-Z]{2,}|·/);
          // What the page dropped, the alt text leaves out (it may leave out more to keep its length); the rationale is
          // drawn on the tall page only, and never left out of the alt text of a page that draws it.
          const d = dropsOf(m.keepRationale, drop);
          if (m.proofLine && d.proof) expect(alt.includes(m.proofLine.slice(0, 12)), at).toBe(false);
          if (m.artifact.kind === "receipt" && m.artifact.rationale) expect(alt.includes(m.artifact.rationale.text.slice(1, 20)), at).toBe(page === "tall" && !d.rationale);
        }
      }
    }
  });

  it("cuts a brief's opening sentence that holds a word a banner never prints, and says so", () => {
    expect(briefShown("Team test brief, not an outside user. Would you buy? Say why.")).toEqual({ text: "…Would you buy? Say why.", clipped: true });
    expect(briefShown("Would you buy AAPLc?")).toEqual({ text: "Would you buy AAPLc?", clipped: false });
    expect(() => briefShown("Buy ANTc.")).toThrow(/no part/);
  });
});

describe("the colours", () => {
  it("copies each Signal token from app/globals.css", () => {
    const css = repo("web/app/globals.css");
    for (const [name, token] of Object.entries(SIGNAL_TOKEN)) {
      const m = new RegExp(`${token}:\\s*(#[0-9A-Fa-f]{6})`).exec(css);
      expect(m?.[1]?.toUpperCase(), token).toBe(SIGNAL[name as keyof typeof SIGNAL].toUpperCase());
    }
  });
});

describe("a read that disagrees with the repository stops the build", () => {
  it("throws on a receipt whose gas, block or status differs from the recorded Decision", () => {
    expect(() => bannerModel("thanksgiving-receipt", tampered((x) => (x.reads.decisionReceipt.gasUsed += 1)))).toThrow(/live gas/);
    expect(() => bannerModel("thanksgiving-receipt", tampered((x) => (x.reads.decisionReceipt.blockNumber += 1)))).toThrow(/live block/);
    expect(() => bannerModel("success-and-refused", tampered((x) => (x.reads.decisionReceipt.status = "reverted")))).toThrow(/did not succeed/);
  });

  it("throws on verify.mjs lines that are not the committed transcript, and prints no proof line for a failing run", () => {
    expect(() => bannerModel("thanksgiving-receipt", tampered((x) => (x.verify.stdout = x.verify.stdout.replace("46 chained", "47 chained"))))).toThrow(/transcript/);
    const failed = tampered((x) => (x.verify.exit = 1));
    expect(bannerModel("thanksgiving-receipt", failed).proofLine).toBeNull();
    expect(() => bannerModel("verify-mjs", failed)).toThrow(/did not PASS/);
  });

  it("throws on a stamp read that is not the README's, and drops the proof line when check-timestamp failed", () => {
    expect(() => bannerModel("prereg-stamp", tampered((x) => (x.reads.stamp.getTimestamp += 1)))).toThrow(/getTimestamp/);
    const failed = bannerModel("prereg-stamp", tampered((x) => (x.checkTimestamp.exit = 1)));
    expect(failed.proofLine).toBeNull();
    expect(failed.chips).not.toContain("CHECK-TIMESTAMP PASS");
    expect(failed.proofChip).toBeNull();
  });

  it("throws on a recount whose lines and --csv disagree, or whose Decision lines are not the recorded Decisions", () => {
    expect(() => bannerModel("recount", tampered((x) => (x.recount.csv = x.recount.csv.replace("Team briefs,1", "Team briefs,2"))))).toThrow(/--csv disagrees/);
    expect(() =>
      bannerModel(
        "recount",
        tampered((x) => {
          x.recount.stdout = x.recount.stdout.replace("Agent Decisions: 3 (2 allowed, 1 refused)", "Agent Decisions: 4 (3 allowed, 1 refused)");
          x.recount.csv = x.recount.csv.replace(/^Agent Decisions,3,2,1$/m, "Agent Decisions,4,3,1");
        }),
      ),
    ).toThrow(/recorded Decisions hold/);
  });

  it("throws on a brief whose reply row names another log or sender", () => {
    expect(() => bannerModel("ask-open", tampered((x) => (x.reads.brief.logIndex += 1)))).toThrow(/another brief log/);
    expect(() => bannerModel("ask-open", tampered((x) => (x.reads.brief.from = "0x0000000000000000000000000000000000000001")))).toThrow(/another sender/);
  });
});
