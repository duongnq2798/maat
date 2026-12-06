import { type Film as FilmContent, FILM } from "@/content/film";
import { FILM_ID, FILM_KICKER, FILM_NUMBER, FILM_PATH, FILM_READOUT } from "@/content/film-section";
import { FilmPoster } from "./FilmPoster";
import { PaperSection } from "./PaperSection";

/**
 * The film band, `#film`, under the hero after "On the record" (spec 2026-11-27, landing "explain in 10 seconds",
 * section 2, amended by spec 2026-11-28 section 2). The site
 * serves the cut itself: the player has controls, no autoplay, and preload="none", so the browser fetches no byte of the
 * cut, and plays no sound, until the visitor presses play. Before that it shows the poster, a frame of the Thanksgiving
 * refusal; a video poster is not an <img>, so the landing still uses no raster image. Since 2026-11-30 (the redesign's
 * trim "the film poster on view") the static HTML names no poster: FilmPoster sets it once the player is within a screen
 * of view, so a visitor who never scrolls that far fetches none of it. The player keeps its 16:9 box either way, so the
 * poster arriving moves nothing, and the box is ink until then: a deep link to #film shows a dark player at rest (Chrome
 * draws its own grey panel until hydration, then the ink box), then the poster, never a white box. Two WebVTT tracks,
 * both off by
 * default: the captions track captions the sound, the voice-over, at the top of the picture, clear of the captions
 * burned in at the bottom; the descriptions track repeats that on-screen text for screen readers and search. A YouTube
 * link shows only once `youtubeUrl` is set, as plain text: no iframe and no click-to-load facade, so nothing loads from
 * Google before a click.
 *
 * Since the paper redesign's alignment fix it stands on the second layer's skeleton like 01, 03 and 04
 * (PaperSection): the ink rule with "02 The film" and the link to the Decision the film shows, then the grid. From
 * 961 px the heading, the lede and the readout of that Decision take the left column, the player the right, and the
 * disclosure sits at the text column's foot, so both columns end together; one column on a phone, the heading, then the
 * player, then the words.
 */
export function Film({ film = FILM }: { film?: FilmContent }) {
  return (
    <PaperSection id={FILM_ID} n={FILM_NUMBER} kicker={FILM_KICKER} path={FILM_PATH}>
      <div className="ps-grid fm-grid">
        <div className="ps-text">
          <h2 id={`${FILM_ID}-title`} className="ps-h2" data-reveal="">
            {film.title}, <span data-tone="yes">in {film.length}.</span>
          </h2>
          <p id="film-caption" data-film-caption="" className="ps-lede" data-reveal="">
            {film.caption}
          </p>
          <dl className="ps-readout fm-readout" data-film-readout="" data-reveal="">
            {FILM_READOUT.map((r) => (
              <div key={r.k}>
                <dt>{r.k}</dt>
                <dd data-tone={r.tone}>{r.v}</dd>
              </div>
            ))}
          </dl>
          <p className="fm-src ps-push" data-reveal="">
            <span data-film-disclosure="">{film.disclosure}</span>
            {film.youtubeUrl ? (
              <>
                {" · "}
                <a data-film-youtube="" href={film.youtubeUrl}>
                  Watch on YouTube
                  <span aria-hidden="true"> →</span>
                </a>
              </>
            ) : null}
          </p>
        </div>
        <video
          controls
          preload="none"
          playsInline
          src={film.video}
          width={1280}
          height={720}
          aria-labelledby={`${FILM_ID}-title`}
          aria-describedby="film-caption"
          className="fm-video block aspect-video h-auto w-full rounded-[20px] border border-line bg-ink"
        >
          <track kind="captions" src={film.captions} srcLang="en" label="English" />
          <track kind="descriptions" src={film.onScreenText} srcLang="en" label="English, on-screen text" />
        </video>
        <FilmPoster src={film.poster} />
      </div>
    </PaperSection>
  );
}
