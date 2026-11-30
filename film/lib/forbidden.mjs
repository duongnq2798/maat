// What may never be in a promo frame (redesign proposal of 30 Nov 2026, section 5): an RPC host (the vault's bezel
// prints the host it read from), an ANTc row, a GitHub button, a file path or a username. The capture reads what each
// frame shows (visibleTextInPage) and stops the render when any of it matches; the type cards are held to the same
// list by the web unit tests.

/**
 * The RPC hosts the site's browser code reads from: every https origin in LIVE_RPCS of web/lib/live/rpc.ts.
 * @param {string} rpcTs @returns {string[]}
 */
export function rpcHosts(rpcTs) {
  const list = /LIVE_RPCS[^=]*=\s*\[([^\]]*)\]/.exec(String(rpcTs))?.[1] ?? "";
  const hosts = [...list.matchAll(/https:\/\/([\w.-]+)/g)].map((m) => String(m[1]));
  if (hosts.length === 0) throw new Error("web/lib/live/rpc.ts lists no LIVE_RPCS host");
  return hosts;
}

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * The rules, each a pattern and why it is out of frame. `hosts` are the site's RPC hosts (rpcHosts), `users` the names
 * that would identify a person at a keyboard: this PC's login and the repository owner's handle.
 * @param {{ hosts: string[], users: string[] }} o
 * @returns {{ id: string, pattern: RegExp, why: string }[]}
 */
export function forbiddenRules({ hosts, users }) {
  const named = users.filter((u) => typeof u === "string" && u.length >= 3);
  return [
    { id: "rpc-host", pattern: new RegExp(`${hosts.map(escape).join("|")}|publicnode|\\b[\\w-]*rpc[\\w-]*\\.[a-z]{2,}\\b`, "i"), why: "an RPC host: the bezel prints the host it read from" },
    { id: "antc", pattern: /\bANTc\b/, why: "an ANTc row" },
    { id: "github", pattern: /github/i, why: "a GitHub button or link" },
    { id: "path", pattern: /\b[A-Za-z]:[\\/]|(^|[\s"'(])(\/home\/|\/Users\/|~\/)|\\Users\\|file:\/\//, why: "a file path" },
    ...(named.length > 0 ? [{ id: "user", pattern: new RegExp(`\\b(${named.map(escape).join("|")})\\b`, "i"), why: "a username" }] : []),
  ];
}

/** Which rules a frame's text breaks: one line each, with the words that matched; [] when it breaks none. */
export function forbiddenIn(text, rules) {
  const out = [];
  for (const r of rules) {
    const m = r.pattern.exec(String(text));
    if (m) out.push(`${r.why} ("${m[0].trim()}")`);
  }
  return out;
}

/**
 * Runs in the browser. Everything a frame shows that a viewer could read: each visible text node inside the viewport,
 * and the accessible name and the link target of each visible link or button inside it (an icon-only GitHub button has
 * no text, only its label and href). Hidden and screen-reader-only text is left out.
 */
export function visibleTextInPage() {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const inView = (/** @type {DOMRect} */ r) => r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < vh && r.left < vw;
  /** @param {Element | null} el */
  const shown = (el) => {
    for (let e = el; e && e !== document.documentElement; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (cs.visibility === "hidden" || cs.display === "none" || Number(cs.opacity) === 0) return false;
      const r = e.getBoundingClientRect();
      if (cs.position === "absolute" && (r.width <= 1 || r.height <= 1)) return false;
    }
    return true;
  };
  const parts = [];
  const range = document.createRange();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!n.textContent?.trim() || !shown(n.parentElement)) continue;
    range.selectNodeContents(n);
    if ([...range.getClientRects()].some(inView)) parts.push(n.textContent.trim());
  }
  for (const el of document.querySelectorAll("a, button, [role=button]")) {
    if (!inView(el.getBoundingClientRect()) || !shown(el)) continue;
    const label = el.getAttribute("aria-label") ?? "";
    const href = el.getAttribute("href") ?? "";
    if (label || href) parts.push(`${label} ${href}`.trim());
  }
  return parts.join("\n");
}
