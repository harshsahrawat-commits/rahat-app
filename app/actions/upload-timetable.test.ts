import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type CallRecord, type MockResponses, type MockResponseValue } from "@/lib/test-utils/supabase-mock";

/**
 * Upload from Excel with Supabase, the admin gate, the school's settings and
 * today's date mocked. The matching itself is tested in
 * lib/timetable/upload.test.ts, and replace_timetable() itself in the RLS
 * suite ("a new timetable upload replaces the year's timetable"); here:
 * reading the file, what is sent to replace_timetable() and how, the row a
 * refusal names, the events ledger, and the template.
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
vi.mock("@/lib/settings/read", () => ({ readSchoolSettings: vi.fn().mockRejectedValue(new Error("not in this test")) }));

import { checkTimetableUpload, saveTimetableUpload, timetableTemplate } from "./upload-timetable";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SESSION = id(1);
const CLASS4 = id(2);
const S4A = id(3);
const GROUP = id(4);
const SUBJECT = id(5);
const P1 = id(6);
const TEACHER = id(7);
const KIND = id(8);
const ROOM = id(9);

/** Rows answered a page at a time, as PostgREST would, so a reader that pages stops. */
function paged(rows: unknown[]): MockResponseValue {
  return (chain) => {
    const range = chain.find((c) => c.method === "range");
    if (!range) return { data: rows };
    const [from, to] = range.args as [number, number];
    return { data: rows.slice(from, to + 1) };
  };
}

/**
 * The session's lessons as the upload page reads them, and the same lessons asked for only when marked one-time (an exam or
 * event day's), which the page leaves alone. `plan` is what a long leave's plan made, as leave_plan_changes records it.
 */
function lessonsAre(rows: (Record<string, unknown> & { id: string; one_time?: boolean })[]): MockResponseValue {
  return (chain) => {
    if (chain.some((c) => c.method === "eq" && c.args[0] === "one_time")) return { data: rows.filter((r) => r.one_time).map((r) => ({ id: r.id })) };
    const all = rows.map(({ one_time: _marked, ...r }) => r);
    const range = chain.find((c) => c.method === "range");
    if (!range) return { data: all };
    const [from, to] = range.args as [number, number];
    return { data: all.slice(from, to + 1) };
  };
}

const RUNNING = { data: { id: SESSION, name: "2026-27", starts_on: "2026-04-01", ends_on: "2027-03-31" } };
const school: MockResponses = {
  "academic_sessions.select": RUNNING,
  "timetable_periods.select": { data: [{ id: P1, name: "Period 1", starts_at: "08:00:00", ends_at: "08:40:00" }] },
  "class_levels.select": { data: [{ id: CLASS4, name: "Class 4", short_name: "4", sort_order: 4 }] },
  "sections.select": { data: [{ id: S4A, name: "A", class_level_id: CLASS4 }] },
  "teaching_group_sections.select": paged([{ teaching_group_id: GROUP, section_id: S4A }]),
  "teaching_groups.select": paged([
    { id: GROUP, kind: "whole_section", name: null, subject_id: SUBJECT, class_subject_id: null, closed_on: null, created_at: "2026-04-01T00:00:00Z" },
  ]),
  "subjects.select": { data: [{ id: SUBJECT, name: "Mathematics" }] },
  "staff.select": { data: [{ id: TEACHER, full_name: "Sara Khan", email: "sara@school.test", kind_id: KIND, role: "teacher", left_on: null }] },
  "staff_kinds.select": { data: [{ id: KIND, no_sign_in: false }] },
  "rooms.select": { data: [{ id: ROOM, name: "Room 12" }] },
  "lessons.select": lessonsAre([]),
  "teaching_assignments.select": paged([]),
};

function setup(responses: MockResponses = {}) {
  const supabase = createMockSupabase({ user: { id: "admin-user" }, responses: { ...school, ...responses } });
  mockGateAdmin.mockResolvedValue({ ok: true, actor: { supabase, schoolId: "school-1", slug: "sunrise", staffId: "staff-admin", sections: null } });
  return supabase;
}

function callsOf(supabase: ReturnType<typeof setup>, table: string, method: string): CallRecord[] {
  return supabase.callsFor(table).filter((c) => c.method === method);
}

