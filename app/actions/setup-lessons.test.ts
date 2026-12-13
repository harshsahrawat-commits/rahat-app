import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type CallRecord, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * The week-of-lessons actions of School set-up with Supabase, the admin gate
 * and today's date mocked. The database's own rules (no teacher in two
 * places, a lesson taught keeps its teacher, a cover keeps its lesson) are
 * proven in the RLS suite ("the timetable and cover"); here: the checks that
 * come first, which day a change starts, what is written, the events ledger,
 * and how each refusal is put into words.
 */

const { mockGateAdmin, mockRevalidatePath, mockRecordEvent, mockToday } = vi.hoisted(() => ({
  mockGateAdmin: vi.fn(),
  mockRevalidatePath: vi.fn(),
  mockRecordEvent: vi.fn(),
  mockToday: vi.fn(),
}));
vi.mock("@/app/[school]/admin/action-gate", () => ({ gateTimetable: mockGateAdmin }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));
vi.mock("@/lib/events", () => ({ recordEvent: mockRecordEvent }));
vi.mock("@/app/[school]/admin/subjects/logic", () => ({ todayInIndia: mockToday }));

import { addLesson, changeLesson, removeLesson } from "./setup-lessons";

const SCHOOL = "school-1";
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SESSION = id(1);
const SECTION = id(2);
const GROUP = id(3);
const PERIOD = id(4);
const TEACHER = id(5);
const OTHER_TEACHER = id(6);
const ROOM = id(7);
const LESSON = id(8);
const NEW_LESSON = id(9);
const COULDNT_REACH = "Couldn't reach Rahat just now. Try again.";

function setup(responses: MockResponses = {}) {
  const supabase = createMockSupabase({ user: { id: "admin-user" }, responses });
  mockGateAdmin.mockResolvedValue({ ok: true, actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: "staff-admin", sections: null } });
  return supabase;
}

function callsOf(supabase: ReturnType<typeof setup>, table: string, method: string): CallRecord[] {
  return supabase.callsFor(table).filter((c) => c.method === method);
}

const RUNNING = { data: { starts_on: "2026-04-01", ends_on: "2027-03-31" } };
const input = { groupId: GROUP, periodId: PERIOD, weekday: 1, staffId: TEACHER, roomId: ROOM };
const ready = {
  "sections.select": { data: { id: SECTION, session_id: SESSION } },
  "academic_sessions.select": RUNNING,
  "teaching_group_sections.select": { data: { teaching_group_id: GROUP } },
};
const lesson = (validFrom: string, validTo: string | null = null, oneTime = false) => ({
  id: LESSON,
  session_id: SESSION,
  period_id: PERIOD,
  weekday: 1,
  teaching_group_id: GROUP,
  staff_id: TEACHER,
  room_id: ROOM,
  valid_from: validFrom,
  valid_to: validTo,
  one_time: oneTime,
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockToday.mockReturnValue("2026-11-16");
});

