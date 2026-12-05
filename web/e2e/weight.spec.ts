import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { expect, test } from "@playwright/test";
import edition from "../content/gap-index/edition-0.json" with { type: "json" };
import { routeLiveRpc } from "./fake-live-rpc";
import { collectErrors } from "./helpers";

// Spec 2026-11-23 section 11, item 3. Every byte is counted gzipped (level 9) from the static export in out/, which
// `npm run build` writes before this spec runs. Run alone with: npm run e2e -- e2e/weight.spec.ts --project=chromium
const OUT = fileURLToPath(new URL("../out/", import.meta.url));

/**
 * The budgets, in gzipped bytes. The total was 360,000 until the owner's ruling of 2026-11-28 raised it to 364,000 for
 * "On the record", the landing's first interactive proof (spec 2026-11-28, landing "a calmer first screen", section
 * "Weight"); the JS and CSS budgets did not move. The Weighing (spec 2026-11-30, landing "the Weighing", section
 * "Weight") fits inside it: rendering the fork panel on click gives back 943 B of HTML and 1,375 B of script, measured
 * alone on a real build, and the landing with the Weighing weighs 363,604 B on CI (main at 1d40fe9).
 *
 * The owner's ruling of 2026-12-02 ("go freely"; a gate may rise by the measured need plus at most 2%, with this
 * comment) raised it to 368,000 for the Weighbook (plan "First glance" of 2026-12-02, PR C): the landing weighs
 * 367,472 B on a local build with it (main at 4d5b4f3 weighs 363,974 B: +2,779 B of HTML, the rows server-rendered and
 * their RSC payload, and +717 B of CSS; JS +3 B), rounded up to the next 500 B with 500 B more for the journal-tally
 * refreshes, which lengthen the rounds line: 368,000 is the measured need plus 0.15%. The cuts the plan lists
 * ("Pay · armed", the day ticks) give back about 250 B, too little to fit; the live lamp and the fuzz row are never cut
 * silently. When a lighter landing lands, this number moves back down by the same rule.
 *
 * The owner's 3 Dec approval of the Night Hall (spec 2026-12-03 section 10, item 6 of the design: a gate may rise by
 * the measured need plus at most 2%, with this comment) raised it to 375,000 for the night world and the wall of marks.
 * On a local build of feat/night-hall-world against a local build of main at fef0ccad (same machine, same modules) the
 * landing gains 7,662 B: +9,706 B of HTML (the wall's nine inline marks and the three featured stories,
 * server-rendered and in their RSC payload, and HallArt), +986 B of CSS (the night remap and its exceptions), and
 * -3,030 B of JS (OnTheRecord's tablist goes). Main weighs 366,569 B on CI at fef0ccad, so the landing should weigh
 * 374,231 B on CI (JS 175,061, CSS 15,029), rounded up to the next 500 B with 500 B more: 375,000 is the measured need
 * plus 0.21%. The JS budget falls by the same rule, from 185,000 to 176,000 (the need plus 0.54%); the CSS rise stays
 * inside its 18,000. The PR's review fixes (a lit hall, tiles that hold any reason, the film poster's night print) then
 * raised it to 376,000 by the same rule: measured the same way, against a local build of main's web tree at fef0ccad,
 * the landing gains 8,527 B (HTML +10,405, CSS +1,271, JS -3,149), so it should weigh 375,096 B on CI (JS 174,942,
 * CSS 15,314), rounded up to the next 500 B with 500 B more: 376,000 is the measured need plus 0.24%, and the JS budget
 * of 176,000 is still the need plus 0.61%. These figures are local and provisional until the PR's CI run gives its own.
 *
 * The evidence key (story plan of 2026-12-03, P0-6: the REAL · REHEARSAL · SIMULATION chips) raised it to 377,000 under
 * ruling A4 of the Night Hall's amendment 1 (docs/superpowers/specs/2026-12-03-maat-night-hall-amendment-1-design.md: a
 * gate rises by the measured need plus at most 2%, with this comment, under a 400,000 B ceiling for the landing). Main weighs 375,981 B on CI at bec93862, 19 B under 376,000. On a local build of feat/evidence-key against
 * a local build of main at bec93862 (same machine, same modules) the landing gains 363 B: HTML +258 (the chips on the
 * Weighbook's two fork rows, the engine card's and Try it's, server-rendered and in their RSC payload), CSS +112 (the
 * chip's one rule set) and JS -7 (the engine card's chips are rendered on the server and handed to it). So it should
 * weigh 376,344 B on CI, rounded up to the next 500 B with 500 B more: 377,000 is the measured need plus 0.17%. The JS
 * and CSS budgets do not move.
 *
 * The Night Hall's amendment 1 (spec 2026-12-03, sections 1 and 10, PR N3 feat/paper-landing) scopes the night to the
 * #record band and restores the paper forms, and the landing falls, so the gate falls with it. Against a local build of
 * main at 6c8a749b (same machine, same modules) the landing loses 1,884 B: -1,446 B of HTML (the page-wide wrapper, the
 * night classes and the film poster's night print go), -123 B of JS and -315 B of CSS (the body and root night rules
 * and the print go; the lead's phone size comes in). On CI, the PR merged with main at bec93862 weighed 374,247 B
 * (HTML 43,242, JS 174,932, CSS 15,287), where main at bec93862 weighed 376,010 B (HTML 44,594, JS 175,024,
 * CSS 15,606): 1,763 B less. The evidence key adds 363 B (JS -7, CSS +112), so with it the landing should weigh
 * 374,610 B on CI (JS 174,925, CSS 15,399), rounded up to the next 500 B with 500 B more: 375,500 is the measured need
 * plus 0.24%, and JS 175,500 the need plus 0.33%. The CSS budget stays 18,000.
 *
 * The hero's finding (amendment 1, ruling A3, section 4 L1, PR N4 feat/hero-finding: Decisions 3 and 4 in their niches
 * with chart C2, the evidence key and its "as of" line, the hero in two row grids, the Weighbook's "↓" link and one
 * sender split) raised it to 379,500 under ruling A4 (the measured need plus at most 2%, under the 400,000 B ceiling).
 * Main weighs 374,616 B on CI at 85643841 (HTML 43,495, JS 174,938, CSS 15,397). On a local build of feat/hero-finding
 * against a local build of main's web tree at b16cfac1 (same machine, same modules) the landing gains 3,927 B: HTML
 * +3,540 (the two paper marks inline, server-rendered and in their RSC payload, the niches, the time bar and its words,
 * the key and the second row's grid), CSS +417 (the niche, the pin and the new utilities) and JS -30 (the ThumbBar's
 * simpler watch). So it should weigh 378,543 B on CI, rounded up to the next 500 B with 500 B more: 379,500 is the
 * measured need plus 0.25%. The JS and CSS budgets do not move.
 *
 * The band's living scale (the Night Hall's PR 2b feat/night-hall-living, amendment 1, sections 6 and 8) raised it to
 * 384,000 under ruling A4 (the measured need plus at most 2%, under the 400,000 B ceiling). CI weighed
 * feat/hero-finding, merged as main's 6a0e74ec, at 378,583 B (HTML 47,065, JS 174,902, CSS 15,830). On a local build of
 * feat/night-hall-living against a local build of main at 6a0e74ec (same machine, same modules) the landing gains
 * 4,550 B: HTML +3,213 (the scale's still frame, server-rendered and in its RSC payload, and the record it replays),
 * CSS +1,150 (the scale's rules) and JS +187 (the island that loads the motion). So it should weigh 383,133 B on CI
 * (JS 175,089, CSS 16,980), rounded up to the next 500 B with 500 B more: 384,000 is the measured need plus 0.22%. The
 * JS and CSS budgets do not move. The motion itself, 2,325 B gzip, is a chunk of its own that the page fetches only
 * when the band nears the viewport from md, so no budget here counts it; e2e/hall-scale.spec.ts caps it at 4,096 B.
 *
 * How the vault weighs one trade (amendment 1, section 4 L5, PR N5 feat/how-it-weighs: the plain steps, the two worked
 * trades switched by CSS, the nine checks, chart C6b and its one-shot island; the decoded event moves to /ledger/<n>)
 * raised it to 385,500 under ruling A4 (the measured need plus at most 2%, under the 400,000 B ceiling). CI weighed
 * main at 60a3b5f1 at 383,141 B (HTML 50,336, JS 175,059, CSS 16,960). On a local build of feat/how-it-weighs against a
 * local build of main at da84f5a7 (same machine, same modules) the landing gains 1,558 B: HTML +762 (both trades'
 * panels and checks, server-rendered and in their RSC payload, less the decoded event and the Solidity panel), CSS +465
 * (the toggle, the bar and the checks' grid) and JS +331 (the island that lights the bar). So it should weigh 384,699 B
 * on CI (JS 175,390, CSS 17,425), rounded up to the next 500 B with 500 B more: 385,500 is the measured need plus 0.21%.
 * The JS and CSS budgets do not move.
 *
 * The looks by day (amendment 1, section 4 L4, PR N7 feat/looks-by-day: chart C1, one row per New York day with a tick
 * per look, its rings and the marks of the Decisions its proposals became, its notes and its table view) raised it to
 * 391,000 under ruling A4 (the measured need plus at most 2%, under the 400,000 B ceiling). On a local build against a
 * local build of main's web tree at 8eebcea1 (same machine, same modules) the landing gains about 5,100 B: HTML +4,423
 * (the section, server-rendered and once more in its RSC payload; the chart's rows and the table's are one string each,
 * so the payload holds no element per tick) and CSS +679 (the chart's rules). CI weighed feat/looks-by-day at 390,169 B
 * (HTML 55,700, JS 175,455, CSS 18,228), rounded up to the next 500 B with 500 B more: 391,000 is the measured need plus
 * 0.21%. The CSS budget rises by the same rule capped at 2%: 18,500 is the need plus 1.49%. The JS budget does not move.
 *
 * The rehearsal's sieve (amendment 1, section 4 L8, PR N9 feat/rehearsal-sieve: chart C6, its sentence, the two tiles,
 * the fuzz line and the footline, one component on the landing and on /proof) raised it to 394,500 under ruling A4 (the
 * measured need plus at most 2%, under the 400,000 B ceiling). On a local build against a local build of main's web tree
 * at 3cef6fc9 (same machine, same modules) the landing gains 3,261 B: HTML +3,002 (the section, server-rendered and once
 * more in its RSC payload; the dots are one string, so the payload holds no element per dot), CSS +258 (the sieve's
 * rules) and JS +1. Main should weigh about 390,317 B on CI (feat/looks-by-day's 390,169 with the night hall bands'
 * CSS +148), so the landing should weigh 393,578 B, rounded up to the next 500 B with 500 B more: 394,500 is the
 * measured need plus 0.23%. The CSS budget rises by the same rule capped at 2%: 18,634 B is the need, and 19,000 the
 * need plus 1.96%. The JS budget does not move.
 *
 * The plain rulebook (amendment 1, section 4 L12, PR N10 feat/plain-rulebook: the rule lines with their names, the
 * lending fold, chart C5 and what "on the public record" means, which replace the twelve-row sheet) raised it to 397,500
 * under ruling A4 (the measured need plus at most 2%, under the 400,000 B ceiling). CI weighed main's tree at 39fb6e36
 * (PR #240) at 394,100 B (HTML 59,116, JS 175,455, CSS 18,743). On a local build against a local build of that tree
 * (same machine, same modules) the landing gains 2,627 B: HTML +2,537 (the lines, the chart and the band,
 * server-rendered and once more in their RSC payload), CSS +163 (the chart's marks and the two-column list) and JS -73.
 * So it should weigh about 396,727 B on CI, rounded up to the next 500 B with 500 B more: 397,500 is the measured need
 * plus 0.19%. CI weighed it, merged with main at 20d47205, at 396,813 B (HTML 61,670, JS 175,429, CSS 18,928): 397,500
 * is that need plus 0.17%. The JS and CSS budgets do not move. Its links are plain anchors: next/link would add 3.3 KB of JS.
 * The review's fixes (about +65 B of HTML, +20 B of JS) and main at 6a389b2a merged in, CI weighed it at 396,956 B. Then
 * the chart's marks moved from the shared stylesheet into inline styles (about -100 B of CSS, +200 B of HTML, so about
 * +100 B net), which leaves the landing under 397,500.
 *
 * The paper redesign (amendment 2, docs/superpowers/specs/2026-12-05-maat-landing-amendment-2-design.md, ruling M7:
 * budgets ratchet down only, to the measured landing plus 1%) moved the Weighbook, the engine card, the live strip, the
 * simulator, the rulebook and the night band off the landing (PLAN PRs 2 to 7), and its PR 8
 * (chore/landing-weight-ratchet) brings the gates down to what is left. CI weighed main at 53806177 (PR #257's last
 * run) at 362,334 B (HTML 52,174, JS 154,271, CSS 15,103, fonts 140,786). PR 8 then took 13.7 KB of script off the
 * landing without changing what it shows: the nav's docked reading, which could never show on a page that reads no
 * chain, went, and the ThumbBar reads the live context and its two verdict words from modules of their own
 * (components/live/live-context.ts, lib/live/verdict-words.ts), so the provider's reader, the RPC client, the vault's
 * checks, the facts and the calendar no longer ride along; the dead meter rules left the stylesheet. On a local build
 * against a local build of main at 53806177 (same machine, same modules) the landing loses 13,894 B: HTML -56, JS
 * -13,750 and CSS -88, so about 348,440 B on CI. CI weighed the PR's first push (merged with main at 53806177) at
 * 348,977 B (HTML 52,116, JS 141,070, CSS 15,005, fonts 140,786), and each gate is that plus 1%, rounded up to the next
 * 100 B: 352,500 in all, JS 142,500 and CSS 15,200. The journal refreshes before the freeze (about +0.5 KB of HTML
 * each) fit inside it.
 */