function csv(lines: string[], name = "week.csv"): FormData {
  const form = new FormData();
  form.set("file", new File([lines.join("\n")], name, { type: "text/csv" }));
  return form;
}

const HEAD = "Day,Period,Section,Subject,Teacher,Room";

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockToday.mockReturnValue("2026-11-16");
});

describe("checkTimetableUpload", () => {
  it("says how many rows are ready and names each row it could not match, saving nothing", async () => {
    const supabase = setup();
    const result = await checkTimetableUpload(
      "sunrise",
      SESSION,
      csv([HEAD, "Monday,Period 1,4-A,Mathematics,Sara Khan,Room 12", "Tuesday,Period 9,4-A,Mathematics,Sara Khan,"]),
    );
    expect(result).toEqual({
      ok: true,
      ready: 1,
      alreadySet: 0,
      ending: 0,
      left: 0, held: 0,
      problems: [{ row: 3, words: 'No period is called "Period 9" in this session.' }],
    });
    expect(supabase.callsFor("rpc.replace_timetable")).toHaveLength(0);
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });

  it("reads an Excel file's first sheet", async () => {
    setup();
    const ExcelJS = (await import("exceljs")).default;
    const book = new ExcelJS.Workbook();
    const sheet = book.addWorksheet("Week");
    sheet.addRow(["Day", "Period", "Section", "Subject", "Teacher", "Room"]);
    sheet.addRow(["Mon", "1", "4 A", "mathematics", "sara@school.test", ""]);
    const form = new FormData();
    form.set("file", new File([new Uint8Array(await book.xlsx.writeBuffer())], "week.xlsx"));
    expect(await checkTimetableUpload("sunrise", SESSION, form)).toEqual({ ok: true, ready: 1, alreadySet: 0, ending: 0, left: 0, held: 0, problems: [] });
  });

  it("says how many lessons the file takes off the week, and leaves an exam day's temporary change out of that count", async () => {
    setup({
      "lessons.select": lessonsAre([
        // Mrs Khan's Tuesday lesson, not in the file: it comes off.
        { id: id(20), period_id: P1, weekday: 2, teaching_group_id: GROUP, staff_id: TEACHER, room_id: null, valid_from: "2026-04-01", valid_to: null },
        // Monday's lesson as the file has it: it stays.
        { id: id(21), period_id: P1, weekday: 1, teaching_group_id: GROUP, staff_id: TEACHER, room_id: ROOM, valid_from: "2026-04-01", valid_to: null },
        // An exam day next week, marked one-time: it stays on its day.
        { id: id(22), period_id: P1, weekday: 3, teaching_group_id: GROUP, staff_id: TEACHER, room_id: null, valid_from: "2026-11-25", valid_to: "2026-11-25", one_time: true },
      ]),
    });
    expect(await checkTimetableUpload("sunrise", SESSION, csv([HEAD, "Monday,Period 1,4-A,Mathematics,Sara Khan,Room 12"]))).toEqual({
      ok: true,
      ready: 0,
      alreadySet: 1,
      ending: 1,
      left: 1, held: 0,
      problems: [],
    });
  });

  it("still matches a leaving teacher by name until her last day, so her rows need not come out of the file", async () => {
    const supabase = setup();
    await checkTimetableUpload("sunrise", SESSION, csv([HEAD, "Monday,Period 1,4-A,Mathematics,Sara Khan,Room 12"]));
    const staffRead = supabase.callsFor("staff").find((c) => c.method === "or");
    expect(staffRead?.args[0]).toBe("left_on.is.null,left_on.gte.2026-11-16");
  });

  it("asks for a sheet, and refuses a session that has ended", async () => {
    setup();
    expect(await checkTimetableUpload("sunrise", SESSION, new FormData())).toEqual({ ok: false, error: "Choose a file first." });
    expect(await checkTimetableUpload("sunrise", SESSION, csv([HEAD], "week.pdf"))).toEqual({
      ok: false,
      error: "Choose an Excel (.xlsx) or CSV file.",
    });
    expect(await checkTimetableUpload("sunrise", SESSION, csv(["Monday,Period 1"]))).toMatchObject({ ok: false });
    setup({ "academic_sessions.select": { data: { id: SESSION, name: "2025-26", starts_on: "2025-04-01", ends_on: "2026-03-31" } } });
    expect(await checkTimetableUpload("sunrise", SESSION, csv([HEAD, "Monday,Period 1,4-A,Mathematics,Sara Khan,"]))).toEqual({
      ok: false,
      error: "2025-26 has ended, so its week stays as it was.",
    });
    expect(mockGateAdmin).toHaveBeenCalledTimes(4);
  });

  it("keeps reading past blank rows, and refuses a file too large to send before reading it", async () => {
    setup();
    const blanks = Array.from({ length: 3100 }, () => "");
    expect(
      await checkTimetableUpload("sunrise", SESSION, csv([HEAD, ...blanks, "Monday,Period 9,4-A,Mathematics,Sara Khan,"])),
    ).toMatchObject({ ok: true, ready: 0, problems: [{ row: 3102 }] });
    const big = new FormData();
    big.set("file", new File([new Uint8Array(2 * 1024 * 1024 + 1)], "week.csv", { type: "text/csv" }));
    expect(await checkTimetableUpload("sunrise", SESSION, big)).toEqual({
      ok: false,
      error: "This file is larger than 2 MB. A week's timetable is much smaller: save only the timetable in it.",
    });
  });

  it("answers a failed read as Rahat being out of reach, never as a mismatch", async () => {
    setup({ "rooms.select": { error: { message: "down" } } });
    expect(await checkTimetableUpload("sunrise", SESSION, csv([HEAD, "Monday,Period 1,4-A,Mathematics,Sara Khan,"]))).toEqual({
      ok: false,
      error: "Couldn't reach Rahat just now. Try again.",
    });
  });
});

