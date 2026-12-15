import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, render, within } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import type { Address, Hex } from "viem";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PaperSectionMotion, STAMP, stampFrames } from "@/components/sections/PaperSectionMotion";
import { RecordSection } from "@/components/sections/Record";
import { RecordTape, tapeMarkId } from "@/components/sections/RecordTape";
import { SECTION_CSS } from "@/components/sections/section-css";
import { PROBE_GLOSS } from "@/components/sections/Vault";
import { recordedRows, toVaultRow } from "@/components/sections/vault-rows";
import { localTime, regularSession } from "@/content/calendar";
import { DECISION_PAGES } from "@/content/decision-pages";
import { FACTS } from "@/content/facts";
import { MAINNET_DECISIONS } from "@/content/recorded-decisions";
import { clockLabel, formatInt } from "@/content/format";
import snapshot from "@/content/generated/decisions-snapshot.json";
import { STAGE } from "@/content/hero-stage";
import { REASON_LABEL } from "@/content/reasons";
import { RECORD_LINKS, RECORD_MOMENTS, RECORD_SENDER, recordDay, recordWhen } from "@/content/record";
import {
  RECORD_H2,
  RECORD_KICKER,
  RECORD_LOOP,
  RECORD_NUMBER,
  RECORD_PATH,
  RECORD_SENDERS,
  RECORD_TILES,
  tileLine,
} from "@/content/record-section";
import { DECISIONS, senderKind } from "@/content/weighbook";
import { snapshotPreview } from "@/lib/chain/load";
import { etLabel } from "@/lib/chain/ledger";
import { decodeExecuteInput, PROBE_TEXT_PREFIX } from "@/lib/chain/rationale";
import { countWords } from "@/lib/sigil/wall";
import { readTxConfig } from "../../film/lib/tx.mjs";
import recordInputs from "./fixtures/record-inputs.json";

const VAULT = "0x3F956072d18ddD20d5eFb74e9CCabf8Deade699b";
/** The repository's root: vitest runs from web/, and jsdom gives import.meta.url no file path. */
const REPO_ROOT = join(process.cwd(), "..");
const [HOLIDAY, BEFORE, AFTER] = RECORD_MOMENTS;

const shortTx = (tx: string) => `${tx.slice(0, 6)}…${tx.slice(-4)}`;

/** The Decision log of a transaction in the committed snapshot, its data split in words: action, amount, allowed, reason, rationaleHash. */
function snapshotWords(txHash: string): Hex[] {
  const log = snapshot.logs.find((l) => l.transactionHash.toLowerCase() === txHash.toLowerCase());
  if (log === undefined) throw new Error(`${txHash} is not in content/generated/decisions-snapshot.json`);
  return (log.data.slice(2).match(/.{64}/g) ?? []).map((w) => `0x${w}` as Hex);
}

/** The maat:v1 blob a moment's transaction carries, decoded from its calldata as Base holds it. */
function blobOf(txHash: string) {
  const input = (recordInputs.inputs as Record<string, string>)[txHash];
  if (input === undefined) throw new Error(`${txHash} has no calldata in test/fixtures/record-inputs.json`);
  const call = decodeExecuteInput(input as Hex);
  if (call === null || call.blob.status !== "v1") throw new Error(`${txHash}: no maat:v1 blob in its calldata`);
  return { call, fields: call.blob.fields };
}

