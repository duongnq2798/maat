import { Children, type ComponentProps, isValidElement, type ReactNode } from "react";
import { REASON_MEANING_DOCS } from "@/content/reason-docs";
import { REASON_LABEL, REASONS } from "@/content/reasons";
import { decisionEventSource, forkLedger, GROUP_OF, mandateTable } from "@/lib/docs/content-data";
import { forkEvalTable } from "@/lib/docs/fork-evals-table";
import { type FuzzCell, type FuzzTableData, fuzzTable } from "@/lib/docs/fuzz-table";
import { READER_PATHS, type ReaderPath } from "@/lib/docs/reader-paths";
import { tableLabel } from "@/lib/docs/rehype-places";
import { ScrollPre, ScrollRegion } from "./ScrollRegion";

export { READER_PATHS, type ReaderPath };

// Tables and cards the docs share with the landing page's data, so a page and the site never disagree. The rows
// and captions come from lib/docs/content-data.ts, which the Markdown copies of the pages print too. MarkdownTable
// holds the tables the pages write in Markdown; it is here, not in mdx.tsx, so a unit test renders it without mocking
// lib/docs-source, which mdx.tsx imports.

/**
 * A table that scrolls inside its own region on small screens, never the page; the region is a tab stop only while it
 * scrolls (ScrollRegion.tsx).
 */
function ScrollTable({ label, caption, children }: { label: string; caption?: ReactNode; children: ReactNode }) {
  return (
    <figure className="my-6">
      <ScrollRegion label={label} className="relative overflow-x-auto">
        <table className="my-0">{children}</table>
      </ScrollRegion>
      {caption ? <figcaption className="mt-2 text-sm text-fd-muted-foreground">{caption}</figcaption> : null}
    </figure>
  );
}

/** The text a node renders: its strings and numbers, and the text of each element's children. */
function textOf(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number" || typeof node === "bigint") return String(node);
  if (isValidElement<{ children?: ReactNode }>(node)) return textOf(node.props.children);
  return Array.isArray(node) ? node.map(textOf).join("") : "";
}

/** The text of each header cell of a table, in order. MDX hands a Markdown table's cells over as plain `th` and `td`. */
function headerCells(node: ReactNode): string[] {
  return Children.toArray(node).flatMap((child) => {
    if (!isValidElement<{ children?: ReactNode }>(child)) return [];
    if (child.type === "th") return [textOf(child.props.children).trim()];
    return child.type === "td" ? [] : headerCells(child.props.children);
  });
}

/** The place among the page's Markdown tables that lib/docs/rehype-places.ts gives each `table`. */
type TablePlace = { "data-table-index"?: number; "data-table-count"?: number };

/**
 * A Markdown table, in place of Fumadocs' own. It scrolls inside its own region on small
 * screens, never the page, and is a tab stop, named by its place on the page and its column headers (tableLabel), only
 * once the page has measured it wider than its box; until then, and without JavaScript, it is one (ScrollRegion.tsx).
 * Two tables with the same columns so get different names (axe landmark-unique). The classes are Fumadocs' own, and
 * prose-no-margin is how e2e/docs.spec.ts tells this region from a reference block's, so it checks a table's links.
 */
export function MarkdownTable({ "data-table-index": index, "data-table-count": count, ...props }: ComponentProps<"table"> & TablePlace) {
  const headers = headerCells(props.children).filter((h) => h !== "");
  return (
    <ScrollRegion label={tableLabel(index, count, headers)} className="relative my-6 overflow-auto prose-no-margin">
      <table {...props} />
    </ScrollRegion>
  );
}

/** Every refusal code with its enum id (OK is 0), its group, its plain label (the landing's until PLAN PR 5) and what it means. */
export function ReasonTable() {
  return (
    <ScrollTable label="Refusal codes">
      <thead>
        <tr>
          <th>Code</th>
          <th>Id</th>
          <th>Group</th>
          <th>In plain words</th>
          <th>Meaning</th>
        </tr>
      </thead>
      <tbody>
        {REASONS.map((code, i) => (
          <tr key={code}>
            <td>
              <a href={`/docs/concepts/refusal-codes#${code.toLowerCase()}`}><code>{code}</code></a>
            </td>
            <td>{i + 1}</td>
            <td>{GROUP_OF.get(code)}</td>
            <td>{REASON_LABEL[code]}</td>
            <td>{REASON_MEANING_DOCS[code]}</td>
          </tr>
        ))}
      </tbody>
    </ScrollTable>
  );
}

/** The default mandate, the same rows the landing page shows. */
export function MandateTable() {
  const { caption, rows } = mandateTable();
  return (
    <ScrollTable label="Default mandate" caption={caption}>
      <thead>
        <tr>
          <th>Setting</th>
          <th>Field</th>
          <th>Default</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.field}>
            <td>{r.label}</td>
            <td><code>{r.field}</code></td>
            <td>{r.value}</td>
          </tr>
        ))}
      </tbody>
    </ScrollTable>
  );
}

/** The Decision event as declared in contracts/src/IMandateVaultEvents.sol (parity-tested in test/facts.test.ts). */
export function EventSignature({ name }: { name: string }) {
  const source = decisionEventSource(name);
  return (
    // A tab stop only while it is wider than the column (ScrollRegion.tsx).
    <ScrollPre
      label={`${name} event declaration`}
      className="not-prose my-4 overflow-x-auto rounded-lg border border-fd-border bg-fd-muted px-4 py-3 font-mono text-[13px] leading-6 text-fd-foreground"
    >
      <code>{source}</code>
    </ScrollPre>
  );
}

