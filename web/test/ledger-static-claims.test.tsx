import { render, screen } from "@testing-library/react";
import { getAddress } from "viem";
import { beforeEach, describe, expect, it, vi } from "vitest";
import LedgerPage from "@/app/(site)/ledger/page";
import { filler } from "@/components/ledger/filler";
import { RECORDED_ROWS } from "@/components/ledger/recorded";
import { BASE_CODES, PLACE_WORDS } from "@/components/ledger/StatusStrip";
import type { LedgerState } from "@/components/ledger/useLedger";
import { formatInt } from "@/content/format";
import snapshot from "@/content/generated/decisions-snapshot.json";
import { REASON_LABEL, REASONS } from "@/content/reasons";
import { MAINNET_DECISIONS } from "@/content/recorded-decisions";
import { decodeVaultLogs } from "@/lib/chain/events";
import { decisionIntent, formatUsd6 } from "@/lib/chain/ledger";
import { RPC_ERROR_HINT } from "@/lib/chain/rpc-error";
import { parseSnapshot } from "@/lib/chain/snapshot";
import { basescanRefusalNote } from "@/lib/live/basescan";

// The static HTML of /ledger is what a crawler, a link preview or an AI summariser reads: the page as the build exports
// it, before the browser has read Base (useLedger's first state). Everything it says about the vault's Decisions must be
// in the record: the committed snapshot of the vault's logs (content/generated/decisions-snapshot.json) and the
// Decisions this build records (content/recorded-decisions.ts). Story plan P0-1, 3 Dec: the hidden copy that held the
// Latest Decision card's place read "PAY_EXPENSE · USDC · $1.00 · Refused · Pool price too far from oracle", a refusal
// that never happened, and the Summary tiles said "not read yet" while the snapshot held every count they show.

const hook = vi.hoisted(() => ({ state: { mode: "loading-config" } as LedgerState }));
vi.mock("@/components/ledger/useLedger", () => ({ useLedger: () => ({ ...hook.state, retry: () => {} }) }));

const EVENTS = decodeVaultLogs(parseSnapshot(snapshot, getAddress(snapshot.vault))!.logs);
const DECISIONS = EVENTS.flatMap((e) => (e.name === "Decision" ? [e] : []));
/** The refusal reasons the vault has logged, as the committed snapshot holds them. */
const REFUSED_FOR = new Set<string>(DECISIONS.filter((d) => !d.allowed).map((d) => d.reason));
const NEVER_REFUSED_FOR = REASONS.filter((r) => !REFUSED_FOR.has(r));

/** The mainnet part of the static page, with what it lays out invisible to hold a place: a crawler reads that too. */
function staticLedger(): HTMLElement {
  hook.state = { mode: "loading-config" };
  render(<LedgerPage />);
  // LedgerApp's root, the first block of <main>; the fork run, the verify-by-hand steps and HowWeRead follow it.
  return document.querySelector<HTMLElement>("main > div")!;
}

/** A Summary tile, by its label. */
const tile = (label: string) => screen.getByText(label, { selector: "dt" }).parentElement!;

