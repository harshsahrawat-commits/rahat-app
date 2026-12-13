import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * gateTimetable(), the check the timetable's week actions start with
 * (docs/timetable.md, "Who enters the week"; audit F-250): the admin enters
 * every Section's week, the Timetable in Charge their Classes' Sections, and
 * anyone else is told who may. Who is asking and the database's answer,
 * sections_i_timetable(), are mocked here; the tenant suite proves the answer.
 */

const { mockStaffForAction, mockSections } = vi.hoisted(() => ({
  mockStaffForAction: vi.fn(),
  mockSections: vi.fn(),
}));
vi.mock("@/lib/school/admin-action", () => ({ adminForAction: vi.fn() }));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("./timetable/access", () => ({ sectionsIEnterTimetable: mockSections }));

import { gateTimetable } from "./action-gate";

const actor = { supabase: {}, schoolId: "school-1", slug: "sunrise", staffId: "staff-1" };
/** Who is asking, as lib/school/staff-actor.ts answers it. */
const asked = (role: string) => ({ ok: true, actor: { ...actor, userId: "user-1", role, fullName: null, codes: [] } });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("who enters the timetable's week (gateTimetable)", () => {
  it("lets Mrs Rao, the admin, enter every Section's week without asking which", async () => {
    mockStaffForAction.mockResolvedValue(asked("admin"));
    expect(await gateTimetable("sunrise")).toEqual({ ok: true, actor: { ...actor, sections: null } });
    expect(mockSections).not.toHaveBeenCalled();
  });

  it("lets Mr Dev, Timetable in Charge for Class 9, enter only his Classes' Sections", async () => {
    mockStaffForAction.mockResolvedValue(asked("teacher"));
    mockSections.mockResolvedValue(new Set(["section-9a"]));
    expect(await gateTimetable("sunrise")).toEqual({ ok: true, actor: { ...actor, sections: new Set(["section-9a"]) } });
  });

  it("tells Ms Pillai, who does not hold the job, that only the admin or the Timetable in Charge can change it", async () => {
    mockStaffForAction.mockResolvedValue(asked("teacher"));
    mockSections.mockResolvedValue(new Set());
    expect(await gateTimetable("sunrise")).toEqual({ ok: false, error: "Only your school's admin or its Timetable in Charge can change this." });
    mockStaffForAction.mockResolvedValue({ ok: false, refusal: "not_staff" });
    expect(await gateTimetable("sunrise")).toEqual({ ok: false, error: "Only your school's admin or its Timetable in Charge can change this." });
  });

  it("asks someone signed out to sign in, and answers a failed read with try again, never with a refusal", async () => {
    mockStaffForAction.mockResolvedValue({ ok: false, refusal: "sign_in" });
    expect(await gateTimetable("sunrise")).toMatchObject({ ok: false, error: expect.stringMatching(/sign in/i) });
    mockStaffForAction.mockResolvedValue(asked("teacher"));
    mockSections.mockRejectedValue(new Error("down"));
    expect(await gateTimetable("sunrise")).toEqual({ ok: false, error: "Couldn't save. Try again in a moment." });
  });
});
