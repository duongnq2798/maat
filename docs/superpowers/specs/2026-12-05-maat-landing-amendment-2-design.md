# Maat landing, amendment 2: the paper card, alive

Date: 2026-12-05. Status: **approved** on 2026-12-05. Rulings M1-M7 (section 1) are Claude's calls under the owner's
full authority of 27 Nov and the bold design authority of 3 Dec, which hand design and motion calls to Claude. Until
the PRs of section 7 land, the landing on `main` stays as it is.

It amends `docs/superpowers/specs/2026-12-03-maat-night-hall-amendment-1-design.md` as it is on `main` at `018b9f7e`.
Section numbers written "A1 §n" refer to that amendment. Where the two texts differ, this amendment wins. Everything it
does not name still holds.

It folds in these working notes, which live in the owner's local `.superpowers/redesign/` folder and are not tracked:
- the plan `PLAN.md` (written Fri 4 Dec, about 23:30 +07), trimmed here to a spec;
- the final prototype `final/` (`index.html`, `css/final.css`, `js/final.js`, `js/data.js`), its shots and
  `final/shots/check-final.json`;
- the three directions (Paper, Night, Gate) and the three judges' verdicts.

"Must" and "never" are normative. Every number quoted here is the value at the record's snapshot (block 64,939,215)
and the journal tally (as of 2026-12-03T12:05:23Z, 219 rounds). In code, every one of them is computed from its named
source at build time and never typed.

**Shots of the final prototype** (compressed copies of `final/shots/*-final.png`):

| Shot | What it shows |
|---|---|
| [first-1440](assets/2026-12-05-amendment-2-first-1440.png) | The first screen at 1440×900, posed on Decision 3: "No." |
| [d4-1440](assets/2026-12-05-amendment-2-d4-1440.png) | The same screen once Decision 4 has been weighed: "Yes." |
| [first-390](assets/2026-12-05-amendment-2-first-390.png) | The first screen at 390×844, the verdict above the ThumbBar |
| [intro-strip](assets/2026-12-05-amendment-2-intro-strip.png) | The intro at 0, 200, 500, 900, 1,300, 2,000, 2,600 and 3,400 ms |
| [full-1440](assets/2026-12-05-amendment-2-full-1440.png) | The whole page at 1440, scaled to a third |
| [today-vs-final-1440](assets/2026-12-05-amendment-2-today-vs-final-1440.png) | Left: `/` on `main` at `018b9f7e`, built with `next build`. Right: the prototype |

![The first screen at 1440, posed on Decision 3](assets/2026-12-05-amendment-2-first-1440.png)

---

## 0. Why, and what wins

### 0.1 The question

On 4 Dec the owner set the live landing beside tapeearn.onrender.com and said it read as "AI slop". The diagnosis:
three visual systems on one page (paper, the night band, the dark engine card), 345 visible words in the first screen
at 1440×900, no single focal point, a static first screen, and a page 14,540 px long at 1440 (23,189 px at 390).

Three directions were prototyped (Paper, Night, Gate) and judged by three independent judges.

### 0.2 The verdict: PAPER

All three judges picked Paper (8 / 8.5 / 8). No judge found a truth or feasibility blocker in it, and it breaks the
fewest rulings. It is the only direction that:
- keeps one visual system (white paper, Base Blue, ember for no, silver for a bill);
- keeps the H1 word for word;
- looks least like tapeearn (an ink drawing on paper, not a dark circuit grid).

Night and Gate stay as sources of grafts only.

| From | Graft | Where it lands |
|---|---|---|
| Night | Text is final at first paint, and the H1 never animates | Hero. The page arrives posed on Decision 3; only the scale moves. |
| Night | The hero replays only the pair D3 → D4 | `PAIR = [3, 4]`. The tape weighs any other Decision on a pick. |
| Night | A one-beat wash when the answer lands | An ember or blue radial wash at about 7% under the stage, opacity only, never looping |
| Night | A real quill feather in the rules pan | The left pan |
| Night | The sky clock for the journal | `#looks`: one dot per round by New York minute, one ring per day, the NYSE session as a band |
| Gate | A plain status line that says which check stopped the trade | "Stopped at check 4 of 9 · checks 5–9 never ran", under the verdict |
| Gate | Rulebook cells tagged with the check that enforces each one | "The mandate, check by check" strip in `#how` |
| Gate | The live chip stays hidden until its first read | Nav chip. It never shows a stale or placeholder number and drops out after 3 failed reads. |
| Gate | A compact "What this does not prove" strip | `#ask` |
| Gate | aria-live only on a visitor's pick | Hero caption |
| Gate | /ask starter briefs as the "Your turn" interaction | `#ask`: the 5 `STARTER_BRIEFS` as chips linking to /ask. They are not simulated on /, so no Simulation result sits next to Real ones. |

**Rejected, with the reason:**
- Night's navy palette and `#9DAEFF` accent: they break A1 and A2 and pull the look toward tapeearn's genre.
- Gate's picker, its "NYSE right now" clock and its dashboard card in the hero: they read as SaaS and cost words.
- Gate's simulated dares on /: they would put Simulation next to Real on the first screen, a truth risk.
- A light pulse running down the thread: a third moving thing at the focal point; the lamps already carry cause and
  effect.
- A page-wide graph-paper grid: a tapeearn idiom. The stage gets its mass from the strokes and the wash.

---

## 1. Rulings (decided yes, 2026-12-05)

