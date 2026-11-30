---
description: Check a Decision that Maat's vault recorded on Base, from the transaction's own bytes. Read-only, keyless, sends nothing.
argument-hint: "[tx hash] [journal file or https URL]"
disable-model-invocation: true
---

Check a `Decision` that Maat's vault recorded on Base mainnet with `verify.mjs`, the verifier this plugin ships
(Node.js 18.3 or later, built-ins only). It reads the chain through a public RPC, needs no key or wallet, and never
sends a transaction.

The user's arguments: `$ARGUMENTS`

1. Read the arguments. A transaction hash is `0x` and 64 hex characters. A journal is a local `.jsonl` file or an
   `https://` URL. With no arguments, check the agent's Thanksgiving refusal: transaction
   `0xca9e2dfe58cea6dc033292a1733a64658e702c3de25627ee7af136d42a38bed6` with the journal
   `https://raw.githubusercontent.com/duongnq2798/maat/agent-journal/journal/2026-11-27.jsonl`. If an argument is
   neither a transaction hash nor a journal, say which one and stop without running anything.
2. Run this one command, with the hash in place of `<tx>`, and `--journal <journal>` added only when there is a
   journal:

   ```
   node "${CLAUDE_PLUGIN_ROOT}/scripts/verify.mjs" --tx <tx> --rpc https://mainnet.base.org
   ```

3. Show its output unchanged in a code block. Then say in one or two sentences what it means, by the exit code:
   - `0` PASS: the calldata carries a maat:v1 rationale blob, its keccak256 is the intent's `rationaleHash`, and the
     vault's `Decision` log records that same hash. With a journal, the hash-chained journal is intact and the row
     the blob's `j` names comes before the row that sent the transaction.
   - `1` FAIL: name the check marked FAIL and quote its line. If no line starts with FAIL, the script did not start,
     as on a very old Node.js: quote the error and say it needs Node.js 18.3 or later.
   - `2` PENDING: the journal has no row for this transaction yet. Without a journal the script checks the chain only.
   - `3`: bad arguments or a failed read. Quote the error line. If it says the Node.js version has no fetch or no
     util.parseArgs, the user needs Node.js 18.3 or later.

Do not read any key, `.env` file or wallet, do not retry for a different result, and do not call a PASS an audit:
it proves what the vault recorded and that the stated reasons hash to it, not that the trade was a good one.
