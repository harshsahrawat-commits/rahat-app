/**
 * The JEV connection (docs/build-plan.md, section 4.2): one adapter to
 * TypeSafe's System One API, so every part of Rahat that asks JEV a question
 * asks it the same way and a test can put a stand-in in its place.
 *
 * JEV does not write text. It reads a "state" (the text, or an object of named
 * fields) and answers typed questions: a Choice, a fixed list of options each
 * with a description, answered with the most likely option, every option's
 * probability and a confidence between 0 and 1 that says how concentrated the
 * probabilities are, not whether the answer is right; and a Noul, the
 * probability from 0 to 1 that a statement is true (TypeSafe's API reference
 * and "Confidence", read through Context7 on 29 October and 9 November 2026).
 * Each caller sets its own thresholds from its own labelled examples, and
 * keeps its decisions and permission checks in code.
 *
 * Every caller asks several questions about one state in one request,
 * through `jevAsker`, which TypeSafe reads and charges for once ("Ask
 * multiple questions together", read through Context7 on 1 November 2026): a
 * notice's urgency, decided once when it is sent (decision 6a,
 * lib/notices/level.ts, four Nouls); Rahat picking up a promise from a saved
 * note (the memory plan, pull request 9; lib/memory/promise-reader.ts); and
 * the Rahat bar's router, switched off (lib/agent/router.ts). `jevJudge`, one
 * Choice question in a request, is what the notice's urgency asked first; no
 * screen asks it now.
 *
 * Plain fetch, no SDK: one endpoint and no new package to keep up to date.
 * The key is read on the server only; without one there is no judge and the
 * caller falls back to its own rule.
 */

import { z } from "zod";
import { JEV_MODEL } from "@/lib/ai-models";

const ENDPOINT = "https://api.typesafe.ai/v1/systemone";
// A notice is scored while its sender waits on Send, so JEV gets a short
// time: TypeSafe answers most requests in about 100 ms.
const TIMEOUT_MS = 5_000;
// TypeSafe's SDKs retry these: a timeout, the rate limit, and the server being
// busy or failing (529 is "Overloaded"). One retry, after a short pause.
const RETRY_STATUSES = new Set([408, 429, 500, 502, 503, 504, 529]);
const RETRY_DELAY_MS = 500;

type Env = Record<string, string | undefined>;

/** A Choice question: what to decide, and each option with what it means. */
export type ChoiceQuestion<K extends string> = {
  instructions: string;
  criteria: Record<K, string>;
};

/** JEV's answer to a Choice question, with the model version that gave it. */
export type ChoiceAnswer<K extends string> = {
  choice: K;
  probabilities: Record<K, number>;
  confidence: number;
  model: string;
};

/** Anything that can answer a Choice question: JEV itself, or a stand-in in a test. */
export interface Judge {
  choose<K extends string>(state: string | Record<string, unknown>, question: ChoiceQuestion<K>): Promise<ChoiceAnswer<K>>;
}

/** JEV could not answer: no reply, an error status, or a reply Rahat could not read. */
export class JevError extends Error {
  constructor(
    message: string,
    readonly status: number | null,
    readonly requestId: string | null,
  ) {
    super(message);
    this.name = "JevError";
  }
}

const ChoiceReply = z.object({
  type: z.literal("choice"),
  choice: z.string(),
  probabilities: z.record(z.string(), z.number()),
  confidence: z.number().min(0).max(1),
});
const NoulReply = z.object({ type: z.literal("noul"), noul: z.number().min(0).max(1) });
const Replies = z.object({
  model: z.string(),
  answers: z.record(z.string(), z.union([ChoiceReply, NoulReply])),
  usage: z.object({ input_tokens: z.number(), output_tokens: z.number() }).optional(),
});

const Answer = z.object({
  model: z.string(),
  answers: z.object({
    answer: z.object({
      type: z.literal("choice"),
      choice: z.string(),
      probabilities: z.record(z.string(), z.number()),
      confidence: z.number().min(0).max(1),
    }),
  }),
});

/** TYPESAFE_API_KEY, or null when it is unset. */
export function jevKey(env: Env = process.env): string | null {
  return env.TYPESAFE_API_KEY?.trim() || null;
}

/**
 * One request to TypeSafe, tried once more when it is busy, as JSON, with the
 * request id TypeSafe gives every answer (for its support, and the log).
 */
async function post(
  key: string,
  body: string,
  fetchImpl: typeof fetch,
  wait: (ms: number) => Promise<void>,
  timeoutMs: number,
): Promise<{ json: unknown; status: number; requestId: string | null }> {
  const send = () =>
    fetchImpl(ENDPOINT, {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body,
      signal: AbortSignal.timeout(timeoutMs),
    });

  let res: Response;
  try {
    res = await send();
    if (RETRY_STATUSES.has(res.status)) {
      await wait(RETRY_DELAY_MS);
      res = await send();
    }
  } catch (err) {
    throw new JevError(`JEV did not answer: ${err instanceof Error ? err.message : String(err)}`, null, null);
  }

  const requestId = res.headers.get("x-typesafe-request-id");
  if (!res.ok) throw new JevError(`JEV answered ${res.status}`, res.status, requestId);
  return { json: await res.json().catch(() => null), status: res.status, requestId };
}

