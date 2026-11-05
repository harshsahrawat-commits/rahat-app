import { describe, expect, it, vi } from "vitest";
import { inIndia } from "../schedule";
import { changeRuntime } from "./carry-out";
import { changeSpec, draftFrom, editedVersion, fieldsOf, TICKED } from "./index";
import { SCHEDULE_TOOL, scheduleChange, STOP_TASK_TOOL, stopTaskChange, taskSummary, taskWhen } from "./scheduled";
import { scheduleRuntime, stopTaskRuntime, TASK_WORDS, type TaskWrites } from "./scheduled-run";

vi.mock("@/app/actions/memory", () => ({ saveMemoryEntry: vi.fn(), forgetMemoryEntry: vi.fn() }));

const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";
const SHARMA = "bbbbbbbb-0000-4000-8000-000000000001";
const CARD = "cccccccc-0000-4000-8000-000000000001";
const TASK = "dddddddd-0000-4000-8000-000000000001";
const ctx = { slug: "dev-school", db: {} as never, cardId: CARD };

const NO_DAYS = { mon: false, tue: false, wed: false, thu: false, fri: false, sat: false };
const FRIDAY = {
  title: "Friday marks",
  words: "Tell me which of my tests still have missing marks",
  days: { ...NO_DAYS, fri: true },
  onDate: null,
  at: "3 pm",
};
const QUIET = { from: "21:00", to: "06:00" };

function writes(over: Partial<TaskWrites> = {}) {
  return {
    user: vi.fn(async () => SHARMA),
    card: vi.fn(async () => ({ schoolId: SCHOOL, userId: SHARMA, side: "staff" })),
    rules: vi.fn(async () => ({ quiet: QUIET, closed: (d: string) => d === "2026-11-13", why: (d: string) => (d === "2026-11-13" ? "Diwali break" : null) })),
    running: vi.fn(async () => 0),
    skillInUse: vi.fn(async () => true),
    keep: vi.fn(async () => ({ ok: true as const, taskId: TASK })),
    read: vi.fn(async () => ({ lastRunAt: null, stoppedAt: null })),
    remove: vi.fn(async () => {}),
    stop: vi.fn(async () => {}),
    stopMine: vi.fn(async () => ({ ok: true as const })),
    // Thursday 5 November 2026, 10 am in India.
    now: () => inIndia("2026-11-05", "10:00"),
    ...over,
  } satisfies TaskWrites;
}

describe("the Schedule it card", () => {
  it("reads its name, when, what Rahat does, and that closed days are skipped", () => {
    expect(scheduleChange.lines(FRIDAY)).toEqual([
      '"Friday marks"',
      "Every Friday at 3 pm",
      "Tell me which of my tests still have missing marks",
      "Skipped on days the school is closed",
      "Its answer waits on your home page, tagged From Rahat",
    ]);
    expect(scheduleChange.lines({ ...FRIDAY, days: null, onDate: "2026-11-09", at: "7:30 am" })[1]).toBe("On Monday, 9 November 2026 at 7:30 am");
    expect(scheduleChange.lines({ ...FRIDAY, skill: { id: "eeeeeeee-0000-4000-8000-000000000001", name: "Friday absences" } })).toEqual([
      '"Friday marks"',
      "Every Friday at 3 pm",
      "Tell me which of my tests still have missing marks",
      'Follows the skill "Friday absences"',
      "Skipped on days the school is closed",
      "Its answer waits on your home page, tagged From Rahat",
    ]);
    expect(changeSpec(SCHEDULE_TOOL)).toBe(scheduleChange);
    expect(scheduleChange.title).toBe("Schedule it");
  });

  it("opens Edit with a tick box for each day, or the date, and takes any way of writing the time", () => {
    expect(fieldsOf(scheduleChange, FRIDAY).map((f) => f.key)).toEqual(["title", "words", "days.mon", "days.tue", "days.wed", "days.thu", "days.fri", "days.sat", "at"]);
    expect(fieldsOf(scheduleChange, { ...FRIDAY, days: null, onDate: "2026-11-09" }).map((f) => f.key)).toEqual(["title", "words", "onDate", "at"]);
    const draft = draftFrom(scheduleChange, FRIDAY);
    expect(draft).toMatchObject({ title: "Friday marks", "days.fri": TICKED, "days.mon": "", at: "3 pm" });
    const edited = editedVersion(scheduleChange, FRIDAY, { ...draft, "days.mon": TICKED, at: "15:30" });
    expect(edited).toEqual({ ...FRIDAY, days: { ...NO_DAYS, mon: true, fri: true }, at: "15:30" });
    expect(taskWhen(edited as typeof FRIDAY)).toEqual({ weekdays: [1, 5], onDate: null, at: "15:30" });
    // No day ticked, or no time, is refused before it reaches the server.
    expect(editedVersion(scheduleChange, FRIDAY, { ...draft, "days.fri": "" })).toBeNull();
    expect(editedVersion(scheduleChange, FRIDAY, { ...draft, at: "later" })).toBeNull();
    expect(editedVersion(scheduleChange, FRIDAY, { ...draft, title: " " })).toBeNull();
  });

  it("keeps its line for What Rahat did for you", () => {
    expect(taskSummary.scheduled("Friday marks", "Every Friday at 3 pm")).toBe("Scheduled Friday marks: every Friday at 3 pm");
    expect(taskSummary.stopped("Friday marks")).toBe("Stopped the scheduled task Friday marks");
  });
});

