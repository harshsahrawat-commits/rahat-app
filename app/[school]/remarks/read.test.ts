import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import type { StaffActor } from "@/lib/school/staff-actor";
import type { MarkGroup } from "../marks/read";

/**
 * The class lists of the remarks flow, with the database mocked: how many
 * open remarks each child has, read a page at a time. A teacher may write
 * several remarks in one subject through the term (Harsh, 5 December 2026,
 * audit F-267), so a Section's open remarks can pass the 1,000 rows one
 * request answers (supabase/config.toml, max_rows); a list that read only
 * the first page would count too few and share fewer than it says.
 */

vi.mock("@/lib/memory/operations", () => ({ aboutChild: vi.fn() }));

import { readChildRemarks, readGroupRoster, readSectionRemarkCounts, readSectionRoster } from "./read";

const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";
const SECTION = "bbbbbbbb-0000-4000-8000-000000000001";
const ENGLISH = "eeeeeeee-0000-4000-8000-000000000001";
const ME = "ssssssss-0000-4000-8000-000000000001";
const AARAV = "c0000000-0000-4000-8000-000000000001";
const DIYA = "c0000000-0000-4000-8000-000000000002";

function actor(responses: MockResponses) {
  const supabase = createMockSupabase({ user: { id: "x" }, responses });
  return {
    actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: ME, role: "teacher", fullName: "Meena Sharma", codes: ["remarks.write"] } as unknown as StaffActor,
    supabase,
  };
}

const places = {
  "enrollments.select": { data: [{ student_id: AARAV, roll_no: "1" }, { student_id: DIYA, roll_no: "2" }] },
  "students.select": { data: [{ id: AARAV, full_name: "Aarav Sharma" }, { id: DIYA, full_name: "Diya Kapoor" }] },
  "subjects.select": { data: [{ id: ENGLISH, name: "English" }] },
  "subject_enrollments.select": { data: [{ student_id: AARAV, subject_id: ENGLISH }, { student_id: DIYA, subject_id: ENGLISH }] },
};

/** A first page of 1,000 open remarks by other teachers about Aarav, then one more page: Mrs Sharma's own about Diya. */
function twoPages() {
  let pages = 0;
  const full = Array.from({ length: 1000 }, (_, i) => ({ id: `r${i}`, student_id: AARAV, writer_staff_id: "other", writer_name: "Ravi Kumar", subject_id: ENGLISH }));
  return {
    pages: () => pages,
    response: () => {
      pages += 1;
      return { data: pages === 1 ? full : [{ id: "last", student_id: DIYA, writer_staff_id: ME, writer_name: "Meena Sharma", subject_id: null }] };
    },
  };
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("a Class teacher's remarks list", () => {
  it("counts every open remark of the Section, page after page, so Share shares what it says (audit F-267)", async () => {
    const remarks = twoPages();
    const { actor: a, supabase } = actor({ ...places, "remarks.select": remarks.response });
    const roster = await readSectionRoster(a, SECTION);
    expect(remarks.pages()).toBe(2);
    expect(roster.open).toBe(1001);
    expect(roster.openChildren).toBe(2);
    expect(roster.rows.find((r) => r.studentId === DIYA)?.mine).toBe(1);
    const calls = supabase.callsFor("remarks");
    expect(calls).toContainEqual({ table: "remarks", method: "range", args: [0, 999] });
    expect(calls).toContainEqual({ table: "remarks", method: "range", args: [1000, 1999] });
  });

  it("counts Your Class's remarks page after page too", async () => {
    const remarks = twoPages();
    const { actor: a } = actor({ "remarks.select": remarks.response });
    expect(await readSectionRemarkCounts(a, [AARAV, DIYA])).toEqual({ mine: 1, others: 1000 });
    expect(remarks.pages()).toBe(2);
  });
});

describe("a teaching group's remarks list", () => {
  it("counts each child's remarks of the teacher's own page after page: 1,000 about Aarav and one about Diya", async () => {
    let pages = 0;
    const full = Array.from({ length: 1000 }, (_, i) => ({ id: `r${i}`, student_id: AARAV }));
    const { actor: a, supabase } = actor({
      ...places,
      "remarks.select": () => {
        pages += 1;
        return { data: pages === 1 ? full : [{ id: "last", student_id: DIYA }] };
      },
    });
    const rows = await readGroupRoster(a, { id: "g1", subjectId: ENGLISH } as unknown as MarkGroup);
    expect(pages).toBe(2);
    expect(rows.map((r) => [r.studentId, r.mine])).toEqual([
      [AARAV, 1000],
      [DIYA, 1],
    ]);
    expect(supabase.callsFor("remarks")).toContainEqual({ table: "remarks", method: "range", args: [0, 999] });
  });
});

describe("a child's remarks on the child's page", () => {
  it("lists every remark about Aarav, page after page: 1,000 shared after the November meeting and the one Mrs Sharma has not shared yet (audit F-267)", async () => {
    let pages = 0;
    const shared = Array.from({ length: 1000 }, (_, i) => ({
      id: `r${i}`,
      writer_staff_id: "other",
      writer_name: "Ravi Kumar",
      subject_id: ENGLISH,
      body: `Remark ${i}`,
      written_at: "2026-11-10T05:30:00Z",
      shared_at: "2026-11-21T10:00:00Z",
    }));
    const { actor: a, supabase } = actor({
      "subjects.select": { data: [{ id: ENGLISH, name: "English" }] },
      "remarks.select": () => {
        pages += 1;
        if (pages === 1) return { data: shared };
        return {
          data: pages === 2 ? [{ id: "mine", writer_staff_id: ME, writer_name: "Meena Sharma", subject_id: null, body: "Settles well.", written_at: "2026-12-10T05:30:00Z", shared_at: null }] : [],
        };
      },
    });
    const remarks = await readChildRemarks(a, AARAV);
    expect(remarks.shared.map((m) => [m.sharedAt, m.remarks.length])).toEqual([["2026-11-21T10:00:00Z", 1000]]);
    expect(remarks.open.map((r) => [r.id, r.mine])).toEqual([["mine", true]]);
    expect(supabase.callsFor("remarks")).toContainEqual({ table: "remarks", method: "range", args: [1000, 1999] });
  });
});
