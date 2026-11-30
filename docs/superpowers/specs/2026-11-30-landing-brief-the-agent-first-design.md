# Landing: brief the agent first

Date: 2026-11-30. Status: approved by the owner on 2026-11-30 (redesign "One balance", item H3, question Q7: "Phone
hero: 'Brief the agent →' first, the film second, the simulator a text link, and the ThumbBar pointing to /ask? YES").
It builds on [2026-11-23, the instrument](2026-11-23-maat-web-instrument-design.md),
[2026-11-27, "explain in 10 seconds"](2026-11-27-landing-explain-in-10-seconds-design.md) and
[2026-11-28, "a calmer first screen"](2026-11-28-landing-calmer-first-screen-design.md), and changes the points named
below. Everything else in them still holds: the H1, the definition, the audience line, the three steps, the live strip
and its reserve, the engine card and the ThumbBar's lamp.

## What the audit found

- At 390x844 the hero's first CTA, "Watch the film (1:40)", started at y 907, below the first screen. A phone visitor
  read what Maat is and never read how to start.
- The landing linked `/ask`, the only way for a visitor to brief Maat's agent on Base, from the nav alone.
- The second CTA and the phone ThumbBar both sent visitors to `#try`, the simulator of the default mandate, about twelve
  screens down. It runs in the browser; it is not the vault.

## Design

### 1. The hero's left column

The order, top to bottom, at every width (one DOM order, so the reading and tab order match what a visitor sees):

1. the H1;
2. the definition and the audience line;
3. the CTA row: **"Brief the agent →"** (`/ask`, solid) then **"Watch the film (1:40)"** (`#film`, outlined). 52 px and
   stacked on phones, 44 px in a row from `sm`, as before. The arrow is drawn, not read, so the link's name is "Brief
   the agent", `/ask`'s own H1;
4. the live strip;
5. the three steps, each still a link to How it works;
6. one row of two text links: **"Try to make it say no in the simulator ↓"** (`#try`) and "Run the tests in 5 minutes
   →". When they wrap, 24 px sits between the rows, so each keeps its whole 44 px tap area.

This changes 2026-11-27 section 1 (the steps under the audience line, both CTAs under the live line) and section 2 (the
film as the first CTA, the simulator as the second). The simulator's link now says it is the simulator: it is a
simulation of the default mandate, not the vault.

### 2. The ThumbBar

It links `/ask` with the label "Brief the agent" (2026-11-23 section 6.2 had "Try to make it say no", to `#try`). The
rest holds: it rises once both hero CTAs are above the screen, steps aside while `#try` or the footer is in view, so it
never covers the simulator or the footer's own CTAs (section 11 item 12), and shows below `md` only.

### 3. The footer band, "Watch it say no."

"Brief the agent →" (`/ask`) leads its CTAs, solid, on a row of its own; "Follow @maatonbase", "Watch the film" and
"Read the code ↗" follow on the next, outlined, so the band keeps one shape at every width (four centred pills in one
row wrapped 3-1 at 768, leaving "Read the code" alone). `/ask`'s own footer leaves the link out, and Follow leads there
as before.

### 4. The owner's switch

`content/ask-open.ts` is the owner's switch. While it keeps `/ask` closed the nav links neither `/ask` nor `/proof`, and
none of the above links `/ask` either: the hero's one CTA is the film, the ThumbBar links `#try` as "Try the simulator"
(`THUMB_TRY` in `content/hero.ts`, the hero's simulator link in words short enough for the bar), and the footer band
drops the link.

## The first screen

Measured on local production builds with the fake RPC of `web/e2e/fake-live-rpc.ts` on a weekend reading, bottom
edges in CSS px. "Before" is `main` at `9d0ad910`, with the Weighing (#147) and its review (#161) merged; "after" is
this change on top of it.

| | H1 | audience | CTA row | strip's Balance | live verdict line | steps |
| --- | --- | --- | --- | --- | --- | --- |
| 390x844, before | 276 | 451 | 1,112 | 644 | 804 | 555 |
| 390x844, after | 276 | 451 | 583 | 672 | 832 | 1,112 |
| 360x780, before | 276 | 451 | 1,112 | 644 | 804 | 555 |
| 360x780, after | 276 | 451 | 583 | 672 | 832 | 1,112 |
| 768x1024, before | 246 | 389 | 749 | 554 | 601 | 461 |
| 768x1024, after | 246 | 389 | 461 | 554 | 601 | 749 |
| 1440x900, before | 370 | 513 | 896 | 698 | 750 | 605 |
| 1440x900, after | 370 | 513 | 585 | 678 | 730 | 896 |

On a phone the steps leave the first screen; the CTA row, the Balance and its stamp take their place. At 360x780 the
live verdict line ends 52 px below the screen, so the fold test holds it at 390x844 only. At 768x1024 and 1440x900 the
steps stay in the first screen.

## Tests

- `web/e2e/instrument.spec.ts`: one joint fold test at 390x844 and 360x780 holds the H1, the definition, the audience
  line, the CTA row and the Weighing's Balance in the strip (#147, merged; the test fails if the strip draws none)
  inside the first screen; the CTA row above the strip and the steps right under it; every CTA and both text links
  whole 44 px tap targets. The ThumbBar test follows the `/ask` link.
- `web/e2e/live.spec.ts`: the no-shift test measures the steps, the row right under the strip, instead of the CTAs.
- `web/e2e/film.spec.ts` and `web/e2e/landing-mainnet.spec.ts`: the film is the second CTA, `/ask` the first.
- Unit tests: `test/instrument-hero.test.tsx` (the order, the arrows, the closed switch), `test/top.test.tsx`,
  `test/instrument-thumb-bar.test.tsx` (the link, and what the landing passes while `/ask` is closed),
  `test/footer.test.tsx` (the band on every page, on `/ask` and while closed) and `test/page.test.tsx`.

## Weight

`web/e2e/weight.spec.ts` caps the landing at 364,000 B gzipped, and the redesign gave this lane 150 B of it, for this
change and the film poster's (#155) together. On a local production build against `main` at `9d0ad910` this change
weighs +71 B (363,750 B to 363,821 B: HTML +60, JS +11); no CSS byte moved, since the markup reuses classes the landing
already ships. The pull request prints CI's own measurement.
