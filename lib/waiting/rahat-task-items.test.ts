import { describe, expect, it } from "vitest";
import { readTaskResults } from "@/lib/agent/scheduled-read";
import type { ServerSupabase } from "@/lib/agent/tools/context";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import { firstSentence, RAHAT_TASK_ITEM_COPY, rahatTaskItem, type TaskResult } from "./rahat-task-items";

const RESULT: TaskResult = {
  runId: "run-1",
  chatId: "chat-1",
  title: "Friday marks",
  answer: "3 of your tests still have missing marks. 7-A Maths is missing 4 children's marks.\n\n- 7-A Maths: 4\n- 7-B Maths: 2",
  endedAt: "2026-11-06T10:31:00.000Z",
  awayAt: null,
};

describe("a scheduled task's answer on the home page", () => {
  it("shows the task's name and the answer's first sentence, tagged From Rahat, opening the chat", () => {
    expect(rahatTaskItem("dev-school", RESULT)).toEqual({
      key: "rahat-task:run-1",
      what: "Friday marks: 3 of your tests still have missing marks.",
      detail: null,
      arrivedAt: RESULT.endedAt,
      href: "/dev-school/chats?chat=chat-1",
      action: "Open the chat",
      fromRahat: true,
    });
  });

  it("says when Rahat prepared it while the person was away", () => {
    const away = { ...RESULT, awayAt: "2026-11-06T09:30:00.000Z" };
    expect(rahatTaskItem("dev-school", away, new Date("2026-11-06T12:00:00.000Z")).detail).toBe("Prepared while you were away, today at 3:00 pm");
  });

  it("says to open the chat when the answer has no words", () => {
    expect(rahatTaskItem("dev-school", { ...RESULT, answer: "" }).what).toBe(`Friday marks: ${RAHAT_TASK_ITEM_COPY.noWords}`);
  });

  it("takes the first sentence as plain words: no heading, bullet, bold, code or link marks, and keeps 4-A and 6.5 whole", () => {
    expect(firstSentence("## Missing marks\n\nMore below.")).toBe("Missing marks");
    expect(firstSentence("- **4-A** scored 6.5 on average. Then 4-B.")).toBe("4-A scored 6.5 on average.");
    expect(firstSentence("See [the register](/dev-school/sections/s/attendance) for `4-A`! It is open.")).toBe("See the register for 4-A!");
    expect(firstSentence("Rahat is taking longer than usual. Please ask again in a minute.")).toBe("Rahat is taking longer than usual.");
  });

  it("carries a line that ends in a colon on with the list it introduces, never stopping at the colon (#608)", () => {
    expect(firstSentence("Section 4-A has 3 children:\n\n- Aarav Sharma\n- **Diya Rao**\n- Kabir Singh")).toBe(
      "Section 4-A has 3 children: Aarav Sharma, Diya Rao and Kabir Singh",
    );
    expect(firstSentence("Here are the tests with missing marks:\n1. 7-A Maths: 4\n2) 7-B Maths: 2.")).toBe(
      "Here are the tests with missing marks: 7-A Maths: 4 and 7-B Maths: 2",
    );
    expect(firstSentence("One child was absent:\n- Aarav Sharma\n\nNobody else.")).toBe("One child was absent: Aarav Sharma");
    expect(firstSentence("Absent more than twice:\n- Aarav Mehta, 4 days\n- Diya Rao, 3 days")).toBe(
      "Absent more than twice: Aarav Mehta, 4 days; and Diya Rao, 3 days",
    );
  });

  it("names as many of the list as fit and counts the rest", () => {
    const names = ["Aarav Sharma", "Diya Rao", "Kabir Singh", "Riya Verma", "Ishaan Gupta", "Ananya Iyer", "Vihaan Nair", "Saanvi Das", "Arjun Mehta", "Meera Pillai"];
    const said = firstSentence(`Section 4-A has 10 children who were absent on Monday:\n${names.map((n) => `- ${n}`).join("\n")}`);
    expect(said.length).toBeLessThanOrEqual(140);
    expect(said).toBe("Section 4-A has 10 children who were absent on Monday: Aarav Sharma, Diya Rao, Kabir Singh, Riya Verma, Ishaan Gupta, Ananya Iyer and 4 more");
  });

  it("carries a colon on with the next line when no list follows, and keeps a colon with nothing after it", () => {
    expect(firstSentence("Here is what I found:\n\nNobody was absent this week. All 32 were in.")).toBe("Here is what I found: Nobody was absent this week.");
    expect(firstSentence("Here is what I found:")).toBe("Here is what I found:");
  });

  it("cuts a long first sentence at a word, with an ellipsis", () => {
    const long = `${"Aarav Sharma, ".repeat(20)}and Riya Verma are absent.`;
    const said = firstSentence(long);
    expect(said.length).toBeLessThanOrEqual(140);
    expect(said).toBe(`${"Aarav Sharma, ".repeat(9)}Aarav…`);
  });
});

