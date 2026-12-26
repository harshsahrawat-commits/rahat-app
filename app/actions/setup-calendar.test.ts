import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * School set-up's calendar actions (the school calendar flow), with the admin
 * check and the school's words mocked. The database's own rules (only the
 * admin writes, every check again, history kept) are proven in the
 * tenant-isolation suite (supabase/rls.integration.test.ts, "school
 * calendar"); here: what is checked first, what is sent, and the refusals in
 * words.
 */

const { mockGateAdmin, mockRevalidatePath, mockReadSettings, mockCreateAdminClient, mockReadPages } = vi.hoisted(() => ({
  mockGateAdmin: vi.fn(),
  mockRevalidatePath: vi.fn(),
  mockReadSettings: vi.fn(),
  mockCreateAdminClient: vi.fn(),
  mockReadPages: vi.fn(),
}));
vi.mock("@/app/[school]/admin/action-gate", () => ({ gateAdmin: mockGateAdmin }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));
vi.mock("@/lib/settings/read", () => ({ readSchoolSettings: mockReadSettings }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: mockCreateAdminClient }));
vi.mock("@/lib/calendar/planner-reader", () => ({ readPlannerPages: mockReadPages }));

import {
  announceCalendarChange,
  plannerUploadLinks,
  readPlanner,
  removeCalendarDay,
  removeCalendarWeek,
  saveCalendarDay,
  saveCalendarWeek,
  savePlannerDays,
  type CalendarDayInput,
} from "./setup-calendar";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const SESSION = id(2);
const NURSERY = id(3);
const DAY = id(4);
const SESSION_ROW = { name: "2026-27", starts_on: "2026-04-01", ends_on: "2027-03-31" };

function asAdmin(responses: MockResponses = {}) {
  const supabase = createMockSupabase({ user: { id: "admin-user" }, responses });
  mockGateAdmin.mockResolvedValue({ ok: true, actor: { supabase, schoolId: SCHOOL, slug: "dev-school", staffId: id(9) } });
  return supabase;
}

const diwali: CalendarDayInput = {
  sessionId: SESSION,
  kind: "closed",
  name: "  Diwali   break ",
  startsOn: "2026-11-06",
  endsOn: "2026-11-10",
  wholeSchool: true,
  classLevelIds: [],
  marksDueOn: "",
  replaces: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockReadSettings.mockResolvedValue({ termForClass: "Class", termForSection: "Section" });
});

