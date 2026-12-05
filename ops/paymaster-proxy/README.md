# Maat's paymaster proxy

Anyone who wants to send Maat a brief hits one wall first: the network fee. To call `MaatInbox.brief(text)` on Base
you need a little ETH, and most visitors have none. A paymaster can pay that fee for them. But a paymaster URL carries
a key, and anyone who holds it can spend the budget behind it. So the key never goes to the browser. It lives here, in a
small Cloudflare Worker that only lets one thing through: a brief to MaatInbox.

This folder is that Worker. The owner deploys it with `wrangler` on Cloudflare's free plan. Claude wrote it and never
deploys it, never sees the key, and never holds any money.

Until the owner's steps below are done and a later pull request sets `ASK_PAYMASTER` in
`web/content/ask-open.ts`, nothing on maatonbase.xyz calls this Worker. With `ASK_PAYMASTER = null`, /ask sends
exactly as it does today.

## What it does

```
Visitor's wallet (Base Account popup, or Coinbase Wallet (formerly the Base App) in-app browser)
   |  wallet_sendCalls([brief(text) -> MaatInbox], { paymasterService: { url: <this Worker> } })
   v
This Worker + one Durable Object per UTC day (Cloudflare free plan, the owner's account)
   |  forwards only what passes every check below
   v
Upstream paymaster (CDP). Its URL, with the key, is the Worker secret UPSTREAM_PAYMASTER_URL.
```

