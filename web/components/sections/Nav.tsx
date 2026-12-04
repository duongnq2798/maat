import type { ReactNode } from "react";
import { NavBar, NavDock } from "@/components/live/NavDock";
import { Mark } from "@/components/ui/Mark";
import { ASK_OPEN } from "@/content/ask-open";
import { SITE } from "@/lib/site";

/**
 * Pages first (spec 2026-11-23 section 2, decision 3): the bar and the phone menu list the same pages, and none of the
 * landing's sections. /now and /gap-index are the pages that change from one visit to the next; /ledger is the mainnet
 * vault's every Decision.
 */
const PAGES = [
  { href: "/now", label: "Now" },
  { href: "/gap-index", label: "Gap Index" },
  { href: "/ledger", label: "Ledger" },
] as const;

/** Linked after Ledger, in the bar and in the menu, only once the owner's switch has opened /ask. */
const ASK_PAGES = [
  { href: "/ask", label: "Ask" },
  { href: "/proof", label: "Proof" },
] as const;

const DOCS = { href: SITE.docsUrl, label: "Docs" } as const;

/** The repository link's words, the same in the pill and at the foot of the phone menu. */
const GITHUB = "View on GitHub";

/**
 * The site's top bar, in NavBar: white, and pinned from lg. On the landing (`onLanding`) the home link goes to the top
 * of the page and the bar docks the page's live reading once the hero has scrolled away; elsewhere the home link goes
 * to the landing. Below 800 px the links give way to a Menu disclosure, a <details>, so it opens without JavaScript; it
 * lists the same pages and, under them, the repository, whose pill the bar shows only from 800 px (spec 2026-11-28,
 * landing "a calmer first screen", section 3, which set 721 px before Ask and Proof joined the bar; with them the row
 * needs 772 px): on a phone or a small tablet the bar holds the wordmark and Menu alone, on one row even at 360 px.
 * `askOpen` is the owner's switch, content/ask-open.ts: while it is off, the nav links neither /ask nor /proof. `plate` goes before the first link: /gap-index, which reads no chain, puts its unlit docked plate there.
 */
export function Nav({ onLanding = true, askOpen = ASK_OPEN, plate }: { onLanding?: boolean; askOpen?: boolean; plate?: ReactNode }) {
  const pages = [...PAGES, ...(askOpen ? ASK_PAGES : []), DOCS];
  return (
    <NavBar>
      {/* On the landing the bar shares the hero's 1568 px frame (components/sections/hero-css.ts), so the mark stands over
        the H1 at every width; every other page keeps the wrap its own content uses. */}
      <nav aria-label="Main" className={`${onLanding ? "frame" : "wrap"} flex flex-wrap items-center justify-between gap-3 py-[18px]`}>
        <a href={onLanding ? "#top" : "/"} aria-label="Maat home" className="flex items-center gap-2.5 text-ink">
          <Mark />
          <span className="text-[21px] font-semibold tracking-[-0.03em]">maat</span>
        </a>
        <div className="flex flex-wrap items-center gap-1">
          {plate}
          {pages.map((l) => (
            <a key={l.href} href={l.href} className="navlink max-[800px]:hidden">
              {l.label}
            </a>
          ))}
          <details data-phone-menu="" className="relative min-[800px]:hidden">
            <summary className="navlink flex min-h-11 cursor-pointer list-none items-center gap-1.5 [&::-webkit-details-marker]:hidden">
              Menu
              <span aria-hidden="true" className="text-[11px] text-ink-2">
                ▾
              </span>
            </summary>
            <div className="absolute right-0 top-full z-40 mt-2 flex w-52 flex-col gap-1 rounded-[14px] border border-line bg-white p-1.5 shadow-[0_18px_40px_-18px_color-mix(in_srgb,var(--color-ink)_35%,transparent)]">
              <ul aria-label="Pages" className="m-0 flex list-none flex-col gap-0.5 p-0">
                {pages.map((l) => (
                  <li key={l.href}>
                    <a href={l.href} className="flex min-h-11 items-center rounded-[10px] px-3 py-2.5 text-[15px] text-ink hover:bg-line-soft">
                      {l.label}
                    </a>
                  </li>
                ))}
              </ul>
              <div className="border-t border-line pt-1">
                <a href={SITE.repoUrl} className="flex min-h-11 items-center gap-1.5 rounded-[10px] px-3 py-2.5 text-[15px] font-medium text-ink hover:bg-line-soft">
                  {GITHUB}
                  <span aria-hidden="true"> ↗</span>
                </a>
              </div>
            </div>
          </details>
          <a href={SITE.repoUrl} className="pill-dark ml-2 px-[18px] py-[11px] max-[800px]:hidden">
            {GITHUB}
            <span aria-hidden="true"> ↗</span>
          </a>
          {onLanding ? <NavDock /> : null}
        </div>
      </nav>
    </NavBar>
  );
}
