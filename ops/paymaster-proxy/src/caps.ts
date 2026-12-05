/**
 * The daily caps: one Durable Object per UTC day holds that day's counts, so a new day starts from zero with no reset
 * job. Every check-and-add runs as one synchronous block of SQLite calls with no await inside it, so two requests can
 * never both pass the last free slot: a Durable Object runs one event at a time and only yields at an await.
 */

export type CapReason = "sender-cap" | "day-cap";

export interface Limits {
  perSenderMax: number;
  dailyMax: number;
}

export type TakeResult = { ok: true; sender: number; total: number } | { ok: false; reason: CapReason; sender: number; total: number };

/** The slice of SqlStorage (Durable Objects, SQLite backend) this file uses. */
export interface SqlLike {
  exec(query: string, ...bindings: unknown[]): { toArray(): Record<string, unknown>[] };
}

/** The slice of DurableObjectState this file uses. */
export interface DurableStateLike {
  storage: { sql: SqlLike };
}

/** The slice of DurableObjectNamespace the Worker uses. */
export interface DayCounterNamespace {
  idFromName(name: string): unknown;
  get(id: unknown): { fetch(input: Request | string, init?: RequestInit): Promise<Response> };
}

const TOTAL = "*";

/** The UTC day a moment falls in, as YYYY-MM-DD: the name of that day's Durable Object. */
export function utcDay(nowMs: number): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

/** Counts in SQLite: one row per sender, and one row, keyed "*", for the day's total. */
export class DayCounts {
  constructor(private readonly sql: SqlLike) {
    sql.exec("CREATE TABLE IF NOT EXISTS counts (key TEXT PRIMARY KEY, n INTEGER NOT NULL)");
  }

  private read(key: string): number {
    const row = this.sql.exec("SELECT n FROM counts WHERE key = ?", key).toArray()[0];
    return row === undefined ? 0 : Number(row.n);
  }

  private write(key: string, n: number): void {
    this.sql.exec("INSERT INTO counts (key, n) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET n = excluded.n", key, n);
  }

  /** The counts as they stand, and whether one more would pass. Changes nothing. */
  peek(sender: string | null, limits: Limits): TakeResult {
    const total = this.read(TOTAL);
    const mine = sender === null ? 0 : this.read(sender);
    if (sender !== null && mine >= limits.perSenderMax) return { ok: false, reason: "sender-cap", sender: mine, total };
    if (total >= limits.dailyMax) return { ok: false, reason: "day-cap", sender: mine, total };
    return { ok: true, sender: mine, total };
  }

  /** Adds one for `sender` and one to the total if both stay within their caps; otherwise changes nothing. */
  take(sender: string, limits: Limits): TakeResult {
    const now = this.peek(sender, limits);
    if (!now.ok) return now;
    this.write(sender, now.sender + 1);
    this.write(TOTAL, now.total + 1);
    return { ok: true, sender: now.sender + 1, total: now.total + 1 };
  }

  /** Hands back a slot taken for a call the upstream paymaster did not sign. */
  giveBack(sender: string): void {
    const mine = this.read(sender);
    const total = this.read(TOTAL);
    if (mine > 0) this.write(sender, mine - 1);
    if (total > 0) this.write(TOTAL, total - 1);
  }
}

interface CounterCall {
  op: "peek" | "take" | "give-back";
  sender: string | null;
  limits: Limits;
}

function parseCall(value: unknown): CounterCall | null {
  if (typeof value !== "object" || value === null) return null;
  const { op, sender, limits } = value as Record<string, unknown>;
  if (op !== "peek" && op !== "take" && op !== "give-back") return null;
  if (sender !== null && (typeof sender !== "string" || !/^0x[0-9a-f]{40}$/.test(sender))) return null;
  if (op !== "peek" && sender === null) return null;
  if (typeof limits !== "object" || limits === null) return null;
  const { perSenderMax, dailyMax } = limits as Record<string, unknown>;
  if (!Number.isInteger(perSenderMax) || !Number.isInteger(dailyMax)) return null;
  return { op, sender, limits: { perSenderMax: perSenderMax as number, dailyMax: dailyMax as number } };
}

/**
 * The Durable Object class. The Worker reaches it with `fetch` and a JSON body; it is never exposed to the internet.
 * It only reads its request body before the synchronous count, so nothing can slip in between the check and the add.
 */
export class DayCounter {
  private readonly counts: DayCounts;

  constructor(state: DurableStateLike, _env?: unknown) {
    this.counts = new DayCounts(state.storage.sql);
  }

  async fetch(request: Request): Promise<Response> {
    let call: CounterCall | null = null;
    try {
      call = parseCall(await request.json());
    } catch {
      call = null;
    }
    if (call === null) return Response.json({ error: "bad counter call" }, { status: 400 });
    if (call.op === "give-back") {
      this.counts.giveBack(call.sender!);
      return Response.json({ ok: true });
    }
    const result = call.op === "take" ? this.counts.take(call.sender!, call.limits) : this.counts.peek(call.sender, call.limits);
    return Response.json(result);
  }
}

/** Calls the day's counter. Any failure to reach it throws, and the caller refuses: the caps fail closed. */
export async function callCounter(
  namespace: DayCounterNamespace,
  day: string,
  op: CounterCall["op"],
  sender: string | null,
  limits: Limits,
): Promise<TakeResult | { ok: true }> {
  const stub = namespace.get(namespace.idFromName(day));
  const response = await stub.fetch("https://day-counter/", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ op, sender, limits }),
  });
  if (!response.ok) throw new Error(`counter answered ${response.status}`);
  return (await response.json()) as TakeResult | { ok: true };
}
