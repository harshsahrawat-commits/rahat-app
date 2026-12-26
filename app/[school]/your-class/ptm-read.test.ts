/**
 * What Your Class reads for the next parent-teacher meeting (./ptm-read.ts):
 * the Section's own school year and its places from today on. Who may read a
 * place is the database's (supabase/rls.integration.test.ts); this proves the
 * read asks for the one Section shown.
 */

import { describe, expect, it } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { readMeetingPlaces } from "./ptm-read";

const SCHOOL = "school-1";
const TODAY = "2026-11-02";

const full: MockResponses = {
  "sections.select": { data: { academic_sessions: { starts_on: "2026-04-01", ends_on: "2027-03-31" } } },
  "enrollments.select": {
    data: [
      { student_id: "riya", roll_no: "20", valid_from: "2026-11-01", valid_to: null, students: { full_name: "Riya Sharma" } },
      { student_id: "isha", roll_no: "5", valid_from: "2026-04-01", valid_to: "2026-11-13", students: { full_name: "Isha Das" } },
    ],
  },
};

const read = (more: MockResponses = {}) => {
  const supabase = createMockSupabase({ responses: { ...full, ...more } });
  return { supabase, places: readMeetingPlaces({ supabase, schoolId: SCHOOL } as never, "3b", TODAY) };
};

describe("Your Class reads 3-B's places for the parent-teacher meeting (F-286)", () => {
  it("gives 3-B's school year and each child's place in 3-B with its roll number and dates", async () => {
    expect(await read().places).toEqual({
      year: { startsOn: "2026-04-01", endsOn: "2027-03-31" },
      places: [
        { studentId: "riya", name: "Riya Sharma", rollNo: "20", from: "2026-11-01", to: null },
        { studentId: "isha", name: "Isha Das", rollNo: "5", from: "2026-04-01", to: "2026-11-13" },
      ],
    });
  });

  it("asks only for 3-B's places that last to today or later, in this school, so another Section's children are never listed", async () => {
    const { supabase, places } = read();
    await places;
    const asked = (table: string, method: string) =>
      supabase
        .callsFor(table)
        .filter((c) => c.method === method)
        .map((c) => c.args);
    expect(asked("enrollments", "eq")).toEqual([
      ["school_id", SCHOOL],
      ["section_id", "3b"],
    ]);
    expect(asked("enrollments", "or")).toEqual([[`valid_to.is.null,valid_to.gte.${TODAY}`]]);
    expect(asked("sections", "eq")).toEqual([
      ["school_id", SCHOOL],
      ["id", "3b"],
    ]);
  });

  it("a Section whose school year can't be found has no year, so no meeting is shown", async () => {
    expect((await read({ "sections.select": { data: null } }).places).year).toBeNull();
  });

  it("says it could not load, never that nobody comes, when either read fails", async () => {
    for (const part of ["sections.select", "enrollments.select"]) {
      await expect(read({ [part]: { error: { message: "down" } } }).places, part).rejects.toThrow();
    }
  });
});
