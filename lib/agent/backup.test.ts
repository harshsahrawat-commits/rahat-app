import { describe, expect, it } from "vitest";
import { z } from "zod";
import { RAHAT_BAR_BACKUP_MODEL, RAHAT_BAR_MODEL } from "@/lib/ai-models";
import { anthropicAdapter } from "./adapters/anthropic";
import { openaiAdapter } from "./adapters/openai";
import type { Adapter, Provider } from "./adapters";
import { backupRequestKey, barBackup, HANDED_TO_BACKUP, type Backup } from "./backup";
import { claudeHealth, OPEN_FOR_MS, type ClaudeHealth } from "./claude-health";
import { memoryRecords } from "./records-in-memory";
import { ask, CANT_ANSWER, ROADBLOCK, STOPPED, type AskInput, type SocketDeps, type SocketEvent } from "./socket";
import { standInModel, standInRouter, type StandInTurn } from "./stand-in";
import type { AnyRahatTool } from "./tools";

const ASKER = { userId: "user-ritu", schoolId: "school-dev", side: "staff" as const, staffId: "staff-ritu" };
const AT = new Date("2026-11-05T04:30:00Z");
const BACKUP: Backup = { model: RAHAT_BAR_BACKUP_MODEL, only: false };

const absences: AnyRahatTool = {
  name: "read_absences",
  does: "read",
  description: "The children of a Section absent on a day.",
  input: z.object({ section: z.string() }),
  run: async ({ section }: { section: string }) => ({ output: { section, absent: ["Aarav Sharma"] }, line: "1 child absent" }),
};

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

/** Claude and the backup, each playing its own script, behind their own vendor's marks. */
function setup(
  claudeTurns: StandInTurn[],
  backupTurns: StandInTurn[],
  over: {
    backup?: Backup | null;
    briefing?: () => Promise<{ cached: string; person: string }>;
    skills?: SocketDeps["skills"];
    health?: ClaudeHealth;
    now?: () => Date;
  } = {},
) {
  const mem = memoryRecords();
  const claude = standInModel(claudeTurns);
  const openai = standInModel(backupTurns, RAHAT_BAR_BACKUP_MODEL);
  const adapters: Record<Provider, Adapter> = {
    anthropic: { ...anthropicAdapter, model: () => claude },
    openai: { ...openaiAdapter, model: () => openai },
  };
  let key = 0;
  const run = async (input: Partial<AskInput> = {}) => {
    const events: SocketEvent[] = [];
    for await (const e of ask(
      { asker: ASKER, words: "Who is absent in 4-A today?", requestKey: `key-${(key += 1)}`, tools: [absences], ...input },
      {
        records: mem.records,
        briefing: over.briefing ?? (async () => ({ cached: "RULES AND SCHOOL", person: "You are answering Ritu Sharma, Teacher." })),
        adapterFor: (p) => adapters[p],
        router: standInRouter("job").router,
        backup: over.backup === undefined ? BACKUP : over.backup,
        skills: over.skills,
        health: over.health,
        now: over.now ?? (() => AT),
      },
    )) {
      events.push(e);
    }
    return events;
  };
  return { mem, claude, openai, run };
}

const said = (events: SocketEvent[]) => events.flatMap((e) => (e.type === "text" ? [e.text] : [])).join("");
const types = (events: SocketEvent[]) => events.map((e) => e.type).filter((t, i, all) => t !== "text" || all[i - 1] !== "text");