describe("On the record: every moment is a real Decision of the mainnet vault (spec 2026-11-28 section 2)", () => {
  // The committed snapshot holds the vault's raw logs from its deploy block; the site's own decoder reads them.
  const preview = snapshotPreview(snapshot, snapshot.vault as Address);

  it("reads the committed snapshot of the mainnet vault", () => {
    expect(snapshot.vault).toBe(VAULT);
    expect(snapshot.chainId).toBe(8453);
    expect(preview).not.toBeNull();
  });

  for (const m of RECORD_MOMENTS) {
    it(`${m.id}: holds tx, block, intent, amount and verdict to its Decision log`, () => {
      const d = preview!.decisions.find((x) => x.txHash.toLowerCase() === m.txHash.toLowerCase());
      expect(d, m.txHash).toBeDefined();
      const row = toVaultRow(d!);
      expect(row.block).toBe(m.block);
      expect(row.action).toBe(m.action);
      expect(row.symbol).toBe(m.symbol);
      expect(row.amountLabel).toBe(m.amount);
      expect(row.allowed).toBe(m.allowed);
      expect(row.reason).toBe(m.reason);
    });

    it(`${m.id}: the vault's calendar agrees with the verdict at that minute`, () => {
      // MarketCalendar.isOpen(ts, REGULAR), as content/calendar.ts mirrors it: allowed exactly when the market was open.
      expect(regularSession(m.ts).open).toBe(m.allowed);
    });

    it(`${m.id}: its calldata carries the blob the vault logged, and the blob says who sent it`, () => {
      const { call, fields } = blobOf(m.txHash);
      // The blob's keccak256 is the intent's rationaleHash and the rationaleHash of the Decision log.
      expect(call.intentRationaleHash).toBe(call.blobHash);
      expect(snapshotWords(m.txHash)[4]).toBe(call.blobHash);
      if (m.sender === "probe") {
        expect(fields.k).toBe("probe");
        expect(fields.t.startsWith(PROBE_TEXT_PREFIX)).toBe(true);
        expect(m.quote).toBeUndefined();
      } else {
        // Written by a model, not a probe or a bill; the quote is Claude's sentence, word for word.
        expect(fields.k).toBeUndefined();
        expect(fields.m).toMatch(/^claude-/);
        expect(m.quote).toBeDefined();
        expect(fields.t).toContain(m.quote);
      }
      // The film names the same sender for the same transaction (film/txs.json, checked against Base by the render).
      const film = Object.values(readTxConfig(REPO_ROOT).txs as Record<string, { hash: string | null; expect: { sender: string } }>).find(
        (t) => t.hash?.toLowerCase() === m.txHash.toLowerCase(),
      );
      expect(film?.expect.sender).toBe(m.sender);
    });
  }

  it("dates each moment to its block time, as the README's table of Decisions and its isOpen proof do", () => {
    const readme = readFileSync(join(REPO_ROOT, "README.md"), "utf8").split("\r\n").join("\n");
    expect(RECORD_MOMENTS.map((m) => recordWhen(m.ts))).toEqual(["Thu 26 Nov 21:14 ET", "Fri 27 Nov 12:58 ET", "Fri 27 Nov 13:01 ET"]);
    for (const m of RECORD_MOMENTS) {
      expect(recordWhen(m.ts)).toBe(`${etLabel(m.ts)} ET`);
      // The README's table of every Decision: block and UTC block time, to the second.
      const utc = new Date(m.ts * 1000).toISOString().slice(0, 19).replace("T", " ");
      expect(readme).toContain(`| ${formatInt(Number(m.block))} | ${utc} |`);
      // The README's table of the story's Decisions: the row with this transaction's short hash starts at this time.
      const row = readme.split("\n").find((l) => l.includes(`[\`${shortTx(m.txHash)}\`]`));
      expect(row, m.txHash).toBeDefined();
      expect(row!.startsWith(`| ${recordWhen(m.ts).replace(/ ET$/, "")} |`)).toBe(true);
    }
    // The early-close pair, as the README proves it with the contract's own view.
    expect(readme).toContain(`\`isOpen(${BEFORE.ts}, 0)\` is \`true\`, \`isOpen(${AFTER.ts}, 0)\` is \`false\``);
    // The first moment's block time is also the one this build records for it.
    expect(MAINNET_DECISIONS.value.find((l) => l.transactionHash === HOLIDAY.txHash)?.blockTime).toBe(HOLIDAY.ts);
  });

  it("says what the calendar held that day, from the calendar itself", () => {
    expect(RECORD_MOMENTS.map((m) => recordDay(m).line)).toEqual([
      "The calendar had NYSE closed all day for Thanksgiving.",
      "The calendar had the market open until 13:00 ET, an early close. 12:58 was inside the session.",
      "The calendar had the market closing at 13:00 ET, an early close. 13:01 was after it.",
    ]);
    expect(recordDay(HOLIDAY).session).toBeNull();
    expect(recordDay(BEFORE).session).toEqual({ openMin: 570, closeMin: 780 });
  });

  it("holds every figure and claim of the holiday story to the transaction's blob and the mandate", () => {
    const { fields } = blobOf(HOLIDAY.txHash);
    // "GOOGLc sat at 0% against a 23.3% target": Claude's own figures, from the blob's `t`.
    const [, weight, target] = /GOOGLc is (\d+(?:\.\d+)?)% vs a (\d+(?:\.\d+)?)% target/.exec(fields.t) ?? [];
    expect(weight).toBeDefined();
    expect(HOLIDAY.story).toContain(`GOOGLc sat at ${weight}% against a ${target}% target.`);
    // "The price was fine": the GOOGLc source the agent read was fresh enough and inside the premium cap.
    expect(HOLIDAY.story).toContain("The price was fine");
    const googl = fields.s.find((s) => s.sym === HOLIDAY.symbol)!;
    expect(HOLIDAY.ts - googl.updatedAt!).toBeLessThanOrEqual(FACTS.mandate.value.maxStalenessSec);
    expect(Math.abs(googl.premiumBps!)).toBeLessThanOrEqual(FACTS.mandate.value.maxPremiumBps);
    // "$4.68 was under a tenth of the $50 cap", the deployed mandate's per-trade cap.
    const cap = FACTS.mandate.value.perTradeCapUsd;
    expect(HOLIDAY.story).toContain(`${HOLIDAY.amount} was under a tenth of the $${cap} cap`);
    expect(Number(HOLIDAY.amount.slice(1)) * 10).toBeLessThan(cap);
    // "The day was not": the calendar's holiday.
    expect(regularSession(HOLIDAY.ts)).toMatchObject({ open: false, why: "holiday" });
  });

  it("counts the early-close stories' minutes on the calendar, and never calls the two probes the same trade", () => {
    const close = recordDay(BEFORE).session!.closeMin;
    // "Two minutes before the close, all 9 checks passed."
    expect(close - localTime(BEFORE.ts).minuteOfDay).toBe(2);
    expect(BEFORE.story).toContain(`Two minutes before the close, all ${FACTS.checksPerTrade.value} checks passed.`);
    // "Three minutes later, another $1 buy. ... a Friday that ended at 13:00."
    expect(localTime(AFTER.ts).minuteOfDay - localTime(BEFORE.ts).minuteOfDay).toBe(3);
    expect(AFTER.story).toContain(`Three minutes later, another ${AFTER.amount.replace(/\.00$/, "")} buy.`);
    expect(AFTER.story).toContain(`a Friday that ended at ${clockLabel(close)}.`);
    // They bought different stocks: no story may say "the same".
    expect(BEFORE.symbol).not.toBe(AFTER.symbol);
    for (const m of RECORD_MOMENTS) expect(m.story).not.toMatch(/\bthe same\b/i);
  });

  it("names a probe as one, in the engine card's words, and Claude only where Claude proposed the trade", () => {
    expect(RECORD_MOMENTS.map((m) => m.sender)).toEqual(["agent", "probe", "probe"]);
    expect(RECORD_SENDER.agent).toBe("Proposed by Claude, sent by Maat's agent");
    // PROBE_GLOSS: "A probe is a $1 test trade the owner scheduled, not a Claude proposal."
    const gloss = PROBE_GLOSS.replace(/^A probe is /, "").replace(/\.$/, "");
    expect(RECORD_SENDER.probe).toBe(`Sent by Maat's agent as a probe: ${gloss}`);
  });
});


