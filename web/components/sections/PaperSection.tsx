import type { ReactNode } from "react";
import { PaperSectionMotion } from "./PaperSectionMotion";
import { SECTION_CSS } from "./section-css";

/**
 * The rules, as one element every section renders: React hoists it into the <head> once by its href, and the React
 * payload writes one element seen again as a reference to the first, where six copies of the rules weighed about 1.2 KB
 * of gzip in the landing.
 */
const SECTION_STYLE = (
  <style href="paper-section" precedence="default">
    {SECTION_CSS}
  </style>
);

/** A section's path link on the right of its rule: a page that holds more of the same. */
export interface SectionPath {
  label: string;
  href: string;
  arrow: string;
}

/**
 * One numbered section of the landing's second layer (paper redesign, PLAN section 2, "Second layer: one skeleton"):
 * the 1 px ink rule, a mono kicker with its number ("01 The record") and a blue path link on the right, then the
 * section's own grid, whose H2 carries the id `${id}-title` that names the section. Rendered on the server; its one
 * island, PaperSectionMotion, plays the section's one-shot reveals and figure the first time they are seen. The rules
 * (./section-css.ts) are hoisted into the landing's <head> once, however many sections render them.
 */
export function PaperSection({
  id,
  n,
  kicker,
  path,
  children,
}: {
  id: string;
  n: string;
  kicker: string;
  path: SectionPath;
  children: ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} data-paper-section="" className="ps">
      {SECTION_STYLE}
      <div className="ps-meta">
        <p className="m-0">
          <b>{n}</b> {kicker}
        </p>
        <a href={path.href} className="tap">
          {path.label}
          {/* A no-break space ties the arrow to the last word, so it never wraps onto a line alone. */}
          <span aria-hidden="true">{` ${path.arrow}`}</span>
        </a>
      </div>
      {children}
      <PaperSectionMotion />
    </section>
  );
}