describe("the hand switch", () => {
  it("stands the backup by whenever OpenAI's key is there, unless the switch is off", () => {
    expect(barBackup({ OPENAI_API_KEY: "sk-test" })).toEqual({ model: RAHAT_BAR_BACKUP_MODEL, only: false });
    expect(barBackup({ OPENAI_API_KEY: "sk-test", RAHAT_BAR_BACKUP: " On " })).toEqual({ model: RAHAT_BAR_BACKUP_MODEL, only: false });
    expect(barBackup({ OPENAI_API_KEY: "sk-test", RAHAT_BAR_BACKUP: "ONLY" })).toEqual({ model: RAHAT_BAR_BACKUP_MODEL, only: true });
    expect(barBackup({ OPENAI_API_KEY: "sk-test", RAHAT_BAR_BACKUP: "off" })).toBeNull();
    // With no key there is no backup, whatever the switch says.
    expect(barBackup({ RAHAT_BAR_BACKUP: "only" })).toBeNull();
    expect(barBackup({ OPENAI_API_KEY: "  " })).toBeNull();
  });
});

describe("the backup run's request key", () => {
  it("is a UUID made from the question's own key, the same each time and different from it", () => {
    const key = "5b0e2f4c-8a1d-4c3e-9f70-1a2b3c4d5e6f";
    expect(backupRequestKey(key)).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(backupRequestKey(key)).toBe(backupRequestKey(key));
    expect(backupRequestKey(key)).not.toBe(key);
    expect(backupRequestKey("another")).not.toBe(backupRequestKey(key));
  });
});

