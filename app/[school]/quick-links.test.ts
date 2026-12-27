import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

// The Quick links' read: the person's own rows, named, each re-checked
// against the menu's places and the person's row rules, at most four. Row
// rules keeping the rows the person's own are the tenant-isolation suite's.

const mocks = vi.hoisted(() => ({
  staffForPage: vi.fn(),
  registersITakeToday: vi.fn(),
  codesForChild: vi.fn(),
  describeGroups: vi.fn(),
  readMayMarkAmong: vi.fn(),
  readRemarkGroups: vi.fn(),
  readMyClassSections: vi.fn(),
  staffNotices: vi.fn(),
  sectionsIEnterTimetable: vi.fn(),
  todaysRegistersRead: vi.fn(),
}));
const { staffForPage: mockStaffForPage, describeGroups: mockDescribeGroups } = mocks;
vi.mock("@/lib/school/staff-actor", () => ({
  staffForPage: mocks.staffForPage,
  codesForChild: mocks.codesForChild,
}));
vi.mock("@/lib/attendance/takers", () => ({ registersITakeToday: mocks.registersITakeToday }));
vi.mock("./marks/read", () => ({ describeGroups: mocks.describeGroups, readMayMarkAmong: mocks.readMayMarkAmong }));
vi.mock("./remarks/read", () => ({
  readRemarkGroups: mocks.readRemarkGroups,
  writesRemarks: (actor: { codes: string[] }) => actor.codes.includes("remarks.write"),
}));
vi.mock("./your-class/read", () => ({ readMyClassSections: mocks.readMyClassSections }));
vi.mock("./admin/timetable/access", () => ({ sectionsIEnterTimetable: mocks.sectionsIEnterTimetable }));
vi.mock("./notices/received", () => ({ staffNotices: mocks.staffNotices }));
vi.mock("./classes/attendance-rules-read", () => ({
  todaysRegistersRead: mocks.todaysRegistersRead,
  readsRegister: (reads: "all" | ReadonlySet<string>, id: string) => reads === "all" || reads.has(id),
}));

import { opensPage, opensPages, readQuickLinks } from "./quick-links";

const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const at = (n: number) => `2026-11-01T08:${String(n).padStart(2, "0")}:00+05:30`;
const everyone = { isAdmin: false, runsAdmissions: false, registersBoard: false, isClassTeacher: true, seesClasses: false, usesMarks: true, setsHomework: false, writesRemarks: false, writesNotices: false, opensNotices: false, looksAfterSalaries: false, keepsFees: false, keepsTransport: false, keepsLibrary: false, opensMedicalRoom: false, arrangesCover: false, entersTimetable: false, followsBoard: false };

