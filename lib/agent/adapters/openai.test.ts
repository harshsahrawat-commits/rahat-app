import { createOpenAI } from "@ai-sdk/openai";
import type { ModelMessage, SystemModelMessage } from "ai";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { CACHE_PRICES, MODEL_PRICES, RAHAT_BAR_BACKUP_CANDIDATES, RAHAT_BAR_BACKUP_MODEL } from "@/lib/ai-models";
import { costUsd, isPriced } from "../cost";
import { runLoop, type LoopEvent } from "../loop";
import { replay } from "../socket";
import type { AnyRahatTool } from "../tools";
import { adapterFor } from "./index";
import { openaiAdapter, openaiModel } from "./openai";

/**
 * What OpenAI would be sent, through the real provider: its fetch is
 * replaced by one that keeps each request and answers with a short stream of
 * the Responses API's own events, so nothing leaves the machine and nothing
 * is spent. It checks that nothing is kept at OpenAI, that each question's
 * effort reaches it as a configuration_update before the question (the run's
 * own effort never set), that the cached opening carries a cache breakpoint,
 * that a tool call is run by Rahat and handed back with the model's
 * encrypted reasoning, and that a chat's earlier steps replay as the calls
 * they were.
 */

type Event = Record<string, unknown> & { type: string };

const created: Event = { type: "response.created", response: { id: "resp_1", created_at: 1793900000, model: RAHAT_BAR_BACKUP_MODEL } };
const completed = (usage: Record<string, unknown>): Event => ({ type: "response.completed", response: { usage } });

/** Reasoning, then a call to the register tool. */
const CALLS_A_TOOL: Event[] = [
  created,
  { type: "response.output_item.added", output_index: 0, item: { type: "reasoning", id: "rs_1", encrypted_content: null } },
  { type: "response.output_item.done", output_index: 0, item: { type: "reasoning", id: "rs_1", encrypted_content: "sealed-thinking" } },
  { type: "response.output_item.added", output_index: 1, item: { type: "function_call", id: "fc_1", call_id: "call_1", name: "section_register", arguments: "" } },
  { type: "response.function_call_arguments.delta", item_id: "fc_1", output_index: 1, delta: '{"section":"4-A"}' },
  { type: "response.function_call_arguments.done", item_id: "fc_1", output_index: 1, arguments: '{"section":"4-A"}' },
  {
    type: "response.output_item.done",
    output_index: 1,
    item: { type: "function_call", id: "fc_1", call_id: "call_1", name: "section_register", arguments: '{"section":"4-A"}', status: "completed" },
  },
  completed({ input_tokens: 1200, input_tokens_details: { cached_tokens: 0, cache_write_tokens: 1100 }, output_tokens: 40, output_tokens_details: { reasoning_tokens: 30 } }),
];

/** The answer, in words. */
const ANSWERS: Event[] = [
  created,
  { type: "response.output_item.added", output_index: 0, item: { type: "message", id: "msg_1" } },
  { type: "response.output_text.delta", item_id: "msg_1", output_index: 0, delta: "Aarav is here today." },
  { type: "response.output_item.done", output_index: 0, item: { type: "message", id: "msg_1" } },
  completed({ input_tokens: 1300, input_tokens_details: { cached_tokens: 1100, cache_write_tokens: 150 }, output_tokens: 8, output_tokens_details: { reasoning_tokens: 0 } }),
];

function vendor(replies: Event[][]) {
  const sent: Record<string, unknown>[] = [];
  const fetchImpl = (async (_url: string | URL | Request, init?: RequestInit) => {
    sent.push(JSON.parse(String(init?.body)));
    const events = replies[Math.min(sent.length - 1, replies.length - 1)];
    const stream = events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join("");
    return new Response(stream, { status: 200, headers: { "content-type": "text/event-stream" } });
  }) as typeof fetch;
  const provider = createOpenAI({ apiKey: "not-a-real-key", fetch: fetchImpl });
  return { sent, model: (id: string) => openaiModel(id, (m) => provider.responses(m)) };
}

const REGISTER: AnyRahatTool = {
  name: "section_register",
  does: "read",
  description: "Today's register for a Section.",
  input: z.object({ section: z.string().min(1).max(20) }),
  run: async () => ({ output: { present: ["Aarav Sharma"], absent: [] }, line: "4-A: 1 present." }),
};

const INSTRUCTIONS: SystemModelMessage[] = [
  { role: "system", content: "RULES AND SCHOOL", providerOptions: openaiAdapter.cacheMark },
  { role: "system", content: "You are answering Ritu Sharma, Teacher." },
];

async function play(model: ReturnType<typeof openaiModel>, messages: ModelMessage[]) {
  const events: LoopEvent[] = [];
  for await (const e of runLoop({ model, instructions: INSTRUCTIONS, messages, tools: [REGISTER], onStep: async () => {} })) events.push(e);
  return events.at(-1) as Extract<LoopEvent, { type: "end" }>;
}

