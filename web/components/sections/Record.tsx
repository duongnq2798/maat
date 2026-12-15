import { SigilUse } from "@/components/ui/Sigil";
import {
  RECORD_H2,
  RECORD_KICKER,
  RECORD_LEGEND,
  RECORD_LOOP,
  RECORD_NUMBER,
  RECORD_PATH,
  RECORD_SENDERS,
  RECORD_TILES,
  type RecordTile,
} from "@/content/record-section";
import { PaperSection } from "./PaperSection";
import { tapeMarkId } from "./RecordTape";

/**
 * One recorded Decision: its own mark, drawn from its transaction hash, and its words, a link to its page. The number
 * reads "Decision n" to a screen reader and the time names New York, so the link's name says everything the tile shows.
 */
function Tile({ tile }: { tile: RecordTile }) {
  return (
    <li>
      <a href={tile.href} className="rc-tile" data-tile="" data-n={tile.n} data-kind={tile.kind}>
        {/* The tape at the top of the page draws this mark in the same tone; the tile draws its lines again rather than
            sending them twice. */}
        <SigilUse kind={tile.sigil.kind} partsId={tapeMarkId(tile.n)} size={76} />
        <span className="min-w-0">
          <span className="rc-k">
            <span aria-hidden="true">№</span> <span className="sr-only">Decision</span> {`${tile.n} · ${tile.when}`}{" "}
            <span className="sr-only">New York,</span>
          </span>{" "}
          <span className="rc-v" data-tile-line="" data-tone={tile.tone}>
            {tile.line}
          </span>{" "}
          <span className="rc-what">{tile.what}</span>{" "}
          <span className="rc-who" data-tile-who="">
            {tile.who}
          </span>
        </span>
      </a>
    </li>
  );
}

/**
 * 01 #record, under the hero (paper redesign, PLAN section 2, "01 #record"; amendment 2, ruling M1): the record on
 * paper, where the night band stood. On the left, the H2 that counts the answers and the refusals in words, the legend
 * of the marks, who sent the Decisions (a 2 x 2 readout), and the treasury loop's heading with the first bill and the
 * sealed reasons (ruling R1, folded in here). On the right, every recorded Decision as a tile linking to its page, in
 * a 3 x 3 grid of hairline cells; one column on a phone. From 961 px the left column's last part sits at its foot, so
 * both columns end together. Everything is computed at build time from the committed record (content/record-section.ts).
 *
 * The marks stamp in once, the first time the tiles are seen (PaperSectionMotion); the static HTML is the final frame.
 */
export function RecordSection() {
  const L = RECORD_LEGEND;
  return (
    <PaperSection id="record" n={RECORD_NUMBER} kicker={RECORD_KICKER} path={RECORD_PATH}>
      <div className="ps-grid rc-grid">
        <div className="ps-text">
          <h2 id="record-title" className="ps-h2" data-reveal="">
            {RECORD_H2.lead} <span data-tone="no">{RECORD_H2.no}</span>
          </h2>
          <p className="ps-lede" data-reveal="">
            {L.before}
            <span data-tone="yes">{L.yes}</span>
            {L.mid}
            <span data-tone="no">{L.no}</span>
            {L.after}
            <span data-tone="bill">{L.bill}</span>
            {L.end}
          </p>
          <dl className="ps-readout ps-push" data-senders="">
            {RECORD_SENDERS.map((s) => (
              <div key={s.kind} data-sender={s.kind}>
                <dt>{s.label}</dt>
                <dd>{s.n}</dd>
              </div>
            ))}
          </dl>
          <div className="rc-loop" data-reveal="" data-loop="">
            <h3 className="rc-h3">{RECORD_LOOP.title}</h3>
            <p className="rc-note">
              {RECORD_LOOP.bill} {RECORD_LOOP.sealed}
            </p>
          </div>
        </div>
        <ol className="rc-tiles" aria-label="Every recorded Decision, oldest first" data-stamps="">
          {RECORD_TILES.map((t) => (
            <Tile key={t.n} tile={t} />
          ))}
        </ol>
      </div>
    </PaperSection>
  );
}
