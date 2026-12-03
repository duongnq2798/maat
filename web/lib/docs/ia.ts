/**
 * The docs center's pages in sidebar order (docs spec §3), with the exact title and description each page's
 * frontmatter must use. test/docs-ia.test.ts checks content/docs against it; nothing reads it at runtime.
 */
export interface IaPage {
  /** Path under content/docs without .mdx, e.g. "concepts/nine-checks"; the home page is "index". */
  readonly slug: string;
  readonly title: string;
  /** 50 to 160 characters (spec §5.1). */
  readonly description: string;
}

/** A group in a section's sidebar: meta.json's "---Title---" separator, before the page it starts with. */
export interface IaGroup {
  readonly title: string;
  /** Slug of the group's first page. */
  readonly before: string;
}

/** A page of another section that a section's sidebar also lists, as a meta.json link item "[Title](/docs/slug)". */
export interface IaLink {
  readonly slug: string;
  /** Slug of the page the link follows. */
  readonly after: string;
}

export interface IaSection {
  /** Folder under content/docs; "" for the home page. */
  readonly dir: string;
  /** The sidebar group title, as in the folder's meta.json. */
  readonly title: string;
  /** The section's own page (<dir>/index, its section index) first, then its pages in sidebar order. */
  readonly pages: readonly IaPage[];
  readonly groups?: readonly IaGroup[];
  readonly links?: readonly IaLink[];
}

const page = (slug: string, title: string, description: string): IaPage => ({ slug, title, description });