/** The decisions the agent made in the fork run, as the fork ledger on /ledger shows them. */
export function ForkLedger() {
  const { caption, rows } = forkLedger();
  return (
    <ScrollTable label="Decisions from the fork run" caption={caption}>
      <thead>
        <tr>
          <th>Time (ET)</th>
          <th>Intent</th>
          <th>Decision</th>
          <th>Gas</th>
          <th>Note</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={`${r.time} ${r.intent}`}>
            <td>{r.time}</td>
            <td>{r.intent}</td>
            <td>{r.decision} (<code>{r.code}</code>)</td>
            <td>{r.gas}</td>
            <td>{r.note}</td>
          </tr>
        ))}
      </tbody>
    </ScrollTable>
  );
}

/**
 * A cell of a fuzz table. Long code (an address, a commit, a command) may break anywhere, so it wraps in its cell;
 * short code (a reason, an id) never breaks. An id sits under the text it names.
 */
/** Each word in its own no-wrap span, joined by spaces: the line breaks only between words. */
const unbrokenWords = (text: string) =>
  text.split(" ").map((w, i) => (
    <span key={i}>
      {i > 0 ? " " : ""}
      <span className="whitespace-nowrap">{w}</span>
    </span>
  ));

/** Plain text that may also break after an underscore, so a long refusal code such as INSUFFICIENT_BALANCE does not set its column's width. */
const underscoreBreaks = (text: string) =>
  text.includes("_")
    ? text.split(/(?<=_)/).map((part, i) => (
        <span key={i}>
          {i > 0 ? <wbr /> : null}
          {part}
        </span>
      ))
    : text;

function FuzzCellView({ cell }: { cell: FuzzCell }) {
  const text = cell.code ? (
    <code className={cell.wrap ? "wrap-anywhere" : "whitespace-nowrap"}>{cell.text}</code>
  ) : cell.words ? (
    unbrokenWords(cell.text)
  ) : (
    underscoreBreaks(cell.text)
  );
  const linked = cell.href ? <a href={cell.href}>{text}</a> : text;
  if (cell.sub !== undefined) {
    return (
      <>
        {linked}
        <span className="mt-1 block whitespace-nowrap text-fd-muted-foreground">{cell.sub}</span>
      </>
    );
  }
  if (cell.id === undefined) return linked;
  return (
    <>
      {linked}
      <span className="mt-1 block">
        <code className="whitespace-nowrap">{cell.id}</code>
      </span>
    </>
  );
}

/** A caption with each date ("2026-12-01") and block ("block 64,500,000") kept on one line. */
const captionText = (text: string) =>
  text.split(/(\d{4}-\d{2}-\d{2}|block [\d,]+)/).map((part, i) =>
    i % 2 === 1 ? (
      <span key={i} className="whitespace-nowrap">
        {part}
      </span>
    ) : (
      part
    ),
  );

/** A table of a committed run's rows (the differential fuzz, the fork evals); a sentence when it has no rows. */
function RunTable({ t }: { t: FuzzTableData }) {
  if (t.rows.length === 0) return <p>{captionText(t.empty)}</p>;
  return (
    <ScrollTable label={t.label} caption={captionText(t.caption)}>
      <thead>
        <tr>
          {t.head.map((h, j) => (
            <th key={h} className={t.numeric[j] ? "text-right" : undefined}>
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {t.rows.map((row, i) => (
          <tr key={i}>
            {row.map((cell, j) => (
              <td key={j} className={t.numeric[j] ? "text-right tabular-nums whitespace-nowrap" : undefined}>
                <FuzzCellView cell={cell} />
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </ScrollTable>
  );
}

/** One table of the differential-fuzz page, from the committed run (lib/docs/fuzz-table.ts). */
export function FuzzTable({ of }: { of: string }) {
  return <RunTable t={fuzzTable(of)} />;
}

/** One table of the fork-evals page, from the committed runs (lib/docs/fork-evals-table.ts). */
export function ForkEvalTable({ of }: { of: string }) {
  return <RunTable t={forkEvalTable(of)} />;
}

/** The docs home router. A path whose page has not shipped yet shows without a link, never as a dead one. */
export function RouterCards({ exists }: { exists: (slug: string) => boolean }) {
  return (
    <ul aria-label="Where to start" className="not-prose my-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {READER_PATHS.map((p) => {
        const live = exists(p.slug);
        // Hover feedback only on a card that is a link; each variant is a complete literal class string.
        const card = live
          ? "relative rounded-xl border border-fd-border bg-fd-card p-4 transition-colors hover:bg-fd-accent"
          : "relative rounded-xl border border-fd-border bg-fd-card p-4";
        return (
          <li key={p.slug} className={card}>
            <p className="text-xs font-medium uppercase tracking-wide text-fd-muted-foreground">{p.reader}</p>
            <p className="mt-1 text-sm text-fd-card-foreground">{p.want}</p>
            {live ? (
              <a href={`/docs/${p.slug}`} className="mt-3 inline-flex min-h-11 items-center font-medium text-fd-primary after:absolute after:inset-0">
                {p.cta} →
              </a>
            ) : (
              <p className="mt-3 flex min-h-11 items-center font-medium text-fd-muted-foreground">{p.cta} (coming soon)</p>
            )}
          </li>
        );
      })}
    </ul>
  );
}
