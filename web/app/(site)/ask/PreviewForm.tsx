"use client";

import { useEffect, useId, useRef, useState, type CSSProperties, type FormEvent, type RefObject } from "react";
import { getAddress, isAddress, type Address } from "viem";
import { Balance } from "@/components/instrument/Balance";
import { RpcErrorCard } from "@/components/ui/RpcErrorCard";
import { ACTIONS, type ActionName } from "@/content/decisions";
import { FACTS } from "@/content/facts";
import { numberWord } from "@/content/format";
import { REASONS, type ReasonCode } from "@/content/reasons";
import { basescanBlock } from "@/lib/live/basescan";
import { formatBlock } from "@/lib/live/format";
import { byOwnList, NOT_A_TRADE_DOCS, NOT_A_TRADE_LINK, notATrade } from "@/lib/live/action-checks";
import { isTrade, tipAtMs, weighMarks } from "@/lib/live/weigh";
import type { LedgerClient } from "@/lib/chain/load";
import { amountUnit, parseAmount, previewIntent, previewTokens, tokenDecimals, vaultPayees } from "@/lib/chain/preview";
import { reasonDisplay } from "@/lib/chain/reason";
import { rpcFailure, type RpcFailure } from "@/lib/chain/rpc-error";
import { shortAddress } from "@/lib/chain/tokens";
import { briefFromCheck, CHECK_SCOPE, HANDOFF_BUTTON, HANDOFF_NOTE, type CheckAsked } from "./handoff";

/**
 * What was asked, in the answer's words ("SELL NVDAc, 2.5 NVDAc units"), and its action; `facts`, what the brief a
 * handoff writes says was asked (handoff.ts), from the click, so a field edited after the answer changes neither.
 */
interface Asked {
  asked: string;
  action: ActionName;
  facts: CheckAsked;
}

type Answer =
  | { state: "idle" }
  | { state: "asking" }
  | ({ state: "answer"; reason: ReasonCode; blockNumber: bigint; run: number } & Asked)
  /** An amount or a payee the form cannot send: said beside the Balance, in words. */
  | { state: "error"; message: string }
  /** The vault could not be asked: the RPC error card. */
  | ({ state: "failed" } & RpcFailure);

/** Nine unlit ticks and a level beam: the Balance before the vault has answered, or when it did not. */
const UNLIT = weighMarks("OK", false);

/** What the Balance means, said once before the first answer, so the drawing that follows reads without a legend. */
export const PREVIEW_IDLE = "The vault's answer weighs here: a tick lights for each check it passes, and the beam tips at the one that refuses.";

/**
 * Why no tick lights for an action other than BUY or SELL: the ticks draw a trade's path through the nine checks
 * (lib/live/weigh.ts weighMarks). The vault checks a payment or a credit action by its own list, which can share some
 * of the nine (lib/live/action-checks-table.ts ACTION_CHECKS, which the replay reads), so the line never says the nine
 * do not run. Its words are the replay's (notATrade, byOwnList), and its link the docs' list of each (NOT_A_TRADE_DOCS).
 */
export const previewNotATrade = (action: ActionName) =>
  `${notATrade(action)}: the Balance draws a trade's path through the ${numberWord(FACTS.checksPerTrade.value).toLowerCase()} checks, and ${byOwnList(action)}.`;

/** The Balance's size on /ask, in px: larger than the landing's 64, since here it is the card's one drawing. */
const SIZE = 96;

const FIELD = "min-h-10 w-full min-w-0 rounded-[10px] border border-line-strong bg-white px-3 font-mono text-sm text-ink";

/**
 * A free previewIntent of one intent against the live vault: one eth_call over the site's public RPCs. With `onBrief`
 * (/ask sends briefs), each answer offers "Brief the agent about this", which hands `onBrief` a brief about that answer
 * for the send form's box (traction plan P0-10). It only fills the box: a wallet click is the only way a brief is sent.
 */
