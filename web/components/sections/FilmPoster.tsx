"use client";

import { useEffect } from "react";

/**
 * Gives the film band's <video> its poster once the player is within a screen of view (2026-11-30, the redesign's trim
 * "the film poster on view"). The poster, a 52 KB WebP, was the largest file the landing fetched on arrival, at about
 * 208 ms, though the band sits screens below the first one; the static HTML now names no poster, so the first paint
 * fetches none. One IntersectionObserver watches the player, with a margin of one screen above and below it (rootMargin
 * "100% 0px"), and stops at the first hit. Every browser Next 16 builds for has one; where it is missing (jsdom), the
 * player keeps its plain box, as it does before the poster arrives, and still plays. Renders nothing. It is kept this
 * small on purpose, since the landing's gzip budget counts every byte of it.
 */
export function FilmPoster({ src }: { src: string }) {
  useEffect(() => {
    const video = document.querySelector<HTMLVideoElement>("[data-film-video]");
    if (!video || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          video.poster = src;
          io.disconnect();
        }
      },
      { rootMargin: "100% 0px" },
    );
    io.observe(video);
    return () => io.disconnect();
  }, [src]);
  return null;
}