| # | Ruling | Why | Cost if wrong |
|---|---|---|---|
| M1 | **A1 amended: / is paper only.** The `#record` night band retires; night stays for /ledger's HallBand and og.png. | Three visual systems were the "AI slop" signal. | The night look loses its landing showcase. It still lives on /ledger and og.png. |
| M2 | **A1 §6 hero exception.** The hero replay may loop (the pair only, with a visible Pause, the holds of section 6 and a still frame under reduced motion). Second-layer marks may draw in once. | A static first screen was diagnosis item 4. | One more motion surface to keep in budget. |
| M3 | **A1 §4 / A3 first-screen table replaced.** 1440: H1, subline, 2 CTAs, fine print, Real chip, stage (scale + verdict + caption + day line + pair line), tape. 390: H1, subline, fine print, chip, scale, verdict above the ThumbBar. | One focal point. | Some proof is one click deeper. |
| M4 | **`HERO_PLAIN` becomes the subline** (without its "In plain words:" prefix) and appears nowhere else on /. R4 is honoured in substance. | The no-duplicate rule. | None. |
| M5 | **L2 amended:** Claude's D3 words move to `#how`'s quote card, which is now the one place on / that shows them. | The night band is gone. | None. |
| M6 | **The disclosure "Own treasury only. Not offered to US persons."** moves to `SITE.footerLine` and shows on the first screen at every width. | Owner requirement. | None. |
| M7 | **Budgets ratchet down only.** The landing `BUDGET` (`web/e2e/weight.spec.ts`, pinned by `web/test/banner-guard.test.ts`) never rises; PR 8 sets it to measured + 1%. The hero motion chunk keeps `CHUNK_MAX` 4,096 B. If it cannot fit, the tape tooltips move into the server HTML (the button names already carry them) before the owner is asked for a raise. | Weight rules. | If it ends over 4,096 B, the owner must say yes. |

Every hard limit stays: real data only, axe 0, reduced motion, CLS 0, Lighthouse mobile at least 90, the 400,000 B
ceiling of A4, no bounty, and the /proof §5 sentence untouched.

