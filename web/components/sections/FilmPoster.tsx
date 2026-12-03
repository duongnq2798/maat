"use client";

import { useEffect } from "react";

/**
 * Gives the film band's <video> its poster once the player is within a screen of view (2026-11-30, the redesign's trim
 * "the film poster on view"). The poster, a 52 KB WebP, was the one image the landing fetched on arrival, at about
 * 208 ms in the audit, though the band sits screens below the first one; the static HTML now names no poster, so the
 * first paint fetches none. One IntersectionObserver watches the player, with a margin of one screen (rootMargin "100%";
 * only the top and bottom edges matter on a page that never scrolls sideways), and stops at the first hit. Every browser
 * Next 16 builds for has one; where it is missing (jsdom), the player keeps its ink box, as it does before the poster
 * arrives, and still plays. Renders nothing.
 *
 * Film renders it right after the player, inside `#film`, so the player is in the document when the effect runs. It
 * is this terse on purpose: the landing's gzip budget counts every byte of it (a client component with one effect
 * costs about 50 B before any logic).
 */
export function FilmPoster({ src }: { src: string }) {
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const video = document.querySelector<HTMLVideoElement>("#film video")!;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry!.isIntersecting) {
          video.poster = src;
          io.disconnect();
        }
      },
      { rootMargin: "100%" },
    );
    // The first play lifts the night landing's print of the poster (app/globals.css), for good.
    const played = () => video.setAttribute("data-played", "");
    video.addEventListener("play", played, { once: true });
    io.observe(video);
    return () => {
      io.disconnect();
      video.removeEventListener("play", played);
    };
  }, [src]);
  return null;
}
