import { describe, expect, it } from "vitest";
import { dueRunKey, MAX_DUE_RUNS, runDue, type DueDeps, type DueTask } from "./due";
import { inIndia, type ScheduleRules } from "./schedule";

const QUIET = { from: "21:00", to: "06:00" };
/** Sundays, the second Saturday of November 2026 (the 14th), and Diwali week (9 to 13 November). */
const NOVEMBER: ScheduleRules = {
  quiet: QUIET,
  closed: (d: string) => new Date(`${d}T00:00:00Z`).getUTCDay() === 0 || d === "2026-11-14" || (d >= "2026-11-09" && d <= "2026-11-13"),
};

const FRIDAY_MARKS: DueTask = {
  id: "dddddddd-0000-4000-8000-000000000001",
  title: "Friday marks",
  words: "Tell me which of my tests still have missing marks",
  weekdays: [5],
  onDate: null,
  at: "15:00",
  nextRunAt: "2026-11-06T09:30:00+00:00",
  skillId: null,
};

type Call = { claim?: [string, string, string | null, boolean]; run?: [string, string]; ran?: [string, string, string] };

function deps(
  over: { tasks?: DueTask[]; rules?: ScheduleRules; now?: Date; claims?: (taskId: string) => boolean; runId?: (task: DueTask) => string | null; skills?: (skillId: string) => boolean; waits?: (skillId: string) => boolean } = {},
) {
  const calls: Call[] = [];
  let rulesRead = 0;
  const d: DueDeps = {
    due: async () => over.tasks ?? [FRIDAY_MARKS],
    rules: async () => {
      rulesRead += 1;
      return over.rules ?? NOVEMBER;
    },
    claim: async (taskId, was, next, stop) => {
      calls.push({ claim: [taskId, was, next?.toISOString() ?? null, stop] });
      return over.claims ? over.claims(taskId) : true;
    },
    skillInUse: async (skillId) => (over.skills ? over.skills(skillId) : true),
    skillWaits: async (skillId) => (over.waits ? over.waits(skillId) : false),
    run: async (task, key) => {
      calls.push({ run: [task.id, key] });
      return over.runId ? over.runId(task) : `run-${task.id.slice(-1)}`;
    },
    ran: async (taskId, runId, at) => {
      calls.push({ ran: [taskId, runId, at.toISOString()] });
    },
    now: () => over.now ?? inIndia("2026-11-06", "16:00"),
  };
  return { d, calls, rulesRead: () => rulesRead };
}

