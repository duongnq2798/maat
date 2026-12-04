# Maat's lexicon

The words Maat uses in public: one line per slot, the names of who does what, the words that replace retired ones, and
the two lines that tell where the name comes from. Copy on the site, in the docs, in the README, in the film and in
posts uses these lines word for word. [`web/test/lexicon.test.ts`](../../web/test/lexicon.test.ts) holds this page to
its lines and fails on every retired variant in the repository's public copy.

## The lines

| Slot | Line | Where it is used |
| --- | --- | --- |
| Positioning | "The AI agent that knows when not to trade." | The landing's H1, the site's title (`SITE.title`), the README's H3, `og.png` and the film's title card |
| Mechanism | "Claude proposes. The vault decides." | The first words of the landing's How it works lead, the README, the docs' What is Maat, the /ask link preview and the film's title card |
| Invitation | "Try to talk Maat's agent into a bad trade. The vault has the last word." | /ask's link preview (`ASK_INVITATION`) and the film's brief beat; /ask's H1 is its first sentence, and its lead says the second in plain words ("The vault on Base has the last word, and it can say no.", `web/content/ask-dare.ts`) |
| Sign-off | "Every trade is weighed." | The site's footer (`SITE.tagline`), every Weighing card and the film's end card |
| Verdict grammar | "Refused · Market closed (MARKET_CLOSED)" | Every verdict: the plain label, then the reason code exactly as onchain, in parentheses. An allowed one reads "Allowed · All checks passed (OK)" |

The positioning line names the product as a whole. In a sentence, the AI itself is always "Maat's agent".

**Voice rules for the sign-off.** In the text of a post, "Every trade is weighed." appears at most once a week, as a
sign-off, never as a claim. On a card it appears every time, as a fixed part of the frame.

Each line is used as written: no paraphrase, no second motto. "No session, no trade." stays as the one line of its family;
a line for another reason code waits until that code has fired on Base mainnet.

## The names

| Name | Means | Never |
| --- | --- | --- |
| Maat | The project, the vault and the mandate: the standard and the scale | The AI |
| Maat's agent | The AI that proposes trades, which is Claude | "Maat" alone |
| Claude | The model Maat's agent runs on, named in plain text | Tagged on X |
| the vault | `MandateVault` on Base, which checks every intent against the mandate and records its verdict | "the contract decides" |
| the operator | The owner. Until 2026-11-27 it was also the vault's executor and sent intents to the vault by hand; since then the executor is the CDP Server Wallet account of Maat's agent, and the agent runs on the owner's PC | "the agent" |
| outside wallet | A wallet that is not the team's, counted under the published rule, zero included | "user", for a team or red-team wallet |

## The words

- **"held without an update"** instead of "frozen", for a feed or its price in public copy, as the Gap Index's charts
  print a window's hours: "<hours> h held without an update". Where a label has little room, "held" alone: "the held
  answer", "feed held". The word stays free for what is not a feed: a test runs with "a frozen clock".
- **"Maat's agent replied"** instead of "Maat replied", for a reply to a brief.
- **"Claude proposes"** instead of "the LLM proposes", "the AI proposes" or "the model proposes".
- **"the vault decides"** instead of "the contract decides", "the mandate decides" or "a mandate onchain decides". The
  mandate is what the vault checks against; the vault is what decides.

## Plain words

A reader who knows nothing about crypto reads the plain words first, then the term or the code: in brackets after
them, in small type, or in a term card. This holds at the first use of a term on each page. The verdict grammar is the
same rule: "Refused · Market closed (MARKET_CLOSED)" puts the plain label first and the reason code after it, smaller.

**The plain half of every verdict.** `REASON_LABEL` in `web/content/reasons.ts`, word for word. The test holds this
table to it, and the copies in `agent/src/proof/summarize.mjs`, `film/lib/tx.mjs` and the skill's `scripts/check.mjs`
are tested against it too.

