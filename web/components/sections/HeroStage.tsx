import { Fragment } from "react";
import { RecordedSigilMark } from "@/components/ui/Sigil";
import { EvidenceChip } from "@/components/ui/EvidenceChip";
import { FINDING_CAPTION } from "@/content/hero-finding";
import { SIGIL } from "@/lib/sigil/shape";
import {
  chipWidth,
  dayLine,
  dayTransforms,
  lampAt,
  panTransform,
  restTilt,
  SCENE,
  STAGE_POSED,
  type StageDecision,
  stageLine,
  stageWords,
} from "@/content/hero-stage";

const { cx: CX, cy: CY, lampR: LR, stamp: S } = SCENE;
const f1 = (n: number) => n.toFixed(1);

/** The order in the right pan: the ledger's line in a mono chip, and its short form for a phone (CSS shows one). */
function Order({ d }: { d: StageDecision }) {
  const long = chipWidth(d.chip, 14);
  const short = chipWidth(d.chipShort, 24);
  return (
    <g className="st-order" data-stage-order="" data-tone={d.tone}>
      <rect className="st-box st-long" x={f1(560 - long / 2)} y="276" width={f1(long)} height="34" rx="4" />
      <rect className="st-box st-short" x={f1(560 - short / 2)} y="270" width={f1(short)} height="44" rx="5" />
      <text className="st-t st-long" x="560" y="298.5" textAnchor="middle">
        {d.chip}
      </text>
      <text className="st-t st-short" x="560" y="300.5" textAnchor="middle">
        {d.chipShort}
      </text>
    </g>
  );
}

/**
 * Maat's scale, drawn in ink on paper (PLAN section 2, the stage): the Decision's own mark stamped at the crown, the nine
 * check lamps on an arc around it (pass ink, or Base Blue on a yes; the failing check ember; checks never reached an
 * empty ring), the beam on its post, the feather of the rules in the left pan and the order in the right. Posed at rest:
 * tipped back for a refusal, level for an allowed trade or a bill. Every part is placed by its attributes and an inline
 * transform, so the first paint is the final frame and the motion island (PR 3) moves only transform and opacity.
 */
function Scene({ d }: { d: StageDecision }) {
  const tilt = restTilt(d);
  const [ax, ay] = lampAt(0);
  const [bx, by] = lampAt(d.lamps.length - 1);
  return (
    <svg className="st-scale" viewBox={`0 0 ${SCENE.w} ${SCENE.h}`} focusable="false">
      <path className="st-arc" d={`M${f1(ax)} ${f1(ay)}A${LR} ${LR} 0 0 1 ${f1(bx)} ${f1(by)}`} />
      <g data-stage-lamps="" data-tone={d.tone}>
        {[...d.lamps].map((t, i) => {
          const [x, y] = lampAt(i);
          return (
            <g key={i} className="st-lamp" data-t={t}>
              <circle className="st-ring" cx={f1(x)} cy={f1(y)} r="6.5" />
              <circle className="st-dot" cx={f1(x)} cy={f1(y)} r="4" />
            </g>
          );
        })}
      </g>
      <circle className="st-blank" data-stage-blank="" cx={CX} cy={CY} r={f1((S * SIGIL.ringR) / SIGIL.box)} />
      <g className="st-stamp" data-stage-stamp="">
        <g transform={`translate(${CX - S / 2} ${CY - S / 2})`}>
          <RecordedSigilMark sigil={d.sigil} tone="paper" size={S} />
        </g>
      </g>
      <path className="st-ink" d={`M320 ${CY + 64}V190M320 203V342`} />
      <path className="st-fill" d="M292 342h56l12 13h-80z" />
      <path className="st-ground" d="M8 355H632" />
      <g className="st-beam" data-stage-beam="" style={{ transform: `rotate(${tilt.toFixed(4)}rad)` }}>
        <path className="st-bar" d="M80 193.2L320 190.5L560 193.2V198.8L320 201.5L80 198.8Z" />
        <circle className="st-fill" cx="80" cy="196" r="5.5" />
        <circle className="st-fill" cx="560" cy="196" r="5.5" />
      </g>
      <circle className="st-fill st-knuckle" cx="320" cy="196" r="8" />
      <g className="st-pan" data-stage-pan="0" style={{ transform: panTransform(tilt, 0) }}>
        <path className="st-chain" d="M80 196L24 312M80 196L136 312" />
        <g className="st-feather" transform="translate(76 309) rotate(-14) scale(1.12)">
          <path className="st-fill" d="M0 0C-10-22-9-48 0-74C9-48 10-22 0 0Z" />
          <path
            className="st-rib"
            d="M0 8V-70M0-14L-6.5-22M0-25L-7.5-34M0-36L-7-46M0-47L-5.5-56M0-58L-3.5-64M0-14L6.5-22M0-25L7.5-34M0-36L7-46M0-47L5.5-56M0-58L3.5-64"
          />
        </g>
        <path className="st-fill" d="M16 312Q80 350 144 312Z" />
      </g>
      <g className="st-pan" data-stage-pan="1" style={{ transform: panTransform(tilt, 1) }}>
        <path className="st-chain" d="M560 196L504 312M560 196L616 312" />
        <Order d={d} />
        <path className="st-fill" d="M496 312Q560 350 624 312Z" />
      </g>
    </svg>
  );
}

