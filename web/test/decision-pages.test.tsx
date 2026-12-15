import { render, screen, within } from "@testing-library/react";
import { keccak256, type Address } from "viem";
import { describe, expect, it, vi } from "vitest";
import DecisionPageView, { generateMetadata, generateStaticParams } from "@/app/(site)/ledger/[n]/page";
import { senderGloss } from "@/components/ledger/AgentTrail";
import { DecisionTimeline } from "@/components/ledger/DecisionTimeline";
import { LatestDecision } from "@/components/ledger/LatestDecision";
import { CLAUDE_WORDS, quoted } from "@/components/ui/ClaudeWords";
import { DECISION_ORDER, decisionNumber } from "@/content/decision-numbers";
import { DECISION_PAGES, decisionHeading, decisionOgImage, decisionPage, decisionPath, hashGroups } from "@/content/decision-pages";
import { formatInt } from "@/content/format";
import { FINDING_PAIR, FINDING_SENTENCE } from "@/content/hero-finding";
import { glue, storyAnswer, storySentence, storyWhat, storyWho, storyWhy, lookCostLine } from "@/lib/story/sentence";
import { HERO_REASON_NEXT, HERO_REASON_TX, heroReason } from "@/content/hero-reason";
import { RECORDED_CALLDATA } from "@/content/recorded-calldata";
import { MAINNET_DECISIONS } from "@/content/recorded-decisions";
import { basescanDecision } from "@/lib/chain/basescan";
import { decisionIntent, senderLabel } from "@/lib/chain/ledger";
import { BILL_TEXT_PREFIX, claudeWrote, decodeExecuteInput, PROBE_TEXT_PREFIX } from "@/lib/chain/rationale";
import { intentPayee } from "@/components/sections/vault-live";
import txs from "./fixtures/decision-txs.json";

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

const view = async (n: string) => render(await DecisionPageView({ params: Promise.resolve({ n }) }));

