import { render, waitFor } from "@testing-library/react";
import { keccak256, toBytes } from "viem";
import { describe, expect, it } from "vitest";
import type { LedgerDeps } from "@/components/ledger/useLedger";
import { Mandate } from "@/components/sections/Mandate";
import { VaultCard } from "@/components/sections/Vault";
import { RECORDED_VIEW, VaultDecisionsProvider, type VaultView } from "@/components/sections/VaultDecisions";
import { WeightCap } from "@/components/sections/WeightCap";
import { FACTS } from "@/content/facts";
import deployments from "@/content/generated/deployments.json";
import snapshot from "@/content/generated/decisions-snapshot.json";
import { MAINNET_DECISIONS } from "@/content/recorded-decisions";
import { deploymentConfig } from "@/lib/chain/config";
import type { RationaleSource } from "@/lib/chain/rationale";
import txs from "./fixtures/decision-txs.json";
import { fakeLedgerClient, hash32, memoryStorage, type FakeChain } from "./helpers/fake-ledger";

// The landing's Mandate card (components/sections/Mandate.tsx): the sheet the owner deployed, whose weight row is the
// stocks' cap on the live vault. Every number is worked out here from its committed source, never copied from the page.

const caps = txs.caps;
const pct = (bps: number) => `${bps / 100}%`;
const capText = (bps: number) => `${bps} bps · ${pct(bps)}`;
/** "Sun 29 Nov 19:36 ET", from the block time alone, through the platform's time zone data (Intl), not the app's calendar. */
function etMinute(sec: number): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "America/New_York",
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(sec * 1000));
  const part = (t: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === t)!.value;
  return `${part("weekday")} ${part("day")} ${part("month")} ${part("hour")}:${part("minute")} ET`;
}

const sheet = (c: HTMLElement) => c.querySelector<HTMLElement>("#mandate .card")!;
const weightRow = (c: HTMLElement) => [...c.querySelectorAll<HTMLElement>("dl > div")].find((r) => r.querySelector("dt")?.textContent?.includes("maxWeightBps"))!;

describe("the landing's Mandate card", () => {
  it("shows the live vault's cap per stock, recorded until the page reads Base, and says it was lowered from the default", () => {
    const { container } = render(<Mandate />);
    const row = weightRow(container);
    expect(row.querySelector("dd")).toHaveTextContent(capText(caps.after));
    expect(row.querySelector("dd")).not.toHaveTextContent(capText(FACTS.mandate.value.maxWeightBps));
    const plate = row.querySelector("[data-weight-source]")!;
    expect(plate).toHaveAttribute("data-plate", "edition");
    expect(plate).toHaveTextContent(/^recorded$/);
    // The plate sits under the field's name, left-aligned, so its words change without moving it.
    expect(plate.closest("dt")).not.toBeNull();
    // The cap, not the weight, is what the owner lowered, and what the vault does with it is to refuse a buy above it
    // (contracts/src/MandateVault.sol): a stock can sit above it, as AAPLc did before Decision 8 sold some. "by" the
    // last of the three changes, in New York time as the landing's other times, its minute and zone on one line.
    const note = sheet(container).querySelector("[data-cap-note]")!;
    expect(note).toHaveTextContent(
      `The owner lowered each stock's cap from the ${pct(caps.before)} default by ${etMinute(caps.blockTime)}, through the ${FACTS.timelockHours.value} h timelock. The vault refuses a buy that would take a stock above it.`,
    );
    expect(etMinute(caps.blockTime)).toBe("Sun 29 Nov 19:36 ET");
    expect(note.textContent).toContain(`${etMinute(caps.blockTime).slice(0, -3)} ET,`);
    // The other eleven rows are the deployed default, which the vault still holds.
    expect(container.querySelectorAll("#mandate dl > div")).toHaveLength(12);
    expect(sheet(container)).not.toHaveTextContent("default · ");
  });

  it("holds its mandateHash chip to the vault's last MandateApplied log in the committed snapshot", () => {
    const applied = keccak256(toBytes("MandateApplied(bytes32)"));
    const hash = snapshot.logs.filter((l) => l.topics[0] === applied).at(-1)!.topics[1]!;
    const { container } = render(<Mandate />);
    expect(container.querySelector("#mandate")).toHaveTextContent(`mandateHash ${hash.slice(0, 8)}…${hash.slice(-4)}`);
  });
});

