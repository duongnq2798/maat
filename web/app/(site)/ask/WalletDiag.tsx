"use client";

import { useEffect, useMemo, useState } from "react";
import { BASE_HEX, readCapabilities, type CapabilitiesRead } from "@/lib/wallet/capabilities";
import type { Eip1193Provider } from "@/lib/wallet/eip6963";

// /ask?diag=1 (gasless plan §2.4, PR-1): what this browser's wallet injects and reports, read and shown, never sent. It
// is for the owner's check of /ask inside Coinbase Wallet's own browser, which may inject a provider of its own: which
// wallets announce themselves (EIP-6963), what window.ethereum says it is, the chain it is on, and, after a tap, the
// account and the raw wallet_getCapabilities answer. Loaded with import() only when the URL asks for it, so /ask's
// first load carries none of it. It asks a wallet for eth_chainId, eth_requestAccounts and wallet_getCapabilities only.
//
// The chunk imports no shared code at runtime but react and lib/wallet/capabilities.ts (Base Account's SDK is imported
// only on its tap), and its styles are inline or classes the site already has: a lazy chunk that shares modules with the page
// made Turbopack regroup the shared chunks, which weighed +2.8 kB on /ask's first load and +2 kB on /ledger and /proof
// (CI, 5 Dec). So a few small helpers below repeat lib/ code, and test/ask-wallet-diag.test.tsx ties each to its original.

export const DIAG_TITLE = "What this browser's wallet reports";
export const DIAG_LEAD =
  "A read-only readout for checking /ask inside a wallet's own browser, such as Coinbase Wallet (formerly the Base App). It never asks your wallet to sign or send, and it sends this readout nowhere: copy it to share it yourself.";
export const READ_LABEL = "Read wallet (no send)";

/** The flags every readout names, set or not: the two a wallet's own browser most often sets. */
const NAMED_FLAGS = ["isCoinbaseWallet", "isMetaMask"] as const;
/** At most this many other is* flags, so a provider with hundreds of keys cannot flood the readout. */
const MAX_OTHER_FLAGS = 16;
const FLAG = /^is[A-Z][A-Za-z0-9]{0,40}$/;
/** The longest capabilities answer the readout shows or copies. */
const MAX_JSON = 6000;
/** The longest error text from a wallet the readout shows or copies. */
const MAX_ERROR = 300;

const BASE_ACCOUNT = "base-account";
const ETHEREUM = "window.ethereum";

/** The code points plainBriefText (lib/chain/inbox.ts) replaces, so wallet-given text cannot hide or reorder anything. */
const UNSAFE = /[\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}]/gu;
/** plainBriefText, repeated: every UNSAFE code point shows as U+FFFD. */
export const clean = (text: string) => text.replace(UNSAFE, "\uFFFD");
/** A wallet's error text, cleaned and cut to MAX_ERROR, so a wallet can neither flood the readout nor reorder it. */
const errorLine = (text: string) => clean(text.length > MAX_ERROR ? `${text.slice(0, MAX_ERROR)}\u2026` : text);

const codeOf = (e: unknown): number | undefined => {
  for (let x: unknown = e, i = 0; x && typeof x === "object" && i < 5; x = (x as { cause?: unknown }).cause, i++) {
    const code = (x as { code?: unknown }).code;
    if (typeof code === "number") return code;
  }
  return undefined;
};

/** walletErrorText (lib/wallet/send.ts), repeated: a decline in the wallet's words, else the error's short message. */
export function errorText(e: unknown): string {
  if (codeOf(e) === 4001) return "You declined the request in your wallet.";
  if (e instanceof Error) return (e as { shortMessage?: unknown }).shortMessage === undefined ? e.message : String((e as { shortMessage?: unknown }).shortMessage);
  return String(e);
}

/** Asks the wallet to connect and returns its first account, as the wallet wrote it. */
async function connect(provider: Eip1193Provider): Promise<string> {
  const accounts = (await provider.request({ method: "eth_requestAccounts" })) as unknown;
  const first = Array.isArray(accounts) ? (accounts[0] as unknown) : undefined;
  if (typeof first !== "string" || !/^0x[0-9a-fA-F]{40}$/.test(first)) throw new Error("The wallet gave no account.");
  return first;
}

