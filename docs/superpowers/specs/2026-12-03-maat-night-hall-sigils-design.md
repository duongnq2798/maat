# The Night Hall: sigils of the weighing

Date: 2026-12-03. Status: approved by the owner on 2026-12-03. Amended the same day by the owner's ruling in
section 6.1 (the living hall).

**Amendment 1 (2026-12-03):** [the night band in a paper story, in Base Blue](2026-12-03-maat-night-hall-amendment-1-design.md)
changes the scope: `/` becomes white paper with Base Blue `#0000FF`, and night is one band, `#record`. Where the two
texts differ, the amendment wins.

The owner pasted the brief: a unique, deep, artistic fantasy style; motion that is logical and tells the product's
story; Base culture (young, crypto-native, onchain); premium in every interaction; exact fit to the track (Build New ·
Agentic Stock Finance); the goal is Top 1. The owner then chose:
1. scope "one world, focused": the whole landing and the brand, with light touches elsewhere;
2. direction: "A — Sigils of the Weighing";
3. the sectioned design, with the reply "Agreed, write the spec" (translated from Vietnamese).

The facts below were read from `main` at `7deefd8f`. An adversarial review of the first draft against that commit (31
confirmed findings) shaped this text.

This spec builds on:
- `2026-11-07-maat-web-design.md`
- `2026-11-23-maat-web-instrument-design.md`
- `2026-11-27-landing-explain-in-10-seconds-design.md`
- `2026-11-28-landing-calmer-first-screen-design.md`
- `2026-11-30-landing-brief-the-agent-first-design.md`
- `2026-11-30-landing-weighing-design.md`
- the 2 Dec "First glance" plan (PRs B and C, recorded in `components/sections/Hero.tsx:31-40`), which set today's
  hero: the Weighbook follows the CTAs.

It changes only the points named in section 9. Everything else in those documents still holds.

## 1. What a visitor sees

A judge opens maatonbase.xyz at night. The page sits on a dark ground, with a hall drawn in thin lines of light: an
arch over the hero, a floor line, a faint grid. The only strong light is blue, and it comes from the scale. The
headline still reads "The AI agent that knows when not to trade."

Inside the first screen, at 390 × 844 and at 1440 × 900, the Weighbook's Decisions row shows a strip of small marks, one
per real Decision the vault has logged on Base:
- five closed blue rings, the allowed trades;
- one closed silver ring, the compute bill;
- three broken ember rings, the refusals.

Each mark is drawn from that Decision's own transaction hash, so no two look alike. The broken ones read before any
word does: something was told no.

One scroll down, the record opens as a wall: the same marks at full size, each with its number, its verdict in the
lexicon's grammar, and who sent it. One featured line tells the story of the refusal that was Claude's own proposal,
with Claude's words. Every mark opens its `/ledger/<n>` page, and every page links to Basescan.

The live scale keeps doing what it does today. It weighs `BUY NVDAc · $1` at the block the browser just read, and the
hall's glow takes the colour of the answer.

Why this fits the track. Agentic Stock Finance is judged on an agent acting on tokenized stocks under real rules:
- the scale is the vault's rules, read live;
- the marks are every Decision the vault recorded: Claude's trades, the team's tests and the compute bill. Three
  were refused on chain, one of them Claude's own proposal;
- the art is generative and hash-seeded, which is native to onchain culture.

No line is decoration. Each part of a mark is either a fact (verdict, action, the check that failed) or a pure
function of the hash, which anyone can recompute from Basescan.

## 2. The world

### 2.1 Night palette

Three new colour tokens go in a new `@theme` block, after the instrument block. Nothing goes inside the pinned light
block at `app/globals.css:14-38`.

| Token | Hex | Use |
|---|---|---|
| `--color-night` | `#080B18` | the landing's ground |
| `--color-night-2` | `#0F1427` | raised surfaces: cards, plates, the ThumbBar |
| `--color-night-line` | `#1F2744` | rules, borders, the hall's grid |

Every other colour on night is an existing token:

| Role | Token | Hex |
|---|---|---|
| Text | `lcd` | `#F3F4F6` |
| Secondary text | `lcd-2` | `#B4BAC6` |
| Allowed light, text | `pass-lit` | `#9DAEFF` |
| Allowed light, strokes and glow | `lamp-pass` | `#4D6BFF` |
| Ember, text | `refuse-lit` | `#FF9B66` |
| Ember, strokes | `lamp-refuse` | `#FF5A1F` |
| Silver (the bill) | `lcd-2` | `#B4BAC6` |

"Base blue" in the brief means this blue family the site already owns. No new accent is added.

Computed WCAG ratios, which the contrast test pins:

| Foreground | on `night` | on `night-2` |
|---|---|---|
| `lcd` | 17.81 | 16.60 |
| `lcd-2` | 10.06 | 9.38 |
| `pass-lit` | 9.27 | 8.64 |
| `refuse-lit` | 9.46 | 8.81 |
| `lamp-pass` (graphics only) | 4.54 | 4.23 |
| `lamp-refuse` (graphics only) | 6.29 | 5.86 |

The light tokens fail on night: `ink` 1.01, `label` 2.46, `ink-2` 3.15, `accent` 2.92, `refuse` 3.79, and `ink-3`
6.14, which is under 7 for small text. Section 2.2 remaps them.

### 2.2 Mechanism: one wrapper, one remap

`app/(site)/page.tsx` wraps all the landing's children (skip link through ThumbBar) in one
`<div data-world="night">`, inside the two providers.

Inside `[data-world="night"]`, a plain CSS rule outside any `@theme` remaps the light tokens:

