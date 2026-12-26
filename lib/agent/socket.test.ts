import { PREPARED_REPLY_RULES } from "./chat-about";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { RAHAT_BAR_EFFORT, RAHAT_BAR_LIGHT_MODEL, RAHAT_BAR_MODEL } from "@/lib/ai-models";
import { anthropicAdapter } from "./adapters/anthropic";
import type { Adapter } from "./adapters";
import { memoryRecords } from "./records-in-memory";
import type { RouteKind } from "./router";
import { ask, buttonsShown, CANT_ANSWER, KEPT_OUTPUT, keptOutput, replay, STOPPED, titleFrom, type AskInput, type SocketDeps, type SocketEvent } from "./socket";
import { standInModel, standInRouter, type StandInTurn } from "./stand-in";
import type { SkillOffer } from "./skill-offers";
import type { ShelfSkill } from "./skills";
import type { AnyRahatTool } from "./tools";
import { CARD_SET_AT_ONCE, type ShownCard } from "./cards";

const ASKER = { userId: "user-ritu", schoolId: "school-dev", side: "staff" as const, staffId: "staff-ritu" };
const AT = new Date("2026-11-04T04:30:00Z");

const absences: AnyRahatTool = {
  name: "read_absences",
  does: "read",
  description: "The children of a Section absent on a day.",
  input: z.object({ section: z.string() }),
  run: async ({ section }: { section: string }) => ({ output: { section, absent: ["Aarav Sharma"] }, line: "1 child absent" }),
};

type Read = RouteKind | null | ((words: string, earlier: string | null) => RouteKind | null);

function setup(
  turns: StandInTurn[],
  over: {
    briefing?: () => Promise<{ cached: string; person: string }>;
    read?: Read;
    router?: false;
    pages?: SocketDeps["pages"];
    skills?: SocketDeps["skills"];
    setAtOnce?: SocketDeps["setAtOnce"];
    screen?: SocketDeps["screen"];
  } = {},
) {
  const mem = memoryRecords();
  const model = standInModel(turns);
  // JEV reads every question as a job unless a test says otherwise, or asks for the bar's own way, with no router.
  const jev = standInRouter(over.read === undefined ? "job" : over.read);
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
        router: over.router === false ? null : jev.router,
        pages: over.pages,
        skills: over.skills,
        setAtOnce: over.setAtOnce,
        screen: over.screen,
        now: () => AT,
      },
    )) {
      events.push(e);
    }
    return events;
  };
  return { mem, model, run, jev };
}