describe("the week", () => {
  it("starts the calendar with the school's Saturdays, as the admin", async () => {
    const supabase = asAdmin({ "rpc.save_calendar_week": { data: id(7) } });
    expect(await saveCalendarWeek("dev-school", { sessionId: SESSION, classLevelId: null, saturdays: "second_fourth_off" })).toEqual({
      ok: true,
      id: id(7),
    });
    expect(supabase.callsFor("rpc.save_calendar_week")[0]!.args).toEqual([
      { p_session: SESSION, p_class_level: null, p_saturdays: "second_fourth_off" },
    ]);
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("refuses no choice of Saturdays before asking who is asking, and passes on the admin check's refusal", async () => {
    expect(await saveCalendarWeek("dev-school", { sessionId: SESSION, classLevelId: null, saturdays: "" })).toEqual({
      ok: false,
      error: "Choose which Saturdays your school opens.",
      field: "saturdays",
    });
    expect(mockGateAdmin).not.toHaveBeenCalled();
    mockGateAdmin.mockResolvedValue({ ok: false, error: "Only your school's admin can change this." });
    expect(await saveCalendarWeek("dev-school", { sessionId: SESSION, classLevelId: NURSERY, saturdays: "none" })).toEqual({
      ok: false,
      error: "Only your school's admin can change this.",
    });
  });

  it("puts the database's refusals into words", async () => {
    asAdmin({ "rpc.save_calendar_week": { error: { code: "23514", hint: "calendar_not_started" } } });
    expect(await saveCalendarWeek("dev-school", { sessionId: SESSION, classLevelId: NURSERY, saturdays: "none" })).toEqual({
      ok: false,
      error: "Choose the school's Saturdays first.",
      field: "saturdays",
    });
    asAdmin({ "rpc.remove_calendar_week": { error: { code: "23514", hint: "calendar_week_school" } } });
    expect(await removeCalendarWeek("dev-school", id(7))).toEqual({
      ok: false,
      error: "The school's own Saturdays can be changed, not removed.",
    });
    asAdmin({ "rpc.save_calendar_week": { error: { code: "42501", hint: "calendar_not_allowed" } } });
    expect(await saveCalendarWeek("dev-school", { sessionId: SESSION, classLevelId: null, saturdays: "all" })).toEqual({
      ok: false,
      error: "Only your school's admin can change this.",
    });
    asAdmin({ "rpc.save_calendar_week": { error: { code: "08006" } } });
    expect(await saveCalendarWeek("dev-school", { sessionId: SESSION, classLevelId: null, saturdays: "all" })).toEqual({
      ok: false,
      error: "Couldn't save. Try again in a moment.",
    });
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("lets a Class follow the school's Saturdays again", async () => {
    const supabase = asAdmin();
    expect(await removeCalendarWeek("dev-school", id(7))).toEqual({ ok: true });
    expect(supabase.callsFor("rpc.remove_calendar_week")[0]!.args).toEqual([{ p_week: id(7) }]);
    expect(await removeCalendarWeek("dev-school", "not-an-id")).toEqual({
      ok: false,
      error: "That has already changed. Reload the page.",
    });
  });
});

describe("a day", () => {
  it("saves a holiday for the whole school, its name tidied, as one day of save_calendar_days", async () => {
    const supabase = asAdmin({ "academic_sessions.select": { data: SESSION_ROW }, "rpc.save_calendar_days": { data: [DAY] } });
    expect(await saveCalendarDay("dev-school", diwali)).toEqual({ ok: true, id: DAY });
    expect(supabase.callsFor("rpc.save_calendar_days")[0]!.args).toEqual([
      {
        p_session: SESSION,
        p_days: [
          {
            kind: "closed",
            name: "Diwali break",
            starts_on: "2026-11-06",
            ends_on: "2026-11-10",
            whole_school: true,
            class_level_ids: [],
            marks_due_on: null,
            replaces: null,
          },
        ],
      },
    ]);
  });

  it("changes a day by naming the one it replaces, for chosen Classes, with an exam week's marks date", async () => {
    const supabase = asAdmin({ "academic_sessions.select": { data: SESSION_ROW }, "rpc.save_calendar_days": { data: [id(8)] } });
    const exam = {
      ...diwali,
      kind: "exam",
      name: "Half-Yearly examinations",
      startsOn: "2026-09-14",
      endsOn: "2026-09-25",
      wholeSchool: false,
      classLevelIds: [NURSERY],
      marksDueOn: "2026-10-10",
      replaces: DAY,
    };
    expect(await saveCalendarDay("dev-school", exam)).toEqual({ ok: true, id: id(8) });
    expect(supabase.callsFor("rpc.save_calendar_days")[0]!.args[0]).toMatchObject({
      p_days: [{ kind: "exam", whole_school: false, class_level_ids: [NURSERY], marks_due_on: "2026-10-10", replaces: DAY }],
    });
  });

  it("refuses what the form can check before asking who is asking", async () => {
    const cases: [Partial<CalendarDayInput>, string, string][] = [
      [{ kind: "picnic" }, "Choose what kind of day this is.", "kind"],
      [{ name: "   " }, "Give it a name, such as Diwali break.", "name"],
      [{ name: "x".repeat(81) }, "Keep the name to 80 characters.", "name"],
      [{ startsOn: "" }, "Give the first and the last day.", "dates"],
      [{ endsOn: "2026-02-30" }, "That is not a real date.", "dates"],
      [{ endsOn: "2026-11-05" }, "The last day can't be before the first.", "dates"],
      [{ wholeSchool: false, classLevelIds: [] }, "Choose the whole school, or at least one Class.", "classes"],
      [{ wholeSchool: true, classLevelIds: [NURSERY] }, "Choose the whole school, or at least one Class.", "classes"],
      [{ kind: "exam", marksDueOn: "2026-11-09" }, "Marks must be due on or after the exam week's last day, and within 90 days of it.", "marksDue"],
      [{ kind: "exam", marksDueOn: "2027-02-09" }, "Marks must be due on or after the exam week's last day, and within 90 days of it.", "marksDue"],
      [{ kind: "exam", marksDueOn: "soon" }, "The date marks are due is not a real date.", "marksDue"],
    ];
    for (const [over, error, field] of cases) {
      expect(await saveCalendarDay("dev-school", { ...diwali, ...over }), error).toEqual({ ok: false, error, field });
    }
    expect(mockGateAdmin).not.toHaveBeenCalled();
  });

  it("sends no marks date for a day that is not an exam week", async () => {
    const supabase = asAdmin({ "academic_sessions.select": { data: SESSION_ROW }, "rpc.save_calendar_days": { data: [DAY] } });
    await saveCalendarDay("dev-school", { ...diwali, marksDueOn: "2026-11-20" });
    expect(supabase.callsFor("rpc.save_calendar_days")[0]!.args[0]).toMatchObject({ p_days: [{ marks_due_on: null }] });
  });

  it("names the session's dates when a day falls outside them, and asks nothing of the database", async () => {
    const supabase = asAdmin({ "academic_sessions.select": { data: SESSION_ROW } });
    expect(await saveCalendarDay("dev-school", { ...diwali, startsOn: "2027-03-30", endsOn: "2027-04-02" })).toEqual({
      ok: false,
      error: "The dates must fall inside 2026-27: 1 April 2026 to 31 March 2027.",
      field: "dates",
    });
    expect(supabase.callsFor("rpc.save_calendar_days")).toHaveLength(0);
    asAdmin({ "academic_sessions.select": { data: null } });
    expect(await saveCalendarDay("dev-school", diwali)).toEqual({ ok: false, error: "That session no longer exists." });
  });

  it("says the school's word for Class in a refusal", async () => {
    mockReadSettings.mockResolvedValue({ termForClass: "Grade", termForSection: "Division" });
    asAdmin({
      "academic_sessions.select": { data: SESSION_ROW },
      "rpc.save_calendar_days": { error: { code: "23514", hint: "calendar_day_classes" } },
    });
    expect(await saveCalendarDay("dev-school", { ...diwali, wholeSchool: false, classLevelIds: [NURSERY] })).toEqual({
      ok: false,
      error: "Choose the whole school, or at least one Grade.",
      field: "classes",
    });
  });

  it("removes a day, and says so plainly when it was already changed", async () => {
    const supabase = asAdmin();
    expect(await removeCalendarDay("dev-school", DAY)).toEqual({ ok: true });
    expect(supabase.callsFor("rpc.remove_calendar_day")[0]!.args).toEqual([{ p_day: DAY }]);
    asAdmin({ "rpc.remove_calendar_day": { error: { code: "23514", hint: "calendar_day_unknown" } } });
    expect(await removeCalendarDay("dev-school", DAY)).toEqual({
      ok: false,
      error: "That day has already been changed or removed. Reload the page.",
    });
  });
});

describe("telling staff and families", () => {
  const what = "School is closed on Tue, 3 Nov 2026: Heavy rain";

  it("sends the sentence the admin saw, trimmed, as the admin", async () => {
    const supabase = asAdmin({ "rpc.announce_calendar_change": { data: id(8) } });
    expect(await announceCalendarChange("dev-school", { dayId: DAY, what: ` ${what} ` })).toEqual({ ok: true });
    expect(supabase.callsFor("rpc.announce_calendar_change")[0]!.args).toEqual([{ p_day: DAY, p_what: what }]);
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("refuses an empty or too long sentence, or no day, before asking who is asking", async () => {
    for (const input of [
      { dayId: DAY, what: "   " },
      { dayId: DAY, what: "x".repeat(201) },
      { dayId: "not-a-day", what },
    ]) {
      expect((await announceCalendarChange("dev-school", input)).ok).toBe(false);
    }
    expect(mockGateAdmin).not.toHaveBeenCalled();
  });

  it("passes on the admin check's refusal, and puts the database's into words", async () => {
    mockGateAdmin.mockResolvedValue({ ok: false, error: "Only the school's admin can do this." });
    expect(await announceCalendarChange("dev-school", { dayId: DAY, what })).toEqual({ ok: false, error: "Only the school's admin can do this." });
    asAdmin({ "rpc.announce_calendar_change": { error: { code: "42501", hint: "calendar_not_allowed" } } });
    expect((await announceCalendarChange("dev-school", { dayId: DAY, what })).ok).toBe(false);
    asAdmin({ "rpc.announce_calendar_change": { error: { code: "23514", hint: "calendar_announcement" } } });
    expect(await announceCalendarChange("dev-school", { dayId: DAY, what })).toEqual({
      ok: false,
      error: "That sentence can't be sent: it must be up to 200 characters.",
    });
  });
});

describe("the year planner", () => {
  const FILE = id(5);
  const PDF = { type: "application/pdf", size: 2_000_000 };
  const signed = vi.fn();
  const download = vi.fn();

  beforeEach(() => {
    signed.mockImplementation(async (path: string) => ({ data: { token: `token-for-${path}` }, error: null }));
    download.mockResolvedValue({ data: new Blob(["%PDF-1.4"]), error: null });
    mockCreateAdminClient.mockReturnValue({ storage: { from: () => ({ createSignedUploadUrl: signed, download, list: async () => ({ data: [], error: null }) }) } });
  });

  it("makes one link per page in the session's folder, after checking the files and the session", async () => {
    asAdmin({ "academic_sessions.select": { data: SESSION_ROW } });
    const result = await plannerUploadLinks("dev-school", { sessionId: SESSION, files: [{ type: "image/jpeg", size: 10 }, { type: "image/png", size: 10 }] });
    if (!result.ok) throw new Error(result.error);
    expect(result.links.map((l) => l.path)).toEqual([
      `arriving/${SCHOOL}/calendars/${SESSION}/${result.fileId}-1.jpg`,
      `arriving/${SCHOOL}/calendars/${SESSION}/${result.fileId}-2.png`,
    ]);
    expect(result.links[0]!.token).toBe(`token-for-${result.links[0]!.path}`);
  });

  it("refuses files that can't make a planner before asking who is asking, and a session that isn't the school's", async () => {
    expect(await plannerUploadLinks("dev-school", { sessionId: SESSION, files: [PDF, PDF] })).toEqual({
      ok: false,
      error: "A PDF is the whole planner on its own: choose it alone, or up to three photos.",
    });
    expect(await plannerUploadLinks("dev-school", { sessionId: SESSION, files: [{ type: "image/heic", size: 10 }] })).toEqual({
      ok: false,
      error: "Choose a PDF, a JPEG or a PNG.",
    });
    expect(mockGateAdmin).not.toHaveBeenCalled();
    asAdmin({ "academic_sessions.select": { data: null } });
    expect(await plannerUploadLinks("dev-school", { sessionId: SESSION, files: [PDF] })).toEqual({ ok: false, error: "That session no longer exists." });
    expect(signed).not.toHaveBeenCalled();
  });

  it("records the pages, reads them with the session and the Classes, and checks the reading", async () => {
    const supabase = asAdmin({
      "rpc.record_calendar_file": { data: 1 },
      "academic_sessions.select": { data: SESSION_ROW },
      "class_levels.select": { data: [{ id: NURSERY, name: "Nursery" }, { id: id(6), name: "Class I" }] },
      "calendar_files.select": { data: [{ n: 1, storage_path: `${SCHOOL}/calendars/${SESSION}/${FILE}-1.pdf`, content_type: "application/pdf" }] },
      "calendar_weeks.select": { data: [{ id: id(7), class_level_id: null, saturdays: "all" }] },
      "calendar_days.select": { data: [] },
    });
    mockReadPages.mockResolvedValue({
      ok: true,
      model: "claude-sonnet-5-5",
      reading: {
        saturdays: "second_fourth_off",
        days: [{ kind: "closed", name: "Diwali break", starts_on: "2026-11-06", ends_on: "2026-11-10", whole_school: false, classes: ["Nursery"], unsure: false, note: null }],
      },
    });
    const result = await readPlanner("dev-school", { sessionId: SESSION, fileId: FILE });
    if (!result.ok) throw new Error(result.error);
    expect(supabase.callsFor("rpc.record_calendar_file")[0]!.args).toEqual([{ p_session: SESSION, p_file: FILE }]);
    expect(download).toHaveBeenCalledWith(`${SCHOOL}/calendars/${SESSION}/${FILE}-1.pdf`);
    expect(mockReadPages.mock.calls[0]![0]).toEqual([{ contentType: "application/pdf", data: Buffer.from("%PDF-1.4") }]);
    expect(mockReadPages.mock.calls[0]![1]).toEqual({ sessionName: "2026-27", startsOn: "2026-04-01", endsOn: "2027-03-31", classes: ["Nursery", "Class I"] });
    expect(result.reading.saturdays).toBe("second_fourth_off");
    expect(result.reading.days).toMatchObject([{ name: "Diwali break", wholeSchool: false, classLevelIds: [NURSERY], already: false }]);
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("says plainly when nothing arrived, or when Rahat can't read, and keeps the file either way", async () => {
    asAdmin({ "rpc.record_calendar_file": { error: { code: "P0002", hint: "calendar_file_empty" } } });
    expect(await readPlanner("dev-school", { sessionId: SESSION, fileId: FILE })).toEqual({ ok: false, error: "The file didn't arrive. Try the upload again." });
    expect(mockReadPages).not.toHaveBeenCalled();

    const responses = {
      "rpc.record_calendar_file": { data: 1 },
      "academic_sessions.select": { data: SESSION_ROW },
      "calendar_files.select": { data: [{ n: 1, storage_path: "p.pdf", content_type: "application/pdf" }] },
    };
    asAdmin(responses);
    mockReadPages.mockResolvedValue({ ok: false, reason: "no_key" });
    expect(await readPlanner("dev-school", { sessionId: SESSION, fileId: FILE })).toEqual({
      ok: false,
      error: "Rahat can't read planners just now. Your planner is kept here; add the days by hand.",
    });
    asAdmin(responses);
    mockReadPages.mockResolvedValue({ ok: false, reason: "failed" });
    expect(await readPlanner("dev-school", { sessionId: SESSION, fileId: FILE })).toEqual({
      ok: false,
      error: "Rahat couldn't read this planner. It is kept here: try again with a clearer copy, or add the days by hand.",
    });
    asAdmin(responses);
    download.mockResolvedValue({ data: null, error: { message: "gone" } });
    expect(await readPlanner("dev-school", { sessionId: SESSION, fileId: FILE })).toEqual({ ok: false, error: "Couldn't save. Try again in a moment." });
  });

  it("never reads a planner whose pages the clock has claimed for erasing once it was read in (audit F-096)", async () => {
    asAdmin({
      "rpc.record_calendar_file": { data: 2 },
      "academic_sessions.select": { data: SESSION_ROW },
      "calendar_files.select": {
        data: [
          { n: 1, storage_path: "p-1.png", content_type: "image/png", erasing_since: null },
          { n: 2, storage_path: "p-2.png", content_type: "image/png", erasing_since: "2026-12-10T09:00:00Z" },
        ],
      },
    });
    download.mockClear();
    expect(await readPlanner("dev-school", { sessionId: SESSION, fileId: FILE })).toEqual({
      ok: false,
      error: "That upload is no longer here. Upload the planner again.",
    });
    expect(download).not.toHaveBeenCalled();
    expect(mockReadPages).not.toHaveBeenCalled();
  });

  const diwaliDay = { kind: "closed", name: " Diwali  break ", startsOn: "2026-11-06", endsOn: "2026-11-10", wholeSchool: true, classLevelIds: [], marksDueOn: "" };

  it("starts the calendar with the planner's Saturdays, then adds every day kept in one call naming the upload", async () => {
    const supabase = asAdmin({ "academic_sessions.select": { data: SESSION_ROW }, "calendar_weeks.select": { data: null } });
    expect(
      await savePlannerDays("dev-school", {
        sessionId: SESSION,
        fileId: FILE,
        saturdays: "second_fourth_off",
        days: [diwaliDay, { ...diwaliDay, kind: "exam", name: "Half-Yearly", startsOn: "2026-09-14", endsOn: "2026-09-25", wholeSchool: false, classLevelIds: [NURSERY], marksDueOn: "2026-10-10" }],
      }),
    ).toEqual({ ok: true });
    expect(supabase.callsFor("rpc.save_calendar_week")[0]!.args).toEqual([{ p_session: SESSION, p_class_level: null, p_saturdays: "second_fourth_off" }]);
    expect(supabase.callsFor("rpc.save_calendar_days")[0]!.args).toEqual([
      {
        p_session: SESSION,
        p_file: FILE,
        p_days: [
          { kind: "closed", name: "Diwali break", starts_on: "2026-11-06", ends_on: "2026-11-10", whole_school: true, class_level_ids: [], marks_due_on: null, replaces: null },
          { kind: "exam", name: "Half-Yearly", starts_on: "2026-09-14", ends_on: "2026-09-25", whole_school: false, class_level_ids: [NURSERY], marks_due_on: "2026-10-10", replaces: null },
        ],
      },
    ]);
  });

  it("leaves the Saturdays alone when they are the calendar's already, or not sent", async () => {
    const supabase = asAdmin({ "academic_sessions.select": { data: SESSION_ROW }, "calendar_weeks.select": { data: { saturdays: "all" } } });
    await savePlannerDays("dev-school", { sessionId: SESSION, fileId: FILE, saturdays: "all", days: [diwaliDay] });
    await savePlannerDays("dev-school", { sessionId: SESSION, fileId: FILE, saturdays: "", days: [diwaliDay] });
    expect(supabase.callsFor("rpc.save_calendar_week")).toHaveLength(0);
    expect(supabase.callsFor("rpc.save_calendar_days")).toHaveLength(2);
  });

  it("names the line at fault, and asks for the Saturdays when the calendar isn't started", async () => {
    expect(await savePlannerDays("dev-school", { sessionId: SESSION, fileId: FILE, saturdays: "", days: [{ ...diwaliDay, endsOn: "2026-11-01" }] })).toEqual({
      ok: false,
      error: "Diwali break: The last day can't be before the first.",
    });
    expect(await savePlannerDays("dev-school", { sessionId: SESSION, fileId: FILE, saturdays: "", days: [] })).toEqual({
      ok: false,
      error: "Tick at least one entry to add, or close without adding.",
    });
    expect(mockGateAdmin).not.toHaveBeenCalled();

    asAdmin({ "academic_sessions.select": { data: SESSION_ROW }, "calendar_weeks.select": { data: { saturdays: "all" } } });
    expect(
      await savePlannerDays("dev-school", { sessionId: SESSION, fileId: FILE, saturdays: "", days: [{ ...diwaliDay, startsOn: "2027-03-30", endsOn: "2027-04-02" }] }),
    ).toEqual({ ok: false, error: "Diwali break: The dates must fall inside 2026-27: 1 April 2026 to 31 March 2027." });

    const supabase = asAdmin({ "academic_sessions.select": { data: SESSION_ROW }, "calendar_weeks.select": { data: null } });
    expect(await savePlannerDays("dev-school", { sessionId: SESSION, fileId: FILE, saturdays: "", days: [diwaliDay] })).toEqual({
      ok: false,
      error: "Choose the school's Saturdays first.",
      field: "saturdays",
    });
    expect(supabase.callsFor("rpc.save_calendar_days")).toHaveLength(0);
  });

  it("puts an upload the database doesn't know into words", async () => {
    asAdmin({
      "academic_sessions.select": { data: SESSION_ROW },
      "calendar_weeks.select": { data: { saturdays: "all" } },
      "rpc.save_calendar_days": { error: { code: "23514", hint: "calendar_file_unknown" } },
    });
    expect(await savePlannerDays("dev-school", { sessionId: SESSION, fileId: FILE, saturdays: "", days: [diwaliDay] })).toEqual({
      ok: false,
      error: "That upload is no longer here. Upload the planner again.",
    });
  });
});
