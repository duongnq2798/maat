import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import type { Address, Hex } from "viem";
import { describe, expect, it, vi } from "vitest";
import { SigilWall } from "@/components/sections/SigilWall";
import { SpecPlate } from "@/components/sections/SpecPlate";
import { PROBE_GLOSS } from "@/components/sections/Vault";
import { newerCount, WallNewerFace } from "@/components/sections/WallNewer";
import { toVaultRow } from "@/components/sections/vault-rows";
import { localTime, regularSession } from "@/content/calendar";
import { DECISION_PAGES } from "@/content/decision-pages";
import { FACTS } from "@/content/facts";
import { MAINNET_DECISIONS } from "@/content/recorded-decisions";
import { clockLabel, formatInt } from "@/content/format";
import snapshot from "@/content/generated/decisions-snapshot.json";
import { REASON_LABEL } from "@/content/reasons";
import { RECORD_LINKS, RECORD_MOMENTS, RECORD_SENDER, RECORD_TITLE, recordDay, recordWhen } from "@/content/record";
import { snapshotPreview } from "@/lib/chain/load";
import { etLabel } from "@/lib/chain/ledger";
import { decodeExecuteInput, PROBE_TEXT_PREFIX } from "@/lib/chain/rationale";
import { FEATURED, RECORD_BLOCK_LABEL, WALL_LEAD, WALL_TILES } from "@/lib/sigil/wall";
import { readTxConfig } from "../../film/lib/tx.mjs";
import recordInputs from "./fixtures/record-inputs.json";

const VAULT = "0x3F956072d18ddD20d5eFb74e9CCabf8Deade699b";
/** The repository's root: vitest runs from web/, and jsdom gives import.meta.url no file path. */
const REPO_ROOT = join(process.cwd(), "..");
const [HOLIDAY, BEFORE, AFTER] = RECORD_MOMENTS;

/** The verdict in the lexicon's grammar: "Refused · Market closed (MARKET_CLOSED)". */
const grammar = (allowed: boolean, reason: keyof typeof REASON_LABEL) => `${allowed ? "Allowed" : "Refused"} · ${REASON_LABEL[reason]} (${reason})`;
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

