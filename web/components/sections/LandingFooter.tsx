import { SITE } from "@/lib/site";

/**
 * The landing's project links (paper redesign, PLAN section 2, "Footer"): the pages a visitor can go on to, the agent
 * skill the docs' builders' section explains (/skill.md), and the project's code and account.
 */
export const LANDING_LINKS = [
  { href: "/ledger", label: "Ledger" },
  { href: "/proof", label: "Proof" },
  { href: SITE.docsUrl, label: "Docs" },
  { href: "/gap-index", label: "Gap Index" },
  { href: "/try", label: "Simulator" },
  { href: "/skill.md", label: "Agent skill" },
  { href: SITE.repoUrl, label: "GitHub" },
  { href: SITE.xUrl, label: `X ${SITE.xHandle}` },
] as const;

/**
 * The landing's footer, on paper (PLAN section 2): the tagline, the project links, then the disclosure in bold
 * (SITE.footerLine, which the first screen's fine print opens with too) before the full disclaimer. 06 #ask above it
 * holds the landing's last call to act, so the footer holds none. The other pages keep the site footer
 * (components/sections/Footer.tsx). Its rules ship with the second layer's (./section-css.ts).
 */
export function LandingFooter() {
  return (
    <footer className="lf">
      <p className="lf-tag">{SITE.tagline}</p>
      <ul aria-label="Project links" className="lf-links">
        {LANDING_LINKS.map((l) => (
          <li key={l.label}>
            <a href={l.href}>{l.label}</a>
          </li>
        ))}
      </ul>
      <p className="lf-fine">
        <b>{SITE.footerLine}</b> {SITE.disclaimer}
      </p>
    </footer>
  );
}