| Code | Label |
| --- | --- |
| `OK` | All checks passed |
| `VAULT_PAUSED` | Vault paused |
| `ACTION_NOT_SUPPORTED` | Credit not enabled |
| `TOKEN_NOT_ALLOWED` | Token not allowed |
| `TOKEN_PAUSED` | Token paused |
| `POLICY_BLOCKED` | Blocked by the token's own rules |
| `MARKET_CLOSED` | Market closed |
| `FEED_STALE` | Price feed out of date |
| `BAD_PRICE` | Bad price data |
| `MULTIPLIER_COOLDOWN` | Paused after a stock split |
| `PREMIUM_TOO_HIGH` | Trading price too far from the official price |
| `SIZE_LIMIT` | Over the size limit |
| `CONCENTRATION` | Too much in one stock |
| `PAYEE_NOT_ALLOWED` | Recipient not approved |
| `INSUFFICIENT_BALANCE` | Not enough funds |
| `SWAP_FAILED` | Swap failed |
| `TRANSFER_FAILED` | Transfer failed |
| `CREDIT_FAILED` | Lending call failed |
| `HEALTH_FACTOR_LOW` | Loan too close to its limit |
| `DERISK_WINDOW` | Extra safety before a weekend or holiday |

**One sentence may follow a verdict:** that code's `REASON_MEANING`, in the same plain words, as the Refusals section and
the ledger print it. It is part of the rule, not a paraphrase of the verdict. The docs keep their own lines,
`REASON_MEANING_DOCS`, in the contracts' terms.

**The nine checks,** in the vault's order: `CHECK_LABELS` in `web/content/engine.ts`, word for word.

| # | Check |
| --- | --- |
| 1 | Token allowed |
| 2 | Token not paused |
| 3 | Token transfer allowed |
| 4 | NYSE is open |
| 5 | Official price is fresh |
| 6 | No stock split under way |
| 7 | Trading price near official |
| 8 | Within size limits |
| 9 | Not too much in one stock |

**The words.**

- **"official price"** for Chainlink's price, the oracle or the feed: "the official price (Chainlink)". It pairs with
  "held without an update".
- **"trading price"** for the pool's price or its TWAP: "the trading price (Aerodrome, the exchange), averaged over 30
  minutes".
- **"public receipt"** for a transaction hash used as a link: the hash goes in the link's title.
- **"fingerprint"** for keccak256 or the rationale hash: "a fingerprint of Claude's words (keccak256)".
- **"rehearsal"** for a fork: "a copy of Base, no real money". The fork labels themselves stay word for word.
- **"free dry check"** for eth_call or a preview: "the vault answers and nothing is sent".
- **Units:** the percent first and the bps after it, "1% (100 bps)"; "points" for "pp"; hours and minutes, never a
  bare count of seconds: "25 h", "30 min".
- **Company names:** a stock token's company at its first use, "NVDAc (NVIDIA)" in a line of code-like words, or
  "NVIDIA · NVDAc" in a picker.
- **The Gap Index** keeps its name, a product already named in posts. Its first use on a page glosses it: "Weekend
  prices (Gap Index)".

**The first term cards.** The approved text for each, as the story plan of 2026-12-03 (section 5.2) gives it.

| Term | Card text |
| --- | --- |
| vault | The account that holds the owner's money and checks every trade against its rules. Only the owner can put money in or take it out. |
| Base | A public blockchain built by Coinbase: anyone can read every record, and nobody can edit it later. |
| onchain | Written on Base, in public. Nobody can edit it later, us included. |
| rulebook (mandate) | The vault's public rules. Changing one takes a 24-hour public wait. |
| Decision | The vault's recorded yes or no, with its reason. |
| stock token | A token on Base that follows a US share's price; NVDAc follows NVIDIA. |
| official price | Chainlink's price for the share. Over a weekend it can go two days without an update (48 to 57 hours in November). |
| trading price | The token's price on Aerodrome, an exchange on Base. |
| public receipt | The transaction on Base that holds the Decision; Basescan shows it. |
| fingerprint | A hash of Claude's words. Change one letter and it no longer matches. |
| free dry check | The vault answers "would you accept this?" and nothing is sent (eth_call). |
| probe | A $1 test trade the owner scheduled. |
| rehearsal | A copy of Base with no real money (a fork). |
| % points | The difference between two percentages: 26% vs 30% is 4 points. |
| USDC | A digital dollar on Base; 1 USDC is meant to be worth $1. The vault holds its cash in it. |
| Claude | The AI model, made by Anthropic, that Maat's agent asks for each trade idea. |
| NYSE | The New York Stock Exchange. Its opening hours, New York time, decide when the vault may trade. |

**What stays as it is:** the H1, "Claude proposes. The vault decides.", "Every trade is weighed.", "No session, no
trade.", "Maat's agent" (never "Maat is an AI"), "held without an update" (never "frozen"), the verdict grammar, the
"fork replay / dry-run, not a live Decision" labels, and "Compute bill paid · $1.00 · to the owner's allowlisted
address".