function db(responses: MockResponses) {
  const mock = createMockSupabase({ user: { id: "t-1" }, responses });
  return { mock, client: mock as unknown as SupabaseClient<Database> };
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe("readQuickLinks", () => {
  it("names each link, pins first, and puts a suggestion's line under it", async () => {
    mockStaffForPage.mockResolvedValue({ schoolId: SCHOOL, codes: [] });
    mocks.registersITakeToday.mockResolvedValue(new Set([id(70)]));
    const { client, mock } = db({
      "habit_arrangement.select": {
        data: [
          { id: id(1), kind: "change", key: "link:/your-class", value: { slot: "link", screen: "/your-class", hour: 13 }, started_at: at(1) },
          {
            id: id(2),
            kind: "pin",
            key: "x",
            value: { screen: "/sections/[sectionId]/attendance", subject_kind: "section", subject_id: id(70) },
            started_at: at(2),
          },
          { id: id(3), kind: "pin", key: "x", value: { screen: "/students/[studentId]", subject_kind: "child", subject_id: id(80) }, started_at: at(3) },
        ],
        error: null,
      },
      "sections.select": { data: [{ id: id(70), name: "C", class_levels: { name: "Class 7", short_name: "7" } }], error: null },
      "students.select": { data: [{ id: id(80), full_name: "Asha Rao" }], error: null },
    });
    const links = await readQuickLinks(client as never, SCHOOL, "sunrise", everyone, "teacher");
    expect(links.map((l) => [l.title, l.href, l.suggested, l.because])).toEqual([
      ["7-C register", `/sunrise/sections/${id(70)}/attendance`, false, null],
      ["Asha Rao", `/sunrise/students/${id(80)}`, false, null],
      ["Your Class", "/sunrise/your-class", true, "You open it most afternoons"],
    ]);
    const rows = mock.callsFor("habit_arrangement");
    expect(rows).toContainEqual(expect.objectContaining({ method: "in", args: ["kind", ["pin", "change"]] }));
    expect(rows).toContainEqual(expect.objectContaining({ method: "is", args: ["ended_at", null] }));
  });

  // Harsh, 5 December 2026 (audit F-254): Rahat never arranges the admin's screens, but a pin is her own choice.
  it("Mrs Rao (admin) is never suggested a Quick link, and the pages she pinned herself stay", async () => {
    const { client } = db({
      "habit_arrangement.select": {
        data: [
          { id: id(1), kind: "change", key: "link:/calendar", value: { slot: "link", screen: "/calendar", hour: 9 }, started_at: at(1) },
          { id: id(2), kind: "pin", key: "x", value: { screen: "/students/[studentId]", subject_kind: "child", subject_id: id(80) }, started_at: at(2) },
        ],
        error: null,
      },
      "students.select": { data: [{ id: id(80), full_name: "Asha Rao" }], error: null },
    });
    const links = await readQuickLinks(client as never, SCHOOL, "sunrise", { ...everyone, isAdmin: true }, "admin");
    expect(links.map((l) => [l.title, l.suggested])).toEqual([["Asha Rao", false]]);
  });

  it("Mrs Sharma (teacher; Class teacher of 3-A) is still suggested a Quick link beside her pins", async () => {
    const { client } = db({
      "habit_arrangement.select": {
        data: [
          { id: id(1), kind: "change", key: "link:/calendar", value: { slot: "link", screen: "/calendar", hour: 9 }, started_at: at(1) },
          { id: id(2), kind: "pin", key: "x", value: { screen: "/students/[studentId]", subject_kind: "child", subject_id: id(80) }, started_at: at(2) },
        ],
        error: null,
      },
      "students.select": { data: [{ id: id(80), full_name: "Asha Rao" }], error: null },
    });
    const links = await readQuickLinks(client as never, SCHOOL, "sunrise", everyone, "teacher");
    expect(links.map((l) => [l.title, l.suggested])).toEqual([
      ["Asha Rao", false],
      ["Calendar", true],
    ]);
  });

  it("sets aside a link to a record the person cannot read now, or to a place the menu does not show them", async () => {
    const { client } = db({
      "habit_arrangement.select": {
        data: [
          { id: id(1), kind: "pin", key: "x", value: { screen: "/students/[studentId]", subject_kind: "child", subject_id: id(80) }, started_at: at(1) },
          { id: id(2), kind: "pin", key: "x", value: { screen: "/admissions" }, started_at: at(2) },
          { id: id(3), kind: "pin", key: "x", value: { screen: "/calendar" }, started_at: at(3) },
        ],
        error: null,
      },
      // The child is no longer in the person's reach: the row rules return nothing.
      "students.select": { data: [], error: null },
    });
    const links = await readQuickLinks(client as never, SCHOOL, "sunrise", everyone, "teacher");
    expect(links.map((l) => l.title)).toEqual(["Calendar"]);
  });

  it("names a notice that reached the person as its page does, for someone who writes none", async () => {
    // A teacher pinned a notice from the Principal: the notices table shows
    // them only what they sent, and the notice reached them.
    mocks.staffNotices.mockResolvedValue([
      { notice_id: id(90), title: "Sports day on Friday" },
      { notice_id: id(92), title: "Not pinned" },
    ]);
    const notice = (n: number, subject: number) => ({
      id: id(n),
      kind: "pin",
      key: "x",
      value: { screen: "/notices/[noticeId]", subject_kind: "notice", subject_id: id(subject) },
      started_at: at(n),
    });
    const { client } = db({
      "habit_arrangement.select": { data: [notice(1, 90), notice(2, 91)], error: null },
      "notices.select": { data: [], error: null },
    });
    const links = await readQuickLinks(client as never, SCHOOL, "sunrise", everyone, "teacher");
    // The one that reached them; one that neither reached them nor is theirs is set aside.
    expect(links.map((l) => [l.title, l.href])).toEqual([["Sports day on Friday", `/sunrise/notices/${id(90)}`]]);
    expect(mocks.staffNotices).toHaveBeenCalledWith("sunrise");
  });

  it("names a group as Marks does, and a test by its name and its group's", async () => {
    mockStaffForPage.mockResolvedValue({ schoolId: SCHOOL, codes: [] });
    mockDescribeGroups.mockResolvedValue([{ id: id(60), label: "Science, 8-B" }]);
    mocks.readMayMarkAmong.mockResolvedValue([id(60)]);
    const { client } = db({
      "habit_arrangement.select": {
        data: [
          { id: id(1), kind: "pin", key: "x", value: { screen: "/marks/groups/[groupId]", subject_kind: "group", subject_id: id(60) }, started_at: at(1) },
          { id: id(2), kind: "pin", key: "x", value: { screen: "/marks/tests/[testId]", subject_kind: "test", subject_id: id(61) }, started_at: at(2) },
        ],
        error: null,
      },
      "assessments.select": { data: [{ id: id(61), name: "Unit test 2", teaching_group_id: id(60) }], error: null },
    });
    const links = await readQuickLinks(client as never, SCHOOL, "sunrise", everyone, "teacher");
    expect(links.map((l) => l.title)).toEqual(["Marks, Science, 8-B", "Unit test 2, Science, 8-B"]);
    expect(mockDescribeGroups).toHaveBeenCalledWith({ schoolId: SCHOOL, codes: [] }, [id(60)]);
  });

  it("sets aside a link to a page that would refuse the person now, asked as the page asks it", async () => {
    // A member of staff who reads every Section's and child's name, but no
    // longer takes 7-C's register, keeps 8-B Science's marks, sees 6-A's
    // results or may write about Asha; the ones they still may stay.
    mocks.registersITakeToday.mockResolvedValue(new Set([id(71)]));
    mocks.codesForChild.mockResolvedValue([]);
    mocks.readMayMarkAmong.mockResolvedValue([]);
    mocks.readRemarkGroups.mockResolvedValue([{ id: id(61) }]);
    mocks.readMyClassSections.mockResolvedValue([]);
    const described = [
      { id: id(60), label: "Science, 8-B" },
      { id: id(61), label: "English, 8-B" },
    ];
    mockDescribeGroups.mockImplementation(async (_a: unknown, ids: readonly string[]) => described.filter((g) => ids.includes(g.id)));
    const pin = (n: number, screen: string, kind: string, subject: number) => ({
      id: id(n),
      kind: "pin",
      key: "x",
      value: { screen, subject_kind: kind, subject_id: id(subject) },
      started_at: at(n),
    });
    const { client, mock } = db({
      "habit_arrangement.select": {
        data: [
          pin(1, "/sections/[sectionId]/attendance", "section", 70),
          pin(2, "/sections/[sectionId]/attendance", "section", 71),
          pin(3, "/marks/groups/[groupId]", "group", 60),
          pin(4, "/remarks/groups/[groupId]", "group", 61),
          pin(5, "/remarks/children/[studentId]", "child", 80),
          pin(6, "/marks/sections/[sectionId]", "section", 72),
          pin(7, "/remarks/sections/[sectionId]", "section", 70),
        ],
        error: null,
      },
      "sections.select": {
        data: [70, 71, 72].map((n) => ({ id: id(n), name: "ABC"[n - 70], class_levels: { name: "Class 7", short_name: "7" } })),
        error: null,
      },
      "students.select": { data: [{ id: id(80), full_name: "Asha Rao" }], error: null },
      "rpc.result_sections_i_see": { data: [], error: null },
    });
    const actor = { schoolId: SCHOOL, codes: ["remarks.write"], supabase: client };
    mockStaffForPage.mockResolvedValue(actor);
    const links = await readQuickLinks(client as never, SCHOOL, "sunrise", { ...everyone, writesRemarks: true }, "teacher");
    expect(links.map((l) => l.title)).toEqual(["7-B register", "Remarks, English, 8-B"]);
    // One question for every register link (lib/attendance/takers.ts).
    expect(mocks.registersITakeToday).toHaveBeenCalledTimes(1);
    expect(mocks.codesForChild).toHaveBeenCalledWith(actor, id(80));
    expect(mock.callsFor("rpc.result_sections_i_see")[0]!.args).toEqual([{ p_school_id: SCHOOL }]);
  });

  it("asks a page's own question only when a link to that page is there", async () => {
    const { client } = db({
      "habit_arrangement.select": { data: [{ id: id(1), kind: "pin", key: "x", value: { screen: "/calendar" }, started_at: at(1) }], error: null },
    });
    expect((await readQuickLinks(client as never, SCHOOL, "sunrise", everyone, "teacher")).map((l) => l.title)).toEqual(["Calendar"]);
    expect(mockStaffForPage).not.toHaveBeenCalled();
    expect(mocks.registersITakeToday).not.toHaveBeenCalled();
  });

  it("throws when a read fails, so the menu leaves Quick links out rather than showing them empty", async () => {
    const { client } = db({ "habit_arrangement.select": { data: null, error: { code: "42501", message: "permission denied" } } });
    await expect(readQuickLinks(client as never, SCHOOL, "sunrise", everyone, "teacher")).rejects.toBeTruthy();
  });
});

describe("opensPage", () => {
  it("asks a Section's register the way the register asks it, and lets a page that asks nothing more open (#619)", async () => {
    const actor = { schoolId: SCHOOL, codes: [] } as never;
    mocks.registersITakeToday.mockResolvedValueOnce(new Set([id(71)]));
    expect(await opensPage(actor, "/sections/[sectionId]/attendance", id(70))).toBe(false);
    mocks.registersITakeToday.mockResolvedValueOnce(new Set([id(70)]));
    expect(await opensPage(actor, "/sections/[sectionId]/attendance", id(70))).toBe(true);
    expect(await opensPage(actor, "/classes/sections/[sectionId]", id(70))).toBe(true);
  });
  it("opens a Section's attendance under Classes only for whoever reads its register today, as that page asks (#987), so an in-charge who reads only 10-A is offered 10-A's", async () => {
    // The page turns away anyone else ("You don't read 4-A's register"), so the Rahat bar and Quick links ask it too (the reviewer's first reading of #1788).
    const actor = { schoolId: SCHOOL, codes: [], role: "principal", supabase: {} } as never;
    mocks.todaysRegistersRead.mockResolvedValueOnce(new Set([id(70)]));
    expect(await opensPages(actor, "/classes/sections/[sectionId]/attendance", [id(70), id(71), id(72)])).toEqual([id(70)]);
    expect(mocks.todaysRegistersRead).toHaveBeenLastCalledWith(actor, expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/));
    mocks.todaysRegistersRead.mockResolvedValueOnce("all");
    expect(await opensPages(actor, "/classes/sections/[sectionId]/attendance", [id(70), id(71)])).toEqual([id(70), id(71)]);
    // Asked once for every Section, however many.
    expect(mocks.todaysRegistersRead).toHaveBeenCalledTimes(2);
  });
  it("refuses a Section's week once Mr Dev, Timetable in Charge, no longer holds that Section", async () => {
    const actor = { schoolId: SCHOOL, codes: [], supabase: {} } as never;
    mocks.sectionsIEnterTimetable.mockResolvedValueOnce(new Set([id(71)]));
    expect(await opensPage(actor, "/timetable/sections/[sectionId]", id(70))).toBe(false);
    mocks.sectionsIEnterTimetable.mockResolvedValueOnce(new Set([id(70)]));
    expect(await opensPage(actor, "/timetable/sections/[sectionId]", id(70))).toBe(true);
  });
  it("refuses a group the person may keep that closed today, as the group's page does (#1051)", async () => {
    // The group is still among those the person may keep on its closing day,
    // but the group's page, like Marks, opens only an open group.
    const actor = { schoolId: SCHOOL, codes: [] } as never;
    mocks.readMayMarkAmong.mockResolvedValue([id(60)]);
    mockDescribeGroups.mockResolvedValueOnce([]);
    expect(await opensPage(actor, "/marks/groups/[groupId]", id(60))).toBe(false);
    expect(mocks.readMayMarkAmong).toHaveBeenLastCalledWith(actor, [id(60)]);
    mockDescribeGroups.mockResolvedValueOnce([{ id: id(60), label: "Science, 8-B" }]);
    expect(await opensPage(actor, "/marks/groups/[groupId]", id(60))).toBe(true);
  });
});
