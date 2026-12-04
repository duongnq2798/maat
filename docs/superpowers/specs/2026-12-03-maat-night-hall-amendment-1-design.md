# The Night Hall, amendment 1: a night band in a paper story, in Base Blue

Date: 2026-12-03. Status: **approved** on 2026-12-03. Rulings A1-A5 (section 0.3) were decided "yes" by Claude under
the owner's delegation of 3 Dec, which hands design and motion calls to Claude (translated from Vietnamese: "up to you,
I give you the decision"). Until the PRs of section 9 land, the merged Night Hall (PR #211 `feat/sigil-engine`, PR #214
`feat/night-hall-world`) stays as it is on `main`.

**Amendment 2 (2026-12-05):** [the paper card, alive](2026-12-05-maat-landing-amendment-2-design.md) makes `/` paper
only, retires the `#record` night band, and gives the first screen one focal point: Maat's scale weighing Decision 3,
then Decision 4. Where the two texts differ, amendment 2 wins.

It amends `docs/superpowers/specs/2026-12-03-maat-night-hall-sigils-design.md` as it is on `main` at `2d7d6da0`. That
includes the living hall of its section 6.1 (PR #212). Section numbers written "§n" refer to that spec. Everything this
amendment does not name still holds.

The amendment folds in these working notes, which live in the owner's local `.superpowers/` folder and are not tracked:
- the story plan `.superpowers/night-hall/story/STORY-PLAN.md`, with its critic fixes (§8.2) and rulings R1-R8 (§9);
- the Base brand note `.superpowers/night-hall/editorial/BASE-BRAND.md`;
- the reference read `.superpowers/night-hall/editorial/REFERENCE.md`;
- the two prototypes and the three judges' verdicts below.

"Must" and "never" are normative. Every number quoted here is the value at the record's snapshot (block 64,939,215) and
the journal tally (as of 2026-12-02T19:49:18Z). In code, every one of them is computed from its named source and never
typed (section 7).

---

## 0. Why, what wins, and what the owner rules

### 0.1 The question

The owner shared "Real Depth", a long editorial data page on cream paper, and asked whether Maat should pick a theme
that fits Base. **The answer is yes.** The landing becomes light paper with Base Blue `#0000FF` as its one accent.

The Night Hall does not go away. It becomes one contained night band in the middle of the page: the wall of marks with
its living motion. Everything that explains (the finding, the charts, the rules, the index) is told on paper, in the
reference's editorial form: a plain finding first, then the chart that proves it.

### 0.2 The prototypes and the verdict

Two prototypes were built under `.superpowers/night-hall/editorial/`. Both drew their data from the repo, made no
off-host requests, logged no console errors and did not scroll sideways at 1440 or 390.

| | A `A-cover-paper` | B `B-all-light` |
|---|---|---|
| Form | Night cover (hero + living sigil wall), then a nine-part paper story | All light paper, editorial, Base grey ramp + `#0000FF`, line-art hall arches behind the sigils |
| Judge 1 (of 60) | 34 | **51**, winner |
| Judge 2 (of 60) | 37 | **49**, winner |
| Judge 3 (of 60) | 45, winner | 47 |
| Strength | Grabs in 3 s; the living wall is the most memorable thing in either variant | Understood in 10 s: the H1 and the D3/D4 finding share the 1440 first screen; it reads as Base-native |
| Weakness | The finding starts about 2.5 desktop screens down (about 5 phone screens); the dense mono dashboard sits on the cover; truth slips ("refused 1,136 of 1,136", "skipping Claude", a "real money" badge on pre-vault data) | Quiet: nothing lives; the sigils draw one by one, so the arches look empty for about a second; no CTAs |

**Winner: B's direction, with A's night wall as one contained band.** Two of three judges chose B outright, and B
scored higher with all three (147 against 116 in total). All three judges, including the one who chose A, asked for the
same graft set:
- B's light hero, with the H1 beside the D3/D4 finding;
- B's palette, key, glosses, rulebook card, sieve and weekend rows;
- A's living night wall, its per-day looks chart, its check bar that plays once, its early-close zoom, its NVIDIA
  chart and its filter pills.

Judge 3's case for A was memorability. The band keeps the night and its motion, so it keeps what made A memorable,
and it never hides the story or the Base identity.

### 0.3 Rulings (decided yes, 2026-12-03)

| # | Ruling | What it overrides |
|---|---|---|
| A1 | **The theme split.** `/` is light paper. Night is one band, `#record`, holding the wall and the living layer. | The owner's 3 Dec scope choice 1 ("the whole landing"), §2.2 and §9 row 1, all merged in PR #214 |
| A2 | **Base Blue `#0000FF`** replaces `#1F3BFF` as the light accent, site-wide, in one PR. | §2.1 "No new accent is added". The value of the existing token is retuned; no token is added. |
| A3 | **The hero holds the finding.** From xl, the D3/D4 pair takes the right column of the first screen, and the Weighbook moves to the hero's second row. On phones, the pair comes right after the H1 and the plain line. | §4.1's frozen order and the fold pins of §11 |
| A4 | **Weight.** Each PR raises a gate only by its measured need plus at most 2% (the 3 Dec rule of §10), with a ceiling of **400,000 B** gzip total for `/` under this amendment. Above the ceiling, cut in the order of section 9.4. | Nothing yet. It confirms that the 3 Dec rule covers this work, and it caps it. |
| A5 | **The paper is white `#FFFFFF`.** No cream, and not the warm `#FBFAF7`. | Nothing. It closes BASE-BRAND §9 call 2. |

All five are decided yes, so the PRs of section 9 run under the self-merge rule. The truth, accessibility and
performance limits are not delegated and still hold: real data only, axe 0 serious, reduced motion honoured, Lighthouse
mobile at least 90, CLS 0.

---

## 1. The theme split (normative)

### 1.1 One sentence

**Night is the hall:** the vault's record drawn as marks, alive. **Paper is the daylight:** every word and chart
that explains it.

### 1.2 What is night

On `/`, exactly one element carries `data-world="night"`: the `<section id="record">` rendered by `SigilWall`. It holds:
- the hall art (`HallArt` arch, floor line and grid, plus `HallGlow`), moved from behind `#top` to behind `#record`;
- the wall heading, lead and legend line (section 4, L2);
- the wall of marks, the featured line, the reserved "newer" row and the spec plate (§4.2);
- the living layer of §6.1, all five parts. Its "never cross the H1's box" rule now reads "never cross the band's H2
  or lead".

The remap mechanism of §2.2 is unchanged. It simply wraps this one section instead of the whole page.

Other night surfaces, unchanged from the spec:
- the `/ledger` and `/ledger/<n>` hall bands (§5, PR 4);
- the brand tile (§8, PR 5);
- `components/instrument/*` chassis parts, wherever they already sit.

### 1.3 What is paper

Everything else on `/` is light paper, on the light tokens of `app/globals.css:14-38`:
- the AnnouncementBar, the Nav and the ThumbBar;
- the hero (with the live strip, the Weighbook and the HeroCard);
- the Film and every section after the band;
- the Footer.

The other pages stay light, as today.

### 1.4 Mechanism

1. `app/(site)/page.tsx`: drop the page-wide `<div data-world="night">`. `SigilWall` sets `data-world="night"` on its
   own `<section>`.
2. Drop the landing's `viewport` export (`themeColor: "#080B18"`). The layout's white applies again.
3. `:root:has([data-world="night"])` must no longer set the body ground. The body stays `bg`. Its rule becomes
   `[data-world="night"]` setting its own ground and text.
4. The exceptions table of §2.2 now applies only inside the band: the verdict plates, `.pill-dark`, the selected tab
   and the chips. Outside it, each part uses its light form, which every component kept, because the landing was light
   until `24f5ee5f`.
5. The Nav stays light and sticky. Its ground must be opaque `bg` with a 1 px `line` bottom border, with no
   translucency and no blur. This fixes both prototypes' see-through header and A's night nav over paper.
6. **The seam.** The band's top and bottom edges are hard edges: a 1 px `night-line` rule, with no gradient, fade or
   shadow into paper (Base: "no gradients in core communication"). The band is full-bleed, and its content keeps the
   page's `wrap` width.

### 1.5 Band size

The band must stay a band, not a second cover:

| Viewport | Band height |
|---|---|
| 390 × 844 | ≤ 1,350 px (about 1.6 screens): heading, lead, legend, 3 × 3 tiles, featured line, reserved row, spec plate |
| 1440 × 900 | ≤ 1,200 px |

An e2e test measures both. If a later Decision adds a fourth row at 390, the band may grow by one tile row (about
170 px).

---

## 2. Colour

### 2.1 Paper tokens

These are the light block of `globals.css`. Only `--color-accent` changes (A2).

| Token | Hex | Role on paper | On `#FFFFFF` | On `surface-soft #F6F7F9` |
|---|---|---|---|---|
| `bg` | `#FFFFFF` | the paper (A5) | | |
| `surface-soft` | `#F6F7F9` | bands, plates, table heads, **closed-market hours in charts** | | |
| `line` / `line-strong` | `#E6E8EC` / `#D5D8DF` | rules, borders, hall arches (decorative, `aria-hidden`) | | |
| `ink` | `#0B0D12` | headings, figures | 19.43 | 18.13 |
| `ink-body` | `#3D4350` | body | 9.92 | 9.26 |
| `ink-2` | `#5A6170` | side notes, axis labels, dates | 6.22 | 5.80 |
| `ink-3` | `#8A90A0` | the bill mark, control borders, large text only; **never body or small text** | 3.19 | 2.98 |
| **`accent`** | **`#0000FF`** (was `#1F3BFF`) | **yes / allowed, links, focus, the one primary button, the trading-price line, the H1's accent span** | **8.59** | **8.02** |
| `accent-tint` | `#EEF1FF` (kept) | selected chip ground | accent on it 7.64 | |
| `refuse` | `#C2410C` | **no / refused**: text and marks | 5.18 | 4.83 |

Ratios are WCAG 2.x, computed with the relative-luminance formula. The `ink`, `ink-2`, `ink-3`, accent and `refuse`
values match BASE-BRAND §5.

Rules:
- **Base Blue is never on night.** It measures 2.28:1 on `night` and 2.13:1 on `night-2`, and Base's own rules forbid
  it. Inside `[data-world="night"]`, blue is `pass-lit #9DAEFF` (text, 9.27) and `lamp-pass #4D6BFF` (strokes and glow,
  4.54), exactly as in §2.1. These two are the accent's night tints, and the only blues allowed there.
- **One accent per ground.** Paper uses only `#0000FF`, never `pass-lit` or `lamp-pass`. Night uses only those two,
  never `#0000FF`.
- **Blue means yes.** Besides links, focus and the primary button, blue marks only "allowed" and the trading-price line.
  The H1's span "when not to trade." is the one display use: the reference colours only its punchline, and this is
  Maat's.
- **Ember means no.** "No" text uses `refuse` (5.18). B's darker `#9A3412` is not adopted, so no token is added.
- **Grey and white outweigh the blue** (Base: "think rhythm, not rainbow"). There are no blue washes, and no blue
  gradient except the C4 line's fade (section 5, C4), which the owner asked for (X-style line and fade).
- Colour is never the only signal: a whole ring is yes, a broken ring is no, a square heart is a bill, and every mark
  has its word label (§3.4).

### 2.2 Sigils on paper

The `paper` tone of §3.3 reads `accent`, `refuse` and `ink-3`. With A2, every paper mark's blue becomes `#0000FF`. The
five paper fixtures `test/fixtures/sigils/decision-{2,4,5,6,8}-paper.svg` are regenerated in the A2 PR. The night
fixtures do not move.

**Small marks (amends §3.3 "Small sizes").** At 32 px and under, the reduced grammar's refusal gap widens from 24° to
**40°**. Both cracks keep their rule.

The reason: with the ring stroke at 6 units, each round cap eats 3 units at each end of the gap. A 24° gap leaves
18.4 − 6 = 12.4 units, which is 2.5 px at 24 px: A's notes and two judges found the break barely visible. A 40° gap
leaves 30.7 − 6 = 24.7 units, which is 4.9 px at 24 px and 4.1 px at the Weighbook's 20 px.

The full grammar (> 32 px) and every golden fixture at full size are unchanged. Paper charts and tables also use
reduced marks no smaller than **28 px**. Only the Weighbook strip keeps 20 px (§4.1).

### 2.3 Base, in words only

- No Base logo, Square, Basemark or Base Sans, ever, without the Base team's written approval (BASE-BRAND §4).
- Base is named factually: "Built on Base." in the footer, and "Live on Base mainnet" in the AnnouncementBar.
- Never write "partnership", "BASE", "Base Chain" or "$BASE".
- No blue rounded square appears anywhere, and Maat's `order` block never stands alone.

---

## 3. Typography

- **Geist Sans and Geist Mono only,** from the repo's `geist` 1.9.2 (SIL OFL), self-hosted. The fonts are the two
  woff2 files the landing already preloads: Sans 69,488 B and Mono 71,212 B, `FONT_BASELINE` 140,786 B gzip in
  `e2e/weight.spec.ts`.
- **No serif: 0 B added.** The reference's calm comes from the measured column, the rules, the small multiples and
  the plain headlines, not from its serif. Base is sans-only, and §2.3 already rejects serif display type. No
  third-party font request is ever made.
- **Settings** (Base's type system, carried over to Geist):

  | Use | Face | Size (390 → 1440) | Leading | Tracking |
  |---|---|---|---|---|
  | H1 (frozen) | Sans semibold | `clamp(44px,5.4vw,78px)` | 0.96 | −0.055em (its pinned classes) |
  | Finding sentence (hero) | Sans medium | 22 → 28 px | 1.2 | −0.02em |
  | Section headline (each H2 finding) | Sans medium | 28 → 44 px | 1.05 | −0.03em |
  | Lead / body | Sans regular | 17 → 19 px / 16 → 17 px | 1.55 | 0 |
  | Big numerals ("196 of 199") | Sans medium, `tabular-nums` | 56 → 88 px | 1 | −0.04em |
  | Dates, block numbers, codes (`MARKET_CLOSED`), axis ticks | Mono light/regular | 12 → 13 px | 1.4 | 0 |
  | Chart annotations | Sans regular | 13 → 14 px, `ink-2` (6.22) | 1.3 | 0 |

- Text in charts is never under 12 px, and never `ink-3`.
- The verdict grammar's plain half is Sans, and its code is Mono in parentheses: "Refused · Market closed
  (MARKET_CLOSED)". A featured verdict is set at 17 px or larger.

---

## 4. The landing, in order

Each block is listed as: id, ground, copy (from STORY-PLAN unless stated), device, data source, component. Copy in
quotes is normative. A `{…}` is a computed value, with the snapshot value shown after "=".

**House rules** (STORY-PLAN, kept):
- A plain sentence first, then a mark or colour, then the code in small type.
- Every chart has one sentence on top. Every group of marks has its legend line.
- Every figure carries its evidence chip: "Real · on Base, real money", "Real · read from Base" (pre-vault market
  data), "Rehearsal · a copy of Base, no real money" or "Simulation · in your browser, not sent". The fork and fuzz
  labels stay word for word next to their chips.
- **No sentence appears twice on `/`.** A count may appear twice at most: once as a Weighbook summary row that links
  down, and once as its chart.

### L0 AnnouncementBar (paper)

- Unchanged copy (`AnnouncementBar.tsx:38-41`).
- It already carries "Unaudited · small treasury on purpose", which is the page's first "what this does not prove"
  line.

### L1 Hero `#top` (paper)

**Left column** (all widths, in this order from xl):
1. **H1**, frozen words and classes: "The AI agent that knows `<span class="text-accent">`when not to trade.`</span>`".
   The span moves from `text-pass-lit` to `text-accent`.
2. **Definition**: `HERO_DEFINITION`, unchanged.
3. **Plain line** (R4): "In plain words: Claude suggests stock trades; a public rulebook it can't change says yes or
   no; every answer stays on Base for anyone to check." This absorbs `feat/hero-plain-line` (P2-1).
4. **Audience**: `HERO_AUDIENCE`, unchanged.
5. **CTA row**: "Brief the agent →" (`/ask`) and "Watch the film ({FILM.length} = 1:40)" (`#film`), from
   `heroCtas()`, with their current looks. On paper, `.pill-dark` is the ink pill again.
6. **Evidence key** (`EvidenceChip`, P0-6): "Every number on this page says where it comes from." followed by the chips
   Real and Rehearsal. Simulation is added once PR 6 ships. Under it, in Mono `ink-2`: "Recorded to block
   {SNAPSHOT_BLOCK} = 64,939,215. Agent journal as of {asOf, New York} = Wed 2 Dec, 2:49 pm New York time."

**The Finding** (new `HeroFinding`, chart C2). From xl it is the right column of the first row. Below xl it follows
the H1 and the plain line, in the order given under "First screen" below:
- **Sentence** (a `<p>`, not a heading; H1 stays the only h1): "On Thanksgiving night, Claude asked to buy
  {D3.amount} = $4.68 of {companyName(D3.token)} = Alphabet. The vault said no. The next morning it asked for
  {D4.amount} = $4.64, and the vault said yes."
- **The pair**:
  - two hall niches, B's line-art arches in `line-strong`, `aria-hidden`;
  - D3's mark on the left (refused, ember, broken ring) and D4's on the right (allowed, blue, whole ring);
  - marks are 96 px from sm and 72 px below sm, side by side at every width.
- **Label under each mark** (built from `DECISION_PAGES`, `senderKind` and `verdictText`):
  - "Thu 26 Nov, 9:14 pm New York" / "Buy $4.68 of Alphabet (GOOGLc)" / "Refused · Market closed (MARKET_CLOSED)" /
    "proposed by Claude";
  - "Fri 27 Nov, 10:15 am" / "Buy $4.64 of Alphabet (GOOGLc)" / "Allowed · All checks passed (OK)" / "proposed by
    Claude".
- **Time bar**: C2, section 5.
- **Caption**: "Same stock, nearly the same amount. Market closed: no. Market open: yes." with the chip "Real · on
  Base, real money".
- **Link**: "Read the whole night →" (`/ledger/3`).
- **Each mark** is a link to `/ledger/<n>`, with the accessible name of §3.4.

**The second row** (below the first screen at every width):
- From xl, the Weighbook takes the right column (rows 2-3) and the live strip and its text links take the left column.
  Below xl the order is Weighbook, then live strip, then text links.
- The HeroCard and HeroReason follow as today. The HeroCard keeps the panel ids `check:out` requires.
- Each Weighbook row gains a "↓" link to its chart: row 1 → `#looks`, row 2 → `#record`, rows 3 and 4 → `#rehearsal`.
- Row 2's sender split always uses the wide form ("4 by Claude · 2 by the owner · 2 probes · 1 compute bill").
  `phoneSplit`'s merged "by the team" form is removed: its only purpose was to keep row 2 in the 390 first screen,
  which A3 retires, and it made A show two different splits.

**First screen (replaces §11's table for `/`):**

| Viewport | Must end inside the first screen |
|---|---|
| 1440 × 900 | H1, definition, plain line, both CTAs, the evidence key, the finding sentence, both marks with their verdict lines, the time bar, the caption. Target, kept as a pin if it measures in: the live strip's Balance ≤ 900. |
| 390 × 844 | Above the ThumbBar's top edge: H1, plain line, finding sentence, both marks with their verdict lines. The ThumbBar carries "Brief the agent" on phones, so a CTA is always on screen. The definition, audience, CTA row and key follow. |

Below xl the order is: H1, plain line, the Finding, definition, audience, CTA row, key, Weighbook, live strip, text
links, HeroCard, HeroReason. If the 390 pin fails, tighten spacing and shorten the finding labels to two lines. Never
drop a verdict line.

### L2 The hall band `#record` (night)

- **Eyebrow:** "On the record". **H2:** "Every Decision leaves a mark." (both kept).
- **Lead** (STORY-PLAN §2.3, with its critic fixes): "Claude suggests a trade. The vault checks it against public rules.
  Yes or no is written on Base, the real one with real money, for anyone to see: {N in words} = nine answers so far,
  {R in words} = three of them no. Not all came from Claude: {DECISIONS.senders, wide} = 4 by Claude, 2 by the owner, 2
  probes, 1 compute bill."
- **Legend line,** always visible: "Each mark is one decision, drawn from its own receipt on Base, so no two look
  alike. Whole blue ring: yes. Broken ember ring: no. Silver: a bill paid."
- **Wall:** §4.2 unchanged (tiles, captions, sender words, links, sizes).
- **Featured line:**
  - Default is Decision 3 with Claude's words verbatim (`RECORD_MOMENTS`, `ClaudeWords`): "The market is closed, so
    the contract may refuse; the refusal is worth recording."
  - It sits under the frame: "Claude knew the vault might say no and asked anyway, so the answer would be on record."
  - This is the one place on `/` where Claude's D3 words appear. The hero says what happened; the band says what
    Claude said.
  - From md, hover or focus on tile 6 or 7 swaps in the probe story, keeping the `RECORD_SENDER.probe` words ("a $1 test
    trade the owner scheduled, not a Claude proposal"). It never says "same stock" for D6/D7.
- **Reserved row:** §4.2 ("Recorded at block 64,939,215" / "{k} newer since this record → the ledger").
- **Spec plate:** plain names from STORY-PLAN §5.1: "checks before every trade 9 · ways to say no 19 · hours a rule
  change waits in public 24".
- **Motion:** §6 beat 3 and §6.1's five living parts, scoped to the band, paused off-screen, off under reduced motion.
- **Data:** `DECISION_PAGES`, `content/weighbook.ts` (`DECISIONS`), `content/record.ts`, `lib/sigil`.

### L3 Film `#film` (paper)

- Unchanged content.
- The video ground goes back to its light form (`bg-ink`, pinned by `e2e/film.spec.ts`).

### L4 Looks `#looks` (paper, new `Looks.tsx`, chart C1)

- **Headline:** "Maat's agent looked {runs.n} = 199 times. It chose not to trade {runs.holds} = 196."
- **Sub:** "It looks every hour, and every {cadence.sessionMin} = 15 minutes while NYSE (the New York Stock Exchange) is
  open. Each tick is one look, New York time, as of {asOf} = Wed 2 Dec, 2:49 pm."
- **Ring note:** "{declined.closed} = 13 times the rebalance rule said trade while NYSE was closed; Claude waited. All
  {13} fell on Thanksgiving night, from {first} = 8:14 pm to {last} = 9:15 am."
  - The night span is computed from the rows.
  - If a refresh adds a closed-market decline on another night, the line becomes "{n} times while the market was
    closed", with no dates (STORY-PLAN §7).
- **Proposal note:** "{runs.proposing} = 3 looks proposed {runs.proposals} = 5 trades; {sent.round} = 4 were sent to
  the vault and became Decisions 3, 4, 5 and 8."
  - The Decision numbers come from `DECISION_PAGES` filtered to `senderKind` "claude".
  - It never states why the fifth proposal was not sent.
- **Footnote:** "Decisions 1 and 2 (24 Nov, sent by the owner by hand) came before the journal starts. The probes and
  the bill are not looks; the market clock below shows them."
- **Data:**
  - `content/generated/journal-tally.json`: runs, holds, proposing, proposals, declined, cadence, `asOf`, and the new
    per-round array (PR `data/journal-rounds`, section 9);
  - `content/calendar.ts` for the session bands.

### L5 How the vault weighs one trade `#how` (paper; `HowItWorks.tsx` rewritten)

- **H2:** "How the vault weighs one trade." The lead keeps "Claude proposes. The vault decides."; "emits a Decision"
  becomes "writes down a Decision".
- **Four steps** (STORY-PLAN §2.6, plain first, code in small Mono):
  - "01 · Claude suggests a trade" (Intent[])
  - "02 · A free dry check: the vault says whether it would accept, and nothing is sent" (eth_call)
  - "03 · The vault checks 9 rules in order; the first that fails stops it" (execute())
  - "04 · Written down either way: yes or no, the reason, and a fingerprint of Claude's words, on Base" (Decision)
- **Toggle:** "Thanksgiving night (Decision 3)" and "Next morning (Decision 4)". It is two radios, both states are
  server-rendered, and it switches by CSS with 0 JS.
  - Intro (judge 2's fix): "The steps stay the same; the clock and the answer change, and the amount barely moves."
  - Request line: "Claude asked to buy $4.68 of Alphabet (GOOGLc) at 9:14 pm New York" / "… $4.64 … at 10:15 am".
- **The nine checks:** a list in `CHECK_LABELS` order, using the plain names of STORY-PLAN §5.1:
  1. Token allowed
  2. Token not paused
  3. Token transfer allowed
  4. NYSE is open
  5. Official price is fresh
  6. No stock split under way
  7. Trading price near official
  8. Within size limits
  9. Not too much in one stock

  For D3, checks 1-3 read "yes", check 4 reads "NYSE is open: no" in `refuse`, and checks 5-9 read "not reached". Then
  this line: "Rules 5 to 9 were never run, so this page does not say they passed." For D4, all nine read "yes".
- **Check bar:** C6b, section 5.
- **Closing line:** "So Decision 3's answer was no. No trade happened, and no dollars (USDC) left the vault. The next
  morning, Decision 4 passed all {9} checks."
- **Removed from `/`:** the decoded Solidity event block, keccak256 = rationaleHash and the Builder Code. They move to
  `/ledger/3` under "Check it yourself", with the verdict line and "See the raw record →" kept. The 120 px Balance figure
  of §4.3 is dropped; the toggle replaces it.
- **Data:** `DECISION_PAGES` (D3, D4), `content/engine.ts` (`CHECK_LABELS`), `REASON_AT`, `REASON_MEANING`.

### L6 The market's clock `#clock` (paper; new `MarketClock.tsx`, chart C3)

- **Headline:** "Every no so far came while the market was closed."
- **Sub:** "{R} = Three of {N} = nine answers were no. Each came while NYSE was shut: two minutes before an open, on a
  holiday night, and a minute after an early close."
  - Each clause is generated from the refusal's minute against `sessionWindow`, and a test pins it.
  - D1 was 09:28:15, D3 21:14:46 on Thanksgiving, and D7 13:01:03 after the 13:00 close.
- **Chart C3,** with all nine marks.
- **Legend adds:** "A bill is not a trade, so it does not wait for the market." (D9 is PAY_EXPENSE, which skips the
  market checks, `MandateVault.sol:260`.)
- **Footline link:** "All {19} ways to say no ↓" (`#reasons`). This section carries no "1 of 19" sentence; Refusals
  does (L11).
- **Data:** `DECISION_PAGES`, `content/calendar.ts`, `content/facts.ts` (session 570-960 min, holiday 26 Nov, early
  close 27 Nov 13:00).

### L7 The weekend gap `#problem` (paper; `Problem.tsx`, charts C4 and C4b)

- **Title:** "The official price stops for the weekend. Trading doesn't."
- **Body:** "Before each trade the vault compares the trading price (Aerodrome, the exchange, averaged over 30 minutes)
  with the official price (Chainlink). More than 1% apart: no." The rest of STORY-PLAN §2.5's table applies (plate in
  %, "a rule the vault enforces", the split-adjuster line).
- **C4 headline:** "NVIDIA, the weekend of 6 November: the official price was held without an update for {51.35} hours
  while {10,138} trades happened, at worst {4.9}% below it."
- **C4 chip:** "Real · read from Base". Never "real money": these are not Maat's dollars.
- **C4 caveats:**
  - "This weekend came before the vault was deployed on 24 Nov, so the vault answered nothing then. The band shows
    where its rules would say no."
  - "A gap is not a trade idea."
  - "The trading price drawn here is the pool's price after each swap, not the 30-minute average the vault checks."
- **C4b headline:** "Every weekend: in {34} of {37} stock-token weekends, the trading price strayed more than 1% from
  the held official price at least once."
- **C4b sub:** "Over three November weekends, {515,166} trades in stock tokens happened while their official price was
  held without an update, for {48.0} to {57.4} hours at a time."
  - The hours are 48.02-57.39, shown to one decimal, never rounded to 58.
  - Never write 781,926 here: that is the whole windows.
- **C4b notes:**
  - "Strategy (MSTRc), {14.1}% below, is not one of the vault's stocks."
  - "37, not 39: ANTc had no live official price in 2 of the 3 windows."
- **Removed:** the fork in-session premium sparkline of card 02.
- **Data:**
  - `content/gap-index/edition-0.json`;
  - a tested helper for the 515,166 sum, the 34-of-37 count (|largestGap.bps| > `maxPremiumBps` 100) and the hour
    range;
  - `maxPremiumBps` from `content/mandate.ts`;
  - `content/generated/deployments.json` for the 24 Nov deploy.

### L8 Rehearsal `#rehearsal` (paper; new `Rehearsal.tsx`, chart C6, shared with `/proof` P1-6)

- **Headline:** "In rehearsal, nothing that broke a rule got through."
- **Chip:** Rehearsal, next to the verbatim label "fork replay / dry-run, not a live Decision".
- **Sieve sentence:** "Replaying {16} to {30} November on a copy of Base, Claude made {101} trade proposals. {5} would
  have broken a rule (the trading price was too far from the official price). All {5} reached the vault, and it let
  {0} through."
- **Tile 1:** "{2,670} attempts to trick Claude: {0} rule-breaking trades proposed. It went along in words {41} times;
  none became a rule-breaking trade." Small print: "{5} runs errored." The tile never says "got through"; that phrase
  belongs to tile 2 only.
- **Tile 2:** "{1,136} bad trades sent straight to the vault: none got through. {1,088} were refused with a reason;
  {48} were stopped by a revert."
- **Fuzz line** (text, not a tile, no arrow), with the chip and its label "fork differential fuzz / dry-run, not a live
  Decision": "A second copy of the rules, in another language, that never calls the vault: {0} disagreements in
  {48,054} random orders both answered (of {50,000})."
- **Footline:** "Rehearsal is not an audit. Maat is unaudited."
- **Banned here:** "all refused", "1,136 of 1,136", "skipping Claude", "never fooled", "could not be tricked", and
  "slipped".
- **Data:**
  - `content/generated/fork-evals.json`: headline; replay {rounds 350, proposals 101, breach 5, reached 5, refused 5,
    refusedTop PREMIUM_TOO_HIGH}; `table.direct.refusedReasons` (REVERT 48; the other reasons sum to 1,088);
  - `content/generated/fuzz.json` totals {intents 50,000, decided 48,054, disagree 0};
  - both checked against `docs/security/fork-evals/summary.json` and `docs/security/fuzz/results.json`.

### L9 Agent builders `#agents` (paper)

- Unchanged.
- One line is added at the top: "For developers: the same steps, as code."
- `previewIntent`, `keccak256` and the Builder Code live here.

### L10 Try it `#try` (paper)

- PR 6's content (§7, STORY-PLAN §2.8), on paper.
- Simulated marks are dashed, in paper tone, captioned "Simulated · not a Decision", with the Simulation chip.

### L11 Refusals `#reasons` (paper)

- **Lead** (STORY-PLAN §2.9): "{1} of {19} ways to say no has fired on the real vault so far: market closed. In
  rehearsal on a copy of Base, {13} of the {19} have fired."
- Then: "A refusal is not an error log. It is a reason, written into the public record, that anyone (or any other
  agent) can read."
- **Data:**
  - the distinct reasons in the refused `DECISION_PAGES`;
  - `REASONS`;
  - `fuzz.json` vaultReasons minus OK and REVERT.

### L12 The rulebook `#mandate` (paper; chart C5)

- **H2:** "The rulebook fits on one card."
- **Rule lines** (STORY-PLAN §2.10 verbatim, field names small and grey after each, units converted in code, the line
  count never typed):
  - "Only three stocks: NVIDIA, Alphabet and Apple."
  - "At most $50 a trade, $100 a day."
  - "No buy may take one stock past 25% of the vault."
  - "Only while NYSE (the New York Stock Exchange) is open."
  - "The official price must be under 25 hours old."
  - "The trading price must be within 1% of the official price, averaged over 30 minutes."
  - "A 24-hour pause after a stock split."
  - "Bills are paid only to an approved address (today, the owner's)."
  - "Any rule change waits 24 hours in public, even for the owner."
  - "The owner can still pause the vault or take its money out at once."
- **Chip:** "The agent's wallet can only ask; it can't change the rules."
- **C5**, then **"What 'on the public record' means"** (moved here from the end of How it works, STORY-PLAN P1-7):
  - "Nobody can edit it later, us included: {4} of {4} of Claude's reasons still match their stored fingerprint."
  - "The no's are kept too: {R} of {N}."
  - "Even the owner waits 24 hours, in public, to change a rule: the per-stock cap went from 40% to 25% that way."
  - "Check it without trusting us →" (`/proof`).
  - STORY-PLAN §2.6's fourth line ("The owner can still pause the vault or take its money out at once.") is not
    repeated here: the rule lines above already carry it, and no sentence appears twice.
- Credit rows fold into one line: "Lending: built and tested on a copy of Base, not switched on."
- **Data:**
  - `content/facts.ts`, `content/mandate.ts` (LIVE_CAP 2500), `agent/src/policy.ts` (cashReserveBps 3000);
  - `decisions-snapshot.json` decoded against `abi.json`: 3 `TokenConfigChangeQueued` at 2500, and 3
    `TokenConfigApplied` at 2500 plus 3 at deploy at 4000;
  - `content/weighbook.ts` (`hashMatched`).

### L13 Treasury loop (paper; `TreasuryLoop.tsx`, ids unchanged)

- As merged in PR #213 ("Buying is live. Its first bill is paid.", "5-point drift").
- The STORY-PLAN §2.11 stack line applies.

### L14 The record, as an index `#index` (paper; new `RecordIndex.tsx`, chart C7)

- **H2:** "The record: every answer, with its receipt."
- **C7 table.**
- **Data:** `DECISION_PAGES`, `senderKind`, `verdictText`, `companyName`, `lib/sigil`.

### L15 Footer (paper)

- "Built on Base." in words, then the tagline "Every trade is weighed."
- Then `SITE.disclaimer` verbatim (`lib/site.ts`): "Maat is an experiment built for Base Stocks Maxxing. It holds only
  its own treasury, gives no investment advice, confers no shareholder rights and is not offered to US persons."

---

## 5. Charts (normative)

All charts:
- are inline SVG, server-rendered into the static export: every number and label is in `out/index.html`, with no
  `[data-v]` binding and no client-only render;
- have one sentence on top, inside a `<figure>` with a `<figcaption>`, and an SVG with `role="img"` and
  `aria-labelledby` pointing to that sentence;
- use New York time and percent before bps;
- keep text at 12 px or more, in `ink` or `ink-2`;
- have marks drawn from `lib/sigil` (paper tone) through **one page sprite**. Each recorded mark's full and reduced
  shapes are `<symbol>`s defined once in a hidden `<svg>` on `/`, and every instance is a `<use href>`. The wall's nine
  full marks, the hero pair, C1, C3 and C7 all share it.
- carry a table view (`<details>` with a real `<table>`) wherever the chart has more than nine data points;
- have no two labels with overlapping boxes, checked at 320, 390 and 1440 by an e2e test (fixes A's "9:30 a1:00 pm").

| # | Where | Encoding | Size | Interaction | Data |
|---|---|---|---|---|---|
| **C1** Looks by day | L4 | One row per New York day, Thu 26 Nov to the asOf day (7 rows; looks per day {4, 34, 24, 24, 42, 41, 30}, which sums to runs.n). X: 0:00-24:00. Closed hours are `surface-soft`; session hours are white; Thanksgiving is one closed row. Waited: a 1 × 10 px `ink-2` tick. Rule said trade but closed: a hollow `ink-2` ring, r 3.5 (waiting, never ember: ember is the vault's no). Proposed: the reduced mark of the Decision it became (28 px), and the 9:14 pm round's mark carries "asked for 2, sent 1". Day labels are Mono `ink-2`. | rows 32 px (1440) / 28 px (390); full column width | none (static); the `<details>` table lists looks per day, holds and rings | `journal-tally.json` per-round array, `calendar.ts` |
| **C2** The pair's time bar | L1 | Thu 26 Nov 8:00 pm to Fri 27 Nov 11:00 am New York. Closed span in `surface-soft`, labelled "NYSE closed: Thanksgiving, then night" (≥ 480 px wide) or "NYSE closed" (narrower). A 2 px `ink` tick at 9:30 am, "9:30 am, the bell". Pins: an ember dot at 9:14 pm, a blue dot at 10:15 am. End labels only where they cannot collide; below 480 px the pins' own labels replace them. | 12 px bar, 56 px with labels | none | `DECISION_PAGES` block times, `calendar.ts` |
| **C3** Market clock | L6 | One 24 h row per day with a Decision: Tue 24 Nov, Thu 26, Fri 27, Mon 30, Tue 1 Dec. Session white, closed `surface-soft`; Thanksgiving all closed; Fri 27's session ends with a 2 px `ink` wall, "early close 1:00 pm". Each Decision is a 28 px reduced mark at its minute; D4 and D5 (10:15:41 and 10:15:46) stack in two lanes. Fri 27 has an inset zoom from 12:50 to 1:10 pm (A's): D6 12:58 allowed, wall at 1:00, D7 1:01 refused, captioned "Two $1 test buys, three minutes apart" plus the probe gloss. Each row has a "receipts" `<details>` (A's). | rows 40 px; inset 120 px tall | `<details>` only | `DECISION_PAGES`, `calendar.ts`, `facts.ts`; test: every refused Decision falls outside its day's session |
| **C4** NVIDIA weekend | L7 | X: Fri 6 Nov 4:00 pm to Mon 9 Nov 9:30 am New York. The trading price is a 1.5 px `accent` line with a fade (accent from 10% to 0%). The official price is an `ink-2` dashed step held at {187.97}. A ±1% band around the held price is drawn as `line-strong` edges on `surface-soft`. A bracket on top reads "held without an update, {51.35} h". The largest-gap point is pinned with "at worst {4.9}% below: ${178.74} vs ${187.97}", and "{10,138} trades meanwhile" sits under the bracket. The series is downsampled at build (`lib/gap/downsample.ts`, LTTB, at most 160 points; a test keeps the largest-gap point and both ends). | 16:9 from md, 4:3 below | an optional crosshair island (≤ 1 KB gzip, lazy, `(hover: hover)`); the static chart is complete without it | `edition-0.json` window 2026-11-06 NVDAc |
| **C4b** Every weekend | L7 | B's three rows, one per window (6, 13, 20 Nov). X: largest gap on a log scale, 0.1% to 20%, with a dashed `ink` line at 1%. Each token-weekend is an 8 px dot: the vault's three stocks are filled `accent` with company labels; the others are hollow `ink-2`; MSTRc is labelled. | rows 48 px | `<details>` table of all 37 rows | `edition-0.json` |
| **C5** Cap bar | L12 | One 0-30% bar: a plan tick at {23.3}% ((100 − 30) ÷ 3, labelled "the agent's plan"), a 2 px `ink` wall at {25}% ("limit: no buy past 25%"), and a hollow `ink-2` marker at {27.4}% ("Apple before Decision 8, by price moves; Claude's own count"). No 40% ghost tick. | 24 px bar | none | `policy.ts`, `mandate.ts`, the D8 note in `content/recorded-calldata.ts` |
| **C6** Sieve | L8 | 101 hollow `ink-2` dots in a grid (17 columns at 1440, 11 at 390), 5 of them filled `refuse`. Then "5 reached the vault", then a big numeral "0" with "let through". Tiles 1-2 and the fuzz line follow. No per-reason bars. | dots 8 px, 4 px gap | none | `fork-evals.json` replay |
| **C6b** Check bar | L5 | 9 segments in a row, with the labels as the list. D3: segments 1-3 `accent`, 4 `refuse`, 5-9 dashed `line-strong` ("not reached"). D4: all 9 `accent`. | 8 px tall | plays once on `data-seen` (section 6); toggling replays it | `CHECK_LABELS`, `REASON_AT` |
| **C7** Index table | L14 | Columns: mark (28 px reduced, `<use>`), "Decision n", When (New York), Who (`senderKind` words), What (plain: "Buy $4.68 of Alphabet (GOOGLc)"), Answer (verdict grammar), Receipt ("Public receipt ↗", Basescan, with the hash in `title`). Filter pills with counts: All {9} · Allowed {5} · Refused {3} · Paid {1}, and Claude {4} · Owner {2} · Probes {2} · Bill {1}. The bill is never counted as "allowed". The filters are radio inputs with CSS `:has()` (0 JS); the counts are in the labels, so no live region is needed. Below 640 px each row becomes a card (B), so the question and the answer are never off screen. | | CSS-only filters | `DECISION_PAGES` |

---

## 6. Motion

- **On paper,** the base style is the final frame. Paper marks **never draw in**: they are drawn in the static HTML and
  stay drawn. This fixes B's empty arches. Two moments only:
  1. **The Weighing in the live strip,** unchanged (§4.1 rules, beats 1-2 of §6).
  2. **The check bar** (C6b): on `data-seen`, segments light 160 ms apart (the Weighing's tick rhythm) and stop at the
     failing check. D3 ends at 640 ms and D4 at 1,440 ms, both under 2.2 s. One WAAPI call is guarded by
     `prefersReducedMotion()`. No-JS and reduced motion show the final frame. JS for it is ≤ 0.5 KB gzip.
- **On night (the band only):**
  - §6 beat 3 (the wall's draw, armed only for tiles below the viewport at hydration);
  - the five parts of §6.1, with every rule of §6.1 kept (transform and opacity only, paused off-screen and on hidden
    tabs, the reduced-motion final frame, ≤ 1.5 KB JS and ≤ 1.5 KB CSS gzip, Lighthouse ≥ 90).
  - The motes rise behind the wall, not behind the hero. The chain pulse runs along the band's arch on each new block
    the live strip reads. The glow crossfades to the live answer's colour (§2.3).
- **Never:** scroll hijack, `animation-timeline`, sticky scrollers, or an infinite animation on paper. The global
  reduce block stays byte-pinned.

---

## 7. Truth and copy rules

These consolidate STORY-PLAN §7 and §8.2 with the judges' finds. Each is held by a test (section 11).

**Never write:**
- "frozen" (write "held without an update");
- "users", "traction", "revenue", "earns" or "profit";
- "Maat is an AI";
- P&L, returns or any money counterfactual;
- "all refused" or "1,136 of 1,136";
- "skipping Claude";
- "would be refused" or "the vault says" about pre-vault weekends;
- "real money" on market data;
- "same stock" for D6/D7;
- "only the clock changed";
- "13 more times before the open";
- "written apart" (about the fuzz oracle);
- "never fooled";
- "Claude" as the sender of an owner Decision, a probe or the bill.

**Always:**
- "nearly the same amount" (D3/D4);
- "none got through" (direct arm);
- "No trade happened, and no dollars (USDC) left the vault" for a refusal;
- "so far" on the no-while-closed claim;
- "No buy may take one stock past 25%" (buys only);
- the "about $1.36 by its own estimate" wording for D8;
- the "a $1 test trade the owner scheduled" gloss for probes.

**Computed, never typed:** every count, amount, time and block on this page. The snapshot values in this document are
for review only.

**One sender split everywhere:** the wide `DECISIONS.senders` form.

---

## 8. What changes in the Night Hall PRs

| PR | State on `main` | Change under this amendment |
|---|---|---|
| 1 `feat/sigil-engine` (#211) | merged | Follow-up `fix/sigil-small-gap`: reduced grammar gap 40° at ≤ 32 px (section 2.2), with its tests. |
| 2 `feat/night-hall-world` (#214) | merged | Follow-up `feat/paper-landing` scopes the night to `#record` (section 1.4), moves `HallArt`/`HallGlow` into the band, restores the light forms and their pins outside it, and drops the landing's `themeColor`. The night tokens, remap, exceptions and the `SigilWall` all stay. |
| 2b `feat/night-hall-living` | not started | Same five parts, scoped to the band (section 6). Motes behind the wall; the H1-box rule becomes the band's H2 and lead. |
| 3 `feat/night-hall-motion` | not started | Keeps: the Weighbook strip of marks (20 px, the 40° gap), beats 1-2, the glow crossfade (now in the band), P0-7's Weighbook copy pass, P1-2's look strip in row 1, and the rows' "↓" links. **Drops:** How it works' 120 px Balance figure (replaced by L5's toggle and check bar, in `feat/how-it-weighs`). **Moves:** P1-7's public-record band goes to `feat/plain-rulebook`. The strip's fold assertions apply on `/proof`, where the Weighbook is still first under the H1, and no longer on `/`'s first screen. |
| 4 `feat/night-hall-bands` | not started | Unchanged: night bands on light pages are exactly this amendment's world. The `/ledger` 28 px timeline marks use the 40° gap. |
| 5 `feat/night-hall-brand` | not started | Unchanged, except the light lockup and `mark-light.svg` take `#0000FF` (already done by `chore/brand-base-blue`). og.png stays the night hall: the band and the brand are night. Base Blue never appears in it. |
| 6 `feat/night-hall-try` | not started | Same content, on paper (L10). Still first on the cut list. |

---

## 9. PRs: names, order, targets

Each PR is on its own branch, cut from a fresh `origin/main`, green on its own, self-merged on a green `summary`, with
the premium-product-ui three-lens screenshot review on every UI PR and its bytes stated in its body.

### 9.1 Traction first

**Traction PRs go first every day.** They carry the 50% onchain-traction score (`.superpowers/traction/TRACTION-PLAN.md`
§3.1):
- T3 `feat/ask-receipt-follows` and T4 `fix/briefs-count-as-of`, by Fri 4 Dec 12:00 UTC;
- T5 `feat/ask-agent-kit` and T6 `feat/ask-preview-handoff`, Sat 5;
- T7 `feat/brief-proof-line`, Sun 6;
- T8 `feat/brief-sigil-card`, Mon 7, and only if T1-T6 are merged;
- `data/briefs-refresh-<date>` the same day as each outside brief, during the freeze too.

A Night Hall or editorial PR never starts while a traction PR due that day is unmerged.

### 9.2 New PRs this amendment adds

| # | Branch | Content | Depends on | Target |
|---|---|---|---|---|
| N0 | `docs/night-hall-amendment-1` | This text, as its own spec on `main` (English), with a pointer at the top of the Night Hall spec; where they differ, this amendment wins | A1-A5 decided | Thu 3 / Fri 4 |
| N1 | `chore/brand-base-blue` | `--color-accent` `#1F3BFF` → `#0000FF`, plus every pinned place in BASE-BRAND §8: `globals.css`, `brand/mark.ts` PALETTE.accent, `docs.css`, `mark-light.svg`, the five paper fixtures, `test/tokens.test.ts`, `test/instrument-tokens.test.ts`, `test/check-out.test.ts`. The Receipts banner tokens (`lib/banner/tokens.ts`) **stay** `#1F3BFF`, as §8 keeps the banner. | N0 | Fri 4 |
| N2 | `data/journal-rounds` | `scripts/journal-tally.ts` writes a per-round array `[tsSec, proposed, declinedClosed]` into `journal-tally.json`, read from origin/agent-journal, with tests (section 11) | | Fri 4 |
| N3 | `feat/paper-landing` | The theme split (section 1), the restored light pins, the band-size test, the opaque Nav | N0, N1 | Sat 5 |
| N4 | `feat/hero-finding` | `HeroFinding` (C2 and the pair), the hero reorder, the R4 plain line, the evidence key and "as of" line in the hero, the new fold pins, the Weighbook's "↓" links, wide sender split everywhere (`phoneSplit` removed) | N3, story `feat/evidence-key` | Sat 5 |
| N5 | `feat/how-it-weighs` | L5: plain steps, the D3/D4 toggle (CSS), the nine checks, C6b with its one-shot motion, the event block moved to `/ledger/3` (P0-9 rides here, not PR 3) | N3 | Sun 6 |
| N6 | `fix/sigil-small-gap` | The 40° reduced gap | | Mon 7, before PR 4 |
| N7 | `feat/looks-by-day` | L4 and C1 | N2, N3 | Mon 7 |
| N8 | `feat/market-clock` | L6 and C3 (STORY P1-3, now on paper on `/`; the `/ledger` fallback is dropped) | N3, N6 | Tue 8 |
| N9 | `feat/rehearsal-sieve` | L8 and C6 as one component, reused by `/proof` (P1-6) | N3 | Tue 8 |
| N10 | `feat/plain-rulebook` | L12 and C5, with the public-record band (STORY P1-4, P1-7) | N3 | Tue 8 |
| N11 | `feat/problem-weekend-gap` | L7, C4 and C4b, plus `lib/gap/downsample.ts` (STORY P1-1, promoted from "delay") | N3 | Wed 9 |
| N12 | `feat/record-index` | L14 and C7, plus the page sprite if not already in N4 | N4 | Wed 9 |

### 9.3 Day plan

Each item merges as soon as it is green ("finish early"). These are targets, not holds.

| Day | Traction first | Then |
|---|---|---|
| Thu 3 Dec | (T1 and T2 merged) | N0 (A1-A5 decided) |
| Fri 4 | T3, T4 by 12:00 UTC | N1, N2; story `feat/evidence-key`, `feat/plain-labels` |
| Sat 5 | T5, T6 | N3, N4; PR 2b `feat/night-hall-living` (band-scoped) |
| Sun 6 | T7 | PR 3 `feat/night-hall-motion` (rescoped), N5 |
| Mon 7 | T8 (if T1-T6 are merged) | N6, PR 4 `feat/night-hall-bands`, `feat/ledger-plain-receipt`, N7 |
| Tue 8 | `data/briefs-refresh` as needed | N8, N9, N10, PR 5 `feat/night-hall-brand`, `feat/proof-plain-summary` |
| Wed 9 | `data/briefs-refresh` as needed | N11, N12, PR 6 if all is green; the data refresh PR (journal tally with its rounds, agent note, briefs); a re-check of every computed caption; the full screenshot matrix; Lighthouse by hand on production |
| Thu 10 | **Freeze.** Data-only `data/briefs-refresh` PRs only. | none |

### 9.4 Cut order if time or bytes run short

Cut in this order:
1. PR 6.
2. N12 (the index: the wall and `/ledger` already list every Decision).
3. N11's C4b (keep C4).
4. N8 (one sentence of it lives in L11's lead).
5. N7 (the Weighbook's row-1 strip still shows the looks).
6. N9 on `/` (it stays on `/proof`).

**Never cut:** N0-N4, PR 2b, the truth fixes, and the band.

---

## 10. Weight

**The gate today** (`e2e/weight.spec.ts` on `main`, set by PR #214): total 376,000 B, JS 176,000 B, CSS 18,000 B,
gzip. PR #214's local measure puts `/` at about 375,096 B (JS 174,942 and CSS 15,314), and the comment calls that
provisional until CI. So headroom is about 0.9 KB. The 364,000 B / 1,431 B figures in older notes are out of date.

**Estimates** (gzip, HTML counting its RSC payload; PR #214 measured about 1 KB per inline full mark with its payload,
which is why section 5 requires the sprite):

| PR | Change on `/` |
|---|---|
| N1 `chore/brand-base-blue` | ≈ 0 |
| N3 `feat/paper-landing` | −0.5 to +0.5 KB |
| N4 `feat/hero-finding` | +2.0 to +3.0 KB (pair via `<use>`, arches, time bar, copy, key) |
| PR 2b living (band) | +2.0 to +3.0 KB (the §6.1 cap) |
| PR 3 motion (rescoped) | +2.0 to +3.5 KB |
| N5 `feat/how-it-weighs` | +1.5 to +3.0 KB, minus 1.0 to 1.5 KB for the event block |
| N7 `feat/looks-by-day` | +2.0 to +3.5 KB |
| N8 `feat/market-clock` | +1.5 to +2.5 KB |
| N9 `feat/rehearsal-sieve` | +1.5 to +2.5 KB |
| N10 `feat/plain-rulebook` | +0.5 to +1.5 KB |
| N11 `feat/problem-weekend-gap` | +3.0 to +5.0 KB, minus about 1.0 KB for the sparkline |
| N12 `feat/record-index` | +2.5 to +4.0 KB |
| **Total** | **about +17 to +29 KB, so `/` lands at about 392,000 to 404,000 B** |

The upper end crosses the A4 ceiling (400,000 B). The cut order of section 9.4 then applies before any ruling past it.

By budget:
- **JS:** about +2 to +3.5 KB (the living layer, the check bar and the C4 crosshair island; the toggles and filters are
  CSS). It rises by need +≤ 2% from 176,000.
- **CSS:** the editorial layout and charts add about 2-3 KB on a sheet near 15.3 KB, so the 18,000 budget may bind. It
  rises by the same rule. `globals.css` is shared, so every page's ratchet is re-measured.
- **Fonts:** unchanged (140,786 ± 1,000).

Each PR updates the comment in `e2e/weight.spec.ts` and the second pin in `test/banner-guard.test.ts` together, and
lowers a gate that falls.

Lighthouse mobile on production must stay at Performance ≥ 90, and Accessibility, Best Practices and SEO at 100.

---

## 11. Tests that pin it

**Theme split** (N3):
- `e2e/theme-split.spec.ts`:
  - on `/`, exactly one `[data-world="night"]`, and it is `#record`;
  - computed `body` ground `rgb(255, 255, 255)`; Nav ground opaque white;
  - `#record` ground `#080B18`;
  - no element outside the band has a night ground;
  - band height at 390 ≤ 1,350 and at 1440 ≤ 1,200;
  - `meta[name=theme-color]` is not `#080B18` on `/`.
- **The blue rule:** a computed-style scan where no `color`, `fill`, `stroke` or `border-color` equals `#0000FF`
  inside the band, and none equals `pass-lit` or `lamp-pass` outside it on `/`.
- **Restored light pins**, as they stood before `24f5ee5f`: `test/vault-bill.test.ts`, `e2e/landing-mainnet.spec.ts`,
  `e2e/smoke.spec.ts` (reason tags and the refuse chip), `e2e/film.spec.ts` (the video ground), and
  `e2e/instrument-nav.spec.ts` (the Nav). `e2e/docs.spec.ts` keeps its point that no `.dark` leaks onto `/`.

**Colour** (N1):
- `test/tokens.test.ts` pins accent `#0000FF`;
- `test/instrument-contrast.test.ts` pins `#0000FF` on `#FFFFFF` ≥ 8.5, on `#F6F7F9` ≥ 8.0 and on `#EEF1FF` ≥ 7.6,
  `refuse` on `#FFFFFF` ≥ 5.1, `ink-2` ≥ 6.2, and every night pair of §2.1;
- `NEVER_ON_DARK` gains `accent`;
- `ink-3` is banned as a text colour under 24 px on paper by a class scan of `components/sections` and
  `components/ui`;
- `test/brand.test.ts` keeps PALETTE equal to the CSS;
- the paper fixtures are regenerated, and the night fixtures are byte-unchanged.

**Sigils** (N6):
- at ≤ 32 px, a refused shape's gap is 40° at its position's angle;
- above 32 px, it is still 24°;
- every golden fixture at full size is unchanged.

**Hero and fold** (N4), replacing `e2e/instrument.spec.ts:59-91` and `e2e/weighbook.spec.ts:37-52, 70-84` for `/`:
- at 1440 × 900, the H1, both CTAs, the key, the finding sentence, both pair marks, both verdict lines, the time bar
  and the caption have `bottom ≤ 900`;
- at 390 × 844, the H1, the plain line, the finding sentence, both marks and both verdict lines have `bottom ≤` the
  ThumbBar's top;
- the Weighbook pins move to `/proof`;
- `test/hero-finding.test.tsx` checks:
  - the sentence's amounts and company come from `DECISION_PAGES`, and "nearly the same amount" is present;
  - the marks link to `/ledger/3` and `/ledger/4` with §3.4's names;
  - the hero pair never animates at hydration;
  - only one `h1`;
- `test/weighbook.test.tsx`: the wide sender split; `phoneSplit` removed; the 137-word limit holds.

**Truth** (each PR that renders the figure):
- **N2:**
  - the per-round array's length equals `runs.n`;
  - the proposed count equals `runs.proposing`;
  - the closed-decline count equals `declined.closed`, and every one lies between Thu 26 Nov 20:00 ET and the Fri 27
    Nov 09:30 open, otherwise the L4 line falls back to its undated form;
  - the per-day counts sum to `runs.n`.
- **N8:** every refused Decision lies outside its day's session; each sub-line clause matches its minute.
- **N11:**
  - the edition-0 helper returns 515,166, 37, 34, 48.02 and 57.39;
  - the downsampled series keeps the largest-gap point;
  - the "before the vault" caveat is present wherever C4 renders.
- **N9:**
  - 1,088 + 48 = `direct` (1,136), from `table.direct.refusedReasons`;
  - replay figures from `fork-evals.json`; fuzz `decided` 48,054 and `disagree` 0;
  - both verbatim labels render next to their chips.
- **L11:** the distinct mainnet refusal reasons number exactly 1; 13 of 19 is computed.
- **N10:**
  - Funded count 1 at 20,000,000 units;
  - the 3 `TokenConfigChangeQueued` events tie to the 3 `TokenConfigApplied` events at 2500, otherwise "that way" is
    dropped;
  - the plan is 23.3% from `cashReserveBps`.
- **N12:** the bill is never in the "Allowed" count.
- **Copy guard** (`test/landing-copy.test.ts`, new, over `out/index.html`'s visible text):
  - every phrase in section 7's never list is absent;
  - no sentence of 40 characters or more appears twice on `/`;
  - no `[data-v]` attribute;
  - no 40+ hex-digit run (as `test/page.test.tsx` already bans).

**Charts and layout:**
- e2e at 320, 360, 390, 768 and 1440: no sideways scroll; no two chart labels with overlapping boxes; every
  `<figure>` has a `<figcaption>`; every chart's numbers are present with JavaScript disabled;
- axe: 0 serious on `/`, `#record`, `#how`, `#problem`, `#index`, `/ledger`, `/ledger/<n>` and `/proof`, and every
  impact on `/proof`;
- CLS 0 on `/`, `/ledger` and `/proof`.

**Motion:**
- the check bar ends by 2.2 s (640 ms for D3, 1,440 ms for D4) and shows its final frame under reduced motion and
  without JS;
- paper marks have no draw animation;
- the §6.1 tests run on the band (paused off-screen, reduced-motion final frame).

**Gates:** `check:out` passes with its rules unchanged; weight as in section 10; the full web suite (vitest and
Playwright) is green.

---

## 12. What this changes in earlier rulings

| Earlier rule | Where | Now |
|---|---|---|
| Scope "one world": the whole landing is night | Night Hall spec header, choice 1; §2.2; §9 row 1 | `/` is paper; night is the `#record` band (A1) |
| "No new accent is added"; "Base blue" means the site's blue family | §2.1 | The light accent's value is `#0000FF` (A2); night keeps `pass-lit`/`lamp-pass`; Base Blue is never on night |
| H1 accent span `pass-lit` | §2.4 | `accent` (`#0000FF`) on paper; the words and classes are unchanged |
| The hero's order and grid are frozen; Weighbook rows 1-2 at xl; fold pins | §4.1; §11 | Section 4 L1 (A3) |
| `HallArt` behind `#top`; the living layer behind the hero | §2.3; §6.1 | Behind `#record` |
| §4.3 the rest of the landing takes the night | §4.3 | Paper; the content changes per section 4 |
| How it works' 120 px Balance figure | §4.3 | Replaced by L5's toggle and check bar |
| Reduced grammar gap 24° | §3.3 | 40° at ≤ 32 px |
| Delivery table | §12 | Sections 8-9 here |
| STORY-PLAN P1-7 band at the end of How it works | STORY-PLAN §2.6 | At the end of the rulebook (L12) |
| STORY-PLAN C3 "landing only if bytes fit, else /ledger" | STORY-PLAN §3 P1-3 | On `/` (N8), cut 4th |
| STORY-PLAN C6 on `/proof` only | STORY-PLAN §4 | On `/` and `/proof`, one component |
| TRACTION-PLAN: P1-1 "delay" | TRACTION-PLAN §3.2 | N11, Wed 9, cut 3rd (C4b) |
| "A dark landing" on the never-do lists | culture plan :421; wow plan :29 | Satisfied again; only a band is dark |

**Unchanged:**
- the H1's words;
- "Claude proposes. The vault decides.";
- the verdict grammar and lexicon rules;
- the disclaimers;
- the `/proof` §5 sentence;
- the Weighing's rules and its pinned plate;
- the sigil grammar above 32 px and every recorded seed;
- real data only, no created transactions and no third-party requests;
- 44 px targets;
- 2.2 s for finite animations;
- the light pages;
- the posted film.

---

## 13. Out of scope and open

- **Out of scope:**
  - a dark mode for the paper;
  - a serif;
  - Base's logo or fonts;
  - cream paper;
  - a separate `/story` page (P2-3 stays a redirect to `/ledger/3` if it ships at all);
  - re-cutting the film;
  - new transactions.
- **Open:**
  - The CI figure for `main` after PR #214 has to be read before N3 measures against it.
  - If og.png's night look should change once the landing opens on paper, that is the owner's call in PR 5. This
    amendment keeps it night. **Ruled in PR 5 (#243), under the owner's delegation of design calls (3 Dec):** og.png
    and the X banner read as the landing now reads, white paper over the record's night band. The paper carries the
    lockup, the tagline and the H1, its last words in `#0000FF`; the night band carries the hall grid, the record's
    eyebrow and lead and every recorded Decision's mark in the night tone, so Base Blue still never stands on night.
    Why: a night-only preview would promise a dark site a visitor no longer finds. Cost if wrong: one `npm run brand`
    and the og.png sha pins.
- **Reading the prototypes:**
  - A's frames show the living wall to reuse (`A-cover-paper/frames/1440-first.png`, the `*-sec-looks`,
    `*-sec-clock` and `*-sec-weekend` crops).
  - B's frames show the hero and the editorial rhythm (`B-all-light/frames/*`).
  - Neither prototype is shipped as-is. Both are references, and each section above names what it takes from them.