describe("keeping a scheduled task", () => {
  it("keeps it for the person's own card, with its first run worked out from the calendar", async () => {
    const w = writes();
    const done = await scheduleRuntime(w).carryOut(FRIDAY, ctx);
    expect(w.keep).toHaveBeenCalledWith({
      schoolId: SCHOOL,
      userId: SHARMA,
      cardId: CARD,
      title: "Friday marks",
      words: FRIDAY.words,
      weekdays: [5],
      onDate: null,
      at: "15:00",
      nextRunAt: new Date("2026-11-06T09:30:00.000Z"),
      skillId: null,
    });
    expect(done).toEqual({
      ok: true,
      summary: "Scheduled Friday marks: every Friday at 3 pm",
      before: null,
      after: { taskId: TASK, title: "Friday marks", when: "Every Friday at 3 pm", nextRunAt: "2026-11-06T09:30:00.000Z" },
      undoWith: { task: TASK },
    });
  });

  it("keeps the skill a task follows, while the person can still use it", async () => {
    const SKILL = "eeeeeeee-0000-4000-8000-000000000001";
    const withSkill = { ...FRIDAY, title: "Friday absences", words: "Do my Friday absences", skill: { id: SKILL, name: "Friday absences" } };
    const w = writes();
    const done = await scheduleRuntime(w).carryOut(withSkill, ctx);
    expect(w.skillInUse).toHaveBeenCalledWith(ctx.db, SCHOOL, SHARMA, SKILL);
    expect(w.keep).toHaveBeenCalledWith(expect.objectContaining({ title: "Friday absences", skillId: SKILL }));
    expect(done).toMatchObject({ ok: true, after: { skill: "Friday absences" } });

    // Stopped since the card was proposed (or a school's skill the person may not use): nothing kept.
    const gone = writes({ skillInUse: vi.fn(async () => false) });
    expect(await scheduleRuntime(gone).carryOut(withSkill, ctx)).toEqual({ ok: false, reason: "skill_gone", words: TASK_WORDS.skillGone });
    expect(gone.keep).not.toHaveBeenCalled();

    // A task with no skill never asks.
    const plain = writes();
    await scheduleRuntime(plain).carryOut(FRIDAY, ctx);
    expect(plain.skillInUse).not.toHaveBeenCalled();
  });

  it("is refused for someone else's card, inside quiet hours, on a closed day, a date passed, or too many tasks", async () => {
    const gone = await scheduleRuntime(writes({ card: vi.fn(async () => ({ schoolId: SCHOOL, userId: "someone-else", side: "staff" })) })).carryOut(FRIDAY, ctx);
    expect(gone).toEqual({ ok: false, reason: "not_yours", words: TASK_WORDS.gone });
    const late = await scheduleRuntime(writes()).carryOut({ ...FRIDAY, at: "10 pm" }, ctx);
    expect(late).toEqual({ ok: false, reason: "quiet_hours", words: TASK_WORDS.quiet("21:00", "06:00") });
    expect(TASK_WORDS.quiet("21:00", "06:00")).toContain("9 pm to 6 am");
    const closed = await scheduleRuntime(writes()).carryOut({ ...FRIDAY, days: null, onDate: "2026-11-13" }, ctx);
    expect(closed).toEqual({ ok: false, reason: "closed_day", words: TASK_WORDS.closed("Diwali break") });
    const passed = await scheduleRuntime(writes()).carryOut({ ...FRIDAY, days: null, onDate: "2026-11-05", at: "9 am" }, ctx);
    expect(passed).toEqual({ ok: false, reason: "passed", words: TASK_WORDS.passed });
    const many = await scheduleRuntime(writes({ running: vi.fn(async () => 20) })).carryOut(FRIDAY, ctx);
    expect(many).toMatchObject({ ok: false, reason: "too_many" });
    const bad = await scheduleRuntime(writes()).carryOut({ ...FRIDAY, days: { ...NO_DAYS } }, ctx);
    expect(bad).toMatchObject({ ok: false, reason: "not_valid" });
  });

  it("is taken away by Undo before it runs, stopped once it has run, and left alone once stopped", async () => {
    const change = { after: { taskId: TASK }, undoWith: { task: TASK } };
    const fresh = writes();
    expect(await scheduleRuntime(fresh).undo(change, ctx)).toEqual({ ok: true, outcome: "undone" });
    expect(fresh.remove).toHaveBeenCalledWith(TASK);
    expect(fresh.stop).not.toHaveBeenCalled();

    const ran = writes({ read: vi.fn(async () => ({ lastRunAt: "2026-11-06T09:31:00Z", stoppedAt: null })) });
    expect(await scheduleRuntime(ran).undo(change, ctx)).toEqual({ ok: true, outcome: "undone" });
    expect(ran.stop).toHaveBeenCalledWith(TASK);
    expect(ran.remove).not.toHaveBeenCalled();

    const stopped = writes({ read: vi.fn(async () => ({ lastRunAt: null, stoppedAt: "2026-11-05T05:00:00Z" })) });
    expect(await scheduleRuntime(stopped).undo(change, ctx)).toEqual({ ok: true, outcome: "changed_since" });
    expect(await scheduleRuntime(writes({ read: vi.fn(async () => null) })).undo(change, ctx)).toEqual({ ok: true, outcome: "changed_since" });
  });
});

