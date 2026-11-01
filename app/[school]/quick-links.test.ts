import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

// The Quick links' read: the person's own rows, named, each re-checked
// against the menu's places and the person's row rules, at most four. Row
// rules keeping the rows the person's own are the tenant-isolation suite's.

const { mockStaffForPage, mockDescribeGroups } = vi.hoisted(() => ({
  mockStaffForPage: vi.fn(),
  mockDescribeGroups: vi.fn(),
}));
vi.mock("@/lib/school/staff-actor", () => ({ staffForPage: mockStaffForPage }));
vi.mock("./marks/read", () => ({ describeGroups: mockDescribeGroups }));

import { readQuickLinks } from "./quick-links";

const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const at = (n: number) => `2026-11-01T08:${String(n).padStart(2, "0")}:00+05:30`;
const everyone = { isAdmin: false, runsAdmissions: false, isClassTeacher: true, usesMarks: true, writesRemarks: false, writesNotices: false };

function db(responses: MockResponses) {
  const mock = createMockSupabase({ user: { id: "t-1" }, responses });
  return { mock, client: mock as unknown as SupabaseClient<Database> };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("readQuickLinks", () => {
  it("names each link, pins first, and puts a suggestion's line under it", async () => {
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
    const links = await readQuickLinks(client as never, SCHOOL, "sunrise", everyone);
    expect(links.map((l) => [l.title, l.href, l.suggested, l.because])).toEqual([
      ["7-C register", `/sunrise/sections/${id(70)}/attendance`, false, null],
      ["Asha Rao", `/sunrise/students/${id(80)}`, false, null],
      ["Your Class", "/sunrise/your-class", true, "You open it most afternoons"],
    ]);
    const rows = mock.callsFor("habit_arrangement");
    expect(rows).toContainEqual(expect.objectContaining({ method: "in", args: ["kind", ["pin", "change"]] }));
    expect(rows).toContainEqual(expect.objectContaining({ method: "is", args: ["ended_at", null] }));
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
    const links = await readQuickLinks(client as never, SCHOOL, "sunrise", everyone);
    expect(links.map((l) => l.title)).toEqual(["School calendar"]);
  });

  it("names a group as Marks does, and a test by its name and its group's", async () => {
    mockStaffForPage.mockResolvedValue({ schoolId: SCHOOL });
    mockDescribeGroups.mockResolvedValue([{ id: id(60), label: "Science, 8-B" }]);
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
    const links = await readQuickLinks(client as never, SCHOOL, "sunrise", everyone);
    expect(links.map((l) => l.title)).toEqual(["Marks, Science, 8-B", "Unit test 2, Science, 8-B"]);
    expect(mockDescribeGroups).toHaveBeenCalledWith({ schoolId: SCHOOL }, [id(60)]);
  });

  it("throws when a read fails, so the menu leaves Quick links out rather than showing them empty", async () => {
    const { client } = db({ "habit_arrangement.select": { data: null, error: { code: "42501", message: "permission denied" } } });
    await expect(readQuickLinks(client as never, SCHOOL, "sunrise", everyone)).rejects.toBeTruthy();
  });
});
