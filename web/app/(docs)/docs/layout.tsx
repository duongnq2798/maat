import { DocsLayout } from "fumadocs-ui/layouts/docs";
import type { ReactNode } from "react";
import { Mark } from "@/components/ui/Mark";
import { source } from "@/lib/docs-source";
import { SITE } from "@/lib/site";

/**
 * The docs header (logo, search, GitHub, X; the logo goes back to the site's home page, as on every other page) and the sidebar by section, with the theme toggle in its footer. The
 * license and the disclaimer close every page instead (app/(docs)/docs/[[...slug]]/page.tsx).
 */
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <DocsLayout
      tree={source.getPageTree()}
      nav={{
        title: (
          <>
            <Mark size={24} />
            <span>{SITE.name} Docs</span>
          </>
        ),
        url: "/",
      }}
      sidebar={{ prefetch: false }}
      githubUrl={SITE.repoUrl}
      links={[
        { text: "Home", url: "/" },
        { text: SITE.xHandle, url: SITE.xUrl, external: true },
      ]}
    >
      {children}
    </DocsLayout>
  );
}