describe("the recorded Decisions' pages, /ledger/<n>", () => {
  it("number every recorded Decision from 1, oldest first by block, then by log index", () => {
    expect(DECISION_PAGES.map((p) => p.n)).toEqual(MAINNET_DECISIONS.value.map((_, i) => i + 1));
    for (let i = 1; i < DECISION_ORDER.length; i++) {
      const [a, b] = [DECISION_ORDER[i - 1]!, DECISION_ORDER[i]!];
      const after = BigInt(b.blockNumber) > BigInt(a.blockNumber) || (b.blockNumber === a.blockNumber && b.logIndex > a.logIndex);
      expect(after, `${a.transactionHash} before ${b.transactionHash}`).toBe(true);
    }
    // The same set as the record, each once; the record's own order cannot move a page.
    expect(new Set(DECISION_PAGES.map((p) => p.log.transactionHash))).toEqual(new Set(MAINNET_DECISIONS.value.map((l) => l.transactionHash)));
    for (const p of DECISION_PAGES) expect(decisionNumber(p.log.transactionHash.toUpperCase().replace("0X", "0x"))).toBe(p.n);
    expect(decisionNumber(`0x${"00".repeat(32)}`)).toBeNull();
    expect(generateStaticParams()).toEqual(DECISION_PAGES.map((p) => ({ n: String(p.n) })));
    expect(decisionPage(0)).toBeUndefined();
    expect(decisionPage(DECISION_PAGES.length + 1)).toBeUndefined();
  });

  it("head each page with its Decision, naming a sell's stock once, in the amount the stock's decimals give, its company after it", () => {
    expect(DECISION_PAGES.map(decisionHeading)).toEqual([
      "Refused: BUY NVDAc (NVIDIA) $5.00",
      "Allowed: BUY NVDAc (NVIDIA) $5.00",
      "Refused: BUY GOOGLc (Alphabet) $4.68",
      "Allowed: BUY GOOGLc (Alphabet) $4.64",
      "Allowed: BUY AAPLc (Apple) $4.64",
      "Allowed: BUY AAPLc (Apple) $1.00",
      "Refused: BUY GOOGLc (Alphabet) $1.00",
      "Allowed: SELL 0.0039 AAPLc (Apple)",
      "Paid: Compute bill $1.00",
      "Paid: Compute bill $1.01",
      "Allowed: SELL 0.0039 GOOGLc (Alphabet)",
      "Paid: Compute bill $1.01",
      "Paid: Compute bill $1.00",
      "Allowed: SELL 0.0058 NVDAc (NVIDIA)",
      "Allowed: SELL 0.0015 AAPLc (Apple)",
    ]);
  });

  it("take each sender label exactly as the record holds it, which is /proof's rule applied to the committed calldata", () => {
    for (const p of DECISION_PAGES) {
      expect(p.sender).toBe(p.log.sender);
      expect(["owner, by hand", "probe", "agent"]).toContain(p.sender);
      const tx = RECORDED_CALLDATA[p.log.transactionHash]!;
      expect(p.sender).toBe(senderLabel(tx.from, txs.owner as Address, decodeExecuteInput(tx.input)!.blob));
    }
  });

  it("decode only the committed calldata, which is Base's as the fixture copied it, its blob hashing to the logged rationale hash", () => {
    expect(Object.keys(RECORDED_CALLDATA)).toEqual(MAINNET_DECISIONS.value.map((l) => l.transactionHash));
    const fixture = txs.txs as Record<string, { from: string; input: string }>;
    for (const p of DECISION_PAGES) {
      const tx = RECORDED_CALLDATA[p.log.transactionHash]!;
      const copied = fixture[p.log.transactionHash] ?? fixture[p.log.transactionHash.toLowerCase()]!;
      expect(tx.input).toBe(copied.input);
      expect(tx.from.toLowerCase()).toBe(copied.from.toLowerCase());
      const call = decodeExecuteInput(tx.input)!;
      if (call.blob.status === "v1") expect(keccak256(new TextEncoder().encode(call.blob.text))).toBe(p.row.rationaleHash);
    }
  });

  it("give Claude's sentence only where the calldata carries one a model wrote: the agent's Decisions but its bill", () => {
    for (const p of DECISION_PAGES) expect(p.claude !== null, `Decision ${p.n}, ${p.sender}`).toBe(p.sender === "agent" && p.bill === null);
    // The hero quotes two of them; the pages carry the same words.
    for (const hero of [HERO_REASON_TX, HERO_REASON_NEXT]) {
      const page = DECISION_PAGES.find((p) => p.log.transactionHash === hero.txHash)!;
      expect(page.claude).toEqual({ text: heroReason(hero.input).text, model: heroReason(hero.input).model });
    }
  });

  it("show the Decision, its sender, block, time, whole hash in groups and Basescan link, labelled as recorded", async () => {
    const p = DECISION_PAGES.find((d) => d.sender === "agent" && d.row.allowed)!;
    const { container } = await view(String(p.n));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(decisionHeading(p));
    expect(container.querySelector("[data-recorded]")).toHaveTextContent("Recorded with this build from Base mainnet. This page reads Base only when you replay the Decision");
    const facts = container.querySelector<HTMLElement>("[data-decision-facts]")!;
    // The record's fields wait under "Check it yourself", after the plain receipt.
    expect(facts.closest("section")).toBe(screen.getByRole("heading", { level: 2, name: "Check it yourself" }).parentElement);
    expect(within(facts).getByText("agent")).toHaveAttribute("data-sender-label", "agent");
    expect(facts).toHaveTextContent(`${formatInt(Number(p.log.blockNumber))} · log ${formatInt(p.log.logIndex)}`);
    expect(facts).toHaveTextContent(`${p.row.timeLabel} ET`);
    expect(facts).toHaveTextContent(`0x ${hashGroups(p.log.transactionHash).join(" ")}`);
    expect(hashGroups(p.log.transactionHash).join("")).toBe(p.log.transactionHash.slice(2));
    expect(within(facts).getByText(p.log.transactionHash)).toHaveClass("sr-only");
    expect(within(facts).getByRole("link", { name: /Basescan/ })).toHaveAttribute("href", basescanDecision(p.log.transactionHash));
    // Claude's words, in the one look the site gives them (components/ui/ClaudeWords.tsx).
    const quote = container.querySelector("[data-claude-reason]")!;
    expect(quote.textContent).toBe(quoted(p.claude!.text));
    expect(quote.className).toBe(CLAUDE_WORDS);
    expect(screen.getByRole("link", { name: "Every Decision on the ledger" })).toHaveAttribute("href", "/ledger#decisions");
  });

  it("give each Decision's exact amount, its logged units and their decimals, where the heading rounds it", async () => {
    for (const p of DECISION_PAGES) {
      const { container, unmount } = await view(String(p.n));
      expect(container.querySelector("[data-amount]")!.textContent).toBe(p.amount.text);
      expect(container.querySelector("[data-amount-units]")!.textContent).toBe(`${formatInt(Number(p.row.amount))} units in the log, at ${p.amount.decimals} decimals`);
      unmount();
    }
  });

  it("say what each sender label means under it, in the words /ledger's chip gives as its title", async () => {
    for (const p of DECISION_PAGES) {
      const { container, unmount } = await view(String(p.n));
      expect(container.querySelector("[data-sender-gloss]")).toHaveTextContent(senderGloss(p.sender));
      unmount();
    }
  });

  it("show a probe's note in the calldata's own words, as the owner's fixed-time check and not a Claude proposal", async () => {
    const probes = DECISION_PAGES.filter((p) => p.sender === "probe");
    expect(probes.length).toBeGreaterThan(0);
    for (const p of DECISION_PAGES) expect(p.probe !== null, `Decision ${p.n}, ${p.sender}`).toBe(p.sender === "probe");
    for (const p of probes) {
      expect(p.probe!.startsWith(PROBE_TEXT_PREFIX)).toBe(true);
      const { container, unmount } = await view(String(p.n));
      expect(screen.getByRole("heading", { level: 3, name: "Probe note, in the calldata" })).toBeInTheDocument();
      expect(container.querySelector("[data-probe-note]")).toHaveTextContent(p.probe!);
      expect(container).toHaveTextContent("A fixed-time check the owner scheduled, not a Claude proposal");
      expect(container.querySelector("[data-claude-reason]")).toBeNull();
      unmount();
    }
  });

  it("show the agent's compute bills as bills paid to the owner's address, in their notes' own words, never as trades", async () => {
    const bills = DECISION_PAGES.filter((p) => p.row.action === "PAY_EXPENSE");
    expect(bills.map((p) => p.n)).toEqual([9, 10, 12, 13]);
    const amounts: Record<number, string> = { 9: "1.002822 USDC", 10: "1.005324 USDC", 12: "1.005566 USDC", 13: "1.00026 USDC" };
    for (const p of DECISION_PAGES) expect(p.bill !== null, `Decision ${p.n}`).toBe(p.row.action === "PAY_EXPENSE");
    for (const p of bills) {
      expect(p.bill!.startsWith(BILL_TEXT_PREFIX)).toBe(true);
      expect(p.sender).toBe("agent");
      expect(p.claude).toBeNull();
      // Its payee is the intent's, read from the committed calldata, and the vault's owner().
      expect(p.log.bill!.payee).toBe(intentPayee(RECORDED_CALLDATA[p.log.transactionHash]!.input)!.toLowerCase());
      expect(p.log.bill!.owner).toBe(txs.owner);
      const { container, unmount } = await view(String(p.n));
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(`Paid: Compute bill ${p.row.amountLabel}`);
      expect(screen.getByRole("heading", { level: 3, name: "Bill note, in the calldata" })).toBeInTheDocument();
      expect(container.querySelector("[data-bill-note]")).toHaveTextContent(p.bill!);
      expect(container.querySelector("[data-paid-to]")).toHaveTextContent(p.log.bill!.payee);
      expect(container).toHaveTextContent("The vault's owner, the only payee on its allowlist when it paid.");
      expect(container).toHaveTextContent("a cost, not income, and no trade");
      expect(container.querySelector("[data-amount]")!.textContent).toBe(amounts[p.n]);
      expect(container.querySelector("[data-claude-reason]")).toBeNull();
      expect(container.querySelector("[data-replay-lead]")).toHaveTextContent("the checks the vault runs on a payment");
      // Nothing on it reads as a trade or as money earned.
      expect(container.querySelector("[data-decision-page]")!.textContent).not.toMatch(/(revenue|profit|earned|BUY|SELL)/);
      unmount();
    }
    expect(txs.payees.list).toEqual([txs.owner]);
    expect(txs.payees.blocks.map(String)).toEqual(bills.map((p) => p.log.blockNumber));
  });

  it("say nothing in Claude's name on a Decision the owner sent by hand or a probe", async () => {
    for (const p of DECISION_PAGES.filter((d) => d.sender !== "agent")) {
      const { container, unmount } = await view(String(p.n));
      expect(container.querySelector("[data-claude-reason]")).toBeNull();
      expect(screen.queryByRole("heading", { name: "Claude's reason" })).toBeNull();
      expect(within(container.querySelector<HTMLElement>("[data-decision-facts]")!).getByText(p.sender)).toBeInTheDocument();
      unmount();
    }
  });

  it("quote Claude only where Claude wrote the blob's text, never a template the agent's code wrote", () => {
    for (const p of DECISION_PAGES) {
      const tx = RECORDED_CALLDATA[p.log.transactionHash];
      const call = tx ? decodeExecuteInput(tx.input) : null;
      const f = call?.blob.status === "v1" ? call.blob.fields : null;
      expect(p.claude !== null, `Decision ${p.n}`).toBe(f !== null && claudeWrote(f));
    }
  });

  // Story plan of 2026-12-03, P0-9: the decoded event moved here from the landing's How it works.
  it("decode the Decision event under 'Check it yourself': Decision 3's fields, its whole rationale hash, its fingerprint and Builder Code", async () => {
    const p = DECISION_PAGES.find((d) => !d.row.allowed && d.claude !== null)!;
    expect(p.n).toBe(3);
    const { container } = await view(String(p.n));
    const section = screen.getByRole("heading", { level: 2, name: "Check it yourself" }).parentElement!;
    expect(screen.getByRole("heading", { level: 2, name: "Check it yourself" })).toHaveAttribute("id", "check-it-yourself");
    const decoded = section.querySelector("[data-decoded]")!;
    expect(decoded.firstElementChild!.textContent).toBe(`DECODED · ${p.row.timeLabel.toUpperCase()} ET · BASE MAINNET · LOG ${p.log.logIndex}`);
    const pairs = [...decoded.querySelectorAll("dt")].map((dt) => [dt.textContent, dt.nextElementSibling?.textContent]);
    // The Decision log's data, one word each: action, amount, allowed, reason, rationaleHash (content/recorded-decisions.ts).
    const rationaleHash = `0x${p.log.data.slice(2 + 4 * 64)}`;
    expect(rationaleHash).toBe("0xb855268417f4edb7b305281f7d7afb5bd7dc5506878a9e36476cf0ca78e0a6c1");
    expect(pairs).toEqual([
      ["action", "BUY"],
      ["token", "GOOGLc"],
      ["amount", "4.680721 USDC"],
      ["allowed", "false"],
      ["reason", "MARKET_CLOSED // Market closed"],
      ["rationaleHash", `0x ${hashGroups(rationaleHash).join(" ")}${rationaleHash}`],
    ]);
    // The value stays the decoded code; its plain label follows as a muted comment.
    expect(within(decoded as HTMLElement).getByText("// Market closed")).toHaveClass("text-ink-2");
    expect(section.querySelector("[data-check-fingerprint]")).toHaveTextContent("rationaleHash is the keccak256 of the note attached to the transaction");
    const call = decodeExecuteInput(RECORDED_CALLDATA[p.log.transactionHash]!.input)!;
    expect(call.blobHash).toBe(rationaleHash);
    expect(section.querySelector("[data-check-builder]")).toHaveTextContent(`a Base Builder Code (ERC-8021), ${call.codes!.join(", ")},`);
    expect(within(section).getByRole("region", { name: "Decision event in Solidity" })).toHaveAttribute("tabindex", "0");
    // Its Basescan link twice: the plain receipt's "Public receipt", and the record's own beside the whole hash.
    const links = [...container.querySelectorAll(`a[href="${basescanDecision(p.log.transactionHash)}"]`)];
    expect(links.map((a) => a.textContent)).toEqual(["Public receipt ↗", "See it on Basescan ↗"]);
  });

  it("say the fingerprint line only where the note's keccak256 is the logged hash, and the Builder Code only where the calldata ends with one", async () => {
    for (const p of DECISION_PAGES) {
      const call = decodeExecuteInput(RECORDED_CALLDATA[p.log.transactionHash]!.input);
      const { container, unmount } = await view(String(p.n));
      expect(container.querySelector("[data-check-fingerprint]") !== null, `Decision ${p.n}`).toBe(call?.blobHash === p.row.rationaleHash);
      expect(container.querySelector("[data-check-builder]") !== null, `Decision ${p.n}`).toBe(call?.codes != null);
      expect(container.querySelector("[data-decoded]")).toHaveTextContent(`action${p.row.action}`);
      unmount();
    }
  });

  it("link the Decisions before and after, and stop at both ends", async () => {
    const first = await view("1");
    const nav = () => screen.getByRole("navigation", { name: "Recorded Decisions" });
    expect(within(nav()).queryByText(/← Decision/)).toBeNull();
    expect(within(nav()).getByRole("link", { name: "Decision 2 →" })).toHaveAttribute("href", decisionPath(2));
    first.unmount();
    const last = DECISION_PAGES.length;
    await view(String(last));
    expect(within(nav()).getByRole("link", { name: `← Decision ${last - 1}` })).toHaveAttribute("href", decisionPath(last - 1));
    expect(within(nav()).queryByText(/Decision \d+ →/)).toBeNull();
  });

  it("are not found for a number the record does not hold", async () => {
    for (const n of ["0", String(DECISION_PAGES.length + 1), "01", "1.5", "x"]) await expect(view(n)).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("name their own card and canonical URL in their metadata", async () => {
    const p = DECISION_PAGES[2]!;
    const meta = await generateMetadata({ params: Promise.resolve({ n: String(p.n) }) });
    expect(meta.alternates?.canonical).toBe(`/ledger/${p.n}`);
    expect(meta.openGraph?.images).toEqual([decisionOgImage(p)]);
    expect(decisionOgImage(p).url).toBe(`/og/ledger/${p.n}.png`);
    expect(String(meta.title)).toContain(decisionHeading(p));
    expect(meta.description).toContain(`Sender: ${p.sender}.`);
  });
});

// Story plan of 2026-12-03, P0-8: every page opens on the Decision in plain words, the technical record after it.
describe("the plain receipt on every /ledger/<n>", () => {
  it("opens with the generated sentence, then the receipt's six fields and the public receipt", async () => {
    for (const p of DECISION_PAGES) {
      const { container, unmount } = await view(String(p.n));
      expect(container.querySelector("[data-story-sentence]")!.textContent).toBe(glue(storySentence(p)));
      const receipt = container.querySelector<HTMLElement>("[data-plain-receipt]")!;
      expect(within(receipt).getByRole("heading", { level: 2 })).toHaveTextContent("The receipt, in plain words");
      const fields = [...receipt.querySelectorAll("[data-receipt-field]")].map((f) => f.getAttribute("data-receipt-field"));
      expect(fields).toEqual(["who", "what", "when", "answer", "why", "receipt"]);
      const field = (id: string) => receipt.querySelector(`[data-receipt-field="${id}"] dd`)!.textContent;
      expect(field("who")).toBe(storyWho(p));
      expect(field("what")).toBe(`${storyWhat(p)}${p.bill !== null ? lookCostLine() : ""}`);
      // The answer in words only, one pill on every page: the bill's too, so it never reads as a link, and no logged code
      // (MARKET_CLOSED, OK) before Check it yourself.
      expect(field("answer")).toBe(storyAnswer(p));
      const pill = receipt.querySelector('[data-receipt-field="answer"] [data-answer-pill]')!;
      expect(pill.className).toContain(p.row.allowed ? "bg-accent-tint" : "bg-refuse-tint");
      expect(receipt.querySelector('[data-receipt-field="answer"] code')).toBeNull();
      expect(field("why")).toBe(glue(storyWhy(p)));
      const link = within(receipt).getByRole("link", { name: "Public receipt" });
      expect(link).toHaveAttribute("href", basescanDecision(p.log.transactionHash));
      expect(link).toHaveAttribute("title", p.log.transactionHash);
      expect(within(receipt).getByRole("link", { name: "Check it yourself" })).toHaveAttribute("href", "#check-it-yourself");
      unmount();
    }
  });

  it("keeps block, units, gas, the whole hash and the note's code words out of the page until 'Check it yourself'", async () => {
    for (const p of DECISION_PAGES) {
      const { container, unmount } = await view(String(p.n));
      const article = container.querySelector("[data-decision-page]")!;
      const check = screen.getByRole("heading", { level: 2, name: "Check it yourself" }).parentElement!;
      // Everything in the article before the check section, as a reader meets it.
      const before = [...article.children].slice(0, [...article.children].indexOf(check)).map((el) => el.textContent).join(" ");
      for (const word of [formatInt(Number(p.log.blockNumber)), "units in the log", formatInt(Number(p.log.gasUsed)), hashGroups(p.log.transactionHash)[0]!, "maat:v1", "keccak256", "calldata"]) {
        expect(before, `Decision ${p.n}: ${word}`).not.toContain(word);
      }
      expect(check.textContent).toContain(formatInt(Number(p.log.blockNumber)));
      expect(check.textContent).toContain("units in the log");
      unmount();
    }
  });

  it("links the caption under Claude's words to Check it yourself", async () => {
    for (const p of DECISION_PAGES.filter((d) => d.claude !== null)) {
      const { container, unmount } = await view(String(p.n));
      const caption = container.querySelector<HTMLElement>("[data-claude-caption]")!;
      expect(within(caption).getByRole("link", { name: "Check it yourself" })).toHaveAttribute("href", "#check-it-yourself");
      unmount();
    }
  });

  // The finding's sentence left the landing's first screen with the paper redesign (PLAN section 3: "FINDING_SENTENCE
  // moves to /ledger/3"). It lands on both Decisions of the pair, each linking the other, and on no other page.
  it("tells the finding on the pair's two pages only, each linking the other", async () => {
    const [no, yes] = FINDING_PAIR.map((s) => s.n);
    for (const p of DECISION_PAGES) {
      const { container, unmount } = await view(String(p.n));
      const finding = container.querySelector<HTMLElement>("[data-finding]");
      if (p.n !== no && p.n !== yes) {
        expect(finding, `Decision ${p.n}`).toBeNull();
      } else {
        expect(finding!.querySelector("[data-finding-sentence]")!.textContent).toBe(FINDING_SENTENCE);
        const other = p.n === no ? yes : no;
        // "Decision" and its number are bound with a no-break space, so a narrow column never splits them.
        expect(within(finding!).getByRole("link", { name: `Decision ${other}` })).toHaveAttribute("href", decisionPath(other!));
      }
      unmount();
    }
  });

  it("puts what a look costs beside the compute bill only, never on a trade's page", async () => {
    for (const p of DECISION_PAGES) {
      const { container, unmount } = await view(String(p.n));
      expect(container.querySelector("[data-look-cost]") !== null, `Decision ${p.n}`).toBe(p.bill !== null);
      unmount();
    }
  });
});

describe("/ledger's rows", () => {
  it("link a recorded Decision to its page, and a Decision read after the record to its own row by its hash, never by a query string", () => {
    const recorded = DECISION_PAGES[0]!.row;
    const live = { ...recorded, key: `0x${"ab".repeat(32)}:1`, txHash: `0x${"ab".repeat(32)}` as const };
    render(<DecisionTimeline decisions={[live, recorded]} rationales={new Map()} rationaleState="read" reason={null} onReason={() => {}} scanning={false} />);
    const [liveRow, recordedRow] = within(screen.getByRole("list", { name: "Mainnet decisions" })).getAllByRole("listitem");
    expect(within(recordedRow!).getByRole("link", { name: "Recorded Decision 1, its own page" })).toHaveAttribute("href", "/ledger/1");
    const own = within(liveRow!).getByRole("link", { name: /Link to this Decision/ });
    expect(own).toHaveAttribute("href", `#${live.txHash}`);
    expect(liveRow).toHaveAttribute("id", live.txHash);
    for (const a of screen.getAllByRole("link")) expect(a.getAttribute("href")).not.toContain("?");
  });
});

describe("/ledger's latest card", () => {
  it("links a recorded Decision's own page, and a Decision read after the record to its row by its hash, next to Basescan", () => {
    const recorded = DECISION_PAGES.at(-1)!;
    const { unmount } = render(<LatestDecision decision={recorded.row} count={DECISION_PAGES.length} status="recorded" />);
    expect(screen.getByRole("link", { name: `Recorded Decision ${recorded.n}, its own page` })).toHaveAttribute("href", decisionPath(recorded.n));
    expect(screen.getByRole("link", { name: /on Basescan$/ })).toHaveAttribute("href", basescanDecision(recorded.log.transactionHash));
    unmount();
    const live = { ...recorded.row, key: `0x${"cd".repeat(32)}:1`, txHash: `0x${"cd".repeat(32)}` as const };
    render(<LatestDecision decision={live} count={DECISION_PAGES.length + 1} status="read" />);
    expect(screen.getByRole("link", { name: /Link to this Decision/ })).toHaveAttribute("href", `#${live.txHash}`);
    expect(screen.queryByRole("link", { name: /its own page/ })).toBeNull();
    for (const a of screen.getAllByRole("link")) expect(a.getAttribute("href")).not.toContain("?");
  });

  it("names a Decision's token once, as its timeline row and every other surface do", () => {
    expect(DECISION_PAGES.some((p) => p.row.action === "SELL")).toBe(true);
    for (const p of DECISION_PAGES) {
      const { container, unmount } = render(<LatestDecision decision={p.row} count={DECISION_PAGES.length} status="recorded" />);
      expect(container).toHaveTextContent(decisionIntent(p.row));
      if (p.row.amountLabel.endsWith(` ${p.row.symbol}`)) expect(container.textContent).not.toContain(`${p.row.symbol} · ${p.row.amountLabel}`);
      unmount();
    }
  });
});