/** SITE.name (lib/site.ts), the app name Base Account shows. */
const APP_NAME = "Maat";

/**
 * baseAccountProvider (lib/wallet/base-account.ts), repeated with the same options: the SDK's browser entry, loaded only
 * on a tap. Importing that module from this chunk made Turbopack split /ask's own chunks to share it (+1.2 kB on /ask's
 * first load); the SDK is an async chunk either way.
 */
export function baseAccount(): Promise<Eip1193Provider> {
  return import("@base-org/account/browser").then(
    ({ createBaseAccountSDK }) =>
      createBaseAccountSDK({ appName: APP_NAME, appLogoUrl: null, appChainIds: [Number(BASE_HEX)], preference: { telemetry: false } }).getProvider() as Eip1193Provider,
  );
}

/**
 * window.ethereum's boolean is* flags: isCoinbaseWallet and isMetaMask always (null when unset), then any other boolean
 * is* flag it has, own or inherited. A provider can be a Proxy whose reads throw, so every read is guarded.
 */
export function providerFlags(provider: unknown): Record<string, boolean | null> {
  const read = (key: string): unknown => {
    try {
      return (provider as Record<string, unknown>)[key];
    } catch {
      return undefined;
    }
  };
  const flags: Record<string, boolean | null> = {};
  for (const key of NAMED_FLAGS) {
    const v = read(key);
    flags[key] = typeof v === "boolean" ? v : null;
  }
  const keys = new Set<string>();
  try {
    for (let o: unknown = provider; o && o !== Object.prototype && keys.size < 256; o = Object.getPrototypeOf(o)) {
      for (const k of Object.getOwnPropertyNames(o)) keys.add(k);
    }
  } catch {
    return flags;
  }
  let others = 0;
  for (const key of keys) {
    if (others >= MAX_OTHER_FLAGS) break;
    if (!FLAG.test(key) || key in flags) continue;
    const v = read(key);
    if (typeof v !== "boolean") continue;
    flags[key] = v;
    others++;
  }
  return flags;
}

interface Announced {
  uuid: string;
  name: string;
  rdns: string;
  provider: Eip1193Provider;
}

/** An announcement's wallet, as text cut to size and cleaned, or null when it is not one. */
function announcedOf(detail: unknown): Announced | null {
  if (detail === null || typeof detail !== "object") return null;
  const { info, provider } = detail as { info?: Record<string, unknown>; provider?: Partial<Eip1193Provider> };
  if (!info || typeof info.uuid !== "string" || typeof provider?.request !== "function") return null;
  const text = (v: unknown) => clean(typeof v === "string" ? v.slice(0, 64) : "");
  return { uuid: info.uuid.slice(0, 128), name: text(info.name) || "(no name)", rdns: text(info.rdns) || "(no rdns)", provider: provider as Eip1193Provider };
}

function injectedEthereum(): Eip1193Provider | null {
  try {
    const p = (window as unknown as { ethereum?: unknown }).ethereum;
    return p !== null && typeof p === "object" && typeof (p as Partial<Eip1193Provider>).request === "function" ? (p as Eip1193Provider) : null;
  } catch {
    return null;
  }
}

/** A value as indented JSON, cleaned line by line and cut to MAX_JSON, or a note when it cannot be written as JSON. */
function asJson(value: unknown): string {
  let json: string;
  try {
    json = JSON.stringify(value, (_k, v: unknown) => (typeof v === "bigint" ? v.toString() : v), 2) ?? "undefined";
  } catch {
    return "(the answer could not be written as JSON)";
  }
  const shown = json.length > MAX_JSON ? `${json.slice(0, MAX_JSON)}…` : json;
  return shown.split("\n").map(clean).join("\n");
}

/** A value for the copied readout: itself when it fits in MAX_JSON as JSON, else the shown text. */
function copyable(value: unknown): unknown {
  const shown = asJson(value);
  try {
    return JSON.parse(shown) as unknown;
  } catch {
    return shown;
  }
}

