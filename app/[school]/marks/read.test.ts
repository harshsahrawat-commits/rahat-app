// Tests for the marks reads that the Rahat bar shares with the marks pages: here, the children of the groups a
// teacher keeps, which the bar reads to judge whether a name could mean a child of another group (#1550).
import { describe, expect, it } from "vitest";
import { createMockSupabase, type CallRecord } from "@/lib/test-utils/supabase-mock";
import { readGroupChildren } from "./read";

const DAY = "2026-11-04";
const kid = (n: number) => `child-${String(n).padStart(4, "0")}`;

describe("the children of the groups a teacher keeps, as the Rahat bar reads them", () => {
  it("reads every child of the teacher's groups on the day when they hold more than a thousand, a page at a time", async () => {
    const memberships = Array.from({ length: 2300 }, (_, n) => ({ teaching_group_id: n < 1200 ? "g1" : "g2", student_id: kid(n) }));
    const ids = (chain: CallRecord[]) => (chain.find((c) => c.method === "in")?.args[1] as string[]) ?? [];
    const supabase = createMockSupabase({
      responses: {
        "subject_enrollments.select": (chain) => {
          const [from, to] = chain.find((c) => c.method === "range")?.args as [number, number];
          return { data: memberships.slice(from, Math.min(to + 1, from + 1000)) };
        },
        "students.select": (chain) => ({ data: ids(chain).map((id) => ({ id, full_name: `Name of ${id}` })) }),
        "enrollments.select": (chain) => ({ data: ids(chain).map((id) => ({ student_id: id, roll_no: "1" })) }),
      },
    });
    const children = await readGroupChildren({ supabase: supabase as never, schoolId: "s1" }, ["g1", "g2"], DAY);

    expect(children).toHaveLength(2300);
    expect(children[2299]).toEqual({ groupId: "g2", studentId: kid(2299), name: `Name of ${kid(2299)}`, rollNo: "1" });
    const reads = supabase.callsFor("subject_enrollments");
    expect(reads.filter((c) => c.method === "range").map((c) => c.args)).toEqual([
      [0, 999],
      [1000, 1999],
      [2000, 2999],
    ]);
    // Only the memberships of the day are read, so a page holds no child who has left the group.
    expect(reads).toEqual(expect.arrayContaining([{ table: "subject_enrollments", method: "lte", args: ["valid_from", DAY] }]));
    expect(reads).toEqual(expect.arrayContaining([{ table: "subject_enrollments", method: "or", args: [`valid_to.is.null,valid_to.gte.${DAY}`] }]));
  });

  it("reads only active memberships and children who are not archived, so a child who has left is never a child the teacher may mean (the review of #1636)", async () => {
    const supabase = createMockSupabase({
      responses: {
        "subject_enrollments.select": () => ({ data: [{ teaching_group_id: "g1", student_id: kid(1) }] }),
        "students.select": () => ({ data: [{ id: kid(1), full_name: "Aarav Mehta" }] }),
        "enrollments.select": () => ({ data: [{ student_id: kid(1), roll_no: "3" }] }),
      },
    });
    await readGroupChildren({ supabase: supabase as never, schoolId: "s1" }, ["g1"], DAY);
    expect(supabase.callsFor("subject_enrollments")).toEqual(expect.arrayContaining([{ table: "subject_enrollments", method: "eq", args: ["status", "active"] }]));
    expect(supabase.callsFor("students")).toEqual(expect.arrayContaining([{ table: "students", method: "is", args: ["archived_at", null] }]));
  });
});