describe("addLesson", () => {
  it("asks for a subject and a teacher before anything else", async () => {
    setup();
    expect(await addLesson("sunrise", SECTION, { ...input, groupId: "" })).toEqual({
      ok: false,
      error: "Choose a subject.",
      field: "subject",
    });
    expect(await addLesson("sunrise", SECTION, { ...input, staffId: "" })).toEqual({
      ok: false,
      error: "Choose a teacher.",
      field: "staff",
    });
    expect(await addLesson("sunrise", SECTION, { ...input, weekday: 7 })).toMatchObject({ ok: false });
    expect(await addLesson("sunrise", SECTION, { ...input, roomId: "room 12" })).toMatchObject({ ok: false });
    expect(mockGateAdmin).not.toHaveBeenCalled();
  });

  it("adds the lesson from today while the session runs, and records it", async () => {
    const supabase = setup({ ...ready, "lessons.insert": { data: { id: LESSON } } });
    expect(await addLesson("sunrise", SECTION, input)).toEqual({ ok: true, id: LESSON });
    expect(callsOf(supabase, "lessons", "insert")[0]!.args[0]).toEqual({
      school_id: SCHOOL,
      session_id: SESSION,
      period_id: PERIOD,
      weekday: 1,
      teaching_group_id: GROUP,
      staff_id: TEACHER,
      room_id: ROOM,
      valid_from: "2026-11-16",
    });
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({ action: "lesson.added", entityId: LESSON });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("starts a lesson on the session's first day when the session has not begun, and adds none once it has ended", async () => {
    mockToday.mockReturnValue("2026-03-20");
    const supabase = setup({ ...ready, "lessons.insert": { data: { id: LESSON } } });
    await addLesson("sunrise", SECTION, input);
    expect(callsOf(supabase, "lessons", "insert")[0]!.args[0]).toMatchObject({ valid_from: "2026-04-01" });

    mockToday.mockReturnValue("2027-04-02");
    const after = setup(ready);
    expect(await addLesson("sunrise", SECTION, input)).toEqual({
      ok: false,
      error: "This session has ended, so its week stays as it was.",
    });
    expect(callsOf(after, "lessons", "insert")).toHaveLength(0);
  });

  it("refuses a subject these children are not taught, and answers a failed read", async () => {
    setup({ ...ready, "teaching_group_sections.select": { data: null } });
    expect(await addLesson("sunrise", SECTION, input)).toMatchObject({ ok: false, field: "subject" });
    setup({ ...ready, "sections.select": { error: { code: "08006" } } });
    expect(await addLesson("sunrise", SECTION, input)).toEqual({ ok: false, error: COULDNT_REACH });
  });

  it("puts the guard's refusals into words, on the field at fault", async () => {
    const refused = async (hint: string) => {
      setup({ ...ready, "lessons.insert": { error: { code: "23514", hint } } });
      return addLesson("sunrise", SECTION, input);
    };
    expect(await refused("lesson_teacher_busy")).toEqual({
      ok: false,
      error: "This teacher already teaches or substitutes in another lesson in this period.",
      field: "staff",
    });
    expect(await refused("lesson_room_busy")).toMatchObject({ ok: false, field: "room" });
    expect(await refused("lesson_section_busy")).toEqual({
      ok: false,
      error: "These children already have a lesson in this period.",
      field: "subject",
    });
    expect(await refused("lesson_teacher_admin")).toMatchObject({ ok: false, field: "staff" });
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });
});

describe("changeLesson", () => {
  it("changes a lesson not taught yet in place", async () => {
    const supabase = setup({
      "lessons.select": { data: lesson("2026-11-16") },
      "academic_sessions.select": RUNNING,
      "lessons.update": { data: { id: LESSON } },
    });
    expect(await changeLesson("sunrise", LESSON, { staffId: OTHER_TEACHER, roomId: null })).toEqual({ ok: true, id: LESSON });
    expect(callsOf(supabase, "lessons", "update").map((c) => c.args[0])).toEqual([{ staff_id: OTHER_TEACHER, room_id: null }]);
    expect(callsOf(supabase, "lessons", "insert")).toHaveLength(0);
  });

  it("ends a lesson already taught yesterday and starts the changed one today, to the same last day", async () => {
    const supabase = setup({
      "lessons.select": { data: lesson("2026-04-01", "2027-01-31", true) },
      "academic_sessions.select": RUNNING,
      "lessons.update": { data: { id: LESSON } },
      "lessons.insert": { data: { id: NEW_LESSON } },
    });
    expect(await changeLesson("sunrise", LESSON, { staffId: OTHER_TEACHER, roomId: ROOM })).toEqual({ ok: true, id: NEW_LESSON });
    expect(callsOf(supabase, "lessons", "update")[0]!.args[0]).toEqual({ valid_to: "2026-11-15" });
    // Only while it still ends where it was read.
    expect(callsOf(supabase, "lessons", "eq").map((c) => c.args)).toContainEqual(["valid_to", "2027-01-31"]);
    expect(callsOf(supabase, "lessons", "insert")[0]!.args[0]).toMatchObject({
      teaching_group_id: GROUP,
      staff_id: OTHER_TEACHER,
      room_id: ROOM,
      valid_from: "2026-11-16",
      valid_to: "2027-01-31",
      // An exam day's lesson stays one-time when its room is changed, so a new upload still leaves it on its day.
      one_time: true,
    });
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({ action: "lesson.changed", entityId: NEW_LESSON });
  });

  it("takes the end back when the changed lesson is refused, so the week keeps its lesson", async () => {
    const supabase = setup({
      "lessons.select": { data: lesson("2026-04-01") },
      "academic_sessions.select": RUNNING,
      "lessons.update": { data: { id: LESSON } },
      "lessons.insert": { error: { code: "23514", hint: "lesson_teacher_busy" } },
    });
    expect(await changeLesson("sunrise", LESSON, { staffId: OTHER_TEACHER, roomId: ROOM })).toMatchObject({
      ok: false,
      field: "staff",
    });
    expect(callsOf(supabase, "lessons", "update").map((c) => c.args[0])).toEqual([{ valid_to: "2026-11-15" }, { valid_to: null }]);
    // The end was written only while the lesson had no last day, and is taken
    // back only while it is still the end this save wrote.
    expect(callsOf(supabase, "lessons", "is").map((c) => c.args)).toEqual([["valid_to", null]]);
    expect(callsOf(supabase, "lessons", "eq").map((c) => c.args)).toContainEqual(["valid_to", "2026-11-15"]);
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });

  it("adds no second lesson when someone else changed or ended it first", async () => {
    const supabase = setup({
      "lessons.select": { data: lesson("2026-04-01") },
      "academic_sessions.select": RUNNING,
      "lessons.update": { data: null },
    });
    expect(await changeLesson("sunrise", LESSON, { staffId: OTHER_TEACHER, roomId: ROOM })).toEqual({
      ok: false,
      error: "Something here has changed. Reload the page.",
    });
    expect(callsOf(supabase, "lessons", "insert")).toHaveLength(0);
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });

  it("writes nothing when nothing changed, and answers a lesson that has gone or ended", async () => {
    const supabase = setup({ "lessons.select": { data: lesson("2026-04-01") }, "academic_sessions.select": RUNNING });
    expect(await changeLesson("sunrise", LESSON, { staffId: TEACHER, roomId: ROOM })).toEqual({ ok: true, id: LESSON });
    expect(callsOf(supabase, "lessons", "update")).toHaveLength(0);
    setup({ "lessons.select": { data: null } });
    expect(await changeLesson("sunrise", LESSON, { staffId: TEACHER, roomId: null })).toEqual({
      ok: false,
      error: "This lesson is no longer there. Reload the page.",
    });
    setup({ "lessons.select": { data: lesson("2026-04-01", "2026-11-10") }, "academic_sessions.select": RUNNING });
    expect(await changeLesson("sunrise", LESSON, { staffId: OTHER_TEACHER, roomId: null })).toMatchObject({ ok: false });
  });
});

describe("removeLesson", () => {
  it("removes a lesson not taught yet, and ends one already taught the day before", async () => {
    let supabase = setup({
      "lessons.select": { data: lesson("2026-11-16") },
      "academic_sessions.select": RUNNING,
      "lessons.delete": { data: { id: LESSON } },
    });
    expect(await removeLesson("sunrise", LESSON)).toEqual({ ok: true, id: LESSON });
    expect(callsOf(supabase, "lessons", "delete")).toHaveLength(1);
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({ action: "lesson.removed" });

    supabase = setup({
      "lessons.select": { data: lesson("2026-04-01") },
      "academic_sessions.select": RUNNING,
      "lessons.update": { data: { id: LESSON } },
    });
    expect(await removeLesson("sunrise", LESSON)).toEqual({ ok: true, id: LESSON });
    expect(callsOf(supabase, "lessons", "update")[0]!.args[0]).toEqual({ valid_to: "2026-11-15" });
    expect(callsOf(supabase, "lessons", "delete")).toHaveLength(0);
    expect(mockRecordEvent.mock.calls[1]![1]).toMatchObject({ action: "lesson.ended" });
  });

  it("keeps on record a lesson not taught yet that a cover names, live or called off", async () => {
    setup({
      "lessons.select": { data: lesson("2026-11-16") },
      "academic_sessions.select": RUNNING,
      "lessons.delete": { error: { code: "23514", hint: "lesson_has_cover" } },
    });
    expect(await removeLesson("sunrise", LESSON)).toEqual({
      ok: false,
      error:
        "A substitution was arranged for this lesson, so it stays on record. It can be taken off once its first day has passed, after whoever arranges substitutions calls off any substitution still arranged.",
    });
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });

  it("ends a lesson only while it still ends where it was read", async () => {
    const supabase = setup({
      "lessons.select": { data: lesson("2026-04-01", "2027-01-31") },
      "academic_sessions.select": RUNNING,
      "lessons.update": { data: null },
    });
    expect(await removeLesson("sunrise", LESSON)).toEqual({ ok: false, error: "Something here has changed. Reload the page." });
    expect(callsOf(supabase, "lessons", "eq").map((c) => c.args)).toContainEqual(["valid_to", "2027-01-31"]);
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });

  it("keeps a lesson a cover is arranged for", async () => {
    setup({
      "lessons.select": { data: lesson("2026-04-01") },
      "academic_sessions.select": RUNNING,
      "lessons.update": { error: { code: "23514", hint: "lesson_has_cover" } },
    });
    expect(await removeLesson("sunrise", LESSON)).toEqual({
      ok: false,
      error: "A substitution is arranged for this lesson. Whoever arranges substitutions calls it off first.",
    });
  });
});

describe("the Timetable in Charge's week (audit F-250)", () => {
  const SECTION_7A = SECTION;
  const SECTION_3A = id(10);
  const NOT_YOURS = "This Section is not in the Classes you enter the timetable for.";
  /** Mr Dev, Timetable in Charge for Class 7 (7-A); the group's Sections answer `drawsFrom`. */
  function asMrDev(responses: MockResponses, drawsFrom: string[]) {
    const supabase = createMockSupabase({
      user: { id: "dev-user" },
      responses: {
        ...responses,
        // The subject check reads one row of the Section asked; the holder's check reads every Section of the group.
        "teaching_group_sections.select": (chain) =>
          chain.some((c) => c.method === "maybeSingle")
            ? { data: { teaching_group_id: GROUP } }
            : { data: drawsFrom.map((section_id) => ({ section_id })) },
      },
    });
    mockGateAdmin.mockResolvedValue({
      ok: true,
      actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: "staff-dev", sections: new Set([SECTION_7A]) },
    });
    return supabase;
  }

  it("check 1: Mr Dev adds a lesson to 7-A's week, and it is recorded as his", async () => {
    const supabase = asMrDev({ ...ready, "lessons.insert": { data: { id: LESSON } } }, [SECTION_7A]);
    expect(await addLesson("sunrise", SECTION_7A, input)).toEqual({ ok: true, id: LESSON });
    expect(callsOf(supabase, "lessons", "insert")).toHaveLength(1);
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({ action: "lesson.added", actorId: "staff-dev" });
  });

  it("check 2: Mr Dev cannot add a lesson to 3-A's week, nor change or take off one of 3-A's", async () => {
    let supabase = asMrDev({ ...ready, "lessons.insert": { data: { id: LESSON } } }, [SECTION_3A]);
    expect(await addLesson("sunrise", SECTION_3A, input)).toEqual({ ok: false, error: NOT_YOURS });
    expect(callsOf(supabase, "lessons", "insert")).toHaveLength(0);

    supabase = asMrDev(
      { "lessons.select": { data: lesson("2026-11-16") }, "academic_sessions.select": RUNNING, "lessons.update": { data: { id: LESSON } } },
      [SECTION_3A],
    );
    expect(await changeLesson("sunrise", LESSON, { staffId: OTHER_TEACHER, roomId: null })).toEqual({ ok: false, error: NOT_YOURS });
    expect(callsOf(supabase, "lessons", "update")).toHaveLength(0);

    supabase = asMrDev(
      { "lessons.select": { data: lesson("2026-11-16") }, "academic_sessions.select": RUNNING, "lessons.delete": { data: { id: LESSON } } },
      [SECTION_3A],
    );
    expect(await removeLesson("sunrise", LESSON)).toEqual({ ok: false, error: NOT_YOURS });
    expect(callsOf(supabase, "lessons", "delete")).toHaveLength(0);
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });

  it("Mr Dev cannot set, change or take off a lesson of a subject 7-A shares with another Class, and is told why", async () => {
    const SHARED = "This subject is taught together with another Class, so only the admin sets its lessons.";
    let supabase = asMrDev({ ...ready, "lessons.insert": { data: { id: LESSON } } }, [SECTION_7A, SECTION_3A]);
    expect(await addLesson("sunrise", SECTION_7A, input)).toEqual({ ok: false, error: SHARED });
    expect(callsOf(supabase, "lessons", "insert")).toHaveLength(0);

    supabase = asMrDev(
      { "lessons.select": { data: lesson("2026-11-16") }, "academic_sessions.select": RUNNING, "lessons.update": { data: { id: LESSON } } },
      [SECTION_7A, SECTION_3A],
    );
    expect(await changeLesson("sunrise", LESSON, { staffId: OTHER_TEACHER, roomId: null })).toEqual({ ok: false, error: SHARED });
    expect(callsOf(supabase, "lessons", "update")).toHaveLength(0);

    supabase = asMrDev(
      { "lessons.select": { data: lesson("2026-11-16") }, "academic_sessions.select": RUNNING, "lessons.delete": { data: { id: LESSON } } },
      [SECTION_7A, SECTION_3A],
    );
    expect(await removeLesson("sunrise", LESSON)).toEqual({ ok: false, error: SHARED });
    expect(callsOf(supabase, "lessons", "delete")).toHaveLength(0);
  });

  it("Mr Dev changes and takes off a lesson of 7-A's week", async () => {
    let supabase = asMrDev(
      { "lessons.select": { data: lesson("2026-11-16") }, "academic_sessions.select": RUNNING, "lessons.update": { data: { id: LESSON } } },
      [SECTION_7A],
    );
    expect(await changeLesson("sunrise", LESSON, { staffId: OTHER_TEACHER, roomId: null })).toEqual({ ok: true, id: LESSON });
    expect(callsOf(supabase, "lessons", "update")).toHaveLength(1);

    supabase = asMrDev(
      { "lessons.select": { data: lesson("2026-11-16") }, "academic_sessions.select": RUNNING, "lessons.delete": { data: { id: LESSON } } },
      [SECTION_7A],
    );
    expect(await removeLesson("sunrise", LESSON)).toEqual({ ok: true, id: LESSON });
    expect(callsOf(supabase, "lessons", "delete")).toHaveLength(1);
  });

  it("check 3: Ms Pillai, who does not hold the job, is told so and nothing is written", async () => {
    const supabase = setup({ ...ready, "lessons.insert": { data: { id: LESSON } } });
    mockGateAdmin.mockResolvedValue({ ok: false, error: "Only your school's admin or its Timetable in Charge can change this." });
    expect(await addLesson("sunrise", SECTION, input)).toEqual({
      ok: false,
      error: "Only your school's admin or its Timetable in Charge can change this.",
    });
    expect(callsOf(supabase, "lessons", "insert")).toHaveLength(0);
  });
});