describe("the backup answering when Claude cannot", () => {
  it("answers in a run of its own when Claude is down, with no roadblock line, and keeps the chat on Claude's model", async () => {
    const { mem, claude, openai, run } = setup([{ down: true }], [{ text: "Aarav Sharma is absent in 4-A today.", usage: { input: 1000, output: 100 } }]);
    const events = await run();

    expect(types(events)).toEqual(["start", "start", "text", "end"]);
    expect(said(events)).toBe("Aarav Sharma is absent in 4-A today.");
    expect(events.at(-1)).toEqual({ type: "end", outcome: "done", notice: null });
    expect(claude.doStreamCalls).toHaveLength(1);
    expect(openai.doStreamCalls).toHaveLength(1);

    const [chat] = mem.chats;
    expect(chat.model).toBe(RAHAT_BAR_MODEL);
    const [mine, backup] = mem.runs;
    expect(events[0]).toEqual({ type: "start", chatId: chat.id, runId: mine.id });
    expect(events[1]).toEqual({ type: "start", chatId: chat.id, runId: backup.id });
    // Claude's run ends as handed over; the backup's holds the answer and its cost.
    expect(mine).toMatchObject({ provider: "anthropic", model: RAHAT_BAR_MODEL, effort: "medium", requestKey: "key-1" });
    expect(mine.end).toMatchObject({ outcome: "unavailable", reason: HANDED_TO_BACKUP, stepCount: 0, costUsd: 0, firstTextAt: null });
    expect(backup).toMatchObject({ chatId: chat.id, provider: "openai", model: RAHAT_BAR_BACKUP_MODEL, effort: "medium", kind: "job", routedBy: "router", requestKey: backupRequestKey("key-1") });
    // 1,000 × $1 + 100 × $5, per million.
    expect(backup.end).toMatchObject({ outcome: "done", reason: null, stepCount: 0, costUsd: 0.0015, firstTextAt: AT });
    expect(mem.messages.map((m) => [m.author, m.runId, m.body])).toEqual([
      ["person", mine.id, "Who is absent in 4-A today?"],
      ["rahat", backup.id, "Aarav Sharma is absent in 4-A today."],
    ]);
    expect(mem.messages[1].parts).toEqual([{ type: "took_over", runId: mine.id }]);
  });

  it("reads the backup the same opening and question, behind OpenAI's own effort note and cache marks", async () => {
    const { openai, run } = setup([{ down: true }], [{ text: "Nobody." }]);
    await run();
    const call = openai.doStreamCalls[0];
    expect(call.prompt[0]).toMatchObject({ role: "system", content: "RULES AND SCHOOL", providerOptions: { openai: { promptCacheBreakpoint: { mode: "explicit" } } } });
    expect(call.prompt[1]).toMatchObject({ role: "system", content: "You are answering Ritu Sharma, Teacher." });
    expect(call.prompt[2]).toEqual({ role: "system", content: "", providerOptions: { openai: { reasoningEffortUpdate: "medium" } } });
    expect(call.prompt[3]).toMatchObject({ role: "user", content: [{ type: "text", text: "Who is absent in 4-A today?" }] });
    expect(call.prompt).toHaveLength(4);
    expect(call.providerOptions?.openai?.reasoningEffort).toBeUndefined();
    expect(call.tools?.map((t) => t.name)).toEqual(["read_absences"]);
  });

  it("carries on from Claude's steps when Claude breaks off partway, and shows the roadblock line in place of Claude's words", async () => {
    const { mem, openai, run } = setup(
      [{ calls: [{ name: "read_absences", input: { section: "4-A" } }] }, { breaksOff: "Aarav Sharma is abs" }],
      [{ text: "Aarav Sharma is absent in 4-A today." }],
    );
    const events = await run();

    expect(types(events)).toEqual(["start", "doing", "text", "start", "roadblock", "text", "end"]);
    expect(events.at(-1)).toEqual({ type: "end", outcome: "done", notice: null });
    // The backup reads Claude's step as the call and result it was, and does not read it again.
    const prompt = openai.doStreamCalls[0].prompt;
    expect(prompt.at(-3)).toMatchObject({ role: "user", content: [{ type: "text", text: "Who is absent in 4-A today?" }] });
    expect(prompt.at(-2)).toMatchObject({ role: "assistant", content: [{ type: "tool-call", toolCallId: "call-0-0", toolName: "read_absences", input: { section: "4-A" } }] });
    expect(prompt.at(-1)).toMatchObject({
      role: "tool",
      content: [{ type: "tool-result", toolCallId: "call-0-0", toolName: "read_absences", output: { type: "json", value: { section: "4-A", absent: ["Aarav Sharma"] } } }],
    });
    // Claude's half-written words are not handed on.
    expect(JSON.stringify(prompt)).not.toContain("Aarav Sharma is abs");
    const [mine, backup] = mem.runs;
    expect(mem.steps).toEqual([expect.objectContaining({ runId: mine.id, n: 1, tool: "read_absences" })]);
    expect(mine.end).toMatchObject({ outcome: "failed", reason: HANDED_TO_BACKUP, stepCount: 1, firstTextAt: AT });
    expect(backup.end).toMatchObject({ outcome: "done", reason: null, stepCount: 0 });
    // The answer is the backup's alone, and keeps Claude's step for the chat's next question.
    expect(mem.messages[1]).toMatchObject({ runId: backup.id, body: "Aarav Sharma is absent in 4-A today." });
    expect(mem.messages[1].parts).toEqual([
      { type: "step", callId: "call-0-0", tool: "read_absences", input: { section: "4-A" }, output: { section: "4-A", absent: ["Aarav Sharma"] } },
      { type: "took_over", runId: mine.id },
    ]);
  });

  it("keeps a card Claude proposed before failing, shows the roadblock line, and the backup does not propose it again", async () => {
    const { mem, openai, run } = setup(
      [{ calls: [{ name: "add_to_diary", input: { words: "Call Aarav's mother", dueOn: "2026-11-06" } }] }, { down: true }],
      [{ text: "Approve the card and it goes in your diary for Friday." }],
    );
    const events = await run({ words: "Remind me to call Aarav's mother on Friday", tools: [diary] });

    expect(types(events)).toEqual(["start", "doing", "card", "start", "roadblock", "text", "end"]);
    const [mine, backup] = mem.runs;
    expect(mem.cards).toEqual([expect.objectContaining({ runId: mine.id, tool: "add_to_diary" })]);
    expect(openai.doStreamCalls[0].prompt.at(-1)).toMatchObject({
      role: "tool",
      content: [{ type: "tool-result", toolName: "add_to_diary", output: { type: "json", value: { waiting: "A card is waiting." } } }],
    });
    expect(mine.end).toMatchObject({ outcome: "unavailable", reason: HANDED_TO_BACKUP, stepCount: 1 });
    // The answer names the run whose card it is, so the chat reads back with the card under it (chat-read.ts).
    expect(mem.messages[1].parts).toEqual([expect.objectContaining({ type: "step", tool: "add_to_diary" }), { type: "took_over", runId: mine.id }]);
    expect(backup.end).toMatchObject({ outcome: "done" });
  });

  it("counts a skill the question followed once, on the backup's run, when Claude's steps did its job", async () => {
    const friday = { skillId: "skill-friday", versionId: "version-friday-2", n: 2, name: "Friday absences", steps: "List who in 4-A was absent this week", scope: "personal" as const };
    const skills: SocketDeps["skills"] = { shelf: async () => [friday], version: async (id) => (id === friday.versionId ? friday : null) };
    const { mem, run } = setup([{ calls: [{ name: "read_absences", input: { section: "4-A" } }] }, { down: true }], [{ text: "Aarav Sharma was absent on Monday." }], { skills });
    await run({ words: "Friday absences" });
    const [mine, backup] = mem.runs;
    expect([mine.skillVersionId, backup.skillVersionId]).toEqual(["version-friday-2", "version-friday-2"]);
    // Claude's handed run is no use of it; the backup's, which holds Claude's step, is one.
    expect(mine.end).toMatchObject({ reason: HANDED_TO_BACKUP, followedSkill: false });
    expect(backup.end).toMatchObject({ outcome: "done", followedSkill: true });
  });

  it("says Rahat is taking longer than usual when the backup cannot answer either", async () => {
    const { mem, openai, run } = setup([{ down: true }], [{ down: true }]);
    const events = await run();
    expect(CANT_ANSWER).toBe("Rahat is taking longer than usual. Please ask again in a minute.");
    expect(events.at(-1)).toEqual({ type: "end", outcome: "unavailable", notice: CANT_ANSWER });
    expect(events.some((e) => e.type === "roadblock")).toBe(false);
    expect(openai.doStreamCalls).toHaveLength(1);
    const [mine, backup] = mem.runs;
    expect(mem.runs).toHaveLength(2);
    expect(mine.end).toMatchObject({ outcome: "unavailable", reason: HANDED_TO_BACKUP });
    expect(backup.end).toMatchObject({ outcome: "unavailable", reason: "model_unavailable", costUsd: 0 });
    expect(mem.messages[1]).toMatchObject({ runId: backup.id, body: CANT_ANSWER });
  });

  it("sends the chat's next question to Claude first again, with every step of the one the backup answered", async () => {
    const { mem, claude, run } = setup(
      [{ calls: [{ name: "read_absences", input: { section: "4-A" } }] }, { down: true }, { text: "Nobody in 4-B." }],
      [{ text: "Aarav Sharma is absent in 4-A today." }],
    );
    await run();
    const chatId = mem.chats[0].id;
    const events = await run({ chatId, words: "And in 4-B?" });

    expect(said(events)).toBe("Nobody in 4-B.");
    expect(mem.runs.map((r) => r.provider)).toEqual(["anthropic", "openai", "anthropic"]);
    expect(mem.runs[2]).toMatchObject({ model: RAHAT_BAR_MODEL, requestKey: "key-2" });
    expect(mem.chats[0].model).toBe(RAHAT_BAR_MODEL);
    // Claude reads the first question's step and the backup's answer, never the roadblock line.
    const prompt = claude.doStreamCalls[2].prompt;
    expect(prompt.map((m) => m.role)).toEqual(["system", "system", "system", "user", "assistant", "tool", "assistant", "system", "user"]);
    expect(prompt[5]).toMatchObject({ role: "tool", content: [{ toolCallId: "call-0-0", toolName: "read_absences" }] });
    expect(prompt[6]).toMatchObject({ role: "assistant", content: [{ type: "text", text: "Aarav Sharma is absent in 4-A today." }] });
    expect(JSON.stringify(prompt)).not.toContain(ROADBLOCK);
  });

  it("counts Claude's steps and the backup's against the question's one step stop", async () => {
    const step = { calls: [{ name: "read_absences", input: { section: "4-A" } }] };
    const { mem, run } = setup([step, step, { down: true }], [{ ...step, text: "Checking." }]);
    const events = await run();
    expect(events.at(-1)).toEqual({ type: "end", outcome: "stopped", notice: STOPPED });
    const [mine, backup] = mem.runs;
    expect(mine.end).toMatchObject({ reason: HANDED_TO_BACKUP, stepCount: 2 });
    expect(backup.end).toMatchObject({ outcome: "stopped", reason: "step_stop", stepCount: 23 });
    expect(mem.steps).toHaveLength(25);
    expect(mem.messages[1].parts.filter((p) => p.type === "step")).toHaveLength(25);
  });

  it("sends every question straight to the backup when the switch says only, keeping the chat on Claude's model", async () => {
    const { mem, claude, run } = setup([{ text: "Never said." }], [{ text: "Nobody." }, { down: true }], { backup: { ...BACKUP, only: true } });
    const events = await run();
    expect(types(events)).toEqual(["start", "text", "end"]);
    expect(claude.doStreamCalls).toHaveLength(0);
    expect(mem.runs).toEqual([expect.objectContaining({ provider: "openai", model: RAHAT_BAR_BACKUP_MODEL, requestKey: "key-1" })]);
    expect(mem.chats[0].model).toBe(RAHAT_BAR_MODEL);
    expect(mem.messages[1].parts).toEqual([]);
    // With Claude skipped there is nobody to hand over to.
    const down = await run({ chatId: mem.chats[0].id });
    expect(down.at(-1)).toEqual({ type: "end", outcome: "unavailable", notice: CANT_ANSWER });
    expect(mem.runs).toHaveLength(2);
    expect(claude.doStreamCalls).toHaveLength(0);
  });

  it("answers on Claude alone with no backup, as before", async () => {
    const { mem, openai, run } = setup([{ down: true }], [{ text: "Never said." }], { backup: null });
    const events = await run();
    expect(events.at(-1)).toEqual({ type: "end", outcome: "unavailable", notice: CANT_ANSWER });
    expect(openai.doStreamCalls).toHaveLength(0);
    expect(mem.runs).toHaveLength(1);
    expect(mem.runs[0].end).toMatchObject({ outcome: "unavailable", reason: "model_unavailable" });
  });

  it("hands over neither the step stop nor a fault of Rahat's own", async () => {
    const stop = setup([{ calls: [{ name: "read_absences", input: { section: "4-A" } }], text: "Checking." }], [{ text: "Never said." }]);
    expect((await stop.run()).at(-1)).toEqual({ type: "end", outcome: "stopped", notice: STOPPED });
    expect(stop.openai.doStreamCalls).toHaveLength(0);
    expect(stop.mem.runs).toHaveLength(1);

    const briefing = setup([{ text: "Never said." }], [{ text: "Never said." }], {
      briefing: async () => {
        throw new Error("couldn't load");
      },
    });
    expect((await briefing.run()).at(-1)).toEqual({ type: "end", outcome: "failed", notice: CANT_ANSWER });
    expect(briefing.openai.doStreamCalls).toHaveLength(0);
    expect(briefing.mem.runs[0].end).toMatchObject({ reason: "briefing" });
  });

  it("hands nothing over for a question the person left", async () => {
    const leaving = new AbortController();
    leaving.abort();
    const { mem, openai, run } = setup([{ text: "Never said." }], [{ text: "Never said." }]);
    const events = await run({ signal: leaving.signal });
    expect(events.at(-1)).toMatchObject({ type: "end", outcome: "cancelled" });
    expect(openai.doStreamCalls).toHaveLength(0);
    expect(mem.runs).toHaveLength(1);
  });

  it("starts the backup's run once for one request key, and says Rahat is taking longer when it already has", async () => {
    const { mem, openai, run } = setup([{ text: "Hello." }, { down: true }], [{ text: "Never said." }]);
    await run({ requestKey: backupRequestKey("retried") });
    const events = await run({ requestKey: "retried" });
    expect(events.at(-1)).toEqual({ type: "end", outcome: "unavailable", notice: CANT_ANSWER });
    expect(openai.doStreamCalls).toHaveLength(0);
    expect(mem.runs).toHaveLength(2);
    expect(mem.runs[1].end).toMatchObject({ outcome: "unavailable", reason: "model_unavailable" });
  });

  describe("with Claude's health watched", () => {
    function watched(claudeTurns: StandInTurn[], backupTurns: StandInTurn[]) {
      let clock = AT.getTime();
      const health = claudeHealth();
      const at = setup(claudeTurns, backupTurns, { health, now: () => new Date(clock) });
      return { ...at, health, later: (ms: number) => (clock += ms) };
    }

    it("sends questions straight to the backup once Claude has failed twice in a row, then one tries Claude again", async () => {
      const { mem, claude, openai, run, later } = watched([{ down: true }, { down: true }, { text: "Claude is back." }], [{ text: "The backup answers." }]);
      await run();
      await run();
      expect(claude.doStreamCalls).toHaveLength(2);
      // The third question skips Claude: one run, the backup's, with the question's own key.
      const skipped = await run();
      expect(types(skipped)).toEqual(["start", "text", "end"]);
      expect(claude.doStreamCalls).toHaveLength(2);
      expect(mem.runs.at(-1)).toMatchObject({ provider: "openai", model: RAHAT_BAR_BACKUP_MODEL, requestKey: "key-3" });
      expect(mem.messages.at(-1)!.parts).toEqual([]);
      expect(mem.chats.every((c) => c.model === RAHAT_BAR_MODEL)).toBe(true);
      // Five minutes on, one question tries Claude, and it answers: Claude takes the questions again.
      later(OPEN_FOR_MS);
      expect(said(await run())).toBe("Claude is back.");
      expect(said(await run())).toBe("Claude is back.");
      expect(claude.doStreamCalls).toHaveLength(4);
      expect(openai.doStreamCalls).toHaveLength(3);
    });

    it("keeps the backup on for five more minutes when the question trying Claude fails, and hands that question over", async () => {
      const { mem, claude, run, later } = watched([{ down: true }], [{ text: "The backup answers." }]);
      await run();
      await run();
      later(OPEN_FOR_MS);
      const trying = await run();
      expect(said(trying)).toBe("The backup answers.");
      expect(mem.runs.slice(-2).map((r) => [r.provider, r.end?.reason])).toEqual([
        ["anthropic", HANDED_TO_BACKUP],
        ["openai", null],
      ]);
      expect(claude.doStreamCalls).toHaveLength(3);
      later(OPEN_FOR_MS - 1);
      await run();
      expect(claude.doStreamCalls).toHaveLength(3);
    });

    it("counts the step stop as Claude answering, and learns nothing from a question the person left", async () => {
      const { health, run } = watched([{ down: true }, { calls: [{ name: "read_absences", input: { section: "4-A" } }], text: "Checking." }], [{ text: "The backup answers." }]);
      await run();
      // Claude worked, however long the job: the failure before it no longer counts.
      expect((await run()).at(-1)).toEqual({ type: "end", outcome: "stopped", notice: STOPPED });
      health.report("failed", AT);
      expect(health.skipClaude(AT)).toBe(false);
      // A question the person left neither counts as an answer nor as a failure.
      const leaving = new AbortController();
      leaving.abort();
      expect((await run({ signal: leaving.signal })).at(-1)).toMatchObject({ outcome: "cancelled" });
      health.report("failed", AT);
      expect(health.skipClaude(AT)).toBe(true);
    });
  });
});
