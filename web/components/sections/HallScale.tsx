import type { CSSProperties } from "react";
import { beamTransform, minuteAngle, panTransform, restState, SCENE } from "@/lib/motion/scale-spring";
import { glue, sessionDash } from "@/lib/motion/scale-words";
import { SCALE_ROWS, type ScaleRow, STILL_ROW } from "@/lib/sigil/scale";
import { HallScaleMotion } from "./HallScaleMotion";

const { x: X, y: Y, b: B, r: R, lamps: LR, pan: PW, chain: D } = SCENE;


/** A pan: two chains from its hook to the bowl's rim, the bowl, and in the left one the feather of the rules. */
function Pan({ side, row }: { side: 0 | 1; row: ScaleRow }) {
  const half = PW / 2;
  return (
    <div data-hs-pan={side} className="hs-pan" style={{ left: X + (side ? B : -B) - half, top: Y, transform: panTransform(restState(row.kind === "refused"), side) }}>
      <svg focusable="false" viewBox={`0 0 ${PW} 84`} width={PW} height={84} overflow="visible">
        <path d={`M${half} 0L${half - 54} ${D}M${half} 0L${half + 54} ${D}`} className="hs-chain" />
        <path d={`M${half - 58} ${D}Q${half} ${D + 34} ${half + 58} ${D}Z`} className="hs-bowl" />
        <ellipse cx={half} cy={D} rx={58} ry={3} className="hs-rim" />
        {side ? null : (
          // The feather of the rules, standing in its pan: the strip Balance's own feather, drawn large.
          <g transform={`translate(${half} ${D - 2}) scale(5.4)`} className="hs-feather">
            <path d="M0-7.5C-2.6-4.9-2.6-2.1 0 0 2.6-2.1 2.6-4.9 0-7.5Z" />
            <path d="M0-7.2V1.2M0-1-1.3-1.9M0-2-1.5-2.9M0-3-1.5-3.9M0-4-1.3-4.9M0-1 1.3-1.9M0-2 1.5-2.9M0-3 1.5-3.9M0-4 1.3-4.9" />
          </g>
        )}
      </svg>
      {side ? (
        <b data-hs-chip="" className="hs-chip" style={{ top: SCENE.chip }}>
          {row.chip}
        </b>
      ) : null}
    </div>
  );
}

/**
 * The band's living scale (the Night Hall's living band, PR 2b, after the winning prototype "The Scale Awakens" and
 * its "Spec 6.2 draft"): Maat's scale beside the band's heading, the feather of the rules in one pan and a recorded
 * order in the other, a market clock at the pivot with the nine check lamps over its crown. It replays the record, one
 * recorded Decision every 8 s: the order comes down into its pan, the hand turns to the New York minute the block was
 * made, the lamps light as the vault ran its checks, and the beam answers: level for an allowed trade or a bill, the
 * order thrown up for a refusal.
 *
 * Rendered here, on the server, as the still frame of Decision 3 (the featured line's default, Claude's Thanksgiving
 * refusal): the static HTML, no-JS and reduced motion show it fully posed, and it is the first paint for every visitor.
 * Only the motion hydrates (HallScaleMotion), and only once the band nears the viewport from md, so a phone, where the
 * band has no room for a stage (amendment 1, section 1.5), loads none of it. Every piece is absolutely placed in a box
 * of fixed height and moved by transform and opacity alone, so it never shifts the layout. The caption's words are the
 * record's (lib/sigil/scale.ts); the label says it is a replay.
 */
export function HallScale() {
  const row = STILL_ROW;
  const dash = sessionDash(row.session);
  return (
    <div data-hs="" data-n={row.n} data-weigh={row.kind} className="hs relative hidden md:block">
      <div className="hs-box relative">
        <div aria-hidden="true" className="hs-flood pointer-events-none">
          <i data-flood="allowed" />
          <i data-flood="refused" />
          <i data-flood="bill" />
        </div>
        <div aria-hidden="true" className="hs-scene">
          <svg focusable="false" className="hs-hanger" width={2} height={Y - LR - 8} style={{ left: X - 1 }}>
            <line x1="1" x2="1" y1="0" y2="100%" />
          </svg>
          <i data-hs-bloom="" className="hs-bloom" style={{ left: X - 80, top: Y - 80 }} />
          <div data-hs-beam="" className="hs-beam" style={{ left: X - B, top: Y - 6, width: 2 * B, transform: beamTransform(restState(row.kind === "refused")) }}>
            <svg focusable="false" viewBox={`0 0 ${2 * B} 12`} width={2 * B} height={12} overflow="visible">
              <path d={`M0 4.8L${B} 2L${2 * B} 4.8V7.2L${B} 10L0 7.2Z`} />
              <path d={`M0 4.8L${B} 2L${2 * B} 4.8`} className="hs-shine" />
              <circle cx="0" cy="6" r="4" />
              <circle cx={2 * B} cy="6" r="4" />
            </svg>
          </div>
          <Pan side={0} row={row} />
          <Pan side={1} row={row} />
          <svg focusable="false" className="hs-dial" viewBox={`0 0 ${2 * R + 4} ${2 * R + 4}`} width={2 * R + 4} height={2 * R + 4} style={{ left: X - R - 2, top: Y - R - 2 }}>
            <circle cx={R + 2} cy={R + 2} r={R} className="hs-face" />
            {/* The 24 hour ticks, and longer ones every six hours, drawn as the dashes of two circles: noon at the top. */}
            <circle cx={R + 2} cy={R + 2} r={R - 2.5} pathLength={24} className="hs-ticks" />
            <circle cx={R + 2} cy={R + 2} r={R - 4} pathLength={4} className="hs-ticks hs-ticks-6" />
            <circle
              data-hs-arc=""
              cx={R + 2}
              cy={R + 2}
              r={R - 9}
              pathLength={1440}
              transform={`rotate(-90 ${R + 2} ${R + 2})`}
              className="hs-arc"
              style={{ strokeDasharray: dash.array, strokeDashoffset: dash.offset }}
            />
            <circle cx={R + 2} cy={R + 2} r={2.5} className="hs-hub" />
          </svg>
          <i data-hs-hand="" className="hs-hand" style={{ left: X - 1, top: Y - (R - 6), height: R - 6, rotate: `${minuteAngle(row.minute)}deg` }} />
          {/* The nine check lamps on an arc over the clock's crown, 18 degrees apart (app/globals.css turns each by its --i). */}
          <div className="hs-lamps" style={{ left: X, top: Y, "--lr": `${-LR}px` } as CSSProperties}>
            {[...row.ticks].map((t, i) => (
              <i key={i} data-hs-lamp="" data-t={t} className="hs-lamp" style={{ "--i": i - 4 } as CSSProperties}>
                <i />
              </i>
            ))}
          </div>
        </div>
        <p className="hs-label">Replay of the record</p>
        <button type="button" data-hs-pause="" hidden className="hs-pause">
          Pause replay
        </button>
      </div>
      <p data-hs-cap="" className="hs-cap">
        <span data-hs-said="">{glue(row.said)}</span>{" "}
        <span>
          <span data-hs-market="">{row.market ? `${glue(row.market)} ` : ""}</span>
          {/* The separator fades in with the answer, so the line never ends on a lone "·" while the scale weighs. */}
          <span data-hs-verdict="">
            <span data-hs-sep="">{row.market ? "· " : ""}</span>
            <span data-hs-answer="">{glue(row.answer)}</span>
          </span>
        </span>
      </p>
      <HallScaleMotion rows={SCALE_ROWS} />
    </div>
  );
}