| Light token | Remapped to |
|---|---|
| `--color-bg`, `--color-surface-head` | night |
| `--color-surface-soft` | night-2 |
| `--color-ink` | lcd |
| `--color-ink-body`, `--color-ink-2`, `--color-ink-3`, `--color-label` | lcd-2 |
| `--color-line`, `--color-line-soft`, `--color-line-strong`, `--color-grid` | night-line |
| `--color-accent` | pass-lit |
| `--color-accent-tint`, `--color-accent-soft` | night-2 |
| `--color-refuse` | refuse-lit |
| `--color-refuse-tint` | night-2 |

Tailwind v4 utilities read `var(--color-*)`, so the roughly 345 token class uses in the landing's components, and the
global `a`, `.eyebrow`, `.lead`, `.card`, `.navlink`, `.wb-*` and `.time-range` rules, follow with no per-class edit.
Nav and Footer are shared with other pages. They inherit the remap only inside the wrapper; they get no `onLanding`
branch, so the light pages are untouched.

`:focus-visible` inside the wrapper uses `pass-lit`, at least 3:1 on night.

`:root:has([data-world="night"])` sets the body ground and its text colour, so overscroll and the gap under the
ThumbBar are night too.

The landing exports its own `viewport` with `themeColor: "#080B18"`. Next 16 allows a page-level `viewport` export
under a layout that sets one.

Exceptions use `ink` as a dark surface, and a blind remap would invert them. Each gets an explicit night form:

| Where | Today | Night form |
|---|---|---|
| `Vault.tsx` `VERDICT_PLATE.refused` | `bg-ink text-white` | `refuse-lit` text on `night-2`, `lamp-refuse` 1 px border |
| `Vault.tsx` allowed plate | `bg-accent-tint` | `pass-lit` text on `night-2`, `lamp-pass` 1 px border |
| `Vault.tsx` bill plate | `bg-surface-soft` | `lcd` text on `night-2`, `night-line` border; never blue, never "Allowed" |
| `.pill-dark` (the first CTA, the nav's GitHub) | ink pill | `lcd` pill with `night` text (17.8:1) |
| Nav phone menu, HeroCard selected tab, Mandate chips, RefusalGroups, ThumbBar (`bg-white`) | white | `night-2` |
| `text-white` on those plates | white | `lcd` |
| Film video ground | `bg-ink` | `night` (`e2e/film.spec.ts:185-188` pins it equal to the body text colour, so that pin moves) |

`components/instrument/*` already have chassis (dark) forms, and keep them. `READOUT_CLASS` (`chassis-2`) sits on
`night` as a raised panel.

Only `/` is night. These stay on the light faceplate, untouched:
- `/ask`, `/now`, `/gap-index`;
- the 404, which shares the stylesheet;
- the docs, which have their own `.dark` palette.

`/ledger`, `/ledger/<n>` and `/proof` keep light bodies and gain a night hall band (section 5).

### 2.3 The hall: light, not ornament

`HallArt` is one `aria-hidden` SVG, absolutely positioned behind `#top`. It never takes layout space, so CLS is 0. It
holds:
- an arch of two thin lines (1 px at 1×, `night-line`, with an inner line of `lamp-pass` at 0.35 opacity);
- a floor line under the hero's second row;
- the faint grid that replaces the `Ruler`'s light ticks inside the wrapper;
- a radial glow centred behind the live strip's Balance.

The glow's base style is neutral `night-line` at 0.18. When the live answer lands, it crossfades over `--t-weigh` to
`lamp-pass` (allowed) or `lamp-refuse` (refused) at 0.16 opacity. The static HTML never claims a verdict. The
crossfade reads the same `data-weigh` state the strip already sets.

Not used: gold, papyrus, hieroglyphs, drawn gods, serif display type, twinkling stars, particles. The fantasy is the
hall's light and the marks' grammar. v1 "Lapis & Papyrus" stays rejected.

### 2.4 Type

Type stays Geist and Geist Mono, with no new font or weight. The H1 keeps its words and its pinned size, leading,
tracking and weight classes. Its accent span changes from `text-accent` to `text-pass-lit`. Inside the wrapper,
`text-accent` would already resolve to `pass-lit`; naming it keeps the light pages' meaning of `accent` clean.

## 3. Sigils

### 3.1 Code layout

| File | What it holds |
|---|---|
| `web/lib/sigil/shape.ts` | `sigilShape(input): SigilShape`, pure, no dependencies (no PRNG library, no `viem`) |
| `web/lib/sigil/svg.ts` | `sigilSvg(shape, tone, size): string` |
| `web/lib/sigil/seed.ts` | the seed rules (section 3.2) |
| `web/components/ui/Sigil.tsx` | the React component; `components/ui` is already in the `@source` list |

`input` is `{ hash, logIndex, kind, action, check }`:
- `kind`: `"allowed" | "refused" | "bill" | "simulated-allowed" | "simulated-refused"`.
- `action`: the onchain `Action`.
- `check`: for a refusal, the position `REASON_AT` gives (`content/reasons.ts:203-223`): check 1-9, or after 0, 7 or 9.

The React component, the satori cards, the script and the docs figure all draw from the same `SigilShape`.

### 3.2 Seed

A recorded Decision's seed is its transaction hash, lowercased, as 32 bytes, with `logIndex & 0xff` XORed into byte 0
and byte 6. The XOR always applies. It changes nothing when `logIndex` is 0, so nobody redrawing a mark needs to know
how many Decisions a transaction holds. Two Decisions in one transaction draw two marks.

A simulated intent has no hash. Its seed is 32 bytes written as eight little-endian 32-bit words from a xorshift32
stream. The stream has shifts 13, 17, 5, and its state starts at the FNV-1a 32 of `encodeScenario(scenario)` (or 1 if
that is 0). The kind marks a simulated sigil's ring, so it can never pass for a recorded one.

### 3.3 Grammar (normative)

The viewBox is `0 0 120 120`, centre (60, 60). Angles are measured in degrees, clockwise from 12 o'clock. A polar
point (r, θ) is `x = 60 + r·sin θ`, `y = 60 − r·cos θ`. Coordinates are rounded to 2 decimals. Lines are strokes with
round caps; the heart is a fill.

| Part | Read from | Rule | Stroke |
|---|---|---|---|
| Feather ticks | bytes 0-5 | Tick i (0-11) is at i × 30°. Nibble i is the high nibble of byte ⌊i/2⌋ for even i, the low nibble for odd i. The tick runs radially outward from r = 50 to r = 50 + [2, 4, 6][nibble mod 3]. A refused ring omits the tick at its gap's centre, if one sits there. | 1.25 |
| Ring | kind | A circle at r = 44: closed for allowed and bill; broken for refused (see Gap); dashed 3 on 3 for simulated kinds, and broken as well for simulated-refused. | 1.5 |
| Runes | bytes 6-20 | Stroke k (0-4) reads b0, b1, b2 at bytes 6 + 3k … 8 + 3k. Set a = b0 × 180 / 256 and b = b1 × 180 / 256 (both on the right half). If abs(a − b) < 1, set b = (a + 90) mod 180. The radius is r = [18, 26, 34, 40][b2 >> 6]. Draw the chord from (r, a) to (r, b), then its mirror across the vertical axis (x → 120 − x). | 1.5 |
| Heart | action | BUY: filled disc r = 5. SELL: ring r = 5 (stroke 1.5). PAY_EXPENSE: the mark's order block, 5 × 5, radius 1. Any other action: filled disc r = 3. | fill |
| Gap | check | Refused kinds only. A 24° gap in the ring, centred at: after 0 → 0°; check k → k × 30°; after 7 → 225°; after 9 → 300°. At each end of the gap, a radial crack runs from r = 44 to r = 46.5, always solid, even on a dashed ring. | 1.5 |

Bytes 21-31 are not read.

Every reachable position has its own angle. FEED_STALE and BAD_PRICE both fail at check 5, so they share one.

The bound is max(r + w/2) = 56.6 + 0.63 < 60, so nothing clips.

Small sizes. At 32 px and under, the shape drops the ticks and the runes and keeps the ring, the gap and the heart,
with the ring stroke at 6 units (about 1.4 px at 28 px). Small sizes are used by the first-screen strip (section 4.1)
and the `/ledger` timeline rows (section 5). A simulated ring's dash scales with its stroke, twice the stroke on and
off (3 on 3 at 1.5, 12 on 12 at 6): round caps grow each dash by one stroke, so a fixed 3 on 3 would close at 6 units
and the mark would pass for a recorded one.

Colours by tone:

| Tone | allowed | bill | refused | simulated-* |
|---|---|---|---|---|
| `night` | ring and ticks `lamp-pass`, runes and heart `pass-lit` | all `lcd-2` | ring and ticks `lamp-refuse`, runes and heart `refuse-lit` | ring `lcd-2` dashed; heart and crack in the kind's colour |
| `paper` | `accent` | `ink-3` | `refuse` | `ink-3` dashed; heart and crack `accent` / `refuse` |

PNG and SVG cannot read CSS variables, so `PALETTE` (`brand/mark.ts`) gains nine keys: `night`, `night2`, `nightLine`,
`lcd2`, `passLit`, `lampPass`, `refuseLit`, `lampRefuse` and `ink3`. Each also gets a `token(...)` entry in the
`fromCss` map of `test/brand.test.ts`, which holds every key to `globals.css` in both directions.

### 3.4 Words, always

A mark is never the only signal. The `svg` is `aria-hidden` and carries no text node and no `<title>`.
`test/page.test.tsx:264` bans 40 or more hex digits in text, and the hash already lives on `/ledger/<n>`.

The link around a mark carries an accessible name in the lexicon's verdict grammar, plus the sender. All strings are
built from `verdictText(reason)` (`lib/docs/fork-evals-table.ts:77`) and `senderKind(p)` (`content/weighbook.ts:86`),
never typed by hand:
- "Decision 3 · Refused · Market closed (MARKET_CLOSED) · proposed by Claude"
- "Decision 1 · Refused · Market closed (MARKET_CLOSED) · sent by the owner, by hand"
- "Decision 7 · Refused · Market closed (MARKET_CLOSED) · a probe"
- "Decision 4 · Allowed · All checks passed (OK) · proposed by Claude"
- "Decision 9 · Paid · All checks passed (OK) · the compute bill"

The visible captions are covered in section 4.2.

### 3.5 Redraw it yourself

A mark is drawn from its hash and the Decision's kind, action and reason, all on Basescan. The grammar ships in three
forms:
- **A docs page, "How a sigil is drawn".** It has the normative table above, the recorded hashes and their marks. A
  docs-only `SigilFigure` lives in `components/docs`, registered in `lib/docs/data-components.ts` with a Markdown text
  in `component-text.ts` that lists each hash and kind.
- **A script.** `npm run sigil -- <n>` reads Decision n from the record. `npm run sigil -- --hash <h> --log-index <i>
  --kind <k> --action <a> --check <c>` draws any mark. Both print the SVG.
- **`/data/sigils.json`.** It is static and holds each recorded Decision's n, hash, logIndex, kind, action, check and
  path data.

### 3.6 Tests

`test/sigil.test.ts` checks:
- determinism: the same input gives the same SVG, and the hash's case does not matter;
- every named byte range changes the drawing when flipped, and bytes 21-31 do not;
- logIndex 0 and logIndex 1 on one hash draw two marks;
- the gap: a refused shape has exactly one gap, at its position's angle; every distinct `REASON_AT` position maps to a
  distinct angle;
- allowed and bill rings are closed; simulated rings are dashed; simulated-refused rings also break;
- max(r + w/2) ≤ 59 over all shapes;
- no text node in the SVG;
- at 32 px and under, the reduced grammar is used;
- a simulated seed's drawing differs from every recorded one's.

Golden files are generated per entry of `DECISION_PAGES`, never for a fixed 1…9:
`test/fixtures/sigils/decision-<n>.svg` (night tone) and `decision-<n>-paper.svg`, via `toMatchFileSnapshot`. A test
asserts one fixture pair per page, and holds each fixture's hash to `content/generated/decisions-snapshot.json`.

## 4. The landing

### 4.1 Hero

The hero's grid, its order and its copy do not change:
- `components/sections/Hero.tsx:46`: one column below xl, two from xl;
- below xl, the order is H1, definition, audience, CTA row, Weighbook, live strip, text links, then the HeroCard and
  HeroReason;
- from xl, the Weighbook heads the right column (rows 1-2) and the HeroCard sits under it (row 3).

Every pin in `test/instrument-hero.test.tsx`, `e2e/instrument.spec.ts:59-91, 152-160` and `e2e/weighbook.spec.ts`
holds, except the colour pins named in section 9.

The live Weighing's Balance stays inside the live strip as one element, `tone="inverse"`, with
`data-verdict="reading"` in the static HTML, as `check:out` requires (`lib/check-out.ts:56-58`). It keeps its
64 px size. The hall's presence comes from `HallArt` behind it (section 2.3), not from moving or growing the node.

The Weighing keeps every rule of `2026-11-30-landing-weighing-design.md`:
- first frame level, nine unlit ticks, "reading Base…";
- ticks light 160 ms apart;
- the beam tips at `140 + 160 × lit` ms;
- the plate reads `PREVIEW · eth_call at block N · not a Decision`;
- if the vault does not answer, it says so and never guesses.

**The first-screen strip.** The Weighbook's `decisions` row (row 2) gains a strip of the recorded marks, inline after
its counts:
- 20 px reduced-grammar sigils, 4 px apart, in Decision order;
- each mark is a link to `/ledger/<n>` with the accessible name of section 3.4;
- the row's lamp and words stay as they are;
- it is rendered on the server from `DECISION_PAGES`, which `content/weighbook.ts` already imports for `/`;
- the strip is `aria-describedby` the row's count, and is one line at 320 px or wider (nine marks take 212 px; under
  360 px the gap shrinks to 2 px).

