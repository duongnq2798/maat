/**
 * Neutral text as wide as `text`, for a copy that is laid out invisible to hold a place (LatestSlot, SenderSlot). The
 * static HTML carries that copy too, and a crawler, a link preview or an AI summariser reads it as text: a hidden card
 * that read "Refused · Pool price too far from oracle" claimed a refusal the vault never logged (story plan P0-1,
 * 3 Dec). The filler keeps every space and punctuation mark where it was, so it breaks into lines where the text
 * would, and puts one letter of the same width class in place of each letter: "Refused" is "Hntnnnn". A digit or a
 * dollar sign becomes "H", a little wider, so no amount, count or code number is left in it ("$1.00" is "HH.HH").
 *
 * Measured in Chromium against the strings the card holds (its intent, its widest verdict chip, its Basescan note and
 * source line), at the card's sizes and weights: in Geist and in Arial, the face of Geist's metric-matched fallback,
 * the filler is never narrower than the text, and at most about 5% wider (the note: +31 px over 679 px in Geist). On
 * /ledger with JavaScript off, from 320 to 1440 px in 8 px steps, the place it holds was never shorter than before and
 * one line taller at about one width in nine, so nothing under it moves when the card lands. In a monospace face
 * every character is as wide as any other, so there the filler is exactly as wide.
 */
export function filler(text: string): string {
  return text.replace(/[A-Za-z0-9$]/g, (c) => {
    if (/[ijl]/.test(c)) return "l";
    if (/[frt]/.test(c)) return "t";
    if (/[mw]/.test(c)) return "m";
    if (/[a-z]/.test(c)) return "n";
    if (/[IJ]/.test(c)) return "I";
    if (/[MW]/.test(c)) return "M";
    return "H";
  });
}
