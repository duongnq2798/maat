// Relative imports only: source.config.ts loads this file through the fumadocs-mdx bundler, outside Next.

/** The part of a hast node this plugin reads. */
type HastNode = { type: string; tagName?: string; properties?: Record<string, unknown>; children?: HastNode[] };

/**
 * Numbers a page's code blocks and its Markdown tables, each in reading order: each `pre` gets dataCodeIndex (from 1)
 * and dataCodeCount, each `table` dataTableIndex and dataTableCount. Fumadocs draws a code block's scroll area as a
 * region, a landmark, and ScrollRegion.tsx draws a table that scrolls as one too; axe's landmark-unique fails a page
 * with two regions of the same name, which two code blocks, or two tables with the same columns, would have.
 * components/docs/mdx.tsx (codeBlockLabel) and components/docs/content.tsx (tableLabel) name each region from these
 * numbers, so every name differs. A table written as a component (ReasonTable and the others) is no `table` here.
 */
export function rehypePlaces() {
  return (tree: HastNode) => {
    const blocks: HastNode[] = [];
    const tables: HastNode[] = [];
    const walk = (node: HastNode) => {
      if (node.type === "element" && node.tagName === "pre") blocks.push(node);
      else if (node.type === "element" && node.tagName === "table") tables.push(node);
      else for (const child of node.children ?? []) walk(child);
    };
    walk(tree);
    blocks.forEach((pre, i) => {
      pre.properties = { ...pre.properties, dataCodeIndex: i + 1, dataCodeCount: blocks.length };
    });
    tables.forEach((table, i) => {
      table.properties = { ...table.properties, dataTableIndex: i + 1, dataTableCount: tables.length };
    });
  };
}

/** A place among a page's blocks of one kind, " 2 of 5", or nothing for a page's only one, or one rendered alone (a test). */
const place = (index: number | undefined, count: number | undefined) =>
  index !== undefined && count !== undefined && count > 1 ? ` ${index} of ${count}` : "";

/**
 * The name of a code block's scroll area: its place among the page's code blocks, then its title if it has one, as in
 * "Code block 2 of 5, contracts/". A page's only block, or one rendered outside the page (a test), is "Code block".
 */
export function codeBlockLabel(index: number | undefined, count: number | undefined, title?: string): string {
  const name = `Code block${place(index, count)}`;
  return title ? `${name}, ${title}` : name;
}

/**
 * The name of a Markdown table's scroll area: its place among the page's Markdown tables, then its column headers, as
 * in "Table 3 of 9: Where, Verdict, Why". A page's only table is "Table: Where, Verdict, Why"; one with no header row,
 * "Table".
 */
export function tableLabel(index: number | undefined, count: number | undefined, headers: readonly string[]): string {
  const name = `Table${place(index, count)}`;
  return headers.length > 0 ? `${name}: ${headers.join(", ")}` : name;
}
