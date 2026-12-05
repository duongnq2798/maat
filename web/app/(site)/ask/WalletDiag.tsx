"use client";

import { useEffect, useMemo, useState } from "react";
import type { Address } from "viem";
import { Lamp } from "@/components/instrument/Lamp";
import { UNTRUSTED } from "@/components/ui/UntrustedText";
import { BASE_CHAIN_ID } from "@/lib/chain/config";
import { plainBriefText } from "@/lib/chain/inbox";
import { baseAccountProvider } from "@/lib/wallet/base-account";
import { readCapabilities, type CapabilitiesRead } from "@/lib/wallet/capabilities";
import type { Eip1193Provider } from "@/lib/wallet/eip6963";
import { requestAccount, walletErrorText } from "@/lib/wallet/send";

// /ask?diag=1 (gasless plan §2.4, PR-1): what this browser's wallet injects and reports, read and shown, never sent. It
// is for the owner's check of /ask inside Coinbase Wallet's own browser, which may inject a provider of its own: which
// wallets announce themselves (EIP-6963), what window.ethereum says it is, the chain it is on, and, after a tap, the
// account and the raw wallet_getCapabilities answer. Loaded with import() only when the URL asks for it, so /ask's
// first load carries none of it. It asks a wallet for eth_chainId, eth_requestAccounts and wallet_getCapabilities only.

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

const BASE_HEX = `0x${BASE_CHAIN_ID.toString(16)}`;
const BASE_ACCOUNT = "base-account";
const ETHEREUM = "window.ethereum";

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
  const text = (v: unknown) => plainBriefText(typeof v === "string" ? v.slice(0, 64) : "");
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
  return shown.split("\n").map(plainBriefText).join("\n");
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

const chainText = (id: string) => (Number(id) === BASE_CHAIN_ID ? `${id} (Base)` : id);

const errorText = (r: Extract<CapabilitiesRead, { ok: false }>) => (r.code === undefined ? r.message : `Error ${r.code}: ${r.message}`);

/** What a chain read gave: the chain id, or why there is none. */
type ChainRead = { state: "none" } | { state: "reading" } | { state: "read"; id: string } | { state: "failed"; text: string };

async function readChain(provider: Eip1193Provider): Promise<ChainRead> {
  try {
    const id = await provider.request({ method: "eth_chainId" });
    return { state: "read", id: plainBriefText(String(id).slice(0, 66)) };
  } catch (e) {
    return { state: "failed", text: plainBriefText(walletErrorText(e)) };
  }
}

const chainLine = (c: ChainRead) =>
  c.state === "none" ? "No injected wallet to ask" : c.state === "reading" ? "Reading…" : c.state === "read" ? chainText(c.id) : c.text;

interface ReadResult {
  wallet: string;
  account: Address;
  chain: ChainRead;
  caps: CapabilitiesRead;
}

type ReadState = { step: "idle" } | { step: "busy"; say: string } | { step: "failed"; text: string } | { step: "read"; result: ReadResult };

/** A label and its value, the value in the machine's voice: what the wallet said, never the page's own words. */
function Row({ label, testId, children }: { label: string; testId: string; children: React.ReactNode }) {
  return (
    <>
      <dt className="m-0 text-[13px] font-semibold leading-snug text-ink">{label}</dt>
      <dd data-testid={testId} className="m-0 min-w-0 font-mono text-[14px] leading-relaxed text-ink [overflow-wrap:anywhere]">
        {children}
      </dd>
    </>
  );
}

/**
 * An account in full, in groups of four after a hanging "0x", so it wraps between groups and two accounts compare group by
 * group (premium-product-ui 3.2: never shortened). The groups are drawn for the eye; a screen reader hears it once, whole.
 */
function AccountGroups({ account }: { account: Address }) {
  return (
    <>
      <span aria-hidden="true">{`0x ${(account.slice(2).match(/.{1,4}/g) ?? []).join(" ")}`}</span>
      <span className="sr-only">{account}</span>
    </>
  );
}

const DL = "m-0 grid grid-cols-1 gap-x-6 gap-y-1 sm:grid-cols-[minmax(0,13rem)_minmax(0,1fr)] sm:gap-y-3 [&>dd]:mb-3 sm:[&>dd]:mb-0";

/** The small bordered button the receipt's Copy hash uses, with its 44 px target. */
const SMALL_BUTTON = "tap cursor-pointer rounded-md border border-line-strong bg-white px-2 py-0.5 text-xs text-ink hover:border-ink";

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
      { key: BASE_ACCOUNT, label: "Base Account", provider: baseAccountProvider },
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
      const account = await requestAccount(provider);
      setRead({ step: "busy", say: `Reading what ${source.label} reports…` });
      const walletChain = await readChain(provider);
      const caps = await readCapabilities(provider, account);
      setRead({ step: "read", result: { wallet: source.label, account, chain: walletChain, caps } });
    } catch (e) {
      setRead({ step: "failed", text: plainBriefText(walletErrorText(e)) });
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
              ...(r.caps.ok ? { capabilities: copyable(r.caps.raw) } : { capabilitiesError: errorText(r.caps) }),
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
        <h2 id="diag-title" className="m-0 text-[22px] font-semibold leading-tight tracking-[-0.02em] text-ink">
          {DIAG_TITLE}
        </h2>
        <p className="m-0 max-w-[64ch] text-[15px] leading-relaxed text-ink-body">{DIAG_LEAD}</p>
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
          <legend className="mb-1 p-0 text-[13px] font-semibold text-ink">Read with</legend>
          <div className="flex flex-wrap gap-x-5">
            {sources.map((s) => (
              <label key={s.key} className="flex min-h-[44px] cursor-pointer items-center gap-2 text-[15px] text-ink">
                <input type="radio" name="diag-wallet" value={s.key} checked={s.key === source.key} disabled={busy} onChange={() => setPicked(s.key)} className="h-4 w-4 accent-[var(--color-ink)]" />
                <bdi dir="auto">{s.label}</bdi>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <button type="button" onClick={() => void readWallet()} disabled={busy} className="pill-dark cursor-pointer disabled:cursor-not-allowed disabled:opacity-50">
            {READ_LABEL}
          </button>
          <p aria-live="polite" data-diag-status="" className="m-0 text-[13px] text-ink-2 [overflow-wrap:anywhere]">
            {read.step === "busy" ? read.say : read.step === "failed" ? read.text : read.step === "idle" ? "Asks for your account, then reads; nothing is signed." : "Read. Nothing was signed or sent."}
          </p>
        </div>

        {result ? (
          <dl className={`${DL} border-t border-line pt-4`} data-diag-result="">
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
              <Lamp state={result.caps.ok && result.caps.paymaster ? "pass" : "skip"} word={result.caps.ok && result.caps.paymaster ? "Supported on Base" : "Not reported"} size="label" />
            </Row>
            <Row label="wallet_getCapabilities" testId="diag-capabilities-row">
              <pre data-testid="diag-capabilities" className={`m-0 ${UNTRUSTED} text-[13px]`}>
                {result.caps.ok ? asJson(result.caps.raw) : errorText(result.caps)}
              </pre>
            </Row>
          </dl>
        ) : null}

        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={() => void copy()} className={SMALL_BUTTON}>
            Copy readout
          </button>
          <span aria-live="polite" className={copied === "failed" ? "text-[13px] text-refuse" : "sr-only"}>
            {copied === "yes" ? "Readout copied." : copied === "failed" ? "Copy failed. Select the readout above." : ""}
          </span>
        </div>
      </div>
    </section>
  );
}

export default WalletDiag;
