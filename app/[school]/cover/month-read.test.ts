import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import type { DatedCalendar } from "@/lib/calendar/days";
import { readCoverMonth, readCoversTile, seesTheSchoolAtAGlance } from "./month-read";
import { coverTileWords } from "./month-copy";

/**
 * The principal's "Substitutions this month" (docs/timetable.md; the owner's 8a):
 * for the principal and the admin (Harsh, 13 December 2026), a count per teacher of the covers that stand and
 * whose lesson is taught that day. Who reads covers, lessons and names is the
 * database's rule, proven in the tenant-isolation suite; here, who is asked,
 * what is counted and what the tile says.
 */

const SCHOOL = "00000000-0000-4000-8000-000000000001";
const TODAY = "2026-11-17";

function actor(role: string, responses: MockResponses) {
  return { supabase: createMockSupabase({ user: { id: "u" }, responses }) as never, schoolId: SCHOOL, role };
}

// Ms Rao covers Mr Mehta's 4-A Maths on Wednesday 18 and Friday 20 November; Mr Das covered on 3 November.
const SCHOOL_DATA: MockResponses = {
  "rpc.schools_i_principal": { data: [SCHOOL] },
  "substitutions.select": {
    data: [
      { id: "c1", lesson_id: "maths-wed", on_date: "2026-11-18", kind: "substitute", staff_id: "rao" },
      { id: "c2", lesson_id: "maths-fri", on_date: "2026-11-20", kind: "supervision", staff_id: "rao" },
      { id: "c3", lesson_id: "maths-tue", on_date: "2026-11-03", kind: "supervision", staff_id: "das" },
    ],
  },
  "lessons.select": {
    data: [
      { id: "maths-tue", period_id: "p4", weekday: 2, teaching_group_id: "maths4a", staff_id: "mehta", room_id: null, valid_from: "2026-04-01", valid_to: null },
      { id: "maths-wed", period_id: "p4", weekday: 3, teaching_group_id: "maths4a", staff_id: "mehta", room_id: null, valid_from: "2026-04-01", valid_to: null },
      { id: "maths-fri", period_id: "p4", weekday: 5, teaching_group_id: "maths4a", staff_id: "mehta", room_id: null, valid_from: "2026-04-01", valid_to: null },
    ],
  },
  "teaching_groups.select": { data: [{ id: "maths4a", subject_id: "maths", closed_on: null }] },
  "teaching_group_sections.select": { data: [{ teaching_group_id: "maths4a", section_id: "4a" }] },
  "sections.select": { data: [{ id: "4a", class_level_id: "c4" }] },
  "staff.select": {
    data: [
      { id: "rao", full_name: "Ms Rao", email: "rao@school.test" },
      { id: "das", full_name: null, email: "das@school.test" },
    ],
  },
};

const friday: DatedCalendar = {
  startsOn: "2026-04-01",
  endsOn: "2027-03-31",
  calendar: {
    saturdays: "all",
    classSaturdays: new Map(),
    days: [{ id: "h", kind: "closed", name: "Rain day", startsOn: "2026-11-20", endsOn: "2026-11-20", wholeSchool: true, classLevelIds: [], marksDueOn: null, createdAt: "2026-11-18T05:00:00Z" }],
  },
};

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("readCoverMonth", () => {
  it("counts each teacher's covers in the month, the most first, with the names of past staff too", async () => {
    expect(await readCoverMonth(actor("principal", SCHOOL_DATA), "2026-11-01", TODAY, [])).toEqual({
      month: "2026-11-01",
      covers: 3,
      ahead: 2,
      teachers: [
        { staffId: "rao", name: "Ms Rao", covers: 2, substitute: 1, ahead: 2 },
        { staffId: "das", name: "das@school.test", covers: 1, substitute: 0, ahead: 0 },
      ],
    });
  });

  it("asks for the month's days only, and leaves out a cover on a day the school closed after it was confirmed (#868)", async () => {
    const a = actor("principal", SCHOOL_DATA);
    const got = await readCoverMonth(a, "2026-11-01", TODAY, [friday]);
    expect(got.covers).toBe(2);
    expect(got.teachers.find((t) => t.staffId === "rao")).toMatchObject({ covers: 1, ahead: 1 });
    const read = (a.supabase as unknown as { callsFor: (t: string) => { method: string; args: unknown[] }[] }).callsFor("substitutions");
    expect(read).toContainEqual({ table: "substitutions", method: "gte", args: ["on_date", "2026-11-01"] });
    expect(read).toContainEqual({ table: "substitutions", method: "lte", args: ["on_date", "2026-11-30"] });
    expect(read).toContainEqual({ table: "substitutions", method: "is", args: ["cancelled_at", null] });
  });

  it("throws when a read fails, rather than counting nothing", async () => {
    await expect(readCoverMonth(actor("principal", { ...SCHOOL_DATA, "lessons.select": { error: { message: "down" } } }), "2026-11-01", TODAY, [])).rejects.toThrow();
  });
});