describe("the weight row's cap", () => {
  const view = (cap: number | null): VaultView => ({ ...RECORDED_VIEW, status: cap === null ? "recorded" : "live", cap });
  const row = (v: VaultView) => render(<dl><WeightCap label="Weight per stock" k="maxWeightBps" recorded={caps.after} view={v} /></dl>).container;

  it("is the live read's when it has one, under a live plate", () => {
    for (const bps of [caps.after, 3000]) {
      const c = row(view(bps));
      expect(c.querySelector("dd")).toHaveTextContent(capText(bps));
      expect(c.querySelector("[data-weight-source]")).toHaveAttribute("data-plate", "live");
      expect(c.querySelector("[data-weight-source]")).toHaveTextContent(/^live$/);
    }
  });

  it("is the recorded one, said so, before a read lands and when it fails", () => {
    for (const v of [RECORDED_VIEW, view(null)]) {
      const c = row(v);
      expect(c.querySelector("dd")).toHaveTextContent(capText(caps.after));
      expect(c.querySelector("[data-weight-source]")).toHaveAttribute("data-plate", "edition");
      expect(c.querySelector("[data-weight-source]")).toHaveTextContent(/^recorded$/);
    }
  });
});

describe("the landing's one read of the vault", () => {
  const RECORDED = MAINNET_DECISIONS.value;
  const newest = RECORDED.reduce((a, b) => (BigInt(a.blockNumber) > BigInt(b.blockNumber) ? a : b));
  const head = BigInt(newest.blockNumber) + 1_000n;
  const noRationales: RationaleSource = { name: "none", lookup: async () => new Map() };

  function deps(c: FakeChain): LedgerDeps {
    return {
      fetchDeployments: async () => ({ vault: deploymentConfig(deployments)!.vault, deployTx: hash32(42) }),
      client: fakeLedgerClient(c),
      endpoints: ["https://rpc.test"],
      rationaleSource: noRationales,
      storage: memoryStorage(),
      now: () => (newest.blockTime + 3600) * 1000,
    };
  }
  const chain = (maxWeightBps?: number): FakeChain => ({
    head,
    logs: RECORDED.map(({ blockNumber, logIndex, transactionHash, topics, data }) => ({ blockNumber, logIndex, transactionHash, topics: [...topics], data })),
    times: { ...Object.fromEntries(RECORDED.map((l) => [l.blockNumber, l.blockTime])), [String(head)]: newest.blockTime + 2000 },
    gas: Object.fromEntries(RECORDED.map((l) => [l.transactionHash, BigInt(l.gasUsed)])),
    deployTx: { hash: hash32(42), block: 61_698_517n },
    maxWeightBps,
  });

  it("gives the Mandate card the stocks' cap from the vault's tokenConfig once it lands", async () => {
    const { container } = render(
      <VaultDecisionsProvider deps={deps(chain(3000))}>
        <Mandate />
      </VaultDecisionsProvider>,
    );
    expect(weightRow(container).querySelector("[data-weight-source]")).toHaveTextContent(/^recorded$/);
    await waitFor(() => expect(weightRow(container).querySelector("[data-weight-source]")).toHaveTextContent(/^live$/), { timeout: 15_000 });
    expect(weightRow(container).querySelector("dd")).toHaveTextContent(capText(3000));
  }, 40_000);

  it("keeps the recorded cap, said so, when the read lists no stock to read a cap from", async () => {
    const { container } = render(
      <VaultDecisionsProvider deps={deps(chain())}>
        <VaultCard />
        <Mandate />
      </VaultDecisionsProvider>,
    );
    // The read has landed whole once the vault card is live; it had no stock to read a cap from.
    await waitFor(() => expect(container.querySelector("[data-vault-card]")).toHaveAttribute("data-vault-card", "live"), { timeout: 15_000 });
    expect(weightRow(container).querySelector("[data-weight-source]")).toHaveTextContent(/^recorded$/);
    expect(weightRow(container).querySelector("dd")).toHaveTextContent(capText(caps.after));
  }, 40_000);
});
