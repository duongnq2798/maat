import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SenderChip, senderGloss } from "@/components/ledger/AgentTrail";
import { DecisionBand } from "@/components/ledger/HallBand";
import { Footer } from "@/components/sections/Footer";
import { Nav } from "@/components/sections/Nav";
import { ReplayButton } from "@/components/replay/ReplayButton";
import { ClaudeWords } from "@/components/ui/ClaudeWords";
import { CodePanel } from "@/components/ui/CodePanel";
import { EvidenceChip } from "@/components/ui/EvidenceChip";
import { DECISION_PAGES, decisionHeading, decisionOgImage, decisionPage, decisionPath, hashGroups, type DecisionPage } from "@/content/decision-pages";
import { FACTS } from "@/content/facts";
import { formatInt, numberWord } from "@/content/format";
import { reasonGloss } from "@/content/hero-reason";
import { RECORDED_CALLDATA } from "@/content/recorded-calldata";
import { basescanDecision } from "@/lib/chain/basescan";
import { decodeExecuteInput } from "@/lib/chain/rationale";
import { reasonDisplay } from "@/lib/chain/reason";
import { basescanRefusalNote } from "@/lib/live/basescan";
import { SITE } from "@/lib/site";

// One static page per Decision this build records (content/decision-pages.ts), so a Decision has an address of its
// own to share. Built from the committed record only: the page reads Base only when the visitor replays the Decision
// (components/replay, X1), says so, and links the transaction on Basescan, where Base shows it. The owner said yes to
// these pages on Mon 30 Nov 2026 (redesign "One Balance", X2).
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

/**
 * The hash in groups of four after a hanging 0x: the prefix in a column of its own, so a wrapped line starts under the
 * first group, and at most eight groups to a line (two lines of eight where the page is wide enough). The groups are
 * drawn for the eye and the whole hash is read out once. Inline styles: this page adds nothing to the site's stylesheet.
 */
function Hash({ hash }: { hash: string }) {
  return (
    <span className="font-mono text-[13px]">
      <span aria-hidden="true" data-hash-groups="" style={{ display: "inline-grid", gridTemplateColumns: "auto minmax(0, 39ch)", columnGap: "1ch" }}>
        <span>0x</span>{" "}
        <span>{hashGroups(hash).join(" ")}</span>
      </span>
      <span className="sr-only">{hash}</span>
    </span>
  );
}

/**
 * "Check it yourself" (story plan of 2026-12-03, P0-9): the Decision event as the vault wrote it into the transaction's
 * log, decoded field by field, beside its declaration in Solidity. It moved here from the landing's How it works, which
 * keeps only the verdict and a link to this section. The fingerprint and Builder Code lines are said only where this
 * Decision's own calldata shows them: the note's keccak256 equal to the logged rationale hash, and an ERC-8021 suffix.
 */
