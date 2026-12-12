import { describe, expect, it } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import { readCoverNews, readMyAbsences } from "./read";

/**
 * readCoverNews() with Supabase mocked: what each cover's row says about the
 * lesson's own teacher. A cover with no absence behind it stands in for a
 * teacher who has left the school by that day (confirm_cover(), L6b), and the
 * notes built from the row say so (./news.ts).
 */

const SCHOOL = "00000000-0000-4000-8000-000000000001";
const TODAY = "2026-11-23";
const FRIDAY = "2026-11-27";

const cover = (id: string, lessonId: string, absenceId: string | null) => ({
  id,
  lesson_id: lessonId,
  on_date: FRIDAY,
  kind: "substitute",
  staff_id: "rao",
  confirmed_at: "2026-11-23T04:30:00+00:00",
  confirmed_by: "mehta",
  cancelled_at: null,
  cancelled_by: null,
  cancelled_why: null,
  absence_id: absenceId,
});

describe("readCoverNews", () => {
  it("marks Ms Rao's substitution for Mrs Gupta, who has left, as for a teacher who has left, and hers for Mr Iyer, who is away, as not", async () => {
    const supabase = createMockSupabase({
      user: { id: "u" },
      responses: {
        "substitutions.select": { data: [cover("s1", "l1", null), cover("s2", "l2", "a2")] },
        "lessons.select": {
          data: [
            { id: "l1", period_id: "p4", weekday: 5, teaching_group_id: "eng3b", staff_id: "gupta", room_id: null, valid_from: "2026-04-01", valid_to: null },
            { id: "l2", period_id: "p5", weekday: 5, teaching_group_id: "eng3b", staff_id: "iyer", room_id: null, valid_from: "2026-04-01", valid_to: null },
          ],
        },
        "timetable_periods.select": {
          data: [
            { id: "p4", name: "Period 4", starts_at: "10:40:00", ends_at: "11:20:00" },
            { id: "p5", name: "Period 5", starts_at: "11:20:00", ends_at: "12:00:00" },
          ],
        },
        "staff.select": {
          data: [
            { id: "rao", full_name: "Ms Rao", email: null },
            { id: "gupta", full_name: "Mrs Gupta", email: null },
            { id: "iyer", full_name: "Mr Iyer", email: null },
          ],
        },
      },
    });
    const { rows } = await readCoverNews({ supabase: supabase as never, schoolId: SCHOOL, staffId: "rao" } as never, TODAY, []);
    expect(rows.map((r) => [r.id, r.teacher, r.teacherLeft])).toEqual([
      ["s1", "Mrs Gupta", true],
      ["s2", "Mr Iyer", false],
    ]);
  });


  it("reads for Mr Mehta, who confirmed them, only the substitutions called off because the teacher is back, and any later one of the same lesson and day (F-177)", async () => {
    const back = { ...cover("s1", "l2", "a2"), cancelled_at: "2026-11-23T05:00:00+00:00", cancelled_by: "iyer", cancelled_why: "absence_withdrawn" };
    const off = { ...cover("s2", "l3", "a3"), cancelled_at: "2026-11-23T05:00:00+00:00", cancelled_by: "mehta", cancelled_why: "cancelled" };
    const standing = cover("s3", "l3", "a3");
    // Mr Iyer is marked away again and Mrs Khan confirms Ms Rao once more.
    const again = { ...cover("s4", "l2", "a4"), confirmed_at: "2026-11-23T06:00:00+00:00", confirmed_by: "khan" };
    const lesson = (id: string, teacher: string) => ({ id, period_id: "p5", weekday: 5, teaching_group_id: "eng3b", staff_id: teacher, room_id: null, valid_from: "2026-04-01", valid_to: null });
    const supabase = createMockSupabase({
      user: { id: "u" },
      responses: {
        "substitutions.select": { data: [back, off, standing, again] },
        "lessons.select": { data: [lesson("l2", "iyer"), lesson("l3", "gupta")] },
        "timetable_periods.select": { data: [{ id: "p5", name: "Period 5", starts_at: "11:20:00", ends_at: "12:00:00" }] },
        "staff.select": { data: [{ id: "rao", full_name: "Ms Rao", email: null }, { id: "iyer", full_name: "Mr Iyer", email: null }] },
      },
    });
    const { rows } = await readCoverNews({ supabase: supabase as never, schoolId: SCHOOL, staffId: "mehta" } as never, TODAY, []);
    expect(rows.map((r) => r.id).sort()).toEqual(["s1", "s4"]);
  });
});

describe("readMyAbsences", () => {
  it("shows why a teacher is away only when the database's absence_reasons() gives the reason, and \"Not given\" for an absence it gives none for (audit F-071)", async () => {
    const absence = (id: string, startsOn: string) => ({
      id,
      staff_id: "sharma",
      starts_on: startsOn,
      ends_on: startsOn,
      period_ids: null,
      source: "self",
      reported_by: "sharma",
      created_at: "2026-11-23T03:00:00+00:00",
      withdrawn_at: null,
    });
    const supabase = createMockSupabase({
      user: { id: "u" },
      responses: {
        "staff_absences.select": { data: [absence("a1", FRIDAY), absence("a2", "2026-11-28")] },
        "rpc.absence_reasons": { data: [{ absence_id: "a1", reason: "unwell" }] },
      },
    });
    const { absences } = await readMyAbsences({ supabase: supabase as never, schoolId: SCHOOL, staffId: "sharma" }, TODAY, []);
    expect(absences.map((a) => [a.id, a.reason])).toEqual([
      ["a1", "unwell"],
      ["a2", null],
    ]);
    expect(supabase.callsFor("rpc.absence_reasons").map((c) => c.args[0])).toEqual([{ p_school: SCHOOL, p_absences: ["a1", "a2"] }]);
  });
});