describe("saveTimetableUpload", () => {
  it("replaces the week with the whole file in one call, and records what it added and took off", async () => {
    const supabase = setup({
      "rpc.replace_timetable": {
        data: { from: "2026-11-16", added: 1, already_set: 0, carried_on: 0, held: 0, kept: 0, ended: 2, removed: 1, called_off: 1 },
      },
    });
    const result = await saveTimetableUpload("sunrise", SESSION, csv([HEAD, "Monday,Period 1,4-A,Mathematics,Sara Khan,Room 12"]));
    expect(result).toEqual({ ok: true, saved: 1, alreadySet: 0, ended: 3 });
    expect(callsOf(supabase, "lessons", "insert")).toHaveLength(0);
    const calls = supabase.callsFor("rpc.replace_timetable");
    expect(calls).toHaveLength(1);
    expect(calls[0]!.args[0]).toEqual({
      p_school: "school-1",
      p_session: SESSION,
      p_lessons: [{ row: 2, group_id: GROUP, period_id: P1, weekday: 1, staff_id: TEACHER, room_id: ROOM }],
    });
    expect(mockRecordEvent.mock.calls[0]![1]).toMatchObject({
      action: "timetable.uploaded",
      entityId: SESSION,
      payload: { replaced: true, valid_from: "2026-11-16", added: 1, already_set: 0, carried_on: 0, held: 0, ended: 2, removed: 1, called_off: 1 },
    });
    expect(mockRevalidatePath).toHaveBeenCalled();
  });

  it("sends every row of the file, the ones already in the week too, so a file that only takes lessons off still saves", async () => {
    const supabase = setup({
      "lessons.select": lessonsAre([
        { id: id(20), period_id: P1, weekday: 1, teaching_group_id: GROUP, staff_id: TEACHER, room_id: null, valid_from: "2026-04-01", valid_to: null },
        { id: id(21), period_id: P1, weekday: 2, teaching_group_id: GROUP, staff_id: TEACHER, room_id: null, valid_from: "2026-04-01", valid_to: null },
      ]),
      "rpc.replace_timetable": {
        data: { from: "2026-11-16", added: 0, already_set: 1, carried_on: 0, held: 0, kept: 1, ended: 1, removed: 0, called_off: 0 },
      },
    });
    expect(await saveTimetableUpload("sunrise", SESSION, csv([HEAD, "Monday,Period 1,4-A,Mathematics,Sara Khan,"]))).toEqual({
      ok: true,
      saved: 0,
      alreadySet: 1,
      ended: 1,
    });
    expect(supabase.callsFor("rpc.replace_timetable")[0]!.args[0]).toMatchObject({
      p_lessons: [{ row: 2, group_id: GROUP, period_id: P1, weekday: 1, staff_id: TEACHER, room_id: null }],
    });
  });

  it("tells two subjects of a Section by one name apart by who teaches each today in Who teaches what", async () => {
    const SPLIT = id(30);
    const supabase = setup({
      "rpc.replace_timetable": { data: { from: "2026-11-16", added: 1, already_set: 0, carried_on: 0, held: 0, kept: 0, ended: 0, removed: 0, called_off: 0 } },
      "teaching_group_sections.select": paged([
        { teaching_group_id: GROUP, section_id: S4A },
        { teaching_group_id: SPLIT, section_id: S4A },
      ]),
      "teaching_groups.select": paged([
        { id: GROUP, kind: "whole_section", name: null, subject_id: SUBJECT, class_subject_id: null, closed_on: null, created_at: "2026-04-01T00:00:00Z" },
        { id: SPLIT, kind: "custom", name: null, subject_id: SUBJECT, class_subject_id: null, closed_on: null, created_at: "2026-04-02T00:00:00Z" },
      ]),
      // She taught the whole Section until October; the split half is hers now.
      "teaching_assignments.select": paged([
        { id: id(31), staff_id: TEACHER, teaching_group_id: SPLIT, valid_from: "2026-11-01", valid_to: null },
        { id: id(32), staff_id: TEACHER, teaching_group_id: GROUP, valid_from: "2026-04-01", valid_to: "2026-10-31" },
      ]),
    });
    expect(await saveTimetableUpload("sunrise", SESSION, csv([HEAD, "Monday,Period 1,4-A,Mathematics,Sara Khan,"]))).toEqual({
      ok: true,
      saved: 1,
      alreadySet: 0,
      ended: 0,
    });
    const sent = supabase.callsFor("rpc.replace_timetable")[0]!.args[0] as { p_lessons: Record<string, unknown>[] };
    expect(sent.p_lessons[0]).toMatchObject({ group_id: SPLIT, staff_id: TEACHER });

    setup({
      "teaching_group_sections.select": paged([
        { teaching_group_id: GROUP, section_id: S4A },
        { teaching_group_id: SPLIT, section_id: S4A },
      ]),
      "teaching_groups.select": paged([
        { id: GROUP, kind: "whole_section", name: null, subject_id: SUBJECT, class_subject_id: null, closed_on: null, created_at: "2026-04-01T00:00:00Z" },
        { id: SPLIT, kind: "custom", name: null, subject_id: SUBJECT, class_subject_id: null, closed_on: null, created_at: "2026-04-02T00:00:00Z" },
      ]),
    });
    expect(await checkTimetableUpload("sunrise", SESSION, csv([HEAD, "Monday,Period 1,4-A,Mathematics,Sara Khan,"]))).toEqual({
      ok: true,
      ready: 0,
      alreadySet: 0,
      ending: 0,
      left: 0, held: 0,
      problems: [
        {
          row: 2,
          words:
            "Two subjects taught to 4-A are called \"Mathematics\", and this teacher teaches neither or both of them in Who teaches what, so Rahat can't tell which one this row means. Set this lesson on the Section's week instead, then take this row out.",
        },
      ],
    });
  });

  it("saves nothing while any row does not match, or when the week already matches the file", async () => {
    let supabase = setup();
    expect(
      await saveTimetableUpload("sunrise", SESSION, csv([HEAD, "Monday,Period 1,4-A,Mathematics,Sara Khan,", "Monday,Period 1,4-A,Science,Sara Khan,"])),
    ).toEqual({
      ok: false,
      error: "1 row could not be matched. Fix it in the file and check it again; nothing is saved until every row matches.",
    });
    expect(supabase.callsFor("rpc.replace_timetable")).toHaveLength(0);

    supabase = setup({
      "lessons.select": lessonsAre([
        { id: id(20), period_id: P1, weekday: 1, teaching_group_id: GROUP, staff_id: TEACHER, room_id: null, valid_from: "2026-04-01", valid_to: null },
      ]),
    });
    expect(await saveTimetableUpload("sunrise", SESSION, csv([HEAD, "Monday,Period 1,4-A,Mathematics,Sara Khan,"]))).toEqual({
      ok: false,
      error: "The week already matches this file.",
    });
    expect(supabase.callsFor("rpc.replace_timetable")).toHaveLength(0);
  });

  it("says nothing in the file can change the week, not that it already matches, when a temporary change holds every day of the only new row", async () => {
    const supabase = setup({
      "lessons.select": lessonsAre([
        // Another teacher's lessons for 4-A's Monday Period 1, one ending on 30 November and one starting after it and running on, both marked one-time: they hold every day of the box, and stay.
        { id: id(20), period_id: P1, weekday: 1, teaching_group_id: GROUP, staff_id: id(99), room_id: null, valid_from: "2026-04-01", valid_to: "2026-11-30", one_time: true },
        { id: id(21), period_id: P1, weekday: 1, teaching_group_id: GROUP, staff_id: id(99), room_id: null, valid_from: "2026-12-01", valid_to: null, one_time: true },
      ]),
    });
    const form = csv([HEAD, "Monday,Period 1,4-A,Mathematics,Sara Khan,"]);
    expect(await checkTimetableUpload("sunrise", SESSION, form)).toMatchObject({ ok: true, ready: 0, ending: 0, left: 2, held: 1 });
    expect(await saveTimetableUpload("sunrise", SESSION, csv([HEAD, "Monday,Period 1,4-A,Mathematics,Sara Khan,"]))).toEqual({
      ok: false,
      error: "Nothing in this file can change the week.",
    });
    expect(supabase.callsFor("rpc.replace_timetable")).toHaveLength(0);
  });

  it("finds a long leave's plan past the first thousand rows the plan table answers, so the check agrees with the save", async () => {
    // Mr Iyer (teacher) holds 4-A's Monday Period 1 by a plan for Sara Khan's leave; it is the 1,001st plan the school has.
    const filler = Array.from({ length: 1000 }, (_, n) => ({ staff_id: id(500 + n), teaching_group_id: id(900), from_on: "2026-12-01", to_on: "2026-12-31", lesson_ids: [] as string[] }));
    const plan = { staff_id: id(99), teaching_group_id: GROUP, from_on: "2026-04-01", to_on: "2027-03-31", lesson_ids: [id(20)] };
    setup({
      "lessons.select": lessonsAre([
        { id: id(20), period_id: P1, weekday: 1, teaching_group_id: GROUP, staff_id: id(99), room_id: null, valid_from: "2026-04-01", valid_to: null },
      ]),
      "leave_plan_changes.select": paged([...filler, plan]),
    });
    expect(await checkTimetableUpload("sunrise", SESSION, csv([HEAD, "Monday,Period 1,4-A,Mathematics,Sara Khan,"]))).toMatchObject({ ok: true, ready: 0, ending: 0, left: 1, held: 1 });
  });

  it("names the row the database refused, and saves none of the others", async () => {
    setup({
      "rpc.replace_timetable": {
        error: {
          code: "23514",
          hint: "lesson_teacher_busy",
          message: "the teacher already teaches or substitutes in another class then (row 3)",
        },
      },
    });
    const result = await saveTimetableUpload(
      "sunrise",
      SESSION,
      csv([HEAD, "Monday,Period 1,4-A,Mathematics,Sara Khan,", "Tuesday,Period 1,4-A,Mathematics,Sara Khan,"]),
    );
    expect(result).toEqual({
      ok: false,
      error: "Row 3: This teacher already teaches or substitutes in another lesson in this period. Nothing was saved.",
    });
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });

  it("says a substitution on record keeps a lesson that has not started yet, and saves nothing", async () => {
    setup({ "rpc.replace_timetable": { error: { code: "23514", hint: "timetable_cover_on_record", message: "a substitution names it" } } });
    expect(await saveTimetableUpload("sunrise", SESSION, csv([HEAD, "Monday,Period 1,4-A,Mathematics,Sara Khan,"]))).toEqual({
      ok: false,
      error:
        "A substitution was arranged for a lesson this file takes off, which has not started yet, so it stays on record. Nothing was saved. Upload again once its first day has passed, after whoever arranges substitutions calls off any substitution still arranged.",
    });
    setup({ "rpc.replace_timetable": { error: { code: "XX000", message: "down" } } });
    expect(await saveTimetableUpload("sunrise", SESSION, csv([HEAD, "Monday,Period 1,4-A,Mathematics,Sara Khan,"]))).toEqual({
      ok: false,
      error: "Couldn't save. Try again in a moment.",
    });
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });
});

