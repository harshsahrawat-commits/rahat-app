import { describe, expect, it } from "vitest";
import { z } from "zod";
import { RAHAT_BAR_EFFORT, RAHAT_BAR_MODEL } from "@/lib/ai-models";
import { anthropicAdapter } from "./adapters/anthropic";
import type { Adapter } from "./adapters";
import { memoryRecords } from "./records-in-memory";
import { ask, CANT_ANSWER, KEPT_OUTPUT, keptOutput, replay, STOPPED, titleFrom, type AskInput, type SocketEvent } from "./socket";
import { standInModel, type StandInTurn } from "./stand-in";
import type { AnyRahatTool } from "./tools";

const ASKER = { userId: "user-ritu", schoolId: "school-dev", side: "staff" as const, staffId: "staff-ritu" };
const AT = new Date("2026-11-04T04:30:00Z");

const absences: AnyRahatTool = {
  name: "read_absences",
  does: "read",
  description: "The children of a Section absent on a day.",
  input: z.object({ section: z.string() }),
  run: async ({ section }: { section: string }) => ({ output: { section, absent: ["Aarav Sharma"] }, line: "1 child absent" }),
};

function setup(turns: StandInTurn[], over: { briefing?: () => Promise<{ cached: string; person: string }> } = {}) {
  const mem = memoryRecords();
  const model = standInModel(turns);
  // Anthropic's own effort and cache marks, on the stand-in model.
  const adapter: Adapter = { ...anthropicAdapter, model: () => model };
  let key = 0;
  const run = async (input: Partial<AskInput> = {}) => {
    const events: SocketEvent[] = [];
    for await (const e of ask(
      { asker: ASKER, words: "Who is absent in 4-A today?", requestKey: `key-${(key += 1)}`, tools: [absences], ...input },
      {
        records: mem.records,
        briefing: over.briefing ?? (async () => ({ cached: "RULES AND SCHOOL", person: "You are answering Ritu Sharma, Teacher." })),
        adapterFor: () => adapter,
        now: () => AT,
      },
    )) {
      events.push(e);
    }
    return events;
  };
  return { mem, model, run };
}