const chainText = (id: string) => (Number(id) === Number(BASE_HEX) ? `${id} (Base)` : id);

const capsError = (r: Extract<CapabilitiesRead, { ok: false }>) => (r.code === undefined ? errorLine(r.message) : `Error ${r.code}: ${errorLine(r.message)}`);

/** What a chain read gave: the chain id, or why there is none. */
type ChainRead = { state: "none" } | { state: "reading" } | { state: "read"; id: string } | { state: "failed"; text: string };

async function readChain(provider: Eip1193Provider): Promise<ChainRead> {
  try {
    const id = await provider.request({ method: "eth_chainId" });
    return { state: "read", id: clean(String(id).slice(0, 66)) };
  } catch (e) {
    return { state: "failed", text: errorLine(errorText(e)) };
  }
}

const chainLine = (c: ChainRead) =>
  c.state === "none" ? "No injected wallet to ask" : c.state === "reading" ? "Reading…" : c.state === "read" ? chainText(c.id) : c.text;

interface ReadResult {
  wallet: string;
  account: string;
  chain: ChainRead;
  caps: CapabilitiesRead;
}

type ReadState = { step: "idle" } | { step: "busy"; say: string } | { step: "failed"; text: string } | { step: "read"; result: ReadResult };

/** A label and its value, the value in the machine's voice: what the wallet said, never the page's own words. */
function Row({ label, testId, children }: { label: string; testId: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap" style={ROW}>
      <dt className="m-0 text-[13px] font-semibold text-ink" style={LABEL}>
        {label}
      </dt>
      <dd data-testid={testId} className="m-0 font-mono text-[14px] leading-relaxed text-ink [overflow-wrap:anywhere]" style={VALUE}>
        {children}
      </dd>
    </div>
  );
}

/**
 * A row: the label beside its value from about 560 px of card up, above it below that, with no breakpoint: the label
 * keeps 13rem and the value wants 16rem, so a phone's card wraps the value under its label. Inline, as every size here,
 * so no new rule reaches the stylesheet the landing shares.
 */
const ROW = { columnGap: 24, rowGap: 2 } as const;
const LABEL = { flex: "0 0 13rem", lineHeight: 1.6 } as const;
const VALUE = { flex: "1 1 16rem", minWidth: 0 } as const;

/**
 * An account in full, in groups of four after a hanging "0x", so it wraps between groups and two accounts compare group by
 * group (premium-product-ui 3.2: never shortened). The groups are drawn for the eye; a screen reader hears it once, whole.
 */
function AccountGroups({ account }: { account: string }) {
  return (
    <>
      <span aria-hidden="true">{`0x ${(account.slice(2).match(/.{1,4}/g) ?? []).join(" ")}`}</span>
      <span className="sr-only">{account}</span>
    </>
  );
}

const DL = "m-0 flex flex-col gap-3";

/** The small bordered button the receipt's Copy hash uses, with its 44 px target. */
const SMALL_BUTTON = "tap cursor-pointer rounded-md border border-line-strong bg-white px-2 py-0.5 text-xs text-ink hover:border-ink";

/** A radio at 16 px, drawn in ink. */
const RADIO = { width: 16, height: 16, margin: 0, accentColor: "var(--color-ink)" } as const;

