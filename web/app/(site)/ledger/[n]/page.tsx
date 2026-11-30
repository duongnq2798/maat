import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SenderChip } from "@/components/ledger/AgentTrail";
import { Footer } from "@/components/sections/Footer";
import { Nav } from "@/components/sections/Nav";
import { DECISION_PAGES, decisionHeading, decisionOgImage, decisionPage, decisionPath, hashGroups, type DecisionPage } from "@/content/decision-pages";
import { formatInt } from "@/content/format";
import { reasonGloss } from "@/content/hero-reason";
import { basescanDecision } from "@/lib/chain/basescan";
import { reasonDisplay } from "@/lib/chain/reason";
import { basescanRefusalNote } from "@/lib/live/basescan";
import { SITE } from "@/lib/site";

// One static page per Decision this build records (content/decision-pages.ts), so a Decision has an address of its
// own to share. Built from the committed record only: the page never reads Base, says so, and links the transaction on
// Basescan, where Base shows it. The owner said yes to these pages on Mon 30 Nov 2026 (redesign "One Balance", X2).
export const dynamicParams = false;

export function generateStaticParams() {
  return DECISION_PAGES.map((p) => ({ n: String(p.n) }));
}

const pageOf = async (params: Promise<{ n: string }>): Promise<DecisionPage> => {
  const { n } = await params;
  const page = /^[1-9]\d*$/.test(n) ? decisionPage(Number(n)) : undefined;
  if (!page) notFound();
  return page;
};

export async function generateMetadata({ params }: { params: Promise<{ n: string }> }): Promise<Metadata> {
  const p = await pageOf(params);
  const title = `Decision ${p.n}, ${decisionHeading(p)} · ${SITE.name}`;
  const description = `A Decision of Maat's MandateVault on Base mainnet, as this site records it: ${decisionHeading(p)}. Sender: ${p.sender}. Block ${formatInt(Number(p.log.blockNumber))}.`;
  const path = decisionPath(p.n);
  const image = decisionOgImage(p);
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { type: "article", url: path, siteName: SITE.name, title, description, locale: "en_US", images: [image] },
    twitter: { card: "summary_large_image", site: SITE.xHandle, creator: SITE.xHandle, title, description, images: [image] },
  };
}

function Fact({ term, children }: { term: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-x-6 gap-y-1 px-5 py-3 md:grid-cols-[150px_minmax(0,1fr)_auto]">
      <dt className="text-sm text-ink-2">{term}</dt>
      <dd className="min-w-0 text-sm text-ink">{children}</dd>
    </div>
  );
}

/** The hash in groups of four after a hanging 0x, the groups drawn for the eye and the whole hash read out once. */
function Hash({ hash }: { hash: string }) {
  return (
    <span className="font-mono text-[13px]">
      <span aria-hidden="true">0x {hashGroups(hash).join(" ")}</span>
      <span className="sr-only">{hash}</span>
    </span>
  );
}

export default async function DecisionPageView({ params }: { params: Promise<{ n: string }> }) {
  const p = await pageOf(params);
  const { row, log, claude } = p;
  const reason = reasonDisplay(row.reason);
  const time = new Date(log.blockTime * 1000);
  const prev = decisionPage(p.n - 1);
  const next = decisionPage(p.n + 1);
  const gloss = claude ? reasonGloss(claude.text) : null;
  return (
    <>
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <Nav onLanding={false} />
      <main id="main" tabIndex={-1} className="outline-none">
        <article data-decision-page={p.n} className="wrap flex flex-col gap-10 py-12 md:py-20">
          <header className="flex max-w-[820px] flex-col gap-4">
            <span className="eyebrow">
              <a href="/ledger" className="underline underline-offset-2">
                Mainnet ledger
              </a>{" "}
              · Recorded Decision{"\u00a0"}{formatInt(p.n)}{"\u00a0of\u00a0"}{formatInt(DECISION_PAGES.length)}
            </span>
            <h1 className="h2">{decisionHeading(p)}</h1>
            <p className="lead">
              {row.allowed ? "The vault allowed it: every check passed." : `The vault refused it. ${reason.meaning}`}
            </p>
            <p data-recorded="" className="max-w-[720px] text-sm text-ink-2">
              Recorded with this build from Base mainnet. This page does not read Base: Basescan shows the transaction as
              Base has it.
            </p>
          </header>

          <section aria-labelledby="decision-facts" className="flex flex-col gap-4">
            <h2 id="decision-facts" className="text-lg font-semibold tracking-[-0.01em] text-ink">
              The Decision
            </h2>
            <dl className="card divide-y divide-line-soft overflow-hidden">
              <Fact term="Verdict">
                <span className={`inline-block rounded-lg px-2.5 py-1 text-xs font-semibold ${row.allowed ? "bg-accent-tint text-accent" : "bg-refuse-tint text-refuse"}`}>
                  {row.allowed ? "Allowed" : "Refused"} · {reason.label}
                </span>{" "}
                <code className="font-mono text-[11px] text-ink-2">{reason.code}</code>
              </Fact>
              <Fact term="Sent by">
                <SenderChip label={p.sender} />
              </Fact>
              <Fact term="Block">
                <span className="font-mono text-[13px]">
                  {formatInt(Number(log.blockNumber))} · log {formatInt(log.logIndex)}
                </span>
              </Fact>
              <Fact term="Time">
                <span className="font-mono text-[13px]">
                  {row.timeLabel} ET · <time dateTime={time.toISOString()} className="whitespace-nowrap">{time.toISOString().replace(".000Z", "Z")}</time>
                </span>
              </Fact>
              <Fact term="Gas used">
                <span className="font-mono text-[13px]">{formatInt(Number(log.gasUsed))}</span>
              </Fact>
              <Fact term="Transaction">
                <span className="flex flex-col items-start gap-2">
                  <Hash hash={log.transactionHash} />
                  <a href={basescanDecision(log.transactionHash)} className="tap text-sm font-medium">
                    See it on Basescan<span aria-hidden="true"> ↗</span>
                  </a>
                </span>
              </Fact>
            </dl>
            {row.allowed || row.reason === "OK" ? null : <p className="text-xs text-ink-2">{basescanRefusalNote(row.reason)}</p>}
          </section>

          {claude ? (
            <section aria-labelledby="decision-reason" className="flex max-w-[820px] flex-col gap-4">
              <h2 id="decision-reason" className="text-lg font-semibold tracking-[-0.01em] text-ink">
                Claude&apos;s reason
              </h2>
              <blockquote data-claude-reason="" className="border-l-2 border-line pl-3 text-base text-ink-body">
                {claude.text}
              </blockquote>
              <p className="text-xs text-ink-2">
                Written by {claude.model} and carried in the transaction&apos;s calldata as a maat:v1 blob, whose keccak256
                is the rationale hash the vault logged.{gloss ? ` ${gloss}` : ""}
              </p>
            </section>
          ) : null}

          <nav aria-label="Recorded Decisions" className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-line pt-6 text-sm font-medium">
            {prev ? <a href={decisionPath(prev.n)}>← Decision {formatInt(prev.n)}</a> : null}
            {next ? <a href={decisionPath(next.n)}>Decision {formatInt(next.n)} →</a> : null}
            <a href="/ledger#decisions">Every Decision on the ledger</a>
          </nav>
        </article>
      </main>
      <Footer />
    </>
  );
}