describe("Rahat's socket", () => {
  it("starts a chat named from the question, records the run, the step and both messages, and ends with the cost", async () => {
    const { mem, run } = setup([
      { calls: [{ name: "read_absences", input: { section: "4-A" } }], usage: { input: 3000, output: 50, cacheWrite: 2000 } },
      { text: "Aarav Sharma is absent in 4-A today.", usage: { input: 200, output: 30, cacheRead: 5000 } },
    ]);
    const events = await run({ place: "/dev-school/home" });

    const [chat] = mem.chats;
    expect(chat).toMatchObject({ userId: ASKER.userId, schoolId: ASKER.schoolId, side: "staff", title: "Who is absent in 4-A today?", model: RAHAT_BAR_MODEL, place: "/dev-school/home" });
    expect(events[0]).toEqual({ type: "start", chatId: chat.id, runId: mem.runs[0].id });
    expect(events.filter((e) => e.type === "text").map((e) => (e as { text: string }).text).join("")).toBe("Aarav Sharma is absent in 4-A today.");
    expect(events.at(-1)).toEqual({ type: "end", outcome: "done", notice: null });

    expect(mem.runs).toHaveLength(1);
    expect(mem.runs[0]).toMatchObject({ chatId: chat.id, routedBy: "fixed", provider: "anthropic", model: RAHAT_BAR_MODEL, effort: RAHAT_BAR_EFFORT });
    expect(mem.runs[0].end).toMatchObject({
      outcome: "done",
      reason: null,
      stepCount: 1,
      usage: { input: 3200, output: 80, cacheRead: 5000, cacheWrite: 2000 },
      // 3,200 × $2 + 80 × $10 + 5,000 × $0.10 + 2,000 × $2.50, per million.
      costUsd: 0.0127,
      firstTextAt: AT,
      endedAt: AT,
    });
    expect(mem.steps).toEqual([
      { owner: { userId: ASKER.userId, schoolId: ASKER.schoolId, side: "staff" }, runId: mem.runs[0].id, n: 1, tool: "read_absences", does: "read", input: { section: "4-A" }, result: "1 child absent", doneAt: AT },
    ]);
    expect(mem.messages.map((m) => [m.n, m.author, m.body])).toEqual([
      [1, "person", "Who is absent in 4-A today?"],
      [2, "rahat", "Aarav Sharma is absent in 4-A today."],
    ]);
    expect(mem.messages[1].parts).toEqual([
      { type: "step", callId: "call-0-0", tool: "read_absences", input: { section: "4-A" }, output: { section: "4-A", absent: ["Aarav Sharma"] } },
    ]);
  });

  it("opens with the cached briefing, then the person's line, at the bar's effort, with the question marked for the cache", async () => {
    const { model, run } = setup([{ text: "Nobody." }]);
    await run();
    const call = model.doStreamCalls[0];
    expect(call.prompt[0]).toMatchObject({ role: "system", content: "RULES AND SCHOOL", providerOptions: { anthropic: { cacheControl: { type: "ephemeral" } } } });
    expect(call.prompt[1]).toMatchObject({ role: "system", content: "You are answering Ritu Sharma, Teacher." });
    expect(call.prompt[1].providerOptions).toBeUndefined();
    expect(call.prompt.at(-1)).toMatchObject({ role: "user", providerOptions: { anthropic: { cacheControl: { type: "ephemeral" } } } });
    expect(call.providerOptions).toEqual({ anthropic: { effort: RAHAT_BAR_EFFORT } });
    expect(call.tools?.map((t) => t.name)).toEqual(["read_absences"]);
  });

  it("continues the person's own chat on its model, replaying what came before", async () => {
    const { mem, model, run } = setup([
      { calls: [{ name: "read_absences", input: { section: "4-A" } }] },
      { text: "Aarav Sharma is absent." },
      { text: "Here is a draft for his parents." },
    ]);
    await run();
    const chatId = mem.chats[0].id;
    await run({ chatId, words: "Draft a note to his parents." });

    expect(mem.chats).toHaveLength(1);
    expect(mem.runs[1]).toMatchObject({ chatId, routedBy: "chat", model: RAHAT_BAR_MODEL });
    expect(mem.messages.map((m) => m.n)).toEqual([1, 2, 3, 4]);
    const prompt = model.doStreamCalls[2].prompt;
    expect(prompt.map((m) => m.role)).toEqual(["system", "system", "user", "assistant", "tool", "assistant", "user"]);
  });

  it("refuses a chat that is not the person's, an empty question and a question past 4,000 characters", async () => {
    const { mem, run } = setup([{ text: "Hello." }]);
    await run();
    const theirs = mem.chats[0].id;
    const other = memoryRecords();
    for await (const e of ask(
      { asker: { ...ASKER, userId: "user-someone-else" }, words: "Hello", chatId: theirs, requestKey: "k" },
      { records: mem.records, briefing: async () => ({ cached: "", person: "" }), adapterFor: () => anthropicAdapter },
    )) {
      expect(e).toEqual({ type: "refused", reason: "no_chat" });
    }
    expect(await run({ words: "   " })).toEqual([{ type: "refused", reason: "empty" }]);
    expect(await run({ words: "x".repeat(4001) })).toEqual([{ type: "refused", reason: "too_long" }]);
    expect(mem.runs).toHaveLength(1);
    expect(other.runs).toHaveLength(0);
  });

  it("starts one run for one request key, and leaves no empty chat behind a repeat", async () => {
    const { mem, run } = setup([{ text: "Hello." }]);
    await run({ requestKey: "same" });
    expect(await run({ requestKey: "same" })).toEqual([{ type: "refused", reason: "duplicate" }]);
    expect(mem.runs).toHaveLength(1);
    expect(mem.chats).toHaveLength(1);
  });

  it("says Rahat can't answer when no model answers, and records why", async () => {
    const { mem, run } = setup([{ down: true }]);
    const events = await run();
    expect(events.at(-1)).toEqual({ type: "end", outcome: "unavailable", notice: CANT_ANSWER });
    expect(mem.messages[1]).toMatchObject({ author: "rahat", body: CANT_ANSWER });
    expect(mem.runs[0].end).toMatchObject({ outcome: "unavailable", reason: "model_unavailable", costUsd: 0, firstTextAt: null });
  });

  it("stops at the step stop and says so", async () => {
    const { mem, run } = setup([{ calls: [{ name: "read_absences", input: { section: "4-A" } }], text: "Checking." }]);
    const events = await run();
    expect(events.at(-1)).toEqual({ type: "end", outcome: "stopped", notice: STOPPED });
    expect(mem.runs[0].end).toMatchObject({ outcome: "stopped", reason: "step_stop", stepCount: 25 });
    expect(mem.steps).toHaveLength(25);
    expect(mem.messages[1].body.endsWith(STOPPED)).toBe(true);
  });

  it("ends the run failed, with Rahat's line, when the briefing cannot be read", async () => {
    const { mem, model, run } = setup([{ text: "Never said." }], {
      briefing: async () => {
        throw new Error("couldn't load");
      },
    });
    const events = await run();
    expect(model.doStreamCalls).toHaveLength(0);
    expect(events.at(-1)).toEqual({ type: "end", outcome: "failed", notice: CANT_ANSWER });
    expect(mem.runs[0].end).toMatchObject({ outcome: "failed", reason: "briefing" });
  });

  it("ends the run cancelled when the person leaves the page mid-answer", async () => {
    const mem = memoryRecords();
    const answer = ask(
      { asker: ASKER, words: "Tell me everything.", requestKey: "leaving" },
      {
        records: mem.records,
        briefing: async () => ({ cached: "R", person: "P" }),
        adapterFor: () => ({ ...anthropicAdapter, model: () => standInModel([{ text: "A long answer that the person does not wait for." }]) }),
        now: () => AT,
      },
    );
    expect((await answer.next()).value).toMatchObject({ type: "start" });
    expect((await answer.next()).value).toMatchObject({ type: "text" });
    await answer.return(undefined);
    expect(mem.runs[0].end).toMatchObject({ outcome: "cancelled", reason: "left" });
    expect(mem.messages.map((m) => m.author)).toEqual(["person", "rahat"]);
  });
});

