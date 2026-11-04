import { createAnthropic } from "@ai-sdk/anthropic";
import { describe, expect, it } from "vitest";
import { RAHAT_BAR_LIGHT_MODEL } from "@/lib/ai-models";
import { memoryRecords } from "../records-in-memory";
import { ask, type SocketEvent } from "../socket";
import { standInRouter } from "../stand-in";
import { anthropicAdapter } from "./anthropic";

/**
 * What Anthropic would be sent, through the real provider: its fetch is
 * replaced by one that keeps the request and answers with a short stream, so
 * nothing leaves the machine and nothing is spent. It checks that the effort
 * note reaches Anthropic as the per-message effort (a system message with no
 * content and `output_config.effort`, under its beta), that the run's own
 * effort is never set, and that a later question leaves the first one as it
 * was, so the chat's start is read from the cache.
 */

const ANSWER = [
  { type: "message_start", message: { id: "msg_1", type: "message", role: "assistant", model: "m", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 1 } } },
  { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } },
  { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "Aarav is here." } },
  { type: "content_block_stop", index: 0 },
  { type: "message_delta", delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 5 } },
  { type: "message_stop" },
];

type Sent = { body: Record<string, unknown>; betas: string };

function vendor() {
  const sent: Sent[] = [];
  const fetchImpl = (async (_url: string | URL | Request, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    sent.push({ body: JSON.parse(String(init?.body)), betas: headers.get("anthropic-beta") ?? "" });
    const stream = ANSWER.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join("");
    return new Response(stream, { status: 200, headers: { "content-type": "text/event-stream" } });
  }) as typeof fetch;
  const provider = createAnthropic({ apiKey: "not-a-real-key", fetch: fetchImpl });
  return { sent, model: (id: string) => provider(id) };
}

describe("Anthropic's adapter, through the real provider", () => {
  it("sends each question's effort as a note before it, and leaves the first question as it was for the cache", async () => {
    const mem = memoryRecords();
    const { sent, model } = vendor();
    const jev = standInRouter((words) => (words.startsWith("Is") ? "fact" : null));
    const deps = {
      records: mem.records,
      briefing: async () => ({ cached: "RULES AND SCHOOL", person: "You are answering Ritu Sharma, Teacher." }),
      adapterFor: () => ({ ...anthropicAdapter, model }),
      router: jev.router,
    };
    const play = async (words: string, chatId?: string) => {
      const events: SocketEvent[] = [];
      for await (const e of ask({ asker: { userId: "u", schoolId: "s", side: "staff", staffId: "st" }, words, chatId, requestKey: words }, deps)) events.push(e);
      return events;
    };

    expect((await play("Is Aarav here today?")).at(-1)).toEqual({ type: "end", outcome: "done", notice: null });
    await play("And Diya?", mem.chats[0].id);

    const [first, second] = sent;
    expect(first.body.model).toBe(RAHAT_BAR_LIGHT_MODEL);
    expect(first.body.output_config).toBeUndefined();
    expect(first.betas).toContain("mid-conversation-output-config-2026-07-01");
    expect(first.body.system).toEqual([
      { type: "text", text: "RULES AND SCHOOL", cache_control: { type: "ephemeral" } },
      { type: "text", text: "You are answering Ritu Sharma, Teacher." },
    ]);
    expect(first.body.messages).toEqual([
      { role: "system", content: [], output_config: { effort: "low" } },
      { role: "user", content: [{ type: "text", text: "Is Aarav here today?", cache_control: { type: "ephemeral" } }] },
    ]);

    // JEV did not answer the second question: medium, on the chat's own model.
    expect(second.body.model).toBe(RAHAT_BAR_LIGHT_MODEL);
    expect(second.body.output_config).toBeUndefined();
    const messages = second.body.messages as Record<string, unknown>[];
    expect(messages[0]).toEqual({ role: "system", content: [], output_config: { effort: "low" } });
    expect(messages[1]).toEqual({ role: "user", content: [{ type: "text", text: "Is Aarav here today?" }] });
    expect(messages[2]).toMatchObject({ role: "assistant" });
    expect(messages.slice(3)).toEqual([
      { role: "system", content: [], output_config: { effort: "medium" } },
      { role: "user", content: [{ type: "text", text: "And Diya?", cache_control: { type: "ephemeral" } }] },
    ]);
  });
});