This is the only change to the Weighbook's structure. It is held to its existing pins: row 2's counts, split and lamp
end ≤ 844 at 390 (`e2e/weighbook.spec.ts:37-52`), all four rows end ≤ 900 at 1440 (:70-76), and the word limit
(`test/weighbook.test.tsx:207`, 137 words) stays, because marks are not words. Two fold assertions are added for the
strip itself, at 390 × 844 and 1440 × 900. `/proof` renders the same Weighbook, so it gets the strip too; section 5
covers that.

**HeroCard.** It keeps its two tabs and the panel ids `check:out` requires (`lib/check-out.ts:28-34`), re-coloured by
the remap. The bill plate keeps its rule that a bill never reads as a trade or as Allowed (`Vault.tsx:95-97`).

### 4.2 The record: a wall of marks

`OnTheRecord` is replaced by `SigilWall`. It keeps the section id `#record`, its heading id `record-title` and its place
right under the hero, so `test/page.test.tsx:55-71`, the anchors and `e2e/landing-mainnet.spec.ts:233` hold.

**Heading.**
- Eyebrow: "On the record".
- H2: "Every Decision leaves a mark."
- Lead: "{N} Decisions on Base mainnet, each drawn from its own transaction hash. The vault refused {R}."

N and R are written in words when 12 or less, as the lexicon does. N is `DECISION_PAGES.length` and R is the refused
tally from `content/weighbook.ts`. Both carry `data-record`.

**The wall.** A grid with `repeat(auto-fill, minmax(104px, 1fr))` below sm and `minmax(132px, 1fr)` from sm. Nine marks
give three rows of three on a phone and one or two rows at 1440. A short last row is centred.

Each tile is a fixed-height link to `/ledger/<n>`, at least 44 × 44, holding:
- the sigil (72 px below sm, 96 px from sm);
- "Decision n";
- the verdict caption on two lines, so only the code wraps, as in `LiveStrip.tsx:96-98`: "Refused · Market closed" /
  "(MARKET_CLOSED)", "Allowed · All checks passed" / "(OK)", or "Paid · All checks passed" / "(OK)";
- the sender word from `senderKind`: "Claude", "Owner, by hand", "Probe", "Compute bill".

The caption is 13 px below sm and 15 px from sm. The ET date is in the accessible name and on `/ledger/<n>`, not in the
tile. Every row's tiles are the same height (within 2 px) at 320 and 390. The grid never scrolls sideways at 320 px.

**The featured line.** Under the grid, one line tells a story. By default, it is Decision 3: its story from
`RECORD_MOMENTS` and Claude's words, rendered with `ClaudeWords` as `OnTheRecord.tsx:178-180` does today. Decision 3's
tile is outlined while featured.

From md, hover or focus on tile 6 or 7 swaps the line to that moment's story, keeping the `RECORD_SENDER` wording, so
the probe gloss survives. Without JS, the line stays on Decision 3. The verdict in the featured line is set at 17 px or
larger.

**Newer Decisions.** Under the featured line there is one reserved row, always in the static HTML, one line tall. When
the live read finds Decisions newer than the record, it fills with "k newer since this record → the ledger" (k carries
`data-live`). Otherwise it holds a neutral line of the same height: "Recorded at block 64,939,215". Nothing moves when
it fills, so CLS stays 0.