**The landing's scan.** On the landing's sections (`web/components/sections/`, but for Agent builders, the section for
developers) and in the hero's words (`web/content/hero.ts`), the test fails on "oracle", "TWAP", "calldata" and
"keccak256" in prose, and on a value in bps alone: "keccak256" in brackets after its plain word and bps in brackets
after a percent pass. `PENDING_PLAIN_LANES` skips the files another open lane rewrites, the Problem section and the
Weighbook, and a test fails once a listed file is clean.

## The name

The long version, told once, in words. Wherever it appears, it links its source.

> In the Egyptian Book of the Dead, a heart is weighed against a feather that stands for Ma'at: what is right. A heart that does not balance does not pass. Maat weighs every trade its AI agent proposes against a written mandate, and the chain records the verdict either way.

Source: the British Museum's text on the [Page from the Book of the Dead of Hunefer](https://artsandculture.google.com/asset/page-from-the-book-of-the-dead-of-hunefer/-gFGdB-pjqRpeg),
on Google Arts & Culture. "What is right" is its wording for what the feather means in this context.

The short version, for a single line:

> Named for Ma'at, whose feather every heart was weighed against. Here the feather is the mandate.

The long version is the first section of the docs' [What is Maat](../../web/content/docs/get-started/what-is-maat.mdx).
The short version is the line under the README's H3 and on the film's end card.

The myth is told in words, and never "divine". The scale, the hall's light lines (arch, floor line, grid), the feather
ring and the sigils are drawn. Nothing else is: no papyrus, hieroglyphs, gold or gods.

## Retired variants

The test fails on each of these in public copy. Each has one replacement.

| Retired | Say instead |
| --- | --- |
| "The LLM proposes. The contract decides." | "Claude proposes. The vault decides." |
| "LLM proposes, contract decides." | "Claude proposes. The vault decides." |
| "The model may advise. The contract decides." | "Claude proposes. The vault decides." |
| "The agent proposes. The mandate decides." | "Claude proposes. The vault decides." |
| "the agent proposes, the contract decides" | "Claude proposes. The vault decides." |
| "Claude proposes every trade and an onchain mandate decides" | "Claude proposes. The vault decides." |
| "the contract decides", "the mandate decides", "a mandate onchain decides" | "the vault decides" |
| "the LLM proposes", "the AI proposes", "the model proposes" | "Claude proposes" |
| "Maat is an AI agent", "Maat is a treasury agent", "Maat, the treasury agent", "Maat's AI" | "Maat's agent", with Maat as the project and the vault |
| "You are Maat," in the agent's prompt | "You are Maat's agent," |
| "Maat replied" | "Maat's agent replied" |
| "frozen", for a feed or its price: "49.40 h frozen", "the frozen answer", "frozen over the weekend" | "held without an update" |
| "divine", for Ma'at | "what is right" |

## What the test reads

The scan covers the public copy: `README.md`, Markdown under `docs/`, and everything under `web/content/`,
`web/components/`, `web/app/` and `skills/`, plus `film/captions.json`, `film/narration.json`, `ops/journal/README.md`
and `agent/README.md`.
It reads prose only:

- **Markdown and MDX:** the text, including the frontmatter and the alt, title and aria-label values of tags. It skips
  fenced code, inline code, link targets and HTML comments, because code quotes a file word for word: the docs pages'
  excerpts are tested against their source files.
- **TypeScript and JavaScript:** JSX text, string literals and template literals, parsed with the parser Vite ships. It
  skips comments and identifiers, and a string that is one lowercase token, such as a `data-part` value, a key or a slug,
  since those are code.
- **JSON:** string values, not keys, with the same one-token rule.

It never reads `contracts/`, whose NatSpec is deployed and cannot change, or `web/content/generated/`, which
`npm run docs:gen` copies from it and from the agent. It skips the dated specs and plans under `docs/superpowers/`,
each named for the day it records and kept in that day's words, and this page, which quotes the retired variants on
purpose.

Two lists in the test skip files that other open work owns:

- `PENDING_AGENT_R3` names the files of the scope that PR #78 (`feat/agent-voice`) changes: `agent/README.md`, How a
  decision is made and the threat model. The list goes when #78 merges. A test fails once the agent's system prompt
  says "You are Maat's agent" while the list is still there.
- `PENDING_CULTURE_LANES` names files of the `feat/now-market-clock` and `feat/landing-verdict-first` branches that hold
  a retired variant. A test fails once a listed file is clean.