export function WalletDiag() {
  const [announced, setAnnounced] = useState<Announced[]>([]);
  const [ethereum, setEthereum] = useState<Eip1193Provider | null>(null);
  const [chain, setChain] = useState<ChainRead>({ state: "none" });
  const [picked, setPicked] = useState<string | null>(null);
  const [read, setRead] = useState<ReadState>({ step: "idle" });
  const [copied, setCopied] = useState<"no" | "yes" | "failed">("no");

  // EIP-6963: listen, then ask every wallet to announce itself. window.ethereum is read once, after the first paint.
  useEffect(() => {
    setEthereum(injectedEthereum());
    const seen = new Set<string>();
    const onAnnounce = (e: Event) => {
      const w = announcedOf((e as CustomEvent).detail);
      if (!w || seen.has(w.uuid) || seen.size >= 16) return;
      seen.add(w.uuid);
      setAnnounced((list) => [...list, w]);
    };
    window.addEventListener("eip6963:announceProvider", onAnnounce);
    window.dispatchEvent(new Event("eip6963:requestProvider"));
    return () => window.removeEventListener("eip6963:announceProvider", onAnnounce);
  }, []);

  // The chain of window.ethereum, or of the first wallet to announce itself when there is none: a read with no prompt.
  const chainSource = ethereum ?? announced[0]?.provider ?? null;
  useEffect(() => {
    if (!chainSource) return setChain({ state: "none" });
    let live = true;
    setChain({ state: "reading" });
    void readChain(chainSource).then((c) => live && setChain(c));
    return () => {
      live = false;
    };
  }, [chainSource]);

  const sources = useMemo(
    () => [
      ...announced.map((w) => ({ key: w.uuid, label: w.name, provider: () => Promise.resolve(w.provider) })),
      ...(ethereum ? [{ key: ETHEREUM, label: "Browser wallet (window.ethereum)", provider: () => Promise.resolve(ethereum) }] : []),
      { key: BASE_ACCOUNT, label: "Base Account", provider: baseAccount },
    ],
    [announced, ethereum],
  );
  const source = sources.find((s) => s.key === picked) ?? sources[0]!;
  const flags = ethereum ? providerFlags(ethereum) : null;

  const readWallet = async () => {
    setCopied("no");
    setRead({ step: "busy", say: `Connecting to ${source.label}…` });
    try {
      const provider = await source.provider();
      const account = await connect(provider);
      setRead({ step: "busy", say: `Reading what ${source.label} reports…` });
      const walletChain = await readChain(provider);
      const caps = await readCapabilities(provider, account as `0x${string}`);
      setRead({ step: "read", result: { wallet: source.label, account, chain: walletChain, caps } });
    } catch (e) {
      setRead({ step: "failed", text: errorLine(errorText(e)) });
    }
  };

  const report = () => {
    const r = read.step === "read" ? read.result : null;
    return JSON.stringify(
      {
        readout: "maatonbase.xyz/ask?diag=1",
        time: new Date().toISOString(),
        userAgent: navigator.userAgent,
        announced: announced.map(({ name, rdns, uuid }) => ({ name, rdns, uuid })),
        ethereum: { present: ethereum !== null, flags },
        chainId: chain.state === "read" ? chain.id : null,
        read: r
          ? {
              wallet: r.wallet,
              account: r.account,
              chainId: r.chain.state === "read" ? r.chain.id : null,
              ...(r.caps.ok ? { capabilities: copyable(r.caps.raw) } : { capabilitiesError: capsError(r.caps) }),
              paymaster: r.caps.ok && r.caps.paymaster,
            }
          : null,
      },
      null,
      2,
    );
  };

  const copy = () => {
    let text: string;
    try {
      text = report();
    } catch {
      return setCopied("failed");
    }
    const write = navigator.clipboard?.writeText(text) ?? Promise.reject(new Error("no clipboard"));
    return write.then(
      () => setCopied("yes"),
      () => setCopied("failed"),
    );
  };

  const busy = read.step === "busy";
  const result = read.step === "read" ? read.result : null;
  return (
    <section aria-labelledby="diag-title" data-wallet-diag="" className="card flex max-w-[820px] flex-col gap-5 p-5 sm:p-6">
      <div className="flex flex-col gap-2">
        <span className="eyebrow">Wallet readout · read-only</span>
        <h2 id="diag-title" className="m-0 font-semibold leading-tight tracking-[-0.02em] text-ink" style={{ fontSize: 22 }}>
          {DIAG_TITLE}
        </h2>
        <p className="m-0 text-[15px] leading-relaxed text-ink-body" style={{ maxWidth: "64ch" }}>
          {DIAG_LEAD}
        </p>
      </div>

      <dl className={DL}>
        <Row label="Wallets announced (EIP-6963)" testId="diag-announced">
          {announced.length === 0 ? (
            "None announced"
          ) : (
            <ul aria-label="Wallets announced (EIP-6963)" className="m-0 flex list-none flex-col gap-1 p-0">
              {announced.map((w) => (
                <li key={w.uuid}>
                  <bdi dir="auto">{w.name}</bdi> · <bdi dir="auto">{w.rdns}</bdi>
                </li>
              ))}
            </ul>
          )}
        </Row>
        <Row label="window.ethereum" testId="diag-ethereum">
          {ethereum ? "Present" : "Not present"}
        </Row>
        {flags ? (
          <Row label="Its flags" testId="diag-flags">
            {Object.entries(flags)
              .map(([k, v]) => `${k}: ${v === null ? "not set" : String(v)}`)
              .join(" · ")}
          </Row>
        ) : null}
        <Row label="Chain (eth_chainId)" testId="diag-chain">
          {chainLine(chain)}
        </Row>
      </dl>

      <div className="flex flex-col gap-4 border-t border-line pt-5">
        <fieldset className="m-0 flex flex-col gap-1 border-0 p-0">
          <legend className="p-0 text-[13px] font-semibold text-ink">Read with</legend>
          <div className="flex flex-wrap" style={{ columnGap: 20 }}>
            {sources.map((s) => (
              <label key={s.key} className="flex cursor-pointer items-center gap-2 text-[15px] text-ink" style={{ minHeight: 44 }}>
                <input type="radio" name="diag-wallet" value={s.key} checked={s.key === source.key} disabled={busy} onChange={() => setPicked(s.key)} style={RADIO} />
                <bdi dir="auto">{s.label}</bdi>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="flex flex-wrap items-center" style={{ columnGap: 16, rowGap: 8 }}>
          <button type="button" onClick={() => void readWallet()} disabled={busy} className="pill-dark cursor-pointer disabled:cursor-not-allowed disabled:opacity-50">
            {READ_LABEL}
          </button>
          <p aria-live="polite" data-diag-status="" className="m-0 text-[13px] text-ink-2 [overflow-wrap:anywhere]">
            {read.step === "busy" ? read.say : read.step === "failed" ? read.text : read.step === "idle" ? "Asks for your account, then reads; nothing is signed." : "Read. Nothing was signed or sent."}
          </p>
        </div>

        {result ? (
          <dl className={`${DL} border-t border-line pt-5`} data-diag-result="">
            <Row label="Read with" testId="diag-wallet">
              <bdi dir="auto">{result.wallet}</bdi>
            </Row>
            <Row label="Account" testId="diag-account">
              <AccountGroups account={result.account} />
            </Row>
            <Row label="Its chain" testId="diag-wallet-chain">
              {chainLine(result.chain)}
            </Row>
            <Row label="Paymaster on Base (ERC-7677)" testId="diag-paymaster">
              {/* The instrument's lamp (components/instrument/Lamp.tsx, size "label"), as markup: its look is .lamp's, keyed off data-lamp. */}
              <span data-lamp={result.caps.ok && result.caps.paymaster ? "pass" : "skip"} data-on="faceplate" className="lamp inline-flex items-center gap-1.5 text-[13px] font-semibold text-ink">
                {result.caps.ok && result.caps.paymaster ? "Supported on Base" : "Not reported"}
              </span>
            </Row>
            <Row label="wallet_getCapabilities" testId="diag-capabilities-row">
              <pre data-testid="diag-capabilities" className="m-0 block whitespace-pre-wrap font-mono text-[14px] leading-relaxed text-ink [overflow-wrap:anywhere]">
                {result.caps.ok ? asJson(result.caps.raw) : capsError(result.caps)}
              </pre>
            </Row>
          </dl>
        ) : null}

        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={() => void copy()} className={SMALL_BUTTON}>
            Copy readout
          </button>
          <span aria-live="polite" className={`text-[13px] ${copied === "failed" ? "text-refuse" : "text-ink-2"}`}>
            {copied === "yes" ? "Readout copied." : copied === "failed" ? "Copy failed. Select the readout above." : ""}
          </span>
        </div>
      </div>
    </section>
  );
}

export default WalletDiag;
