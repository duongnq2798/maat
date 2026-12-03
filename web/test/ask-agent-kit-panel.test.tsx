// The agent kit as /ask shows it (traction plan P0-9, S3b): closed under "For builders", each snippet built from the
// brief in the box (a sample until there is one), Bankr marked not yet tested, and a Copy button on each.
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import type { Address } from "viem";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AskApp } from "@/app/(site)/ask/AskApp";
import { agentKit, KIT_SAMPLE, KIT_TITLE, MCP_SERVER } from "@/app/(site)/ask/agent-kit";
import type { AskConfig } from "@/app/(site)/ask/config";
import { fakeLedgerClient, hash32 } from "./helpers/fake-ledger";

const VAULT: Address = "0x00000000000000000000000000000000000Aa001";
const INBOX: Address = "0x00000000000000000000000000000000000B0001";

async function setup() {
  const config: AskConfig = { open: true, vault: VAULT, deployTx: hash32(4242), inbox: { inbox: INBOX, deployTx: hash32(4242) }, deployments: [] };
  render(
    <AskApp
      initial={config}
      deps={{
        client: fakeLedgerClient({ head: 1n, logs: [] }),
        fetchConfig: () => new Promise(() => {}),
        team: async () => ({ members: new Set<string>(), complete: true }),
        watch: (onChange) => {
          onChange([]);
          return () => {};
        },
        baseAccount: async () => ({ request: async () => null }),
      }}
    />,
  );
  const send = screen.getByRole("region", { name: "Send a brief" });
  const builders = within(send).getByText("For builders").closest("details")!;
  // Closed, the disclosure holds no kit: it renders once a builder opens it.
  expect(within(builders).queryByRole("region", { name: KIT_TITLE })).toBeNull();
  act(() => {
    builders.open = true;
    builders.dispatchEvent(new Event("toggle"));
  });
  // The kit is its own chunk, loaded on open.
  return { builders, kit: await within(builders).findByRole("region", { name: KIT_TITLE }) };
}

const snippet = (kit: HTMLElement, name: string) => kit.querySelector(`[data-kit-snippet="${name}"] pre`)!.textContent!;

afterEach(() => vi.unstubAllGlobals());

describe("/ask's agent kit", () => {
  it("sits under For builders, closed until opened, with its five ways to send", async () => {
    const { builders, kit } = await setup();
    expect(builders.open).toBe(true);
    expect(within(kit).getByRole("heading", { name: KIT_TITLE })).toBeInTheDocument();
    for (const name of ["cast", "viem", "ethereum", "mcp", "bankr"]) expect(kit.querySelector(`[data-kit-snippet="${name}"] pre`), name).not.toBeNull();
    expect(kit).toHaveTextContent(MCP_SERVER);
    expect(kit).toHaveTextContent("draft_brief");
    expect(kit).toHaveTextContent("scripts/brief.mjs");
  });

  it("marks the Bankr JSON not yet tested, and never claims Bankr works or is a partner", async () => {
    const { kit } = await setup();
    const bankr = kit.querySelector('[data-kit-snippet="bankr"]')!;
    expect(bankr).toHaveAttribute("data-kit-untested", "");
    expect(within(bankr as HTMLElement).getByText("Not yet tested")).toBeInTheDocument();
    expect(bankr).toHaveTextContent(/Not yet tested: nobody has sent a brief from a Bankr wallet yet\./);
    expect(kit.textContent).not.toMatch(/Bankr integration|works from a Bankr wallet|partner|endorsed|backed by/i);
    expect(kit.textContent).not.toMatch(/no rewards?\b|\b(earn|airdrop|reward|prize|bounty)|answers every|always answers|will answer/i);
  });

  it("builds every snippet from the sample until a brief is written, then from the brief, to the page's inbox", async () => {
    const { kit } = await setup();
    // The Builder Code cannot be read from this empty chain, so the snippets go without it, as /ask's own send would.
    const sample = agentKit({ inbox: INBOX, text: KIT_SAMPLE, code: null });
    expect(snippet(kit, "bankr")).toBe(sample.bankr);
    expect(snippet(kit, "cast")).toBe(sample.cast);
    expect(kit.querySelector("[data-kit-text]")).toHaveAttribute("data-kit-text", "sample");

    fireEvent.change(screen.getByLabelText("Your brief"), { target: { value: "Sell it all now." } });
    const mine = agentKit({ inbox: INBOX, text: "Sell it all now.", code: null });
    expect(snippet(kit, "bankr")).toBe(mine.bankr);
    expect(snippet(kit, "viem")).toBe(mine.viem);
    expect(snippet(kit, "ethereum")).toBe(mine.ethereum);
    expect(snippet(kit, "cast")).toBe(mine.cast);
    expect(kit.querySelector("[data-kit-text]")).toHaveAttribute("data-kit-text", "yours");
  });

  it("copies a snippet, and says so; a refused copy says to select it by hand", async () => {
    const { kit } = await setup();
    const writeText = vi.fn(async () => {});
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    const bankr = kit.querySelector('[data-kit-snippet="bankr"]') as HTMLElement;
    await act(async () => fireEvent.click(within(bankr).getByRole("button", { name: /^Copy/ })));
    expect(writeText).toHaveBeenCalledWith(snippet(kit, "bankr"));
    expect(within(bankr).getByRole("button", { name: /^Copied/ })).toBeInTheDocument();
    expect(within(bankr).getByText("Bankr copied.")).toBeInTheDocument();

    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText: async () => Promise.reject(new Error("no")) } });
    const cast = kit.querySelector('[data-kit-snippet="cast"]') as HTMLElement;
    await act(async () => fireEvent.click(within(cast).getByRole("button", { name: /^Copy/ })));
    expect(within(cast).getByText(/select it and copy it by hand/i)).toBeInTheDocument();
  });
});