const realWait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * JEV, when the key is set; otherwise null, and the caller uses its own rule.
 * `fetchImpl` and `wait` are for tests.
 */
export function jevJudge(
  env: Env = process.env,
  fetchImpl: typeof fetch = fetch,
  wait: (ms: number) => Promise<void> = realWait,
): Judge | null {
  const key = jevKey(env);
  if (!key) return null;
  return {
    async choose<K extends string>(state: string | Record<string, unknown>, question: ChoiceQuestion<K>) {
      const body = JSON.stringify({
        state,
        model: JEV_MODEL,
        questions: { answer: { type: "choice", instructions: question.instructions, criteria: question.criteria } },
      });
      const { json, status, requestId } = await post(key, body, fetchImpl, wait, TIMEOUT_MS);
      const parsed = Answer.safeParse(json);
      if (!parsed.success) throw new JevError("JEV's answer could not be read", status, requestId);

      const { choice, probabilities, confidence } = parsed.data.answers.answer;
      const options = Object.keys(question.criteria) as K[];
      if (!options.includes(choice as K)) throw new JevError(`JEV chose an option it was not offered: ${choice}`, status, requestId);
      const byOption = Object.fromEntries(options.map((o) => [o, probabilities[o] ?? 0])) as Record<K, number>;
      return { choice: choice as K, probabilities: byOption, confidence, model: parsed.data.model };
    },
  };
}

/** A yes-or-no statement: JEV answers the probability that it is true. */
export type NoulAsked = { type: "noul"; instructions: string; criteria?: { true: string; false: string } };
/** A pick among named options; an option's description may be left out (null) when its name says it all. */
export type ChoiceAsked = { type: "choice"; instructions: string; criteria: Record<string, string | null> };
export type Asked = NoulAsked | ChoiceAsked;

/** JEV's answer to one question of a request, under the question's own id. */
export type Reply =
  | { type: "noul"; noul: number }
  | { type: "choice"; choice: string; probabilities: Record<string, number>; confidence: number };

export type AskResult = {
  model: string;
  answers: Record<string, Reply>;
  requestId: string | null;
  /** The tokens TypeSafe counted, when it said (what a measurement reports as its cost). */
  usage?: { inputTokens: number; outputTokens: number };
};

/** Anything that can answer several questions about one state at once: JEV, or a stand-in in a test. */
export interface Asker {
  ask(state: string | Record<string, unknown>, questions: Record<string, Asked>): Promise<AskResult>;
}

/**
 * JEV for several questions about one state in one request, when the key is
 * set; otherwise null. Every question comes back answered with its own type,
 * a Choice with a probability for each option offered (0 when JEV left one
 * out), or the whole answer fails: a missing or stray answer is not a "no".
 * `timeoutMs` is longer for a caller nobody waits on.
 */
export function jevAsker(
  env: Env = process.env,
  fetchImpl: typeof fetch = fetch,
  wait: (ms: number) => Promise<void> = realWait,
  timeoutMs: number = TIMEOUT_MS,
): Asker | null {
  const key = jevKey(env);
  if (!key) return null;
  return {
    async ask(state, questions) {
      const body = JSON.stringify({ state, model: JEV_MODEL, questions });
      const { json, status, requestId } = await post(key, body, fetchImpl, wait, timeoutMs);
      const parsed = Replies.safeParse(json);
      if (!parsed.success) throw new JevError("JEV's answer could not be read", status, requestId);

      const answers: Record<string, Reply> = {};
      for (const [id, question] of Object.entries(questions)) {
        const reply = parsed.data.answers[id];
        if (!reply || reply.type !== question.type) throw new JevError(`JEV did not answer question ${id}`, status, requestId);
        if (reply.type === "noul") {
          answers[id] = { type: "noul", noul: reply.noul };
          continue;
        }
        const options = Object.keys((question as ChoiceAsked).criteria);
        if (!options.includes(reply.choice)) {
          throw new JevError(`JEV chose an option it was not offered: ${id} ${reply.choice}`, status, requestId);
        }
        answers[id] = {
          type: "choice",
          choice: reply.choice,
          probabilities: Object.fromEntries(options.map((o) => [o, reply.probabilities[o] ?? 0])),
          confidence: reply.confidence,
        };
      }
      const usage = parsed.data.usage && { inputTokens: parsed.data.usage.input_tokens, outputTokens: parsed.data.usage.output_tokens };
      return { model: parsed.data.model, answers, requestId, ...(usage ? { usage } : {}) };
    },
  };
}
