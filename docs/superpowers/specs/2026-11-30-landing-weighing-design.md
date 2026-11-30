# Landing: the Weighing

Date: 2026-11-30. Status: WOW plan item V1, built on `feat/landing-weighing`. It builds on
[2026-11-23, the instrument](2026-11-23-maat-web-instrument-design.md),
[2026-11-27, "explain in 10 seconds"](2026-11-27-landing-explain-in-10-seconds-design.md) and
[2026-11-28, "a calmer first screen"](2026-11-28-landing-calmer-first-screen-design.md), and changes the three points
named below. Everything else in them still holds.

## What a visitor sees

The landing's live window asks the deployed vault itself how it would answer one intent, and draws the answer on the
Balance, the scale the engine card already uses.

- The intent is the fork card's: **BUY NVDAc · $1** (`WEIGH_INTENT` in `web/lib/live/snapshot.ts`).
- Each reading of the page's one snapshot calls `MandateVault.previewIntent(Intent)` with `eth_call`, at the block of
  that reading's Multicall3 call and first at the endpoint that answered it. `previewIntent` is a `view` function: it
  records nothing and costs nothing.
- **First paint:** a level beam, nine unlit ticks, and "reading Base…" beside the intent. No verdict, in any word or in
  the beam, until the vault has answered.
- **When the answer lands:**
  - the ticks of the checks the intent passed light 01 to k, 160 ms apart;
  - the beam tips as the tick of the check that refused it lights;
  - the stamp prints the answer ("Refused · MARKET_CLOSED" or "Allowed · OK");
  - the plate under it reads `PREVIEW · eth_call at block N · not a Decision`. N is the eth_call's block on Basescan,
    a link with a 44 px target (redesign "One balance", H2).

  When the vault refuses for MARKET_CLOSED, a swatch in the refuse hatch says when the market opens next ("opens Mon
  09:30 ET"), from the repo's copy of the contract's calendar. Any other refusal is said in its plain words too
  (`REASON_LABEL`, as wherever a person reads one): "Refused · CONCENTRATION" with "Too much in one stock".
- **Weigh again** (it was "Read again") reads Base at the new head and shows the first frame until the new answer
  lands. A new answer with another reason replays the weighing; a new block with the same answer moves only the block
  number. While the read it asked for is in flight, the key says "Weighing…" and waits, at the width of "Weigh again".
- **If the vault does not answer** (the call fails, or its answer is not a Reason), the window keeps the market line
  and the caption says "the vault did not answer". It never guesses a verdict.
- **Under reduced motion** the final frame shows at once. The base style is that final frame (the engine's rule since
  2026-11-23, section 8), so the static HTML and reduced motion show the truth.

The market is shut for about 81% of the week, so most live weighings tip at check 04, Market session: "no session, no
trade". In a session an allowed preview lights all nine, but a session does not mean allowed. Since the reserve's 25%
caps (applied 2026-11-30, 00:36 UTC), a base-anvil fork of Base moved into Monday's session (10:00 ET, block
64,155,535) answered BUY NVDAc $1 with CONCENTRATION: checks 01 to 08 lit and the beam tipped at 09, while the line
under it said a buy would pass the market checks. Both are true: the line runs the market checks, and the vault runs
the others on a real trade. The caption's plain words ("Too much in one stock") keep the two from reading as a
contradiction. No copy says what happens in session beyond what that frame shows.

A preview is not a Decision: nothing is sent and nothing is logged. The plate says so in those words, and the window
never counts a preview anywhere a Decision is counted.

## Where each refusal meets the nine checks

The Balance needs one rule for every reason `previewIntent` can return: which check returns it, or, for a reason none
of the nine returns, how many of the nine the trade has passed when it comes. `REASON_AT` in `web/lib/live/weigh.ts`
holds the 19, and `web/test/live-weigh.test.ts` pins each.