describe("timetableTemplate", () => {
  it("gives a Week sheet with the headings and a Lists sheet of the school's names", async () => {
    setup();
    const result = await timetableTemplate("sunrise", SESSION);
    expect(result).toMatchObject({ ok: true, name: "Timetable 2026-27.xlsx" });
    if (!result.ok) return;
    const ExcelJS = (await import("exceljs")).default;
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(Buffer.from(result.base64, "base64") as unknown as ArrayBuffer);
    const week = book.getWorksheet("Week")!;
    expect((week.getRow(1).values as unknown[]).slice(1)).toEqual(["Day", "Period", "Section", "Subject", "Teacher", "Room"]);
    const lists = book.getWorksheet("Lists")!;
    const column = (c: number) => lists.getColumn(c).values.slice(1);
    expect(column(1)).toEqual(["Day", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]);
    expect(column(2)).toEqual(["Period", "Period 1"]);
    expect(column(3)).toEqual(["Section", "4-A"]);
    expect(column(4)).toEqual(["Subject", "Mathematics (4-A)"]);
    expect(column(5)).toEqual(["Teacher", "Sara Khan (sara@school.test)"]);
    expect(column(6)).toEqual(["Room", "Room 12"]);
  });
});

describe("the Timetable in Charge's upload (audit F-250)", () => {
  const CLASS3 = id(30);
  const S3A = id(31);
  const GROUP3 = id(32);
  /** A school with 4-A and 3-A, each taught Mathematics; Mr Dev is Timetable in Charge for Class 4 only. */
  function asMrDev(responses: MockResponses = {}) {
    const supabase = createMockSupabase({
      user: { id: "dev-user" },
      responses: {
        ...school,
        // The Timetable in Charge reads the plans through these two functions, as the tables show a teacher only their own rows.
        "rpc.timetable_leave_plans": { data: [] },
        "rpc.timetable_notice_plans": { data: [] },
        "class_levels.select": {
          data: [
            { id: CLASS3, name: "Class 3", short_name: "3", sort_order: 3 },
            { id: CLASS4, name: "Class 4", short_name: "4", sort_order: 4 },
          ],
        },
        "sections.select": {
          data: [
            { id: S3A, name: "A", class_level_id: CLASS3 },
            { id: S4A, name: "A", class_level_id: CLASS4 },
          ],
        },
        "teaching_group_sections.select": paged([
          { teaching_group_id: GROUP, section_id: S4A },
          { teaching_group_id: GROUP3, section_id: S3A },
        ]),
        "teaching_groups.select": paged([
          { id: GROUP, kind: "whole_section", name: null, subject_id: SUBJECT, class_subject_id: null, closed_on: null, created_at: "2026-04-01T00:00:00Z" },
          { id: GROUP3, kind: "whole_section", name: null, subject_id: SUBJECT, class_subject_id: null, closed_on: null, created_at: "2026-04-01T00:00:00Z" },
        ]),
        "lessons.select": lessonsAre([
          // 3-A's Monday lesson is not his: his file does not take it off.
          { id: id(33), period_id: P1, weekday: 1, teaching_group_id: GROUP3, staff_id: TEACHER, room_id: null, valid_from: "2026-04-01", valid_to: null },
          // 4-A's Tuesday lesson, not in his file: it comes off.
          { id: id(34), period_id: P1, weekday: 2, teaching_group_id: GROUP, staff_id: TEACHER, room_id: null, valid_from: "2026-04-01", valid_to: null },
        ]),
        ...responses,
      },
    });
    mockGateAdmin.mockResolvedValue({
      ok: true,
      actor: { supabase, schoolId: "school-1", slug: "sunrise", staffId: "staff-dev", sections: new Set([S4A]) },
    });
    return supabase;
  }

  it("check 1: Mr Dev checks a file for his Class's week; only its lessons are weighed, so 3-A's stay out of the count", async () => {
    asMrDev();
    expect(await checkTimetableUpload("sunrise", SESSION, csv([HEAD, "Wednesday,Period 1,4-A,Mathematics,Sara Khan,"]))).toEqual({
      ok: true,
      ready: 1,
      alreadySet: 0,
      ending: 1,
      left: 0,
      held: 0,
      problems: [],
    });
  });

  it("check 1b: another Class's temporary change still holds its box against his row, and a plan he cannot read still keeps his own temporary lesson", async () => {
    // 3-A's Wednesday Period 1 is a one-time change that holds Sara Khan for the rest of the session: his 4-A row for her in that box is held, not ready.
    asMrDev({
      "lessons.select": lessonsAre([
        { id: id(35), period_id: P1, weekday: 3, teaching_group_id: GROUP3, staff_id: TEACHER, room_id: null, valid_from: "2026-04-01", valid_to: null, one_time: true },
        // 4-A's Tuesday lesson came from a long leave's plan he cannot read: it stays, as the save keeps it.
        { id: id(34), period_id: P1, weekday: 2, teaching_group_id: GROUP, staff_id: TEACHER, room_id: null, valid_from: "2026-04-01", valid_to: null },
      ]),
      "rpc.timetable_leave_plans": paged([{ id: id(36), staff_id: TEACHER, teaching_group_id: GROUP, from_on: "2026-12-01", to_on: "2027-03-31", lesson_ids: [id(34)] }]),
    });
    expect(await checkTimetableUpload("sunrise", SESSION, csv([HEAD, "Wednesday,Period 1,4-A,Mathematics,Sara Khan,"]))).toEqual({
      ok: true,
      ready: 0,
      alreadySet: 0,
      ending: 0,
      left: 1,
      held: 1,
      problems: [],
    });
  });

  it("check 2: a row for 3-A is named as outside his Classes, and nothing is saved", async () => {
    const supabase = asMrDev();
    expect(
      await checkTimetableUpload("sunrise", SESSION, csv([HEAD, "Wednesday,Period 1,4-A,Mathematics,Sara Khan,", "Monday,Period 1,3-A,Mathematics,Sara Khan,"])),
    ).toMatchObject({ ok: true, problems: [{ row: 3, words: "3-A is not in the Classes you enter the timetable for." }] });
    expect(
      await saveTimetableUpload("sunrise", SESSION, csv([HEAD, "Wednesday,Period 1,4-A,Mathematics,Sara Khan,", "Monday,Period 1,3-A,Mathematics,Sara Khan,"])),
    ).toMatchObject({ ok: false });
    expect(supabase.callsFor("rpc").filter((c) => c.args[0] === "replace_timetable")).toHaveLength(0);
  });

  it("says which row the database found outside his Classes, and that someone without the job may not upload", async () => {
    asMrDev({ "rpc.replace_timetable": { error: { code: "42501", hint: "timetable_not_yours", message: "that class is not one of yours (row 2)" } } });
    expect(await saveTimetableUpload("sunrise", SESSION, csv([HEAD, "Wednesday,Period 1,4-A,Mathematics,Sara Khan,"]))).toEqual({
      ok: false,
      error: "Row 2 is for a Section outside the Classes you enter the timetable for. Nothing was saved.",
    });
    asMrDev({ "rpc.replace_timetable": { error: { code: "42501", hint: "not_admin", message: "not_admin" } } });
    expect(await saveTimetableUpload("sunrise", SESSION, csv([HEAD, "Wednesday,Period 1,4-A,Mathematics,Sara Khan,"]))).toEqual({
      ok: false,
      error: "Only your school's admin or its Timetable in Charge can change this.",
    });
  });

  it("gives him a template listing only his Sections and the subjects taught to them", async () => {
    asMrDev();
    const result = await timetableTemplate("sunrise", SESSION);
    if (!result.ok) throw new Error(result.error);
    const ExcelJS = (await import("exceljs")).default;
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(Buffer.from(result.base64, "base64") as unknown as ArrayBuffer);
    const lists = book.getWorksheet("Lists")!;
    const column = (c: number) => lists.getColumn(c).values.slice(1);
    expect(column(3)).toEqual(["Section", "4-A"]);
    expect(column(4)).toEqual(["Subject", "Mathematics (4-A)"]);
  });
});