describe("stopping a scheduled task", () => {
  const STOP = { taskId: TASK, title: "Friday marks", when: "Every Friday at 3 pm" };

  it("reads the task and that it won't run again", () => {
    expect(stopTaskChange.lines(STOP)).toEqual(['"Friday marks"', "Every Friday at 3 pm", "Rahat won't run it again; you can ask for a new one"]);
    expect(changeSpec(STOP_TASK_TOOL)).toBe(stopTaskChange);
  });

  it("is the person's own Stop, refused when the task is not theirs or already stopped, and can't be undone", async () => {
    const w = writes();
    expect(await stopTaskRuntime(w).carryOut(STOP, ctx)).toEqual({
      ok: true,
      summary: "Stopped the scheduled task Friday marks",
      before: { stopped: false },
      after: { taskId: TASK, stopped: true },
      undoWith: {},
    });
    expect(w.stopMine).toHaveBeenCalledWith(ctx.db, TASK);
    const notMine = await stopTaskRuntime(writes({ stopMine: vi.fn(async () => ({ ok: false as const, hint: "rahat_not_yours" })) })).carryOut(STOP, ctx);
    expect(notMine).toEqual({ ok: false, reason: "not_yours", words: TASK_WORDS.notYours });
    const twice = await stopTaskRuntime(writes({ stopMine: vi.fn(async () => ({ ok: false as const, hint: "rahat_task_stopped" })) })).carryOut(STOP, ctx);
    expect(twice).toEqual({ ok: false, reason: "already_stopped", words: TASK_WORDS.alreadyStopped });
    expect(await stopTaskRuntime(w).undo({ after: {}, undoWith: {} }, ctx)).toEqual({ ok: false, words: TASK_WORDS.cannotUndo });
  });
});

describe("the runtimes' list", () => {
  it("carries out both cards", () => {
    expect(changeRuntime(SCHEDULE_TOOL)).not.toBeNull();
    expect(changeRuntime(STOP_TASK_TOOL)).not.toBeNull();
  });
});
