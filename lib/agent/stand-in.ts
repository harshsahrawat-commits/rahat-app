/**
 * A stand-in model for the loop's and the socket's tests (docs/rahat-bar.md,
 * section 3: "Tests run on stand-in models"): it plays a script, one turn
 * per model call, through the AI SDK's own MockLanguageModelV4 (`ai/test`,
 * read through Context7 on 4 November 2026), so no test calls a real model
 * or spends a cent. The last turn repeats, which is how a test plants a
 * model that never stops calling tools. Beside it, a stand-in router, so no
 * test asks JEV either.
 *
 * Imported only by tests.
 */

import { APICallError, simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { RAHAT_BAR_MODEL } from "@/lib/ai-models";
import type { RouteKind, Router } from "./router";

export type StandInUsage = { input?: number; output?: number; cacheRead?: number; cacheWrite?: number };

export type StandInTurn =
  /** Words, said in a few pieces. */
  | { text: string; usage?: StandInUsage }
  /** Tool calls, after some words or none, and after a progress note or none (Claude's, between lookups). */
  | { calls: { name: string; input: Record<string, unknown> }[]; text?: string; note?: string; usage?: StandInUsage }
  /** The model's service failing, as Anthropic's overloaded answer does. */
  | { down: true }
  /** Words, then the answer breaking off, as a stream does when the service fails partway. */
  | { breaksOff: string };

/** A part of a model's stream, as the SDK's model specification types it. */
type Stream = Awaited<ReturnType<MockLanguageModelV4["doStream"]>>["stream"];
type Part = Stream extends ReadableStream<infer P> ? P : never;

function usage(u: StandInUsage = {}) {
  const input = u.input ?? 1000;
  const cacheRead = u.cacheRead ?? 0;
  const cacheWrite = u.cacheWrite ?? 0;
  return {
    inputTokens: { total: input + cacheRead + cacheWrite, noCache: input, cacheRead, cacheWrite },
    outputTokens: { total: u.output ?? 100, text: u.output ?? 100, reasoning: 0 },
  };
}

function words(text: string, id: string): Part[] {
  const pieces = text.match(/.{1,12}/gs) ?? [];
  return [{ type: "text-start", id }, ...pieces.map((delta) => ({ type: "text-delta", id, delta })), { type: "text-end", id }] as Part[];
}

export function standInModel(turns: readonly StandInTurn[], modelId: string = RAHAT_BAR_MODEL): MockLanguageModelV4 {
  let call = 0;
  return new MockLanguageModelV4({
    provider: "anthropic.messages",
    modelId,
    doStream: async () => {
      const turn = turns[Math.min(call, turns.length - 1)];
      const n = call;
      call += 1;
      if ("down" in turn) {
        throw new APICallError({
          message: "Overloaded",
          url: "https://api.anthropic.com/v1/messages",
          requestBodyValues: {},
          statusCode: 529,
          isRetryable: false,
        });
      }
      const chunks: Part[] = [{ type: "stream-start", warnings: [] } as Part];
      if ("breaksOff" in turn) {
        chunks.push(...words(turn.breaksOff, `t${n}`).slice(0, -1));
        chunks.push({ type: "error", error: { type: "overloaded_error", message: "Overloaded" } } as Part);
      } else if ("calls" in turn) {
        // The thinking comes back empty and the note with its words, as `display: "updates"` sends them.
        chunks.push({ type: "reasoning-start", id: `r${n}` } as Part, { type: "reasoning-end", id: `r${n}` } as Part);
        if (turn.note) {
          const pieces = turn.note.match(/.{1,12}/gs) ?? [];
          chunks.push({ type: "reasoning-start", id: `n${n}` } as Part, ...pieces.map((delta) => ({ type: "reasoning-delta", id: `n${n}`, delta }) as Part), { type: "reasoning-end", id: `n${n}` } as Part);
        }
        if (turn.text) chunks.push(...words(turn.text, `t${n}`));
        turn.calls.forEach((c, i) =>
          chunks.push({ type: "tool-call", toolCallId: `call-${n}-${i}`, toolName: c.name, input: JSON.stringify(c.input) } as Part),
        );
        chunks.push({ type: "finish", finishReason: { unified: "tool-calls", raw: "tool_use" }, usage: usage(turn.usage) } as Part);
      } else {
        chunks.push(...words(turn.text, `t${n}`));
        chunks.push({ type: "finish", finishReason: { unified: "stop", raw: "end_turn" }, usage: usage(turn.usage) } as Part);
      }
      return { stream: simulateReadableStream<Part>({ chunks, initialDelayInMs: null, chunkDelayInMs: null }) };
    },
  });
}

/**
 * A stand-in router: it reads every question as the kind a test names (or
 * as a function of the words), null standing for JEV not answering. It
 * keeps what it was asked, so a test can check what JEV would have read.
 */
export function standInRouter(read: RouteKind | null | ((words: string, earlier: string | null) => RouteKind | null)) {
  const asked: { words: string; earlier: string | null }[] = [];
  const router: Router = {
    async read(words, earlier) {
      asked.push({ words, earlier });
      return typeof read === "function" ? read(words, earlier) : read;
    },
  };
  return { router, asked };
}