describe("OpenAI's adapter, through the real provider", () => {
  it("keeps nothing at OpenAI, sends the effort as a note, marks the opening for the cache, and runs a tool call", async () => {
    const { sent, model } = vendor([CALLS_A_TOOL, ANSWERS]);
    const end = await play(model(RAHAT_BAR_BACKUP_MODEL), [openaiAdapter.effortNote!("low"), { role: "user", content: "Is Aarav here today?", providerOptions: openaiAdapter.cacheMark }]);

    expect(end).toMatchObject({ outcome: "done", reason: null, text: "Aarav is here today.", modelSteps: 2 });
    expect(end.steps).toMatchObject([{ n: 1, callId: "call_1", tool: "section_register", input: { section: "4-A" }, ok: true }]);

    const [first, second] = sent;
    expect(first.model).toBe(RAHAT_BAR_BACKUP_MODEL);
    expect(first.store).toBe(false);
    expect(first.include).toEqual(["reasoning.encrypted_content"]);
    // The run's own effort is never set: the note before the question sets it, and keeps the cache.
    expect((first.reasoning as Record<string, unknown> | undefined)?.effort).toBeUndefined();
    expect(first.input).toEqual([
      { role: "developer", content: [{ type: "input_text", text: "RULES AND SCHOOL", prompt_cache_breakpoint: { mode: "explicit" } }] },
      { role: "developer", content: "You are answering Ritu Sharma, Teacher." },
      { type: "configuration_update", reasoning: { effort: "low" } },
      { role: "user", content: [{ type: "input_text", text: "Is Aarav here today?" }] },
    ]);
    expect(first.tools).toEqual([expect.objectContaining({ type: "function", name: "section_register", strict: false })]);

    // The second call carries the first one's reasoning, sealed, and the tool's result.
    const input = second.input as Record<string, unknown>[];
    expect(input.slice(0, 4)).toEqual(first.input as Record<string, unknown>[]);
    expect(input.slice(4)).toEqual([
      expect.objectContaining({ type: "reasoning", encrypted_content: "sealed-thinking" }),
      expect.objectContaining({ type: "function_call", call_id: "call_1", name: "section_register", arguments: '{"section":"4-A"}' }),
      expect.objectContaining({ type: "function_call_output", call_id: "call_1" }),
    ]);
    expect(JSON.parse(String((input[6] as { output: string }).output))).toEqual({ present: ["Aarav Sharma"], absent: [] });
  });

  it("counts the cache's reads and writes apart from the input, at Terra's price", async () => {
    const { model } = vendor([CALLS_A_TOOL, ANSWERS]);
    const end = await play(model(RAHAT_BAR_BACKUP_MODEL), [openaiAdapter.effortNote!("medium"), { role: "user", content: "Is Aarav here today?" }]);
    expect(end.usage).toEqual({ input: 100 + 50, output: 48, cacheRead: 1100, cacheWrite: 1100 + 150 });
    // 150 in at US$1, 48 out at US$5, 1,100 read at US$0.05 and 1,250 written at US$1.25 a million: US$0.0020075.
    expect(costUsd(RAHAT_BAR_BACKUP_MODEL, end.usage)).toBe(0.002008);
  });

  it("replays a chat's earlier question behind its own effort, with its steps as the calls they were, Claude's included", async () => {
    const { sent, model } = vendor([ANSWERS]);
    const note = openaiAdapter.effortNote!.bind(openaiAdapter);
    const history = [
      { author: "person" as const, body: "Who is absent in 4-A?", parts: [], effort: "low" },
      {
        author: "rahat" as const,
        body: "Nobody is absent in 4-A today.",
        parts: [{ type: "step" as const, callId: "toolu_01", tool: "section_register", input: { section: "4-A" }, output: { present: ["Aarav Sharma"], absent: [] } }],
      },
    ];
    await play(model(RAHAT_BAR_BACKUP_MODEL), [...replay(history, new Set(["section_register"]), note), note("medium"), { role: "user", content: "And yesterday?" }]);

    expect((sent[0].input as Record<string, unknown>[]).slice(2)).toEqual([
      { type: "configuration_update", reasoning: { effort: "low" } },
      { role: "user", content: [{ type: "input_text", text: "Who is absent in 4-A?" }] },
      expect.objectContaining({ type: "function_call", call_id: "toolu_01", name: "section_register", arguments: '{"section":"4-A"}' }),
      expect.objectContaining({ type: "function_call_output", call_id: "toolu_01" }),
      { role: "assistant", content: "Nobody is absent in 4-A today." },
      { type: "configuration_update", reasoning: { effort: "medium" } },
      { role: "user", content: [{ type: "input_text", text: "And yesterday?" }] },
    ]);
  });

  it("takes only the efforts both backup models have, the same words as Claude's", () => {
    expect(openaiAdapter.effort("high")).toEqual({ openai: { reasoningEffort: "high" } });
    expect(openaiAdapter.effortNote!("max")).toEqual({ role: "system", content: "", providerOptions: { openai: { reasoningEffortUpdate: "max" } } });
    // Sol has no "none", and neither model "minimal".
    expect(() => openaiAdapter.effort("none")).toThrow(/not an OpenAI effort/);
    expect(() => openaiAdapter.effortNote!("minimal")).toThrow(/not an OpenAI effort/);
  });

  it("is the adapter for OpenAI, and knows the price of both backup candidates", () => {
    expect(adapterFor("openai")).toBe(openaiAdapter);
    expect(adapterFor("openai").provider).toBe("openai");
    for (const id of RAHAT_BAR_BACKUP_CANDIDATES) {
      expect(isPriced(id)).toBe(true);
      // A cache read is a twentieth of the input price, a 30-minute write 1.25 times it.
      expect(CACHE_PRICES[id].read).toBeCloseTo(MODEL_PRICES[id].in / 20, 10);
      expect(CACHE_PRICES[id].write).toBeCloseTo(MODEL_PRICES[id].in * 1.25, 10);
    }
  });
});
