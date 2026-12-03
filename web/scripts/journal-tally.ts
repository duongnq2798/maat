// Writes content/generated/journal-tally.json: the tally of Maat's public agent journal (lib/live/journal-tally.ts),
// rounds, holds, cadence, sends and briefs by who wrote them, computed Claude cost, every round as [tsSec, proposed,
// declinedClosed] and rounds per New York hour, after the whole hash chain of the branch verified
// as /now verifies it (lib/chain/ledger.ts verifyJournal). It writes nothing when the chain breaks or a run row cannot
// be read. Beside it, it copies the day files it tallied, byte for byte, into test/fixtures/agent-journal/, so that
// test/journal-tally.test.ts re-verifies the chain and recounts every field without a network or a git ref: a number
// edited by hand in the JSON fails the tests. The build never runs this script: a refresh is a data PR.
//
// Usage (in web/): npm run journal-tally [-- --git <ref>]
// By default it reads raw.githubusercontent.com, as /now does. --git reads the same files from a local ref instead,
// for example origin/agent-journal after a git fetch.
import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { readJournal } from "../lib/chain/ledger";
import { tally } from "../lib/live/journal-tally";
import { gitFetch } from "./lib/git-fetch";

const OUT = fileURLToPath(new URL("../content/generated/journal-tally.json", import.meta.url));
const FIXTURE_DIR = fileURLToPath(new URL("../test/fixtures/agent-journal/", import.meta.url));
const DAY_FILE_RE = /^\d{4}-\d{2}-\d{2}\.jsonl$/;

async function main(): Promise<void> {
  const { values } = parseArgs({ options: { git: { type: "string" } } });
  const base = values.git === undefined ? undefined : gitFetch(values.git);
  // The bytes of each day file as readJournal received them, so the fixture is exactly what was verified.
  const texts = new Map<string, string>();
  const recording: typeof fetch = async (input, init) => {
    const res = await (base ?? fetch)(input, init);
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const file = url.slice(url.lastIndexOf("/") + 1);
    if (!DAY_FILE_RE.test(file) || !res.ok) return res;
    const text = await res.text();
    texts.set(file, text);
    return new Response(text, { status: res.status });
  };
  const read = await readJournal(recording, values.git === undefined ? undefined : "git/");
  if (read.state !== "read") {
    console.error(`journal-tally: the journal was not read: ${read.state === "error" ? read.message : "the branch has no index.json"}`);
    process.exit(1);
  }
  if (read.failure !== null) {
    console.error(`journal-tally: journal/${read.failure.file} line ${read.failure.line}: ${read.failure.problem}`);
    process.exit(1);
  }
  let result;
  try {
    result = tally(read.rows);
  } catch (e) {
    console.error(`journal-tally: ${e instanceof Error ? e.message : String(e)}`);
    process.exit(1);
  }

  mkdirSync(FIXTURE_DIR, { recursive: true });
  for (const f of readdirSync(FIXTURE_DIR)) if (DAY_FILE_RE.test(f) && !read.files.includes(f)) rmSync(join(FIXTURE_DIR, f));
  for (const f of read.files) {
    const text = texts.get(f);
    if (text === undefined) throw new Error(`journal/${f} was verified but not recorded`);
    writeFileSync(join(FIXTURE_DIR, f), text);
  }
  writeFileSync(OUT, `${JSON.stringify(result, null, 2)}\n`);
  const { runs } = result;
  console.log(
    `content/generated/journal-tally.json: ${result.rows} rows verified, head ${result.head}; ${runs.n} rounds (${runs.failed} failed), ${runs.holds} without a proposal, ` +
      `declined ${runs.declined.session} in session and ${runs.declined.closed} while closed, cadence ${runs.cadence.sessionMin}/${runs.cadence.offMin} min, ` +
      `${result.rounds.length} rounds listed, ${result.perHour.length} hours; ` +
      `${read.files.length} day files copied to test/fixtures/agent-journal/`,
  );
}

await main();
