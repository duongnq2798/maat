"use client";

import { lazy, Suspense, useCallback, useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { Address, Hash } from "viem";
import { Balance } from "@/components/instrument/Balance";
import { Lamp, type LampState } from "@/components/instrument/Lamp";
import { BRIEF_PRIVATE, CAPS_LINE, GAS_LINE, GAS_LINE_SPONSORED, STARTER_BRIEFS } from "@/content/ask-dare";
import { OWN_FEE, SPONSOR_REFUSED, SPONSOR_SAY, type OwnFeeReason } from "@/content/ask-sponsor";
import { formatInt } from "@/content/format";
import { basescanTx } from "@/lib/chain/basescan";
import { briefFromFragment, briefIdsIn, checkBrief, MAX_BRIEF_BYTES, waitForReceipt, type InboxDeployment, type ReceiptWait } from "@/lib/chain/inbox";
import type { LedgerClient } from "@/lib/chain/load";
import { baseAccountProvider } from "@/lib/wallet/base-account";
import { weighMarks } from "@/lib/live/weigh";
import { readBuilderCode, type BuilderCodeRead } from "@/lib/wallet/builder-code";
import { watchWallets, type Eip1193Provider, type InjectedWallet } from "@/lib/wallet/eip6963";
import { suffixIn } from "@/lib/wallet/suffix";
import { bundleTxHash, declinedInWallet, ensureBase, requestAccount, sendBriefCalls, sendBriefInjected, walletErrorText } from "@/lib/wallet/send";
import type { SponsorPlan } from "@/lib/wallet/sponsor";
import type { JournalRead } from "@/lib/chain/ledger";
import { BriefReceipt, type BlockTime, type IncludedBrief } from "./BriefReceipt";
import { CHECK_FIRST, FROM_CHECK } from "./handoff";
import { useBriefFollow, type FollowOptions } from "./useBriefFollow";

/**
 * Where a brief is, in the order the chain answers (redesign 2026-11-30, M2): written, then with the wallet to sign,
 * then with Base, then on Base, which only a receipt with the inbox's Brief log shows. A failed step stays where it
 * failed. There is no hold to send: the wallet's own confirmation is the guard.
 */
type Status =
  | { step: "idle" }
  | { step: "sign"; text: string }
  | { step: "base"; text: string; hash?: Hash }
  | { step: "late"; hash: Hash; text: string }
  /** On Base. `time` is the block's time once read: the receipt opens with it, at its final size. */
  | { step: "done"; included: IncludedBrief; time?: BlockTime }
  | { step: "error"; at: "write" | "sign" | "base"; stop: Stop; text: string; hash?: Hash };

/** How a failed phase ended, in the word the rail adds to its name: the wallet's user declined, Base reverted it, or another failure. */
type Stop = "declined" | "reverted" | "failed";

/** The four phases, as the rail under the Send buttons names them. */
export const PHASES = [
  { key: "write", word: "Write" },
  { key: "sign", word: "Sign in your wallet" },
  { key: "base", word: "Waiting for Base" },
  { key: "done", word: "On Base" },
] as const;
type PhaseKey = (typeof PHASES)[number]["key"];

const phaseOf = (s: Status): PhaseKey => (s.step === "idle" ? "write" : s.step === "late" ? "base" : s.step === "error" ? s.at : s.step);

/**
 * The phase in progress draws its lamp as a ring in the pass colour: the Lamp's ring (data-lamp="skip", whose border is
 * --color-ink-3) with that token set to --color-lamp-pass for this one item, so no new CSS reaches the stylesheet. A
 * passed phase is lit, so the ring reads as "now", never as the instrument's grey SKIP.
 */
const NOW_RING = { "--color-ink-3": "var(--color-lamp-pass)" } as CSSProperties;

/** A rail item: one grid cell, where the lamp and its other size's sizer lie on each other. Inline: no new CSS rule. */
const CELL = { display: "grid" } as const;

/**
 * The phases as lamps (review of 30 Nov): a phase passed is lit; the phase the brief is in prints its word at the
 * label size, in ink, beside a ring in the pass colour; a phase not reached is unlit, in the instrument's small mono.
 * The phase that failed lights the refuse lamp and says how it ended ("· declined", "· reverted", "· failed"); a wait
 * that stopped asking Base says "· stopped checking". On Base lights only with the receipt.
 *
 * Each lamp is as wide as its word at either size: the size it does not show is laid out under it, invisible. So when
 * the wallet signs and the brief moves from one phase to the next, with no click, no lamp after them moves.
 */
function PhaseRail({ status }: { status: Status }) {
  const at = PHASES.findIndex((p) => p.key === phaseOf(status));
  const lamp = (i: number): LampState =>
    i < at || status.step === "done" ? "pass" : i > at ? "reading" : status.step === "error" ? "refuse" : "skip";
  const word = (i: number) => {
    const name = PHASES[i]!.word;
    if (i !== at) return name;
    if (status.step === "error") return `${name} · ${status.stop}`;
    return status.step === "late" ? `${name} · stopped checking` : name;
  };
  return (
    <ol aria-label="Sending a brief" data-send-phase={PHASES[at]!.key} className="m-0 flex list-none flex-wrap items-center gap-x-4 gap-y-1 p-0">
      {PHASES.map((p, i) => (
        <li key={p.key} aria-current={i === at ? "step" : undefined} style={i === at && lamp(i) === "skip" ? { ...NOW_RING, ...CELL } : CELL}>
          <span style={{ gridArea: "1 / 1" }}>
            <Lamp state={lamp(i)} word={word(i)} size={i === at ? "label" : "small"} />
          </span>
          <span aria-hidden="true" style={{ gridArea: "1 / 1", visibility: "hidden" }}>
            <Lamp state={lamp(i)} word={p.word} size={i === at ? "small" : "label"} />
          </span>
        </li>
      ))}
    </ol>
  );
}

/** What the status line says while the brief is with the wallet or with Base, for a wallet named `name`. */
const SAY = {
  connecting: (name: string) => `Connecting to ${name}…`,
  checking: (name: string) => `Checking that ${name} is on Base…`,
  confirm: (name: string) => `Confirm the brief in ${name}.`,
  bundled: (name: string) => `${name} took the call. Waiting for its transaction…`,
  signed: (name: string) => `${name} signed it. Waiting for Base to include it…`,
  onBase: (brief: number, block: bigint) => `Brief #${brief} is on Base, in block ${formatInt(Number(block))}.`,
} as const;

/** Under the Send buttons once the page stops waiting for Base: the first brief may still be included. */
export const LATE_SEND = "Base may still include the first one: sending again sends a second brief, with its own gas.";

/**
 * What the wallets' row says while no browser wallet has announced itself (EIP-6963): what to do instead, in plain
 * words. It keeps within the row's pill height from 320 px up (three lines at most), so a wallet that announces itself
 * late moves nothing (e2e/ask.spec.ts). It names no wallet app's own browser: the page falls back to window.ethereum
 * there (lib/wallet/eip6963.ts), but "open it in Coinbase Wallet (formerly the Base App)" waits for the owner's test in
 * those browsers (traction plan P0-11; /ask?diag=1, app/(site)/ask/WalletDiag.tsx, reads what such a browser injects).
 */
export const NO_WALLET = "No wallet in this browser. Use Base Account below: it signs in with a passkey, no extension needed.";

/** NO_WALLET's leading: three lines of 13 px at 1.3 are 50.7 px, under the 52 px pill the row holds at 320 to 390 px. */
const NO_WALLET_LEADING = { lineHeight: 1.3 } as const;

/**
 * The Send label's size: the lead's 17 px from a 386 px viewport up, down to 14 px at 320, so every Send label the
 * common wallets give ("Send with Coinbase Wallet" is the longest) keeps one line from 320 px up (review of #170: at
 * 17 px it took two lines below 390). Inline, as the padding, so no new rule reaches the stylesheet the landing shares.
 */
const SEND_FONT = "clamp(14px, 4.4vw, 17px)";

/** The Send buttons' side padding: .pill-dark's 22 px from a 440 px viewport up, 16 px at 320. */
const SEND_PAD = "clamp(16px, 5vw, 22px)";

/**
 * The height of a Send button on .pill-dark (app/globals.css): 14 px of padding above and below the taller of its
 * 24 px face and its label's line at the page's 1.5, so the wallets' row is as tall with its note as with a wallet's
 * button. The label never wraps (a name too long for the line ends in an ellipsis), so this holds for any wallet.
 */
const PILL_HEIGHT = `calc(28px + max(24px, 1.5 * ${SEND_FONT}))`;

/**
 * The Send buttons' look (premium-product-ui 2.2: the signature action looks like the product's main object): the full
 * column, up to 28rem, the label centred after its face. The width cap, the size and the padding are inline, so no new
 * rule reaches the stylesheet the landing shares.
 */
const SEND = "w-full cursor-pointer justify-center disabled:cursor-not-allowed disabled:opacity-50";
const SEND_STYLE = { maxWidth: "28rem", fontSize: SEND_FONT, paddingInline: SEND_PAD } as const;

/** Nine unlit ticks: the Balance before anything is weighed. */
const UNWEIGHED = weighMarks("OK", false);

/**
 * On a dark Send button under the pointer, which .pill-dark:hover turns accent, the face is drawn in one light tone, so
 * its feather, the mark's blue, does not sink into the accent (review of #170). Inline, as the rest of the face.
 */
const FACE_ON_ACCENT = { filter: "brightness(0) invert(1)" } as const;

/**
 * The face every Send button wears (redesign "One balance", the signature): the Balance, level, with every tick unlit,
 * because sending a brief weighs nothing. The vault weighs only an intent, and only once Claude adopts the brief into
 * one; the feed then draws that Decision's weighing on the brief. So the face never lights a tick or tips the beam,
 * whatever the phase: the rail under the buttons follows the chain. On the dark button it is drawn in the Readout's
 * inverse tone, and in one light tone while that button is hovered (`onAccent`). aria-hidden, as every Balance: the
 * button's name is its label.
 */
export function SendFace({ tone, onAccent = false }: { tone: "ink" | "inverse"; onAccent?: boolean }) {
  return (
    <span data-send-face={onAccent ? "on-accent" : ""} className="flex shrink-0" style={onAccent ? FACE_ON_ACCENT : undefined}>
      <Balance verdict="reading" checks={UNWEIGHED} size={24} tone={tone} />
    </span>
  );
}

/** A Send button's label: one line, an ellipsis for a name too long for it; the button's name keeps the whole text. */
function SendLabel({ text }: { text: string }) {
  return <span className="min-w-0 truncate">{text}</span>;
}

/** Why the Send buttons are off while the box is empty. */
const WRITE_FIRST = "Write a brief first.";

/** The status line's type, for the line and for its place. */
const STATUS_LINE = "m-0 text-[15px] text-ink-2 [overflow-wrap:anywhere]";

/** The button that opens the receipt again: the receipt's Copy hash look, with its 44 px target. */
const SHOW_RECEIPT = "tap cursor-pointer rounded-md border border-line-strong bg-white px-2 py-0.5 text-xs text-ink hover:border-ink";

/** A line laid out only to hold a place: in the cell of the line it stands for, invisible, never read or focused. */
function Held({ children, className = "m-0 text-[13px] text-ink-2" }: { children: ReactNode; className?: string }) {
  return (
    <p aria-hidden="true" inert data-nosnippet="" className={className} style={{ gridArea: "1 / 1", visibility: "hidden" }}>
      {children}
    </p>
  );
}

/** The Basescan link's words, as TxLink sets them, for a place: no link, no hash. */
const TX_WORDS = <span className="font-mono text-[13px]">View the transaction on Basescan</span>;

/**
 * The status line's place from a Send click on: each thing the line says on the way to Base for this wallet, and when
 * the wallet declines, laid out in the line's cell. The line Base's receipt brings ("Brief #N is on Base, in block N."
 * and its button) is shorter than the wallet's "signed it" line with its link at every width, so the place never says
 * the brief is on Base before it is (e2e/ask.spec.ts checks the receipt moves nothing from 360 to 1440). A rarer end
 * (Base reverting it, no Brief log, a wait that stopped checking, a wallet's own error) can say more, and then the line
 * grows.
 */
function StatusPlace({ name, sponsor = [] }: { name: string; sponsor?: readonly string[] }) {
  const lines = [
    SAY.connecting(name),
    SAY.checking(name),
    SAY.confirm(name),
    SAY.bundled(name),
    // While a paymaster is set: what the paymaster module says on the way (lib/wallet/sponsor.ts).
    ...sponsor,
    walletErrorText({ code: 4001 }),
    <>
      {SAY.signed(name)} {TX_WORDS}
    </>,
  ];
  return lines.map((line, i) => (
    // The lines never change order, so their place is their key.
    <Held key={i} className={STATUS_LINE}>
      {line}
    </Held>
  ));
}

type Via = { kind: "injected"; wallet: InjectedWallet } | { kind: "base-account" };

/** The hover key of the Base Account button: no EIP-6963 uuid can take it, since those are UUIDs. */
const BASE_ACCOUNT_KEY = "base-account";

export interface BriefFormDeps {
  /** The wallets to offer; by default the EIP-6963 announcements on window. */
  watch?: (onChange: (wallets: InjectedWallet[]) => void) => () => void;
  baseAccount?: () => Promise<Eip1193Provider>;
  /** How long and how often to ask Base for the receipt; by default waitForReceipt's own. */
  receiptWait?: ReceiptWait;
  /** Reads the published journal the receipt follows the brief in; readJournal by default. */
  journal?: () => Promise<JournalRead>;
  /** The follow-up's timing; FOLLOW_EVERY_MS and FOLLOW_FOR_MS by default. Only tests set it. */
  follow?: Pick<FollowOptions, "everyMs" | "forMs">;
  /** Asks the paymaster proxy for its status; fetch by default. Only tests set it. */
  sponsorFetch?: typeof fetch;
}

/** The paymaster module (lib/wallet/sponsor.ts): loaded with import() only while a paymaster is set. */
type Sponsor = typeof import("@/lib/wallet/sponsor");
const loadSponsor = () => import("@/lib/wallet/sponsor");

/**
 * Every line the paymaster module can put in the status line for a wallet named `name`, for its place. The words are
 * imported here, not read from the loaded module, so the place holds them from the first paint: added once the module
 * loaded, the longest of them grew the place and moved what is under it (CLS above 0 at 768 px, e2e/ask.spec.ts).
 */
const sponsorLines = (name: string) => [
  SPONSOR_SAY.checking(name),
  SPONSOR_SAY.sponsored(name),
  ...(Object.keys(OWN_FEE) as OwnFeeReason[]).map((why) => SPONSOR_SAY.ownFee(name, why)),
  SPONSOR_REFUSED,
];

function TxLink({ hash }: { hash: Hash }) {
  return (
    <a href={basescanTx(hash)} target="_blank" rel="noopener noreferrer" className="font-mono text-[13px]">
      View the transaction on Basescan
    </a>
  );
}

/** What the Builder Code is for, the same words while it is read and once it is. */
export const CODE_WORDS =
  "The page reads it from the vault's first Decision. A browser wallet puts it at the end of the brief's calldata (ERC-8021). Base Account is asked to add it through the dataSuffix capability, and may leave it out. Once the brief is included, the page checks the calldata.";

/**
 * The Builder Code: read from the vault's first Decision, or why not, in which case the brief goes without. While it is
 * read, the block already holds its two lines, "Builder Code …" in mono and what the code is for; once read, only the
 * first line's one text node changes, so nothing in or under the block moves (CLS 0, review of 30 Nov).
 */
function CodeLine({ code }: { code: BuilderCodeRead | null }) {
  if (code !== null && code.state === "unavailable") {
    return (
      <p data-builder-code="none" className="m-0 max-w-[720px] text-[13px] text-ink-2">
        The Builder Code could not be read: {code.why}. Briefs are sent without it.
      </p>
    );
  }
  const reading = code === null;
  return (
    <div
      data-builder-code={reading ? undefined : code.code}
      data-builder-code-reading={reading ? "" : undefined}
      className="flex max-w-[720px] flex-col gap-1 text-[13px] text-ink-2"
    >
      {/* One text node, "…" while the code is read: the site's reading mark. */}
      <p className="m-0 font-mono text-ink">{`Builder Code ${reading ? "…" : code.code}`}</p>
      <p className="m-0">{CODE_WORDS}</p>
    </div>
  );
}

/**
 * The starter briefs (traction plan S1): chips that put a dare in the box, to edit. A chip never sends: the wallet's own
 * confirmation, after a Send click, is the only way out. On a phone they run in one row that scrolls sideways, its ends
 * faded inside the card's padding, so they take one line of the first screen; from 640 px they wrap.
 */
function StarterBriefs({ disabled, onPick }: { disabled: boolean; onPick: (brief: string) => void }) {
  return (
    <div
      role="group"
      aria-label="Starter briefs"
      className={`-mx-5 flex items-center gap-2 overflow-x-auto px-5 py-1.5 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 ${STARTER_FADE}`}
      style={STARTER_RAIL}
    >
      <span aria-hidden="true" className="shrink-0 font-mono text-[11px] text-ink-2">
        Try one
      </span>
      {STARTER_BRIEFS.map((brief) => (
        <button
          key={brief}
          type="button"
          disabled={disabled}
          onClick={() => onPick(brief)}
          className="tap shrink-0 cursor-pointer whitespace-nowrap rounded-full border border-line-strong bg-white px-3 py-1.5 text-[13px] text-ink-body hover:border-ink hover:text-ink disabled:cursor-not-allowed disabled:opacity-50"
        >
          {brief}
        </button>
      ))}
    </div>
  );
}

/**
 * The chips' row scrolls sideways with no scrollbar: on a phone its faded ends (STARTER_FADE) say it goes on. It never
 * scrolls up and down: each chip's 44 px target (.tap) reaches past the chip, and would otherwise let a click scroll the
 * row a few pixels and cut its chips.
 */
const STARTER_RAIL = { scrollbarWidth: "none", overflowY: "hidden" } as const;

/**
 * Below 640 px, both ends of the chips' row fade over the card's 20 px padding, so a chip cut at the edge says the row
 * goes on, and the first and last chips show whole once scrolled to. From 640 px the row wraps, nothing is cut, and
 * nothing fades.
 */
const STARTER_FADE = "max-sm:[mask-image:linear-gradient(to_right,transparent,#000_20px,#000_calc(100%-20px),transparent)]";

/**
 * The agent kit, in its own chunk, loaded the first time "For builders" opens: no first screen shows it, so /ask's
 * HTML and linked scripts stay as they were (e2e/weight.spec.ts weighs only what the page links).
 */
const AgentKit = lazy(() => import("./AgentKit").then((m) => ({ default: m.AgentKit })));

/** The guide for sending a brief from a script or an agent. */
export const BRIEF_GUIDE = "/docs/guides/brief-the-agent";

/**
 * "For builders", closed by default: the Builder Code and what ERC-8021 does with it, the agent kit (the brief in the
 * box as code a builder's own wallet or agent sends, traction plan P0-9) and the guide. A reader who knows nothing about
 * crypto never needs it to send a brief; a builder opens it. The kit loads and renders only once the disclosure is
 * open: in the page, its code and snippets would add about 2.7 kB of gzip to /ask's scripts and 2.2 kB to its HTML.
 */
function ForBuilders({ code, inbox, text }: { code: BuilderCodeRead | null; inbox: Address; text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <details className="group max-w-[720px]" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="tap flex w-fit cursor-pointer list-none items-center gap-1.5 font-mono text-[12px] text-ink-2 hover:text-ink [&::-webkit-details-marker]:hidden">
        <span aria-hidden="true" className="inline-block text-[12px] group-open:rotate-90">
          ▸
        </span>
        <span>For builders</span>
        <span>· send from your agent</span>
      </summary>
      <div className="flex flex-col gap-3 pt-3">
        <CodeLine code={code} />
        {open ? (
          <Suspense fallback={<p className="m-0 font-mono text-[12px] text-ink-2">Loading the agent kit…</p>}>
            <AgentKit inbox={inbox} text={text} code={code?.state === "read" ? code.code : null} />
          </Suspense>
        ) : null}
        <a href={BRIEF_GUIDE} className="w-fit text-[13px]">
          Brief the agent from a script or your own agent: the guide
        </a>
      </div>
    </details>
  );
}

export function BriefForm({
  inbox,
  vault,
  deployTx,
  client,
  onIncluded,
  onAccount,
  onWeighed,
  handoff = null,
  paymaster = null,
  deps = {},
}: {
  inbox: InboxDeployment;
  vault: Address;
  deployTx: Hash | null;
  client: LedgerClient;
  onIncluded: () => void;
  /** The account a wallet gave the page for a send, so the feed can mark that wallet's briefs "yours". */
  onAccount?: (account: Address) => void;
  /** Called once the journal the receipt follows has the sent brief's row, so the feed can read it too. */
  onWeighed?: () => void;
  /**
   * A brief the free vault check handed over ("Brief the agent about this", P0-10): each new `n` puts its text in the
   * box, to edit, and focuses it. It sends nothing. While a wallet has a brief, it waits until the box is the reader's again.
   */
  handoff?: { text: string; n: number } | null;
  /**
   * The paymaster proxy (content/ask-open.ts, ASK_PAYMASTER), or null. With null the send is today's, byte for byte;
   * set, a wallet that says it can use a paymaster, while the proxy has room, sends with Maat's paymaster paying the fee.
   */
  paymaster?: string | null;
  deps?: BriefFormDeps;
}) {
  const id = useId();
  const [text, setText] = useState("");
  // Where the box's text came from while it is unedited: a link's fragment, or the free vault check's handoff.
  const [filledFrom, setFilledFrom] = useState<"link" | "check" | null>(null);
  const [wallets, setWallets] = useState<InjectedWallet[]>([]);
  // The Send button under the pointer (a wallet's uuid, or BASE_ACCOUNT_KEY), so a dark one's face reads on its hover.
  const [hot, setHot] = useState<string | null>(null);
  const [code, setCode] = useState<BuilderCodeRead | null>(null);
  const [status, setStatus] = useState<Status>({ step: "idle" });
  // From a Send click until the brief is edited: the wallet's name, so the lines under the buttons keep their place.
  const [held, setHeld] = useState<string | null>(null);
  const [receiptOpen, setReceiptOpen] = useState(false);
  const showReceipt = useRef<HTMLButtonElement>(null);
  const textBox = useRef<HTMLTextAreaElement>(null);
  // The dialog shuts on Escape or Close; the focus goes back to the button that opens it again. Shut by its link to the
  // brief's row, the focus is the feed's: the row takes it.
  const closeReceipt = useCallback((to?: "feed") => {
    setReceiptOpen(false);
    if (to !== "feed") requestAnimationFrame(() => showReceipt.current?.focus());
  }, []);
  const codeRead = useRef<Promise<BuilderCodeRead> | null>(null);
  const depsRef = useRef(deps);
  // From the moment the brief is on Base, the receipt follows it in the public journal, open or shut (P0-5).
  const landed = status.step === "done" ? { id: status.included.brief, txHash: status.included.hash } : null;
  const follow = useBriefFollow(landed, { read: deps.journal, onFound: onWeighed, ...deps.follow });
  const runs = useRef(0);
  const check = checkBrief(text);
  const busy = status.step === "sign" || status.step === "base";
  // Said in the status line, under the Send buttons, so the note moves neither the brief nor the buttons when it appears.
  const fillNote = status.step === "idle" && filledFrom !== null && text !== "" ? filledFrom : null;
  const handedOver = useRef(0);
  // Whether the next send skips the paymaster, after the wallet said it refused one (no second prompt: the reader
  // clicks again).
  const skipSponsor = useRef(false);

  // While a paymaster is set, the paymaster module is fetched early, so a click does not wait for it.
  useEffect(() => {
    if (paymaster) void loadSponsor().catch(() => {});
  }, [paymaster]);

  useEffect(() => {
    const watch = depsRef.current.watch ?? ((onChange) => watchWallets(window, onChange));
    return watch(setWallets);
  }, []);

  useEffect(() => {
    // A link such as /ask#brief=... fills the box to read and edit. Nothing is sent until the user picks a wallet.
    const linked = briefFromFragment(window.location.hash);
    if (linked === null) return;
    setText(linked);
    setFilledFrom("link");
  }, []);

  useEffect(() => {
    if (handoff === null || handoff.n === handedOver.current || busy) return;
    handedOver.current = handoff.n;
    setText(handoff.text);
    setFilledFrom("check");
    setHeld(null);
    // The box is above the check: it scrolls to the middle of the screen, smooth or at once under reduced motion (the
    // html element's scroll-behavior, app/globals.css), and takes the focus, where the reader edits the brief.
    const box = textBox.current;
    box?.focus({ preventScroll: true });
    box?.scrollIntoView?.({ block: "center" });
  }, [handoff, busy]);

  useEffect(() => {
    let live = true;
    const read = readBuilderCode(client, { vault, deployTx }).catch((): BuilderCodeRead => ({ state: "unavailable", why: "the read failed" }));
    codeRead.current = read;
    void read.then((r) => live && setCode(r));
    return () => {
      live = false;
    };
  }, [client, vault, deployTx]);

  const send = async (via: Via) => {
    // The box is read-only from here until the brief is included or fails, so `sent` stays the text the page shows.
    const sent = text;
    const run = ++runs.current;
    const name = via.kind === "injected" ? via.wallet.info.name : "Base Account";
    setHeld(name);
    setReceiptOpen(false);
    if (!check.ok) {
      setStatus({ step: "error", at: "write", stop: "failed", text: check.problem });
      return;
    }
    // The phase a thrown error stopped in: the wallet's until it returns the transaction, Base's after.
    let at: "sign" | "base" = "sign";
    try {
      setStatus({ step: "sign", text: SAY.connecting(name) });
      const provider = via.kind === "injected" ? via.wallet.provider : await (depsRef.current.baseAccount ?? baseAccountProvider)();
      const account = await requestAccount(provider);
      onAccount?.(account);
      const read = await (codeRead.current ?? Promise.resolve<BuilderCodeRead>({ state: "unavailable", why: "the read did not start" }));
      const suffix = read.state === "read" ? read.suffix : null;
      if (via.kind === "injected") {
        setStatus({ step: "sign", text: SAY.checking(name) });
        await ensureBase(provider);
      }
      // With a paymaster set, and not just refused: ask the wallet, then the proxy (lib/wallet/sponsor.ts). With none,
      // nothing here runs and the wallet gets today's requests.
      const pm = paymaster && !skipSponsor.current ? paymaster : null;
      skipSponsor.current = false;
      const m = pm ? await loadSponsor() : null;
      let plan: SponsorPlan | null = null;
      if (m && pm) {
        setStatus({ step: "sign", text: m.SPONSOR_SAY.checking(name) });
        plan = await m.sponsorPlan(provider, account, pm, { fetchImpl: depsRef.current.sponsorFetch });
      }
      const sponsored = plan?.sponsored === true;
      const ownFee = plan && !plan.sponsored && plan.why !== "wallet" ? plan.why : null;
      setStatus({ step: "sign", text: m && sponsored ? m.SPONSOR_SAY.sponsored(name) : m && ownFee ? m.SPONSOR_SAY.ownFee(name, ownFee) : SAY.confirm(name) });
      // A browser wallet that said it can use a paymaster speaks EIP-5792, so it sends with wallet_sendCalls, sponsored
      // or not; any other keeps today's eth_sendTransaction.
      const viaCalls = via.kind === "base-account" || (plan !== null && (plan.sponsored || plan.why !== "wallet"));
      let hash: Hash | null;
      if (!viaCalls) {
        hash = await sendBriefInjected({ provider, account, inbox: inbox.inbox, text: sent, suffix });
      } else {
        let bundle: { id: string };
        try {
          bundle = await sendBriefCalls({ provider, account, inbox: inbox.inbox, text: sent, suffix, paymaster: sponsored ? pm : null });
        } catch (e) {
          // The paymaster did not pay: say so, and let the next click send with the reader's own fee. Never a second
          // prompt now, and a decline in the wallet is never one of these.
          if (!(m && sponsored && m.paymasterRefused(e))) throw e;
          skipSponsor.current = true;
          setStatus({ step: "error", at, stop: "failed", text: m.SPONSOR_REFUSED });
          return;
        }
        at = "base";
        setStatus({ step: "base", text: SAY.bundled(name) });
        hash = await bundleTxHash(provider, bundle.id, name);
        if (!hash) {
          setStatus({ step: "error", at, stop: "failed", text: `${name} did not report a transaction for the call. Check it in your wallet.` });
          return;
        }
      }
      at = "base";
      setStatus({ step: "base", hash, text: SAY.signed(name) });
      const receipt = await waitForReceipt(client, hash, depsRef.current.receiptWait);
      if (receipt === null) {
        setStatus({ step: "late", hash, text: "Base has not included it yet. Check it on Basescan, or reload the page in a minute." });
        return;
      }
      const block = formatInt(Number(receipt.blockNumber));
      if (receipt.status === "reverted") {
        setStatus({ step: "error", at, stop: "reverted", hash, text: `The transaction reverted in block ${block}.` });
        return;
      }
      // A smart wallet's transaction can succeed while the brief's call inside it fails: only a Brief log shows it landed.
      const [briefId] = briefIdsIn(receipt.logs, inbox.inbox);
      if (briefId === undefined) {
        setStatus({ step: "error", at, stop: "failed", hash, text: `Included in block ${block}, but the transaction emitted no Brief from the inbox, so the brief is not in the feed.` });
        return;
      }
      // Sent through Maat's paymaster: Base's receipt says whether a paymaster paid (lib/chain/sponsored.ts).
      const paid = sponsored ? await import("@/lib/chain/sponsored").then((c) => c.paymasterOf(receipt.logs, account) !== null, () => false) : false;
      const included: IncludedBrief = { hash, block: receipt.blockNumber, brief: briefId, ...(paid ? { sponsored: true as const } : {}) };
      setStatus({ step: "done", included });
      setText((t) => (t === sent ? "" : t));
      onIncluded();
      // What the receipt shows besides the receipt itself, read before it opens, so it opens at its final size: the
      // block's time, and, for a brief sent with the Builder Code, whether the calldata carries it.
      const [time, check] = await Promise.all([
        client.getBlock({ blockNumber: receipt.blockNumber }).then(
          (b): BlockTime => ({ state: "read", sec: Number(b.timestamp) }),
          (): BlockTime => ({ state: "failed" }),
        ),
        suffix
          ? client.getTransaction({ hash }).then(
              (t) => suffixIn(t.input, suffix),
              () => "unread" as const,
            )
          : Promise.resolve(undefined),
      ]);
      // Skipped when another brief was sent meanwhile: the receipt is that brief's.
      if (runs.current !== run) return;
      setStatus({ step: "done", included: check === undefined ? included : { ...included, suffix: check }, time });
      setReceiptOpen(true);
    } catch (e) {
      setStatus({ step: "error", at, stop: declinedInWallet(e) ? "declined" : "failed", text: walletErrorText(e) });
    }
  };

  // Why the send buttons are off, said under them: a brief to write or shorten first. While a wallet has the brief, the
  // status line under them says what it waits for, and the buttons point to it. Once the page stops waiting for Base,
  // the buttons are on again, and the line says what one more send does while the first may still be included.
  const why = busy
    ? null
    : !check.ok
      ? check.bytes === 0
        ? WRITE_FIRST
        : `Shorten it to ${MAX_BRIEF_BYTES} bytes first.`
      : status.step === "late"
        ? LATE_SEND
        : null;
  const whyId = `${id}-why`;
  return (
    <div className="card flex flex-col gap-4 p-5 sm:p-6">
      <div className="flex flex-col gap-1.5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 font-mono text-[11px] text-ink-2">
          <label htmlFor={`${id}-text`}>Your brief</label>
          <span id={`${id}-private`}>{BRIEF_PRIVATE}</span>
        </div>
        <textarea
          ref={textBox}
          id={`${id}-text`}
          rows={3}
          value={text}
          readOnly={busy}
          onChange={(e) => {
            setText(e.target.value);
            setFilledFrom(null);
            setHeld(null);
          }}
          aria-describedby={fillNote ? `${id}-private ${id}-bytes ${id}-filled` : `${id}-private ${id}-bytes`}
          className="w-full min-w-0 resize-y rounded-[10px] border border-line-strong bg-white p-3 text-[15px] leading-relaxed text-ink"
          placeholder="Write your own dare, or start from one below."
        />
      </div>
      {/* The count, and on its line the way to the free vault check (P0-10): the check comes first, at no cost in height. */}
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <p id={`${id}-bytes`} data-brief-bytes={check.bytes} className={`m-0 font-mono text-[12px] ${check.ok || check.bytes === 0 ? "text-ink-2" : "text-refuse"}`}>
          {/* One text node: when a link fills the box, the count changes in place and moves no text after it. */}
          {`${check.bytes} / ${MAX_BRIEF_BYTES} bytes${check.ok || check.bytes === 0 ? "" : `: ${check.problem}`}`}
        </p>
        <a href="#check" data-check-first="" className="tap whitespace-nowrap text-[13px] leading-[18px]">
          {CHECK_FIRST}
          {/* The check is under the form on a phone and beside it from 1024 px. */}
          <span aria-hidden="true" className="lg:hidden"> ↓</span>
          <span aria-hidden="true" className="max-lg:hidden"> →</span>
        </a>
      </div>
      <StarterBriefs
        disabled={busy}
        onPick={(brief) => {
          setText(brief);
          setFilledFrom(null);
          setHeld(null);
          textBox.current?.focus();
        }}
      />
      <div className="flex flex-col items-start gap-2">
        {/* The browser wallets' row, or the line that says none announced itself, at a pill's height either way, so
            nothing under it moves when a wallet announces itself after the first paint (CLS 0, review of 30 Nov). */}
        <div className="flex w-full flex-wrap items-center gap-2" style={{ maxWidth: SEND_STYLE.maxWidth, minHeight: PILL_HEIGHT }}>
          {wallets.length > 0 ? (
            wallets.map((w) => (
              <button
                key={w.info.uuid}
                type="button"
                disabled={busy || !check.ok}
                aria-describedby={why ? whyId : busy ? `${id}-status` : undefined}
                onClick={() => void send({ kind: "injected", wallet: w })}
                onPointerEnter={() => setHot(w.info.uuid)}
                onPointerLeave={() => setHot(null)}
                style={SEND_STYLE}
                className={`pill-dark border-0 ${SEND}`}
              >
                <SendFace tone="inverse" onAccent={hot === w.info.uuid && !(busy || !check.ok)} />
                <SendLabel text={`Send with ${w.info.name}`} />
              </button>
            ))
          ) : (
            <p data-no-wallet="" className="m-0 text-[13px] text-ink-2" style={NO_WALLET_LEADING}>
              {NO_WALLET}
            </p>
          )}
        </div>
        {/* Base Account is the one Send button, so the main action, until a browser wallet announces itself; then it is
            the second way, drawn as a line button. Both looks keep its 1 px border, transparent on the dark one, so the
            swap moves nothing. */}
        <button
          type="button"
          disabled={busy || !check.ok}
          aria-describedby={why ? whyId : busy ? `${id}-status` : undefined}
          onClick={() => void send({ kind: "base-account" })}
          data-send-look={wallets.length > 0 ? "second" : "main"}
          onPointerEnter={() => setHot(BASE_ACCOUNT_KEY)}
          onPointerLeave={() => setHot(null)}
          style={wallets.length > 0 ? SEND_STYLE : { ...SEND_STYLE, borderColor: "transparent" }}
          className={wallets.length > 0 ? `pill-line bg-white ${SEND}` : `pill-dark border ${SEND}`}
        >
          <SendFace tone={wallets.length > 0 ? "ink" : "inverse"} onAccent={wallets.length === 0 && hot === BASE_ACCOUNT_KEY && !(busy || !check.ok)} />
          <SendLabel text="Send with Base Account" />
        </button>
      </div>
      <div className="flex flex-col gap-1.5">
        {/* The why line keeps a line's place whether it says something or not, so the rail stays where it is when the
            first letter is typed and when the box Base cleared says "Write a brief first." again. From a Send click
            until the brief is edited, the status line keeps the place of the longest thing it says on the way to Base
            (StatusPlace), so nothing under it moves when the wallet signs or Base includes the brief (CLS 0; run 3
            measured 0.026 at 390 and 0.033 at 1440). */}
        <div className="grid">
          {why ? (
            <p id={whyId} data-send-why="" className="m-0 text-[13px] text-ink-2" style={{ gridArea: "1 / 1", alignSelf: "start" }}>
              {why}
            </p>
          ) : null}
          <Held>{WRITE_FIRST}</Held>
        </div>
        <PhaseRail status={status} />
        <div className="grid">
          {/* The phase in words, for a screen reader: the rail names it, the line under it says what it waits for. */}
          <div id={`${id}-status`} role="status" aria-live="polite" style={{ gridArea: "1 / 1", alignSelf: "start" }}>
            {fillNote === "link" ? (
              <p id={`${id}-filled`} data-brief-from-link className="m-0 text-[13px] leading-relaxed text-balance text-ink-2">
                Filled in from the link you opened. Read it first: nothing is sent until you pick a wallet and approve it there.
              </p>
            ) : null}
            {fillNote === "check" ? (
              <p id={`${id}-filled`} data-brief-from-check="" className="m-0 text-[13px] leading-relaxed text-balance text-ink-2">
                {FROM_CHECK}
              </p>
            ) : null}
            {status.step === "sign" || status.step === "base" || status.step === "late" ? (
              <p className={STATUS_LINE}>
                <span className="sr-only">{PHASES.find((p) => p.key === phaseOf(status))!.word}:</span> {status.text}
                {status.step !== "sign" && status.hash ? (
                  <>
                    {" "}
                    <TxLink hash={status.hash} />
                  </>
                ) : null}
              </p>
            ) : null}
            {status.step === "error" ? (
              <p className="m-0 text-[15px] text-refuse [overflow-wrap:anywhere]">
                {status.text}
                {status.hash ? (
                  <>
                    {" "}
                    <TxLink hash={status.hash} />
                  </>
                ) : null}
              </p>
            ) : null}
            {status.step === "done" ? (
              <p className={STATUS_LINE}>
                {SAY.onBase(status.included.brief, status.included.block)}
                {follow.state === "found" ? (follow.found.answer.outcome === "skipped" ? " Skipped." : " Weighed.") : null}
                {status.time ? (
                  <>
                    {" "}
                    <button ref={showReceipt} type="button" onClick={() => setReceiptOpen(true)} className={SHOW_RECEIPT}>
                      Show the receipt
                    </button>
                  </>
                ) : null}
              </p>
            ) : null}
          </div>
          {held === null ? null : <StatusPlace name={held} sponsor={paymaster ? sponsorLines(held) : undefined} />}
        </div>
      </div>
      {status.step === "done" && status.time && receiptOpen ? <BriefReceipt included={status.included} time={status.time} onClose={closeReceipt} follow={follow} onFollowAgain={follow.again} /> : null}
      <div className="flex max-w-[720px] flex-col gap-1.5 border-t border-line pt-4 text-[13px] leading-relaxed">
        <p data-ask-gas="" className="m-0 text-ink-body">
          {paymaster ? GAS_LINE_SPONSORED : GAS_LINE}
        </p>
        <p data-ask-caps="" className="m-0 text-ink-2">
          {CAPS_LINE}
        </p>
      </div>
      <ForBuilders code={code} inbox={inbox.inbox} text={text} />
    </div>
  );
}
