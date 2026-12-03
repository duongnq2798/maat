// npm run sigil -- <n> | --hash <0x…> --kind … --action … [--check|--after] [--tone] [--size]: prints one sigil's SVG.
import { sigilFromArgs } from "../lib/sigil/cli";

try {
  process.stdout.write(`${sigilFromArgs(process.argv.slice(2))}\n`);
} catch (e) {
  process.stderr.write(`${e instanceof Error ? e.message : String(e)}\n`);
  process.exit(1);
}
