# Owner clips

Drop the Basescan screen recordings here, as `.mp4`, `.mov`, `.webm` or `.mkv`. Two are for the 100 s film:

- `basescan-decision-log`: a `Decision` event in the `MandateVault`'s Events tab (beat 2);
- `basescan-input-utf8`: an agent Decision's input data viewed as UTF-8 (beat 4).

One is for the promo:

- `basescan-success-note`: a refused Decision's transaction on Basescan reading Success, beside the site's note that
  a no is recorded, not reverted, once `fix/basescan-success-note` is live.

git ignores every other file in this folder, so a recording is never committed. `film/README.md` says how to record
the film's two and how to render.

## Recording the promo's clip

The promo's never-in-frame rules read page text, and a recording has none, so nothing checks its frames but you.
Record it so that it shows only the page:

1. Use a browser window logged out of Basescan, with no extension icons, in a fresh profile or a guest window.
2. Set the browser's zoom to 150% or more, so Success and the note stay readable in the 9:16 cut on a phone.
3. Record the page's content only: no tab bar, no address bar, no bookmarks, no taskbar, no file path and no account
   or user name in frame. Crop to the content in the recorder, or give the clip's screen a `crop` in
   `film/lib/promo.mjs`.
4. Keep it at least as long as its shot (5 s), so it never holds its last frame.
5. Watch every frame of it. Then, and only then, pass `--clip-reviewed` to `film/promo/capture.mjs --final`.
