import { createAnthropic } from "@ai-sdk/anthropic";
import { describe, expect, it } from "vitest";
import { RAHAT_BAR_LIGHT_MODEL, RAHAT_BAR_MODEL, RAHAT_BAR_RACE_OPUS } from "@/lib/ai-models";
import { memoryRecords } from "../records-in-memory";
import { ask, type SocketEvent } from "../socket";
import { standInRouter } from "../stand-in";
import { anthropicAdapter } from "./anthropic";
import { withOptions } from "./index";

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

function vendor(answer: readonly Record<string, unknown>[] = ANSWER) {
  const sent: Sent[] = [];
  const fetchImpl = (async (_url: string | URL | Request, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    sent.push({ body: JSON.parse(String(init?.body)), betas: headers.get("anthropic-beta") ?? "" });
    const stream = answer.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join("");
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

/** A question asked through the real provider on one model, as the bar asks it now: Sonnet 5.5 for everything. */
async function askOn(modelId: string, answer?: readonly Record<string, unknown>[]) {
  const mem = memoryRecords();
  const { sent, model } = vendor(answer);
  const events: SocketEvent[] = [];
  const deps = {
    records: mem.records,
    briefing: async () => ({ cached: "RULES AND SCHOOL", person: "You are answering Ritu Sharma, Teacher." }),
    adapterFor: () => ({ ...anthropicAdapter, model }),
    router: null,
    pick: () => ({ model: modelId, effort: "medium", routedBy: "fixed" as const }),
  };
  for await (const e of ask({ asker: { userId: "u", schoolId: "s", side: "staff", staffId: "st" }, words: "Who is absent in 4-A today?", requestKey: "k" }, deps)) events.push(e);
  return { sent, events };
}

describe("Claude's progress notes between lookups", () => {
  it("are asked for on Sonnet 5.5 and Opus 5.5, under their beta, and not on Haiku 5.5", async () => {
    for (const id of [RAHAT_BAR_MODEL, RAHAT_BAR_RACE_OPUS]) {
      const { sent } = await askOn(id);
      expect(sent[0].body.thinking, id).toEqual({ type: "adaptive", display: "updates" });
      expect(sent[0].betas, id).toContain("thinking-display-updates-2026-08-18");
      // The effort still rides on the note before the question.
      expect(sent[0].body.output_config, id).toBeUndefined();
    }
    const { sent } = await askOn(RAHAT_BAR_LIGHT_MODEL);
    expect(sent[0].body.thinking).toBeUndefined();
    expect(sent[0].betas).not.toContain("thinking-display-updates");
  });

  it("come back as notes, while the thinking that comes back empty and the answer's words do not", async () => {
    const usage = { input_tokens: 10, output_tokens: 1 };
    const { events } = await askOn(RAHAT_BAR_MODEL, [
      { type: "message_start", message: { id: "msg_1", type: "message", role: "assistant", model: "m", content: [], stop_reason: null, stop_sequence: null, usage } },
      { type: "content_block_start", index: 0, content_block: { type: "thinking", thinking: "", signature: "" } },
      { type: "content_block_delta", index: 0, delta: { type: "signature_delta", signature: "sig-0" } },
      { type: "content_block_stop", index: 0 },
      { type: "content_block_start", index: 1, content_block: { type: "thinking", thinking: "", signature: "" } },
      { type: "content_block_delta", index: 1, delta: { type: "thinking_delta", thinking: "Checking 4-A's register " } },
      { type: "content_block_delta", index: 1, delta: { type: "thinking_delta", thinking: "for today." } },
      { type: "content_block_delta", index: 1, delta: { type: "signature_delta", signature: "sig-1" } },
      { type: "content_block_stop", index: 1 },
      { type: "content_block_start", index: 2, content_block: { type: "text", text: "" } },
      { type: "content_block_delta", index: 2, delta: { type: "text_delta", text: "Aarav is absent." } },
      { type: "content_block_stop", index: 2 },
      { type: "message_delta", delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 5 } },
      { type: "message_stop" },
    ]);
    expect(events.filter((e) => e.type === "note")).toEqual([{ type: "note", text: "Checking 4-A's register for today." }]);
    expect(events.filter((e) => e.type === "text").map((e) => (e as { text: string }).text).join("")).toBe("Aarav is absent.");
  });
});

describe("two sets of provider options", () => {
  it("are one, vendor by vendor, either missing", () => {
    expect(withOptions(undefined, undefined)).toBeUndefined();
    expect(withOptions({ anthropic: { effort: "low" } }, undefined)).toEqual({ anthropic: { effort: "low" } });
    expect(withOptions(undefined, { openai: { a: 1 } })).toEqual({ openai: { a: 1 } });
    expect(withOptions({ anthropic: { thinking: { type: "adaptive" } } }, { anthropic: { effort: "low" }, openai: { a: 1 } })).toEqual({ anthropic: { thinking: { type: "adaptive" }, effort: "low" }, openai: { a: 1 } });
  });
});
