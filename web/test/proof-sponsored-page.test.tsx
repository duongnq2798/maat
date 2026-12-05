import { render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PAID_LABEL, SPONSOR_NOTE } from "@/app/(site)/proof/paid";
import { proofConfig } from "@/app/(site)/proof/config";
import { ProofApp } from "@/app/(site)/proof/ProofApp";
import { ASK_PAYMASTER } from "@/content/ask-open";
import { docsData } from "@/lib/docs/generated";
import { proofChainClient } from "./helpers/fake-proof-chain";
import { CHAIN, EXPECTED, LISTS, ROWS } from "./helpers/sponsored-chain";

// The fee line on /proof (gasless plan PR-5): a row of its own under the nine lines of the counting rule, in every state
// the counts have, and the note on who sponsors briefs only while content/ask-open.ts sets ASK_PAYMASTER.

const never = () => new Promise<never>(() => {});
const paid = () => screen.getByTestId("proof-paid");
const PROXY = "https://maat-paymaster.example.workers.dev";

describe("the /proof fee line", () => {
  it("names the sponsor by default now that ASK_PAYMASTER is set, and none once the kill switch sets null", () => {
    expect(ASK_PAYMASTER).not.toBeNull();
    const { unmount } = render(<ProofApp initial={proofConfig(docsData.deployments)} paymaster={null} deps={{ fetchConfig: never, client: proofChainClient(CHAIN, { fail: true }) }} />);
    expect(document.body.textContent).not.toContain(SPONSOR_NOTE);
    unmount();
  });

  it("gives the two sentences of the recount once read, each number in the Ledger voice, under the nine lines", async () => {
    render(<ProofApp initial={proofConfig(ROWS)} paymaster={null} deps={{ client: proofChainClient(CHAIN), fetchConfig: never, lists: LISTS }} />);
    expect(within(paid()).getByText("…")).toBeInTheDocument();
    await waitFor(() => expect(paid().textContent).toContain(EXPECTED[0]), { timeout: 10_000 });
    expect(paid().textContent).toBe(`${PAID_LABEL}${EXPECTED.join(" ")}`);
    expect([...paid().querySelectorAll(".font-mono")].map((n) => n.textContent)).toEqual(["5", "2", "1", "1"]);
    expect(screen.getByTestId("proof-outside-briefs").textContent).toBe("5");
    expect(screen.getByTestId("proof-team-briefs").textContent).toBe("1");
    // A row of its own, right after the grid of the nine lines, never one of them.
    expect(paid().closest("dl")).toBeNull();
    expect(paid().previousElementSibling?.tagName).toBe("DL");
    expect(paid().textContent).not.toContain(SPONSOR_NOTE);
    expect(paid().textContent).not.toMatch(/reward|bonus|earn|airdrop|free gas/i);
  });

  it("says who sponsors briefs under the line while a paymaster is set", async () => {
    render(<ProofApp initial={proofConfig(ROWS)} paymaster={PROXY} deps={{ client: proofChainClient(CHAIN), fetchConfig: never, lists: LISTS }} />);
    await waitFor(() => expect(paid().textContent).toContain(EXPECTED[0]), { timeout: 10_000 });
    expect(within(paid()).getByText(SPONSOR_NOTE)).toBeInTheDocument();
  });

  it("says not deployed while no inbox is recorded, and shows a dash when Base cannot be read", async () => {
    const { unmount } = render(<ProofApp initial={proofConfig(ROWS.filter(() => false))} paymaster={null} deps={{ fetchConfig: never, lists: LISTS }} />);
    expect(paid().textContent).toBe(`${PAID_LABEL}not deployed`);
    unmount();
    render(<ProofApp initial={proofConfig(ROWS)} deps={{ client: proofChainClient(CHAIN, { fail: true }), fetchConfig: never, lists: LISTS }} />);
    await waitFor(() => expect(document.querySelector('[data-proof-state="error"]')).not.toBeNull(), { timeout: 10_000 });
    expect(within(paid()).getByText("—")).toHaveAttribute("aria-hidden", "true");
    expect(within(paid()).getByText("not read")).toHaveClass("sr-only");
  });
});
