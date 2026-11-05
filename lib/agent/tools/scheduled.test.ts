import { describe, expect, it, vi } from "vitest";
import { CARD_WAITING } from "../cards";
import { inIndia } from "../schedule";
import type { FoundTask } from "../scheduled-read";
import type { ServerSupabase, StaffToolContext } from "./context";
import { scheduledTools, type ScheduledReads } from "./scheduled";
import type { AnyRahatTool } from "./shape";

const ctx: StaffToolContext = { db: {} as ServerSupabase, userId: "user-sharma", schoolId: "school-dev", today: "2026-11-05", sections: async () => [], who: { admin: false, codes: [] } };

const TASK: FoundTask = {
  id: "dddddddd-0000-4000-8000-000000000001",
  title: "Friday marks",
  words: "Tell me which of my tests still have missing marks",
  weekdays: [5],
  onDate: null,
  at: "15:00",
  nextRunAt: "2026-11-06T09:30:00.000Z",
  lastRunAt: "2026-10-30T09:31:00.000Z",
  lastChatId: null,
  stoppedAt: null,
  createdAt: "2026-10-20T05:00:00.000Z",
};

function reads(over: Partial<ScheduledReads> = {}): ScheduledReads {
  return {
    me: vi.fn(async () => "user-sharma"),
    tasks: vi.fn(async () => [TASK]),
    rules: vi.fn(async () => ({ quiet: { from: "21:00", to: "06:00" }, closed: (d: string) => d === "2026-11-14", why: (d: string) => (d === "2026-11-14" ? "a Saturday off (Saturday 2 of the month)" : null) })),
    now: () => inIndia("2026-11-05", "10:00"),
    ...over,
  };
}

const tool = (tools: AnyRahatTool[], name: string) => tools.find((t) => t.name === name)!;

const ASK: { title: string; words: string; days: string[]; onDate: string | null; at: string } = {
  title: "Monday absences",
  words: "Tell me who in 4-A was absent last week",
  days: ["monday"],
  onDate: null,
  at: "7:30 am",
};

describe("the person's scheduled tasks", () => {
  it("lists each with what it asks, when, and its next and last runs", async () => {
    const done = await tool(scheduledTools(ctx, reads()), "my_scheduled_tasks").run({}, undefined);
    expect(done).toEqual({
      output: {
        tasks: [
          {
            title: "Friday marks",
            asks: TASK.words,
            when: "Every Friday at 3 pm",
            status: "running",
            nextRun: "Friday, 6 November 2026 at 3 pm",
            lastRun: "Friday, 30 October 2026 at 3:01 pm",
          },
        ],
      },
      line: "1 scheduled task",
    });
    const none = await tool(scheduledTools(ctx, reads({ tasks: vi.fn(async () => []) })), "my_scheduled_tasks").run({}, undefined);
    expect(none.line).toBe("No scheduled tasks");
  });
});

describe("the Schedule it card", () => {
  it("proposes a weekly task, with its time as Rahat writes it and its first run for the answer", async () => {
    const done = await tool(scheduledTools(ctx, reads()), "schedule_task").run(ASK, undefined);
    expect(done).toEqual({
      output: { waiting: CARD_WAITING, firstRun: "Monday, 9 November 2026 at 7:30 am" },
      line: "Card waiting: schedule a task",
      card: {
        tool: "schedule_task",
        title: "Schedule it",
        proposal: {
          title: "Monday absences",
          words: ASK.words,
          days: { mon: true, tue: false, wed: false, thu: false, fri: false, sat: false },
          onDate: null,
          at: "7:30 am",
        },
        cannotUndo: false,
      },
    });
  });

  it("proposes a task on one date", async () => {
    const done = await tool(scheduledTools(ctx, reads()), "schedule_task").run({ ...ASK, title: "PTM list", days: [], onDate: "2026-11-07", at: "15:00" }, undefined);
    expect(done.card?.proposal).toMatchObject({ days: null, onDate: "2026-11-07", at: "3 pm" });
  });

  it("says what to do instead before any card: both or neither of days and a date, Sunday, no time, quiet hours, a closed day, a date passed", async () => {
    const tools = scheduledTools(ctx, reads());
    const run = (over: Partial<typeof ASK>) => tool(tools, "schedule_task").run({ ...ASK, ...over }, undefined);
    expect((await run({ onDate: "2026-11-09" })).line).toBe("Days or a date");
    expect((await run({ days: [] })).line).toBe("Days or a date");
    expect((await run({ days: ["monday", "sunday"] })).line).toBe("Not on Sundays");
    expect((await run({ at: "later" })).line).toBe("Not a time");
    const quiet = await run({ at: "10 pm" });
    expect(quiet.line).toBe("Inside quiet hours");
    expect(JSON.stringify(quiet.output)).toContain("9 pm to 6 am");
    const closed = await run({ days: [], onDate: "2026-11-14" });
    expect(closed.line).toBe("School closed that day");
    expect(JSON.stringify(closed.output)).toContain("Saturday 2 of the month");
    expect((await run({ days: [], onDate: "2026-11-05", at: "9 am" })).line).toBe("Already passed");
    expect((await run({ days: [], onDate: "5 Nov" })).line).toBe("Nothing to propose");
    for (const r of [quiet, closed]) expect(r.card).toBeUndefined();
  });

  it("refuses a name already running, and more than the most tasks", async () => {
    const tools = scheduledTools(ctx, reads());
    expect((await tool(tools, "schedule_task").run({ ...ASK, title: " friday  MARKS " }, undefined)).line).toBe("Name in use");
    const many = Array.from({ length: 20 }, (_, i) => ({ ...TASK, id: `t${i}`, title: `Task ${i}` }));
    const full = scheduledTools(ctx, reads({ tasks: vi.fn(async () => many) }));
    expect((await tool(full, "schedule_task").run(ASK, undefined)).line).toBe("Too many tasks");
  });
});

describe("stopping a scheduled task", () => {
  it("finds a running task by its name and proposes stopping it, which can't be undone", async () => {
    const done = await tool(scheduledTools(ctx, reads()), "stop_scheduled_task").run({ title: "friday marks" }, undefined);
    expect(done.card).toEqual({
      tool: "stop_scheduled_task",
      title: "Stop a scheduled task",
      proposal: { taskId: TASK.id, title: "Friday marks", when: "Every Friday at 3 pm" },
      cannotUndo: true,
    });
    const none = await tool(scheduledTools(ctx, reads()), "stop_scheduled_task").run({ title: "Monday absences" }, undefined);
    expect(none).toEqual({ output: { notFound: 'No running scheduled task called "Monday absences".', tasks: ["Friday marks"] }, line: "No such task" });
  });
});