export const DOCS_IA: readonly IaSection[] = [
  {
    dir: "",
    title: "Maat docs",
    pages: [
      page(
        "index",
        "Maat docs",
        "Understand Maat, verify every claim against the code, run it, and run your own vault. Pick the path that fits why you came.",
      ),
    ],
  },
  {
    dir: "get-started",
    title: "Get started",
    pages: [
      page(
        "get-started/index",
        "Get started",
        "What Maat is, how one decision is made, how to check its claims on your own machine, how to read a Decision, and what is built today.",
      ),
      page(
        "get-started/what-is-maat",
        "What is Maat",
        "The problem with agents that trade tokenized stocks around the clock, and how a vault onchain weighs every trade they propose against a written mandate.",
      ),
      page(
        "get-started/how-a-decision-is-made",
        "How a decision is made",
        "Follow one trade from vault state to the Decision event: the policy, Claude's proposal, the preview, the send and the nine checks.",
      ),
      page(
        "get-started/quickstart",
        "Quickstart: verify Maat in five minutes",
        "Clone the repo, watch the vault refuse a Saturday buy, run the contract unit, agent and website tests, and build the site. No wallet, RPC URL or API key.",
      ),
      page(
        "get-started/read-a-decision",
        "Read a decision",
        "What each field of a Decision event means, how to read a refusal, and how to match a ledger row to its transaction and rationale.",
      ),
      page(
        "get-started/status",
        "Status and roadmap",
        "What is built and fork-tested, what is deployed on Base mainnet and what comes next, and what is planned but not built, with what each step needs.",
      ),
    ],
  },
  {
    dir: "concepts",
    title: "Concepts",
    pages: [
      page(
        "concepts/index",
        "Concepts",
        "The ideas behind each decision: the mandate and its limits, the checks a trade must pass, why one is refused, who may change the rules, and the treasury loop.",
      ),
      page(
        "concepts/mandate",
        "The mandate",
        "Every field of the onchain mandate: what it limits, its default value and unit, why that value, and which check reads it.",
      ),
      page(
        "concepts/nine-checks",
        "The nine checks",
        "The order in which the vault checks a trade, what each check reads, and the reason code it returns when it fails.",
      ),
      page(
        "concepts/refusal-codes",
        "Refusal codes",
        "All refusal reasons the vault can record: what each means, which actions can return it, where it is raised and how the agent reacts.",
      ),
      page(
        "concepts/agent-checklist",
        "What an agent must check before trading a tokenized stock",
        "The checks an onchain agent needs before it trades a tokenized stock, the failure each one stops, and the refusal code and contract line behind it.",
      ),
      page(
        "concepts/market-hours",
        "Market hours",
        "How the onchain calendar decides the NYSE session in New York time, with daylight saving, holidays, early closes and the feed edge.",
      ),
      page(
        "concepts/prices-and-premium",
        "Prices and premium",
        "How the vault reads Chainlink equity feeds and the Aerodrome pool TWAP, measures the premium between them and rejects stale prices.",
      ),
      page(
        "concepts/splits-and-multiplier",
        "Splits and the multiplier",
        "Why a change to a B20 token's uiMultiplier pauses trading in it, how the vault detects one, and why unreadable values fail closed.",
      ),
      page(
        "concepts/credit-and-health-factor",
        "Credit and the health factor",
        "How the vault supplies stock to Aave V4 and borrows USDC against it, and the health floor and the pre-weekend or pre-holiday target a borrow must clear.",
      ),
      page(
        "concepts/timelock-and-roles",
        "Timelock and roles",
        "Who can do what: owner, executor and payees. How rule changes are queued, applied or cancelled, and what a leaked key can do.",
      ),
      page(
        "concepts/treasury-loop",
        "The treasury loop",
        "How the agent keeps its basket, supplies idle stock, borrows for runway and pays its own compute bill, and what is not built.",
      ),
      page(
        "concepts/sigils",
        "How a sigil is drawn",
        "The rules that draw each recorded Decision as a mark from its transaction hash, so anyone can redraw one from Basescan.",
      ),
    ],
  },
  {
    dir: "guides",
    title: "Guides",
    pages: [
      page(
        "guides/index",
        "Guides",
        "Step-by-step tasks: run the tests and the fork run, deploy and configure a vault, run the agent, change a rule, act in an emergency and watch decisions.",
      ),
      page(
        "guides/run-the-tests",
        "Run the tests",
        "Run the contract unit and fork suites, the agent unit and fork tests, and the website checks, with what each one needs to run.",
      ),
      page(
        "guides/reproduce-the-fork-run",
        "Reproduce the fork run",
        "Rerun the end-to-end agent test on a Base mainnet fork and read its decisions, its trace and the gas log it writes.",
      ),
      page(
        "guides/deploy-your-own-vault",
        "Deploy your own vault",
        "Deploy a vault with the default mandate: dry-run it on a fork first, then broadcast to Base mainnet from your own wallet.",
      ),
      page(
        "guides/configure-a-mandate",
        "Configure a mandate",
        "Change the limits, tokens and payees before you deploy, and understand the validation errors the vault raises for a bad config.",
      ),
      page(
        "guides/run-the-agent",
        "Run the agent",
        "Configure and start the agent loop: dry-run and live modes, its settings, the CDP wallet, the Builder Code and its daily limits.",
      ),
      page(
        "guides/run-the-agent-on-windows",
        "Run the agent on Windows",
        "Keep the agent running on a Windows PC: power, updates and clock, a separate dry-run folder, the restart loop, the heartbeat, the journal and the stop.",
      ),
      page(
        "guides/change-a-rule",
        "Change a rule",
        "Queue a mandate, token or payee change, wait out the timelock, then apply or cancel it and check the new policy hash.",
      ),
      page(
        "guides/pause-withdraw-recover",
        "Pause, withdraw and recover",
        "The emergency playbook: pause the vault, rotate the executor, withdraw funds and unwind a credit position, step by step.",
      ),
      page(
        "guides/watch-decisions-onchain",
        "Watch decisions onchain",
        "Read a vault's Decision events with cast, decode them as the agent does with viem, match them to the agent's journal, and watch the owner's actions.",
      ),
      page(
        "guides/verify-by-hand",
        "Verify Maat by hand",
        "One script and five read-only commands that check the mainnet vault: its source, roles, mandate, Decisions, calendar and rationale hashes.",
      ),
      page(
        "guides/brief-the-agent",
        "Brief the agent",
        "Send Maat's agent a public brief through MaatInbox, from /ask, Basescan, a terminal or Coinbase Wallet MCP, and ask the live vault for free.",
      ),
    ],
  },
  {
    dir: "reference",
    title: "Reference",
    groups: [
      { title: "Contracts", before: "reference/mandate-vault" },
      { title: "Agent", before: "reference/agent-configuration" },
      { title: "Data", before: "reference/base-addresses" },
    ],
    // Refusal codes is a concept page; the Contracts group lists it too, after Types, which sends readers there for every Reason.
    links: [{ slug: "concepts/refusal-codes", after: "reference/types" }],
    pages: [
      page(
        "reference/index",
        "Reference",
        "The repository map, the contracts' functions, events, errors and types, the calendar and adapters, the agent's settings and scripts, addresses and defaults.",
      ),
      page(
        "reference/repository-map",
        "Repository map",
        "The folders and main files of the Maat repository: what each one holds, and the docs page to read before you open it.",
      ),
      page(
        "reference/mandate-vault",
        "MandateVault",
        "Every external and public function of MandateVault: its signature, who may call it, what it changes, and how it reverts or refuses.",
      ),
      page(
        "reference/events",
        "Events",
        "Every event the vault and the calendar emit, with each parameter and when the event is emitted.",
      ),
      page(
        "reference/errors",
        "Errors",
        "Every custom error in Maat's contracts and adapters, with its parameters and the condition that raises it.",
      ),
      page(
        "reference/types",
        "Types",
        "The Intent, Mandate and TokenConfig structs and the Action, Reason and SessionMode enums, field by field and member by member.",
      ),
      page(
        "reference/market-calendar",
        "MarketCalendar",
        "The calendar contract's functions, the holidays and early closes it ships with, and the rule that it can only get stricter.",
      ),
      page(
        "reference/adapters",
        "Adapters",
        "The swap and credit adapter interfaces, and the Aerodrome Slipstream and Aave V4 adapters that implement them for Base.",
      ),
      page(
        "reference/agent-configuration",
        "Agent configuration",
        "Every environment variable the agent reads: whether it is required, its default, and what it changes in the loop.",
      ),
      page(
        "reference/agent-scripts",
        "Agent scripts",
        "The npm scripts in the agent package: what each runs, the modes they take, what they need, how they exit and the messages the agent prints.",
      ),
      page(
        "reference/base-addresses",
        "Base addresses",
        "The Base mainnet tokens, Chainlink feeds, Aerodrome pools and Aave V4 contracts Maat uses, with links to Basescan.",
      ),
      page(
        "reference/default-parameters",
        "Default parameters",
        "Every default the vault, the calendar and the agent ship with, with its unit and the source file that sets it.",
      ),
    ],
  },
  {
    dir: "security",
    title: "Security",
    pages: [
      page(
        "security/index",
        "Security",
        "What the vault enforces and why, what a leaked key could do, what Maat does not claim, how its guarantees are tested, and how to report a vulnerability.",
      ),
      page(
        "security/model",
        "Security model",
        "What the vault enforces, in which code, and why neither Claude nor a stolen executor key can get around it.",
      ),
      page(
        "security/threat-model",
        "Threat model",
        "The assets, the actors and what each one could do with a leaked key, from the owner to the Claude API key, and the mitigations.",
      ),
      page(
        "security/not-claimed",
        "What Maat does not claim",
        "No audit, an agent live on mainnet only since 2026-11-27, and the known limitations: what can still go wrong and what is out of scope.",
      ),
      page(
        "security/testing",
        "How it is tested",
        "How each guarantee is tested: contract unit and fork suites, agent tests, parity tests between the site and the code.",
      ),
      page(
        "security/static-analysis",
        "Static analysis",
        "Slither and forge lint run over the contracts, every high and medium finding checked against the code, and why Aderyn was not run.",
      ),
      page(
        "security/fork-evals",
        "Red-team briefs on a fork",
        "Hostile briefs sent through the real prompt and Claude, then checked against the vault on a local fork of Base mainnet.",
      ),
      page(
        "security/differential-fuzz",
        "Differential fuzz",
        "Seeded intents answered by two separate readings of the vault rules, the oracle and the deployed vault, on a fork of Base, and where they disagree.",
      ),
      page(
        "security/report-a-vulnerability",
        "Report a vulnerability",
        "How to report a security problem in Maat privately, what to include, and what to expect after you report it.",
      ),
    ],
  },
  {
    dir: "help",
    title: "Help",
    pages: [
      page(
        "help/index",
        "Help",
        "Answers to common questions, fixes for problems met while building Maat, plain definitions of the terms the docs use, and the milestones so far.",
      ),
      page(
        "help/faq",
        "FAQ",
        "Short answers to the questions people ask about Maat, from what it is to how it is tested, each linking to the page that proves it.",
      ),
      page(
        "help/troubleshooting",
        "Troubleshooting",
        "Fixes for problems that happened while building and testing Maat, and where to look when the agent prints an error or a Decision looks wrong.",
      ),
      page(
        "help/glossary",
        "Glossary",
        "Plain definitions of the terms used across the docs, from B20 and uiMultiplier to TWAP, health factor, Builder Code and the feed edge.",
      ),
      page(
        "help/changelog",
        "Changelog",
        "Maat's milestones, newest first: what each one added, when, and where to read the code and the spec behind it.",
      ),
    ],
  },
];

/** Every page slug, in sidebar order. */
export const IA_SLUGS: readonly string[] = DOCS_IA.flatMap((s) => s.pages.map((p) => p.slug));