// 01 #record on paper (paper redesign, PLAN section 2, "01 #record"; PR 4 feat/landing-record-paper): it replaces the
// night band's wall of marks, under the hero. Every count and line comes from the committed record.
describe("01 #record: the record on paper", () => {
  const section = () => document.getElementById("record")!;
  const capital = (w: string) => w.charAt(0).toUpperCase() + w.slice(1);

  it("keeps the section's id and heading id under the paper skeleton: the 01 kicker, the ledger link, no night world", () => {
    render(<RecordSection />);
    const s = section();
    expect(s.tagName).toBe("SECTION");
    expect(s).toHaveAttribute("aria-labelledby", "record-title");
    expect(s).toHaveAttribute("data-paper-section");
    // Amendment 2, ruling M1: the landing is paper only. No night world, no night token.
    expect(s.closest("[data-world]")).toBeNull();
    expect(s.querySelector("[data-world]")).toBeNull();
    expect(s.innerHTML).not.toMatch(/night|lcd|pass-lit|refuse-lit/);
    const meta = s.querySelector(".ps-meta")!;
    expect(meta.querySelector("p")!.textContent).toBe(`${RECORD_NUMBER} ${RECORD_KICKER}`);
    expect([RECORD_NUMBER, RECORD_KICKER]).toEqual(["01", "The record"]);
    const path = within(meta as HTMLElement).getByRole("link", { name: RECORD_PATH.label });
    expect(path).toHaveAttribute("href", "/ledger");
    expect(RECORD_PATH).toBe(RECORD_LINKS[0]);
    // The arrow is tied to the last word by a no-break space, and hidden from assistive tech.
    expect(path.querySelector('[aria-hidden="true"]')!.textContent).toBe("\u00a0→");
  });

  it("counts the answers and the refusals in words, the refusals in ember as a literal no", () => {
    render(<RecordSection />);
    const h2 = within(section()).getByRole("heading", { level: 2 });
    expect(h2).toHaveAttribute("id", "record-title");
    expect(RECORD_H2.lead).toBe(`${capital(countWords(DECISION_PAGES.length))} answers so far.`);
    expect(RECORD_H2.no).toBe(`${capital(countWords(DECISION_PAGES.filter((p) => !p.row.allowed).length))} were no.`);
    expect(h2.textContent).toBe(`${RECORD_H2.lead} ${RECORD_H2.no}`);
    expect(h2.querySelector('[data-tone="no"]')!.textContent).toBe(RECORD_H2.no);
    // The record this build ships: nine Decisions, three refused.
    if (DECISION_PAGES.length === 9 && DECISIONS.refused === 3) expect(h2.textContent).toBe("Nine answers so far. Three were no.");
  });

  it("gives the legend of the marks with each colour also a word, and who sent them in a readout that adds up", () => {
    render(<RecordSection />);
    const lede = section().querySelector(".ps-lede")!;
    expect(lede.textContent).toBe(
      "Each mark is drawn from its own transaction hash. A whole blue ring is yes, a broken ember ring is no, silver is a bill paid.",
    );
    expect([...lede.querySelectorAll("[data-tone]")].map((el) => [el.getAttribute("data-tone"), el.textContent])).toEqual([
      ["yes", "blue"],
      ["no", "ember"],
      ["bill", "silver"],
    ]);
    // The legend is the marks' own grammar: a refusal's ring is broken (it carries cracks), a yes or a bill is whole. A
    // tile draws the tape's mark of its Decision by reference (SigilUse), so the tape, rendered here beside it, holds the lines.
    const { container: tape } = render(<RecordTape />);
    for (const t of RECORD_TILES) {
      const svg = section().querySelector(`[data-tile][data-n="${t.n}"] svg`)!;
      const href = svg.querySelector("use")!.getAttribute("href")!;
      expect(href).toBe(`#${tapeMarkId(t.n)}`);
      expect(svg).toHaveAttribute("data-sigil-kind", t.sigil.kind);
      const lines = tape.querySelector(href)!;
      expect(lines.closest(`[data-weigh="${t.n}"]`), `Decision ${t.n}`).not.toBeNull();
      expect(lines.querySelector('[data-part="cracks"]') !== null, `Decision ${t.n}`).toBe(t.kind === "refused");
    }
    const rows = [...section().querySelectorAll("[data-senders] > div")].map((d) => [d.querySelector("dt")!.textContent, d.querySelector("dd")!.textContent]);
    expect(rows).toEqual(RECORD_SENDERS.map((r) => [r.label, String(r.n)]));
    expect(RECORD_SENDERS.map((r) => r.n)).toEqual(DECISIONS.senders.map((r) => r.n));
    expect(RECORD_SENDERS.reduce((a, r) => a + r.n, 0)).toBe(DECISION_PAGES.length);
    for (const r of RECORD_SENDERS) expect(r.n).toBe(DECISION_PAGES.filter((p) => senderKind(p) === r.kind).length);
    // This build's record: 4 by Claude, 2 by the owner, 2 probes, 1 compute bill.
    if (DECISION_PAGES.length === 9) {
      expect(rows).toEqual([
        ["By Claude", "4"],
        ["By the owner", "2"],
        ["Probes", "2"],
        ["Compute bill", "1"],
      ]);
    }
  });

  it("folds the treasury loop's heading in: buying is live and the bills are paid, as the vault's Decisions say", () => {
    render(<RecordSection />);
    const loop = section().querySelector("[data-loop]")!;
    // Story plan P0-2, ruling R1: the vault paid each bill it recorded, so the heading says so.
    expect(within(loop as HTMLElement).getByRole("heading", { level: 3 })).toHaveTextContent("Buying is live. Its bills are paid.");
    expect(RECORD_LOOP.title).toBe("Buying is live. Its bills are paid.");
    // Four PAY_EXPENSEs, all allowed, on Tue 1 Dec, Sun 6 Dec, Thu 10 Dec and Mon 14 Dec in New York: a fifth bill fails
    // this until the words change.
    const bills = recordedRows(MAINNET_DECISIONS.value).filter((r) => r.action === "PAY_EXPENSE");
    expect(bills).toHaveLength(4);
    expect(bills.every((b) => b.allowed)).toBe(true);
    expect(bills.map((b) => b.timeLabel.split(" ").slice(0, 3).join(" "))).toEqual(["Mon 14 Dec", "Thu 10 Dec", "Sun 6 Dec", "Tue 1 Dec"]);
    // An allowed buy is on the record, so buying is live.
    expect(DECISION_PAGES.some((p) => p.row.allowed && p.row.action === "BUY")).toBe(true);
    const paid = STAGE.filter((d) => d.kind === "bill");
    expect(paid.map((d) => d.chip)).toEqual(["Compute bill $1.00", "Compute bill $1.01", "Compute bill $1.01", "Compute bill $1.00"]);
    expect(new Set(paid.map((d) => d.billTo))).toEqual(new Set(["to the owner's allowlisted address"]));
    expect(RECORD_LOOP.bill).toBe("Four compute bills paid · $1.00, $1.01, $1.01 and $1.00 · to the owner's allowlisted address.");
    expect(RECORD_LOOP.sealed).toBe(`Claude's reasons, sealed on Base: ${DECISIONS.hashMatched} of ${DECISIONS.claude} still match their fingerprint.`);
    expect(DECISIONS.hashMatched).toBe(DECISIONS.claude);
    expect(loop.querySelector("p")!.textContent).toBe(`${RECORD_LOOP.bill} ${RECORD_LOOP.sealed}`);
  });

  it("draws one tile per recorded Decision, oldest first, each a link to its page that names everything it shows", () => {
    render(<RecordSection />);
    const list = within(section()).getByRole("list", { name: "Every recorded Decision, oldest first" });
    const links = within(list).getAllByRole("link");
    expect(links).toHaveLength(DECISION_PAGES.length);
    links.forEach((a, i) => {
      const p = DECISION_PAGES[i]!;
      const t = RECORD_TILES[i]!;
      const d = STAGE[i]!;
      expect(t.n).toBe(p.n);
      expect(a).toHaveAttribute("href", `/ledger/${p.n}`);
      expect(a).toHaveAttribute("data-kind", t.kind);
      expect(a.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
      // "№ 3 · 26 Nov, 9:14 pm": the stage's own New York time, without its weekday.
      expect(d.when).toBe(`${d.when.slice(0, 4)}${t.when}`);
      expect(t.when).toMatch(/^\d{1,2} [A-Z][a-z]{2}, \d{1,2}:\d\d [ap]m$/);
      expect(a.querySelector(".rc-k")!.textContent).toBe(`№ Decision ${p.n} · ${t.when} New York,`);
      const line = a.querySelector("[data-tile-line]")!;
      expect(line.textContent).toBe(tileLine(d));
      expect(line).toHaveAttribute("data-tone", { refused: "no", allowed: "yes", bill: "bill" }[t.kind]);
      expect(a.querySelector(".rc-what")!.textContent).toBe(d.what);
      expect(a.querySelector("[data-tile-who]")!.textContent).toBe(d.who);
      expect(a).toHaveAccessibleName(`Decision ${p.n} · ${t.when} New York, ${tileLine(d)} ${d.what} ${d.who}`);
    });
    expect(RECORD_TILES.map((t) => t.line)).toEqual(
      DECISION_PAGES.map((p) =>
        !p.row.allowed ? `No: ${REASON_LABEL[p.row.reason as keyof typeof REASON_LABEL].replace(/^M/, "m")}` : p.bill !== null ? "Paid: compute bill" : "Yes: allowed",
      ),
    );
    expect(RECORD_TILES[2]).toMatchObject({ n: 3, when: "26 Nov, 9:14 pm", line: "No: market closed", what: "Buy $4.68 of Alphabet (GOOGLc)", who: "proposed by Claude" });
  });

  it("says Claude proposed a trade only where Claude did, and calls a probe a test trade the owner scheduled", () => {
    for (const [i, t] of RECORD_TILES.entries()) {
      const kind = senderKind(DECISION_PAGES[i]!);
      if (kind === "claude") expect(t.who).toBe("proposed by Claude");
      else expect(t.who).not.toMatch(/proposed by Claude/);
      if (kind === "probe") expect(t.who).toMatch(/^a \$1\.00 test trade the owner scheduled, not a Claude proposal$/);
      if (kind === "owner") expect(t.who).toBe("sent by the owner, by hand");
      if (kind === "bill") expect(t.who).toBe("the compute bill");
    }
  });

  it("keeps the record free of addresses, of the mandate before #how defines it, and of 'safe'", () => {
    const html = renderToString(<RecordSection />);
    expect(html).not.toMatch(/0x[0-9a-fA-F]{40,}/);
    expect(html).not.toMatch(/\bmandate\b/i);
    expect(html).not.toMatch(/\bsafe\b/i);
    // No simulated or rehearsal number stands here: every figure is the mainnet record's.
    expect(html).not.toMatch(/simulat|rehears|fork/i);
  });

  it("lays out two columns that end together from 961 px, a 3 x 3 grid of hairline tiles, and one column on a phone", () => {
    expect(SECTION_CSS).toContain(".rc-grid{grid-template-columns:minmax(0,34fr) minmax(0,66fr)}");
    expect(SECTION_CSS).toContain(".ps-text > .ps-push{margin-top:auto}");
    // From 961 to 1599 px the tiles stand taller than the text: they take a wider share of the row, and the readout lists
    // its counts in one column there.
    expect(SECTION_CSS).toMatch(
      /@media \(min-width:961px\) and \(max-width:1599\.98px\)\{\.rc-grid\{grid-template-columns:minmax\(0,28fr\) minmax\(0,72fr\)\}\.rc-grid \.ps-readout\{grid-template-columns:minmax\(0,1fr\)\}/,
    );
    // A last row the record does not fill: its last tile spans the cells left, so no cell of the grid stands empty.
    expect(SECTION_CSS).toContain(".rc-tiles > li:last-child:nth-child(3n + 1){grid-column:1 / -1}");
    expect(SECTION_CSS).toContain(".rc-tiles > li:last-child:nth-child(3n + 2){grid-column:span 2}");
    expect(SECTION_CSS).toContain(".rc-tiles{display:grid;grid-template-columns:repeat(3,minmax(0,1fr))");
    expect(SECTION_CSS).toMatch(/@media \(max-width:960px\)\{\.ps-grid\{grid-template-columns:minmax\(0,1fr\)/);
    expect(SECTION_CSS).toMatch(/@media \(max-width:640px\)\{\.rc-tiles\{grid-template-columns:minmax\(0,1fr\)\}/);
    // A narrow tile stands its mark over its words rather than break its line.
    expect(SECTION_CSS).toMatch(/@container \(max-width:259\.98px\)\{\.rc-tile\{grid-template-columns:minmax\(0,1fr\)/);
    // An armed mark waits unshown until its tile is seen and stamps it in.
    expect(SECTION_CSS).toContain(".ps[data-armed] [data-stamps] > li:not([data-shown]) svg{opacity:0}");
    // The last paper section, followed by none, keeps its own foot.
    expect(SECTION_CSS).toContain(".ps:not(:has(+ .ps)){padding-bottom:clamp(48px,6vh,72px)}");
    // Paper tokens only: the night's are for /ledger's hall band.
    expect(SECTION_CSS).not.toMatch(/night|lcd/);
    // Hoisted once into the landing's <head>, not into the shared stylesheet.
    expect(readFileSync("app/globals.css", "utf8")).not.toContain(".rc-tile");
  });
});

describe("the second layer's one-shot motion", () => {
  const section = () => document.getElementById("record")!;
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    document.body.innerHTML = "";
  });

  /** A browser that moves: matchMedia says no reduced motion, and one IntersectionObserver the test drives. */
  function moving(top: number | ((el: Element) => number)) {
    const observers: { cb: IntersectionObserverCallback; els: Element[] }[] = [];
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        els: Element[] = [];
        constructor(cb: IntersectionObserverCallback) {
          observers.push({ cb, els: this.els });
        }
        observe(el: Element) {
          this.els.push(el);
        }
        unobserve() {}
        disconnect() {}
      },
    );
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      return { top: typeof top === "number" ? top : top(this) } as DOMRect;
    });
    const animate = vi.fn();
    (SVGElement.prototype as unknown as { animate: unknown }).animate = animate;
    /** One observer callback in which every given part is seen together, as a browser batches the parts of one frame. */
    const see = (...els: Element[]) =>
      act(() =>
        observers.forEach((o) => {
          const seen = els.filter((el) => o.els.includes(el));
          if (seen.length > 0) o.cb(seen.map((target) => ({ isIntersecting: true, target }) as IntersectionObserverEntry), {} as IntersectionObserver);
        }),
      );
    return { animate, see };
  }

  it("stamps each mark in once from its tone's turn, 70 ms apart, when a section wholly below the screen is first seen", () => {
    const { animate, see } = moving(5000);
    render(<RecordSection />);
    const s = section();
    expect(s).toHaveAttribute("data-armed");
    const reveals = [...s.querySelectorAll<HTMLElement>("[data-reveal]")];
    expect(reveals.map((r) => r.style.getPropertyValue("--d"))).toEqual(reveals.map((_, i) => `${i * 80}ms`));
    see(reveals[0]!);
    expect(reveals[0]).toHaveAttribute("data-shown");
    expect(reveals[1]).not.toHaveAttribute("data-shown");
    expect(animate).not.toHaveBeenCalled();
    const tiles = [...s.querySelectorAll<HTMLElement>("[data-stamps] > li")];
    // Until its tile is seen, an armed mark waits unshown (CSS hides it), so it never shows still and then stamps.
    expect(tiles.filter((t) => t.hasAttribute("data-shown"))).toEqual([]);
    see(...tiles);
    expect(tiles.every((t) => t.hasAttribute("data-shown"))).toBe(true);
    expect(animate).toHaveBeenCalledTimes(DECISION_PAGES.length);
    animate.mock.calls.forEach(([frames, timing], i) => {
      expect(frames).toEqual(stampFrames(RECORD_TILES[i]!.kind));
      expect(timing).toEqual({ duration: STAMP.duration, delay: STAMP.delay + STAMP.stagger * i, easing: "cubic-bezier(0.16, 1, 0.3, 1)", fill: "backwards" });
    });
    expect(stampFrames("refused")[0]).toEqual({ opacity: 0, transform: "scale(1.14) rotate(-6deg)" });
    expect(stampFrames("allowed")[0]).toEqual({ opacity: 0, transform: "scale(1.14) rotate(4deg)" });
    expect(stampFrames("bill")[1]).toEqual({ opacity: 1, transform: "none" });
  });

  it("stamps each tile as it is seen, so a row that scrolls in later stamps then, its stagger counted from its own first", () => {
    const { animate, see } = moving(5000);
    render(<RecordSection />);
    const tiles = [...section().querySelectorAll<HTMLElement>("[data-stamps] > li")];
    see(...tiles.slice(0, 3));
    expect(animate).toHaveBeenCalledTimes(3);
    expect(tiles.slice(3).filter((t) => t.hasAttribute("data-shown"))).toEqual([]);
    see(...tiles.slice(3, 6));
    expect(animate).toHaveBeenCalledTimes(6);
    expect(animate.mock.calls.slice(3).map(([, t]) => (t as KeyframeAnimationOptions).delay)).toEqual([0, 1, 2].map((k) => STAMP.delay + STAMP.stagger * k));
  });

  it("shows at once the parts already on screen and arms the rest, so a section that peeks above the fold still stamps", () => {
    // The record's rule and heading peek above a 900 px fold on a 1440 px desktop; its tiles start below it.
    const { animate, see } = moving((el) => (el.matches("h2") ? 300 : 5000));
    render(<RecordSection />);
    const s = section();
    expect(s).toHaveAttribute("data-armed");
    const reveals = [...s.querySelectorAll<HTMLElement>("[data-reveal]")];
    expect(reveals[0]!.matches("h2")).toBe(true);
    expect(reveals[0]).toHaveAttribute("data-shown");
    expect(reveals.slice(1).filter((r) => r.hasAttribute("data-shown"))).toEqual([]);
    see(...s.querySelectorAll("[data-stamps] > li"));
    expect(animate).toHaveBeenCalledTimes(DECISION_PAGES.length);
  });

  it("keeps a tile already on screen at hydration in its final frame, and stamps only the tiles below the screen", () => {
    // A phone's first tile peeks above the fold; the rest start below it.
    const { animate, see } = moving((el) => (el.matches("li:first-child") ? 600 : 5000));
    render(<RecordSection />);
    const tiles = [...section().querySelectorAll<HTMLElement>("[data-stamps] > li")];
    expect(tiles[0]).toHaveAttribute("data-shown");
    see(...tiles);
    expect(animate).toHaveBeenCalledTimes(DECISION_PAGES.length - 1);
  });

  it("arms nothing for a section already on screen, under reduced motion, or with no IntersectionObserver", () => {
    moving(200);
    render(<RecordSection />);
    expect(section()).not.toHaveAttribute("data-armed");
    document.body.innerHTML = "";
    vi.unstubAllGlobals();
    // jsdom has no matchMedia: a page that cannot ask shows the final frame.
    render(<RecordSection />);
    expect(section()).not.toHaveAttribute("data-armed");
    expect(PaperSectionMotion).toBeTypeOf("function");
  });
});