const BUDGET = { total: 352_500, js: 142_500, css: 15_200 } as const;
/** The two Geist woff2 files the landing preloads, gzipped, measured at P-1 (main at 66bd0d0 gives 140,786). */
const FONT_BASELINE = 140_786;
const FONT_TOLERANCE = 1_000;

/**
 * Per-page ratchets (redesign "ONE BALANCE", Q11, approved by the owner on 2026-11-30), counted like the landing:
 * the page's HTML plus every script, stylesheet and font it links, gzip -9. The rule: each number is the page's weight
 * on a production build of main at ff80235, plus 2%, rounded up to the next 1,000 B. A ratchet only moves down: a PR
 * that makes a page lighter may lower its numbers by the same rule, and raising one needs the owner's ruling. The
 * pages' recorded data (Decisions, briefs, the Gap Index edition) ships in their HTML and scripts, so the 2% leaves
 * room for some data refreshes, not for a new library; a new Gap Index window is far more than 2% of /gap-index.
 * Measured at ff80235 on a local build, in B (CI's build of the same tree differs by under 40 B of HTML a page, and its
 * numbers give the same ratchets):
 *   page        html     js       css     font     total
 *   /ask        9,805    345,361  13,104  140,786  509,056
 *   /ledger     23,039   332,288  13,104  140,786  509,217
 *   /proof      10,216   321,805  13,104  140,786  485,911
 *   /gap-index  279,377  152,761  13,104  140,786  586,028
 *
 * /ask rose once, for the agent kit and the window.ethereum fallback (traction plan of 2026-12-03, P0-9), under ruling
 * A4 of the Night Hall's amendment 1 (docs/superpowers/specs/2026-12-03-maat-night-hall-amendment-1-design.md: a gate
 * rises by the measured need plus at most 2%, with this comment). Main weighed /ask at JS 352,547 and 519,880 B in all
 * on CI at bec93862. The kit itself loads in its own chunk when "For builders" opens, so the page links only its loader;
 * with the fallback in lib/wallet/eip6963.ts, CI weighed feat/ask-agent-kit at JS 353,209 (+662) and 520,563 B in all,
 * and the evidence key's chip rule (CSS +112, merged since) makes that about 520,675 B. Each is rounded up to the next
 * 500 B with 500 B more: JS 354,000 is the measured need plus 0.22%, and 521,500 plus 0.16%.
 *
 * /ask rose a second time, under the same ruling A4, for the free check's handoff into a brief (traction plan P0-10):
 * "Brief the agent about this", the brief it writes (app/(site)/ask/handoff.ts) and the link to the check beside the
 * byte count. Two local production builds, main at d9cbed06 and this branch, weighed /ask at JS 350,219 and 350,975
 * (+756) and at HTML + CSS 25,917 and 26,121 (+204), so +960 B in all. Added to CI's weight of feat/ask-agent-kit (JS
 * 353,209, 520,672 B in all), the need is JS 353,965 and 521,632 B. Rounded as above: JS 354,500 is the need plus 0.15%,
 * and 522,500 plus 0.17%.
 *
 * /ask's total rose a third time, under the same ruling A4, for the record band's living scale (the Night Hall's PR 2b):
 * /ask shares the landing's stylesheet, and the scale's rules add to it while the page itself does not change. CI
 * weighed /ask on feat/night-hall-living at JS 354,138 and CSS 16,962 (+1,132 on its CSS of 15,830 at 6a0e74ec), so
 * 522,908 B in all. Rounded as above: 523,500 is the need plus 0.11%. Its JS ratchet does not move.
 *
 * /ask rose a fourth time, under the same ruling A4, for each reply's proof line (traction plan T7): the journal row's
 * link, round and hash, and the seal, which checks each Decision's blob against its rationaleHash before it says
 * "Sealed onchain by Decision N" (lib/chain/ledger.ts sealOf, lib/chain/rationale.ts checkedBlob). CI weighed main at
 * 8eebcea1 at JS 354,173 and 523,447 B in all, and feat/brief-proof-line merged with it at JS 355,278 (+1,105) and
 * 524,561 B in all (+1,114). Rounded as above: JS 356,000 is the need plus 0.20%, and 525,500 plus 0.18%.
 *
 * /ask's JS rose a sixth time, under the same ruling A4, for sponsored gas (gasless plan PR-3, feat/ask-sponsored-gas,
 * inert while content/ask-open.ts has ASK_PAYMASTER null). The paymaster module, the receipt read for a paymaster and
 * the status lines load with import() only while a paymaster is set; what /ask links is the config field, the
 * sponsored gas line, the receipt line and the feed chip, and the send's plumbing. Two local production builds, main
 * at 363260e4 and this branch, weighed /ask's JS at 352,603 and 353,612 (+1,009). CI weighed the branch's first push
 * at JS 356,540 and 524,999 B in all. Rounded as above: JS 357,000 is the need plus 0.13%. Its total does not move.
 *
 * /ledger's total rose once, under the same ruling A4, for its night hall band (the Night Hall, section 5, PR 4
 * feat/night-hall-bands): the record's nine marks at full grammar, server-rendered and again in the page's RSC payload,
 * with the day labels, the lead and the legend, and the timeline's nine 28 px marks in the payload. CI weighed /ledger
 * at HTML 24,028 and 516,753 B in all on main at 60a3b5f1, and on feat/night-hall-bands at HTML 30,899 (+6,871), JS
 * 335,130 and CSS 17,078, so 523,893 B in all. Rounded as above: 524,500 is the need plus 0.12%. Its JS ratchet does
 * not move.
 *
 * /ledger's total rose a second time, under the same ruling A4, when feat/night-hall-bands met main with How it weighs
 * (PR N5, CSS +465), the hero's second row (#235, CSS +77) and the brief proof line (#236, whose seal code in
 * lib/chain/ledger.ts /ledger also loads: JS +674, CSS +17) on the shared stylesheet, to which the band adds 126 B. CI
 * weighed /ledger on feat/night-hall-bands merged with main at 022ae174 at HTML 30,939, JS 335,804 and CSS 17,728, so
 * 525,257 B in all. Rounded as above: 526,000 is the need plus 0.14%. Its JS ratchet does not move. The same build
 * weighed /ask at 524,841 B, under its 525,500.
 *
 * The looks by day (amendment 1, PR N7) add their chart's rules to the stylesheet every page shares, while /ask,
 * /ledger and /proof themselves do not change. CI weighed feat/looks-by-day merged with main at 022ae174 at CSS 18,302
 * (+699 on main's 17,603): /ask at 525,413 B, /proof at 496,132 B (over its 496,000). Merged again with main at
 * 8cb48d6c (the night hall bands), the shared stylesheet is 18,376 B on a production build (+648 on main's 17,728), so
 * /ask needs 525,413 + 74 = 525,487 B, /ledger 525,257 + 648 = 525,905 B and /proof 496,132 + 74 = 496,206 B. Under
 * ruling A4, each total that rises is rounded as above: /ask 526,000 (the need plus 0.10%), /ledger 526,500 (plus
 * 0.11%) and /proof 497,000 (plus 0.16%). No JS ratchet moves.
 *
 * The rehearsal's sieve (amendment 1, PR N9) stands on /proof too, above the counts (story plan P1-6), and adds its
 * rules to the shared stylesheet (+258 B). Local production builds of main at 3cef6fc9 and of feat/rehearsal-sieve
 * weigh /proof at 353,510 and 356,225 B without fonts (+2,715: HTML +2,437, CSS +258, JS +20), so it needs
 * 496,206 + 2,715 = 498,921 B. Under ruling A4 its total is rounded as above: 499,500 is the need plus 0.12%. /ask
 * (525,745 B) and /ledger (526,163 B) stay under their totals; no JS ratchet moves.
 *
 * /proof's total rose again, under the same ruling A4, for its plain summary (story plan of 2026-12-03, P1-6,
 * feat/proof-plain-summary): three server-rendered cards between the lead and the counts, in the page's HTML and again
 * in its RSC payload, with no new CSS and no new script. CI weighed /proof on main's tree (897cc2e4, merged as 65a02104)
 * at 496,262 B; two local production builds, that tree and this branch, weighed it at HTML 13,572 and 14,765 (+1,193)
 * and JS 321,563 and 321,583 (+20), so the need is 496,262 + 1,213 = 497,475 B. Rounded as above: 498,000 is the need
 * plus 0.11%. Its JS ratchet does not move.
 *
 * Both land together: on main after the sieve (need about 498,921 B), the plain summary adds HTML +1,283 (its cards,
 * then a review fix that set the fork label on its own line), JS +20 and one CSS rule on the shared stylesheet (the
 * 320 px chip gloss, about +90 B, under the /ask, /ledger and landing totals),
 * about +1,380 B in all, so the need is about 500,300 B. Rounded as above: 501,000 is that need plus 0.14%. Its JS
 * ratchet does not move.
 *
 * /ask rose a fifth time, under the same ruling A4, for each brief's mark and its card (traction plan T8, PR #238
 * feat/brief-sigil-card). The mark and the card load in their own chunk once the feed has a brief, so what /ask links
 * gains is the feed's lazy imports and the webpack runtime's map of that chunk. CI weighed main at 4e0c52db at JS 355,304
 * and 525,856 B in all, and feat/brief-sigil-card merged with main at 65a02104 at JS 355,655 (+351) and 526,206 B in
 * all, with the same CSS (18,743 B). Rounded as above: 527,000 is the need plus 0.15%. Its JS ratchet does not move.
 * /proof's plain summary's one CSS rule (about +90 B, above) still leaves /ask under it.
 *
 * /ask and /ledger rose again, under the same ruling A4, for the ringed mark (the Night Hall, section 8, PR 5
 * feat/night-hall-brand): the nav's mark gains its feather ring, one path in the HTML and again in the RSC payload of
 * every page, with no new script and no new CSS. CI weighed the first push at /ask 526,077 B (HTML 11,212) and /ledger
 * 526,541 B (HTML 31,176), the ring then written in absolute lines; written as relative lines it weighs 22 and 37 B less
 * on the same build's HTML, so the need is /ask 526,055 B and /ledger 526,504 B. Rounded as above: 527,000 is /ask's
 * need plus 0.18%, and 527,500 /ledger's plus 0.19%. No JS ratchet moves. The landing (394,505 B on that push, so about
 * 394,465 B with the shorter ring) and /proof (500,442 B, so about 500,404 B) stay under their totals.
 * Merged after #238, /ask carries the briefs' marks and the ring together: 526,206 B plus about 110 B of ring,
 * still under its 527,000.
 *
 * The plain rulebook (amendment 1, PR N10) adds the rules of chart C5's marks and of its two-column list to the shared
 * stylesheet: CI weighed feat/plain-rulebook (merged with main at 20d47205) at CSS 18,928, and /ask at 526,075 B, 75 B
 * over its total, which no other change on the branch touches. Under ruling A4 its total is rounded as above: 527,000 is
 * the need plus 0.18%. With the briefs' marks (above) /ask should weigh about 526,391 B (526,206 + the rulebook's
 * 185 B of CSS), still under 527,000. /ledger (526,489 B), /proof (500,361 B) and /gap-index (591,931 B) stay
 * under their totals; no JS ratchet moves. Merged with main at 6a389b2a, CI weighed /ledger at 526,506 B, 6 B over
 * its total, so the chart's marks left the shared stylesheet for inline styles on the landing (about -100 B of CSS on
 * every page); no total moves for it. With the ringed mark (above) as well, /ask should weigh about
 * 526,400 B and /ledger about 526,500 B, under 527,000 and 527,500.
 *
 * /proof's JS and total rose, under the same ruling A4, for the engine card (paper redesign, PLAN PR 2,
 * feat/landing-hero-paper): the vault card with its two tabs, the evidence key and the vault's read left the landing's
 * first screen for /proof, so check:out keeps the engine panels. Locally, without fonts, /proof went from 357,818 to
 * 365,444 B (+7,626: HTML +2,027, JS +5,858, CSS -259, the paper hero's rules having left the shared stylesheet for the
 * landing's own HTML). CI weighed the branch's first push (merged with main at f33b1701) at JS 330,409 and 509,503 B in
 * all. Rounded as above: 331,000 is the JS need plus 0.18%, and 510,000 the total's plus 0.10%. The landing fell the
 * same way, to 387,796 B in that run (its budget stays 397,500, PLAN M7), and /ask and /ledger stay under their totals.
 */
