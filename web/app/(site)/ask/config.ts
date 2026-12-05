import type { Address, Hash } from "viem";
import { z } from "zod";
import { sameHex, sameProofConfig } from "@/app/(site)/proof/config";
import type { TeamInputs } from "@/app/(site)/proof/team";
import { ASK_OPEN, ASK_PAYMASTER } from "@/content/ask-open";
import { deploymentConfig } from "@/lib/chain/config";
import { inboxDeployment, type InboxDeployment } from "@/lib/chain/inbox";
import type { Deployment } from "@/lib/docs/docs-data";
import type { SitePage } from "@/lib/docs/markdown";

/** /ask as llms.txt lists it under Site once the page is open; its description is its meta description, word for word. */
export const ASK_SITE_PAGE: SitePage = {
  path: "/ask",
  title: "Brief the agent",
  description: "Send Maat's agent a public brief from your wallet on Base, and ask the live vault, for free, what it would answer to any intent.",
};

/** What /ask reads: the vault it previews against, the inbox it sends to, the owner's switch, and the deploy rows. */
export interface AskConfig {
  vault: Address | null;
  deployTx: Hash | null;
  /** Null until deployments/README.md records a Base mainnet MaatInbox address. */
  inbox: InboxDeployment | null;
  /** The owner's switch, content/ask-open.ts. */
  open: boolean;
  /**
   * The paymaster proxy that may pay a brief's network fee (content/ask-open.ts, ASK_PAYMASTER). Absent or null: no
   * sponsorship, and the page asks no wallet for its capabilities.
   */
  paymaster?: string | null;
  /** Every Base mainnet row of deployments/README.md, whose deployers and vault /proof's team trace reads. */
  deployments: TeamInputs["deployments"];
}

export function askConfig(rows: readonly Deployment[], open: boolean = ASK_OPEN, paymaster: string | null = ASK_PAYMASTER): AskConfig {
  const v = deploymentConfig(rows);
  return {
    vault: v?.vault ?? null,
    deployTx: v?.deployTx ?? null,
    inbox: inboxDeployment(rows),
    open,
    paymaster,
    deployments: rows.filter((r) => r.network === "Base mainnet").map(({ contract, address, tx }) => ({ contract, address, tx })),
  };
}

/** Whether /ask sends briefs and shows the feed: the owner's switch is on, and the inbox and the vault are recorded. */
export function askIsOpen(c: AskConfig): c is AskConfig & { vault: Address; inbox: InboxDeployment } {
  return c.open && c.inbox !== null && c.vault !== null;
}

/**
 * Whether two configs give /ask the same page: the same switch, paymaster, vault, deploy tx, inbox and Base mainnet
 * rows. The page keeps the config it has when the runtime one is the same, so the feed's read of Base does not start
 * again.
 */
export function sameAskConfig(a: AskConfig, b: AskConfig): boolean {
  return a.open === b.open && (a.paymaster ?? null) === (b.paymaster ?? null) && sameHex(a.vault, b.vault) && sameHex(a.deployTx, b.deployTx) && sameProofConfig(a, b);
}

/**
 * A paymaster proxy's URL as /ask takes it: https only, since a wallet refuses any other (Coinbase's paymasterService
 * reference, read 5 Dec 2026), or null for none. A file that leaves it out means none.
 */
export const paymasterSchema = z.string().url().startsWith("https://").nullable();

const deploymentsSchema = z.object({
  contracts: z.array(z.object({ network: z.string(), contract: z.string(), address: z.string(), tx: z.string(), date: z.string() })),
});
const switchSchema = z.object({ open: z.boolean(), paymaster: paymasterSchema.optional() });

async function readJson<T>(fetchImpl: typeof fetch, path: string, schema: z.ZodType<T>): Promise<T> {
  const res = await fetchImpl(path, { cache: "no-cache" });
  if (!res.ok) throw new Error(`${path} answered HTTP ${res.status}`);
  return schema.parse(await res.json());
}

/**
 * The table as /data/deployments.json serves it and the switch as /data/ask.json serves it, read at runtime as /ledger
 * reads the table, so the e2e suite can serve its own inbox and open the page on the real build. Throws when either
 * file cannot be read or does not have its shape.
 */
export async function fetchAskConfig(fetchImpl: typeof fetch = (...a) => fetch(...a)): Promise<AskConfig> {
  const [table, flag] = await Promise.all([readJson(fetchImpl, "/data/deployments.json", deploymentsSchema), readJson(fetchImpl, "/data/ask.json", switchSchema)]);
  return askConfig(table.contracts, flag.open, flag.paymaster ?? null);
}
