/**
 * The JEV connection (docs/build-plan.md, section 4.2): one adapter to
 * TypeSafe's System One API, so every part of Rahat that asks JEV a question
 * asks it the same way and a test can put a stand-in in its place.
 *
 * JEV does not write text. It reads a "state" (the text, or an object of named
 * fields) and answers a typed question; Rahat asks only Choice questions: a
 * fixed list of options, each with a description, and the answer is the most
 * likely option, every option's probability and a confidence between 0 and 1
 * that says how concentrated the probabilities are, not whether the answer is
 * right (TypeSafe's API reference and "Confidence", read through Context7 on
 * 29 October 2026). Each caller sets its own confidence floor from its own
 * labelled examples, and keeps its permission checks in code.
 *
 * The first caller is a notice's urgency, decided once when it is sent
 * (decision 6a, lib/notices/level.ts). Requests' standing answers and habits'
 * trial use it later.
 *
 * Plain fetch, no SDK: one endpoint, one question type, and no new package to
 * keep up to date. The key is read on the server only; without one there is no
 * judge and the caller falls back to its own rule.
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
 * JEV, when the key is set; otherwise null, and the caller uses its own rule.
 * `fetchImpl` and `wait` are for tests.
 */
export function jevJudge(
  env: Env = process.env,
  fetchImpl: typeof fetch = fetch,
  wait: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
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
      const ask = () =>
        fetchImpl(ENDPOINT, {
          method: "POST",
          headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
          body,
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });

      let res: Response;
      try {
        res = await ask();
        if (RETRY_STATUSES.has(res.status)) {
          await wait(RETRY_DELAY_MS);
          res = await ask();
        }
      } catch (err) {
        throw new JevError(`JEV did not answer: ${err instanceof Error ? err.message : String(err)}`, null, null);
      }

      const requestId = res.headers.get("x-typesafe-request-id");
      if (!res.ok) throw new JevError(`JEV answered ${res.status}`, res.status, requestId);
      const parsed = Answer.safeParse(await res.json().catch(() => null));
      if (!parsed.success) throw new JevError("JEV's answer could not be read", res.status, requestId);

      const { choice, probabilities, confidence } = parsed.data.answers.answer;
      const options = Object.keys(question.criteria) as K[];
      if (!options.includes(choice as K)) throw new JevError(`JEV chose an option it was not offered: ${choice}`, res.status, requestId);
      const byOption = Object.fromEntries(options.map((o) => [o, probabilities[o] ?? 0])) as Record<K, number>;
      return { choice: choice as K, probabilities: byOption, confidence, model: parsed.data.model };
    },
  };
}