const RATCHETS = {
  "/ask": { js: 357_000, total: 527_000 },
  "/ledger": { js: 339_000, total: 527_500 },
  "/proof": { js: 331_000, total: 510_000 },
  "/gap-index": { js: 156_000, total: 598_000 },
} as const;

interface Asset {
  path: string;
  kind: "js" | "css" | "font";
  bytes: number;
}

const gz = (buf: Buffer) => gzipSync(buf, { level: 9 }).length;
const file = (rel: string) => readFileSync(`${OUT}${rel.replace(/^\//, "")}`);

/**
 * Every /_next/ script, stylesheet and font a page's HTML links, each once. A `noModule` script is left out: it is the
 * legacy polyfill, and no browser that runs the page's module scripts downloads it.
 */
function linked(html: string): Asset[] {
  const assets = new Map<string, Asset>();
  for (const [tag, path] of html.matchAll(/<(?:script|link)\b[^>]*?\s(?:src|href)="(\/_next\/[^"?#]+)[^"]*"[^>]*>/g)) {
    if (/\snoModule\b/i.test(tag)) continue;
    const kind = path!.endsWith(".js") ? "js" : path!.endsWith(".css") ? "css" : path!.endsWith(".woff2") ? "font" : undefined;
    if (kind === undefined || assets.has(path!)) continue;
    assets.set(path!, { path: path!, kind, bytes: gz(file(path!)) });
  }
  return [...assets.values()];
}

const sum = (assets: readonly Asset[], kind: Asset["kind"]) =>
  assets.filter((a) => a.kind === kind).reduce((n, a) => n + a.bytes, 0);

/** A page's HTML and the assets it links, gzipped, after the guards that keep a regex matching nothing from passing. */
function weigh(page: string) {
  const html = file(page);
  const assets = linked(html.toString("utf8"));
  expect(assets.filter((a) => a.kind === "js").length, page).toBeGreaterThanOrEqual(5);
  expect(assets.filter((a) => a.kind === "css").length, page).toBeGreaterThanOrEqual(1);
  expect(assets.filter((a) => a.kind === "font"), page).toHaveLength(2);
  const weight = { html: gz(html), js: sum(assets, "js"), css: sum(assets, "css"), font: sum(assets, "font") };
  return { assets, weight, total: weight.html + weight.js + weight.css + weight.font };
}

/**
 * Strings only edition-0.json holds: the transaction hashes of each token's freeze and largest gap, and the first and
 * last pool price of its series. A pending window has no tokens yet, and a token with no pool has no freeze and no gap.
 */
function editionMarkers(): string[] {
  const markers = new Set<string>();
  for (const window of edition.windows) {
    for (const token of window.tokens ?? []) {
      for (const tx of [token.freeze?.from?.tx, token.freeze?.to?.tx, token.largestGap?.tx]) {
        if (tx) markers.add(tx);
      }
      const pool = token.series.pool;
      const first = pool[0];
      const last = pool[pool.length - 1];
      if (first) markers.add(String(first[1]));
      if (last) markers.add(String(last[1]));
    }
  }
  return [...markers];
}

test("the landing stays inside its gzip budgets", () => {
  const { weight, total } = weigh("index.html");
  console.log(`landing weight, gzip -9: ${JSON.stringify({ ...weight, total })}`);

  expect.soft(weight.js, "JS").toBeLessThanOrEqual(BUDGET.js);
  expect.soft(weight.css, "CSS").toBeLessThanOrEqual(BUDGET.css);
  expect.soft(Math.abs(weight.font - FONT_BASELINE), `fonts ${weight.font} B against ${FONT_BASELINE} B`).toBeLessThanOrEqual(
    FONT_TOLERANCE,
  );
  expect.soft(total, "total").toBeLessThanOrEqual(BUDGET.total);
});

for (const [path, ratchet] of Object.entries(RATCHETS)) {
  test(`${path} stays inside its ratchet`, () => {
    const { weight, total } = weigh(`${path.slice(1)}.html`);
    console.log(`${path} weight, gzip -9: ${JSON.stringify({ ...weight, total })}`);
    expect.soft(weight.js, `${path} JS`).toBeLessThanOrEqual(ratchet.js);
    expect.soft(total, `${path} total`).toBeLessThanOrEqual(ratchet.total);
  });
}

/**
 * Not gated, only recorded: the scripts the landing fetches on its own after load, which index.html does not link, so
 * no budget above counts them. They are chunks the page loads with import() once it has hydrated, such as the vault
 * reader of components/sections/VaultDecisions.tsx with its RPC client and ABI. The audit of 2026-11-30 measured
 * 157.6 KB of them on the live site (transfer size, on a phone, about 0.7 s after load). Measured here on a production
 * build of main at ff80235, served locally with no throttling, on a 390 x 844 screen: 8 files, 151,584 B gzip -9,
 * fetched about 70 ms after the load event (a 1280 x 720 screen fetches the same 8 files).
 */
const NEXT_SCRIPT = /^\/_next\/.+\.js$/;
test("records the scripts the landing fetches after load, which no budget counts", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await routeLiveRpc(page, "weekend");
  const inHtml = new Set(weigh("index.html").assets.map((a) => a.path));
  let lastScript = Date.now();
  page.on("request", (request) => {
    if (NEXT_SCRIPT.test(new URL(request.url()).pathname)) lastScript = Date.now();
  });
  await page.goto("/", { waitUntil: "load" });
  // Settle: 2 s with no new script request, or 10 s, whichever comes first. A wait, never a failure.
  for (let i = 0; i < 40 && Date.now() - lastScript < 2_000; i++) await page.waitForTimeout(250);

  const entries = await page.evaluate(() => {
    const load = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
    return performance
      .getEntriesByType("resource")
      .map((e) => ({ path: new URL(e.name).pathname, afterLoad: Math.round(e.startTime - load.loadEventStart) }));
  });
  const scripts = entries.filter((e) => NEXT_SCRIPT.test(e.path));
  // Guard: the timing buffer holds the scripts index.html links, so a short list below is real.
  expect(scripts.filter((e) => inHtml.has(e.path)).length).toBeGreaterThanOrEqual(5);
  const late = [...new Map(scripts.filter((e) => !inHtml.has(e.path)).map((e) => [e.path, e])).values()];
  const ms = late.map((e) => e.afterLoad).sort((a, b) => a - b);
  const bytes = late.reduce((n, e) => n + gz(file(e.path)), 0);
  const record = { files: late.length, bytes, firstMs: ms[0] ?? null, lastMs: ms.at(-1) ?? null };
  console.log(`landing scripts fetched after load, not gated, gzip -9: ${JSON.stringify(record)}`);
});

