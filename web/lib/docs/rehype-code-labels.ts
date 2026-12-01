// Relative imports only: source.config.ts loads this file through the fumadocs-mdx bundler, outside Next.

/** The part of a hast node this plugin reads. */
type HastNode = { type: string; tagName?: string; properties?: Record<string, unknown>; children?: HastNode[] };

/**
 * Numbers a page's code blocks in reading order: each `pre` gets dataCodeIndex (from 1) and dataCodeCount. Fumadocs
 * draws a code block's scroll area as a region, a landmark, and axe's landmark-unique fails a page with two regions of
 * the same name. components/docs/mdx.tsx names each region from these numbers (codeBlockLabel), so every name differs.
 */
export function rehypeCodeLabels() {
  return (tree: HastNode) => {
    const blocks: HastNode[] = [];
    const walk = (node: HastNode) => {
      if (node.type === "element" && node.tagName === "pre") blocks.push(node);
      else for (const child of node.children ?? []) walk(child);
    };
    walk(tree);
    blocks.forEach((pre, i) => {
      pre.properties = { ...pre.properties, dataCodeIndex: i + 1, dataCodeCount: blocks.length };
    });
  };
}

/**
 * The name of a code block's scroll area: its place among the page's code blocks, then its title if it has one, as in
 * "Code block 2 of 5, contracts/". A page's only block, or one rendered outside the page (a test), is "Code block".
 */
export function codeBlockLabel(index: number | undefined, count: number | undefined, title?: string): string {
  const place = index !== undefined && count !== undefined && count > 1 ? `Code block ${index} of ${count}` : "Code block";
  return title ? `${place}, ${title}` : place;
}
