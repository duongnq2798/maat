import type { ReactNode } from "react";

interface Props {
  /**
   * A mono caps label over the title. Since the landing's second pass (redesign "One balance", Q8, 30 Nov) the landing
   * keeps about three: a section whose title already says what it is goes without one.
   */
  eyebrow?: string;
  title: ReactNode;
  lead?: ReactNode;
  /** "split": eyebrow and title left, lead right (stacks when narrow). "stack": all in one column. */
  layout?: "split" | "stack";
  id?: string;
  /** The title's heading level: 2 in a page's section, 1 where the section is the page (/try). */
  level?: 1 | 2;
}

export function SectionHeading({ eyebrow, title, lead, layout = "stack", id, level = 2 }: Props) {
  const Heading = level === 1 ? "h1" : "h2";
  const head = (
    <>
      {eyebrow ? <span className="eyebrow">{eyebrow}</span> : null}
      <Heading id={id} className="h2">
        {title}
      </Heading>
    </>
  );
  if (layout === "split") {
    return (
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,440px),1fr))] items-end gap-x-16 gap-y-6">
        <div className="flex flex-col gap-[18px]">{head}</div>
        {lead ? <p className="lead">{lead}</p> : null}
      </div>
    );
  }
  return (
    <div className="flex max-w-[820px] flex-col gap-[18px]">
      {head}
      {lead ? <p className="lead">{lead}</p> : null}
    </div>
  );
}