describe("reading the person's scheduled runs' answers", () => {
  const NOW = new Date("2026-11-06T12:00:00.000Z");

  it("reads their own scheduled runs of the last 7 days, and leaves out a run that proposed a card or whose chat has gone", async () => {
    const db = createMockSupabase({
      user: { id: "user-sharma" },
      responses: {
        "rahat_runs.select": {
          data: [
            { id: "run-3", chat_id: "chat-3", ended_at: "2026-11-06T10:40:00.000Z", started_by: "while_away", started_at: "2026-11-06T10:39:00.000Z" },
            { id: "run-2", chat_id: "chat-2", ended_at: "2026-11-06T10:35:00.000Z", started_by: "on_arrival", started_at: "2026-11-06T10:34:00.000Z" },
            { id: "run-1", chat_id: "chat-1", ended_at: "2026-11-06T10:31:00.000Z", started_by: "on_arrival", started_at: "2026-11-06T10:30:00.000Z" },
            { id: "run-0", chat_id: "chat-gone", ended_at: "2026-11-05T10:31:00.000Z", started_by: "on_arrival", started_at: "2026-11-05T10:30:00.000Z" },
          ],
          error: null,
        },
        "rahat_cards.select": { data: [{ run_id: "run-2" }], error: null },
        "rahat_messages.select": {
          data: [
            { run_id: "run-1", n: 2, body: "Working on it." },
            { run_id: "run-1", n: 3, body: "3 tests still have missing marks." },
            { run_id: "run-3", n: 2, body: "Nobody was absent this week." },
          ],
          error: null,
        },
        "rahat_chats.select": {
          data: [
            { id: "chat-1", title: "Friday marks" },
            { id: "chat-2", title: "Remind 7-A" },
            { id: "chat-3", title: "Monday absences" },
          ],
          error: null,
        },
      },
    });
    const found = await readTaskResults(db as unknown as ServerSupabase, "school-dev", NOW);
    expect(found).toEqual([
      { runId: "run-3", chatId: "chat-3", title: "Monday absences", answer: "Nobody was absent this week.", endedAt: "2026-11-06T10:40:00.000Z", awayAt: "2026-11-06T10:39:00.000Z" },
      { runId: "run-1", chatId: "chat-1", title: "Friday marks", answer: "3 tests still have missing marks.", endedAt: "2026-11-06T10:31:00.000Z", awayAt: null },
    ]);
    const runs = db.callsFor("rahat_runs");
    expect(runs).toContainEqual(expect.objectContaining({ method: "eq", args: ["side", "staff"] }));
    expect(runs).toContainEqual(expect.objectContaining({ method: "in", args: ["started_by", ["on_arrival", "while_away"]] }));
    expect(runs).toContainEqual(expect.objectContaining({ method: "gte", args: ["ended_at", "2026-10-30T12:00:00.000Z"] }));
  });

  it("reads a task the backup answered once, from the backup's run, and leaves it out when Claude's run had proposed a card", async () => {
    const run = (id: string, chat: string, reason: string | null) => ({ id, chat_id: chat, ended_at: "2026-11-06T10:31:00.000Z", started_by: "on_arrival", started_at: "2026-11-06T10:30:00.000Z", reason });
    const db = createMockSupabase({
      user: { id: "user-sharma" },
      responses: {
        "rahat_runs.select": {
          data: [run("run-backup-2", "chat-2", null), run("run-claude-2", "chat-2", "backup"), run("run-backup-1", "chat-1", null), run("run-claude-1", "chat-1", "backup")],
          error: null,
        },
        // Claude's run of chat 2 proposed a card before the backup took over.
        "rahat_cards.select": { data: [{ run_id: "run-claude-2" }], error: null },
        "rahat_messages.select": {
          data: [
            { run_id: "run-backup-1", n: 2, body: "Nobody was absent this week.", parts: [{ type: "took_over", runId: "run-claude-1" }] },
            { run_id: "run-backup-2", n: 2, body: "Approve the card.", parts: [{ type: "took_over", runId: "run-claude-2" }] },
          ],
          error: null,
        },
        "rahat_chats.select": {
          data: [
            { id: "chat-1", title: "Monday absences" },
            { id: "chat-2", title: "Remind 7-A" },
          ],
          error: null,
        },
      },
    });
    expect(await readTaskResults(db as unknown as ServerSupabase, "school-dev", NOW)).toEqual([
      { runId: "run-backup-1", chatId: "chat-1", title: "Monday absences", answer: "Nobody was absent this week.", endedAt: "2026-11-06T10:31:00.000Z", awayAt: null },
    ]);
  });

  it("reads nothing more when no scheduled run ended, and throws when the read fails", async () => {
    const none = createMockSupabase({ user: { id: "user-sharma" }, responses: { "rahat_runs.select": { data: [], error: null } } });
    expect(await readTaskResults(none as unknown as ServerSupabase, "school-dev", NOW)).toEqual([]);
    expect(none.callsFor("rahat_messages")).toEqual([]);
    const failed = createMockSupabase({ user: { id: "user-sharma" }, responses: { "rahat_runs.select": { data: null, error: { message: "down", code: "XX000" } } } });
    await expect(readTaskResults(failed as unknown as ServerSupabase, "school-dev", NOW)).rejects.toThrow();
  });
});
