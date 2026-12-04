"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { DecisionsPerDayChart } from "@/components/charts/DecisionsPerDayChart";
import { HealthFactorChart } from "@/components/charts/HealthFactorChart";
import { RefusalsByReasonChart } from "@/components/charts/RefusalsByReasonChart";
import { WeightsChart } from "@/components/charts/WeightsChart";
import { FACTS } from "@/content/facts";
import type { RefusalCode } from "@/content/reasons";
import { briefMap } from "@/lib/chain/ledger";
import type { LedgerSnapshot } from "@/lib/chain/load";
import type { SnapshotKpis } from "@/lib/chain/snapshot-kpis";
import { rpcUrls } from "@/lib/chain/rpc";
import type { Treasury } from "@/lib/chain/treasury";
import { DecisionTimeline } from "./DecisionTimeline";
import { KpiTiles } from "./KpiTiles";
import { DECISIONS_ID, LatestDecision, LatestSlot } from "./LatestDecision";
import { MandatePanel } from "./MandatePanel";
import { RECORDED_NEWEST_BLOCK, RECORDED_ROWS, RECORDED_STOCKS, RECORDED_SUMMARY } from "./recorded";
import { RoundsPanel } from "./RoundsPanel";
import { Arrival } from "./Shim";
import { ErrorStrip, LedgerStrip, StripPlace, WaitingStrip, type LedgerFacts } from "./StatusStrip";
import { TrailTabs, type TrailTab } from "./TrailTabs";
import { TreasuryPlaceholder, TreasuryTable, TreasuryUnread } from "./TreasuryTable";
import { useJournal } from "./useJournal";
import { useLastLook, type LookDeps } from "./useLastLook";
import { useLedger } from "./useLedger";

const WAD = 1e18;
/** Aave reports type(uint256).max as the health factor of a position with no debt. */
const NO_DEBT = 10n ** 30n;

/**
 * Where the page is: "waiting" before the deploy; "reading" until the first read of Base returns (the static HTML
 * included); "read" once it has; "error" when Base could not be read, and the page shows what this build records.
 */
type Phase = "waiting" | "reading" | "read" | "error";

const NOT_READ = "Not read: Base could not be read.";

function healthFactor(snapshot: LedgerSnapshot | null, phase: Phase): { hf: number | null; emptyText: string } {
  if (phase === "error") return { hf: null, emptyText: NOT_READ };
  if (!snapshot) return { hf: null, emptyText: "Shown once the vault is deployed and borrows." };
  const t: Treasury | null = snapshot.treasury;
  if (!t) return { hf: null, emptyText: "Health factor unavailable: the vault's balances could not be read." };
  if (!t.credit) return { hf: null, emptyText: "No credit adapter is set, so the vault does not borrow." };
  const r = t.credit.healthFactor;
  if (!r.ok) return { hf: null, emptyText: "Health factor unavailable: the read failed." };
  if (r.value >= NO_DEBT) return { hf: null, emptyText: "No debt, so no health factor to watch." };
  return { hf: Number(r.value) / WAD, emptyText: "" };
}

/**
 * The four charts. While Base is read, each is laid out from the Decisions this build records under a placeholder of
 * its size; when Base cannot be read, the two Decision charts draw the record, marked as recorded, and the two treasury
 * charts say they were not read.
 */
function Charts({ snapshot, phase, reason, onReason }: { snapshot: LedgerSnapshot | null; phase: Phase; reason: RefusalCode | null; onReason: (c: RefusalCode | null) => void }) {
  const t = snapshot?.treasury ?? null;
  const m = FACTS.mandate.value;
  const reading = phase === "reading";
  const recorded = phase === "error";
  const summary = snapshot?.summary ?? (reading || recorded ? RECORDED_SUMMARY : null);
  const { hf, emptyText } = healthFactor(snapshot, phase);
  const holdings = reading
    ? RECORDED_STOCKS.map((symbol) => ({ symbol, weightBps: null, maxWeightBps: null }))
    : (t?.tokens ?? []).map((h) => ({ symbol: h.symbol, weightBps: h.weightBps, maxWeightBps: h.maxWeightBps.ok ? h.maxWeightBps.value : null }));
  // The per-day counts leave out a Decision whose block time is not read yet, and the first read lists the Decisions
  // before it reads their block times: until it has, that chart holds its place rather than say "No decisions yet."
  const daysPending = reading || (snapshot !== null && snapshot.txState === "checking" && snapshot.decisions.some((d) => d.timestamp === null));
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <DecisionsPerDayChart days={(daysPending ? RECORDED_SUMMARY : summary)?.perDay ?? []} reading={daysPending} recorded={recorded} />
      <RefusalsByReasonChart reasons={summary?.byReason ?? []} selected={reason} onSelect={onReason} reading={reading} recorded={recorded} />
      <WeightsChart holdings={holdings} targetPct={FACTS.targetWeightPct.value} reading={reading} emptyText={recorded ? NOT_READ : undefined} />
      <HealthFactorChart
        hf={hf}
        min={t ? Number(t.mandate.minHealthFactor) / WAD : m.minHealthFactor}
        target={t ? Number(t.mandate.targetHealthFactor) / WAD : m.targetHealthFactor}
        emptyText={emptyText}
        reading={reading}
      />
    </div>
  );
}

