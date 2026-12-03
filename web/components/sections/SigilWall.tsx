import { ClaudeWords } from "@/components/ui/ClaudeWords";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { RecordedSigilMark } from "@/components/ui/Sigil";
import { REASON_LABEL } from "@/content/reasons";
import { RECORD_EYEBROW, RECORD_LEAD, RECORD_LINKS, RECORD_SENDER, RECORD_TITLE, type RecordMoment } from "@/content/record";
import { DECISIONS } from "@/content/weighbook";
import { FEATURED, RECORD_BLOCK_LABEL, WALL_LEAD, WALL_TILES, type WallTile } from "@/lib/sigil/wall";
import { SpecPlate } from "./SpecPlate";
import { WallFeature } from "./WallFeature";
import { WallNewer } from "./WallNewer";

/** A tile's verdict word, in its lamp's lit colour; a bill's "Paid" stays plain, never blue. */
const WORD_COLOUR: Readonly<Record<WallTile["kind"], string>> = {
  refused: "text-refuse-lit",
  allowed: "text-pass-lit",
  bill: "text-lcd",
};

/** A reason's code as the tile prints it, "(MARKET_CLOSED)", with a break allowed after each underscore. */
function Code({ code }: { code: string }) {
  const parts = code.split("_");
  return parts.map((part, i) => (i < parts.length - 1 ? [`${part}_`, <wbr key={i} />] : part));
}

/**
 * One recorded Decision: its mark and its words, a link to its own page. The verdict is whole at every width, in the
 * lexicon's grammar. Below md the tiles fill the measure, two a row under 360 px and three from 360, each at least
 * 104 px wide and 206 px tall: "Refused ·", then the reason on two reserved lines, then its code in 11 px mono on two
 * reserved lines (a long code breaks after an underscore), then the sender at the foot. From md a tile is 224 px wide
 * and at least 212 px tall, the whole first line "word · reason" when it fits. A tile grows rather than let a word out,
 * and a row's tiles grow with it, so the wall holds any reason the vault can give. The link's name carries the verdict
 * in full, the tile's sender word and the date in New York, in the tile's order, so the name holds every word the tile
 * shows (WCAG 2.5.3). The tile's border, ground and outline are .wall-tile's (app/globals.css).
 */
function Tile({ tile }: { tile: WallTile }) {
  return (
    <li className="flex min-w-0 shrink-0 basis-[calc(50%-4px)] min-[360px]:basis-[calc((100%-16px)/3)] md:basis-auto">
      <a
        href={tile.href}
        aria-label={tile.name}
        data-sigil-tile=""
        data-kind={tile.kind}
        data-feature={tile.feature ?? undefined}
        className="wall-tile flex min-h-[206px] w-full min-w-0 flex-col items-center px-1 pb-2.5 min-[390px]:px-1.5 pt-2.5 text-center md:min-h-[212px] md:w-[224px] md:pb-3 md:pt-3.5"
      >
        <RecordedSigilMark sigil={tile.sigil} tone="night" size={96} className="size-[72px] shrink-0 md:size-24" />
        <span className="mt-1.5 flex flex-1 flex-col md:mt-2">
          {/* The spaces between the lines are no flex items, so they take no room; they keep the tile's words apart where
              its text is read whole, as a voice user's tool and axe's label-content-name-mismatch read it. */}
          <span className="text-[13px] font-medium leading-4 md:text-[15px] md:leading-5">Decision {tile.n}</span>{" "}
          <span data-tile-verdict="" className={`text-[13px] font-semibold leading-4 md:text-[15px] md:leading-5 ${WORD_COLOUR[tile.kind]}`}>
            <span className="block md:inline md:whitespace-nowrap">{tile.word} ·</span>
            <span className="block min-h-8 max-md:[text-wrap:balance] md:inline md:min-h-0"> {tile.reason}</span>
          </span>{" "}
          <span data-tile-code="" className="min-h-7 font-mono text-[11px] leading-[14px] text-lcd-2 md:min-h-0 md:text-[13px] md:leading-[18px]">
            <Code code={tile.code} />
          </span>{" "}
          <span data-tile-sender="" className="mt-auto whitespace-nowrap text-[13px] leading-4 text-lcd-2 md:text-[15px] md:leading-5">
            {tile.sender}
          </span>
        </span>
      </a>
    </li>
  );
}

/**
 * One moment's story, as the record holds it: the vault's answer in the verdict grammar (the word at 24 px, 28 px from
 * sm; the reason at 17 px), who sent it, what happened, and Claude's words when Claude proposed it. The three stories
 * share one grid cell, so the cell is as tall as the tallest and swapping them moves nothing. Only Decision 3's is
 * visible until a tile 6 or 7 is pointed at or focused, from md (WallFeature and app/globals.css).
 */
