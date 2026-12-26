import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

const { mockStaffForPage } = vi.hoisted(() => ({ mockStaffForPage: vi.fn() }));
vi.mock("@/lib/school/staff-actor", () => ({ staffForPage: mockStaffForPage }));
vi.mock("react", async (original) => ({ ...(await original<typeof import("react")>()), cache: (f: unknown) => f }));

import { medicalRoomForPage, readVisitsOn } from "./reads";

const SCHOOL = "school-dev";
function asStaff(role: string, works: unknown, more: MockResponses = {}) {
  const supabase = createMockSupabase({ responses: { "rpc.schools_i_record_health": works, ...more } as never });
  const actor = { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: "st", userId: "u", role, fullName: null, codes: ["health.see", "health.manage"] };
  mockStaffForPage.mockResolvedValue(actor);
  return actor;
}
beforeEach(() => vi.clearAllMocks());

describe("who opens the Medical room page", () => {
  it("Ms Joseph (nurse) opens it and writes", async () => {
    asStaff("custom", { data: [SCHOOL], error: null });
    expect(await medicalRoomForPage("sunrise")).toMatchObject({ writes: true });
  });

  it("Mrs Rao (admin) opens it and only reads", async () => {
    asStaff("admin", { data: [], error: null });
    expect(await medicalRoomForPage("sunrise")).toMatchObject({ writes: false });
  });

  it("the principal, a teacher who reads a child's health, a nurse of another school and a stranger find it not there", async () => {
    for (const role of ["principal", "teacher"]) {
      asStaff(role, { data: [], error: null });
      expect(await medicalRoomForPage("sunrise"), role).toBeNull();
    }
    asStaff("custom", { data: ["school-other"], error: null });
    expect(await medicalRoomForPage("sunrise")).toBeNull();
    mockStaffForPage.mockResolvedValue(null);
    expect(await medicalRoomForPage("sunrise")).toBeNull();
  });

  it("a failed read is an error, never an answer", async () => {
    asStaff("admin", { data: null, error: { message: "down" } });
    await expect(medicalRoomForPage("sunrise")).rejects.toThrow();
  });
});

describe("a day's visits", () => {
  const visit = { id: "v", student_id: "s", came_on: "2026-03-10", students: { full_name: "Aarav Sharma" } };
  const place = (from: string, to: string | null, section: string, level: string) => ({
    student_id: "s",
    valid_from: from,
    valid_to: to,
    sections: { name: section, class_levels: { name: `Class ${level}`, short_name: level } },
  });

  it("names the Section Aarav was in on that day, not the one he is in now", async () => {
    const actor = asStaff("custom", { data: [SCHOOL], error: null }, {
      "medical_visits.select": { data: [visit] },
      // Newest first, as the read orders them.
      "enrollments.select": { data: [place("2026-04-01", null, "A", "4"), place("2025-04-01", "2026-03-31", "B", "3")] },
    } as never);
    const [read] = await readVisitsOn(actor as never, "2026-03-10");
    expect(read).toMatchObject({ child: "Aarav Sharma", section: "3-B" });
  });
});
