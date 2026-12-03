"use client";

import { type KeyboardEvent, lazy, Suspense, type ReactNode, useRef, useState } from "react";
import { VaultCard } from "./Vault";

/**
 * The fork run's card, in a chunk of its own that loads when the visitor shows intent: a pointer over the tab, focus on
 * it, or the tab opening. The landing's first load does not carry it (WOW plan V1: measured on a production build of
 * main at 5384e9f0, drawing it only once its tab opens cuts the HTML by 943 B gzipped, and loading it then cuts the
 * scripts by 1,375 B more).
 */
const loadEngine = () => import("@/components/DecisionEngine");
const DecisionEngine = lazy(() => loadEngine().then((m) => ({ default: m.DecisionEngine })));

/**
 * The engine card's two faces: the mainnet vault first, then the scripted fork run, named for when it ran and what it was
 * (spec 2026-11-27, landing "explain in 10 seconds", section 3): before mainnet, a fork test.
 */
const TABS = [
  { id: "mainnet", label: "Base mainnet" },
  { id: "fork", label: "Before mainnet (fork test)" },
] as const;
export type TabId = (typeof TABS)[number]["id"];

/**
 * The hero's right column: a tab row over the engine card. It opens on the mainnet vault; the fork run is one tab away.
 * Both tab panels are in the HTML, the inactive one hidden, but the fork run is drawn only while its tab is open (WOW
 * plan V1): the static HTML holds its empty, labelled panel, so a reader without JavaScript gets the mainnet face and
 * the landing does not pay for a card nobody opened. Opening the tab draws the replay from its first frame. Arrow keys,
 * Home and End move between the tabs.
 */
export function HeroCard({
  evidence,
}: {
  /**
   * Each face's evidence chip (story plan of 2026-12-03, P0-6), rendered on the server (Hero.tsx HERO_EVIDENCE), so the
   * landing's script does not carry the key. The open face's stands beside the tab row, outside the tabs, so each tab's
   * name stays its label.
   */
  evidence?: Readonly<Record<TabId, ReactNode>>;
} = {}) {
  const [tab, setTab] = useState<TabId>("mainnet");
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const at = TABS.findIndex((t) => t.id === tab);
    const last = TABS.length - 1;
    const next =
      e.key === "ArrowRight" ? (at + 1) % TABS.length : e.key === "ArrowLeft" ? (at + last) % TABS.length : e.key === "Home" ? 0 : e.key === "End" ? last : -1;
    if (next < 0) return;
    e.preventDefault();
    setTab(TABS[next]!.id);
    buttons.current[next]?.focus();
  };

  return (
    <div data-hero-card="" className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div role="tablist" aria-label="Decision engine" onKeyDown={onKeyDown} className="flex self-start rounded-full bg-line-soft p-[3px]">
          {TABS.map((t, i) => {
            const on = tab === t.id;
            return (
              <button
                key={t.id}
                ref={(el) => {
                  buttons.current[i] = el;
                }}
                type="button"
                role="tab"
                id={`engine-tab-${t.id}`}
                aria-selected={on}
                aria-controls={`engine-panel-${t.id}`}
                tabIndex={on ? 0 : -1}
                onClick={() => setTab(t.id)}
                onPointerEnter={t.id === "fork" ? loadEngine : undefined}
                onFocus={t.id === "fork" ? loadEngine : undefined}
                // .tap (app/globals.css) draws a 44 px target around the 36 px tab, so the pill keeps its size.
                className={`tap min-h-9 cursor-pointer rounded-full border-0 px-3.5 py-2 text-xs font-medium ${
                  on
                    ? "bg-white text-ink shadow-[0_1px_2px_color-mix(in_srgb,var(--color-ink)_12%,transparent)]"
                    : "bg-transparent text-ink-2 hover:text-ink"
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>
        {evidence?.[tab]}
      </div>
      {TABS.map((t) => (
        <div key={t.id} role="tabpanel" id={`engine-panel-${t.id}`} aria-labelledby={`engine-tab-${t.id}`} hidden={tab !== t.id}>
          {t.id === "mainnet" ? (
            <VaultCard />
          ) : tab === t.id ? (
            <Suspense fallback={null}>
              <DecisionEngine />
            </Suspense>
          ) : null}
        </div>
      ))}
    </div>
  );
}
