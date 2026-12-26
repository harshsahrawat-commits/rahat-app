/**
 * Rahat's loop: the thin part that asks a model, hands its tool calls to
 * Rahat's tools, gives the results back and repeats until the model answers
 * (docs/rahat-bar.md, section 3; docs/ai-execution-rules.md: "it starts or
 * resumes a run, sends a message, hands tool calls to Rahat and returns
 * their results, streams text, ends, and reports cost").
 *
 * It runs on Vercel's AI SDK (`ai`, pinned in package.json and upgraded only
 * overnight, the owner's backbone decision of 16 October 2026), read through
 * Context7 and the installed types on 4 November 2026: streamText with a
 * stop condition, its `stream` of parts, and per-step usage on each
 * "finish-step" part. It knows nothing of chats, schools or records: the
 * socket (socket.ts) does that, and hands it a model, the opening, the
 * messages and the tools.
 *
 * While Rahat reads, the person sees what it is doing (the owner, 6
 * November 2026, with both ways tried before the pick): the loop says which
 * tool the model has called, with its input, as the call starts, so the
 * socket can show Rahat's own line for it (doing.ts); and it hands on each
 * progress note Claude writes between lookups once the note is whole (the
 * reasoning parts that come back with text, adapters/anthropic.ts).
 *
 * Rahat speaks only once it has read (#664): the words the model writes
 * before its first tool call wait, and that call drops them. They were
 * written before any record was read, so they can only be a plan or a date
 * worked out aloud on a line of its own ("Thursday is 12 November 2026.
 * I'll propose cancelling that day."), which Rahat's rules forbid and Sonnet
 * 5.5 still wrote in 5 of the wording set's 13 answers on 9 November 2026.
 * An answer that needs no tool goes out when its step ends, or as soon as
 * its words pass OPENING_HOLD characters, and streams from there.
 *
 * The step stop (the owner's answer S): at about 25 steps a question, which
 * only a fault reaches, Rahat stops and says so. A step here is one tool
 * call, the unit "What Rahat did for you" counts; a tool call past the stop
 * is not run, so a run never records more steps than the stop.
 */

import { streamText, type LanguageModel, type ModelMessage, type SystemModelMessage, type ToolSet } from "ai";
import type { ProviderOptions } from "./adapters";
import { addUsage, NO_USAGE, usageOf, type RunUsage } from "./cost";
import type { AnyRahatTool, CardProposal, PageLink, SaidMessage, ToolKind } from "./tools";

/** About 25 steps a question (the owner's answer S, 4 November 2026). */
export const STEP_STOP = 25;

/**
 * How many characters of words written before any tool call are held back
 * before they are taken for the answer. The plans and dates the model wrote
 * aloud before reading ran to about 115 characters on 9 November 2026; past
 * this, the words are an answer that needs no tool, and holding them longer
 * would only delay what the person sees.
 */
export const OPENING_HOLD = 200;

/** Room for each model call's thinking and its words; Sonnet 5.5 always thinks before it answers. */
export const MAX_OUTPUT_TOKENS = 16_000;

export type RunOutcome = "done" | "stopped" | "unavailable" | "failed" | "cancelled";

/** One tool call, as the socket records it in `rahat_steps` and replays it next question. */
export type LoopStep = {
  n: number;
  callId: string;
  tool: string;
  does: ToolKind;
  input: Record<string, unknown>;
  output: unknown;
  line: string;
  ok: boolean;
  /** The card the step proposed, which the socket keeps before the model reads the result. */
  card?: CardProposal;
  /** Buttons to the person's own pages the step's read made, shown under the answer. */
  links?: PageLink[];
};

export type LoopEvent =
  | { type: "text"; text: string }
  /** The model has asked for a tool, which runs now: the socket shows Rahat's line for it (doing.ts). */
  | { type: "call"; tool: string; input: Record<string, unknown> }
  /** One of Claude's progress notes between lookups, whole, once it is written (adapters/anthropic.ts). */
  | { type: "note"; text: string }
  | { type: "end"; outcome: RunOutcome; reason: string | null; text: string; steps: LoopStep[]; usage: RunUsage; modelSteps: number };