function CheckItYourself({ p }: { p: DecisionPage }) {
  const { row, log } = p;
  const tx = RECORDED_CALLDATA[log.transactionHash];
  const call = tx ? decodeExecuteInput(tx.input) : null;
  const fingerprint = call?.blobHash != null && call.blobHash.toLowerCase() === row.rationaleHash.toLowerCase();
  const decoded: readonly { k: string; v: React.ReactNode; tone?: string; note?: string }[] = [
    { k: "action", v: row.action },
    { k: "token", v: row.symbol },
    { k: "amount", v: p.amount.text },
    { k: "allowed", v: String(row.allowed), tone: row.allowed ? "text-accent" : "font-semibold text-refuse" },
    // The value stays the decoded code; its plain label follows as a comment.
    { k: "reason", v: row.reason, tone: row.allowed ? "text-accent" : "font-semibold text-refuse", note: reasonDisplay(row.reason).label },
    { k: "rationaleHash", v: <Hash hash={row.rationaleHash} /> },
  ];
  return (
    <section aria-labelledby="check-it-yourself" className="flex flex-col gap-4">
      <h2 id="check-it-yourself" className="text-lg font-semibold tracking-[-0.01em] text-ink">
        Check it yourself
      </h2>
      <p data-check-lead="" className="max-w-[720px] text-sm text-ink-2">
        The vault wrote its answer as one Decision event in the transaction&apos;s log. Here it is decoded, field by field,
        as Basescan shows it on the Logs tab, beside the event as the contract declares it.
      </p>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,460px),1fr))] gap-4">
        <div data-decoded="" className="card flex flex-col gap-4 p-5 md:p-7">
          <span className="font-mono text-xs text-ink-2">
            DECODED · {row.timeLabel.toUpperCase()} ET · BASE MAINNET · LOG {formatInt(log.logIndex)}
          </span>
          <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-3 font-mono text-sm">
            {/* Every dt/dd pair sits in its own div: a <dl> may not mix bare pairs with wrapped ones. */}
            {decoded.map((d) => (
              <div key={d.k} className="contents">
                <dt className="text-ink-2">{d.k}</dt>
                <dd className={`m-0 min-w-0 [overflow-wrap:anywhere] ${d.tone ?? ""}`}>
                  {d.v}
                  {/* One inline block after a plain space: when the line runs out, "//" moves down with its label. */}
                  {d.note ? (
                    <>
                      {" "}
                      <span className="inline-block font-normal text-ink-2">{`// ${d.note}`}</span>
                    </>
                  ) : null}
                </dd>
              </div>
            ))}
          </dl>
          {fingerprint ? (
            <p data-check-fingerprint="" className="m-0 text-sm leading-[1.6] text-ink-2">
              rationaleHash is the keccak256 of the note attached to the transaction: a fingerprint, so changing one letter
              of the note would break the match. This one matches.
            </p>
          ) : null}
          {call?.codes ? (
            <p data-check-builder="" className="m-0 text-sm leading-[1.6] text-ink-2">
              The transaction ends with a Base Builder Code (ERC-8021), {call.codes.join(", ")}, so the Decision is
              attributable to Maat on Base.
            </p>
          ) : null}
        </div>
        <CodePanel />
      </div>
    </section>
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
  // A compute bill's payee, and whether it is the vault's owner, as the record holds them (RecordedLog.bill).
  const paidTo = p.bill !== null && log.bill ? { payee: log.bill.payee, owner: log.bill.payee.toLowerCase() === log.bill.owner.toLowerCase() } : null;
  return (
    <>
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <Nav onLanding={false} />
      <main id="main" tabIndex={-1} className="outline-none">
        {/* The Decision's hall band (the Night Hall, section 5): its mark on night, above the light page. */}
        <DecisionBand page={p} />
        <article data-decision-page={p.n} className="wrap flex flex-col gap-10 py-12 md:py-20">
          <header className="flex max-w-[820px] flex-col gap-4">
            {/* The evidence key's chip (story plan of 2026-12-03, P0-6): a Decision of the vault on Base mainnet. */}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <span className="eyebrow">
                <a href="/ledger" className="underline underline-offset-2">
                  Mainnet ledger
                </a>{" "}
                · Recorded Decision{"\u00a0"}{formatInt(p.n)}{"\u00a0of\u00a0"}{formatInt(DECISION_PAGES.length)}
              </span>
              <EvidenceChip surface="ledger-decision" />
            </div>
            <h1 className="h2">{decisionHeading(p)}</h1>
            <p className="lead">
              {!row.allowed
                ? `The vault refused it. ${reason.meaning}`
                : p.bill !== null
                  ? "The vault paid it: the payee is on its allowlist, it held the USDC, and the amount was within its caps."
                  : "The vault allowed it: every check passed."}
            </p>
            <p data-recorded="" className="max-w-[720px] text-sm text-ink-2">
              Recorded with this build from Base mainnet. This page reads Base only when you replay the Decision. Basescan
              shows the transaction as Base has it.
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
              <Fact term="Amount">
                <span data-amount="" className="font-mono text-[13px]">
                  {p.amount.text}
                </span>
                <span data-amount-units="" className="mt-1 block text-xs text-ink-2">
                  {formatInt(Number(p.amount.units))} units in the log, at {p.amount.decimals} decimals
                </span>
              </Fact>
              {paidTo ? (
                <Fact term="Paid to">
                  <span data-paid-to="" className="break-all font-mono text-[13px]">
                    {paidTo.payee}
                  </span>
                  <span className="mt-1 block text-xs text-ink-2">
                    {paidTo.owner ? "The vault's owner, the only payee on its allowlist when it paid." : "A payee on the vault's allowlist."}
                  </span>
                </Fact>
              ) : null}
              <Fact term="Sent by">
                <SenderChip label={p.sender} />
                <span data-sender-gloss="" className="mt-1 block text-xs text-ink-2">
                  {senderGloss(p.sender)}
                </span>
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
              <ClaudeWords text={claude.text} data-claude-reason="" />
              <p className="text-xs text-ink-2">
                Written by {claude.model} and carried in the transaction&apos;s calldata as a maat:v1 blob, whose keccak256
                is the rationale hash the vault logged.{gloss ? ` ${gloss}` : ""}
              </p>
            </section>
          ) : null}

          {p.probe ? (
            <section aria-labelledby="decision-probe" className="flex max-w-[820px] flex-col gap-4">
              <h2 id="decision-probe" className="text-lg font-semibold tracking-[-0.01em] text-ink">
                Probe note, in the calldata
              </h2>
              <blockquote data-probe-note="" className="border-l-2 border-line pl-3 font-mono text-[13px] text-ink-body">
                {p.probe}
              </blockquote>
              <p className="text-xs text-ink-2">
                A fixed-time check the owner scheduled, not a Claude proposal: no model wrote this note. It is carried in the
                transaction&apos;s calldata as a maat:v1 blob marked as a probe (k is probe), whose keccak256 is the rationale
                hash the vault logged.
              </p>
            </section>
          ) : null}

          {p.bill ? (
            <section aria-labelledby="decision-bill" className="flex max-w-[820px] flex-col gap-4">
              <h2 id="decision-bill" className="text-lg font-semibold tracking-[-0.01em] text-ink">
                Bill note, in the calldata
              </h2>
              <blockquote data-bill-note="" className="border-l-2 border-line pl-3 font-mono text-[13px] text-ink-body">
                {p.bill}
              </blockquote>
              <p className="text-xs text-ink-2">
                The agent paying for its own Claude API usage out of the vault: a cost, not income, and no trade. The
                agent&apos;s code wrote this note, not Claude. It is carried in the transaction&apos;s calldata as a maat:v1
                blob marked as a bill (k is bill), whose keccak256 is the rationale hash the vault logged.
              </p>
            </section>
          ) : null}

          <CheckItYourself p={p} />

          <section aria-labelledby="decision-replay" className="flex max-w-[820px] flex-col gap-4">
            <h2 id="decision-replay" className="text-lg font-semibold tracking-[-0.01em] text-ink">
              Replay it from Base
            </h2>
            <p data-replay-lead="" className="max-w-[720px] text-sm text-ink-2">
              Your browser reads this transaction and its receipt from Base, then tells the Decision again, step by step: the
              input, {claude ? "Claude's sentence" : p.probe ? "the probe's note" : p.bill ? "the bill's note" : "what its calldata carries"},
              keccak256 against the logged hash,{" "}
              {p.bill ? "the checks the vault runs on a payment" : `the ${numberWord(FACTS.checksPerTrade.value).toLowerCase()} checks`} and the
              vault&apos;s answer.
              Nothing is read before you press it.
            </p>
            <ReplayButton txHash={log.transactionHash} logIndex={log.logIndex} />
          </section>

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
