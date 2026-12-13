import { describe, expect, it } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { schoolAttendanceToday } from "@/lib/attendance/school-today";
import { clockInIndia } from "@/lib/timetable/times";
import { readAttendanceTodayTile } from "./attendance-today-read";

/**
 * Who has the "Attendance today" tile on the home page: the principal as the
 * database counts them and the admin (Harsh, 13 December 2026), nobody else.
 * What it counts is lib/attendance/school-today.ts's, tested beside it; here,
 * on a day no school year holds, only who is given the tile.
 */

const SCHOOL = "00000000-0000-4000-8000-000000000001";
const TODAY = "2026-12-13";
const NOW = new Date("2026-12-13T05:00:00Z");
const noYear: MockResponses = { "academic_sessions.select": { data: [] } };

function actor(role: string, responses: MockResponses) {
  return { supabase: createMockSupabase({ user: { id: "u" }, responses }) as never, schoolId: SCHOOL, role };
}
const asked = (a: { supabase: unknown }) => (a.supabase as { calls: { table: string }[] }).calls.map((c) => c.table);

describe("who has the Attendance today tile on the home page", () => {
  it("gives Anita, the admin, the tile without asking whether she is the principal (Harsh, 13 December 2026)", async () => {
    const a = actor("admin", noYear);
    expect(await readAttendanceTodayTile(a, TODAY, NOW, async () => [])).toEqual(schoolAttendanceToday([], clockInIndia(NOW)));
    expect(asked(a)).toContain("academic_sessions");
    expect(asked(a)).not.toContain("rpc.schools_i_principal");
  });

  it("gives the principal the tile, and none to an in-charge the database does not count as the principal, or to a teacher", async () => {
    expect(await readAttendanceTodayTile(actor("principal", { ...noYear, "rpc.schools_i_principal": { data: [SCHOOL] } }), TODAY, NOW, async () => [])).not.toBeNull();
    expect(await readAttendanceTodayTile(actor("principal", { ...noYear, "rpc.schools_i_principal": { data: [] } }), TODAY, NOW, async () => [])).toBeNull();
    expect(await readAttendanceTodayTile(actor("teacher", { ...noYear, "rpc.schools_i_principal": { data: [SCHOOL] } }), TODAY, NOW, async () => [])).toBeNull();
  });
});