| Reason | Where | Ticks lit |
| --- | --- | --- |
| `VAULT_PAUSED` | before check 1 | 0 |
| `TOKEN_NOT_ALLOWED` | check 1, Token allowed | 0 |
| `TOKEN_PAUSED` | check 2, Token not paused | 1 |
| `POLICY_BLOCKED` | check 3, Vault policy | 2 |
| `MARKET_CLOSED` | check 4, Market session | 3 |
| `FEED_STALE` | check 5, Feed freshness | 4 |
| `BAD_PRICE` | check 5 (the earlier of 5 and 7) | 4 |
| `MULTIPLIER_COOLDOWN` | check 6, Multiplier stable | 5 |
| `PREMIUM_TOO_HIGH` | check 7, DEX premium | 6 |
| `INSUFFICIENT_BALANCE` | the balance test between checks 7 and 8 | 7 |
| `SIZE_LIMIT` | check 8, Size limits | 7 |
| `CONCENTRATION` | check 9, Concentration | 8 |
| `SWAP_FAILED`, `TRANSFER_FAILED` | execution, after all nine | 9 |
| `ACTION_NOT_SUPPORTED`, `PAYEE_NOT_ALLOWED`, `CREDIT_FAILED`, `HEALTH_FACTOR_LOW`, `DERISK_WINDOW` | a payment or credit action, which runs none of the nine | 0 |

> Erratum, 1 Dec 2026: a payment or credit action does not run "none of the nine". It runs a list of its own, which
> shares some of the nine for every action but `REPAY`. These reasons light 0 ticks because the Balance draws a trade's
> path only. `web/lib/live/action-checks-table.ts` `ACTION_CHECKS` holds which of the nine each action shares, and
> `web/test/action-checks.test.ts` works it out again from `contracts/src`. The row above is kept as written.

The rules:
- A reason that two checks can return takes the earlier check. `BAD_PRICE` is check 5's when the feed cannot be read
  and check 7's when the pool's TWAP cannot, and the answer does not say which. Taking the earlier one means the
  Balance never lights a check the trade may not have reached.
- `INSUFFICIENT_BALANCE` sits between checks 7 and 8, where the simulator's spec places it.
- An action other than BUY or SELL runs none of the nine, so its ticks stay unlit whatever the vault answered.
  Erratum, 1 Dec 2026: the ticks stay unlit because they draw a trade's path, not because such an action runs none
  of the nine. Its own list shares some of them for every action but `REPAY`, as the erratum under the table says.

The beam tips at 140 + 160 × (ticks lit) ms: 620 ms at check 4, the moment the engine card's own intro tips at.

## Layout and the first screen

- **One CSS schedule.** The class `weighing` on the figure starts it: the ticks on the rows' cadence, the beam and pans
  at `--tip-at`, then the stamp after the beam's swing. A film capture can pause every animation and step its
  `currentTime`. The window remounts the figure only when the reason changes, so the schedule plays once per answer.
