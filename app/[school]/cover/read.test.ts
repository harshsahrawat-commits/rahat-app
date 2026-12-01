import { describe, expect, it } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import { readCoverNews } from "./read";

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
});