**The record that ships.** It is the snapshot at block 64,939,215: nine Decisions. Any data PR that records a newer
Decision before the 10 Dec freeze must, in the same diff:
- re-run `npm run brand`;
- regenerate the sigil fixtures;
- update the og sha256 pins;
- tell the owner to re-upload the X banner.

Otherwise newer Decisions stay live-only in the reserved row until after judging. Every count, row and image maps over
`DECISION_PAGES`; nothing is typed as nine.

**Kept.**
- The spec plate (CHECKS PER TRADE 9, TYPED REFUSALS 19, RULE TIMELOCK 24h) moves under the wall, re-coloured by the
  remap.
- `content/record.ts` stays; `lib/banner` reads `RECORD_MOMENTS`.

**Tests.**
- `e2e/on-the-record.spec.ts` becomes `e2e/sigil-wall.spec.ts`. It checks:
  - one tile per Decision page, with names, senders (against `senderKind`) and links;
  - equal row heights and no sideways scroll at 320 and 390;
  - no-JS: the featured line is on Decision 3;
  - axe, and reduced motion;
  - CLS 0 with a fake vault that has a newer Decision (`e2e/landing-mainnet.spec.ts:322` has one), with `#record`
    scrolled into view before the read lands.
- `test/on-the-record.test.tsx` becomes `test/sigil-wall.test.tsx`. It keeps the chain-truth checks against the
  snapshot, and checks that the featured story and quote are in the static HTML.
- `film/lib/promo.mjs:71-82` points its record screen at the featured line, with Decision 3's tile as the focus.
  `test/film-promo.test.ts:136-140` and `:202-224` read `SigilWall.tsx`'s source. The featured verdict at 17 px passes
  `MIN_READ_PX` at screen scales 2 and 1.875.

### 4.3 The rest of the landing

These sections take the night through the remap and keep their content, ids, order and tests:
- Film, Problem, Agent builders, Try it, Refusals, Mandate, Treasury loop;
- Nav, AnnouncementBar, Footer, ThumbBar.

The work is the remap plus the exceptions of section 2.2.

Further changes:
- **`#reasons`.** Reason tags read `lcd-2` on night through the remap. The refuse chip becomes `refuse-lit` text on
  `night-2` with a `lamp-refuse` border. `e2e/smoke.spec.ts:221-236` is updated to the new computed colours.
- **Problem's charts.** They keep the X-style line and fade, now with `pass-lit` lines.
- **Footer.** It keeps the tagline.

**How it works gains its own small figure.** One static `Balance` at 120 px sits beside the four steps from md, and
above them on a phone. It reuses `components/instrument/Balance.tsx`, `aria-hidden` and outside `#top`, so the `#top`
count does not change. Each step lights its own named part once, when its card gets `data-seen`, by a colour
transition:

| Step | Part lit |
|---|---|
| 01, Claude proposes | the order pan |
| 02, Preview as executor | the preview plate under the figure, which reads "PREVIEW · eth_call" |
| 03, The vault weighs it | the nine ticks in order (120 ms apart), then the beam |
| 04, The record | one recorded mark, Decision 3, as a link to `/ledger/3` |

## 5. Hall bands on /ledger, /ledger/<n>, /proof

A hall band is a full-width `night` strip that uses the night tone and the remap.

| Page | Band | Placement and rules |
|---|---|---|
| `/ledger/<n>` | 200-240 px at 1440, 160-180 px at 390 | Holds that Decision's mark at 160 px (120 px below sm), "Recorded Decision n of {DECISION_PAGES.length}", the verdict caption of section 4.2 and the sender. The page's header, h1 and facts follow unchanged on the light body. |
| `/ledger` | one row; two rows below 768 | Holds the recorded marks as links to `/ledger/<n>`, rendered at build time. The links are internal, so `check:out`'s ban on `basescan.org/tx/` in `/ledger` HTML holds. |
| `/proof` | no separate band | The page shows the Weighbook, with the first-screen strip of section 4.1, as the first thing under the H1. That strip is the page's row of marks. `e2e/proof.spec.ts:256-292` and the `<h1>Proof</h1>` rule (`lib/check-out.ts:565`) hold. The section 5 sentence does not change. |

Each `/ledger` timeline row for a recorded Decision also gets a 28 px paper-tone reduced mark before its intent. It is
drawn client-side in a fixed 28 × 28 slot that is present in the static placeholder rows, so CLS stays 0
(`e2e/ledger-first-paint.spec.ts`).

## 6. Motion

Motion is earned by data. There is no library and no WebGL: only CSS keyframes, SVG, and WAAPI guarded by
`prefersReducedMotion()`.

**Beat 1, intent descends.** A new keyframe, `pan-descend`, moves the order pan from `translate: 0 -6px` to 0. It runs
on a new wrapper `<g>` around the order pan when the live read starts (`--t-weigh`, `--ease-settle`). The existing
`pan-order` on `.balance-pan` is untouched, so two `translate` animations never land on one element.

**Beat 2, the beam tips.** The existing Weighing does this with the vault's real answer. The hall's glow crossfades
with it (section 2.3).

**Beat 3, the mark is set.** On the wall, each ring draws by `stroke-dashoffset` over 600 ms, then its runes over 300 ms,
in Decision order. The stagger is min(120, 960 / (N − 1)) ms, so the whole draw ends by 600 + 960 + 300 = 1,860 ms at
any N, under the 2.2 s limit. A refused ring draws to its gap's edge and stops; its two cracks land with
`--ease-needle`.