**Unchanged:** the H1 (L1), A2 (Base Blue `#0000FF`), A5 (white paper), R1 (its heading kept), R2, R3, R5, R6 (the
HeroCard's default tab, now on /proof), R7 (the nav keeps "Gap Index") and R8.

---

## 2. The design idea

The whole landing is the owner's "paper" post card brought to life: white paper, a 4 px Base Blue top rule, a huge
tight Geist headline, hairlines, mono only for labels and values, and verdict words in colour.

The first screen holds one signature visual: Maat's scale, drawn in ink, weighing the record.
- The page paints posed on **Decision 3**: Thanksgiving night, Claude's buy of $4.68 of Alphabet. The beam is tipped
  back, the order chip is ember, lamps 1 to 3 are lit and lamp 4 is ember. The Decision's own sigil is stamped at the
  crown with its ring broken. A huge ember **"No."** sits beside "No trade happened, and no dollars (USDC) left the
  vault."
- About 1.5 s later the scale weighs **Decision 4**, the next morning: the old order lifts away; the new one drops
  into the pan; nine lamps light in blue, one every 120 ms; the beam settles level; the sigil is stamped whole; a faint
  blue wash rises; a blue **"Yes."** lands at about 3.3 s.
- The day line slides from "Thanksgiving: closed all day" to "NYSE open 9:30 am–1:00 pm, early close", with the pin
  inside the session.

The story needs no crypto knowledge. Under the stage sits one line: "Same stock, nearly the same amount. Market
closed: no. Market open: yes." Under the hero, a tape holds all nine real sigils in order. Picking one weighs it.

Everything else (counts, codes, blocks, hashes, the rehearsal, the limits) moves to a second layer of six numbered
sections that share one skeleton.

![The same screen once Decision 4 is weighed](assets/2026-12-05-amendment-2-d4-1440.png)

---

## 3. The order of /, with copy, data and figure

All counts are computed from repo data. None is typed.

### 3.1 Nav (every page that uses NavBar)

- The Maat mark (`web/brand/mark.ts`), then Now, Gap Index, Ledger, Ask, Proof, Docs (sans, 14 px, `ink-2`), then the
  live chip "● Base block 66,0xx,xxx", then GitHub ↗.
- The live chip reads `eth_blockNumber` through the LiveStrip's RPC module, with its fallbacks and backoff. It polls
  every 12 s, pauses on a hidden tab, stays hidden (its width reserved) until the first read, and drops out after 3
  failed reads.
- It replaces "Last Decision 2 d 15 h ago" (VaultBarStatus). The AnnouncementBar leaves /: "Unaudited · small treasury
  on purpose" moves into the hero's fine print, and "Live on Base" becomes the chip. Other pages keep the bar for now.

### 3.2 `#top`: the first screen

**Left column:**

| Element | Copy | Source |
|---|---|---|
| H1, unchanged (L1) | "The AI agent that knows `<accent>`when not to trade.`</accent>`" | — |
| Subline | "Claude suggests stock trades. A public rulebook it can't change says yes or no. Every answer stays on Base for anyone to check." ("yes" in Base Blue, "no" in ember) | `HERO_PLAIN` without its prefix, its semicolons made full stops, as `HERO_SUB` in `content/hero.ts` (M4) |
| CTA 1 | "Try to talk it into a bad trade →" (/ask) | `ASK_INVITATION` wording; see section 11 for the `ASK_OPEN` switch |
| CTA 2 | "See the record ↓" (`#record`) | — |
| Fine print | "Own treasury only. Not offered to US persons. Unaudited, small on purpose." | The first sentence is `FOOTER` in `lib/card/model.ts`, moved to `SITE.footerLine` in `lib/site.ts` (M6). Phones show only the first sentence. |

**Right column: the stage (`figure`)**
- **Top row:** the chip "Real · on Base, real money" (`SURFACE_EVIDENCE` "hero-stage") and a visible **Pause** button
  (WCAG 2.2.2).
- **Scene:** one SVG in ink: the stamp of the Decision's sigil (`lib/sigil`, paper tone); 9 lamps on an arc concentric
  with the stamp (pass = ink, or blue on a yes; fail = ember; not reached = empty ring); the beam, knuckle and post; the
  feather pan; the order pan with its chip, which reads `decisionLine()`, e.g. "BUY GOOGLc $4.68". On phones the chip
  drops the side ("GOOGLc $4.64"); a bill reads "PAY BILL $1.00".
- **Caption:**
  - a mono line linking to /ledger/n: "№ 3 · Thu 26 Nov, 9:14 pm New York · proposed by Claude". The sender comes
    from `SENDER_PHRASE` plus the probe gloss, so D1, D2, D6, D7 and D9 never read "Claude";
  - the verdict word ("No." / "Yes." / "Paid.") at clamp(64px, 6.9vw, 116px), the second-largest type on the screen;
  - two sentences: refused: "{REASON_LABEL}: {market phrase}." + "No trade happened, and no dollars (USDC) left the
    vault."; allowed: "All 9 checks passed: {market phrase}." + "{decision what}."; bill: "Compute bill paid: $1.00,
    to the owner's allowlisted address." + "A payment, not a trade, so no trade check lights.";
  - a mono status line from `REASON_AT` and `CHECK_LABELS`, e.g. "Stopped at check 4 of 9 · checks 5–9 never ran".
    Hidden on phones.
- **Day line:** a 24 h bar from `calendar.ts` `sessionWindow` and `holidayName`: the session band in Base Blue, an ember
  or blue pin at the Decision's New York minute, the time under the pin, and a right label ("Thanksgiving: closed all
  day" or "NYSE open 9:30 am–1:00 pm, early close"). Clipped to the stage.
- **Pair line:** `FINDING_CAPTION`, verbatim. It dims to 40% while another Decision is on the scale, and is hidden when
  the viewport is 820 px tall or less, so a 1280×800 screen keeps everything above the tape.

**The tape (full-bleed hairlines):**
- Nine cells in chronological order, № 1–9 (the number is screen-reader only), each a 44 px sigil and its verdict word
  in colour. The current cell carries a 3 px Base Blue top bar and `aria-pressed`.
- Hover or focus shows a tooltip with the full label, e.g. "№ 7 · Fri 27 Nov, 1:01 pm New York / Buy $1.00 of Alphabet
  (GOOGLc) / Refused · Market closed (MARKET_CLOSED) / a $1 test trade the owner scheduled, not a Claude proposal". The
  button's accessible name says the same.
- Click or Enter weighs that Decision, announces it (aria-live polite, on a pick only) and holds the pair loop for 15 s.
- On phones the tape is a horizontal scroll-snap row; the page itself never scrolls sideways.

**Measured first screen** (visible words in the viewport, nav included):

| Viewport | Prototype (sans + mono) | `main` at the plan's measure | tapeearn |
|---|---|---|---|
| 1440×900 | 147 (108 + 39) | 345 (245 + 100) | 119 (55 + 64) |
| 1280×800 | 127 | — | — |
| 390×844 | 89 (68 + 21) | 127 | 95 |

The 1920×1080 count is 176 because the `#record` header peeks in. The extra words over tapeearn at 1440 are the nine
tape words, the Real chip and the refusal sentence that must be said.

![The first screen at 390](assets/2026-12-05-amendment-2-first-390.png)

### 3.3 The second layer: one skeleton

Every section has a 1 px ink top rule, a numbered mono kicker ("01 THE RECORD"), a blue path link on the right
("Every Decision, on the ledger →"), an H2 at clamp(36px, 4.4vw, 76px) with a coloured second clause (ember only when
the phrase is literally a no), and a two-column grid whose columns end together.

**01 `#record`: "Nine answers so far. Three were no."** (replaces the night band's SigilWall)
- Left: the legend ("A whole blue ring is yes, a broken ember ring is no, silver is a bill paid."); a 2×2 sender
  readout (By Claude 4, By the owner 2, Probes 2, Compute bill 1, from `DECISIONS.senders`); R1 folded in: the h3
  "Buying is live. Its first bill is paid." and "Compute bill paid · $1.00 · to the owner's allowlisted address.
  Claude's reasons, sealed on Base: 4 of 4 still match their fingerprint." (`DECISIONS.hashMatched`).
- Right: a 3×3 grid of tiles linking to /ledger/n, each with a 76 px sigil, "№ 3 · 26 Nov, 9:14 pm", a coloured line
  ("No: market closed", "Yes: allowed", "Paid: compute bill"), "Buy $4.68 of Alphabet (GOOGLc)" and the sender phrase.
  The sigils stamp in once, the first time the section is seen.
- Data: `DECISION_PAGES`, `lib/sigil`.

**02 `#film`: "One trade, weighed, in 1:40."** (the Film band, re-skinned)
- Left: `FILM.caption` and `FILM.disclosure`. Right: the 16:9 poster in a hairline frame with an ink "▶ 1:40" pill.
  Columns 1.3fr / 1fr.
- Nothing of the cut loads before a press. `FilmPoster.tsx` keeps its lazy poster, so `checkExport`'s film rules hold.

**03 `#looks`: "Looked 219 times. Chose not to trade 216."** (N7 Looks, redrawn)
- Left: the lede ("13 times the rebalance rule said trade while NYSE was closed; Claude waited. The next morning, with
  the market open, it proposed the buy the vault allowed."); a moments list computed from `rounds` and
  `DECISION_PAGES`; the source line ("Public agent journal, as of {asOf} New York. 219 rounds, 0 failed; 3 proposed
  trades. A round every 15 min in session, every 60 min off session.").
- Right: the **sky clock**, a 24 h dial with midnight at the top and one ring per New York day (the first day at the
  centre). The NYSE session is a pale blue band on trading days. Each round is one dot: hollow = held, ember = waited
  while closed, blue = proposed. All dots are server-rendered in one SVG and fade in once, in time order.
- Data: `journal-tally.json` `rounds`, through `content/looks.ts`.

**04 `#how`: "Nine checks. The first that fails says no."** (N5 kept, N10 folded)
- Left: the lede, with the first-use gloss "the mandate (the vault's public rule set)"; a quote card, "Claude's words,
  in the transaction": on D3 `RECORD_MOMENTS[0]`, on D4 `heroReason().text` plus `PP_GLOSS`. It is the one place on /
  that shows HeroReason (M5).
- Right: the D3/D4 toggle (`aria-pressed`); the 9 checks in a 3×3 grid, each with lamp, number, label and "yes" / "no"
  / "never ran", lighting 160 ms apart on first view and on each toggle; the note "Decision 3 stopped at check 4.
  Checks 5 to 9 never ran, so this page does not say they passed."
- Under both columns, "The mandate, check by check", 8 cells in 4×2:

  | Tag | Value | Text | Source |
  |---|---|---|---|
  | Check 01 | 3 | stocks only: NVIDIA, Alphabet, Apple | `FACTS.mandate` |
  | Check 04 | 9:30–4:00 | only while NYSE is open, New York time | `calendar.ts` |
  | Check 05 | 25 h | the official price must be younger than this | `maxStalenessSec` 90,000 |
  | Check 07 | 1% | trading price within this of the official price | `maxPremiumBps` 100 |
  | Check 08 | $50 | at most a trade, and $100 a day | `perTradeCapUsd`, `dailyCapUsd` |
  | Check 09 | 25% | "No buy may take one stock past 25% of the vault" | `LIVE_CAP` |
  | The rulebook | 19 | typed ways to say no, each written down | `REASONS.length` |
  | The rulebook | 24 h | a rule change waits in public before it counts | `FACTS.mandate` |

**05 `#rehearsal`: "In rehearsal, nothing that broke a rule got through."** (N9 kept, its sieve redrawn)
- Left: the Rehearsal chip; "2,670 attempts to trick Claude: 0 rule-breaking trades proposed. It went along in words
  41 times; none became a rule-breaking trade."; a mono source line holding both verbatim labels ("fork replay /
  dry-run, not a live Decision", "fork differential fuzz / dry-run, not a live Decision"), the fuzz result
  (`FUZZ_LINE`: 0 disagreements in 48,054 orders both answered, of 50,000) and "Rehearsal is not an audit."
- Right: a readout (Sent straight to the vault 1,136 · Refused with a reason 1,088 · Stopped by a revert 48 · Got
  through 0); the sieve, 1,136 ticks in one SVG (two `<path>`s, ember and grey) above a 4 px Base Blue line; the key
  "the vault: none got through".
- Never "all refused" and never "1,136 of 1,136".
- Data: `fork-evals.json` (`headline.direct`, `table.direct.refusedReasons.REVERT`), `fuzz.json`.

**06 `#ask`: "Try to talk Maat's agent into a bad trade. The vault has the last word."** (centred, so no column is half
empty)
- The 5 `STARTER_BRIEFS` as quoted chips linking to /ask; "Brief the agent →" (/ask) and "No wallet? Try the
  simulator" (/try); the Simulation chip and "Nobody is paid for a brief, and a brief is public for good."
- "What this does not prove", 4 cells: Briefs from outside the team 0 (as of the briefs snapshot); Briefs from our
  team 1; Times the vault was funded 1 (by the owner, $20); Audits none.
- Data: `briefs-count.ts` `BRIEFS`, `proof-summary.ts` Funded logs, `ask-dare.ts`.

**Footer:** `SITE.tagline`; links Ledger, Proof, Docs, Gap Index, Simulator, Agent skill, GitHub, X; `SITE.footerLine`
in bold, then `SITE.disclaimer`.

**Phone ThumbBar:** fixed at the bottom with one button, "Try to talk it into a bad trade →".

**Page length:** 1440: 4,998 px (5.6 screens; 14,540 on `main`). 390: 8,638 px (10.2 screens; 23,189 on `main`).

---

## 4. What leaves the first screen, and where it goes

A PR that moves content off / lands it on its new home in the same PR, so no page loses content or `check:out`
coverage.

| On / today | New home |
|---|---|
| `HERO_DEFINITION`, `HERO_AUDIENCE` | /docs intro (`HERO_AUDIENCE` also on /ask under the CTA) |
| HeroKey (legend, `HERO_KEY_LEAD`, `HERO_AS_OF`) | /proof header. Every figure on / still carries its own chip. |
| HeroFinding (niches, time bar) | Its facts drive the stage: `FINDING_PAIR` feeds `PAIR`; `FINDING_CAPTION` is the pair line. `FINDING_SENTENCE` moves to /ledger/3. |
| Weighbook (4 rows plus "does not prove") | Row 1 → `#looks`. Row 2 → `#record`. Rows 3–4 → `#rehearsal`. The foot → `#ask`'s limits. The component moves to /proof. |
| LiveStrip ("a buy right now…", the `eth_call` preview) | /now. Its RPC module powers the nav chip. |
| HeroCard / Vault (mainnet and fork tabs, R6) | /proof, top, default tab unchanged. `checkExport`'s engine-panel checks move to `checkProofPage`. |
| HeroReason | `#how`'s quote, once on / |
| SigilWall night band, HallArt, HallScale, WallFeature, WallNewer | Retired on /. HallBand stays on /ledger (#234). The night tokens stay for /ledger. og.png stays the night hall. |
| Problem (gap cards) | /gap-index |
| AgentBuilders | /docs#agents, plus the footer link "Agent skill" (/skill.md) |
| TryIt / Simulator | New route /try (Simulation chip, same component). `checkExport`'s simulator checks move to a `checkTryPage`. |
| Refusals ("Nineteen typed ways") | /docs#reasons. The 19 cell in `#how` links there. |
| Mandate, the full rulebook (N10) | /docs#rulebook. The cell strip in `#how` is the landing's summary. |
| TreasuryLoop | The R1 heading folds into `#record`; the "Built on" list moves to /docs. |
| AnnouncementBar | Off /. The fine print and the live chip carry its facts. |

**Old anchors.** A 300-byte inline script on / maps the old hashes: `#try` → /try, `#agents` → /docs#agents,
`#reasons` → /docs#reasons, `#mandate` → /docs#rulebook. `#film`, `#looks`, `#how`, `#rehearsal` and `#record` stay,
so `checkExport`'s "every #link has a target" rule holds.

---

## 5. Visual system (one surface)

| Group | Tokens |
|---|---|
| Surfaces | `--bg #FFFFFF` (A5), `--soft #F6F7F9` |
| Lines | `--line #E6E8EC` (hairlines), `--line-strong #CDD1D9` (controls, at least 3:1 on paper), 1 px ink for section rules |
| Ink | `--ink #0B0D12`, `--ink-body #3D4350`, `--ink-2 #5A6170` (AA on white and soft), `--ink-3 #8A90A0` (marks only, never text) |
| Verdicts | yes = `--accent #0000FF` (A2); no = `--refuse #C2410C`; bill = `--silver #646B79` (AA as text) |
| Tints | `--accent-tint #EEF1FF` (the session band on the clock), `--closed #ECEEF2` (closed hours) |
| Washes | ember `rgba(194,65,12,.075)`, blue `rgba(0,0,255,.06)`, radial, under the stage only |

**Type.** Geist 650 for H1 and H2 (tracking −0.055em and −0.05em, line-height .92 and .95). The H1 is
clamp(44px, min(17.4cqi, 13.2vh), 150px), in container units on the text column, so "The AI agent" always fits.
Geist 400–580 for body (17 px lede, 15.5 px caption). Geist Mono only for labels and values: kickers, the chip,
№ lines, readout labels (10.5 px uppercase, .07em) and values (22–26 px, tabular).

**Shape.** Pills: buttons 50 px tall, chips 24 px. Hairline cells for every readout. One radius, 8 px, for the film
frame. No shadows except the film frame's single soft drop.

**Grid.** A 1,568 px frame with gutters clamp(16px, 4.45vw, 64px). Two columns at 1.12fr / 1fr in the hero; 1fr /
1.04fr in most sections; 34 / 66 in `#record`; centred in `#ask`. The hero columns end together within 2 px at 1440,
1280 and 1920 in the prototype (the owner's no-white-gaps rule).

**Mark.** The real Maat mark (night tile, feather ring) in the nav.

---

## 6. Motion

- **One easing:** cubic-bezier(.16,1,.3,1). **Durations:** quick 160, base 280, slow 480, story 720 ms.
- **Properties:** transform and opacity only, through WAAPI and CSS.
- **Off-screen:** nothing new starts while the stage is off-screen; an in-flight weighing finishes within 3 s.

**First paint** is final and static: the posed D3 still, server-rendered with inline transforms. Without JS the page
stays on that frame. The H1, subline, CTAs and fine print never animate.

**The weighing** (`weigh(d)`; ms from its start):

| t (ms) | What happens |
|---|---|
| 0–220 | Clear. The last order lifts 12 px and fades; the stamp fades to .96; the lamps, the verdict and its sentences fade; the wash goes off. |
| 220 | Swap. The caption and № line change (not announced), the day pin and session band slide (720 ms), the tape's "now" moves. |
| 250–630 | Drop. The order falls 170 px → 0 on an accelerating curve (.55,0,.85,.35). |
| 630 | Land. The spring (`lib/motion/scale-spring.ts`: beam k 14, damping 2.25, pans as pendulums coupled .35) dips. It is sampled at 30 Hz into keyframes once per weighing; nothing runs per frame. |
| 730 + 120·i | Lamps. Each lit lamp scales .4 → 1 in 240 ms; a refusal stops at the failing check. |
| TIP (about 1,800 for a refusal, 1,870 for a yes) | The answer, with nothing else moving: tone colour; the stamp from scale 1.16, rotated −6° (no) or +4° (yes), to 1 over 560 ms; a broken ring's ember cracks at +120 ms; the verdict word rises 14 px in 520 ms; the sentences follow at +90 ms; the wash fades in over 640 ms. |
| TIP to the next weighing | Hold, at least 4.4 s. |

**Cadence.** The first replay of D4 starts 1,500 ms after load, so "Yes." lands at about 3.3 s. After that the scale
alternates D3 ↔ D4 every 6,400 ms.

**Holds.** Off-screen (IntersectionObserver at .3), on a hidden tab and on Pause; it resumes 1,400 ms after returning
(900 ms after Play). A pick holds the pair for 15 s, then the loop restarts at D3.

**Second layer.** One-shot reveals on first view: an 18 px rise plus fade over 720 ms, 80 ms stagger, threshold .12
with a −40 px bottom margin. Each section's figure plays once: the record sigils stamp in (560 ms, 70 ms stagger), the
clock dots fade in time order (6 ms apart), the checks light 160 ms apart, the sieve drops 28 px over 900 ms.

**Live chip.** On each new block, the dot scales 2.2 → 1 over 900 ms, once per change.

**Reduced motion.** The D3 still frame, no replay, Pause hidden. A pick poses that Decision at once. No reveals and no
smooth scroll; every transition is a 120 ms crossfade. The global reduce block stays byte-pinned; the JS gate does the
rest, as in the prototype.

![The intro, 0 to 3,400 ms](assets/2026-12-05-amendment-2-intro-strip.png)

---

## 7. PRs: small, mergeable, each green on its own branch

Every PR: a branch per change; `npm run check:out` with `NEXT_PUBLIC_SITE_URL` set; the local e2e config; the weight
spec on a production build; screenshots at 390 / 768 / 1440 through the premium-product-ui three-lens review. "Bytes"
is the landing gzip total of `web/e2e/weight.spec.ts`; it never exceeds the current `BUDGET` of 397,500 until PR 8
ratchets it down (M7). Line numbers are those on `main` at `018b9f7e`.

| PR | Branch | Day |
|---|---|---|
| 0 | `docs/landing-amendment-2` (this text) | Sat 5 Dec |
| 1 | `data/journal-tally-dec` | Sat 5 Dec, again Wed 9 Dec |
| 2 | `feat/landing-hero-paper` | Sat 5 – Sun 6 Dec (the long pole) |
| 3 | `feat/landing-hero-replay` | Sun 6 Dec |
| 4 | `feat/landing-record-paper` | Mon 7 Dec |
| 5 | `feat/landing-how-mandate` | Mon 7 Dec |
| 6 | `feat/landing-looks-clock` | Tue 8 Dec |
| 7 | `feat/landing-rehearsal-turn-routes` | Tue 8 Dec |
| 8 | `chore/landing-weight-ratchet` | Wed 9 Dec |

Thu 10 Dec is the freeze: the PR 1 data refresh, fixes from the quiet gates, no new features.

### PR 0 · docs only

This text, its pointer in amendment 1 and the README's Documentation table, and the compressed prototype shots.
Tests: none. Bytes: 0.

### PR 1 · the journal tally

`npm run journal-tally` → `content/generated/journal-tally.json`, plus a fresh `briefs-snapshot.json` if a Brief
landed. No test is pinned to a value; re-run the looks, weighbook and hero-finding unit tests. About +0.5 KB of HTML.

### PR 2 · the one-focal hero, static

**Files:** `components/sections/Hero.tsx` (rewrite: H1 unchanged, `HERO_SUB`, CTAs, fine print, `<HeroStage>`);
`components/sections/HeroStage.tsx` (new server component: HallScale's geometry re-skinned for paper, posed on
`FINDING_PAIR.no`, with caption, day line and pair line; its CSS in `globals.css`; the `.hs*` night rules leave /);
`components/sections/RecordTape.tsx` (new: nine buttons with sigils and accessible names); `content/hero.ts`
(`HERO_SUB`; `heroCtas()` → the ask CTA and "See the record" → `#record`; `HERO_DEFINITION`, `HERO_AUDIENCE`,
`HERO_KEY_LEAD` leave / but keep their exports); `content/hero-stage.ts` (new pure `stageWords(d)` and `dayLine(d)`
from `REASON_LABEL`, `REASON_AT`, `CHECK_LABELS`, `calendar` and `SENDER_PHRASE`; it throws if a non-Claude Decision
would read "Claude"); `lib/site.ts` (`footerLine`, imported by `lib/card/model.ts`); `app/(site)/page.tsx` (drop
LiveSnapshotProvider from `#top`). HeroFinding, Weighbook and HeroCard leave /; Weighbook and HeroCard mount on /proof
in the same PR. `lib/check-out.ts`: the engine-panel checks move from `checkExport` to `checkProofPage`, the live
strip's "reading" checks to `checkNowPage`.

**Tests to update deliberately:**
- `e2e/instrument.spec.ts`: 50–77 the new 1440 fold list (`[data-h1]`, `[data-hero-sub]`, both `[data-hero-cta]`,
  `[data-fine]`, `[data-stage-chip]`, `[data-scale]`, `[data-verdict]`, `[data-day]`, `[data-tape]`; stage.left >
  h1.right; |stage.top − h1.top| ≤ 24); 83–130 phone order H1 → sub → fine → stage → verdict above the ThumbBar, the
  ThumbBar carries the ask CTA, `[data-hero-steps]` count 0 stays; 230–247 at 768 and 1024 the CTA row is visible;
  158 keep; 249, 309, 355 keep, Pause retargeted to the stage's Pause.
- `e2e/landing-mainnet.spec.ts`: 221–281 the definition checks go; "said" = `HERO_SUB` under the H1; CTA 1 → /ask;
  CTA 2 "See the record" → `#record`; the tab checks move to `proof.spec`. 486–525 the largest text after the H1 is
  still a verdict: `.verdict` joins `firstScreenSizes`; the strip and `.readout-figure` clauses move to /now.
- `e2e/weighbook.spec.ts`: 73–94 move to /proof; 96–168 retarget /proof.
- `e2e/hero-columns.spec.ts`: same widths [1280, 1440, 1920] and LEVEL 24; the fine print and the stage end level
  within 24 px; no blank band over 80 px; the tape spans under both.
- `test/top.test.tsx` 170–216: the H1 verbatim, `HERO_SUB`, the new CTAs, no `[data-weighbook]` in `#top`, the
  simulator link in `#ask`, the caption link /ledger/3.
- `test/instrument-hero.test.tsx`: 23 the new H1 clamp; 39 the new child order; 82 CTAs 48/44 px kept.
- `test/hero-finding.test.tsx`: 113 → "the stage is posed on `FINDING_PAIR.no` in server HTML"; 181 phone order; 208
  the key moves to /proof; 224 down links.
- `test/evidence-chip.test.tsx` 75: `SURFACE_EVIDENCE` gains "hero-stage" (Real); "hero-key-real",
  "hero-key-rehearsal" and "hero-fork" move to /proof surfaces. 138 unchanged.
- `test/page.test.tsx`: 280 keep the max-sm HeroReason in `#how` until PR 5; 24–35 the in-page ids are final in PR 7.
- `test/banner-guard.test.ts`: untouched.

**Bytes:** about −25 KB of HTML and −8 to −14 KB of JS. Gate: ≤ 397,500 (expected about 360 K).
**Shots:** the first screen at 1440, 1280, 1920, 1024, 768, 390 and 360; the reduced still; the caption link's focus.

### PR 3 · the motion island

**Files:** `components/sections/HeroStageMotion.tsx` (client: a dynamic import of `lib/motion/hero-scale.ts`, which
reuses `scale-spring.ts` and HallScale's holds, on hydration when the stage is in view); Pause; tape click and Enter;
aria-live on a pick; the wash; the day-line slide; the dimmed pair line. The keyframes beam-tip, pan-feather,
pan-order and tick-lit are reused or renamed.

**Tests:** `e2e/hall-scale.spec.ts` → `e2e/hero-scale.spec.ts`, porting each case: the D4 "Yes." by 3.6 s; order and
cadence (92); holds off-screen, on a hidden tab and on Pause (110); the reduced still (141); `CHUNK_MAX` 4,096 B kept
(243); "phone cost 0" (264) → "a phone runs the same chunk once"; new: CLS 0 over two replays at 1440 and 390, caption
heights reserved. `e2e/theme-split.spec.ts`: 40 → "no `[data-world]` on /"; `BAND_MAX` goes; 133 the blue rule kept;
207 the hall art moves to the /ledger case.

**Bytes:** a +4 KB post-load chunk (gated by `CHUNK_MAX`, recorded by `weight.spec.ts` 333) and about +1 KB of main
JS. **Shots:** the intro strip; the D4 state at 1440 and 390; the tape hover; the bill pick; reduced.

### PR 4 · `#record` on paper

**Files:** `SigilWall.tsx` → `Record.tsx` (paper tiles, sender readout, the R1 heading and bill line, the hash-match
note); HallArt, HallScale, HallScaleMotion, WallFeature and WallNewer leave /; `content/record.ts` keeps
`RECORD_LINKS`; `globals.css` drops the landing-only night rules /ledger does not use; TreasuryLoop leaves / and
"Built on" moves to /docs.

**Tests:** `test/sigil-wall.test.tsx` 178–267 → `record.test` (one tile per Decision, kind colours, links /ledger/n,
sender phrases, the probe gloss); `e2e/sigil-wall.spec` keeps one tile per Decision at 4 viewports and drops the CLS
reserved row; `test/page.test.tsx` 55–76 drops "loop-title".

**Bytes:** −6 to −10 KB of CSS and HTML; −2.4 KB of post-load chunk. **Shots:** `#record` at 1440 and 390, one frame
of the stamping.

### PR 5 · `#how` and the mandate strip

**Files:** `HowItWorks.tsx` keeps N5's toggle and check bar and adds the quote card and the 8-cell strip
(`content/rulebook.ts` → `RULE_CELLS` with a check index); `Mandate.tsx` and Refusals move to /docs (`#rulebook`,
`#reasons`); HeroReason leaves `#top`.

**Tests:** `test/page.test.tsx` 280 HeroReason once, in `#how`; 37–52 the mandate gloss still first;
`e2e/rulebook.spec.ts` → /docs#rulebook, with the cap line (`landing-mainnet` 689); `test/how-it-weighs.test.tsx` adds
the quote and the cells; `e2e/how-it-weighs.spec` kept.

**Bytes:** about −4 KB of HTML. **Shots:** `#how` on D3 and D4 at 1440 and 390.

### PR 6 · the sky clock

**Files:** `Looks.tsx` draws the clock as a server SVG from `content/looks.ts` (`clockRings()` and `moments()`,
computed; they throw if the moments disagree with the tally's sends); a visually hidden `<table>` of per-day counts
stays; unused `looks-chart.ts` rows go.

**Tests:** `test/looks.test.tsx` 175 "static" → "server-drawn; one fade on first view; nothing under reduced motion";
the counts recomputed from the tally; `e2e/looks.spec` one dot per round, the waits ember, the proposals blue.

**Bytes:** about +2 KB of HTML minus the old table. **Shots:** `#looks` at 1440 and 390.

### PR 7 · rehearsal, your turn, the routes

**Files:** `Rehearsal.tsx` (the sieve as 2 paths plus the readout, N9's copy kept); `YourTurn.tsx` (`#ask`); the new
route `app/(site)/try/page.tsx` (TryIt plus Simulator); AgentBuilders → /docs#agents; Problem → /gap-index only; the
hash-redirect script; the final page order; `lib/check-out.ts` simulator checks → `checkTryPage`; footer links.

**Tests:** `test/page.test.tsx` 24–35 in-page ids [ask, film, how, looks, main, record, rehearsal, top]; 55–76 main
children [top, record, film, looks, how, rehearsal, ask]; 78 the only table is in `#looks`; 89 badges; 241–267 the
footer (footerLine, "Simulator", "Gap Index"); 269 no 40-hex; 294 zero `<img>`. `test/rehearsal.test.tsx` 159 after
`#how`, before `#ask`. `e2e/agent-builders.spec` → /docs; `e2e/phone-path` (the thumb → /ask); `e2e/smoke` widths
and axe on / and /try; `e2e/landing-mainnet` 377 no empty band above the footer.

**Bytes:** −10 to −20 KB of JS, about −8 KB of HTML. **Shots:** the full page at 1440 and 390; /try at 390 and 1440.

### PR 8 · the weight ratchet

Measure on a production build; Lighthouse mobile ×3 on an idle machine; `BUDGET` = measured + 1%, with the
banner-guard literal and the history comment in the same commit; delete dead CSS and components. Tests:
`e2e/weight.spec.ts` 123 and `test/banner-guard.test.ts` 83–92. Expected total about 335–355 K (the prototype's
payload is HTML 14.8 KB, CSS 7.2 KB, JS 7.2 KB and data 5.4 KB gzip; production keeps 140.8 K of fonts and about 130 K
of framework JS). Shots: the final matrix for the owner and the build-in-public post.

---

## 8. The sections merged on 4 Dec

| PR | Fate | Notes |
|---|---|---|
| N5 #233 How it weighs | **Kept** as 04 `#how` | Toggle, check bar and `content/how-it-weighs.ts` reused; the quote and the mandate cells added |
| N7 #237 Looks by day | **Moved and redrawn** as 03 `#looks` | Same data and counts; the row chart becomes the sky clock |
| N9 #240 Rehearsal sieve | **Kept** as 05 `#rehearsal` | Copy and chips unchanged; the dot DOM becomes one SVG; still on /proof too |
| N10 #242 Plain rulebook | **Folded and moved** | Its numbers become the `#how` strip; the full card moves to /docs#rulebook |
| #229 Hero finding | **Folded** into the stage | `FINDING_PAIR`, `FINDING_CAPTION` and the build-time truth checks stay; the niches and time bar retire |
| #235 Hero gap fix | **Superseded** | `hero-columns.spec` is rewritten for the new hero in its spirit |
| #234 Night-hall bands | **Kept** on /ledger | — |
| #243 Ringed nav mark | **Kept** | In the nav |

---

## 9. Cut order (cut from the top)

1. The tape tooltips (the button names already carry the full label).
2. The sky clock's fade-in (keep it static).
3. The starter-brief chips in `#ask` (keep the CTA).
4. The film re-skin (keep today's Film band in the new slot).
5. The sky clock itself (fall back to N7's Looks chart).
6. The `#how` mandate strip (keep N5 as merged).
7. The /try route (keep TryIt on / as the last section before `#ask`).

**Never cut:** the posed D3 first paint; the D3 → D4 replay with Pause and holds; the tape; the fine-print disclosure;
the Real chip; the refusal sentence; the `#ask` "does not prove" strip; the weight measurement of PR 8 (the ratchet may
slip, but no raise without a yes).

---

## 10. Measured on the prototype (not production)

| Check | Result |
|---|---|
| axe (wcag2a/aa/21aa/22aa + best-practice) | 0 violations at 1440 and 390, with and without reduced motion |
| CLS over 10 s of replay plus a full scroll | 0 at 1440, at 390, and at 390 reduced. 0.0015 at 1440 reduced, from the prototype's font swap; `next/font`'s metric fallbacks remove it |
| Sideways scroll | None at 360, 390, 768, 1024, 1280 and 1920 |
| Keyboard | Enter on tape № 7 weighs it; the caption reads "No." with the probe sender; aria-live polite; `aria-pressed` true |
| Reduced motion | 0 running animations at 1440 and 390 |
| Off-screen | No new weighing starts; the in-flight one completes within 3 s |

**Open:** fps on a real mid-range phone is UNVERIFIED; Lighthouse was not run on the prototype; the film poster shows
a shortened address (0x9bc6…115a), which predates this work and is replaced later if time allows.

![The whole page at 1440](assets/2026-12-05-amendment-2-full-1440.png)

---

## 11. Where production truth wins over the prototype

Read against `main` at `018b9f7e` while writing this text. Each PR keeps the production side.

- **The /ask switch.** `content/ask-open.ts` `ASK_OPEN` (true today) still decides CTA 1 and the ThumbBar. If the owner
  closes /ask, CTA 1 and the ThumbBar fall back to the simulator (/try), as `THUMB_TRY` does today; the prototype has
  no switch.
- **The ask CTA's label.** `ASK_CTA` reads "Brief the agent" today and is used only by `content/hero.ts`. The hero's
  "Try to talk it into a bad trade" is a new label in the same file, built from `ASK_INVITATION`'s wording; "Brief the
  agent →" stays as `#ask`'s button.
- **The numbers.** The prototype reads a `data.json` generated from the repo on 4 Dec. Production computes each figure
  at build time from `journal-tally.json` (219 rounds, 216 holds, 13 waits while closed, 3 proposing rounds, as of
  2026-12-03T12:05:23Z), `decisions-snapshot.json` (block 64,939,215), `fork-evals.json`, `fuzz.json` and
  `content/facts.ts`. When PR 1 refreshes the tally, the H2 of `#looks` changes with it.
- **The live chip's RPC.** It reads only the hosts the LiveStrip already uses (`mainnet.base.org`,
  `base-rpc.publicnode.com`); no new third-party request.
- **Fonts.** Production keeps `next/font` Geist with metric fallbacks; the prototype's 0.0015 CLS under reduced motion
  comes from its own font swap and does not carry over.
- **Page length today.** Measured on a fresh `next build` of `018b9f7e`: 14,540 px at 1440 and 23,189 px at 390 (the
  plan's 14,548 and 23,032 were read on an earlier build).
- **The H1 size.** `test/instrument-hero.test.tsx` pins clamp(44px,5.4vw,78px) today; PR 2 changes it to section 5's
  clamp as a deliberate edit.

![Left: / on main today. Right: the prototype](assets/2026-12-05-amendment-2-today-vs-final-1440.png)

---

## 12. What this changes in earlier rulings

| Earlier rule | Where | Now |
|---|---|---|
| `/` is paper with one night band, `#record` | A1 (amendment 1, 0.3) | `/` is paper only; night stays on /ledger and og.png (M1) |
| "Never an infinite animation on paper"; paper marks never draw in | Amendment 1, section 6 | The hero replay may loop with Pause and holds; second-layer marks draw in once (M2) |
| The hero holds the finding; the Weighbook in the hero's second row | A3; amendment 1, L1 | The stage and the tape (M3); the Weighbook moves to /proof |
| The plain line "In plain words: …" under the H1 | R4; amendment 1, L1 item 3 | The subline, without its prefix (M4) |
| Claude's D3 words in the night band | Amendment 1, L2 | `#how`'s quote card (M5) |
| The footer disclosure only in the footer and cards | `lib/card/model.ts` `FOOTER` | `SITE.footerLine`, on the first screen at every width (M6) |
| Each PR may raise a gate by its need plus 2% | A4 | The landing budget only falls (M7); the 400,000 B ceiling stays |
| Page order L0-L15 | Amendment 1, section 4 | `#top`, `#record`, `#film`, `#looks`, `#how`, `#rehearsal`, `#ask` (section 3) |

**Unchanged:** the H1's words; "Claude proposes. The vault decides."; the verdict grammar and lexicon rules; the
disclaimers; the /proof §5 sentence; the sigil grammar and every recorded seed; real data only, no created
transactions and no new third-party requests; 44 px targets; the light pages; the posted film.
