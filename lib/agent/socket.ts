/**
 * Rahat's socket: the one door every question to Rahat goes through (the
 * agent plan, "The loop"). It starts or continues the person's chat, records
 * the run, opens with the school's briefing and the person's line, runs the
 * loop, streams the words back, keeps every step, and ends the run with its
 * cost. Nothing durable stays with the model's vendor: the chat is kept in
 * Rahat's own format and replayed on the next question.
 *
 * The model is picked once, from the chat's first message, and kept for the
 * whole chat (the owner's answer 5). Until the router (pull request 3) it is
 * RAHAT_BAR_MODEL at RAHAT_BAR_EFFORT.
 *
 * When no model answers, the person reads "Rahat can't answer right now.
 * Everything else works." (the agent plan); at the step stop, "This took
 * longer than it should, so Rahat stopped. Try asking in smaller steps." (the
 * owner's answer S). Either way the run is recorded with its reason.
 *
 * Its records and the briefing are handed in (ask.ts wires the real ones),
 * so its tests run on a stand-in model and records kept in memory.
 */

import type { ModelMessage, SystemModelMessage } from "ai";
import { RAHAT_BAR_EFFORT, RAHAT_BAR_MODEL } from "@/lib/ai-models";
import { todayInIndia } from "@/lib/attendance/register";
import type { Adapter, Provider } from "./adapters";
import type { Briefing } from "./briefing";
import { costUsd, isPriced, NO_USAGE } from "./cost";
import { runLoop, type LoopStep, type RunOutcome } from "./loop";
import type { Owner, RunRecords, StoredMessage, StoredStep } from "./records";
import type { AnyRahatTool } from "./tools";

export const CANT_ANSWER = "Rahat can't answer right now. Everything else works.";
export const STOPPED = "This took longer than it should, so Rahat stopped. Try asking in smaller steps.";

/** The longest question a person can type (`rahat_messages`, a person's body). */
export const MAX_WORDS = 4000;

/** A tool's output is cut to this many characters when kept for the replay. */
export const KEPT_OUTPUT = 4000;

/** The person asking, as the server established them from their sign-in. */
export type Asker = Owner & {
  /** The member of staff's row in this school, for their line in the briefing. */
  staffId: string;
};

export type AskInput = {
  asker: Asker;
  words: string;
  /** The chat to continue; a new chat when empty. */
  chatId?: string | null;
  /** The page the person asked from. */
  place?: string | null;
  /** The browser's own key for this question, so a retried request starts one run, not two. */
  requestKey: string;
  tools?: readonly AnyRahatTool[];
  signal?: AbortSignal;
};

export type SocketEvent =
  | { type: "refused"; reason: "empty" | "too_long" | "no_chat" | "duplicate" }
  | { type: "start"; chatId: string; runId: string }
  | { type: "text"; text: string }
  /** `notice` is the line Rahat shows in place of, or after, its words; null when it answered. */
  | { type: "end"; outcome: RunOutcome; notice: string | null };

export type SocketDeps = {
  records: RunRecords;
  briefing: (asker: Asker, today: string) => Promise<Briefing>;
  adapterFor: (provider: Provider) => Adapter;
  now?: () => Date;
};

