import { RecordedSigilMark } from "@/components/ui/Sigil";
import { decisionPath } from "@/content/decision-numbers";
import { RECORDED_SIGILS } from "@/lib/sigil/record";

/** The recorded Decisions' sigils in paper tone, each linking its /ledger page, for the docs page on the grammar. */
export function SigilFigure() {
  return (
    <ul className="not-prose my-6 grid list-none grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-4 p-0">
      {RECORDED_SIGILS.map((s) => (
        <li key={s.n} className="m-0">
          <a href={decisionPath(s.n)} aria-label={s.name} className="flex flex-col items-center gap-2 rounded-lg border border-fd-border p-3 no-underline">
            <RecordedSigilMark sigil={s} tone="paper" size={96} />
            <span className="text-sm font-medium text-fd-foreground">Decision {s.n}</span>
            <span className="text-center text-xs text-fd-muted-foreground">{s.verdict}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}