export type LoopInput = {
  model: LanguageModel;
  providerOptions?: ProviderOptions;
  /** The opening, cached part first (briefing.ts). */
  instructions: SystemModelMessage[];
  messages: ModelMessage[];
  tools: readonly AnyRahatTool[];
  /** Written before the model is handed the result, so a step is on record before Rahat goes on. */
  onStep: (step: LoopStep) => Promise<void>;
  abortSignal?: AbortSignal;
  stepStop?: number;
  maxOutputTokens?: number;
  /** Retries of a failed model call before Rahat gives up; the SDK's default is 2. */
  maxRetries?: number;
  /** What the person has said in this chat, handed to each tool (shape.ts, ToolTurn). */
  heard?: string;
  /** This question's words when the person typed every one, handed to each tool with `heard` (ToolTurn.typed, #1550). */
  typed?: string | null;
  /** Each of the person's messages in this chat and whether they typed it (ToolTurn.said, the review of #1636). */
  said?: readonly SaidMessage[];
  /** Rahat's last message, which the person's words may answer (ToolTurn.rahatAsked). */
  rahatAsked?: string | null;
};

/** A short line for a tool's result that failed, never the error's own words; the race counts a step that ends with it (race-run.ts). */
export const FAILED_LINE = "This step could not be done.";

/**
 * What a progress note says in place of work a response stopped before
 * finishing (the claude-api skill, read on 6 November 2026): never shown as
 * a note, since it says nothing of what Rahat is doing.
 */
const INTERRUPTED_NOTE = "This part of the response was interrupted before it finished.";

function asObject(input: unknown): Record<string, unknown> {
  return input !== null && typeof input === "object" && !Array.isArray(input) ? (input as Record<string, unknown>) : { value: input };
}

/**
 * Whether an error means the model's service did not answer (it is down,
 * overloaded, refused the key, or the network failed), as opposed to a fault
 * in Rahat. The AI SDK raises a provider's answer as an APICallError, and
 * one that failed after its retries as a RetryError around it.
 */
export function isUnavailable(error: unknown): boolean {
  const name = (e: unknown) => (e && typeof e === "object" && "name" in e ? String((e as { name: unknown }).name) : "");
  const n = name(error);
  if (n === "AI_APICallError" || n === "AI_RetryError" || n === "AI_LoadAPIKeyError") return true;
  if (error instanceof TypeError && /fetch/i.test(error.message)) return true;
  const cause = error && typeof error === "object" && "cause" in error ? (error as { cause: unknown }).cause : undefined;
  return cause !== undefined && cause !== error && isUnavailable(cause);
}

/** An error's kind and status, for the log: never its message, which may quote the request. */
export function errorKind(error: unknown): string {
  if (!error || typeof error !== "object") return typeof error;
  const e = error as { name?: unknown; statusCode?: unknown };
  return [typeof e.name === "string" ? e.name : "Error", typeof e.statusCode === "number" ? e.statusCode : null].filter((x) => x !== null).join(" ");
}

