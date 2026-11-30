// ElevenLabs, for the promo's voice and music (the owner's Starter plan, allowed for the film since 27 Nov 2026). The
// key is never in this repository: a run passes it with `node --env-file=<the owner's env file>`, and the code reads
// process.env.ELEVENLABS_API_KEY, sends it only as the xi-api-key header to api.elevenlabs.io, and never prints,
// logs or writes it. Every paid call is checked against the run's credit cap first and logged after.

export const API = "https://api.elevenlabs.io";

/**
 * The key from the environment; a run without it stops and says how to pass it.
 * @param {Record<string, string | undefined>} [env]
 */
export function apiKey(env = process.env) {
  const key = env.ELEVENLABS_API_KEY;
  if (typeof key !== "string" || key.trim() === "") {
    throw new Error("ELEVENLABS_API_KEY is not set: run with node --env-file=<the owner's ElevenLabs env file> (never paste the key on a command line)");
  }
  return key.trim();
}

/** The text-to-speech request for one line: the exact text, the film's voice, model and settings, with timestamps. */
export function ttsRequest(voice, text) {
  return {
    path: `/v1/text-to-speech/${encodeURIComponent(voice.voiceId)}/with-timestamps?output_format=${encodeURIComponent(voice.outputFormat)}`,
    body: { text, model_id: voice.model, voice_settings: voice.settings },
  };
}

/** What a line costs, in credits: one a character on eleven_v3 (the account's rate for the film, 27 Nov 2026). */
export const ttsCredits = (text) => [...String(text)].length;

/** What is left of the plan this month: the subscription's limit less what it has used, as the API reports them. */
export function remainingCredits(subscription) {
  const used = Number(subscription?.character_count);
  const limit = Number(subscription?.character_limit);
  if (!Number.isFinite(used) || !Number.isFinite(limit)) throw new Error("the subscription answer has no character_count or character_limit");
  return { used, limit, remaining: limit - used, tier: subscription.tier ?? null };
}

/**
 * Whether a call that may cost `estimate` credits fits the run's cap, given what the run's earlier calls cost; the
 * reason when it does not. A run never spends past its cap, even when the account has more.
 */
export function budgetProblem({ spent, estimate, cap }) {
  if (spent + estimate <= cap) return null;
  return `this call may cost ${estimate} credits; the run has spent ${spent} of its ${cap}, so it stops here`;
}

/**
 * One request to the API with the key as its header. JSON in, and JSON or bytes out; a failed call throws with the
 * status and the start of the answer (the API never echoes the key).
 * @param {{ key: string, path: string, method?: string, body?: unknown, binary?: boolean, fetchImpl?: typeof fetch }} o
 */
export async function call({ key, path, method = "GET", body, binary = false, fetchImpl = fetch }) {
  const res = await fetchImpl(`${API}${path}`, {
    method,
    headers: { "xi-api-key": key, ...(body === undefined ? {} : { "content-type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`${method} ${path.split("?")[0]} answered ${res.status}: ${text.slice(0, 300)}`);
  }
  return binary ? Buffer.from(await res.arrayBuffer()) : res.json();
}