function FeaturedLine({ moment, n }: { moment: RecordMoment; n: number }) {
  const refused = !moment.allowed;
  return (
    <div id={`record-featured-${moment.id}`} data-featured={moment.id} className="flex min-w-0 flex-col gap-3 [grid-area:1/1]">
      <p data-record-verdict={refused ? "refused" : "allowed"} data-reason={moment.reason} className="m-0 flex flex-col gap-1">
        <span className="font-mono text-[11px] text-label">DECISION {n}</span>{" "}
        <span>
          <span className={`text-[24px] font-semibold tracking-[-0.03em] sm:text-[28px] ${refused ? "text-refuse-lit" : "text-pass-lit"}`}>
            {refused ? "Refused" : "Allowed"}
          </span>
          {/* No-break spaces tie the separator to the word and the reason, so a narrow line breaks inside the reason or
              before the code, and never ends on "·". */}
          <span className="text-[17px] font-medium">{" · "}</span>
          <span className="text-[17px] font-medium">{REASON_LABEL[moment.reason]}</span>{" "}
          <span className="whitespace-nowrap font-mono text-[12px] text-ink-2">({moment.reason})</span>
        </span>
      </p>
      <p data-record-sender="" className="m-0 text-sm leading-[1.5] text-ink-2">
        {RECORD_SENDER[moment.sender]}
      </p>
      <p data-record-story="" className="m-0 text-[17px] font-medium leading-[1.45] tracking-[-0.01em] text-ink">
        {moment.story}
      </p>
      {moment.quote === undefined ? null : (
        <figure className="m-0 flex flex-col gap-2">
          <ClaudeWords text={moment.quote} />
          <figcaption className="text-[12px] text-label">Claude&apos;s words, carried in the transaction</figcaption>
        </figure>
      )}
    </div>
  );
}

/** The lead, with its two counts in words and marked. */
const LEAD = (
  <>
    <span data-record="decisions">{WALL_LEAD.decisions}</span>
    {RECORD_LEAD.afterN}
    <span data-record="refused">{WALL_LEAD.refused}</span>
    {RECORD_LEAD.end}
  </>
);

/**
 * "On the record", right under the hero (spec 2026-12-03, the Night Hall, section 4.2): every recorded Decision of the
 * mainnet vault as its mark, each drawn from its own transaction hash and linked to its page. It keeps the block's id,
 * heading id and place, so the anchors and the order pins hold.
 *
 * Under the wall, one featured line tells a story: Decision 3, the Thanksgiving refusal in Claude's own words, until a
 * visitor points at or focuses one of the two early-close probes, from md. Under it, one reserved row fills when the
 * landing's live read finds newer Decisions, and nothing moves. The links to every Decision and to the simulator, and
 * the spec plate, close the block. Rendered on the server: its only JS is two small islands, the reserved row's
 * (WallNewer) and the featured line's choice (WallFeature).
 */
export function SigilWall() {
  return (
    <section id="record" aria-labelledby="record-title" data-sigil-wall="">
      <div className="wrap flex flex-col gap-8 py-14 md:gap-10 md:py-24">
        <SectionHeading eyebrow={RECORD_EYEBROW} title={RECORD_TITLE} lead={LEAD} layout="split" id="record-title" />
        <ul
          aria-label="Every recorded Decision"
          className="m-0 mx-auto flex w-full list-none flex-wrap justify-center gap-2 p-0 md:max-w-[696px] md:gap-3 xl:max-w-[1168px]"
        >
          {WALL_TILES.map((t) => (
            <Tile key={t.n} tile={t} />
          ))}
        </ul>
        <div className="flex flex-col gap-2">
          <WallFeature first={FEATURED[0]!.moment.id}>
            {FEATURED.map(({ moment, n }) => (
              <FeaturedLine key={moment.id} moment={moment} n={n} />
            ))}
          </WallFeature>
          <WallNewer recorded={DECISIONS.total} block={RECORD_BLOCK_LABEL} />
        </div>
        <div className="flex flex-col gap-7 lg:flex-row lg:items-end lg:justify-between">
          <ul className="m-0 flex list-none flex-col gap-y-6 p-0 text-[15px] font-medium sm:flex-row sm:flex-wrap sm:gap-x-8">
            {RECORD_LINKS.map((l) => (
              <li key={l.href}>
                <a href={l.href} className="tap">
                  {l.label}
                  {/* A no-break space ties the arrow to the last word, so it never wraps onto a line alone. */}
                  <span aria-hidden="true">{" "}{l.arrow}</span>
                </a>
              </li>
            ))}
          </ul>
          <SpecPlate className="w-full lg:w-[calc(50%-2rem)]" />
        </div>
      </div>
    </section>
  );
}
