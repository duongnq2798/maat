// EIP-6963 (multi injected provider discovery): wallets announce themselves on window, so no wallet library is needed.
// window.ethereum is read only as a fallback, when no wallet announces itself (traction plan P0-9).

/** The EIP-1193 surface /ask uses. */
export interface Eip1193Provider {
  request(args: { method: string; params?: unknown }): Promise<unknown>;
}

export interface WalletInfo {
  uuid: string;
  name: string;
  icon: string;
  rdns: string;
}

export interface InjectedWallet {
  info: WalletInfo;
  provider: Eip1193Provider;
}

const ANNOUNCE = "eip6963:announceProvider";
const REQUEST = "eip6963:requestProvider";

const isText = (v: unknown, max: number): v is string => typeof v === "string" && v.length > 0 && v.length <= max;

/** The announcement's wallet, or null when it is not one: a page or an extension can dispatch anything. */
function walletOf(detail: unknown): InjectedWallet | null {
  if (detail === null || typeof detail !== "object") return null;
  const { info, provider } = detail as { info?: Partial<WalletInfo>; provider?: Partial<Eip1193Provider> };
  if (!info || !isText(info.uuid, 128) || !isText(info.name, 64) || typeof info.rdns !== "string") return null;
  if (!provider || typeof provider.request !== "function") return null;
  return { info: { uuid: info.uuid, name: info.name, icon: typeof info.icon === "string" ? info.icon : "", rdns: info.rdns }, provider: provider as Eip1193Provider };
}

/** The uuid of the wallet window.ethereum gives: never an EIP-6963 uuid, which is a UUID. */
export const FALLBACK_UUID = "window.ethereum";
/**
 * Its name, in "Send with Browser wallet": window.ethereum says nothing reliable about which wallet it is (many set
 * isMetaMask), so the page names none.
 */
export const FALLBACK_NAME = "Browser wallet";
/** How long the page waits for an EIP-6963 announcement before it offers window.ethereum instead. */
export const FALLBACK_AFTER_MS = 600;
/** The event a wallet that injects window.ethereum late dispatches once it has (MetaMask's legacy signal). */
const INITIALIZED = "ethereum#initialized";

/**
 * The wallet window.ethereum gives, for a browser whose wallet does not announce itself through EIP-6963 (an older
 * extension, or a wallet app's own browser), or null when there is none. Reading it can throw, so it is read once, here.
 */
function injectedFallback(target: Window): InjectedWallet | null {
  let provider: unknown;
  try {
    provider = (target as unknown as { ethereum?: unknown }).ethereum;
  } catch {
    return null;
  }
  if (provider === null || typeof provider !== "object" || typeof (provider as Partial<Eip1193Provider>).request !== "function") return null;
  return { info: { uuid: FALLBACK_UUID, name: FALLBACK_NAME, icon: "", rdns: "" }, provider: provider as Eip1193Provider };
}

/**
 * Listens for wallet announcements, then asks every wallet to announce itself. `onChange` gets the whole list each time a
 * new wallet arrives, in arrival order, one entry per uuid. When no wallet has announced itself FALLBACK_AFTER_MS after
 * the ask, or a late wallet says it is ready first, window.ethereum is offered alone as the Browser wallet; the first
 * EIP-6963 wallet to announce itself then takes its place, since both are likely the same wallet. Returns the function
 * that stops listening.
 */
export function watchWallets(target: Window, onChange: (wallets: InjectedWallet[]) => void): () => void {
  const wallets = new Map<string, InjectedWallet>();
  let fellBack = false;
  const onAnnounce = (e: Event) => {
    const w = walletOf((e as CustomEvent).detail);
    if (!w || wallets.has(w.info.uuid)) return;
    wallets.set(w.info.uuid, w);
    fellBack = false;
    onChange([...wallets.values()]);
  };
  const fallBack = () => {
    if (wallets.size > 0 || fellBack) return;
    const w = injectedFallback(target);
    if (!w) return;
    fellBack = true;
    onChange([w]);
  };
  target.addEventListener(ANNOUNCE, onAnnounce);
  target.addEventListener(INITIALIZED, fallBack);
  target.dispatchEvent(new Event(REQUEST));
  const timer = setTimeout(fallBack, FALLBACK_AFTER_MS);
  return () => {
    clearTimeout(timer);
    target.removeEventListener(ANNOUNCE, onAnnounce);
    target.removeEventListener(INITIALIZED, fallBack);
  };
}
