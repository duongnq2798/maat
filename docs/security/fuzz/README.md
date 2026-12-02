# Differential fuzz

Two readings of the vault's rules, answering the same seeded intents on a local fork of Base mainnet:

- the deployed `MandateVault`'s `previewIntent`, read with `eth_call` from the executor at an explicit block;
- the oracle, `expectReason` in `agent/src/proof/oracle.mjs`, a zero-dependency JavaScript reading of the same rules
  that never calls the vault.

`agent/scripts/fuzz.ts` (`npm run eval:fuzz` in `agent/`) builds the vault states on the fork, generates the intents,
previews them in batches and writes the files below. Every file is labelled "fork differential fuzz / dry-run, not a
live Decision". The docs page is `web/content/docs/security/differential-fuzz.mdx`
(https://maatonbase.xyz/docs/security/differential-fuzz).

## Files

| File | What it holds |
| --- | --- |
| `results.json` | The full run: seed, fork block, counts, the interval and its method, the vault's answers by reason, the counts per vault state and per action, every disagreement with its class and a one-line reproduce command, and the exact command |
| `answers.json` | What `results.json` is rebuilt from: each vault state as the harness read it (with its sha256) and the vault's answer to every intent, in a compact code (`a` to `t` are the reasons in `contracts/src/Types.sol` order, `R` a revert, `U` no answer) |
| `pilot.json`, `pilot-answers.json` | The same for the pilot run that came first |
| `classes.json` | The class and the reason of each kind of disagreement, by its signature: `oracle bug`, `vault behaviour the oracle does not model` or `real vault finding` |
| `verify.mjs` | Rebuilds each results file from its answers file and compares them byte for byte |

## Check the counts

From the repository root, with Node 20 or later and nothing installed:

```bash
node docs/security/fuzz/verify.mjs
```

It generates every intent again from the seed and the committed vault state, asks the oracle again, sets each answer
beside the vault's committed one and recounts. It checks the counting and the oracle's side, not that the vault gave
those answers: only a run on a fork shows that.

## Run it again

The `command` field of `results.json` is the exact command, with the path to the Base build of Anvil left out. It needs
that build (base-anvil 1.5.1) and the `MockFeed` build (`forge build test/mocks/MockFeed.sol` in `contracts/`). It reads
Base through a keyless public RPC, through its own Anvil on port 8575, and sends nothing to Base. Each disagreement
carries a `repro` command that rebuilds one vault state and prints that one case.

## Limits

A fork at one block, not live traffic. `previewIntent` is the vault's own read of its checks; `execute` then runs the
swap, the transfer or the credit call, which can still fail. Feeds held at an edge are replaced by a mock feed, and the
multiplier cooldown and the pause are set in storage, each read back through the vault's views. The oracle assumes the
token transfer policies allow every sender and abstains on a borrow past its collateral checks. An abstain counts
only when the vault's answer comes from a check after the point the oracle stopped at (`abstainAnswers` in
`agent/src/proof/fuzz.mjs`); a refusal from an earlier check counts as a disagreement. In both runs every vault state
had no credit debt and only `credit-supplied` held collateral, under live feeds, so a borrow never met failing
collateral and a collateral withdrawal against debt never ran. Agreement shows the two readings match each other, not
that either matches what the rules should be.
