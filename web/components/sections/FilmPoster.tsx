"use client";

import { useEffect } from "react";

/** How far ahead of the screen the poster starts to load: one screen's height above it and below it. */
export const POSTER_ROOT_MARGIN = "100% 0px";

/**
 * Gives the film band's <video> its poster once the player is within a screen of view (2026-11-30, the redesign's trim
 * "the film poster on view"). The poster, a 52 KB WebP, was the largest file the landing fetched on arrival, at about
 * 208 ms, though the band sits screens below the first one; the static HTML now names no poster, so the first paint
 * fetches none. One IntersectionObserver watches the player and stops at the first hit. Where IntersectionObserver is
 * missing, the poster is set at once. Renders nothing.
 */
export function FilmPoster({ src }: { src: string }) {
  useEffect(() => {
    const video = document.querySelector<HTMLVideoElement>("[data-film-video]");
    if (video === null) return;
    if (typeof IntersectionObserver === "undefined") {
      video.poster = src;
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        video.poster = src;
        io.disconnect();
      },
      { rootMargin: POSTER_ROOT_MARGIN },
    );
    io.observe(video);
    return () => io.disconnect();
  }, [src]);
  return null;
}