The draw is armed only for tiles that sit entirely below the viewport when the page hydrates. JS adds a class that
holds their strokes at full dashoffset, and the draw starts on `data-seen`. Tiles in view, or above, at hydration stay
on the final frame and never animate. The static HTML, no-JS and reduced motion show every mark drawn. The armed state
exists only off-screen and only after JS runs. A unit test checks that a tile in view at hydration gets no animation,
and a tile below the fold gets one.

**Signature beat.** Section 7 adds a fourth beat, driven by the visitor.

Rules held:
- the base style is the final frame;
- no opacity 0 outside keyframes;
- no `animation-timeline` and no scroll hijack; no infinite animation besides the existing `live` lamp and the
  living layer of section 6.1;
- the global reduce block stays byte-pinned;
- every WAAPI call checks `prefersReducedMotion()`;
- every finite animation ends by 2.2 s;
- CLS 0 on `/`, `/ledger` and `/proof`.

### 6.1 The living hall (owner ruling, 3 Dec, later the same day)

After PR 1 merged, the owner looked at the live landing and wrote that it lacks animation, "something that moves",
and that a fantasy world only draws people in when it is alive (translated from Vietnamese). This section is that
ruling. It adds an ambient layer that never stops while the hall is on screen, and it changes the "no infinite
animation" and "no particles" rules for `/` only (section 9).

Every ambient motion is tied to something real, so the hall moves because the record and the chain are there:

1. **The record drifts in the hall.** One mote per recorded Decision (`DECISION_PAGES`, never a typed count),
   coloured by its verdict on night (5 `lamp-pass`, 1 `lcd-2`, 3 `lamp-refuse` at block 64,939,215). The motes rise
   slowly through the hall behind the hero, each on its own path, period and phase derived from its sigil seed
   (byte 21-23, which the grammar never reads). They sit behind the text at low opacity and never cross the H1's
   box at more than 0.25 opacity. `aria-hidden`.
2. **The chain's pulse.** Each time the live strip reads a new Base block, a single light runs once along the arch
   (stroke-dashoffset on a short dash, 1.6 s, `--ease-settle`), from the scale outward. No new block, no pulse. It is
   the browser's own read made visible.
3. **The hall reads its record.** On the wall, a soft light sweeps across one tile's runes at a time, in Decision
   order, one tile every 3 s, looping. It starts only after the wall's draw (beat 3) has ended or was skipped.
4. **The lantern.** On a fine pointer (`(hover: hover) and (pointer: fine)`), a soft radial light in `pass-lit` at
   about 6% follows the pointer across the hall (a CSS custom property set in one rAF per frame, no layout read).
   Touch devices get no lantern.
5. **The hall breathes.** The arch glow's base layer eases between 0.85 and 1 opacity over 8 s. When the live answer
   is known, the breath keeps the answer's colour (section 2.3).

Rules for the living layer:
- only `transform` and `opacity` animate (the pulse's dashoffset on one path is the single exception), so the
  compositor carries it;
- every infinite animation pauses (`animation-play-state: paused`) when its section leaves the viewport
  (IntersectionObserver) or the tab is hidden;
- `prefers-reduced-motion: reduce` shows the final frame: motes at rest at their phase-0 positions, no pulse, no
  sweep, no lantern, no breath. The global reduce block stays byte-pinned; the living layer adds its own guard;
- no library, no canvas, no WebGL, no third-party request; the layer's JS is at most 1.5 KB gzip and its CSS at most
  1.5 KB gzip, both counted in section 10's budgets;
- CLS stays 0; the layer is absolutely placed in `HallArt`'s box and never changes layout;
- Lighthouse mobile Performance stays at 90 or more; no long task over 50 ms from the layer;
- every finite part (the pulse, a sweep pass) ends by 2.2 s; the loops are the motes, the sweep cycle and the breath;
- the static HTML and no-JS show the hall at rest, with the motes in place.

## 7. Signature interaction: weigh one yourself

In `#try`, the simulator's result gains a 120 px Balance and a simulated mark.

**How to weigh.** The visitor:
- drags the intent chip (for example "BUY NVDAc · $20") onto the Balance's order pan;
- or taps it, on touch;
- or presses Enter on it, from the keyboard.

**What happens.** The simulator's existing `evaluate` runs. The ticks light up to the failing check, the beam tips,
and a dashed simulated mark prints beside the result, seeded by the scenario. Change one input (day, time, amount,
token), weigh again, and a new mark prints. "Change one thing to make it say no" becomes visible: the ring breaks at
the angle of the check that failed.

**Rules held.**
- The card stays titled as the simulator, with its "simulated" badge. The mark's caption reads "Simulated · not a
  Decision".
- A simulated mark never joins the wall and is never counted.
- No badge enters the hero (`test/page.test.tsx:82-115`).
- The drag reuses `useTipDrag`'s pointer model, lazily imported on first press.
- Without JS, the simulator's static default verdict shows as today (`check:out`).

## 8. Brand

**The mark.** It keeps `MARK.beam`, `MARK.feather` and `MARK.order` byte for byte, level and at rest. The Balance, the
Weighing card fixtures (`test/card-render.test.ts:151`) and the film's embedded mark keep their geometry.

It gains a feather ring of 12 ticks:
- drawn inward from r = 13.5, with lengths 0.8, 1.4 or 2 and stroke 0.8 (about r 11.1-13.9 with caps), clear of the
  beam and the order block (max r ≈ 9.4) and of the tile's edge;
- seeded by the hash of Decision 2, the vault's first Yes;
- coloured `feather` (`#6E83FF`).

The tile becomes `night`.

`markSvg` takes a `tile` parameter. The Receipts post-banner tool (`brand/banner/parts.tsx:184-187`) passes the old ink
tile, so `SIGNAL`, `lib/banner/tokens.ts` and `test/banner-render.test.ts:237-250` stay as they are.

**Images.** `npm run brand` re-renders the favicon, icon, apple icon, X avatar, X banner and `og.png`:
- **`og.png`:** the night hall, the lockup, the H1, the tagline "Every trade is weighed." and a row of the recorded
  marks. The alt text is rewritten to describe it.
- **X banner:** the marks and the tagline, kept right of x = 560.
- **Avatar:** the mark's tile.

The owner uploads the avatar and banner to @maatonbase. Claude never posts.

**Per-Decision cards.** `/og/ledger/<n>.png` gains the Decision's mark at 220 px, in the box x 908-1128 at the top
right, beside the "Recorded Decision n" heading and the badge. Text beside it stays within a 804 px column. The hash,
sender and block rows below the mark's bottom edge return to full width. The mark is a satori `img` (a data URI from
`sigilSvg`).

