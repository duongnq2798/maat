import { execFileSync } from "node:child_process";

/**
 * A fetch that answers from `ref`'s journal/ folder, as raw.githubusercontent.com would: the last path segment of the
 * URL names the file, `git show <ref>:journal/<file>` gives its bytes, and a file the ref lacks answers 404. Used by
 * the scripts that read the agent-journal branch (`-- --git origin/agent-journal` after a git fetch).
 */
export function gitFetch(ref: string): typeof fetch {
  return (async (input: string | URL | Request) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const file = url.slice(url.lastIndexOf("/") + 1);
    try {
      const text = execFileSync("git", ["show", `${ref}:journal/${file}`], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
      return new Response(text, { status: 200 });
    } catch {
      return new Response("", { status: 404 });
    }
  }) as typeof fetch;
}
