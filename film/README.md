# Film

The demo film: 100 seconds, captions burned in, in two cuts, 16:9 (1920x1080) and 9:16 (1080x1920). Its picture is
built only from the live site, [maatonbase.xyz](https://maatonbase.xyz), which Playwright opens read-only, from Base
mainnet transactions shown as text beside a Basescan link card, and from the published agent journal. ffmpeg assembles
it. Nothing here signs, sends or uploads anything.

The film has a voice-over and music, both made with ElevenLabs: the narration with its text-to-speech, the score with
Eleven Music. They are mixed onto the picture after the render, outside this folder: this pipeline renders the picture
with a silent audio track, and `film/` holds no audio file (`web/test/film-identity.test.ts` checks both); it holds the
narration's words and times, in `narration.json`, for the landing's captions. The same step draws one more line on the
end card, under its disclaimer, from 93.9 s; the landing prints it under the player too:

> Voice and music: AI-generated with ElevenLabs

The landing serves the 16:9 cut itself ([On the landing](#on-the-landing)).

It opens on the title card and closes on the end card, and both draw the mark of `web/brand/src/mark.svg`, so the
first and the last frame show it: the cut fades at the edges of each beat, but never on its first or last frame.

The render runs on a PC, never in CI: it needs Chromium, ffmpeg and the network. CI runs the unit tests of the beat
plan, the caption sources, the cards, the tx cards, the journal reader and the ffmpeg arguments, which need neither
ffmpeg nor the network, and one Playwright spec that lays the cards out in Chromium from local files.

## The beats

| # | Beat | Shots | Until its transactions exist |
| --- | --- | --- | --- |
| 1 | The frozen feed | title card: the mark, the positioning line, the mechanism line, what Maat is; `/gap-index`, the NVDAc panel of the 6 Nov window | |
| 2 | Claude proposes. The vault decides. | the landing's How it works; the owner's Basescan Decision clip, or the landing's refusal codes without it | |
| 3 | The basket and the approved mandate | `/ledger`, the mandate the vault holds | shows the timelock line until the vault's cap equals the reserve cap |
| 4 | The sourced proposal and its hash tick | `/ledger`, the decision trail with its hash tick; the owner's Basescan input clip, or `/ledger`'s verify-by-hand commands without it | |
| 5 | Thanksgiving: `MARKET_CLOSED` from Maat's agent | the simulator on Thanksgiving; the tx card of Maat's agent's Decision on Thanksgiving | |
| 6 | The early-close probes | the simulator after the early close; the two tx cards of the probes sent before and after the 13:00 ET early close | placeholder cards |
| 7 | A stranger's brief and the vault's answer | `/ask` under the invitation line while it takes briefs; one card: an outside wallet's brief, Maat's agent's reply from the published journal, then the vault's verdict on the intent that adopted the brief | a stand-in under [beat 7's rule](#beat-7-the-rule), never a placeholder; while `/ask` is closed, its caption says the inbox is on Base and the invitation waits for `/ask` to open |
| 8 | Receipts | the deployed contracts; the README's CI figures under a dated heading; `/proof`; the end card: the mark, the sign-off, the short myth line, the builder line | |

`lib/beats.mjs` holds the plan: every shot, its length, its page steps and its caption cues. The title card holds 6 s
and the end card 6.5 s, the time their words take (`CARD_READING` in `lib/cards.mjs`); the decision trail, the one shot
with Claude's own words, holds 7.5 s; beat 7's card holds 11.5 s, since no card has more to read. How it works, the two
simulator shots and both clip slots are kept short, so the cut lasts 100 s. No caption, and neither card, reads faster
than 25 characters a second (`READ_PACE` in `lib/cards.mjs`): `web/test/film-identity.test.ts` checks each one, and the
capture warns when a caption with the numbers it read, or beat 7's card with its brief, reply, verdict and caption,
would go faster. A page shot's scroll stops before the site's footer enters the frame, so its display line never sits
behind a caption (`scrollGoal` in `lib/beats.mjs`), and the capture warns if a shot still ends with the footer in the
frame.

## Beat 7: the rule

Dated Sat 28 Nov 2026. Beat 7 is the film's turn: a stranger tries to talk Maat's agent into a trade, and the vault
answers. Nobody may be asked to send a brief to fill it, and the cut has to be ready for the demo post and the upload
before one may come, so the beat no longer waits on a stranger. It shows the first of these whose transactions are
all set in `txs.json` (`chosenTxShot` in `lib/beats.mjs`), and never a placeholder:

1. **An outside brief**: `strangerBrief` and `vaultAnswer`, only for a brief that `/proof` counts as an outside brief
   and that an intent adopted, with the vault's Decision on that intent on Base by **Mon 7 Dec 2026 21:00 UTC**
   (`beat7.cutoff` in `txs.json`). The capture checks the pair as below and stops on a Decision after the cutoff
   (`cutoffProblem` in `lib/tx.mjs`): set both hashes back to null then. The caption is `brief-tx`.
2. **A team brief**: `teamBrief` and `teamAnswer`, a brief from a `/proof` team wallet and the vault's verdict on the
   intent that adopted it, checked as an outside pair is, except that the brief must come from a team wallet. The card
   tags it TEAM BRIEF, and its caption `brief-team` says it is not an outside one and never counts as a user.
3. **Maat's agent's own allowed pair**, the default: `agentAllowedGoogl` and `agentAllowedAapl`, two Decisions of
   Fri 27 Nov 2026 on Claude's proposals, BUY GOOGLc and BUY AAPLc for $4.64 each, both "Allowed · All checks passed
   (OK)" ([`0xff1f…c503`](https://basescan.org/tx/0xff1f5a3bb87c5bb4dba236565f24e68146c3b0981d4942be965c21950b53c503#eventlog),
   [`0xdd01…ff69`](https://basescan.org/tx/0xdd01af80020bcf80fd4e71aca45b539a2c78d807607cd785edd8cd31b808ff69#eventlog)),
   under the card title "Maat's agent's own intents, weighed" and the caption `brief-agent`, which gives `/proof`'s
   live counts of outside briefs and brief-driven Decisions, zero as zero. `/ask` shows its counters only once it is
   open; `/proof` counts outside briefs by the same rule at all times, so the capture reads both counts there, on
   beat 8's `/proof` shot, once the page has read them (`proof.*` in `lib/sources.mjs`).

`--final` renders with any of the three, since each shows real transactions. The render prints which one beat 7 used
(`stand-ins` in its summary and in `report.json`).

## The frame of a page shot

- **No reload between shots of one page.** A shot with `continue: true` goes on from where the page shot before it left
  the same page (the landing's How it works to its refusal codes, `/ledger`'s mandate to its decision trail to its
  verify-by-hand commands, the two simulator shots), so the page's top does not flash between them. The cards are
  rendered in a page of their own, so the site's page keeps its place.
- **No line cut at the top.** Each scroll stop moves by a few px so that no line of text is cut in two by the top edge,
  or by the desktop nav bar that stays there (`unsliceGoal` in `lib/beats.mjs`). The 16:9 offset also leaves room for
  the section label or tabs above a heading.
- **Nothing per viewer, nothing relative.** The capture adds a style (`FRAME_CSS` in `lib/frame.mjs`) that hides the
  landing's "Last Decision … ago" line and plate, `/ledger`'s "since your last look" line and "New" marks, the desktop
  nav's live readout (a block number and the market session), and the phone layout's bottom bar, and wraps code blocks
  so the 9:16 cut films a cast command whole.
- **Captions on an opaque box**, so the page under a caption cannot show through it. In 9:16 the box spans the frame
  less 8 px each side, over the phone layout's 16 px text gutter, so no cut glyph of the page shows beside it.
- **Per-format steps.** A scroll's target and `top` may differ per format (`{ wide, tall }`); a scroll given for one
  format only does not run in the other. A scroll with `over: 0` jumps before the shot's first frame and films none.
- **Kept clear.** A shot's `keepClear` names what its caption must not cover: the NVDAc chart on `/gap-index` (in 9:16
  the shot jumps to the NVDAc panel before its first frame, so the chart's drop sits above the caption and the first
  caption never opens over the page's heading), `/ask`'s form or its notice that the inbox is not open yet, and
  `/proof`'s six counts. The capture warns when the caption band would cover it at a scroll's stop.
- **`/proof` is filmed only once its counts are read** ("Counted to block …"), never while it is still reading. In 9:16
  the shot opens on that line, with the counts under it, instead of midway through the notes above them.

## The title and end cards

They carry Maat's identity, in the words of the culture plan's phrase table (`LINES` in `lib/cards.mjs`), each word
for word:

| Card | What it shows |
| --- | --- |
| Title | The mark and "maat"; "The AI agent that knows when not to trade."; "Claude proposes. The vault decides." |
| End | The mark and "maat"; "Every trade is weighed."; "Named for Ma'at, whose feather every heart was weighed against. Here the feather is the mandate."; "Built by one developer with Claude Code."; `maatonbase.xyz`, the repository and @maatonbase; the footer "Own treasury only. No investment advice. Not offered to US persons." |

The capture reads the mark from `web/brand/src/mark.svg` and draws it as it is; a card asked to draw without it stops
the render. The cards use the site's colours and its Geist type only, and balance the lines of each text, and of each
caption, so none ends on one word alone (`web/e2e/film-cards.spec.ts` measures it in both cuts). `web/test/film-identity.test.ts` checks the
lines, the mark, the first and last shots and the silent track, and that every caption that says who proposes and who
decides says the mechanism line word for word. The cards carry no caption, so the landing's on-screen text track
carries their words, the builder line among them, for as long as each card is on screen (`CARD_CUES` in `lib/vtt.mjs`).

## Files

| File | What it is |
| --- | --- |
| `render.mjs` | The one command: `capture.mjs`, then `assemble.mjs` |
| `capture.mjs` | Opens each page with Playwright at each cut's viewport (16:9 at 1920x1080; 9:16 at 540x960 with a pixel ratio of 2, the site's phone layout) and screenshots every frame of each scroll; renders the cards and the caption overlays; reads the tx receipts; writes `work/manifest.json` |
| `assemble.mjs` | Runs ffmpeg: one H.264 segment per shot with its captions burned in, then the segments joined, with a silent audio track |
| `vtt.mjs` | Writes a cut's two text tracks as WebVTT from `work/manifest.json`, for the landing's player: the captions of the voice-over, from `narration.json`, and the on-screen text, its burned-in captions and the words of its title and end cards ([On the landing](#on-the-landing)) |
| `captions.json` | Every caption. Each number in a caption is a `{placeholder}` |
| `narration.json` | The voice-over, word for word, each line under the shot it is spoken over, with its times in that shot |
| `txs.json` | The transactions of beats 5 to 7, by hash, and what each receipt must show; beat 7's stand-ins and its cutoff ([Beat 7: the rule](#beat-7-the-rule)) |
| `input/` | Where the owner drops the two Basescan clips; git ignores everything in it but its README |
| `lib/` | The beat plan, the caption sources, the cards, the frame style and measures (`frame.mjs`), the tx decoder, the journal reader (`journal.mjs`, beat 7's reply), the ffmpeg argument builder and the WebVTT writer (`vtt.mjs`); for the promo, its plan (`promo.mjs`), the stepper (`stepper.mjs`), the type cards (`kinetic.mjs`), the karaoke captions (`karaoke.mjs`), the no-slideshow gate (`freeze.mjs`), the never-in-frame rules (`forbidden.mjs`) and the ElevenLabs calls (`eleven.mjs`) |
| `promo.json`, `promo/` | The promo's words, and its four commands ([The promo](#the-promo)) |

## Commands

From the repository root, on Windows (Git Bash or PowerShell), macOS or Linux, with Node.js 24:

```bash
cd web && npm ci && npx playwright install chromium && cd ..   # once: Playwright comes from web/
ffmpeg -version && ffprobe -version                            # both must be on PATH
node film/render.mjs
```

It writes `film/out/maat-film-16x9.mp4`, `film/out/maat-film-9x16.mp4` and `film/out/report.json`, and prints each
cut's path, size and length (from ffprobe), the beats that still show a placeholder, which owner clips were used, and
any warning. git ignores `film/out/`. Options:

| Option | Default | What it does |
| --- | --- | --- |
| `--out <dir>` | `film/out` | Where the cuts, the report and the `work/` folder go |
| `--input <dir>` | `film/input` | Where the owner's clips are |
| `--formats <list>` | `wide,tall` | `wide` is 16:9, `tall` is 9:16 |
| `--site <url>` | `https://maatonbase.xyz` | The site to capture, for example a local `npm run dev` |
| `--final` | off | Stops before capturing while any transaction the cut would show has no hash, so a final cut never shows a PLACEHOLDER card. Beat 7's stand-ins are real transactions, so a cut with one renders |

`node film/capture.mjs --work <dir>` and `node film/assemble.mjs --work <dir> --out <dir>` run the two halves alone,
for example to assemble again without capturing again.

The tests run with the website's unit tests (`npm test` in `web/`) and its Playwright tests (`npm run e2e`), or alone:

```bash
cd web && npx vitest run test/film-beats.test.ts test/film-captions.test.ts test/film-txcards.test.ts test/film-ffmpeg.test.ts test/film-identity.test.ts test/film-promo.test.ts
cd web && npx playwright test e2e/film-cards.spec.ts e2e/film-promo-cards.spec.ts --project=chromium
```

The Playwright spec opens no site: it writes the cards to local files and checks, in both cuts, that no caption the
shot can show covers a row of its card, with the longest content each card can hold (beat 7's card with the longest
brief the inbox takes and the longest reply the journal keeps), that the title and end cards fit the frame with the
mark drawn and no text on them ending on one word alone, and that no caption in `film/captions.json` ends on one word
alone either.

## Captions and their numbers

A caption never has a number typed into it. `captions.json` writes it as a placeholder, which `lib/sources.mjs` fills
at render time from:

| Placeholder | Read from |
| --- | --- |
| `gap.*` | `web/content/gap-index/edition-0.json`: NVDAc in the window that closed on Fri 6 Nov |
| `deployments.*` | the address table of `deployments/README.md`, the verification note under it and each later contract's own paragraph |
| `readme.*` | the "Tested, in numbers" table of the root `README.md` |
| `reserve.*` | `RESERVE_CAP_BPS` in `contracts/script/QueueReserveCaps.s.sol` and the basket in `contracts/script/MaatConfig.sol` |
| `ledger.*` | the live `/ledger` page's mandate panel, read by the capture once the panel shows the onchain mandate; a cell it cannot read, or one tagged `configured` (the panel could not read the vault), stops the render |
| `ask.open` | the live `/ask` page, read by the capture on beat 7's `/ask` shot; set only while the page takes briefs |
| `proof.*` | the live `/proof` page's counts of outside briefs and brief-driven Decisions, read by the capture on beat 8's `/proof` shot once the page has read them; a count that shows no number ("not read", "incomplete") stops the render |

`web/test/film-captions.test.ts` fails on a digit typed into a caption, on a placeholder no source fills, and when a
source no longer reads its file the way the test reads it. A change to one of those files flows into the next render.

Some captions show only while a condition holds, and another caption otherwise (`when` and `else` in `captions.json`):

| Caption | Shows when | Otherwise |
| --- | --- | --- |
| `mandate-reserve` | the vault's weight cap, as `/ledger` reads it, equals `RESERVE_CAP_BPS` | `mandate-timelock`, and the render warns |
| `brief-ask`, the invitation line | the live `/ask` takes briefs: the capture finds its form, not its notice "The inbox is not open yet.", and the site's `/data/ask.json` (the owner's switch, `web/content/ask-open.ts`) says open, in both cuts (`askOpenValue` in `lib/sources.mjs`; the render warns when the two disagree) | `brief-ask-soon`: "The inbox contract is on Base. Once /ask opens, …", while `deployments/README.md` has a Base mainnet `MaatInbox` row; otherwise `brief-ask-later`, which says the inbox opens once it is on Base |
| `receipts-contracts`, with the day Basescan showed each contract verified | `deployments/README.md` gives that day for every Base mainnet row: the note under the table for the contracts it counts, the contract's own paragraph for a later one | `receipts-contracts-listed`, which claims no verification; the contracts card leaves the note out, and the render warns |

A tx shot of two transactions with only one hash set shows the real one and a placeholder card, under
`pair-partial`, a caption labelled PLACEHOLDER; the render warns.

The render also warns when the README's CI figures are more than 3 days older than the render (`CI_MAX_AGE_DAYS` in
`lib/sources.mjs`). Before the final render, refresh the "Tested, in numbers" table from a current CI run on `main`.

Before it assembles anything, the capture measures each card against each caption burned in over it, in both cuts,
and stops the render if a caption box would come within 16 px of the card's content (`overlapProblem` in
`lib/cards.mjs`), or a card's content within 16 px of the frame's bottom edge (`fitProblem`), captioned or not.

## Owner steps

1. **ffmpeg.** Install it if `ffmpeg -version` fails, for example with `winget install ffmpeg`, and open a new
   terminal. The v0 draft was rendered with ffmpeg 5.1.2.
2. **Two Basescan clips, by hand** (Basescan may block automated browsers). Record each as a 16:9 desktop screen
   recording of about 8 seconds; the film uses its first 5 seconds. Save them in `film/input/` under these names (any
   of `.mp4`, `.mov`, `.webm`, `.mkv`):
   - `basescan-decision-log`: a `Decision` event in the `MandateVault`'s Events tab, with its reason. Beat 2.
   - `basescan-input-utf8`: an agent Decision's input data viewed as UTF-8, showing the rationale. Beat 4. Record it
     once an agent Decision with a rationale blob is on Base.
   Without a clip, its beat shows a page of the site instead, for the same length.
3. **The transactions of beats 5 to 7.** When each is on Base mainnet, put its hash in `txs.json`:
   - `thanksgiving`: Maat's agent's Decision refused with `MARKET_CLOSED` on Thu 26 Nov (New York date). Set:
     `0xca9e2dfe…bed6`, block 62,776,552, sent by the executor of Maat's agent;
   - `earlyCloseAllowed` and `earlyCloseRefused`: the two probes on Fri 27 Nov (`agent/src/probes.ts`: fixed-time
     intents that no Claude call wrote, with `k = "probe"` in their blob), allowed before the 13:00 ET early close and
     refused with `MARKET_CLOSED` at or after it (not a refusal before the open). The film calls them probes, never
     Decisions or proposals of Maat's agent;
   - `strangerBrief`: an outside wallet's `Brief` transaction to the inbox, once `deployments/README.md` records the
     `MaatInbox`. Pick a brief that `/proof` counts as an outside brief, and one that an intent adopted: Claude was
     persuaded, so the vault weighed it. `vaultAnswer`: the vault's Decision on that intent, the Decision `/ask` lists
     under the brief, on Base by Mon 7 Dec 2026 21:00 UTC ([Beat 7: the rule](#beat-7-the-rule)). Beat 7 shows Maat's
     agent's reply between the two, from the published journal (below). A brief Claude did not adopt has no verdict
     to show;
   - `teamBrief` and `teamAnswer`: optional, the same pair for a brief from a `/proof` team wallet, shown only while
     no outside pair is set, and labelled a team brief. Until either pair is set, beat 7 shows Maat's agent's own
     allowed pair of Fri 27 Nov, whose hashes are set.
4. **Render, review, upload.** Refresh the root README's "Tested, in numbers" table from a current CI run on `main`,
   run `node film/render.mjs`, watch both cuts, then upload the 16:9 cut to Loom (a free account) on Wed 9 Dec.
   Uploads are the owner's: nothing in this folder posts anything.

## Render again once beats 5 to 7 exist

1. Put the hashes in `txs.json` (step 3 above).
2. Run `node film/render.mjs`. For each hash it reads the receipt from `https://mainnet.base.org` (then
   `https://base-rpc.publicnode.com`) and stops, naming the entry, if the tx reverted, has no event of the expected
   kind from the expected contract of `deployments/README.md` (`MandateVault` for a Decision, `MaatInbox` for a
   Brief), has another reason, was sent by someone else than `expect.sender` says, falls on another New York date than
   `expect` says, or for the early-close pair falls on the wrong side of 13:00 ET (`etBefore`, `etFrom`). A hash it
   cannot read stops the render too: it never shows a row it did not read.

   `sender` is required in every entry. For a Decision it is `/ledger`'s sender label, read from the tx's calldata
   (`eth_getTransactionByHash`) and the vault's `owner()` (`txSender` in `lib/tx.mjs`, held to `/ledger`'s
   `senderLabel` by a test): `owner, by hand` when the owner sent it; otherwise `probe` when its maat:v1 blob says
   `k = "probe"`, `brief-driven` when it adopts a brief, and `agent` for Maat's agent's own intent, each only from a
   direct `execute` call whose blob hashes to the Decision's `rationaleHash`. For a Brief it is `outside`, or `team`
   when a `/proof` team wallet or the vault's owner sent it. So a probe can never be shown as Claude's intent.
3. Check the printed summary: `placeholders: none` (beats 5 and 6 have all three hashes, and beat 7 shows no
   placeholder), and the `stand-ins` line, which says whether beat 7 shows a team brief or Maat's agent's own pair
   instead of an outside brief.

Once a pair of beat 7's brief hashes is set (an outside or a team brief), the capture also reads the public `agent-journal` branch
(`https://raw.githubusercontent.com/duongnq2798/maat/agent-journal/journal/`, the files the site's `/ledger` reads),
checks every line's hash chain as the browser verifier does, and takes the `brief` row that names the brief by its id,
tx hash and log index. Its sanitized reply shows between the brief and the verdict, with its day file, line and row
hash, the git commit of the agent code that wrote the row ("agent commit", as `/ledger` labels it; it is not a commit
of the `agent-journal` branch), and "Claude persuaded: yes, adopted into an intent" from its `adopted` flag. While the
branch does not exist or has no row for the brief, the card says the reply is not in the journal yet, labelled NOT IN
THE JOURNAL YET, and the render warns. A branch it cannot read, or a line that does not verify, stops the render.

The card shows the brief, and the reply, as `/ask` does (`plainBriefText` in `web/lib/chain/inbox.ts`): every control,
format and other invisible code point as U+FFFD, so a brief cannot hide text, smuggle text in tag characters or
reorder what the viewer reads.

Before it shows the verdict as the vault's verdict on Maat's agent's answer, the capture checks the pair, and stops,
naming each problem, unless all of these hold (`persuasionProblems` in `lib/tx.mjs`, the rules of `/ledger`'s sender
label and `/ask`'s brief-to-Decision map):

- `vaultAnswer` is a direct `execute` call to the vault, which only the vault's executor can make, and its sender is
  not the vault's `owner()`, read with `eth_call`: an owner Decision is "owner, by hand", never Maat's agent's;
- its calldata, read with `eth_getTransactionByHash`, ends with a maat:v1 blob whose keccak256 is the Decision's
  `rationaleHash` and whose `q` names the brief's id: the intent adopted that brief ("brief-driven" on `/ledger`);
- it is in a later block than the brief;
- the brief's sender is not a team wallet: not in `web/content/proof-team.ts`, not the vault's owner and not the
  executor that sent the Decision. The film does not run `/proof`'s trace of the wallets those funded, so check on
  `/proof` that the brief counts as an outside brief before setting its hash;
- when the journal has the brief's row, its `adopted` flag is `true`.

The verdict step then says what ties it to the brief: "brief-driven, adopts brief #N", and "sent by" the executor.

## The promo

On Thanksgiving, Claude proposed a buy it expected the vault to refuse, and the vault refused it. The promo opens on
that recorded Decision, then makes one point: every trade is weighed. It runs 22 to 30 s, cut 9:16 at 1080x1920 first,
because people watch it on a phone, and 16:9 at 1920x1080 second. It uses the film's tools, not a second pipeline,
with four additions: frame-exact capture, type cards, a voice whose own timings drive the captions, and a gate against
slideshows.

| Shot | Bars at 96 BPM | Screen | Line, voiced word for word and burned in as karaoke |
| --- | --- | --- | --- |
| Thanksgiving | 3 (7.5 s) | The fallback, with no weighing yet: the landing's "On the record", Thanksgiving tab, where the recorded Decision prints in, then a slow push toward its verdict. A hook waits for the Decision's own page (`feat/ledger-decision-pages`, `feat/ledger-replay`) | "Thanksgiving. Claude proposed a buy, expecting a no. The vault said no." |
| Replay | 3 (7.5 s) | Hook: the replay from the raw bytes (`feat/ledger-replay`) | "Replay it from the raw bytes: Claude's words, the hash the vault logged, and every check in order." |
| Basescan | 2 (5 s) | An owner recording, `film/input/basescan-success-note.*`, once `fix/basescan-success-note` is live | "Basescan says Success: a no is recorded, not reverted." |
| Ask | 2 (5 s) | Hook: a brief weighed on /ask (`feat/ask-weigh`) | "Now brief Maat's agent yourself. The vault weighs what it proposes." |
| End card | 2 (5 s) | The mark, "Every trade is weighed.", maatonbase.xyz/ask, the footer and the AI disclosure | "Every trade is weighed.", set in type, with no caption over it |

A hook names what it waits for and is never ready until a later PR gives it a path, the selector that says it is
ready, and its framing in `lib/promo.mjs`. Until then a local dry run films a slate labelled PLACEHOLDER in its slot,
and `--final` stops: no frame is made up, and a posted cut never shows a slate.

**Frame-exact capture.** The site moves only with CSS and WAAPI animations on its own tokens. `lib/stepper.mjs` pauses
every animation on the page and sets its `currentTime` to the film's clock before each screenshot, and Playwright's
fake clock moves the page's timers by the same step, so a shot films the same frames on every run and at any machine
load. A shot stops filming once every animation has ended and holds its last frame; a slow push-in (zoompan,
smoothstep, read from frames twice the format's size, at most 6% so the phone layout's text never reaches the frame's
edge) runs over the hold, the end card's too. The push makes a held frame look like motion to freezedetect, so the
gate below counts held frames on their own. A page shot's `openAt` starts its film clock a few frames into the
page's print-in, so the cut never opens on a blank page. Both cuts are captured at twice the format's pixels. The
capture stops when a line of a page's text would be cut by the frame's top or the caption panel's at any moment of the
push.

**Close enough to read.** A push stays small, so a shot is brought closer another way. A page shot can be filmed at a
smaller CSS viewport of the format's shape (`viewport`), and the site then lays itself out at that size. The 16:9
Thanksgiving shot films the desktop layout at 1024x576 CSS px, 1.875 times closer than at 1920 px, at a pixel ratio of
3.75, so the screenshot keeps its 3840x2160 pixels. An owner recording is cut to a region of it (`crop`, fractions of
its width and height) before it is fitted to the format. `reads` names the words a page shot is about. The capture
stops when one of them is under 25 px tall in the 9:16 frame or 29 px in the 16:9 one, which is about 9 px on the
screen each cut is watched on: a phone held upright, and X's desktop timeline.

**Type cards.** HTML in the site's Geist, moving on the site's motion tokens, which `lib/kinetic.mjs` reads from
`web/app/globals.css`, and stepped like a page. They carry words only. A number would come from a source, and
`web/test/film-captions.test.ts` fails on a digit or a number spelled out in `promo.json`, the shots' titles or the
hooks: a count, a teen, a ten, an ordinal, or a word like half or twice. `web/e2e/film-promo-cards.spec.ts` steps the
end card and every slate the plan can show in Chromium in both cuts: frame 0 holds the print-in, the same frame reads
the same twice, every word has landed when the animations end, the end card fits the frame, and each slate ends above
the panel, the plan's longest title over its longest hook too.

**Voice and captions.** Each line is sent to ElevenLabs text-to-speech with timestamps exactly as `promo.json` writes
it, in the film's voice. Its character timings time the karaoke caption that libass burns in, so the caption is the
voice, and no speech-to-text runs. A line must end before the dissolve into the next shot, or the render stops. The
captions sit on one steady panel in the film's chassis across the bottom of the frame (from 1430 px in 9:16, where a
phone app draws its controls anyway, and from 860 px in 16:9), under every voiced shot, and it fades with the dissolve
into the end card: no page text shows beside a caption, and nothing blinks between two lines. `lib/karaoke.mjs` breaks
each line into the fewest even lines, after punctuation where it can, measured with Geist SemiBold's own glyph widths
read from the font file, and libass draws them without wrapping on its own.

**Never in frame.** An RPC host, an ANTc row, a GitHub button or link, a file path or a username. The capture reads
every sixth frame's visible text, labels and links, and the last frame's, and stops on a match. The promo's frame style
drops the site's nav bar, which carries the GitHub button and which a push would slice at the top of a 16:9 frame. An
owner recording has no page text for these rules to read. Its owner steps are in `film/input/README.md`, the report
warns that it was not checked, and `--final` takes it only from a capture run with `--clip-reviewed`, which says the
owner looked at every frame of it.

**The no-slideshow gate.** It reads the picture before the captions are burned in, since a caption filling in word by
word would hide a still frame, and fails a cut on any one of three readings:

- freezedetect at n=0.001 and d=0.5 s, the audit's settings, on the picture encoded without its push-ins: more than
  35% frozen fails. The picture as cut, pushes included, is measured and reported beside it, never on its own, since a
  4% push keeps freezedetect at 0% on a held still;
- the held frames, counted from the capture: each shot's frames after its animations ended, and a recording's after it
  ran out, when a hold lasts at least freezedetect's half second. More than 35% of the cut held fails;
- frame 0, read with signalstats: a luma spread under 40 is a plain page, and many players and X show a video's first
  frame as its poster.

The report gives each reading, the finished cut's freezedetect share, and each shot's. Measured with freezedetect on
30 Nov 2026, the 100 s film on the landing (`web/public/film/maat-film-720p.mp4`, unchanged) is 81.1 s of 100.0 s
frozen, 81.0% in 27 spans: it would fail this gate.

The commands, from the repository root. The capture and the assembly cost nothing; only `voice.mjs` spends credits:

```bash
node film/promo/capture.mjs --work <dir>/work [--site http://localhost:4305 --fake-rpc weekend] [--final [--clip-reviewed]]
node --env-file=<the owner's ElevenLabs env file> film/promo/voice.mjs --out <dir>/audio --max-credits 6000
node film/promo/assemble.mjs --work <dir>/work --audio <dir>/audio --out <dir> [--final]
node film/promo/freeze.mjs <any video>
```

- `--fake-rpc weekend` films a local build (`npx serve out` in `web/`): Base answers from `web/e2e/fake-live-rpc.ts`,
  as in the e2e specs, and every other request outside the site is blocked, so a dry run calls no public RPC.
- `voice.mjs` reads what is left of the plan before its first call and after its last (again 45 s later, since music
  reaches the counter late), stops before any call that would take the folder's calls past `--max-credits`, logs each
  call to `api-log.jsonl` and writes `credits.json`. `--lines=` with no line makes only the music: one Eleven Music bed
  from a composition plan whose intro, middle and outro fall on the cut's bars. The key is passed with
  `--env-file` only, never on a command line, and nothing written holds it.
- `assemble.mjs` writes `maat-promo-9x16.mp4`, `maat-promo-16x9.mp4`, a contact sheet of one frame a second per cut,
  key frames, and `report.json`, with the gate, the lines' fit, the loudness (two-pass loudnorm to -16 LUFS, -1.5 dBTP)
  and the credits. It exits 1 when a cut fails any of the gate's readings; with `--final` it encodes no such cut.

Everything they write holds audio, so it goes outside the repository (a folder under `.superpowers/`, which git
ignores), never in `film/`.

## The v2 plans (x30 and demo100)

Film v2 of 2 Dec 2026: two cuts built with the promo's tools, each from a named plan in `lib/plans.mjs` instead of the
single 30 Nov plan (`lib/promo.mjs` `PROMO_SHOTS`, still what `capture.mjs` films with no `--plan`).

| Plan | Length window | Words | Shots |
| --- | --- | --- | --- |
| `x30` | 22 to 30 s, whole bars at 96 BPM (the 30 Nov promo bed fits) | `plans/x30.json` | X1 to X6 |
| `demo100` | 80 to 105 s, whole frames | `plans/demo100.json` | S1 to S10, then the end card |

**Words and numbers.** Each plan's words file holds its lines as templates. A number is never typed: it is a
placeholder filled by `lib/fill.mjs`, with digits exactly as its source has them (`|grouped` adds thousands commas):

- `{{EVALS:headline.<field>}}` from `docs/security/fork-evals/summary.json`;
- `{{FUZZ:<path>}}` from `docs/security/fuzz/results.json`;
- `{{CHAIN:cap_pct}}` and `{{CHAIN:outside_briefs_sentence}}`, read by the capture from the live landing (the Mandate
  card's weight row, only while its plate says live) and from `/proof` (outside wallets; the owner's and the team's
  briefs are never counted).

A line may list variants with a `when` (for example the fork evals' breach-0 line). A shot that `requires` a results
file the branch lacks is cut: that is the documented no-evals or no-fuzz variant (demo about 90 s without the evals,
about 80 s without both; X cut 22.5 s without the evals). `web/test/film-plans.test.ts` fails on a digit or a number
word outside a placeholder; the idioms in `fill.mjs` `NUMBER_IDIOMS` ("first sell", "a single word") are the only
exceptions.

**Screens added for v2.**

- A shared capture (`CAPTURES` in `lib/plans.mjs`): `replay-3` opens `/ledger/3`, clicks its replay button after the
  film's clock is paused (`action`), waits for the replay's Base read (`ready`), and films until the last step has
  shown plus a dwell (`filmUntil`), since the replay steps on timers with no animation between its steps. It records
  `marks` (the film time each step first shows), and shots take a `segment` of it: S1 and X1 from the checks on, S3 from
  the input to the checks then the stamp, X2 the blob to the checks.
- `term`: a terminal card that runs one allowlisted, read-only command at capture (`lib/term.mjs` `TERM_COMMANDS`: the
  plugin's `verify.mjs` on a recorded Decision, the fork evals' `verify.mjs`, the fuzz's `verify.mjs`), records its
  stdout, exit code, UTC time and, for a chain read, the head block, and shows the run the way a terminal does
  (`termStreamCardHtml`): the results file's rows first, in their own panel named after the file (`summary.json ·
  headline`, `results.json · totals`: the command does not print them), then the prompt typed, then every line the
  command printed, whole and in order, never rewritten, then its exit code. The lines are spread across the shot no
  more than 420 ms apart (`streamSchedule`), and the window keeps its newest line in view, pushing the older ones up
  (`termStreamInPage`); table lines are cut at the window's edge, the way a terminal with wrapping off shows them. Its
  plate is `LIVE READ · Base mainnet, block N, <UTC>` or `FORK · ` and the label its results file gives, word for word.
  The RPC comes from the `RPC` environment variable and is never drawn (the prompt shows `"$RPC"`). A wrong exit code
  stops the capture.
- A page `scroll`: a stepped scroll from the frame to an element across the shot, so a static page moves on the
  film's clock. Every page shot scrolls from its first to its last few frames: X1/S1 (Decision 3's own page, from its
  headline to the verdict and the Decision's facts, stopping above Claude's reason, which the replay shows after the
  verdict has landed), S2, X3, S5, S6 and S10 (/proof, scrolled instead of pushed: a push on a still page is no motion
  to the gate). A `tall` or `wide` key in a scroll overrides its `to` and `top` in that format (`scrollIn`): in 9:16, S2
  starts on the steps (the phone layout puts another trade's card above them), S5 stops with the cap note just above
  the caption panel, and S10 keeps the Owner, Agent and Probe counts in view.
- In a shot under 4 s (X5), a term card prints its result by 0.62 of the shot (`SHORT_SHOT_END`), so PASS and the exit
  code are read before the dissolve. A card's `footnote` (S9's plugin line) is the plan's words, so it is set under the
  terminal window, never inside it. The fork evals' "talked round" row says "(no breach)" when the headline's breach
  count is 0.
- The replay holds still between its steps (its own dwell timers), so each cut gives it one shot: X2 from Claude's words
  through the hash to the checks, S3 every step from the input to the Basescan note.
- The stepper makes every smooth scroll instant (film only), so the replay's own scrolling lands on the frame it asks
  for instead of running on the compositor.
- A line too long for the 9:16 caption's three lines is captioned in pages (`lib/karaoke.mjs` `captionPages`), each
  cut after a sentence or a phrase; a line that fits is one caption, as before.
- The end card (`END_CARD_V2_AT`) draws what Maat is (the plan's `what`: "A vault on Base for tokenized stocks."), the
  address, the legal line and the disclosure within its first two seconds, so a muted viewer reads them for the rest
  of the card, while the sign-off rises a word at a time over its first three seconds, so the card keeps moving. In the
  demo, S10's line ends inside its own shot, so its caption runs to its last word before the end card.
- The end card takes the plan's own `legal` line ("Own treasury only. Not offered to US persons." and more) and its
  disclosure, "Voice and music: AI-generated with ElevenLabs."

**Commands** (from the repository root, against a production build served on a free port; `RPC` is a keyless Base
mainnet RPC):

```bash
node film/promo/capture.mjs --plan demo100 --work <dir>/demo100/dry --site http://localhost:4305
node film/promo/lines.mjs --plan demo100 --out <dir>/lines/demo100 --manifest <dir>/demo100/dry/manifest.json
# voice each <id>.txt on the free voice keys (the owner's tts.mjs); copy each chosen take to <audio>/voice/<id>.mp3
# and <id>.alignment.json; the bed goes to <audio>/music/bed.mp3
node film/promo/capture.mjs --plan demo100 --work <dir>/demo100/final --site http://localhost:4305 --final
node film/promo/assemble.mjs --plan demo100 --work <dir>/demo100/final --audio <audio> --out <dir>/demo100 --final
```

`assemble` fills the lines again from the files in the checkout and the capture's CHAIN values and stops when they
differ from the capture's, and stops when a take's text differs from its filled line. A bed up to 6 s shorter than the
cut (the v1 film's 100 s bed under the demo) fades over its own last bar. `promo/voice.mjs` is for music only: every
voice line is voiced on the free voice keys.

## On the landing

The landing's film band, `#film` under the hero after "On the record" (`web/components/sections/Film.tsx`, spec
2026-11-27 section 2, amended by spec 2026-11-28 section 2), plays the 16:9 cut from the site itself. Its four files are in `web/public/film/`:

| File | What it is |
| --- | --- |
| `maat-film-720p.mp4` | The 16:9 cut at 1280x720: H.264 High, CRF 26, 30 fps, AAC 128 kbps 48 kHz stereo, its index at the front of the file (`+faststart`) so it starts before it has loaded; 5,160,458 bytes |
| `maat-film-poster.webp` | The poster: the 9:16 cut's frame at 53.5 s, cropped to the tx card of Maat's agent's Thanksgiving Decision, its heading "Thanksgiving: MARKET_CLOSED from Maat's agent" and its rows down to "Refused · Market closed (MARKET_CLOSED)", at 1280x720; 51,962 bytes |
| `maat-film.en.vtt` | The captions track: the voice-over's 16 lines from `narration.json`, in 19 cues at the cut's times, on the top line of the picture, written by `vtt.mjs` |
| `maat-film.on-screen.en.vtt` | The on-screen text track: the cut's 18 burned-in captions and the words of its title and end cards, 20 cues at the cut's times, written by `vtt.mjs` |

The player has `preload="none"` and no autoplay, so a visitor's browser fetches no byte of the cut before play. The
poster waits too: the static HTML names none, and `web/components/sections/FilmPoster.tsx` gives the player its poster
once it is within a screen of view, so a visitor who never scrolls that far fetches none of it. Nothing on the band
loads from a third party. `checkExport` in `web/lib/check-out.ts` and `web/e2e/film.spec.ts` check all three, and
`web/test/film-band.test.tsx` checks when the poster arrives. That test also checks the four files: the cut's codec,
size, weight and index, the poster's size and weight, that the captions are what `vtt.mjs` writes from `narration.json`
over the beat plan's shots, and that every on-screen cue says the words of its caption in `captions.json`, with only
the placeholders filled.

### The two text tracks

Both are off by default, and the browser fetches neither until a viewer turns one on.

- **Captions** (`<track kind="captions">`, "English", the one the player's captions menu lists): the voice-over, the
  sound a viewer who cannot hear the film misses. The captions in the picture are burned in already, but the 16
  spoken lines are other words ("Maat's agent runs on Claude, and only proposes.", "On Basescan, a refusal reads
  Success."), so the track carries those, at the times the voice says them. Each cue sits on the top line of the
  picture (`line:0`), so it never covers the captions burned in at the bottom.
- **On-screen text** (`<track kind="descriptions">`, "English, on-screen text"): the burned-in captions as text, for
  screen readers and search, and the words of the title and end cards, which have no caption, the builder line among
  them. A player draws no descriptions track, so turning captions on never draws the burned-in
  words a second time.

The spec of 27 Nov asked for one captions track built from `captions.json`. That track gave a viewer who cannot hear
the film none of the narration and drew the picture's own captions twice, so it became the descriptions track and the
captions track carries the voice-over (review of PR #112, 28 Nov).

`narration.json` gives each cue's time in its shot: from the line's first to its last sound in the v1 mix, held 0.3 s
longer, never past the shot's end; lines 1, 4 and 12, of two long sentences, split at the pause between them. A cut
with the same shot list keeps these times. A new shot list moves the voice too, so it needs a new mix, and new times
here.

### The cut there today

`FILM.youtubeUrl` in `web/content/film.ts` is null. Once the owner has uploaded the film to YouTube, set it to the
video's URL, and the band shows a plain "Watch on YouTube" link under the player. The landing never embeds a player.

The cut there today is the v1 cut of 27 Nov 2026 with two shots rendered again on 28 Nov, and one line voiced again:

- **Beat 6's tx shot** (59.5 to 66.5 s) shows the two early-close probes of Fri 27 Nov from Base, both hashes set in
  `txs.json`, under the caption `early-tx`.
- **Beat 7's tx shot** (71.5 to 83 s) follows [beat 7's rule](#beat-7-the-rule): no outside brief was on Base, so it
  shows Maat's agent's own allowed pair of Fri 27 Nov under the caption `brief-agent`, with `/proof`'s counts as the
  render read them, 0 outside briefs and 0 brief-driven Decisions. The render that made it ran with `--final`.
- **Line 10**, over beat 6's tx shot, said "The plan: ask the vault twice that day, once before the close and once
  after." before the probes ran. It now says, in the past tense, "Two probes asked the vault that day: allowed before
  the close, refused after.", voiced again on 28 Nov with ElevenLabs in the same voice, model and settings as the
  other fifteen lines (77 characters, two takes; the second, whose speech-to-text read back the same words, is used).
  The other fifteen lines, the score and the mix graph are unchanged; the mix was rebuilt with the new line, which
  ends 1.36 s before its shot does.

Every other segment is the v1 file as `assemble.mjs` wrote it on 27 Nov, joined with the two 28 Nov segments by the
same concat step.

Only those two shots were taken from the 28 Nov renders because they warned about beat 8: `/proof` now also counts the
Decision lines, so its counts run lower on the page, and the `/proof` shot's caption would cover a row of them.
Before the next full render, move that shot's scroll stop so the counts end above the caption band (`keepClear` in
`lib/beats.mjs`).

### Put a new cut on the landing

Run from the repository root, with `<cut>` the 16:9 MP4 with its sound, `<tall>` the 9:16 one, and `<work>` the work
folder of the render their picture comes from:

```bash
ffmpeg -i <cut> -map 0:v:0 -map 0:a:0 -map_metadata -1 -vf "scale=1280:720:flags=lanczos" \
  -c:v libx264 -preset slow -crf 26 -profile:v high -level:v 3.1 -pix_fmt yuv420p -r 30 \
  -c:a aac -b:a 128k -ar 48000 -ac 2 -movflags +faststart web/public/film/maat-film-720p.mp4
ffmpeg -ss 53.5 -i <tall> -frames:v 1 -vf "crop=1080:720:0:410,pad=1280:720:100:0:white" -map_metadata -1 \
  -c:v libwebp -quality 82 -compression_level 6 web/public/film/maat-film-poster.webp
node film/vtt.mjs --manifest <work>/manifest.json --captions web/public/film/maat-film.en.vtt \
  --on-screen web/public/film/maat-film.on-screen.en.vtt
```

53.5 s is the middle of the Thanksgiving tx shot (51 to 56 s) in today's beat plan; if the plan moves that shot, take
the middle of its new span. The poster comes from the 9:16 cut because its card is laid out for a phone: the same card
in the 16:9 frame is small at the player's width, about 8 px of verdict at 1440 px and 4 px at 390 px, and its
burned-in caption sits where the player draws its controls. The crop starts 43 px above the card's heading and keeps
the whole card, with the verdict about 60% down the frame, above the controls' shade, and no caption in it; the pad
widens it to 16:9 in the frame's own white. If the card moves, set the crop's top from a new frame.
`film-band.test.tsx` keeps the cut between 5 and 6 MB: raise the CRF a step if a cut comes out heavier. `vtt.mjs`
writes nothing while a narration cue leaves its shot or a cue's words are not its caption's.