describe("running a person's due scheduled tasks on arrival", () => {
  it("does nothing, and reads no rules, when nothing is due", async () => {
    const { d, calls, rulesRead } = deps({ tasks: [] });
    expect(await runDue(d)).toEqual({ ran: 0, skipped: 0, held: 0 });
    expect(calls).toEqual([]);
    expect(rulesRead()).toBe(0);
  });

  it("claims a due task first, moving its next run past the closed days, then runs it once and keeps the run on it", async () => {
    const { d, calls } = deps();
    expect(await runDue(d)).toEqual({ ran: 1, skipped: 0, held: 0 });
    const key = dueRunKey(FRIDAY_MARKS.id, FRIDAY_MARKS.nextRunAt);
    expect(calls).toEqual([
      // Diwali week closes Friday 13 November, so the next run is the 20th.
      { claim: [FRIDAY_MARKS.id, FRIDAY_MARKS.nextRunAt, inIndia("2026-11-20", "15:00").toISOString(), false] },
      { run: [FRIDAY_MARKS.id, key] },
      { ran: [FRIDAY_MARKS.id, "run-1", inIndia("2026-11-06", "16:00").toISOString()] },
    ]);
  });

  it("leaves a task another tab or page claimed first", async () => {
    const { d, calls } = deps({ claims: () => false });
    expect(await runDue(d)).toEqual({ ran: 0, skipped: 0, held: 0 });
    expect(calls.filter((c) => c.run || c.ran)).toEqual([]);
  });

  it("runs a task that follows a skill while the skill is in use, and stops it without a run once it is not", async () => {
    const SKILL = "eeeeeeee-0000-4000-8000-000000000001";
    const absences: DueTask = { ...FRIDAY_MARKS, title: "Friday absences", words: "Do my Friday absences", skillId: SKILL };
    const used = deps({ tasks: [absences] });
    expect(await runDue(used.d)).toEqual({ ran: 1, skipped: 0, held: 0 });
    expect(used.calls.map((c) => Object.keys(c)[0])).toEqual(["claim", "run", "ran"]);

    const gone = deps({ tasks: [absences], skills: () => false });
    expect(await runDue(gone.d)).toEqual({ ran: 0, skipped: 1, held: 0 });
    expect(gone.calls).toEqual([{ claim: [absences.id, absences.nextRunAt, null, true] }]);

    // Also inside quiet hours while the person is away: stopping it starts no work.
    const night = deps({ tasks: [absences], skills: () => false, now: inIndia("2026-11-06", "22:00") });
    expect(await runDue(night.d, "while_away")).toEqual({ ran: 0, skipped: 1, held: 0 });
    expect(night.calls).toEqual([{ claim: [absences.id, absences.nextRunAt, null, true] }]);

    // Another visit stopped it first: nothing counted.
    const raced = deps({ tasks: [absences], skills: () => false, claims: () => false });
    expect(await runDue(raced.d)).toEqual({ ran: 0, skipped: 0, held: 0 });
  });

  it("keeps Mrs Sharma's Friday task while the admin has its skill's rule out of School rules: it moves on without a run, and runs again once the rule is back", async () => {
    const LATE_BUS = "eeeeeeee-0000-4000-8000-000000000001";
    const task = { ...FRIDAY_MARKS, title: "Late bus", words: "Do Late bus", skillId: LATE_BUS };
    for (const mode of ["on_arrival", "while_away"] as const) {
      const out = deps({ tasks: [task], skills: () => false, waits: (id) => id === LATE_BUS });
      expect(await runDue(out.d, mode)).toEqual({ ran: 0, skipped: 1, held: 0 });
      expect(out.calls).toEqual([{ claim: [task.id, task.nextRunAt, inIndia("2026-11-20", "15:00").toISOString(), false] }]);
    }
    const back = deps({ tasks: [{ ...task, nextRunAt: "2026-11-20T09:30:00+00:00" }], now: inIndia("2026-11-20", "16:00") });
    expect(await runDue(back.d)).toEqual({ ran: 1, skipped: 0, held: 0 });
    // A task on one date has no later day to wait for.
    const once = deps({ tasks: [{ ...task, weekdays: [], onDate: "2026-11-06" }], skills: () => false, waits: () => true });
    expect(await runDue(once.d)).toEqual({ ran: 0, skipped: 1, held: 0 });
    expect(once.calls).toEqual([{ claim: [task.id, task.nextRunAt, null, true] }]);
  });

  it("runs a task on one date once and stops it as it is claimed", async () => {
    const once: DueTask = { ...FRIDAY_MARKS, title: "PTM list", weekdays: [], onDate: "2026-11-06", at: "11:00", nextRunAt: "2026-11-06T05:30:00.000Z" };
    const { d, calls } = deps({ tasks: [once] });
    expect(await runDue(d)).toEqual({ ran: 1, skipped: 0, held: 0 });
    expect(calls[0]).toEqual({ claim: [once.id, once.nextRunAt, null, true] });
    expect(calls[1]).toEqual({ run: [once.id, dueRunKey(once.id, once.nextRunAt)] });
  });

  it("runs a task missed several times once, for the latest, and moves it to its next run from now", async () => {
    // Due since Friday 30 October; the person is back on Monday 16 November.
    const missed: DueTask = { ...FRIDAY_MARKS, nextRunAt: "2026-10-30T09:30:00.000Z" };
    const { d, calls } = deps({ tasks: [missed], now: inIndia("2026-11-16", "09:00") });
    expect(await runDue(d)).toEqual({ ran: 1, skipped: 0, held: 0 });
    expect(calls.filter((c) => c.run)).toHaveLength(1);
    expect(calls[0]).toEqual({ claim: [missed.id, missed.nextRunAt, inIndia("2026-11-20", "15:00").toISOString(), false] });
  });

  it("moves a task on without a run when the calendar has closed its day since it was kept", async () => {
    // Friday 6 November was closed after the task fell due for it.
    const rules: ScheduleRules = { ...NOVEMBER, closed: (d) => NOVEMBER.closed(d) || d === "2026-11-06" };
    const { d, calls } = deps({ rules, now: inIndia("2026-11-07", "10:00") });
    expect(await runDue(d)).toEqual({ ran: 0, skipped: 1, held: 0 });
    expect(calls).toEqual([{ claim: [FRIDAY_MARKS.id, FRIDAY_MARKS.nextRunAt, inIndia("2026-11-20", "15:00").toISOString(), false] }]);
  });

  it("runs on arrival inside quiet hours, because the person is there", async () => {
    // Kept for 8:30 pm, before the school's quiet hours began at 8 pm.
    const evening: DueTask = { ...FRIDAY_MARKS, at: "20:30", nextRunAt: inIndia("2026-11-06", "20:30").toISOString() };
    const rules: ScheduleRules = { ...NOVEMBER, quiet: { from: "20:00", to: "06:00" } };
    const { d, calls } = deps({ tasks: [evening], rules, now: inIndia("2026-11-06", "22:00") });
    expect(await runDue(d)).toEqual({ ran: 1, skipped: 0, held: 0 });
    // Its next run, inside the new quiet hours, moves to the end of them.
    expect(calls[0]).toEqual({ claim: [evening.id, evening.nextRunAt, inIndia("2026-11-21", "06:00").toISOString(), false] });
  });

  it("while the person is away, holds a task due inside the quiet hours to their end, without a run", async () => {
    // Kept for 8:30 pm; the school's quiet hours have since begun at 8 pm. The clock comes at 8:30.
    const evening: DueTask = { ...FRIDAY_MARKS, at: "20:30", nextRunAt: inIndia("2026-11-06", "20:30").toISOString() };
    const rules: ScheduleRules = { ...NOVEMBER, quiet: { from: "20:00", to: "06:00" } };
    const { d, calls } = deps({ tasks: [evening], rules, now: inIndia("2026-11-06", "20:30") });
    expect(await runDue(d, "while_away")).toEqual({ ran: 0, skipped: 0, held: 1 });
    expect(calls).toEqual([{ claim: [evening.id, evening.nextRunAt, inIndia("2026-11-07", "06:00").toISOString(), false] }]);

    // At 6 am the same task is due again and runs, for its own Friday.
    const morning = deps({ tasks: [{ ...evening, nextRunAt: inIndia("2026-11-07", "06:00").toISOString() }], rules, now: inIndia("2026-11-07", "06:00") });
    expect(await runDue(morning.d, "while_away")).toEqual({ ran: 1, skipped: 0, held: 0 });
  });

  it("while the person is away and outside the quiet hours, runs as on arrival", async () => {
    const { d, calls } = deps({ now: inIndia("2026-11-06", "15:00") });
    expect(await runDue(d, "while_away")).toEqual({ ran: 1, skipped: 0, held: 0 });
    expect(calls.map((c) => Object.keys(c)[0])).toEqual(["claim", "run", "ran"]);
  });

  it("keeps nothing on the task when no run started", async () => {
    const { d, calls } = deps({ runId: () => null });
    expect(await runDue(d)).toEqual({ ran: 0, skipped: 0, held: 0 });
    expect(calls.filter((c) => c.ran)).toEqual([]);
  });

  it("runs at most three tasks a visit, the earliest first, and leaves the rest for the next", async () => {
    const tasks = Array.from({ length: 5 }, (_, i) => ({ ...FRIDAY_MARKS, id: `dddddddd-0000-4000-8000-00000000000${i + 1}`, title: `Task ${i + 1}` }));
    const { d, calls } = deps({ tasks });
    expect(await runDue(d)).toEqual({ ran: MAX_DUE_RUNS, skipped: 0, held: 0 });
    expect(calls.filter((c) => c.run).map((c) => c.run![0])).toEqual(tasks.slice(0, 3).map((t) => t.id));
  });
});

describe("a due run's request key", () => {
  it("is a uuid made from the task and the moment it fell due, the same however the moment is written", () => {
    const key = dueRunKey(FRIDAY_MARKS.id, "2026-11-06T09:30:00+00:00");
    expect(key).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(dueRunKey(FRIDAY_MARKS.id, "2026-11-06T09:30:00.000Z")).toBe(key);
    expect(dueRunKey(FRIDAY_MARKS.id, "2026-11-13T09:30:00.000Z")).not.toBe(key);
    expect(dueRunKey("dddddddd-0000-4000-8000-000000000002", "2026-11-06T09:30:00.000Z")).not.toBe(key);
  });
});