/** Anthropic's effort note, as the stand-in model receives it. */
const note = (effort: string) => ({ role: "system", content: "", providerOptions: { anthropic: { effort } } });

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
    expect(mem.runs[0]).toMatchObject({ chatId: chat.id, routedBy: "router", kind: "job", provider: "anthropic", model: RAHAT_BAR_MODEL, effort: "medium" });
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

  it("opens with the cached briefing, then the person's line, then the question behind its effort note, marked for the cache", async () => {
    const { model, run } = setup([{ text: "Nobody." }], { read: "long" });
    await run();
    const call = model.doStreamCalls[0];
    expect(call.prompt[0]).toMatchObject({ role: "system", content: "RULES AND SCHOOL", providerOptions: { anthropic: { cacheControl: { type: "ephemeral" } } } });
    expect(call.prompt[1]).toMatchObject({ role: "system", content: "You are answering Ritu Sharma, Teacher." });
    expect(call.prompt[1].providerOptions).toBeUndefined();
    expect(call.prompt[2]).toEqual(note("high"));
    expect(call.prompt.at(-1)).toMatchObject({ role: "user", providerOptions: { anthropic: { cacheControl: { type: "ephemeral" } } } });
    expect(call.prompt).toHaveLength(4);
    // The run's own effort is never set: changing it would throw away the cached chat.
    expect(call.providerOptions?.anthropic?.effort).toBeUndefined();
    expect(call.tools?.map((t) => t.name)).toEqual(["read_absences"]);
  });

  it("sets the effort on the whole run for a vendor with no effort note", async () => {
    const mem = memoryRecords();
    const model = standInModel([{ text: "Nobody." }]);
    const plain: Adapter = { ...anthropicAdapter, model: () => model };
    delete plain.effortNote;
    const events: SocketEvent[] = [];
    for await (const e of ask(
      { asker: ASKER, words: "Who is absent?", requestKey: "plain" },
      { records: mem.records, briefing: async () => ({ cached: "R", person: "P" }), adapterFor: () => plain, router: standInRouter("count").router, now: () => AT },
    )) {
      events.push(e);
    }
    expect(events.at(-1)).toEqual({ type: "end", outcome: "done", notice: null });
    // The effort rides on the run itself, and no notes are asked for (adapters/anthropic.ts).
    expect(model.doStreamCalls[0].providerOptions).toEqual({ anthropic: { effort: "low" } });
    expect(model.doStreamCalls[0].prompt.map((m) => m.role)).toEqual(["system", "system", "user"]);
  });

  it("continues the person's own chat on its model at the new question's effort, replaying each question behind its own note", async () => {
    const { mem, model, run, jev } = setup(
      [{ calls: [{ name: "read_absences", input: { section: "4-A" } }] }, { text: "Aarav Sharma is absent." }, { text: "Here is a draft for his parents." }],
      { read: (words) => (words.startsWith("Draft") ? "job" : "count") },
    );
    await run();
    const chatId = mem.chats[0].id;
    await run({ chatId, words: "Draft a note to his parents." });

    expect(mem.chats).toHaveLength(1);
    expect(mem.runs[0]).toMatchObject({ routedBy: "router", kind: "count", model: RAHAT_BAR_MODEL, effort: "low" });
    expect(mem.runs[1]).toMatchObject({ chatId, routedBy: "chat", kind: "job", model: RAHAT_BAR_MODEL, effort: "medium" });
    expect(jev.asked).toEqual([
      { words: "Who is absent in 4-A today?", earlier: null },
      { words: "Draft a note to his parents.", earlier: "Who is absent in 4-A today?" },
    ]);
    expect(mem.messages.map((m) => m.n)).toEqual([1, 2, 3, 4]);
    const prompt = model.doStreamCalls[2].prompt;
    expect(prompt.map((m) => m.role)).toEqual(["system", "system", "system", "user", "assistant", "tool", "assistant", "system", "user"]);
    expect(prompt[2]).toEqual(note("low"));
    expect(prompt[7]).toEqual(note("medium"));
    // The first question is read exactly as it was the first time, so its start comes from the cache.
    expect(prompt.slice(0, 4)).toEqual(model.doStreamCalls[0].prompt.slice(0, 4).map((m) => (m.role === "user" ? { ...m, providerOptions: undefined } : m)));
  });

  it("starts a chat of one fact on the light model at low, and falls back to Sonnet at medium when JEV does not answer", async () => {
    const light = setup([{ text: "Yes, Aarav is here." }], { read: "fact" });
    await light.run({ words: "Is Aarav here today?" });
    expect(light.mem.chats[0].model).toBe(RAHAT_BAR_LIGHT_MODEL);
    expect(light.mem.runs[0]).toMatchObject({ routedBy: "router", kind: "fact", model: RAHAT_BAR_LIGHT_MODEL, effort: "low" });
    expect(light.model.doStreamCalls[0].prompt[2]).toEqual(note("low"));

    const down = setup([{ text: "Here you are." }], { read: null });
    await down.run();
    expect(down.mem.chats[0].model).toBe(RAHAT_BAR_MODEL);
    expect(down.mem.runs[0]).toMatchObject({ routedBy: "fallback", kind: null, model: RAHAT_BAR_MODEL, effort: RAHAT_BAR_EFFORT });
  });

  it("moves a chat that began on the light model up to Sonnet for a question Haiku cannot take, and keeps it there (#620)", async () => {
    const { mem, run } = setup([{ text: "Yes." }], { read: (words) => (words.startsWith("Draft") ? "job" : words.startsWith("Who") ? "count" : "fact") });
    await run({ words: "Is Aarav here today?" });
    const chatId = mem.chats[0].id;
    expect(mem.chats[0].model).toBe(RAHAT_BAR_LIGHT_MODEL);
    const events = await run({ chatId, words: "Who else is absent this week?" });
    expect(events.some((e) => e.type === "refused")).toBe(false);
    expect(mem.runs[1]).toMatchObject({ chatId, routedBy: "router", kind: "count", model: RAHAT_BAR_MODEL, effort: "low" });
    expect(mem.chats[0].model).toBe(RAHAT_BAR_MODEL);
    expect(mem.messages).toHaveLength(4);

    // The chat stays on Sonnet: a later fact takes only its effort.
    await run({ chatId, words: "And Diya?" });
    expect(mem.runs[2]).toMatchObject({ chatId, routedBy: "chat", kind: "fact", model: RAHAT_BAR_MODEL, effort: "low" });
    await run({ chatId, words: "Draft a note to his parents." });
    expect(mem.runs[3]).toMatchObject({ chatId, routedBy: "chat", kind: "job", model: RAHAT_BAR_MODEL, effort: "medium" });
  });

  it("hands each tool what the person has said in the chat, earlier questions first (#631)", async () => {
    const heard: unknown[] = [];
    const listening: AnyRahatTool = {
      name: "read_listening",
      does: "read",
      description: "Hears the chat.",
      input: z.object({}),
      run: async (_input: unknown, _signal: unknown, turn: unknown) => {
        heard.push(turn);
        return { output: {}, line: "Heard" };
      },
    };
    const { mem, run } = setup([{ calls: [{ name: "read_listening", input: {} }] }, { text: "Which Aarav?" }, { calls: [{ name: "read_listening", input: {} }] }, { text: "Done." }]);
    await run({ words: "Mark Aarav absent today", tools: [listening] });
    await run({ chatId: mem.chats[0].id, words: "Aarav Mehta", tools: [listening] });
    // With each message and whether it was typed, and Rahat's question the second answers (the review of #1636).
    expect(heard).toEqual([
      { heard: "Mark Aarav absent today", said: [{ words: "Mark Aarav absent today", typed: false }] },
      {
        heard: "Mark Aarav absent today\nAarav Mehta",
        said: [
          { words: "Mark Aarav absent today", typed: false },
          { words: "Aarav Mehta", typed: false },
        ],
        rahatAsked: "Which Aarav?",
      },
    ]);
  });

  it("hands each tool this question's own words when the person typed every one of them, so a name counts as typed (#1550)", async () => {
    const heard: unknown[] = [];
    const listening: AnyRahatTool = {
      name: "read_listening",
      does: "read",
      description: "Hears the chat.",
      input: z.object({}),
      run: async (_input: unknown, _signal: unknown, turn: unknown) => {
        heard.push(turn);
        return { output: {}, line: "Heard" };
      },
    };
    const { mem, run } = setup([{ calls: [{ name: "read_listening", input: {} }] }, { text: "Which Mohammad?" }, { calls: [{ name: "read_listening", input: {} }] }, { text: "Done." }]);
    await run({ words: "Mark Mohammad absent today", typed: false, tools: [listening] });
    await run({ chatId: mem.chats[0].id, words: "Mohammad Ali", typed: true, tools: [listening] });
    expect(heard).toEqual([
      { heard: "Mark Mohammad absent today", said: [{ words: "Mark Mohammad absent today", typed: false }] },
      {
        heard: "Mark Mohammad absent today\nMohammad Ali",
        typed: "Mohammad Ali",
        said: [
          { words: "Mark Mohammad absent today", typed: false },
          { words: "Mohammad Ali", typed: true },
        ],
        rahatAsked: "Which Mohammad?",
      },
    ]);
  });

  it("keeps whether each of the person's messages was typed, so a name typed earlier in the chat still counts as typed when they then say \"4-A\" (the review of #1636)", async () => {
    const heard: unknown[] = [];
    const listening: AnyRahatTool = {
      name: "read_listening",
      does: "read",
      description: "Hears the chat.",
      input: z.object({}),
      run: async (_input: unknown, _signal: unknown, turn: unknown) => {
        heard.push(turn);
        return { output: {}, line: "Heard" };
      },
    };
    const { mem, run } = setup([{ text: "Which Section is Mohammad in?" }, { calls: [{ name: "read_listening", input: {} }] }, { text: "Done." }]);
    await run({ words: "Mark Mohammad absent today", typed: true, tools: [listening] });
    await run({ chatId: mem.chats[0].id, words: "4-A", typed: false, tools: [listening] });
    expect(heard).toEqual([
      {
        heard: "Mark Mohammad absent today\n4-A",
        said: [
          { words: "Mark Mohammad absent today", typed: true },
          { words: "4-A", typed: false },
        ],
        rahatAsked: "Which Section is Mohammad in?",
      },
    ]);
    expect(mem.messages.filter((m) => m.author === "person").map((m) => m.parts)).toEqual([[{ type: "typed" }], []]);
  });

  it("keeps a chat on the light model for a question Haiku can take", async () => {
    const { mem, run } = setup([{ text: "Yes." }], { read: "fact" });
    await run({ words: "Is Aarav here today?" });
    await run({ chatId: mem.chats[0].id, words: "And Diya?" });
    expect(mem.runs[1]).toMatchObject({ routedBy: "chat", kind: "fact", model: RAHAT_BAR_LIGHT_MODEL, effort: "low" });
    expect(mem.chats[0].model).toBe(RAHAT_BAR_LIGHT_MODEL);
  });

  it("opens a page Rahat matches with no model and nothing recorded, and answers one it cannot match", async () => {
    const asked: string[] = [];
    const pages: SocketDeps["pages"] = async (words) => {
      asked.push(words);
      return words.includes("register") ? { href: "/dev-school/sections/s-4a/attendance", title: "4-A register" } : null;
    };
    const { mem, model, run } = setup([{ text: "The register is under Your Class." }], { read: (words) => (words.startsWith("Is") ? "fact" : "go"), pages });

    expect(await run({ words: "  Open 4-A's register " })).toEqual([{ type: "go", href: "/dev-school/sections/s-4a/attendance", title: "4-A register" }]);
    expect(asked).toEqual(["Open 4-A's register"]);
    expect(model.doStreamCalls).toHaveLength(0);
    expect(mem.chats).toHaveLength(0);
    expect(mem.runs).toHaveLength(0);
    expect(mem.messages).toHaveLength(0);

    // Not a page Rahat can match: the model answers, on the light model.
    await run({ words: "Where do I find the late-comers list?" });
    expect(model.doStreamCalls).toHaveLength(1);
    expect(mem.runs[0]).toMatchObject({ routedBy: "router", kind: "go", model: RAHAT_BAR_LIGHT_MODEL, effort: "low" });

    // Inside a chat too, a matched page opens without touching the chat.
    expect(await run({ chatId: mem.chats[0].id, words: "Open 4-A's register" })).toEqual([
      { type: "go", href: "/dev-school/sections/s-4a/attendance", title: "4-A register" },
    ]);
    expect(mem.runs).toHaveLength(1);

    // Only a question read as going to a page is matched.
    await run({ words: "Is the register open?" });
    expect(asked).toHaveLength(3);
  });

  it("asks which Section, with a button to each, when a request for the register names none and Sunita (teacher) takes two, with no model and nothing recorded (#1583)", async () => {
    const links = [
      { href: "/dev-school/sections/s-4a/attendance", title: "4-A register" },
      { href: "/dev-school/sections/s-8b/attendance", title: "8-B register" },
    ];
    const asked: [string, string | null][] = [];
    const pages: SocketDeps["pages"] = async (words, after) => {
      asked.push([words, after]);
      return after ? { href: links[1].href, title: links[1].title } : { ask: "Which Section?", links };
    };
    const { mem, model, run } = setup([{ text: "Not asked." }], { router: false, pages });
    expect(await run({ words: "Rahat, open the register." })).toEqual([{ type: "choice", ask: "Which Section?", links }]);
    expect(model.doStreamCalls).toHaveLength(0);
    expect(mem.chats).toHaveLength(0);
    expect(mem.runs).toHaveLength(0);
    expect(mem.messages).toHaveLength(0);

    // The bar sends the request back with Sunita's spoken "eight B", and 8-B's register opens.
    expect(await run({ words: "eight B", after: "Rahat, open the register." })).toEqual([{ type: "go", ...links[1] }]);
    expect(asked).toEqual([
      ["Rahat, open the register.", null],
      ["eight B", "Rahat, open the register."],
    ]);
  });

  it("passes on the request a second \"Which Section?\" still answers, so the bar sends it back with Sunita's (teacher) next reply (#1583)", async () => {
    const links = [
      { href: "/dev-school/sections/s-8b/attendance", title: "8-B register" },
      { href: "/dev-school/sections/s-viii-b/attendance", title: "VIII-B register" },
    ];
    const pages: SocketDeps["pages"] = async (_words, after) => ({ ask: "Which Section?", links, about: after ?? "none" });
    const { run } = setup([{ text: "Not asked." }], { router: false, pages });
    expect(await run({ words: "eight B", after: "Rahat, open the register." })).toEqual([{ type: "choice", ask: "Which Section?", links, about: "Rahat, open the register." }]);
  });

  it("answers with the model when matching a page fails", async () => {
    const { mem, model, run } = setup([{ text: "Here." }], {
      read: "go",
      pages: async () => {
        throw new Error("menu read failed");
      },
    });
    await run({ words: "Open the notices page" });
    expect(model.doStreamCalls).toHaveLength(1);
    expect(mem.runs[0]).toMatchObject({ kind: "go", end: { outcome: "done" } });
  });

  describe("with no router, the bar's way since 6 November 2026", () => {
    it("sends every question to Sonnet 5.5 at medium, marked as fixed, with no kind read", async () => {
      const { mem, model, run, jev } = setup([{ text: "Aarav Sharma is absent." }], { router: false });
      await run({ words: "Is Aarav here today?" });
      expect(mem.chats[0].model).toBe(RAHAT_BAR_MODEL);
      expect(mem.runs[0]).toMatchObject({ routedBy: "fixed", kind: null, model: RAHAT_BAR_MODEL, effort: RAHAT_BAR_EFFORT });
      expect(model.doStreamCalls[0].prompt[2]).toEqual(note("medium"));
      expect(jev.asked).toHaveLength(0);

      // A later question keeps the chat's model, at medium too.
      await run({ chatId: mem.chats[0].id, words: "Draft a note to his parents." });
      expect(mem.runs[1]).toMatchObject({ routedBy: "chat", kind: null, model: RAHAT_BAR_MODEL, effort: "medium" });
    });

    it("moves a chat begun on Haiku before then up to Sonnet, and keeps it there", async () => {
      const { mem, run } = setup([{ text: "Yes." }], { router: false });
      await run({ words: "Is Aarav here today?" });
      const chatId = mem.chats[0].id;
      // As a chat the router started on Haiku would be.
      mem.chats[0].model = RAHAT_BAR_LIGHT_MODEL;
      await run({ chatId, words: "And Diya?" });
      expect(mem.runs[1]).toMatchObject({ chatId, routedBy: "fixed", model: RAHAT_BAR_MODEL, effort: "medium" });
      expect(mem.chats[0].model).toBe(RAHAT_BAR_MODEL);
      await run({ chatId, words: "And Kabir?" });
      expect(mem.runs[2]).toMatchObject({ chatId, routedBy: "chat", model: RAHAT_BAR_MODEL, effort: "medium" });
    });

    it("does not read the answer to Rahat's own question as a move to a page (#827)", async () => {
      const asked: string[] = [];
      const pages: SocketDeps["pages"] = async (words) => {
        asked.push(words);
        return words === "8-B" ? { href: "/dev-school/classes/sections/s-8b", title: "8-B" } : null;
      };
      const { mem, model, run } = setup([{ text: "Which Section is the notice for?" }, { text: "Here is the notice for 8-B." }], { router: false, pages });
      await run({ words: "Write a notice about the picnic" });
      const chatId = mem.chats[0].id;
      // The chat's last word is Rahat's question: "8-B" answers it.
      expect(await run({ chatId, words: "8-B" })).not.toContainEqual(expect.objectContaining({ type: "go" }));
      expect(model.doStreamCalls).toHaveLength(2);
      expect(asked).toEqual(["Write a notice about the picnic"]);
    });

    it("still reads the answer to Rahat's question as an answer when Rahat added a line of help after it (#827)", async () => {
      const asked: string[] = [];
      const pages: SocketDeps["pages"] = async (words) => {
        asked.push(words);
        return words === "8-B" ? { href: "/dev-school/classes/sections/s-8b", title: "8-B" } : null;
      };
      const { mem, model, run } = setup([{ text: "Which Section is the notice for? You teach 8-A and 8-B." }, { text: "Here is the notice for 8-B." }], { router: false, pages });
      await run({ words: "Write a notice about the picnic" });
      const chatId = mem.chats[0].id;
      // The chat's last word is Rahat's question: "8-B" answers it.
      expect(await run({ chatId, words: "8-B" })).not.toContainEqual(expect.objectContaining({ type: "go" }));
      expect(model.doStreamCalls).toHaveLength(2);
      expect(asked).toEqual(["Write a notice about the picnic"]);
    });

    it("tries every question against the pages, opening a match with no model, and never a scheduled task's", async () => {
      const asked: string[] = [];
      const pages: SocketDeps["pages"] = async (words) => {
        asked.push(words);
        return words.startsWith("Open") ? { href: "/dev-school/sections/s-4a/attendance", title: "4-A register" } : null;
      };
      const { mem, model, run } = setup([{ text: "Yes, it is." }], { router: false, pages });
      expect(await run({ words: "Open 4-A's register" })).toEqual([{ type: "go", href: "/dev-school/sections/s-4a/attendance", title: "4-A register" }]);
      expect(model.doStreamCalls).toHaveLength(0);
      expect(mem.runs).toHaveLength(0);

      await run({ words: "Is the register open?" });
      expect(asked).toEqual(["Open 4-A's register", "Is the register open?"]);
      expect(mem.runs[0]).toMatchObject({ routedBy: "fixed", kind: null, model: RAHAT_BAR_MODEL });

      await run({ words: "Open 4-A's register", scheduled: { taskId: "task-register", title: "Register" } });
      expect(asked).toHaveLength(2);
      expect(model.doStreamCalls).toHaveLength(2);
    });
  });

  it("runs a scheduled task as the person's question: a new chat named after the task, marked prepared on arrival and tied to it, never a page move", async () => {
    const pages: SocketDeps["pages"] = async () => ({ href: "/dev-school/notices", title: "Notices" });
    const { mem, model, run } = setup([{ text: "3 tests still have missing marks. 7-A Maths is one." }], { read: "go", pages });
    const scheduled = { taskId: "task-friday", title: "Friday marks" };
    const events = await run({ words: "Open my tests and tell me which still have missing marks", scheduled });

    expect(model.doStreamCalls).toHaveLength(1);
    expect(events[0]).toEqual({ type: "start", chatId: mem.chats[0].id, runId: mem.runs[0].id });
    expect(mem.chats[0]).toMatchObject({ title: "Friday marks", place: null });
    expect(mem.runs[0]).toMatchObject({ startedBy: "on_arrival", scheduledTaskId: "task-friday", kind: "go", end: { outcome: "done" } });
    // Run by Rahat's clock while the person is away, the same run is kept as prepared then.
    const away = setup([{ text: "3 tests still have missing marks." }], { read: "go", pages });
    await away.run({ words: "Open my tests and tell me which still have missing marks", scheduled: { ...scheduled, startedBy: "while_away" } });
    expect(away.mem.runs[0]).toMatchObject({ startedBy: "while_away", scheduledTaskId: "task-friday" });
    expect(mem.messages.map((m) => [m.author, m.body])).toEqual([
      ["person", "Open my tests and tell me which still have missing marks"],
      ["rahat", "3 tests still have missing marks. 7-A Maths is one."],
    ]);

    // The same words typed by the person open the page, with nothing recorded.
    expect(await run({ words: "Open my tests and tell me which still have missing marks" })).toEqual([{ type: "go", href: "/dev-school/notices", title: "Notices" }]);
    expect(mem.runs).toHaveLength(1);
  });

  it("runs work Rahat prepares ahead as its own question: a new chat named for it, prepared on arrival with no task, its note after the person's line, never a page move", async () => {
    const pages: SocketDeps["pages"] = async () => ({ href: "/dev-school/messages", title: "Messages" });
    const { mem, model, run } = setup([{ text: "Here is a reply for you to check." }], { pages });
    const ahead = { title: "Reply to Meera Iyer: Hindi test chapters", note: "Rahat is preparing this reply by itself.", startedBy: "on_arrival" as const };
    const events = await run({ words: 'Prepare my reply to Meera Iyer on "Hindi test chapters".', ahead });

    expect(model.doStreamCalls).toHaveLength(1);
    expect(events[0]).toEqual({ type: "start", chatId: mem.chats[0].id, runId: mem.runs[0].id });
    expect(mem.chats[0]).toMatchObject({ title: "Reply to Meera Iyer: Hindi test chapters", place: null });
    expect(mem.runs[0]).toMatchObject({ startedBy: "on_arrival", end: { outcome: "done" } });
    expect(mem.runs[0].scheduledTaskId ?? null).toBeNull();
    expect(String(model.doStreamCalls[0].prompt[1].content)).toContain("Rahat is preparing this reply by itself.");

    const away = setup([{ text: "Here is a reply." }], { pages });
    await away.run({ words: "Prepare my reply.", ahead: { ...ahead, startedBy: "while_away" } });
    expect(away.mem.runs[0]).toMatchObject({ startedBy: "while_away" });
  });

  it("tells the model again which conversation a prepared reply's chat is about, when the preparation failed and the person asks to try again", async () => {
    const about = "eeeeeeee-0000-4000-8000-000000000001";
    let briefed = 0;
    const { mem, model, run } = setup([{ text: "Here is a reply." }, { text: "Nobody." }], {
      briefing: async () => {
        briefed += 1;
        if (briefed === 1) throw new Error("the school could not be read");
        return { cached: "RULES AND SCHOOL", person: "You are answering Ritu Sharma, Teacher." };
      },
    });
    const ahead = { title: "Reply to Meera Iyer: Hindi test chapters", note: "Rahat is preparing this reply by itself.", startedBy: "on_arrival" as const, about };
    await run({ words: "Prepare my reply to this message.", ahead });
    expect(mem.runs[0].end).toMatchObject({ outcome: "failed" });
    expect(model.doStreamCalls).toHaveLength(0);

    await run({ words: "try again", chatId: mem.chats[0].id });
    const told = String(model.doStreamCalls[0].prompt[1].content);
    expect(told).toContain(`read_message (id ${about})`);
    // As careful as the first time: the same rules for the reply.
    expect(told).toContain(PREPARED_REPLY_RULES);
    // By id alone: the title and the name are the asker's words.
    expect(told).not.toContain("Meera");
    expect(told).not.toContain("Hindi test");

    // A chat the person started themselves is told of none.
    await run();
    expect(String(model.doStreamCalls[1].prompt[1].content)).toBe("You are answering Ritu Sharma, Teacher.");
  });

  it("tells the model which document is open on the person's screen, after their line, and asks anyway when that read fails", async () => {
    const note = 'On screen: the person asked this on the page of "4-A marks, UT1 and UT2" (Rahat sheet), which they are editing now.';
    const screen = vi.fn(async () => note);
    const { model, run } = setup([{ text: "Done." }], { screen });
    await run({ words: "Put 18 in UT1 for the first child" });
    expect(screen).toHaveBeenCalledTimes(1);
    expect(model.doStreamCalls[0].prompt[0].content).toBe("RULES AND SCHOOL");
    expect(String(model.doStreamCalls[0].prompt[1].content)).toBe(`You are answering Ritu Sharma, Teacher.\n\n${note}`);

    // On any other page the note is left out.
    const elsewhere = setup([{ text: "Done." }], { screen: async () => null });
    await elsewhere.run();
    expect(String(elsewhere.model.doStreamCalls[0].prompt[1].content)).toBe("You are answering Ritu Sharma, Teacher.");

    // A failed read leaves only the note out, said in the log without the error's detail.
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const failed = setup([{ text: "Done." }], { screen: async () => Promise.reject(new Error("boom")) });
    const events = await failed.run();
    expect(events.at(-1)).toMatchObject({ type: "end", outcome: "done" });
    expect(String(failed.model.doStreamCalls[0].prompt[1].content)).toBe("You are answering Ritu Sharma, Teacher.");
    expect(logged.mock.calls).toEqual([["[agent/socket] the document on screen could not be read:", "boom"]]);
    logged.mockRestore();
  });

  describe("the person's skills", () => {
    const FRIDAY: ShelfSkill = {
      skillId: "skill-friday",
      versionId: "version-friday-2",
      n: 2,
      name: "Friday absences",
      steps: "List who in 4-A was absent twice or more this week\nDraft a note to each of their families",
      scope: "personal",
    };
    const shelfOf = (shelf: ShelfSkill[], versions: ShelfSkill[] = shelf): SocketDeps["skills"] & { asked: string[] } => {
      const asked: string[] = [];
      return {
        asked,
        shelf: async () => shelf,
        version: async (id) => {
          asked.push(id);
          return versions.find((v) => v.versionId === id) ?? null;
        },
      };
    };

    it("names the skills the person can say after their line, and stamps nothing when none is named", async () => {
      const { mem, model, run } = setup([{ text: "Nobody." }], { skills: shelfOf([FRIDAY]) });
      await run();
      expect(model.doStreamCalls[0].prompt[1]).toMatchObject({
        role: "system",
        content: expect.stringMatching(/^You are answering Ritu Sharma, Teacher\.\n\nThe person's skills, which they use by saying a skill's name: "Friday absences"\./),
      });
      expect(String(model.doStreamCalls[0].prompt[1].content)).not.toContain("This chat uses");
      expect(mem.runs[0].skillVersionId).toBeNull();
    });

    it("hands a skill the question names to its run with its steps, and stamps its version on the run", async () => {
      const { mem, model, run } = setup([{ text: "Two notes are waiting for you." }], { skills: shelfOf([FRIDAY]) });
      await run({ words: "Friday absences" });
      const person = String(model.doStreamCalls[0].prompt[1].content);
      expect(person).toContain('This chat uses the skill "Friday absences" (version 2).');
      expect(person).toContain("1. List who in 4-A was absent twice or more this week\n2. Draft a note to each of their families");
      expect(mem.runs[0].skillVersionId).toBe("version-friday-2");
    });

    it("keeps the chat's skill at the version it used for the chat's later questions, the same words each time", async () => {
      const newer = { ...FRIDAY, versionId: "version-friday-3", n: 3, steps: "Something else" };
      const shelf = [FRIDAY];
      const skills = { ...shelfOf([], [FRIDAY, newer]), shelf: async () => shelf };
      const { mem, model, run } = setup([{ text: "Two notes are waiting." }, { text: "Added Kavya." }], { skills });
      await run({ words: "do my friday absences" });
      expect(mem.runs[0].skillVersionId).toBe("version-friday-2");
      // The skill is edited to version 3 in between; this chat keeps version 2.
      shelf.splice(0, 1, newer);
      await run({ chatId: mem.chats[0].id, words: "Add Kavya too" });
      expect(skills.asked).toEqual(["version-friday-2"]);
      expect(mem.runs[1].skillVersionId).toBe("version-friday-2");
      const later = String(model.doStreamCalls[1].prompt[1].content);
      expect(later).toContain("(version 2)");
      expect(later).toContain("1. List who in 4-A was absent");
    });

    it("keeps the chat's version when the person names the same skill again after it changed, and takes another skill named in the chat at its version in use", async () => {
      const newer = { ...FRIDAY, versionId: "version-friday-3", n: 3, steps: "Something else" };
      const ptm: ShelfSkill = { ...FRIDAY, skillId: "skill-ptm", versionId: "version-ptm-1", n: 1, name: "PTM slips", steps: "Print the PTM slips for 4-A" };
      const shelf = [FRIDAY, ptm];
      const skills = { ...shelfOf([], [FRIDAY, newer, ptm]), shelf: async () => shelf };
      const { mem, model, run } = setup([{ text: "Two notes." }, { text: "Again." }, { text: "Slips." }], { skills });
      await run({ words: "Friday absences" });
      shelf.splice(0, 1, newer);
      await run({ chatId: mem.chats[0].id, words: "Friday absences again, for 4-B" });
      expect(mem.runs[1].skillVersionId).toBe("version-friday-2");
      expect(String(model.doStreamCalls[1].prompt[1].content)).toContain('This chat uses the skill "Friday absences" (version 2).');
      await run({ chatId: mem.chats[0].id, words: "Now PTM slips" });
      expect(mem.runs[2].skillVersionId).toBe("version-ptm-1");
      expect(String(model.doStreamCalls[2].prompt[1].content)).toContain('This chat uses the skill "PTM slips" (version 1).');
    });

    it("drops a chat's skill once it is no longer in use", async () => {
      const { mem, model, run } = setup([{ text: "Done." }, { text: "Here." }], { skills: shelfOf([FRIDAY], []) });
      await run({ words: "Friday absences" });
      await run({ chatId: mem.chats[0].id, words: "And next week?" });
      expect(mem.runs[1].skillVersionId).toBeNull();
      expect(String(model.doStreamCalls[1].prompt[1].content)).not.toContain("This chat uses");
    });

    it("records a run as following its skill only when it did the skill's job, not when it only talked about the skill", async () => {
      const mySkills = { name: "my_skills", does: "read" as const, description: "The person's skills.", input: z.object({}), run: async () => ({ output: { skills: ["Friday absences"] }, line: "1 skill" }) };
      // A step of the skill's own job: a use.
      const used = setup([{ calls: [{ name: "read_absences", input: { section: "4-A" } }] }, { text: "Aarav was absent." }], { skills: shelfOf([FRIDAY]) });
      await used.run({ words: "Friday absences" });
      expect(used.mem.runs[0]).toMatchObject({ skillVersionId: "version-friday-2", end: { followedSkill: true } });
      // Only the skill tools (changing it, reading it): stamped, so the chat keeps its skill, but no use.
      const talked = setup([{ calls: [{ name: "my_skills", input: {} }] }, { text: "It has two steps." }], { skills: shelfOf([FRIDAY]) });
      await talked.run({ words: "What does my Friday absences skill do?", tools: [mySkills, absences] });
      expect(talked.mem.runs[0]).toMatchObject({ skillVersionId: "version-friday-2", end: { followedSkill: false } });
      // Putting the skill on a schedule: no use either; each run of the task is one.
      const scheduleTask = { name: "schedule_task", does: "draft" as const, description: "Schedule it.", input: z.object({}), run: async () => ({ output: { proposed: true }, line: "Card waiting" }) };
      const scheduled = setup([{ calls: [{ name: "schedule_task", input: {} }] }, { text: "It is on a card." }], { skills: shelfOf([FRIDAY]) });
      await scheduled.run({ words: "Run my Friday absences skill every Friday at 2 pm", tools: [scheduleTask, absences] });
      expect(scheduled.mem.runs[0]).toMatchObject({ skillVersionId: "version-friday-2", end: { followedSkill: false } });
      // Words only, or no skill at all: no use.
      const words = setup([{ text: "For which Section?" }], { skills: shelfOf([FRIDAY]) });
      await words.run({ words: "Friday absences" });
      expect(words.mem.runs[0].end).toMatchObject({ followedSkill: false });
      const none = setup([{ calls: [{ name: "read_absences", input: { section: "4-A" } }] }, { text: "Aarav." }], { skills: shelfOf([FRIDAY]) });
      await none.run();
      expect(none.mem.runs[0]).toMatchObject({ skillVersionId: null, end: { followedSkill: false } });
    });

    it("counts a use whose job had begun when the person left mid-answer", async () => {
      const mem = memoryRecords();
      const answer = ask(
        { asker: ASKER, words: "Friday absences", requestKey: "leaving-skill", tools: [absences] },
        {
          records: mem.records,
          briefing: async () => ({ cached: "R", person: "P" }),
          adapterFor: () => ({ ...anthropicAdapter, model: () => standInModel([{ calls: [{ name: "read_absences", input: { section: "4-A" } }] }, { text: "Aarav was absent on Monday and Tuesday, and" }]) }),
          router: standInRouter("job").router,
          skills: shelfOf([FRIDAY]),
          now: () => AT,
        },
      );
      for (let e = await answer.next(); !e.done && e.value.type !== "text"; e = await answer.next());
      await answer.return(undefined);
      expect(mem.runs[0]).toMatchObject({ skillVersionId: "version-friday-2", end: { outcome: "cancelled", followedSkill: true } });
    });

    it("hands a scheduled task's run the version of its skill in use now, as a job, whatever its words name", async () => {
      const newer = { ...FRIDAY, versionId: "version-friday-3", n: 3, steps: "List who in 4-A was absent this week\nDraft a note to each family" };
      const inUse: string[] = [];
      const skills = { ...shelfOf([FRIDAY]), inUse: async (id: string) => (inUse.push(id), id === FRIDAY.skillId ? newer : null) };
      const { mem, model, run } = setup([{ text: "Two notes are waiting for you." }], { read: "fact", skills });
      await run({ words: "Tell me who was absent this week", scheduled: { taskId: "task-friday", title: "Friday absences", skillId: FRIDAY.skillId } });
      expect(inUse).toEqual([FRIDAY.skillId]);
      const person = String(model.doStreamCalls[0].prompt[1].content);
      expect(person).toContain(`This is one of the person's scheduled tasks, and it follows their skill "Friday absences" (version 3). Follow its steps in order`);
      expect(person).toContain("1. List who in 4-A was absent this week\n2. Draft a note to each family");
      expect(mem.runs[0]).toMatchObject({ skillVersionId: "version-friday-3", scheduledTaskId: "task-friday", kind: "fact", model: RAHAT_BAR_MODEL, effort: "medium" });

      // Its skill stopped since: the words are answered without it.
      const gone = setup([{ text: "Nobody was absent." }], { skills: { ...shelfOf([]), inUse: async () => null } });
      await gone.run({ words: "Tell me who was absent this week", scheduled: { taskId: "task-friday", title: "Friday absences", skillId: FRIDAY.skillId } });
      expect(gone.mem.runs[0].skillVersionId).toBeNull();
      expect(String(gone.model.doStreamCalls[0].prompt[1].content)).not.toContain("scheduled tasks");
    });

    it("never matches a page for a question that names a skill, and gives it at least a job's model and effort", async () => {
      const asked: string[] = [];
      const pages: SocketDeps["pages"] = async (words) => {
        asked.push(words);
        return { href: "/dev-school/sections/s-4a/attendance", title: "4-A register" };
      };
      const { mem, run } = setup([{ text: "Two notes." }], { read: "go", pages, skills: shelfOf([FRIDAY]) });
      const events = await run({ words: "Friday absences" });
      expect(asked).toEqual([]);
      expect(events.some((e) => e.type === "go")).toBe(false);
      // The router's own reading is kept on record; the pick is a job's.
      expect(mem.runs[0]).toMatchObject({ routedBy: "router", kind: "go", model: RAHAT_BAR_MODEL, effort: "medium" });

      const long = setup([{ text: "Here." }], { read: "long", skills: shelfOf([FRIDAY]) });
      await long.run({ words: "Friday absences" });
      expect(long.mem.runs[0]).toMatchObject({ kind: "long", effort: "high" });
    });

    it("moves a chat on the light model up to Sonnet when a question names a skill", async () => {
      const { mem, run } = setup([{ text: "Yes." }], { read: "fact", skills: shelfOf([FRIDAY]) });
      await run({ words: "Is Aarav here today?" });
      await run({ chatId: mem.chats[0].id, words: "Friday absences" });
      expect(mem.runs[1]).toMatchObject({ routedBy: "router", model: RAHAT_BAR_MODEL, effort: "medium" });
    });

    describe("the habits engine's offers", () => {
      // The questions are asked on Wednesday 4 November 2026 (AT).
      const WEDNESDAY = { key: "draft_notice+section_attendance|3", tools: ["draft_notice", "section_attendance"], weekday: 3, days: 3, outOf: 4 };
      const FRIDAYS = { ...WEDNESDAY, key: "draft_notice|5", tools: ["draft_notice"], weekday: 5 };
      const offering = (offers: () => Promise<SkillOffer[]>, shelf: ShelfSkill[] = []) => ({ ...shelfOf(shelf), offers });

      it("tells Rahat about the offers of the question's weekday after the person's line, and not the others", async () => {
        const { model, run } = setup([{ text: "Nobody." }], { skills: offering(async () => [WEDNESDAY, FRIDAYS]) });
        await run();
        const person = String(model.doStreamCalls[0].prompt[1].content);
        expect(person).toMatch(/^You are answering Ritu Sharma, Teacher\.\n\nThe person often does the same job with you/);
        expect(person).toContain('(offer "draft_notice+section_attendance|3")');
        expect(person).not.toContain("draft_notice|5");
      });

      it("says nothing of offers on a day with none, or in a chat that follows a skill", async () => {
        const none = setup([{ text: "Nobody." }], { skills: offering(async () => [FRIDAYS]) });
        await none.run();
        expect(String(none.model.doStreamCalls[0].prompt[1].content)).toBe("You are answering Ritu Sharma, Teacher.");

        const asked = vi.fn(async () => [WEDNESDAY]);
        const skilled = setup([{ text: "Two notes." }], { skills: offering(asked, [FRIDAY]) });
        await skilled.run({ words: "Friday absences" });
        expect(String(skilled.model.doStreamCalls[0].prompt[1].content)).not.toContain("often does the same job");
        expect(asked).not.toHaveBeenCalled();
      });

      it("answers a short question at a job's model and effort while an offer is open, since it may be that job", async () => {
        // The browser check of 5 November 2026: read as a count, at its low
        // effort, the register was proposed and the offer never made.
        const count = setup([{ text: "Here." }], { read: "count", skills: offering(async () => [WEDNESDAY]) });
        await count.run({ words: "Mark 8-A's register for today: Meera present, Rohan absent" });
        expect(count.mem.runs[0]).toMatchObject({ routedBy: "router", kind: "count", model: RAHAT_BAR_MODEL, effort: "medium" });

        const fact = setup([{ text: "Yes." }], { read: "fact", skills: offering(async () => [WEDNESDAY]) });
        await fact.run({ words: "Is Meera here today?" });
        expect(fact.mem.runs[0]).toMatchObject({ kind: "fact", model: RAHAT_BAR_MODEL, effort: "medium" });

        const long = setup([{ text: "Here." }], { read: "long", skills: offering(async () => [WEDNESDAY]) });
        await long.run({ words: "How is 8-A doing this term?" });
        expect(long.mem.runs[0]).toMatchObject({ kind: "long", effort: "high" });

        // No offer today: the router's own pick.
        const none = setup([{ text: "Yes." }], { read: "fact", skills: offering(async () => [FRIDAYS]) });
        await none.run({ words: "Is Meera here today?" });
        expect(none.mem.runs[0]).toMatchObject({ kind: "fact", model: RAHAT_BAR_LIGHT_MODEL, effort: "low" });
      });

      it("moves a chat on the light model up to a job's pick while an offer is open", async () => {
        let open = false;
        const { mem, run } = setup([{ text: "Yes." }, { text: "Here." }], { read: "fact", skills: offering(async () => (open ? [WEDNESDAY] : [])) });
        await run({ words: "Is Meera here today?" });
        open = true;
        await run({ chatId: mem.chats[0].id, words: "And Rohan?" });
        expect(mem.runs[1]).toMatchObject({ routedBy: "router", model: RAHAT_BAR_MODEL, effort: "medium" });
      });

      it("answers without the note when the offers cannot be read", async () => {
        const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
        const { mem, model, run } = setup([{ text: "Nobody." }], {
          skills: offering(async () => {
            throw new Error("offers read failed");
          }),
        });
        await run();
        expect(String(model.doStreamCalls[0].prompt[1].content)).toBe("You are answering Ritu Sharma, Teacher.");
        expect(mem.runs[0].end).toMatchObject({ outcome: "done" });
        expect(quiet).toHaveBeenCalledWith("[rahat] the skill offers could not be read:", "offers read failed");
        quiet.mockRestore();
      });
    });

    it("stops before any record when the skills cannot be read", async () => {
      const { mem, run } = setup([{ text: "Here." }], {
        skills: {
          shelf: async () => {
            throw new Error("skills read failed");
          },
          version: async () => null,
        },
      });
      await expect(run({ words: "Friday absences" })).rejects.toThrow("skills read failed");
      expect(mem.runs).toHaveLength(0);
      expect(mem.chats).toHaveLength(0);
    });
  });

  it("goes on at medium on the chat's own model when JEV does not answer a later question", async () => {
    const { mem, run } = setup([{ text: "Yes." }], { read: (words) => (words.startsWith("Is") ? "fact" : null) });
    await run({ words: "Is Aarav here today?" });
    await run({ chatId: mem.chats[0].id, words: "Draft a note to his parents." });
    expect(mem.runs[1]).toMatchObject({ routedBy: "chat", kind: null, model: RAHAT_BAR_LIGHT_MODEL, effort: "medium" });
  });

  it("refuses a chat that is not the person's, an empty question and a question past 4,000 characters", async () => {
    const { mem, run } = setup([{ text: "Hello." }]);
    await run();
    const theirs = mem.chats[0].id;
    const other = memoryRecords();
    for await (const e of ask(
      { asker: { ...ASKER, userId: "user-someone-else" }, words: "Hello", chatId: theirs, requestKey: "k" },
      { records: mem.records, briefing: async () => ({ cached: "", person: "" }), adapterFor: () => anthropicAdapter, router: standInRouter("job").router },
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

  it("streams Rahat's own line as each lookup starts, and Claude's notes between lookups, keeping neither with the answer", async () => {
    const { mem, model, run } = setup([
      { calls: [{ name: "read_absences", input: { section: "4-A" } }], note: "Let me check 4-A's register." },
      { calls: [{ name: "section_attendance", input: { section: "4-A", from: "2026-11-04", to: "2026-11-04" } }] },
      { text: "Aarav Sharma is absent in 4-A today." },
    ]);
    const attendance: AnyRahatTool = { ...absences, name: "section_attendance", input: z.object({ section: z.string(), from: z.string(), to: z.string() }) };
    const events = await run({ tools: [absences, attendance] });
    expect(events.filter((e) => e.type === "doing" || e.type === "note")).toEqual([
      { type: "note", text: "Let me check 4-A's register." },
      // A tool with no line of its own keeps the old words; a real one says what it reads, today at the school in India.
      { type: "doing", line: "Rahat is looking…" },
      { type: "doing", line: "Reading 4-A's register for today…" },
    ]);
    expect(mem.messages[1].body).toBe("Aarav Sharma is absent in 4-A today.");
    expect(JSON.stringify(mem.messages[1].parts)).not.toContain("Reading 4-A");
    expect(JSON.stringify(mem.messages[1].parts)).not.toContain("Let me check");
    expect(model.doStreamCalls[0].providerOptions).toBeUndefined();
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

  it("keeps a card a tool proposes with its step, before the model goes on, and streams it with Rahat's words", async () => {
    const diary: AnyRahatTool = {
      name: "add_to_diary",
      does: "draft",
      description: "Proposes a diary entry as a card.",
      input: z.object({ words: z.string(), dueOn: z.string().nullable() }),
      run: async (input: { words: string; dueOn: string | null }) => ({
        output: { waiting: "A card is waiting." },
        line: "Card waiting: add to diary",
        card: { tool: "add_to_diary", title: "Add to your diary", proposal: input, cannotUndo: false },
      }),
    };
    const { mem, run } = setup([
      { calls: [{ name: "add_to_diary", input: { words: "Call Aarav's mother", dueOn: "2026-11-06" } }] },
      { text: "Approve the card and it goes in your diary for Friday." },
    ]);
    const events = await run({ words: "Remind me to call Aarav's mother on Friday", tools: [diary] });

    const [chat] = mem.chats;
    expect(mem.cards).toEqual([
      expect.objectContaining({ userId: ASKER.userId, schoolId: ASKER.schoolId, side: "staff", runId: mem.runs[0].id, chatId: chat.id, tool: "add_to_diary", title: "Add to your diary", proposal: { words: "Call Aarav's mother", dueOn: "2026-11-06" }, cannotUndo: false }),
    ]);
    // The proposing step is a draft: only the carrying out, after Approve, is a change.
    expect(mem.steps).toEqual([expect.objectContaining({ tool: "add_to_diary", does: "draft", result: "Card waiting: add to diary" })]);
    const cards = events.filter((e) => e.type === "card");
    expect(cards).toEqual([
      {
        type: "card",
        card: {
          id: mem.cards[0].id,
          runId: mem.runs[0].id,
          tool: "add_to_diary",
          title: "Add to your diary",
          proposal: { words: "Call Aarav's mother", dueOn: "2026-11-06" },
          final: null,
          edited: false,
          cannotUndo: false,
          state: "waiting",
          failed: null,
          expiresAt: mem.cards[0].expiresAt,
          change: null,
        },
      },
    ]);
    // Streamed before Rahat's words about it, and before the end.
    const at = (type: string) => events.findIndex((e) => e.type === type);
    expect(at("card")).toBeLessThan(at("text"));
    expect(at("card")).toBeLessThan(at("end"));
    expect(events.at(-1)).toEqual({ type: "end", outcome: "done", notice: null });
  });

  describe("a change the person's own words decided, set at once", () => {
    const REMINDER = { words: "Call Aarav's mother", on: "2026-11-06", at: "4 pm", repeats: null };
    const reminder = (setAtOnce: boolean): AnyRahatTool => ({
      name: "set_reminder",
      does: "draft",
      description: "Sets a reminder.",
      input: z.object({}),
      run: async () => ({
        output: { waiting: "A card is waiting." },
        line: "Reminder to set",
        card: { tool: "set_reminder", title: "Set a reminder", proposal: REMINDER, cannotUndo: false, setAtOnce },
      }),
    });
    const doneCard = (id: string): ShownCard => ({
      id,
      runId: "run",
      tool: "set_reminder",
      title: "Set a reminder",
      proposal: REMINDER,
      final: REMINDER,
      edited: false,
      cannotUndo: false,
      state: "done",
      failed: null,
      expiresAt: "2026-11-11T04:30:00.000Z",
      change: { stepId: "step-1", summary: "Set a reminder: Call Aarav's mother", doneAt: AT.toISOString(), undo: null },
    });

    it("carries out the card as soon as it is kept, streams it done, and tells the model it is done", async () => {
      const decided: string[] = [];
      const { mem, model, run } = setup([{ calls: [{ name: "set_reminder", input: {} }] }, { text: "I've set it for Friday at 4 pm." }], {
        setAtOnce: async (cardId) => {
          decided.push(cardId);
          return { card: doneCard(cardId), words: null };
        },
      });
      const events = await run({ words: "Remind me to call Aarav's mother on Friday at 4 pm", tools: [reminder(true)] });
      expect(decided).toEqual([mem.cards[0].id]);
      expect(events.filter((e) => e.type === "card")).toEqual([{ type: "card", card: doneCard(mem.cards[0].id) }]);
      const toModel = JSON.stringify(model.doStreamCalls[1].prompt);
      expect(toModel).toContain(JSON.stringify(CARD_SET_AT_ONCE).slice(1, -1));
      expect(toModel).not.toContain("A card is waiting.");
      // The replay keeps what the model read.
      expect(mem.messages[1].parts).toEqual([expect.objectContaining({ type: "step", tool: "set_reminder", output: { done: CARD_SET_AT_ONCE } })]);
    });

    it("tells the model what it made beside \"it is done\" and puts a button to it under the answer, only once it is done", async () => {
      const DOC = "dddddddd-0000-4000-8000-0000000000d1";
      const told = { documentId: DOC, title: "PTM circular" };
      const link = { href: `/dev-school/workspace/${DOC}`, title: "Open PTM circular" };
      const made = setup([{ calls: [{ name: "set_reminder", input: {} }] }, { text: "I've made the PTM circular in My documents." }], {
        setAtOnce: async (cardId) => ({ card: doneCard(cardId), words: null, told, link }),
      });
      const events = await made.run({ tools: [reminder(true)] });
      expect(made.mem.messages[1].parts).toEqual([
        expect.objectContaining({ type: "step", output: { documentId: DOC, title: "PTM circular", done: CARD_SET_AT_ONCE } }),
        { type: "link", ...link },
      ]);
      expect(events.filter((e) => e.type === "link")).toEqual([{ type: "link", link }]);

      const refused = setup([{ calls: [{ name: "set_reminder", input: {} }] }, { text: "I couldn't." }], {
        setAtOnce: async (cardId) => ({ card: { ...doneCard(cardId), state: "failed", failed: "refused", change: null }, words: "Not made.", told, link }),
      });
      const none = await refused.run({ tools: [reminder(true)] });
      expect(none.filter((e) => e.type === "link")).toEqual([]);
      expect(JSON.stringify(refused.model.doStreamCalls[1].prompt)).not.toContain(DOC);
    });

    it("tells the model why when it could not be carried out", async () => {
      const { model, run } = setup([{ calls: [{ name: "set_reminder", input: {} }] }, { text: "That time has passed." }], {
        setAtOnce: async (cardId) => ({ card: { ...doneCard(cardId), state: "failed", failed: "past", change: null }, words: "That time has passed." }),
      });
      const events = await run({ tools: [reminder(true)] });
      expect(events.filter((e) => e.type === "card").map((e) => (e as { card: ShownCard }).card.state)).toEqual(["failed"]);
      expect(JSON.stringify(model.doStreamCalls[1].prompt)).toContain('"notDone":"That time has passed."');
    });

    it("leaves the card waiting for Approve when it was not decided, when the change waits by its nature, and in a run Rahat's clock started", async () => {
      let calls = 0;
      const setAtOnce: SocketDeps["setAtOnce"] = async () => {
        calls += 1;
        return null;
      };
      const notDecided = setup([{ calls: [{ name: "set_reminder", input: {} }] }, { text: "Here it is." }], { setAtOnce });
      const a = await notDecided.run({ tools: [reminder(true)] });
      expect(calls).toBe(1);
      expect(a.filter((e) => e.type === "card").map((e) => (e as { card: ShownCard }).card.state)).toEqual(["waiting"]);
      expect(JSON.stringify(notDecided.model.doStreamCalls[1].prompt)).toContain("A card is waiting.");

      const repeating = setup([{ calls: [{ name: "set_reminder", input: {} }] }, { text: "Here it is." }], { setAtOnce });
      await repeating.run({ tools: [reminder(false)] });
      expect(calls).toBe(1);

      const scheduled = setup([{ calls: [{ name: "set_reminder", input: {} }] }, { text: "Here it is." }], { setAtOnce });
      const c = await scheduled.run({ tools: [reminder(true)], scheduled: { taskId: "task-friday", title: "Friday" } });
      expect(calls).toBe(1);
      expect(c.filter((e) => e.type === "card").map((e) => (e as { card: ShownCard }).card.state)).toEqual(["waiting"]);

      // Nor a card in work Rahat prepares ahead (R12).
      const ahead = setup([{ calls: [{ name: "set_reminder", input: {} }] }, { text: "Here it is." }], { setAtOnce });
      const d = await ahead.run({ tools: [reminder(true)], ahead: { title: "Reply", note: "Preparing.", startedBy: "on_arrival" } });
      expect(calls).toBe(1);
      expect(d.filter((e) => e.type === "card").map((e) => (e as { card: ShownCard }).card.state)).toEqual(["waiting"]);
    });
  });

  describe("buttons to the person's own pages", () => {
    const linking = (links: { href: string; title: string; first?: true }[], name = "read_notices"): AnyRahatTool => ({
      name,
      does: "read",
      description: "The family's notices.",
      input: z.object({}),
      run: async () => ({ output: { notices: 1 }, line: "1 notice", links }),
    });

    it("streams a read's buttons under the answer, keeps them with it, and never replays them", async () => {
      const tool = linking([{ href: "/parent/notices/n-1", title: "Notice: Trip forms" }]);
      const { mem, run } = setup([{ calls: [{ name: "read_notices", input: {} }] }, { text: "The trip form needs your Done by Friday." }]);
      const events = await run({ words: "Anything I need to do?", tools: [tool] });

      const link = { href: "/parent/notices/n-1", title: "Notice: Trip forms" };
      expect(events.filter((e) => e.type === "link")).toEqual([{ type: "link", link }]);
      // Under the words, before the end.
      const at = (type: string) => events.findIndex((e) => e.type === type);
      expect(at("link")).toBeGreaterThan(events.findLastIndex((e) => e.type === "text"));
      expect(at("link")).toBeLessThan(at("end"));
      expect(mem.messages[1].parts).toEqual([expect.objectContaining({ type: "step", tool: "read_notices" }), { type: "link", ...link }]);
      // The next question's replay holds the tool call, not the button.
      expect((await mem.records.history(mem.chats[0].id))[1].parts).toEqual([expect.objectContaining({ type: "step" })]);
    });

    it("keeps each page once, at most three, and only paths on Rahat's own site", async () => {
      const tool = linking([
        { href: "/parent/notices/n-1", title: "Notice: One" },
        { href: "/parent/notices/n-1", title: "Notice: One again" },
        { href: "https://evil.example/x", title: "Another site" },
        { href: "//evil.example/x", title: "Another site" },
        { href: "/\\evil.example", title: "Another site" },
        { href: "/parent/notices/n-2", title: "  " },
        { href: "/parent/notices/n-3", title: "Notice: Three" },
        { href: "/parent/calendar", title: "Open the school calendar" },
        { href: "/parent/guide", title: "Welcome guide" },
      ]);
      const { run } = setup([{ calls: [{ name: "read_notices", input: {} }] }, { text: "Here they are." }]);
      const events = await run({ tools: [tool] });
      expect(events.filter((e) => e.type === "link").map((e) => (e as { link: { href: string } }).link.href)).toEqual(["/parent/notices/n-1", "/parent/notices/n-3", "/parent/calendar"]);
    });

    it("shows a button the words point to first, even after three quicker reads' buttons", async () => {
      // 11 November 2026: a parent's kept answer said "the button below asks Tarun", but the
      // notices and calendar reads, run beside it, finished first and filled the three places.
      const reads = linking([
        { href: "/parent/notices/n-1", title: "Notice: Annual day forms" },
        { href: "/parent/calendar", title: "Open your calendar" },
        { href: "/parent/school-calendar", title: "Open the school calendar" },
      ]);
      const kept = linking([{ href: "/parent/messages/new?child=c-1&to=staff:s-1&kept=k-1", title: "Not what you asked? Ask Tarun", first: true }], "kept_answer");
      const { mem, run } = setup([{ calls: [{ name: "read_notices", input: {} }, { name: "kept_answer", input: {} }] }, { text: "Tarun answered this for the parents of 4-A today." }]);
      const events = await run({ tools: [reads, kept] });
      const shown = events.filter((e) => e.type === "link").map((e) => (e as { link: { href: string; title: string } }).link);
      expect(shown.map((l) => l.title)).toEqual(["Not what you asked? Ask Tarun", "Notice: Annual day forms", "Open your calendar"]);
      // What the browser and the record get is the page and its title alone.
      expect(shown[0]).toEqual({ href: "/parent/messages/new?child=c-1&to=staff:s-1&kept=k-1", title: "Not what you asked? Ask Tarun" });
      expect(mem.messages[1].parts.filter((p) => p.type === "link")[0]).toEqual({ type: "link", href: "/parent/messages/new?child=c-1&to=staff:s-1&kept=k-1", title: "Not what you asked? Ask Tarun" });
    });

    it("orders the buttons with those the words point to first, three at most", () => {
      const a = { href: "/a", title: "A" };
      const b = { href: "/b", title: "B" };
      const c = { href: "/c", title: "C" };
      const k = { href: "/k", title: "K", first: true as const };
      expect(buttonsShown([a, b, c, k])).toEqual([{ href: "/k", title: "K" }, a, b]);
      expect(buttonsShown([a, b])).toEqual([a, b]);
      expect(buttonsShown([])).toEqual([]);
    });

    it("shows no button when Rahat could not answer", async () => {
      const tool = linking([{ href: "/parent/calendar", title: "Open the school calendar" }]);
      const { mem, run } = setup([{ calls: [{ name: "read_notices", input: {} }] }, { down: true }]);
      const events = await run({ tools: [tool] });
      expect(events.some((e) => e.type === "link")).toBe(false);
      expect(events.at(-1)).toEqual({ type: "end", outcome: "unavailable", notice: CANT_ANSWER });
      expect(mem.messages[1].parts.some((p) => p.type === "link")).toBe(false);
    });
  });

  it("ends the run, with nothing more from the model, when a card cannot be kept", async () => {
    const diary: AnyRahatTool = {
      name: "add_to_diary",
      does: "draft",
      description: "Proposes a diary entry as a card.",
      input: z.object({ words: z.string() }),
      run: async () => ({ output: { waiting: "A card is waiting." }, line: "Card waiting", card: { tool: "add_to_diary", title: "Add to your diary", proposal: {}, cannotUndo: false } }),
    };
    const { mem, run } = setup([{ calls: [{ name: "add_to_diary", input: { words: "Call" } }] }, { text: "Done!" }]);
    mem.records.addCard = async () => {
      throw new Error("refused");
    };
    const events = await run({ tools: [diary] });
    expect(mem.runs[0].end).toMatchObject({ outcome: "failed", reason: "step_not_recorded" });
    expect(events.filter((e) => e.type === "card")).toEqual([]);
    expect(events.at(-1)).toEqual({ type: "end", outcome: "failed", notice: CANT_ANSWER });
  });

  it("ends the run cancelled when the person leaves the page mid-answer", async () => {
    const mem = memoryRecords();
    const answer = ask(
      { asker: ASKER, words: "Tell me everything.", requestKey: "leaving" },
      {
        records: mem.records,
        briefing: async () => ({ cached: "R", person: "P" }),
        adapterFor: () => ({ ...anthropicAdapter, model: () => standInModel([{ text: "A long answer that the person does not wait for." }]) }),
        router: standInRouter("long").router,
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

  it("puts each question back behind the effort note it was asked with", () => {
    const history = [
      { author: "person" as const, body: "Who is absent?", parts: [], effort: "low" },
      { author: "rahat" as const, body: "Aarav.", parts: [] },
      { author: "person" as const, body: "Thanks.", parts: [], effort: null },
    ];
    expect(replay(history, new Set(), anthropicAdapter.effortNote)).toEqual([
      note("low"),
      { role: "user", content: "Who is absent?" },
      { role: "assistant", content: "Aarav." },
      { role: "user", content: "Thanks." },
    ]);
  });
});