describe("the wall of marks (spec 2026-12-03 section 4.2)", () => {
  const wall = () => document.getElementById("record")!;

  it("keeps the section's id and heading, and counts the Decisions and the refusals in words, each marked", () => {
    render(<SigilWall />);
    const section = wall();
    expect(section.tagName).toBe("SECTION");
    expect(section).toHaveAttribute("aria-labelledby", "record-title");
    expect(section).toHaveAttribute("data-sigil-wall");
    expect(RECORD_TITLE).toBe("Every Decision leaves a mark.");
    expect(within(section).getByRole("heading", { level: 2 })).toHaveTextContent(RECORD_TITLE);
    expect(section.querySelector('[data-record="decisions"]')!.textContent).toBe(WALL_LEAD.decisions);
    expect(section.querySelector('[data-record="refused"]')!.textContent).toBe(WALL_LEAD.refused);
    expect(section).toHaveTextContent(
      `${WALL_LEAD.decisions} Decisions on Base mainnet, each drawn from its own transaction hash. The vault refused ${WALL_LEAD.refused}.`,
    );
    // In words while 12 or less, as the lexicon writes counts.
    if (DECISION_PAGES.length <= 12) expect(WALL_LEAD.decisions).not.toMatch(/\d/);
  });

  it("draws one tile per recorded Decision, each a link to its page, named with its verdict, sender and date", () => {
    render(<SigilWall />);
    const list = within(wall()).getByRole("list", { name: "Every recorded Decision" });
    const links = within(list).getAllByRole("link");
    expect(links).toHaveLength(DECISION_PAGES.length);
    links.forEach((a, i) => {
      const t = WALL_TILES[i]!;
      expect(a).toHaveAttribute("href", `/ledger/${DECISION_PAGES[i]!.n}`);
      expect(a).toHaveAccessibleName(t.name);
      expect(a).toHaveAttribute("data-sigil-tile");
      expect(a).toHaveAttribute("data-kind", t.kind);
      expect(a.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
      expect(a.textContent).toContain(`Decision ${t.n}`);
      const verdict = a.querySelector("[data-tile-verdict]")!;
      expect(verdict.textContent).toBe(`${t.word} · ${t.reason}`);
      // The reason shows at every width: no part of the verdict is hidden (e2e/sigil-wall.spec.ts reads innerText).
      expect(verdict.innerHTML).not.toMatch(/\bhidden\b/);
      expect(a.querySelector("[data-tile-code]")!.textContent).toBe(t.code);
      // A long code may break after an underscore, so it never runs past a phone tile's edges.
      expect(a.querySelector("[data-tile-code]")!.innerHTML).toBe(t.code.replace(/_/g, "_<wbr>"));
      expect(a.querySelector("[data-tile-sender]")!.textContent).toBe(t.sender);
      // The name holds every word the tile shows, in the tile's order, and the tile's lines stay apart as words (WCAG
      // 2.5.3; e2e/sigil-wall.spec.ts runs axe's label-content-name-mismatch on the export).
      const words = (s: string) => s.replace(/[^\p{L}\p{N}]+/gu, " ").trim();
      expect(words(t.name).startsWith(`${words(a.textContent!)} `), `${a.textContent} / ${t.name}`).toBe(true);
    });
  });

  it("marks the three moments' tiles, Decision 3 first, and no other", () => {
    render(<SigilWall />);
    const featured = [...wall().querySelectorAll("[data-sigil-tile][data-feature]")].map((a) => [
      a.getAttribute("href"),
      a.getAttribute("data-feature"),
    ]);
    expect(featured).toEqual(FEATURED.map((f) => [`/ledger/${f.n}`, f.moment.id]));
    expect(featured[0]).toEqual(["/ledger/3", "holiday"]);
  });

  it("holds every moment's story in the static HTML, Decision 3's verdict at 17 px or larger with Claude's words", () => {
    const html = renderToString(<SigilWall />);
    for (const m of RECORD_MOMENTS) {
      expect(html).toContain(`id="record-featured-${m.id}"`);
      expect(html).toContain(m.story);
    }
    expect(html).toContain(HOLIDAY.quote!);
    expect(html).not.toContain("REFUSE");
    render(<SigilWall />);
    for (const { moment, n } of FEATURED) {
      const line = document.getElementById(`record-featured-${moment.id}`)!;
      expect(line).toHaveAttribute("data-featured", moment.id);
      const verdict = line.querySelector("[data-record-verdict]")!;
      expect(verdict).toHaveAttribute("data-record-verdict", moment.allowed ? "allowed" : "refused");
      expect(verdict).toHaveAttribute("data-reason", moment.reason);
      expect(verdict).toHaveTextContent(`DECISION ${n} ${grammar(moment.allowed, moment.reason)}`);
      // No line ends on the separator: no-break spaces tie it to the word and the reason, so a narrow line breaks inside
      // the reason or before the code.
      expect(verdict.textContent).toContain(`${moment.allowed ? "Allowed" : "Refused"} · ${REASON_LABEL[moment.reason]}`);
      const word = verdict.querySelector(".font-semibold")!;
      expect(word.className.split(" ")).toEqual(expect.arrayContaining(["text-[24px]", "sm:text-[28px]"]));
      expect(verdict.querySelector(".font-medium")!.className.split(" ")).toContain("text-[17px]");
      expect(line.querySelector("[data-record-sender]")!.textContent).toBe(RECORD_SENDER[moment.sender]);
      expect(line.querySelector("[data-record-story]")!.textContent).toBe(moment.story);
    }
    const holiday = document.getElementById("record-featured-holiday")!;
    expect(holiday.querySelector("figcaption")).toHaveTextContent("Claude's words, carried in the transaction");
    const text = wall().textContent ?? "";
    expect(text).not.toMatch(/0x[0-9a-fA-F]{40,}/);
    // How it works defines "mandate" where the page first says it; this block sits above it and does not say it.
    expect(text).not.toMatch(/\bmandate\b/i);
    expect(text).not.toMatch(/\bsafe\b/i);
  });

  it("reserves one line under the featured story: the record's block until a live read finds newer Decisions", () => {
    const recorded = DECISION_PAGES.length;
    expect(newerCount({ status: "live", total: recorded + 2 }, recorded)).toBe(2);
    expect(newerCount({ status: "live", total: recorded }, recorded)).toBe(0);
    expect(newerCount({ status: "live", total: recorded - 1 }, recorded)).toBe(0);
    expect(newerCount({ status: "reading", total: recorded + 5 }, recorded)).toBe(0);
    expect(newerCount({ status: "recorded", total: recorded + 5 }, recorded)).toBe(0);

    expect(renderToString(<SigilWall />)).toContain('data-wall-newer="recorded"');
    const { container, rerender } = render(<WallNewerFace k={0} block={RECORD_BLOCK_LABEL} />);
    const quiet = container.querySelector("[data-wall-newer]")!;
    expect(quiet).toHaveAttribute("data-wall-newer", "recorded");
    expect(quiet).toHaveTextContent(`Recorded at block ${formatInt(Number(snapshot.block))}`);
    const row = quiet.className;
    expect(row.split(" ")).toEqual(expect.arrayContaining(["flex", "h-11", "items-center"]));

    rerender(<WallNewerFace k={2} block={RECORD_BLOCK_LABEL} />);
    const live = container.querySelector("[data-wall-newer]")!;
    expect(live).toHaveAttribute("data-wall-newer", "newer");
    // The same box either way, so nothing moves when it fills (CLS 0).
    expect(live.className).toBe(row);
    expect(live).toHaveTextContent("2 newer since this record → the ledger");
    expect(live.querySelector("[data-live]")!.textContent).toBe("2");
    expect(within(live as HTMLElement).getByRole("link")).toHaveAttribute("href", "/ledger");
  });

  it("ends on the ledger and the simulator, each arrow tied to its last word, then the spec plate", () => {
    render(<SigilWall />);
    const section = wall();
    for (const l of RECORD_LINKS) {
      const a = within(section).getByRole("link", { name: l.label });
      expect(a).toHaveAttribute("href", l.href);
      expect(a.querySelector('[aria-hidden="true"]')!.textContent).toBe(` ${l.arrow}`);
    }
    expect(section.querySelector("[data-spec-plate]")).not.toBeNull();
  });

  it("styles the tiles in the night's own colours and shows the story the line's data-shown names, from md", () => {
    const css = readFileSync("app/globals.css", "utf8");
    expect(css).toMatch(/\.wall-tile\s*\{[^}]*background:\s*var\(--color-night-2\);/);
    expect(css).toMatch(/\.wall-tile\[data-kind="refused"\]\s*\{\s*--tile-lamp:\s*var\(--color-lamp-refuse\);\s*\}/);
    expect(css).toMatch(/\.wall-tile\[data-kind="allowed"\]\s*\{\s*--tile-lamp:\s*var\(--color-lamp-pass\);\s*\}/);
    expect(css).toMatch(/\.wall-tile:hover,\s*\.wall-tile\[data-feature="holiday"\]\s*\{\s*border-color:\s*var\(--tile-lamp\);/);
    expect(css).toMatch(/\[data-featured-line\] > \[data-featured\]:not\(\[data-featured="holiday"\]\)\s*\{\s*visibility:\s*hidden;\s*\}/);
    expect(css).toMatch(
      /@media \(min-width: 48rem\)\s*\{\s*\[data-featured-line\]\[data-shown="before-close"\] > \[data-featured="before-close"\],/,
    );
    // No :hover swap: it would flash Decision 3 back as the pointer crosses a gap or moves to the story (WCAG 1.4.13).
    expect(css).not.toMatch(/\[data-feature="[a-z-]+"\]:is\(:hover/);
  });

  it("keeps the last early-close probe pointed at or focused, from md, until another featured tile is; never below md", () => {
    const wide = { matches: false };
    vi.stubGlobal("matchMedia", () => wide);
    try {
      render(<SigilWall />);
      const line = wall().querySelector("[data-featured-line]")!;
      const tile = (id: string) => wall().querySelector(`[data-sigil-tile][data-feature="${id}"]`)!;
      expect(line).toHaveAttribute("data-shown", "holiday");
      // Below md, pointing never swaps.
      fireEvent.pointerOver(tile("before-close"));
      expect(line).toHaveAttribute("data-shown", "holiday");
      wide.matches = true;
      fireEvent.pointerOver(tile("before-close"));
      expect(line).toHaveAttribute("data-shown", "before-close");
      // A tile with no moment, the story itself and the gap between tiles keep the choice.
      fireEvent.pointerOver(wall().querySelector("[data-sigil-tile]:not([data-feature])")!);
      fireEvent.pointerOver(document.getElementById("record-featured-before-close")!);
      fireEvent.pointerOver(wall().querySelector('ul[aria-label="Every recorded Decision"]')!);
      expect(line).toHaveAttribute("data-shown", "before-close");
      fireEvent.focusIn(tile("after-close"));
      expect(line).toHaveAttribute("data-shown", "after-close");
      fireEvent.pointerOver(tile("holiday"));
      expect(line).toHaveAttribute("data-shown", "holiday");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("the spec plate", () => {
  // Since spec 2026-11-28 (landing "a calmer first screen", section 1) the plate closes the record's block, under the
  // hero; since spec 2026-12-03 (section 4.2) it closes the wall of marks.
  it("engraves the spec plate's labels and marks each figure with the fact it comes from", () => {
    render(<SpecPlate />);
    const plate = [
      ["CHECKS PER TRADE", "checksPerTrade", String(FACTS.checksPerTrade.value)],
      ["TYPED REFUSALS", "refusalCount", String(FACTS.refusalCount.value)],
      ["RULE TIMELOCK", "timelockHours", `${FACTS.timelockHours.value}h`],
    ] as const;
    for (const [label, fact, value] of plate) {
      const dt = screen.getByText(label);
      expect(dt.tagName).toBe("DT");
      expect(dt.className.split(" ")).toEqual(expect.arrayContaining(["font-mono", "text-[11px]", "tracking-[0.12em]", "text-label"]));
      const dd = dt.nextElementSibling!;
      expect(dd.tagName).toBe("DD");
      expect(dd).toHaveAttribute("data-fact", fact);
      expect(dd.textContent).toBe(value);
    }
  });
});