describe("the chat in Rahat's own format", () => {
  it("names a chat from its first question, in one line of at most 120 characters", () => {
    expect(titleFrom("  Who is\n absent   today? ")).toBe("Who is absent today?");
    const long = titleFrom(`Please ${"tell me about every child ".repeat(10)}`);
    expect(long.length).toBeLessThanOrEqual(120);
    expect(long.endsWith("…")).toBe(true);
  });

  it("keeps a long tool output as its start", () => {
    expect(keptOutput({ a: 1 })).toEqual({ a: 1 });
    const cut = keptOutput({ text: "x".repeat(KEPT_OUTPUT * 2) }) as { cut: boolean; start: string };
    expect(cut.cut).toBe(true);
    expect(cut.start).toHaveLength(KEPT_OUTPUT);
  });

  it("replays a step as its call and result only while its tool is still offered", () => {
    const history = [
      { author: "person" as const, body: "Who is absent?", parts: [] },
      { author: "rahat" as const, body: "Aarav.", parts: [{ type: "step" as const, callId: "c1", tool: "read_absences", input: {}, output: { absent: ["Aarav"] } }] },
    ];
    expect(replay(history, new Set(["read_absences"])).map((m) => m.role)).toEqual(["user", "assistant", "tool", "assistant"]);
    expect(replay(history, new Set())).toEqual([
      { role: "user", content: "Who is absent?" },
      { role: "assistant", content: "Aarav." },
    ]);
  });
});
