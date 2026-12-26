import { describe, expect, it, vi } from "vitest";
import { CARD_WAITING } from "../cards";
import { inIndia } from "../schedule";
import { SCHEDULED_WORDS } from "../scheduled-view";
import { SCHEDULE_TOOL_NAMES } from "../skills";
import type { FoundTask } from "../scheduled-read";
import type { ServerSupabase, StaffToolContext } from "./context";
import { scheduledTools, type ScheduledReads } from "./scheduled";
import type { AnyRahatTool } from "./shape";

const ctx: StaffToolContext = { db: {} as ServerSupabase, userId: "user-sharma", schoolId: "school-dev", slug: "dev-school", today: "2026-11-05", sections: async () => [], who: { admin: false, codes: [] } };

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
  skillId: null,
};

function reads(over: Partial<ScheduledReads> = {}): ScheduledReads {
  return {
    me: vi.fn(async () => "user-sharma"),
    tasks: vi.fn(async () => [TASK]),
    rules: vi.fn(async () => ({ quiet: { from: "21:00", to: "06:00" }, closed: (d: string) => d === "2026-11-14", why: (d: string) => (d === "2026-11-14" ? "a Saturday off (Saturday 2 of the month)" : null) })),
    skills: vi.fn(async () => []),
    waiting: vi.fn(async () => new Set<string>()),
    now: () => inIndia("2026-11-05", "10:00"),
    ...over,
  };
}

const tool = (tools: AnyRahatTool[], name: string) => tools.find((t) => t.name === name)!;

const ASK: { title: string; words: string; days: string[]; onDate: string | null; at: string; skill: string | null } = {
  title: "Monday absences",
  words: "Tell me who in 4-A was absent last week",
  days: ["monday"],
  onDate: null,
  at: "7:30 am",
  skill: null,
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

describe("a scheduled task that follows a skill", () => {
  const SKILL = { skillId: "eeeeeeee-0000-4000-8000-000000000001", versionId: "v2", n: 2, name: "Friday absences", steps: "List who was absent", scope: "personal" as const };
  const SCHOOLS = { ...SKILL, skillId: "eeeeeeee-0000-4000-8000-000000000002", versionId: "v9", n: 1, name: "PTM slips", scope: "school" as const };
  const withSkills = () => scheduledTools(ctx, reads({ skills: vi.fn(async () => [SKILL, SCHOOLS]) }));
  const FRIDAY_ABSENCES = { title: "Friday absences", words: "Do my Friday absences for 4-A", days: ["friday"], onDate: null, at: "3 pm", skill: null };

  it("names the skill the model gives, the person's own or the school's, on the card", async () => {
    const done = await tool(withSkills(), "schedule_task").run({ ...FRIDAY_ABSENCES, words: "Tell me who was absent this week", skill: "friday ABSENCES" }, undefined);
    expect(done.card?.proposal).toMatchObject({ title: "Friday absences", skill: { id: SKILL.skillId, name: "Friday absences" } });
    const school = await tool(withSkills(), "schedule_task").run({ ...FRIDAY_ABSENCES, title: "PTM slips", words: "Prepare the PTM slips", skill: "PTM slips" }, undefined);
    expect(school.card?.proposal).toMatchObject({ skill: { id: SCHOOLS.skillId, name: "PTM slips" } });
  });

  it("finds a skill whose whole name is in the task's words, as a question finds one", async () => {
    const done = await tool(withSkills(), "schedule_task").run(FRIDAY_ABSENCES, undefined);
    expect(done.card?.proposal).toMatchObject({ skill: { id: SKILL.skillId, name: "Friday absences" } });
    // No skill named or found: the card has none.
    const plain = await tool(withSkills(), "schedule_task").run(ASK, undefined);
    expect(plain.card?.proposal).not.toHaveProperty("skill");
  });

  it("refuses a skill the person can't use, with the ones they can, before any card", async () => {
    const done = await tool(withSkills(), "schedule_task").run({ ...FRIDAY_ABSENCES, skill: "Monday check" }, undefined);
    expect(done).toEqual({ output: { notProposed: 'The person has no skill called "Monday check" in use.', skills: ["Friday absences", "PTM slips"] }, line: "No such skill" });
  });

  it("lists the skill a task follows, or that it is no longer in use", async () => {
    const tasks = [
      { ...TASK, skillId: SKILL.skillId },
      { ...TASK, id: "t2", title: "Old check", skillId: "eeeeeeee-0000-4000-8000-000000000003" },
    ];
    const done = await tool(scheduledTools(ctx, reads({ tasks: vi.fn(async () => tasks), skills: vi.fn(async () => [SKILL]) })), "my_scheduled_tasks").run({}, undefined);
    expect(done.output).toMatchObject({
      tasks: [
        { title: "Friday marks", followsSkill: "Friday absences", nextRun: "Friday, 6 November 2026 at 3 pm" },
        { title: "Old check", followsSkill: "no longer in use", nextRun: null },
      ],
    });
    // Tasks with no skill read no skills, and a skill the person can use is not asked about again.
    const skills = vi.fn(async () => [SKILL]);
    const waiting = vi.fn(async () => new Set<string>());
    await tool(scheduledTools(ctx, reads({ skills, waiting })), "my_scheduled_tasks").run({}, undefined);
    expect(skills).not.toHaveBeenCalled();
    await tool(scheduledTools(ctx, reads({ tasks: vi.fn(async () => tasks.slice(0, 1)), skills, waiting })), "my_scheduled_tasks").run({}, undefined);
    expect(waiting).not.toHaveBeenCalled();
  });

  it("says that Mrs Sharma's Late bus task waits for its rule, with no next run, and not that its skill is over", async () => {
    const LATE_BUS = "eeeeeeee-0000-4000-8000-000000000004";
    const waiting = vi.fn(async () => new Set([LATE_BUS]));
    const listed = async (over: Partial<FoundTask>) => {
      const done = await tool(scheduledTools(ctx, reads({ tasks: vi.fn(async () => [{ ...TASK, title: "Late bus", skillId: LATE_BUS, ...over }]), waiting })), "my_scheduled_tasks").run({}, undefined);
      return (done.output as { tasks: Record<string, unknown>[] }).tasks[0]!;
    };
    expect(await listed({})).toEqual({
      title: "Late bus",
      asks: TASK.words,
      waits: SCHEDULED_WORDS.skillWaits,
      when: "Every Friday at 3 pm",
      status: "running",
      nextRun: null,
      lastRun: "Friday, 30 October 2026 at 3:01 pm",
    });
    expect(waiting).toHaveBeenCalledWith(ctx, [LATE_BUS]);
    expect(await listed({ weekdays: [], onDate: "2026-11-06" })).toMatchObject({ waits: SCHEDULED_WORDS.skillWaitsOnce, nextRun: null });
    const stopped = await listed({ stoppedAt: "2026-11-04T05:00:00.000Z", nextRunAt: null });
    expect(stopped).toMatchObject({ status: "stopped", nextRun: null });
    expect(stopped).not.toHaveProperty("waits");
    expect(stopped).not.toHaveProperty("followsSkill");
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

describe("the scheduled task tools' names", () => {
  it("are the ones a run that only schedules a skill takes, which is no use of the skill (#599)", () => {
    expect([...SCHEDULE_TOOL_NAMES].sort()).toEqual(scheduledTools(ctx, reads()).map((t) => t.name).sort());
  });
});