- **Placement.** The Weighing opens the window, the bezel keys follow it, and the line ("Right now, a buy would be:
  …") comes last, so neither the figure nor the keys move when a reading lands: the line grows down into the room the
  reserve leaves under it (redesign "One balance", H2: CLS 0).
  - Where the window is wide enough for the keys beside the Balance (from sm up to the hero's two columns at 62.5rem,
    and from xl), they sit under the caption, beside the figure.
  - Elsewhere they span the window under the Weighing. The read age has a row of its own there, one line tall even
    while nothing is read, so the keys are the same height in every state and the line starts at the same y. From
    62.5rem to 80rem the caption keeps 66 px, its tallest answer (four rows and the stamp's border, at 1000 px), so
    the keys under it do not move either.
  - Pause is the last key: Weigh again appears before it once a reading is shown, so Pause never moves.
  - The line and its keys always sit together (judge rehearsal m5), the keys right over the line.
- **Reserves.** `STRIP_RESERVE` comes from `e2e/instrument-states.spec.ts`, whose frames now also pin what the
  Weighing shows. The tallest frame is still the three-refusal one, at 398, 188, 292 and 190 px. With 8 px for the
  engines no test measures, the reserves are 408, 196, 300 and 198 px (they were 320, 160, 228 and 164).
- **The first screen at 1440x900.** It changes one point of 2026-11-28: from xl the hero's top padding is 24 px, not
  40, so both CTAs stay in the 1440x900 first screen. The left column keeps its `gap-5`.
- **The first screen at 390x844.** The Balance, its stamp and the line's verdict are all in it.

## The hero card weighs its latest Decision

The mainnet face's latest Decision gets the same Balance, in ink and static, beside its intent. Its ticks come from the
logged reason by the same rule: lit to the check that refused it, or all nine for an allowed trade, and none for a bill
or a credit action. Its sender label ("probe", "agent", "owner, by hand" or "brief-driven") stays in the when-line,
unchanged. The Balance is `aria-hidden`: the verdict plate under it says it in words.

Below sm the Decision's line spans the card, and the Balance sits under it, beside the gloss and the when-line. A
Balance beside the line there left it too little room: at 360 px "BUY GOOGLc · $1.00" broke after its "·". From sm the
Balance sits beside the line. `e2e/landing-weighing.spec.ts` holds the line to one line at 320, 360 and 1440 px.

## The fork panel renders on click

This changes one point of 2026-11-28 ("The hero's hidden fork replay must stay in the export").

- The "Before mainnet (fork test)" panel is an empty, labelled tabpanel until its tab is chosen.
- The engine loads from a chunk of its own, fetched when a pointer or focus reaches the tab.
- `lib/check-out.ts` now requires the empty fork tabpanel, the mainnet tabpanel with the vault card, and the
  Weighing's first frame. It also refuses any preview baked into the HTML.

## Weight

`e2e/weight.spec.ts` caps the landing at 364,000 B gzipped. The JS (185,000) and CSS (18,000) budgets do not move.

- **The cut.** Hour 1 measured rendering the fork panel on click, alone, on a real build of `main`. It saves 943 B of
  HTML and 1,375 B of linked script, and the engine moves to a chunk the landing does not link.
- **Before:** `main` at `167bcd2` weighs 363,146 B on CI (html 31,137, js 178,482, css 12,741, fonts 140,786).
- **After:** this branch weighs 363,597 B in a local build (html 30,588, js 179,108, css 13,115, fonts 140,786). That
  is +451 B, 403 B inside the total, so the cap does not rise.
- **On CI:** the merge, `main` at `1d40fe9`, weighs 363,604 B (html 30,595, js 179,108, css 13,115, fonts 140,786),
  456 B over `main` just before it (`a60d345`, 363,148 B) and 396 B inside the total.

## Tests

- `web/test/live-weigh.test.ts` covers:
  - all 19 reasons on the nine checks, and the rules for the rest;
  - the marks and the tip time;
  - the next-open words.
- `web/test/live-snapshot.test.ts` covers:
  - `previewIntent`'s calldata, checked against viem's encoder;
  - the Reason decoder;
  - the call at the multicall's block and endpoint;
  - a vault that does not answer.
- `web/test/live-weighing.test.tsx` covers:
  - the first frame, with no verdict, while reading, refreshing or failed;
  - a refusal and an allowed intent;
  - the exact plate;
  - stale and behind;
  - the replay rule;
  - the Balance's tones.
- `web/e2e/landing-weighing.spec.ts` covers:
  - 390x844: the Balance and its stamp in the first screen, and no verdict before the vault answers;
  - the reduced-motion final frame;
  - the schedule with motion;
  - Weigh again at a new head;
  - no layout shift while the first reading lands, with motion, at 360, 390, 768, 1024 and 1440 px;
  - the plate's Basescan link and its 44 px target;
  - the in-session CONCENTRATION frame, in plain words, beside a line that says the market checks pass;
  - the card's latest Decision on one line at 320, 360 and 1440 px;
  - axe at 390 and 1440.
- Specs changed by this design:
  - the states spec pins the Weighing in every frame;
  - the instrument spec counts one status region until the fork panel opens;
  - the card's tests point at the verdict plate past the Balance's svg;
  - the smoke spec waits for the lazy fork panel.