describe("readCoversTile", () => {
  it("asks nothing for anyone but a principal's account", async () => {
    const a = actor("teacher", SCHOOL_DATA);
    expect(await readCoversTile(a, TODAY, async () => [])).toBeNull();
    expect((a.supabase as unknown as { calls: unknown[] }).calls).toHaveLength(0);
  });

  it("is nothing for a principal's account the database does not count as the principal (an in-charge of some Classes)", async () => {
    expect(await readCoversTile(actor("principal", { ...SCHOOL_DATA, "rpc.schools_i_principal": { data: [] } }), TODAY, async () => [])).toBeNull();
  });

  it("counts this month for Anita, the admin, as for the principal (Harsh, 13 December 2026)", async () => {
    const { "rpc.schools_i_principal": _, ...data } = SCHOOL_DATA;
    expect(await readCoversTile(actor("admin", data), TODAY, async () => [])).toMatchObject({ month: "2026-11-01", covers: 3 });
  });

  it("counts this month for the principal", async () => {
    expect(await readCoversTile(actor("principal", SCHOOL_DATA), TODAY, async () => [])).toMatchObject({ month: "2026-11-01", covers: 3 });
  });

  it("says a read failed rather than showing a count or nothing, the calendar's read included", async () => {
    expect(await readCoversTile(actor("principal", { "rpc.schools_i_principal": { error: { message: "down" } } }), TODAY, async () => [])).toEqual({ failed: true });
    expect(await readCoversTile(actor("principal", { ...SCHOOL_DATA, "substitutions.select": { error: { message: "down" } } }), TODAY, async () => [])).toEqual({ failed: true });
    expect(
      await readCoversTile(actor("principal", SCHOOL_DATA), TODAY, async () => {
        throw new Error("calendar down");
      }),
    ).toEqual({ failed: true });
  });
});

describe("coverTileWords", () => {
  it("says how many covers the month has, by how many teachers, and how many are still to come, numbers only", () => {
    expect(
      coverTileWords({
        month: "2026-11-01",
        covers: 14,
        ahead: 3,
        teachers: Array.from({ length: 6 }, (_, i) => ({ staffId: `s${i}`, name: "", covers: 1, substitute: 0, ahead: 0 })),
      }),
    ).toEqual({ label: "Substitutions this month", count: "14", line: "substitutions in November 2026, by 6 teachers", detail: "3 of them are still to come", failed: false });
    expect(coverTileWords({ month: "2026-11-01", covers: 1, ahead: 0, teachers: [{ staffId: "r", name: "", covers: 1, substitute: 1, ahead: 0 }] })).toMatchObject({
      count: "1",
      line: "substitution in November 2026, by 1 teacher",
      detail: null,
    });
  });

  it("says no covers yet rather than 0, and a failed count in words", () => {
    expect(coverTileWords({ month: "2026-11-01", covers: 0, ahead: 0, teachers: [] })).toEqual({
      label: "Substitutions this month",
      count: null,
      line: "No substitutions in November 2026 yet.",
      detail: null,
      failed: false,
    });
    expect(coverTileWords({ failed: true })).toMatchObject({ count: null, failed: true, line: "Couldn't count this month's substitutions just now. Reload the page to try again." });
  });
});

describe("who sees the school at a glance on the home page", () => {
  it("is Anita, the admin, without asking the database whether she is the principal (Harsh, 13 December 2026)", async () => {
    const a = actor("admin", {});
    expect(await seesTheSchoolAtAGlance(a)).toBe(true);
    expect((a.supabase as unknown as { calls: unknown[] }).calls).toHaveLength(0);
  });

  it("is the principal as the database counts them, and not an in-charge of some Classes or a teacher", async () => {
    expect(await seesTheSchoolAtAGlance(actor("principal", { "rpc.schools_i_principal": { data: [SCHOOL] } }))).toBe(true);
    expect(await seesTheSchoolAtAGlance(actor("principal", { "rpc.schools_i_principal": { data: [] } }))).toBe(false);
    expect(await seesTheSchoolAtAGlance(actor("teacher", { "rpc.schools_i_principal": { data: [SCHOOL] } }))).toBe(false);
  });
});