/** The day line: that New York day's 24 hours, the NYSE session as a Base Blue band, and the Decision's minute as a pin. */
function Day({ d }: { d: StageDecision }) {
  const day = dayLine(d);
  const t = dayTransforms(d);
  return (
    <div data-day="" className="st-day" aria-hidden="true">
      <p data-day-label="" className="st-day-k">
        {day.label}
      </p>
      <div className="st-day-bar">
        <i data-day-band="" className="st-day-band" style={{ transform: t.band }} />
        <span data-day-pin="" className="st-day-track" style={{ transform: t.pin }}>
          <i className="st-pin" data-tone={d.tone} />
          <b className="st-pin-t">{day.time}</b>
        </span>
      </div>
    </div>
  );
}

/**
 * The hero's stage (paper redesign, PLAN section 2, "Right column: the stage"; amendment 2): the Real chip, Maat's scale
 * weighing one recorded Decision, its caption (the mono line linking the Decision's page, the verdict word, two
 * sentences and the status line that says which check stopped it), the day line and the pair line. Server-rendered,
 * posed on the finding's refusal (Decision 3, Thanksgiving night): the static HTML, a no-JS reader and reduced motion
 * all see this frame, and it is every visitor's first paint. The H1 and every word here are final at first paint.
 *
 * The caption's rows keep their height whatever Decision they hold (min-heights in ./hero-css.ts), so the replay
 * (./HeroStageMotion.tsx, lib/motion/hero-scale.ts) never moves the layout. It moves only transform and opacity, and
 * writes the words of content/hero-stage.ts STAGE_MOTION, which come from the same functions as this frame's. The pair line is hidden on a desktop screen 820 px tall or less, so a 1280 x 800
 * screen keeps the tape in view.
 */
export function HeroStage({ d = STAGE_POSED, className }: { d?: StageDecision; className?: string }) {
  const words = stageWords(d);
  return (
    <figure data-stage="" data-n={d.n} data-weigh={d.tone} aria-labelledby="stage-cap" className={`stage ${className ?? ""}`}>
      <div className="st-top">
        <span data-stage-chip="" className="st-chip">
          <EvidenceChip surface="hero-stage" />
        </span>
        {/* WCAG 2.2.2: the replay's own Pause key. Hidden until the motion runs, and under reduced motion. */}
        <button type="button" data-stage-pause="" className="st-pause" hidden>
          Pause
        </button>
      </div>
      <div data-scale="" className="st-scene" aria-hidden="true">
        <i className="st-wash" data-tone={d.tone} />
        <Scene d={d} />
      </div>
      <figcaption id="stage-cap" className="st-cap">
        <p className="st-k">
          <a data-stage-link="" href={d.href}>
            {stageLine(d)}
          </a>
        </p>
        <div className="st-row">
          <p data-verdict="" data-tone={d.tone} className="st-verdict">
            {`${d.word}.`}
          </p>
          <div className="st-why">
            <p>
              <b data-stage-a="">{words.a}</b> <span data-stage-b="">{words.b}</span>
            </p>
            <p data-stage-status="" className="st-s">
              {/* Each clause is one unbreakable run, so a narrow column breaks the line at its dot, never inside "5–9". */}
              {words.s.split(" · ").map((run, i) => (
                <Fragment key={run}>
                  {i > 0 ? " · " : null}
                  <span className="st-run">{run}</span>
                </Fragment>
              ))}
            </p>
          </div>
        </div>
      </figcaption>
      <Day d={d} />
      <p data-pair="" className="st-pair">
        {FINDING_CAPTION}
      </p>
    </figure>
  );
}