describe("/ledger's static HTML claims nothing the record does not hold", () => {
  beforeEach(() => {
    hook.state = { mode: "loading-config" };
  });

  it("checks against a record that holds both verdicts and at least one refusal reason never logged", () => {
    expect(DECISIONS.length).toBe(MAINNET_DECISIONS.value.length);
    expect(DECISIONS.some((d) => d.allowed)).toBe(true);
    expect(REFUSED_FOR.size).toBeGreaterThan(0);
    expect(NEVER_REFUSED_FOR.length).toBeGreaterThan(0);
  });

  it("names no refusal reason the vault never logged: no code, no label, no Basescan note", () => {
    const text = staticLedger().textContent ?? "";
    for (const code of NEVER_REFUSED_FOR) {
      expect(text, code).not.toContain(code);
      expect(text, REASON_LABEL[code]).not.toContain(REASON_LABEL[code]);
      expect(text, `note for ${code}`).not.toContain(basescanRefusalNote(code));
    }
  });

  it("holds the Latest Decision card's place with neutral filler: no Decision, verdict, reason or sender in it", () => {
    const slot = staticLedger().querySelector<HTMLElement>("[data-latest-slot]")!;
    const text = slot.textContent ?? "";
    for (const row of RECORDED_ROWS) expect(text).not.toContain(decisionIntent(row));
    for (const word of ["Refused", "Allowed", "Basescan shows", "reason", "owner, by hand", "agent", "probe", "Committed snapshot"]) {
      expect(text, word).not.toContain(word);
    }
    for (const code of REASONS) expect(text, code).not.toContain(code);
    // The place is still held: the invisible copy is laid out, and the card's placeholder sits over it.
    expect(slot.querySelector('[aria-hidden="true"][inert]')).not.toBeNull();
    expect(slot.querySelector("[data-latest-placeholder]")).not.toBeNull();
  });

  it("holds the RPC error card's place with neutral filler: no failed read of Base, no code, no hint", () => {
    const page = staticLedger();
    // A read of Base that did not finish, said where no read has failed yet: the page as a crawler reads it.
    const text = page.textContent ?? "";
    for (const words of ["could not be read", "did not finish", PLACE_WORDS, ...BASE_CODES, ...BASE_CODES.map((c) => RPC_ERROR_HINT[c])]) {
      expect(text, words).not.toContain(words);
    }
    const place = page.querySelector<HTMLElement>("[data-strip-place]")!;
    const sizer = place.children[0] as HTMLElement;
    const said = sizer.textContent ?? "";
    for (const word of ["Base", "Retry", "means", "Basescan", "RPC", "Decisions", "block", "browser"]) expect(said, word).not.toContain(word);
    expect(said).not.toMatch(/[0-9$]/);
    // The place is still held: one invisible card per code, each without a link to follow, and the strip shown over them.
    expect(sizer).toHaveAttribute("inert");
    expect([...sizer.querySelectorAll("[data-sizer-code]")].map((e) => e.getAttribute("data-sizer-code"))).toEqual([...BASE_CODES]);
    expect(sizer.querySelector("a[href]")).toBeNull();
    expect(place.querySelector("[data-ledger-strip]")).not.toBeNull();
  });

  it("shows the committed snapshot's counts in the Summary tiles, marked as the snapshot's, never 'not read yet'", () => {
    staticLedger();
    const allowed = DECISIONS.filter((d) => d.allowed).length;
    const refused = DECISIONS.length - allowed;
    const expenses = DECISIONS.filter((d) => d.allowed && d.action === "PAY_EXPENSE").reduce((s, d) => s + d.amount, 0n);
    const revenue = EVENTS.reduce((s, e) => (e.name === "RevenueReceived" ? s + e.amount : s), 0n);

    const decisions = tile("Decisions");
    expect(decisions).toHaveTextContent(formatInt(DECISIONS.length));
    expect(decisions).toHaveTextContent(`${formatInt(allowed)} allowed · ${formatInt(refused)} refused`);
    expect(tile("Expenses paid")).toHaveTextContent(formatUsd6(expenses));
    expect(tile("Revenue received")).toHaveTextContent(formatUsd6(revenue));
    for (const label of ["Decisions", "Revenue received", "Expenses paid"]) {
      expect(tile(label), label).not.toHaveTextContent("not read yet");
      expect(tile(label).querySelector("[data-kpi-source]"), label).toHaveTextContent("snapshot");
    }
    // The snapshot holds logs, not balances: net equity waits for the read.
    expect(tile("Net equity")).toHaveTextContent("not read yet");
  });
});

describe("filler, the words of a place-holding copy", () => {
  it("keeps the length, the spaces and the punctuation, and leaves no word, amount or code number", () => {
    const text = "PAY_EXPENSE · USDC · $1.00 Refused · Pool price too far from oracle (reason 14 = INSUFFICIENT_BALANCE).";
    const out = filler(text);
    expect(out).toHaveLength(text.length);
    expect([...out].map((c, i) => (/[A-Za-z0-9$]/.test(text[i]!) ? "x" : c)).join("")).toBe(text.replace(/[A-Za-z0-9$]/g, "x"));
    expect(out).not.toMatch(/[0-9$]/);
    for (const word of text.split(/[^A-Za-z]+/).filter((w) => w.length > 2)) expect(out).not.toContain(word);
    expect(filler("Refused")).toBe("Hntnnnn");
    expect(filler("$1.00")).toBe("HH.HH");
  });
});