The wallet, not the page, calls the Worker, with the two ERC-7677 methods
([EIP-7677](https://eips.ethereum.org/EIPS/eip-7677)). Every request passes these checks in order, or gets a JSON-RPC
error with a plain reason and never reaches the upstream:

| # | Check | Where |
|---|---|---|
| 0 | `SPONSOR_OFF` is unset or `0`; otherwise every call is refused | `src/handler.ts` |
| 1 | One JSON-RPC 2.0 request (no batch), method `pm_getPaymasterStubData` or `pm_getPaymasterData` | `src/validate.ts` |
| 2 | `chainId` is `0x2105` (Base mainnet) | `src/validate.ts` |
| 3 | The EntryPoint is v0.6 `0x5FF137D4b0FDCD49DcA30c7CF57E578a026d2789` or v0.7 `0x0000000071727De22E5E9d8BAf0edAc6f37da032` | `src/config.ts` |
| 4 | The account is deployed in this operation by Coinbase Smart Wallet factory v1.1 `0xBA5ED110eFDBa3D005bfC882d75358ACBbB85842` or v1 `0x0BA5ED0c6AA8c49038F819E587E2633c4A9F428a` (v0.6 `initCode` and v0.7 `factory` both read), or it already exists and is a Coinbase Smart Wallet: its code is the proxy those factories deploy, or an EIP-7702 delegation to Coinbase's EIP7702Proxy `0x7702cb554e6bFb442cb743A7dF23154544a7176C` (how a Base Account made today looks), and its ERC-1967 slot points at implementation v1.1 `0x00000110dCdEdC9581cb5eCB8467282f2926534d` or v1 `0x000100abaad02f1cfC8Bbe32bD5a564817339E72`, read from PublicNode's Base RPC, then from Base's own public RPC if the first fails. If neither can be read, the call is refused | `src/validate.ts`, `src/account.ts` |
| 5 | `callData` is `execute(MaatInbox, 0, data)` or `executeBatch` with exactly that one call; `data` is `brief(string)` with 1 to 280 bytes of text in the plain ABI encoding; at most 128 bytes follow, room for our Builder Code and one the wallet may add | `src/validate.ts` |
| 6 | `pm_getPaymasterData` only: this sender has had fewer than `PER_SENDER_MAX` (3) signatures today (UTC) and everyone fewer than `DAILY_MAX` (15). The count is taken atomically in the day's Durable Object before the call goes upstream, and given back if the upstream does not sign | `src/caps.ts` |
| 7 | The request goes to `UPSTREAM_PAYMASTER_URL`, rebuilt from the checked fields: the UserOperation, EntryPoint and chain as validated, and the wallet's context, if any, replaced by an empty one, since the app never sets one. The stub answer gets `sponsor: { name: "Maat" }` and `isFinal: false`, so a wallet always comes back through `pm_getPaymasterData`, where the caps are counted. Any upstream error is passed on with every part of the URL and every link removed; a network error or a non-JSON answer becomes "unavailable" | `src/handler.ts` |

Why 3 and 15: three signatures give one retry after a wallet decline, and the agent reads only 2 briefs per sender a
day anyway. Fifteen in all keeps 5 of the agent's 20 daily reads for briefs people pay for themselves, even if someone
creates many accounts. At about $0.013 for a first brief, 15 a day is about $0.20 a day.

It also answers:
- `GET /?sender=0x...`: `{ "ok": true }`, or `{ "ok": false, "reason": "off" | "sender-cap" | "day-cap" | "unavailable" }`.
  /ask asks this before offering to pay the fee, so it never offers when today's limit is used up. Without `sender`
  it reports only the day's total and the switch. A malformed sender gets HTTP 400 and `"bad-sender"`.
- `OPTIONS`: the CORS preflight. Every answer carries `Access-Control-Allow-Origin: *` and no credentials. CORS is not
  the guard here (the wallet calls from its own origin); the checks above are, and the key never leaves the Worker.

Why step 4 reads the chain: the callData only says what the account is asked to do, and the account's own code decides
what it does. Any contract can offer `execute(address,uint256,bytes)` and then spend the sponsored gas on something
else, so only Coinbase's own wallet code is sponsored. An EIP-7702 account is refused for now.

What the caps cannot stop: the wallet asks for the paymaster signature before its owner signs, so anyone can send
requests in another account's name. Someone could use up one account's 3 signatures, or the day's 15, without sending
a brief; the wallet then pays its own fee as usual. That is the same limit a flood of new accounts hits, and it costs
Maat nothing.

The caps here bind wallets that follow ERC-7677. Someone who calls the proxy directly could try to use the stub's
data without the second call; whether CDP's stub data would pass on chain is unconfirmed. CDP's own per-user and global
limits in the policy below are the hard money cap either way.

What it never does: hold a key in the repository, log a request body, forward a method other than the two above, or
sign anything itself.

## The owner's steps

Each takes a few minutes. Claude never needs to see a key. **If a key, or a URL that holds one, is ever pasted into a
chat or a file by mistake, rotate it in the CDP portal right away.**

### Before: the CDP money gate and the policy (steps O1 and O2)

1. Sign in at https://portal.cdp.coinbase.com. Open **Billing**. **Do not add a card.** Go on only if it shows free
   credits and asks for no payment method.
2. **Paymaster** → **Base Mainnet** → turn it on, and set the policy exactly as in this table:

| Setting | Value |
|---|---|
| Network | Base Mainnet |
| Contract allowlist | `0x6a3D27f2d8a5BC991Bf4511aAA698A5B2DCDf12a`, function `brief(string)` |
| Per user | 3 UserOps and $0.10 a day |
| Per UserOp | max $0.05 |
| Global | $3, or the credit amount if lower |

3. Copy the paymaster endpoint URL. Paste it nowhere except the `wrangler secret put` prompt below.

Notes on the policy:
- The global limit is treated as a lifetime total. Whether CDP resets it is unconfirmed, and CDP also has a separate
  monthly organization spend limit.
- $0.05 per UserOp leaves room for a first brief, which also deploys the account (about 450-550k gas, about $0.010 to
  $0.013 at 0.006 gwei); a later brief is about 150-200k gas.
- It is unconfirmed whether the allowlist matches `brief` when the account calls it through `execute`. If the test
  brief fails with "target address not in allowed contracts" or "method not in allowed methods", remove the function and
  contract allowlist and retry once. This Worker keeps the scope, because only it holds the URL.

### Cloudflare account (step O3)

Sign up free at https://dash.cloudflare.com. If it asks for a card, stop and tell Claude. Choose a `workers.dev`
subdomain.

### Deploy (step O4, after this pull request is merged)

In a terminal, from the repository:

```sh
git checkout main
git pull
cd ops/paymaster-proxy
npm ci
npx wrangler login
npx wrangler secret put UPSTREAM_PAYMASTER_URL
npx wrangler deploy
```

- `npx wrangler login` opens the browser to sign in to Cloudflare.
- `npx wrangler secret put UPSTREAM_PAYMASTER_URL` asks for the value: paste the CDP paymaster URL there. It stays
  hidden and is never written to a file.
- `npx wrangler deploy` prints the Worker's address, `https://maat-paymaster.<your-subdomain>.workers.dev`. Paste
  that address to Claude. It holds no key and is public by design: the wallet must reach it.

Check it (optional). This sends nothing to the paymaster:

```sh
curl https://maat-paymaster.<your-subdomain>.workers.dev/
```

It should print `{"ok":true}`. `{"ok":false,"reason":"unavailable"}` means the secret is missing or not an `https` URL.

### Turn it off (step O9)

Any of these, fastest first:

1. CDP portal → **Paymaster** → turn it off. Then tell Claude "sponsor off", and Claude ships `ASK_PAYMASTER = null`.
2. In `ops/paymaster-proxy`: `npx wrangler secret put SPONSOR_OFF` and enter `1`. Every call is refused from the next
   request on. To turn it back on: `npx wrangler secret delete SPONSOR_OFF`.

### Change a limit

Edit `PER_SENDER_MAX` or `DAILY_MAX` in `wrangler.toml` and run `npx wrangler deploy` again. If Coinbase changes its
smart wallet factory or a new EntryPoint is needed, set `FACTORIES` or `ENTRY_POINTS` there as a comma-separated list
of addresses: no code change. The same goes for `IMPLEMENTATIONS`, the smart wallet implementations an existing account
may point at, and for `BASE_RPC_URL`, if both default RPCs are slow or refuse the Worker (any https Base mainnet RPC
without a key). A malformed value makes the Worker refuse everything rather than guess.

### Watch it

`npx wrangler tail` streams the Worker's log. It prints nothing per request, only a line when a var is malformed.

### Rotate the key

Create a new paymaster URL in CDP, then `npx wrangler secret put UPSTREAM_PAYMASTER_URL` with the new one. The old one
stops working when you delete it in CDP.

## Costs and limits

On the Workers Free plan nothing can be billed: past 100,000 requests a day Cloudflare answers with error 1027
(https://developers.cloudflare.com/workers/platform/limits/, read 2026-12-05), and Durable Objects on the free plan fail
with an error past their limits instead of charging
(https://developers.cloudflare.com/durable-objects/platform/pricing/, read 2026-12-05). A flood can only stop
sponsorship, never maatonbase.xyz, which runs elsewhere. Whether Cloudflare's free sign-up asks for a card is
unconfirmed.

Each UTC day has its own Durable Object, so a new day starts from zero with no reset job. An old day's object keeps a
few rows: a sender address and a count each.

Workers Free allows 10 ms of CPU per request. Validation uses only viem's ABI decoding and takes well under 1 ms; a
test measures it. Reading an existing sender's code from Base's RPC is waiting on the network, which does not count as
CPU time.

## The addresses

- EntryPoint v0.6 and v0.7: the release notes of v0.6.0 and v0.7.0 in the `eth-infinitism/account-abstraction`
  repository on GitHub (read 2026-12-05).
- Coinbase Smart Wallet factories v1.1 and v1, and the `execute`/`executeBatch` ABI: the `coinbase/smart-wallet`
  repository on GitHub, its README and `src/CoinbaseSmartWallet.sol` (read 2026-12-05). The wallet uses EntryPoint
  v0.6. `src/config.ts` links both sources.
- MaatInbox: `deployments/README.md`.
- Coinbase Smart Wallet implementations v1.1 and v1: each factory's `implementation()`. The proxy code: `eth_getCode` of
  a wallet the v1.1 factory deployed. Both factories' `initCodeHash()` match that code, so v1 wallets hold it too.

On 2026-12-05 all seven held code on Base mainnet (`eth_getCode` on https://mainnet.base.org). `test/config.test.ts`
pins them.

## Run the tests

```sh
cd ops/paymaster-proxy
npm ci
npm run typecheck
npm test
```

The tests run in Node with no network and no Cloudflare account. The Durable Object's SQL runs on Node's built-in
SQLite. They cover every check above, an attack test for each way around them (`test/attacks.test.ts`), the caps (the 3rd and 4th signature for one sender, the 15th and 16th of the day,
the turn at UTC midnight, and 10 parallel requests that must not pass more than the cap), the switches, the CORS
preflight, an upstream error that holds the URL, and the CPU time. CI runs them in the `agent` job.

`npm run check:bundle` builds the Worker with `wrangler deploy --dry-run` into `.wrangler/dry-run`. It uploads nothing
and needs no login.