function Block({ title, id, children }: { title: string; id?: string; children: ReactNode }) {
  return (
    <div id={id} className="flex scroll-mt-20 flex-col gap-4">
      <h2 className="text-lg font-semibold tracking-[-0.01em] text-ink">{title}</h2>
      {children}
    </div>
  );
}

/** What Base gave, printed in where its placeholder was (Arrival); a placeholder itself is simply there from the first paint. */
function Landed({ on, className, children }: { on: boolean; className?: string; children: ReactNode }) {
  return on ? <Arrival className={className}>{children}</Arrival> : <>{children}</>;
}

/**
 * The mainnet ledger. `initial` comes from the build's deployments table, so the static HTML shows the same state the
 * page settles on: the waiting view before the deploy and, after it, every block in its final place and size, each
 * value a placeholder until Base answers (redesign "One Balance", L2: the first paint is the final layout). `facts` is
 * what the build knows of the vault. `seed` is the Summary counts of the committed snapshot, which the tiles show until
 * Base is read. `look` is where the viewer's last look is kept (default: this browser's localStorage).
 */
export function LedgerApp({
  initial,
  facts = null,
  seed = null,
  look,
  marks = {},
}: {
  initial: "waiting" | "loading";
  facts?: LedgerFacts | null;
  seed?: SnapshotKpis | null;
  look?: LookDeps;
  /** Each recorded Decision's 28 px mark, drawn on the server (components/ledger/HallBand.tsx timelineMarks). */
  marks?: Readonly<Record<string, ReactNode>>;
}) {
  const state = useLedger();
  const [reason, setReason] = useState<RefusalCode | null>(null);
  const [tab, setTab] = useState<TrailTab>("decisions");
  const [roundsOpened, setRoundsOpened] = useState(false);
  const snapshot = state.mode === "mainnet" ? state.snapshot : null;
  const phase: Phase =
    state.mode === "waiting" || (state.mode === "loading-config" && initial === "waiting")
      ? "waiting"
      : state.mode === "error"
        ? "error"
        : snapshot
          ? "read"
          : "reading";
  const since = useLastLook(snapshot, state.mode === "mainnet" && state.loading, look);
  // The committed snapshot's Decisions, shown while Base confirms the file; the first read of Base replaces them.
  const preview = state.mode === "loading-config" ? (state.preview ?? null) : null;
  const latest = snapshot?.decisions[0];
  // GitHub is asked for the journal only when the Rounds tab opens or a Decision carries a blob to anchor in it, and
  // asked again when a refresh brings more blobs.
  const blobs = snapshot ? [...snapshot.trails.values()].filter((t) => t.call?.blob.status === "v1").length : 0;
  const journal = useJournal(roundsOpened || blobs > 0, blobs);
  // Retry and "Read again" take their own button away. Until the read they started settles, the strip or the card that
  // stands in their place takes focus whenever focus went with the button, so a keyboard is never left on <body>: also
  // when Base is still down, and the strip that said "Connecting" gives way to a new card. The ref is stable, so a
  // re-render never hands focus to a card on its way out.
  const retrying = useRef(false);
  const focusTarget = useRef<HTMLElement | null>(null);
  const takeFocus = useCallback((el: HTMLElement | null) => {
    focusTarget.current = el;
  }, []);
  const retry = () => {
    retrying.current = true;
    state.retry();
  };
  const settled = state.mode === "error" || state.mode === "waiting" || (state.mode === "mainnet" && !state.loading);
  useEffect(() => {
    if (!retrying.current) return;
    const lost = document.activeElement === null || document.activeElement === document.body;
    if (lost) focusTarget.current?.focus();
    if (settled) retrying.current = false;
  }, [state.mode, settled]);
  const openTab = (t: TrailTab) => {
    setTab(t);
    if (t === "rounds") setRoundsOpened(true);
  };

  const card =
    phase === "error" ? (
      <LatestDecision decision={RECORDED_ROWS[0]!} count={RECORDED_ROWS.length} status="recorded" />
    ) : snapshot && latest ? (
      <LatestDecision
        decision={latest}
        trail={snapshot.trails.get(latest.key)}
        count={snapshot.decisions.length}
        status={snapshot.scan.done ? "read" : "reading"}
        block={snapshot.scan.head}
      />
    ) : preview ? (
      <LatestDecision decision={preview.decisions[0]!} count={preview.decisions.length} status="confirming" />
    ) : null;
  // Which Decision the card shows: a newer one than the card held is a new card, printed in where the old one was, so
  // no line of the old card moves to make room for the new one's words (a layout shift otherwise).
  const cardKey = phase === "error" ? RECORDED_ROWS[0]!.key : snapshot && latest ? latest.key : preview ? preview.decisions[0]!.key : null;
  // A vault read to the head with no Decision has no card; until then the card's place holds.
  const slot = phase !== "waiting" && !(snapshot && !latest && snapshot.scan.done);

  const timeline =
    phase === "error" ? (
      <DecisionTimeline
        marks={marks}
        decisions={RECORDED_ROWS}
        rationales={new Map()}
        rationaleState="unavailable"
        txState="read"
        reason={reason}
        onReason={setReason}
        scanning={false}
        recorded={RECORDED_NEWEST_BLOCK}
      />
    ) : snapshot ? (
      <DecisionTimeline
        marks={marks}
        decisions={snapshot.decisions}
        rationales={snapshot.rationales}
        rationaleState={snapshot.rationaleState}
        trails={snapshot.trails}
        txState={snapshot.txState}
        journal={journal}
        reason={reason}
        onReason={setReason}
        scanning={state.mode === "mainnet" && state.loading && !snapshot.scan.done}
        since={since}
      />
    ) : preview ? (
      <DecisionTimeline
        marks={marks}
        decisions={preview.decisions}
        rationales={new Map()}
        rationaleState="checking"
        txState="checking"
        reason={null}
        onReason={() => {}}
        scanning={false}
        confirming={preview.block}
      />
    ) : (
      <DecisionTimeline
        marks={marks}
        decisions={[]}
        rationales={new Map()}
        rationaleState="checking"
        txState="checking"
        reason={null}
        onReason={() => {}}
        scanning={false}
        pending={RECORDED_ROWS.length}
      />
    );

  return (
    <div className="wrap flex flex-col gap-10 py-12 md:py-20">
      <header className="flex max-w-[820px] flex-col gap-4">
        <span className="eyebrow">Base mainnet</span>
        <h1 className="h2">Mainnet ledger</h1>
        <p className="lead">
          Every intent sent to the vault, every answer it gives and what it holds, read from Base by your browser.
          Refusals included.
        </p>
      </header>

      {/* The strip, or the error card in its place: the place is as tall as either from the first paint on, so the
          Latest Decision under it does not move when Base cannot be read (StripPlace). */}
      {phase === "waiting" ? (
        <WaitingStrip />
      ) : (
        <StripPlace failed={state.mode === "error"} facts={facts} endpoints={rpcUrls()} recordedBlock={RECORDED_NEWEST_BLOCK}>
          {state.mode === "error" ? (
            <ErrorStrip message={state.message} code={state.code} vault={state.vault ?? facts?.vault} recordedBlock={RECORDED_NEWEST_BLOCK} onRetry={retry} focusRef={takeFocus} />
          ) : (
            <LedgerStrip
              facts={facts}
              endpoints={state.mode === "mainnet" ? state.endpoints : rpcUrls()}
              read={snapshot}
              loading={state.mode === "mainnet" && state.loading}
              refreshError={state.mode === "mainnet" ? state.refreshError : null}
              onRetry={retry}
              focusRef={takeFocus}
            />
          )}
        </StripPlace>
      )}

      {slot ? (
        <LatestSlot template={RECORDED_ROWS[0]!} count={RECORDED_ROWS.length}>
          {card ? (
            <Arrival key={cardKey ?? "card"} className="grid">
              {card}
            </Arrival>
          ) : null}
        </LatestSlot>
      ) : null}

      <Block title="Summary">
        {phase === "waiting" ? null : (
          <Landed on={phase !== "reading"}>
            <KpiTiles
              summary={phase === "error" ? RECORDED_SUMMARY : (snapshot?.summary ?? null)}
              treasury={snapshot?.treasury ?? null}
              state={phase === "reading" ? "reading" : phase === "error" ? "recorded" : "read"}
              seed={seed}
            />
          </Landed>
        )}
        <Landed on={phase === "read" || phase === "error"}>
          <Charts snapshot={snapshot} phase={phase} reason={reason} onReason={setReason} />
        </Landed>
      </Block>

      {phase === "waiting" ? null : (
        <Block title="Treasury">
          {snapshot?.treasury ? (
            <Arrival>
              <TreasuryTable treasury={snapshot.treasury} />
            </Arrival>
          ) : phase === "reading" ? (
            <TreasuryPlaceholder />
          ) : (
            <TreasuryUnread why={phase === "error" ? `${NOT_READ} The vault's balances are not shown.` : "The vault's balances could not be read this time."} />
          )}
        </Block>
      )}

      {phase === "waiting" ? null : (
        <Block title="Decisions and rounds" id={DECISIONS_ID}>
          <TrailTabs
            tab={tab}
            onTab={openTab}
            decisions={timeline}
            rounds={<RoundsPanel journal={journal} onReload={journal.reload} briefs={snapshot ? briefMap(snapshot.decisions, snapshot.trails) : undefined} />}
          />
        </Block>
      )}

      <Block title="Mandate">
        <MandatePanel
          treasury={snapshot?.treasury ?? null}
          pending={snapshot?.summary.pending ?? []}
          source={phase === "waiting" ? "configured" : phase === "reading" ? "reading" : "not-read"}
          unread={phase === "reading" ? "Shown once Base is read." : phase === "error" ? NOT_READ : null}
        />
      </Block>
    </div>
  );
}