/** A chat's title, from its first question: one line of at most 120 characters. */
export function titleFrom(words: string): string {
  const line = words.replace(/\s+/g, " ").trim();
  if (line.length <= 120) return line;
  const cut = line.slice(0, 119);
  const space = cut.lastIndexOf(" ");
  return `${(space > 60 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/** A tool's output as the replay keeps it: whole when short, its start when long. */
export function keptOutput(output: unknown): unknown {
  let text: string;
  try {
    text = JSON.stringify(output) ?? "null";
  } catch {
    return { cut: true, start: "" };
  }
  return text.length <= KEPT_OUTPUT ? JSON.parse(text) : { cut: true, start: text.slice(0, KEPT_OUTPUT) };
}

/**
 * The chat so far as the model reads it. A Rahat message's steps are
 * replayed as the tool calls and results they were, when every tool they
 * used is still on offer; otherwise only Rahat's words are, because a model
 * refuses a call to a tool it was not given.
 */
export function replay(history: readonly StoredMessage[], toolNames: ReadonlySet<string>): ModelMessage[] {
  const out: ModelMessage[] = [];
  for (const m of history) {
    if (m.author === "person") {
      out.push({ role: "user", content: m.body });
      continue;
    }
    const steps = m.parts.filter((p) => p.type === "step");
    if (steps.length > 0 && steps.every((s) => toolNames.has(s.tool))) {
      out.push({
        role: "assistant",
        content: steps.map((s) => ({ type: "tool-call" as const, toolCallId: s.callId, toolName: s.tool, input: s.input })),
      });
      out.push({
        role: "tool",
        content: steps.map((s) => ({
          type: "tool-result" as const,
          toolCallId: s.callId,
          toolName: s.tool,
          output: { type: "json" as const, value: (s.output ?? null) as never },
        })),
      });
    }
    if (m.body.length > 0) out.push({ role: "assistant", content: m.body });
  }
  return out;
}

const PROVIDER: Provider = "anthropic";

export async function* ask(input: AskInput, deps: SocketDeps): AsyncGenerator<SocketEvent> {
  const now = deps.now ?? (() => new Date());
  const { records } = deps;
  const owner: Owner = { userId: input.asker.userId, schoolId: input.asker.schoolId, side: input.asker.side };
  const words = input.words.trim();
  if (words.length === 0) {
    yield { type: "refused", reason: "empty" };
    return;
  }
  if (words.length > MAX_WORDS) {
    yield { type: "refused", reason: "too_long" };
    return;
  }

  // The chat: the person's own one to continue, or a new one named from
  // this question. Its model is kept for the whole chat.
  let chatId: string;
  let model: string;
  let fresh = false;
  if (input.chatId) {
    const chat = await records.findChat(owner, input.chatId);
    if (!chat) {
      yield { type: "refused", reason: "no_chat" };
      return;
    }
    chatId = chat.id;
    model = chat.model ?? RAHAT_BAR_MODEL;
    if (!chat.model) await records.setChatModel(chatId, model);
  } else {
    model = RAHAT_BAR_MODEL;
    chatId = await records.startChat(owner, { title: titleFrom(words), model, place: input.place ?? null, at: now() });
    fresh = true;
  }
  if (!isPriced(model)) throw new Error(`the Rahat bar has no price for ${model}`);
  const effort = RAHAT_BAR_EFFORT;

  const history = fresh ? [] : await records.history(chatId);
  const startedAt = now();
  const runId = await records.startRun({
    owner,
    chatId,
    routedBy: fresh ? "fixed" : "chat",
    provider: PROVIDER,
    model,
    effort,
    requestKey: input.requestKey,
    startedAt,
  });
  if (runId === "duplicate") {
    if (fresh) await records.removeChat(chatId);
    yield { type: "refused", reason: "duplicate" };
    return;
  }

  // From here the run is on record, so it is always ended, whatever
  // happens: a fault, no model answering, or the person leaving the page
  // (the stream is dropped and this generator is closed early).
  const tools = input.tools ?? [];
  let outcome: RunOutcome = "failed";
  let reason: string | null = "loop_error";
  let text = "";
  let steps: LoopStep[] = [];
  let usage = NO_USAGE;
  let firstTextAt: Date | null = null;
  let left = true;
  let notice: string | null = null;

  try {
    try {
      await records.addMessage(owner, { chatId, runId, author: "person", body: words, parts: [], at: startedAt });
      yield { type: "start", chatId, runId };
      const adapter = deps.adapterFor(PROVIDER);
      let briefing: Briefing;
      try {
        briefing = await deps.briefing(input.asker, todayInIndia(startedAt));
      } catch (error) {
        reason = "briefing";
        throw error;
      }
      // The cached opening (Rahat's rules and the school), then the person's
      // line; the latest question carries the second cache mark, so each
      // later step of this run re-reads the chat so far from the cache.
      const instructions: SystemModelMessage[] = [
        { role: "system", content: briefing.cached, providerOptions: adapter.cacheMark },
        { role: "system", content: briefing.person },
      ];
      const messages: ModelMessage[] = [
        ...replay(history, new Set(tools.map((t) => t.name))),
        { role: "user", content: words, providerOptions: adapter.cacheMark },
      ];
      for await (const event of runLoop({
        model: adapter.model(model),
        providerOptions: adapter.effort(effort),
        instructions,
        messages,
        tools,
        abortSignal: input.signal,
        onStep: (step) =>
          records.addStep({ owner, runId, n: step.n, tool: step.tool, does: step.does, input: step.input, result: step.line, doneAt: now() }),
      })) {
        if (event.type === "text") {
          firstTextAt ??= now();
          yield event;
        } else {
          ({ outcome, reason, text, steps, usage } = event);
        }
      }
    } catch {
      outcome = "failed";
    }
    left = false;
  } finally {
    if (left) {
      outcome = "cancelled";
      reason = "left";
    }
    // What the person reads: Rahat's words; the stop line after them; or,
    // when no words came, the line that says Rahat cannot answer.
    const silent = text.trim().length === 0;
    notice = outcome === "stopped" ? STOPPED : outcome === "unavailable" || outcome === "failed" || (outcome === "done" && silent) ? CANT_ANSWER : null;
    const body = notice === null ? text : outcome === "stopped" && !silent ? `${text.trimEnd()}\n\n${STOPPED}` : notice;
    const parts: StoredStep[] = steps.map((s) => ({ type: "step", callId: s.callId, tool: s.tool, input: s.input, output: keptOutput(s.output) }));
    const endedAt = now();
    await records.addMessage(owner, { chatId, runId, author: "rahat", body: body.slice(0, 20000), parts, at: endedAt });
    await records.endRun(runId, { outcome, reason, stepCount: steps.length, usage, costUsd: costUsd(model, usage), firstTextAt, endedAt });
    await records.touchChat(chatId, endedAt);
  }
  yield { type: "end", outcome, notice };
}