`decision-og.test.ts` gains a check that no text runs under the mark.

The `/ledger` and `/proof` page cards do not change. Their rule "no figure, count or verdict" (`content/page-cards.ts:9-11`)
stands.

**Pins that move in the brand PR, each in the same diff:**
- `test/page-og.test.ts:62-69` and `test/ask-og.test.ts:18-25`: the og.png sha256;
- `test/brand.test.ts`:
  - `:68-73`: the alt text;
  - `:75-98`: rewritten to pin the new og.png's drawn H1 and tagline, the count of drawn marks equal to
    `DECISION_PAGES.length`, and the banner's tagline right of x = 560;
  - `:110-128`: PALETTE's nine new keys;
- the committed `brand/src/mark.svg`, `mark-light.svg` and `lockup.svg`;
- `skills/maat-market-guard/logo.svg` and the plugin `icon.png` (`test/claude-plugin.test.ts:61-62`,
  `test/market-guard-skill.test.ts:74`);
- `README.md:3`: its og.png alt is rewritten to describe the new card. A new check in `test/brand.test.ts` holds it to
  `app/opengraph-image.alt.txt`'s subject;
- `web/README.md:247`: the sentence on what the OG image shows.

**Lexicon.** `docs/brand/lexicon.md` amends "The myth is told in words only … nothing else is drawn for it" to: "The
scale, the hall's light lines (arch, floor line, grid), the feather ring and the sigils are drawn. Nothing else is: no
papyrus, hieroglyphs, gold or gods."

## 9. What this changes in earlier rulings

Each row below was the owner's own rule. Each is changed by the owner's 3 Dec brief and its approval, quoted at the top.

| Earlier rule | Where | Now |
|---|---|---|
| Direction v2 "Signal" with a light background; "the body stays `#FFFFFF`"; "the white faceplate is the body" | 11-07 §12; 11-23 :74, :663 | `/` is night through the wrapper and remap. Other pages stay light. |
| "No genre skin", "a dark landing" on the never-do lists; owner Q4 of 30 Nov | `.superpowers/ecosystem/11-culture-2026-11-26.md:421`; `.superpowers/wow/plan.md:29` | The Night Hall is the owner's chosen art direction. Still banned: anime, sci-fi, WebGL, a new font, a new accent; particles except the record motes of section 6.1. |
| "A recolored H1"; "the approved accent, the H1 and og.png do not change" | culture plan :421, :178 | The H1's accent span is `pass-lit` on night. Its words, size, leading, tracking and weight stay. |
| "Any change to og.png", never; og.png kept on 2026-11-20 | culture plan :178, :232, :421, :441 | Re-rendered with the same H1 and tagline. This is item 5 of the design the owner approved on 3 Dec: a new logo, favicon and OG, keeping the tagline. |
| "The myth is told in words only … nothing else is drawn" | `docs/brand/lexicon.md` | Amended as in section 8. |
| OnTheRecord's three tabs under the hero | 11-28 :26-51 | The wall replaces them, with the featured line and the spec plate. |
| Nav background `rgb(255,255,255)`; body white on `/` | `e2e/instrument-nav.spec.ts:31`; `e2e/docs.spec.ts:1310-1316` | On `/`, night. The docs test keeps its point (no `.dark` class leaks onto `/`) and checks the night ground. |
| Light colour pins on `/` | `test/vault-bill.test.ts:203-221`; `e2e/landing-mainnet.spec.ts:333`; `e2e/smoke.spec.ts:221-236`; `e2e/film.spec.ts:185-188` | Updated to the night computed colours of section 2.2. |
| Contrast scan of instrument parts only | `test/instrument-contrast.test.ts:71-78, 127-142` | `DARK` gains `night` and `night-2`. `NEVER_ON_DARK` gains `ink`, `ink-body`, `ink-3` and `label`. The scan covers `components/sections` and `components/ui` and matches `bg-(ink\|chassis-2\|night\|night-2)`. Every pair in section 2.1 is pinned. |
| "No infinite animation besides the `live` lamp"; "particles" on the never-do lists | this spec §6, §13; culture plan :421 | On `/` only, the living layer of section 6.1: motes bound to the record, the chain pulse, the record sweep, the lantern and the breath, all paused off-screen and off under reduced motion. |

Unchanged:
- the H1's words and type classes;
- the mechanism line;
- the lexicon's wording rules and verdict grammar;
- the disclaimer;
- the section 5 sentence on `/proof`;
- real data only, no created transactions, no third-party request;
- the motion rules of 11-23 §8.1 and the 2.2 s limit;
- axe 0 serious, 44 px targets, no sideways scroll at 360 px;
- the hero's order and grid;
- the Weighing's rules;
- the `/ledger` and `/proof` page cards.

## 10. Weight

`main` at `7deefd8f` (CI run 46967728204):