export async function* runLoop(input: LoopInput): AsyncGenerator<LoopEvent> {
  const stepStop = input.stepStop ?? STEP_STOP;
  const steps: LoopStep[] = [];
  let calls = 0;
  let stopped = false;
  let unrecorded = false;

  // Each Rahat tool as the SDK's tool: the call is counted against the stop,
  // run, and recorded through onStep before the model sees its result.
  const tools: ToolSet = {};
  for (const tool of input.tools) {
    tools[tool.name] = {
      description: tool.description,
      inputSchema: tool.input,
      execute: async (args: unknown, options: { toolCallId: string; abortSignal?: AbortSignal }) => {
        if (calls >= stepStop) {
          stopped = true;
          return { stopped: "Rahat has reached its step stop for this question." };
        }
        calls += 1;
        const n = calls;
        let step: LoopStep;
        try {
          const done = await tool.run(args, options.abortSignal, input.heard === undefined
              ? undefined
              : { heard: input.heard, ...(input.typed ? { typed: input.typed } : {}), ...(input.said ? { said: input.said } : {}), ...(input.rahatAsked ? { rahatAsked: input.rahatAsked } : {}) });
          step = { n, callId: options.toolCallId, tool: tool.name, does: tool.does, input: asObject(args), output: done.output, line: done.line, ok: true };
          if (done.card) step.card = done.card;
          if (done.links && done.links.length > 0) step.links = done.links;
        } catch {
          step = { n, callId: options.toolCallId, tool: tool.name, does: tool.does, input: asObject(args), output: { failed: FAILED_LINE }, line: FAILED_LINE, ok: false };
        }
        steps.push(step);
        try {
          await input.onStep(step);
        } catch {
          // A step Rahat could not put on record ends the run: Rahat never
          // goes on from a step it cannot show the person afterwards.
          unrecorded = true;
          stopped = true;
        }
        if (calls >= stepStop) stopped = true;
        return step.output;
      },
    } as ToolSet[string];
  }

  let usage = NO_USAGE;
  let modelSteps = 0;
  let text = "";
  let failure: { outcome: RunOutcome; reason: string } | null = null;
  let finishReason: string | null = null;
  // Whether a model call has ended since the last words: the model may
  // write before a tool call and again after it, and the two are separate
  // paragraphs, never one run-on line ("to the end of November.I can't see").
  let afterStep = false;
  // The words written before the first tool call, held back: that call drops
  // them (written before any record was read), and an answer with no tool
  // call lets them through. Null once nothing is held any longer.
  let opening: string | null = "";
  const say = (words: string): string => {
    const gap = !afterStep || text.length === 0 || text.endsWith("\n\n") ? "" : text.endsWith("\n") ? "\n" : "\n\n";
    afterStep = false;
    text += gap + words;
    return gap + words;
  };
  // Each thinking block's text so far, by its id. Only the notes between
  // lookups come back with text; the thinking itself comes back empty.
  const notes = new Map<string, string>();

  try {
    const result = streamText({
      model: input.model,
      instructions: input.instructions,
      messages: input.messages,
      // The socket puts an effort note before each question (a system
      // message the SDK refuses inside the messages unless told), and only
      // the socket writes system messages: the person's words are always the
      // user's.
      allowSystemInMessages: true,
      tools,
      providerOptions: input.providerOptions,
      maxOutputTokens: input.maxOutputTokens ?? MAX_OUTPUT_TOKENS,
      maxRetries: input.maxRetries,
      abortSignal: input.abortSignal,
      stopWhen: () => stopped,
      // The SDK would print the whole error, and a vendor's error carries
      // the request, the school's briefing included; the log gets its kind.
      onError: ({ error }) => console.error("rahat loop:", errorKind(error)),
    });
    for await (const part of result.stream) {
      if (part.type === "text-delta") {
        if (part.text.length === 0) continue;
        if (opening === null) {
          yield { type: "text", text: say(part.text) };
          continue;
        }
        opening += part.text;
        if (opening.length <= OPENING_HOLD) continue;
        const held = opening;
        opening = null;
        yield { type: "text", text: say(held) };
      } else if (part.type === "tool-call") {
        // Words written before Rahat has read anything are never the answer.
        opening = null;
        if (!part.providerExecuted && part.toolName in tools) yield { type: "call", tool: part.toolName, input: asObject(part.input) };
      } else if (part.type === "reasoning-delta") {
        notes.set(part.id, (notes.get(part.id) ?? "") + part.text);
      } else if (part.type === "reasoning-end") {
        const note = (notes.get(part.id) ?? "").trim();
        notes.delete(part.id);
        if (note.length > 0 && note !== INTERRUPTED_NOTE) yield { type: "note", text: note };
      } else if (part.type === "finish-step") {
        // A model call that ended with no tool call: its words are the
        // answer, unless it broke off, and then nothing of it was shown.
        if (opening !== null) {
          const held = opening;
          opening = null;
          if (held.length > 0 && failure === null) yield { type: "text", text: say(held) };
        }
        afterStep = true;
        modelSteps += 1;
        usage = addUsage(usage, usageOf(part.usage));
      } else if (part.type === "finish") {
        finishReason = part.finishReason;
      } else if (part.type === "abort") {
        failure = { outcome: "cancelled", reason: "cancelled" };
      } else if (part.type === "error") {
        failure = isUnavailable(part.error) ? { outcome: "unavailable", reason: "model_unavailable" } : { outcome: "failed", reason: "model_error" };
      }
    }
  } catch (error) {
    if (input.abortSignal?.aborted) failure = { outcome: "cancelled", reason: "cancelled" };
    else if (failure === null) {
      failure = isUnavailable(error) ? { outcome: "unavailable", reason: "model_unavailable" } : { outcome: "failed", reason: "loop_error" };
    }
  }

  const end = { type: "end" as const, text, steps, usage, modelSteps };
  if (unrecorded) {
    yield { ...end, outcome: "failed", reason: "step_not_recorded" };
  } else if (failure) {
    yield { ...end, ...failure };
  } else if (stopped && finishReason === "tool-calls") {
    yield { ...end, outcome: "stopped", reason: "step_stop" };
  } else if (finishReason === "length") {
    yield { ...end, outcome: "done", reason: "output_limit" };
  } else if (finishReason === "content-filter") {
    yield { ...end, outcome: "done", reason: "refused" };
  } else {
    yield { ...end, outcome: "done", reason: null };
  }
}