test("no script that / or /gap-index links holds a string unique to edition-0.json", () => {
  const markers = editionMarkers();
  expect(markers.length).toBeGreaterThan(50);
  // The markers are real: the server-rendered /gap-index writes some of them into its HTML.
  const gapHtml = file("gap-index.html").toString("utf8");
  expect(markers.filter((m) => gapHtml.includes(m)).length).toBeGreaterThan(0);

  const leaks: string[] = [];
  for (const page of ["index.html", "gap-index.html"]) {
    const scripts = linked(file(page).toString("utf8")).filter((a) => a.kind === "js");
    expect(scripts.length, page).toBeGreaterThanOrEqual(5);
    for (const { path } of scripts) {
      const text = file(path).toString("utf8");
      for (const m of markers) if (text.includes(m)) leaks.push(`${page}: ${path} holds ${m}`);
    }
  }
  expect(leaks).toEqual([]);
});

for (const path of ["/", "/gap-index"]) {
  test(`${path} loads no third-party script and logs no console error`, async ({ page }) => {
    await routeLiveRpc(page, "weekend");
    const errors = collectErrors(page);
    const scripts: string[] = [];
    page.on("request", (request) => {
      if (request.resourceType() === "script") scripts.push(request.url());
    });
    await page.goto(path, { waitUntil: "networkidle" });
    const origin = new URL(page.url()).origin;
    expect(scripts.length).toBeGreaterThan(0);
    expect(scripts.filter((url) => new URL(url).origin !== origin)).toEqual([]);
    expect(errors).toEqual([]);
  });
}