| Page | Total | Gate or ratchet | Headroom |
|---|---|---|---|
| `/` | 366,569 B (JS 178,091, CSS 14,043) | total 368,000; JS 185,000; CSS 18,000 | 1,431 B; JS about 6.9 KB; CSS about 3.9 KB |
| `/ask` | 510,707 | 520,000 | about 9.3 KB |
| `/ledger` | 512,052 | 520,000 | about 7.9 KB |
| `/proof` | 490,557 | 496,000 | about 5.4 KB |
| `/gap-index` | 586,958 | 598,000 | about 11 KB |

`globals.css` is one sheet shared by every page (`e2e/weight.spec.ts:41-46`). So the night CSS and the ringed mark in
the shared Nav land on every ratchet above, not only on `/`.

Expected costs on `/`:
- **Added:** the inline marks of the strip and the wall (about 600 B gzip each at full grammar; the reduced strip marks
  are smaller), `HallArt` (about 1.5 KB), and the night CSS (about 2 KB, counted against the 18,000 B CSS budget).
- **Removed:** OnTheRecord's tablist JS and markup.
- **Net:** an estimated +6 to +10 KB.

Item 6 of the design the owner approved on 3 Dec allows a gate to rise only by the measured need, plus at most 2%,
under the 2 Dec ruling. Each PR:
- measures before and after on CI;
- raises a gate or ratchet only by that rule, updating the comment in `e2e/weight.spec.ts` and the second pin in
  `test/banner-guard.test.ts:84-86` together;
- states the bytes in its body.

A gate that falls is lowered by the same rule.

## 11. The bar this work must clear

On every UI PR:
- **Screenshots.** A matrix from a production build at 320, 360, 390, 768 and 1440, covering the night landing and
  the light pages. The script `.superpowers/night-hall/shots.mjs` replaces the stale `pr-123-shots.mjs`.
- **Review.** The premium-product-ui skill's three-lens review (spec, hardening, design). Each finding is
  adversarially verified, with at most 2 fix rounds.

First screen, measured against the order the hero keeps:

| Viewport | Must be in the first screen |
|---|---|
| 390 × 844 | The H1, the definition, the audience, the CTA row, the Weighbook's header, and row 2 with its counts, lamp and the strip of marks (`e2e/instrument.spec.ts:59-91`, `e2e/weighbook.spec.ts:37-52`, plus the new strip assertion). The live strip's scale is on the second screen, as today. |
| 1440 × 900 | The H1, both CTAs, the Weighbook's four rows with the strip of marks, and the live strip's Balance (`e2e/weighbook.spec.ts:70-84`, plus the new strip assertion). The wall is the first section after the hero. |

Accessibility, layout and motion:
- axe 0 serious on `/`, `#record`, `#try`, `/ledger`, `/ledger/<n>` and `/proof`, and at every impact on `/proof`
  (`e2e/proof.spec.ts:225-249`);
- the contrast pins of section 2.1;
- CLS 0 on `/`, `/ledger` and `/proof`;
- every finite animation ends by 2.2 s, and the wall's draw is unit-tested.

Gates and suites:
- Lighthouse mobile, run by hand on the production URL: Performance ≥ 90; Accessibility, Best Practices and SEO 100;
- `check:out` passes with its rules unchanged;
- weight as in section 10;
- the full web suite is green: vitest (4,537 plus new) and Playwright (750 plus new).

## 12. Delivery

Each PR is on its own branch and is self-merged after a green `summary`, in this order. Each one is green on its own.

| PR | Branch | Content | Target |
|---|---|---|---|
| 1 | `feat/sigil-engine` | `lib/sigil`, `components/ui/Sigil.tsx`, golden fixtures, `npm run sigil`, `/data/sigils.json`, the docs page with `SigilFigure` | Thu 3 Dec |
| 2 | `feat/night-hall-world` | night tokens, wrapper and remap, the exceptions, `HallArt`, `SigilWall` replacing OnTheRecord (with the featured line, reserved row, spec plate and film-promo move), contrast and colour pins | Fri 4-Sat 5 Dec |
| 2b | `feat/night-hall-living` | the living layer of section 6.1 on `HallArt` and the wall | Fri 4 Dec, right after PR 2 |
| 3 | `feat/night-hall-motion` | the first-screen strip in the Weighbook, the three beats, the glow crossfade, How it works' figure and lighting | Sun 6 Dec |
| 4 | `feat/night-hall-bands` | hall bands on `/ledger` and `/ledger/<n>`, timeline marks, the per-Decision OG mark | Mon 7 Dec |
| 5 | `feat/night-hall-brand` | the ringed mark, the `markSvg` tile parameter, `npm run brand` re-render, og.png, X avatar and banner, plugin icons, READMEs, the lexicon amendment | Mon 7-Tue 8 Dec |
| 6 | `feat/night-hall-try` | weigh one yourself in `#try` | Tue 8 Dec |

Freeze is Thu 10 Dec.

If time runs short, cut in this order:
1. PR 6.
2. The `/ledger` timeline marks in PR 4.
3. How it works' figure in PR 3.

The night landing, the wall, the living layer, the first-screen strip and the brand are never cut.

The submission pack (`.superpowers/submission/`) and the posted film are not changed by this work. The film shows the
earlier look, and the landing's Film section keeps the posted cut.

## 13. Out of scope

- A dark theme for `/ask`, `/now`, `/gap-index`, the 404 or the docs.
- New fonts, accents, libraries, WebGL, sound, haptics or third-party requests; particles other than the record
  motes of section 6.1.
- Moving or resizing the hero's live Balance.
- Marks for Decisions newer than the record, on the landing.
- NFTs, mints or any transaction. Sigils are drawings of real Decisions, never assets.
- Re-cutting the film.