export function PreviewForm({ vault, client, onBrief }: { vault: Address | null; client: LedgerClient; onBrief?: (text: string) => void }) {
  const tokens = previewTokens();
  const id = useId();
  const [action, setAction] = useState<ActionName>("BUY");
  const [token, setToken] = useState<Address>(tokens[0]!.address);
  const [amount, setAmount] = useState("20");
  const [answer, setAnswer] = useState<Answer>({ state: "idle" });
  // What the last click asked, from the click on: the answer's place is held at the size of every answer it can get.
  const [place, setPlace] = useState<Asked | null>(null);
  const [payee, setPayee] = useState("");
  const [payeeNote, setPayeeNote] = useState<string | null>(null);
  const payeesRead = useRef(false);
  const runs = useRef(0);
  const status = useRef<HTMLDivElement>(null);
  const unit = amountUnit(action);
  const symbol = tokens.find((t) => t.address === token)?.symbol ?? token;
  const expense = action === "PAY_EXPENSE";

  // PAY_EXPENSE needs a payee the vault allowlists, so the first time it is picked the field gets the vault's first one.
  useEffect(() => {
    if (!expense || !vault || payeesRead.current) return;
    payeesRead.current = true;
    vaultPayees(client, vault).then(
      (list) => {
        const first = list[0];
        if (first === undefined) return setPayeeNote("The vault lists no payee, so it refuses every expense.");
        setPayee((p) => (p === "" ? first : p));
        setPayeeNote("Filled with the vault's first payee, from payees().");
      },
      () => setPayeeNote("The vault's payees() could not be read."),
    );
  }, [expense, vault, client]);

  const ask = async () => {
    if (!vault) return;
    const to = payee.trim();
    if (expense && !isAddress(to, { strict: false })) {
      setAnswer({ state: "error", message: "Enter the payee as a 0x address of 40 hex digits." });
      return;
    }
    const payeeAddress = expense ? getAddress(to) : undefined;
    const asked = `${action} ${symbol}, ${amount.trim()} ${unit === "usdc" ? "USDC" : symbol}${payeeAddress ? ` to ${shortAddress(payeeAddress)}` : ""}`;
    const facts: CheckAsked = { action, symbol, amount: amount.trim() };
    setPlace({ asked, action, facts });
    setAnswer({ state: "asking" });
    try {
      const decimals = unit === "usdc" ? 6 : await tokenDecimals(client, token);
      const units = parseAmount(amount, decimals);
      if (units === null) {
        setAnswer({ state: "error", message: `Enter an amount such as 20 or 0.5, with at most ${decimals} decimals.` });
        return;
      }
      const r = await previewIntent(client, vault, { action, token, amount: units, payee: payeeAddress });
      setAnswer({ state: "answer", reason: r.reason, blockNumber: r.blockNumber, asked, action, facts, run: ++runs.current });
    } catch (err) {
      setAnswer({ state: "failed", ...rpcFailure(err) });
    }
  };

  if (!vault) return <p className="m-0 text-[15px] text-ink-2">The vault is not recorded in deployments/README.md yet, so there is nothing to ask.</p>;

  return (
    <form
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        void ask();
      }}
      className="card @container flex flex-col gap-5 p-5 sm:p-6"
      aria-label="Ask the real vault"
    >
      {/* The fields sit in a row once the card itself is 32rem wide, not the screen: from 1024 px the card stands in
          /ask's side column, where they stack. */}
      <div className="grid gap-4 @lg:grid-cols-3">
        <label className="flex min-w-0 flex-col gap-1.5" htmlFor={`${id}-action`}>
          <span className="font-mono text-[11px] text-ink-2">Action</span>
          <select id={`${id}-action`} className={FIELD} value={action} onChange={(e) => setAction(e.target.value as ActionName)}>
            {ACTIONS.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        </label>
        <label className="flex min-w-0 flex-col gap-1.5" htmlFor={`${id}-token`}>
          <span className="font-mono text-[11px] text-ink-2">Token</span>
          <select id={`${id}-token`} className={FIELD} value={token} onChange={(e) => setToken(e.target.value as Address)}>
            {tokens.map((t) => (
              <option key={t.address} value={t.address}>
                {t.symbol}
              </option>
            ))}
          </select>
        </label>
        <label className="flex min-w-0 flex-col gap-1.5" htmlFor={`${id}-amount`}>
          <span className="font-mono text-[11px] text-ink-2">Amount ({unit === "usdc" ? "USDC" : `${symbol} units`})</span>
          <input id={`${id}-amount`} className={FIELD} inputMode="decimal" autoComplete="off" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </label>
      </div>
      {expense ? (
        <div className="flex min-w-0 flex-col gap-1.5">
          <label className="flex min-w-0 flex-col gap-1.5" htmlFor={`${id}-payee`}>
            <span className="font-mono text-[11px] text-ink-2">Payee</span>
            <input
              id={`${id}-payee`}
              className={FIELD}
              autoComplete="off"
              spellCheck={false}
              placeholder="0x…"
              value={payee}
              onChange={(e) => setPayee(e.target.value)}
              aria-describedby={payeeNote ? `${id}-payee-note` : undefined}
            />
          </label>
          {payeeNote ? (
            <span id={`${id}-payee-note`} className="text-[13px] text-ink-2">
              {payeeNote}
            </span>
          ) : null}
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className="pill-dark cursor-pointer border-0 disabled:cursor-not-allowed disabled:opacity-50" disabled={answer.state === "asking"}>
          Check it against the vault
        </button>
        <span className="text-[13px] text-ink-2">Free: a dry check from your browser. Nothing is signed or sent. {CHECK_SCOPE}</span>
      </div>
      <PreviewWeighing
        answer={answer}
        place={place}
        statusRef={status}
        onBrief={onBrief}
        onRetry={() => {
          // Retry takes its own button away: the status line that says the vault is asked again takes focus.
          status.current?.focus();
          void ask();
        }}
      />
    </form>
  );
}

/**
 * The vault's answer drawn as the Balance, as the landing's Weighing draws its own (redesign "One balance", M1): the
 * ticks of the checks the intent passed light 01 to k, the beam tips at the check that refused it, then the stamp prints
 * the verdict, on the one CSS schedule the `weighing` class starts (app/globals.css), keyed by the answer so each new one
 * replays. Under it the plate says what it is, in V1's words: PREVIEW · eth_call at block N · not a Decision, the block
 * on Basescan. Before an answer, while the vault is asked, and when it could not be, the beam is level and every tick
 * unlit, and the words beside it never name a verdict. The figure is aria-hidden; the status line says it all in words.
 * In a card narrower than 24rem (a phone, or /ask's side column from 1024 px) the words go under the Balance, so they
 * keep the card's width; in a wider card they sit beside it. The base style is
 * the final frame, so reduced motion shows the answer at once.
 *
 * From the click on, the words' place is as tall as the tallest answer the vault can give to what was asked: each one,
 * for every reason, is laid out in the same cell, invisible, never announced and never focused (AnswerPlace). So an
 * answer that comes after the click's half second moves nothing under it (CLS 0; run 3 measured 0.030 at a phone's
 * width when previewIntent took over 500 ms). Before the first click the place is the idle line's.
 */
function PreviewWeighing({
  answer,
  place,
  onRetry,
  onBrief,
  statusRef,
}: {
  answer: Answer;
  place: Asked | null;
  onRetry: () => void;
  onBrief?: (text: string) => void;
  statusRef: RefObject<HTMLDivElement | null>;
}) {
  const shown = answer.state === "answer" ? answer : null;
  const marks = shown === null ? UNLIT : weighMarks(shown.reason, isTrade(shown.action));
  const tip = { "--tip-at": `${tipAtMs(marks)}ms` } as CSSProperties;
  return (
    <div className="flex flex-col gap-4 @sm:flex-row">
      <div
        key={shown === null ? "level" : shown.run}
        aria-hidden="true"
        data-preview-figure={shown === null ? "level" : shown.reason === "OK" ? "allowed" : "refused"}
        style={shown === null ? undefined : tip}
        className={shown === null ? "flex shrink-0 self-start" : "weighing flex shrink-0 self-start"}
      >
        <Balance verdict={shown === null ? "reading" : shown.reason === "OK" ? "allowed" : "refused"} checks={marks} size={SIZE} />
      </div>
      <div className="grid min-w-0 flex-1">
        {place === null ? null : <AnswerPlace {...place} handoff={onBrief !== undefined} />}
        <div
          ref={statusRef}
          tabIndex={-1}
          role="status"
          aria-live="polite"
          className="flex min-w-0 flex-col outline-none"
          style={{ minHeight: `${SIZE}px`, gridArea: "1 / 1", alignSelf: "start" }}
        >
        {answer.state === "idle" ? <p className="m-0 text-[15px] text-ink-2">{PREVIEW_IDLE}</p> : null}
        {answer.state === "asking" ? <p className="m-0 text-[15px] text-ink-2">Asking the vault on Base…</p> : null}
        {answer.state === "error" ? <p className="m-0 text-[15px] text-refuse">{answer.message}</p> : null}
        {answer.state === "failed" ? (
          // The status line around it announces the card, so the card adds no alert of its own.
          <RpcErrorCard
            data-preview-error=""
            title="The vault could not be asked."
            note="No answer came back, so the beam stays level and no verdict is shown."
            message={answer.message}
            code={answer.code}
            onRetry={onRetry}
            announce={false}
          />
        ) : null}
        {shown !== null ? <PreviewAnswer key={shown.run} {...shown} tip={tip} onBrief={onBrief} /> : null}
        </div>
      </div>
    </div>
  );
}

/** Every answer the vault can give: OK and each refusal. */
const ANSWERS: readonly ReasonCode[] = ["OK", ...REASONS];

/** The block an answer's plate names while it is only laid out: as many digits as Base's blocks will have for years. */
const PLACE_BLOCK = 999_999_999n;

/**
 * The answer's place (PreviewWeighing): every answer to what was asked, one per reason, each in the same grid cell as
 * the status line, so the cell is as tall as the tallest. aria-hidden, inert and hidden, so no reader, tab or search
 * snippet meets them; no data attribute, so no check counts them as the answer.
 */
function AnswerPlace({ asked, action, facts, handoff }: Asked & { handoff: boolean }) {
  return ANSWERS.map((reason) => (
    <div key={reason} aria-hidden="true" inert data-nosnippet="" style={{ gridArea: "1 / 1", visibility: "hidden" }}>
      <PreviewAnswer reason={reason} blockNumber={PLACE_BLOCK} asked={asked} action={action} facts={facts} onBrief={handoff ? () => {} : undefined} sizer />
    </div>
  ));
}

function PreviewAnswer({
  reason,
  blockNumber,
  asked,
  action,
  facts,
  tip,
  onBrief,
  sizer = false,
}: {
  reason: ReasonCode;
  blockNumber: bigint;
  asked: string;
  action: ActionName;
  facts: CheckAsked;
  tip?: CSSProperties;
  /** Hands the brief about this answer to the send form: the handoff button shows only with it. */
  onBrief?: (text: string) => void;
  /** Laid out only, to hold the answer's place (AnswerPlace): no data attribute, no id and no animation. */
  sizer?: boolean;
}) {
  const noteId = useId();
  const d = reasonDisplay(reason);
  const allowed = reason === "OK";
  const data = (attrs: Record<string, string>) => (sizer ? {} : attrs);
  return (
    <div {...data({ "data-preview-reason": reason })} className="flex flex-col gap-2">
      <p className="m-0 text-balance text-[15px] text-ink-2">
        {asked}: the vault {allowed ? "would allow it" : "would refuse it"}.
      </p>
      {/* The stamp, as the landing's: it prints once the beam has swung (app/globals.css, .weigh-stamp). */}
      <span
        {...data({ "data-preview-verdict": allowed ? "allowed" : "refused" })}
        style={{ ...tip, borderColor: "currentColor" }}
        className={`${sizer ? "" : "weigh-stamp "}self-start rounded-md border px-1.5 text-[12px] font-semibold leading-4 ${allowed ? "text-accent" : "text-refuse"}`}
      >
        {allowed ? "Allowed" : "Refused"} · {reason}
      </span>
      <p className="m-0 text-[15px] leading-relaxed text-ink-body">
        {allowed ? null : <span className="font-semibold text-ink">{d.label}. </span>}
        {d.meaning}
      </p>
      {isTrade(action) ? null : (
        <p {...data({ "data-preview-not-a-trade": "" })} className="m-0 text-[13px] text-ink-2">
          {previewNotATrade(action)}{" "}
          <a href={NOT_A_TRADE_DOCS} className="tap whitespace-nowrap">
            {NOT_A_TRADE_LINK}
          </a>
        </p>
      )}
      {/* V1's plate, word for word (components/live/Weighing.tsx): the block is the eth_call's, on Basescan. */}
      <p {...data({ "data-preview-plate": "" })} className="m-0 font-mono text-[11px] leading-4 text-ink-2">
        PREVIEW · eth_call at block{" "}
        <a
          href={basescanBlock(blockNumber)}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Block ${formatBlock(blockNumber)} on Basescan`}
          className="tap whitespace-nowrap"
        >
          {formatBlock(blockNumber)}
        </a>{" "}
        <span className="whitespace-nowrap">· not a Decision</span>
      </p>
      {onBrief === undefined ? null : (
        // The next step (P0-10): a brief about this answer, in the send form's box, to edit. It sends nothing.
        <div {...data({ "data-preview-handoff": "" })} className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1">
          <button
            type="button"
            className="pill-line cursor-pointer bg-white"
            aria-describedby={sizer ? undefined : noteId}
            onClick={() => onBrief(briefFromCheck(facts, reason))}
          >
            {HANDOFF_BUTTON}
          </button>
          <span id={sizer ? undefined : noteId} className="text-[13px] text-ink-2">
            {HANDOFF_NOTE}
          </span>
        </div>
      )}
    </div>
  );
}
