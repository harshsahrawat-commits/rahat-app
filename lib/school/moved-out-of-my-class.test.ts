import { describe, expect, it } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import { movedOutItem, MOVED_OUT_COPY } from "@/lib/waiting/moved-out-item";
import { movedOutPlaces, readMovedOutOfMyClass } from "./moved-out-of-my-class";

/**
 * The old Class teacher told of a child moving out of her Section (the office
 * release's A4 scene: "Mr Singh of 6-B, Mrs Rao of 6-A and Rohan's mother are
 * told"; docs/build-plan.md, 4.1): which ended places are moves out of her
 * classes, and the item in her "For your information".
 */

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const ROHAN = id(2);
const MEERA = id(3);
const SIX_B = id(4);
const SIX_A = id(5);
const ADM_ROHAN = id(6);
const ADM_MEERA = id(7);
const STAFF = id(8);

describe("which places are moves out of a Class teacher's Section", () => {
  const ended = [
    { student_id: ROHAN, admission_id: ADM_ROHAN, section_id: SIX_B, valid_to: "2026-12-06" },
    { student_id: MEERA, admission_id: ADM_MEERA, section_id: SIX_B, valid_to: "2026-12-06" },
  ];

  it("finds Rohan moving from 6-B to 6-A on Monday 7 December, recorded on Friday", () => {
    const next = [{ admission_id: ADM_ROHAN, section_id: SIX_A, valid_from: "2026-12-07", created_at: "2026-12-04T06:00:00+00:00" }];
    expect(movedOutPlaces(ended.slice(0, 1), next, new Set([SIX_B]))).toEqual([
      { studentId: ROHAN, fromSection: SIX_B, toSection: SIX_A, firstDay: "2026-12-07", recordedAt: "2026-12-04T06:00:00+00:00" },
    ]);
  });

  it("leaves out a move into another Section she is also Class teacher of", () => {
    const next = [{ admission_id: ADM_ROHAN, section_id: SIX_A, valid_from: "2026-12-07", created_at: "2026-12-04T06:00:00+00:00" }];
    expect(movedOutPlaces(ended.slice(0, 1), next, new Set([SIX_B, SIX_A]))).toEqual([]);
  });

  it("leaves out a place with no next place the day after", () => {
    const next = [{ admission_id: ADM_MEERA, section_id: SIX_A, valid_from: "2026-12-09", created_at: "2026-12-04T06:00:00+00:00" }];
    expect(movedOutPlaces(ended, next, new Set([SIX_B]))).toEqual([]);
  });
});

describe("the old Class teacher's item", () => {
  const rohan = { studentId: ROHAN, name: "Rohan Verma", fromLabel: "6-B", toLabel: "6-A", firstDay: "2026-12-07", arrivedAt: "2026-12-04T06:00:00.000Z" };

  it("says Rohan moves to 6-A before the day, and opens his record", () => {
    expect(movedOutItem("sunrise", rohan, "2026-12-04")).toEqual({
      key: `moved-out:${ROHAN}:2026-12-07`,
      what: "Rohan Verma moves to 6-A",
      detail: "Your class 6-B · From 7 Dec 2026",
      arrivedAt: "2026-12-04T06:00:00.000Z",
      href: `/sunrise/students/${ROHAN}`,
      action: MOVED_OUT_COPY.action,
    });
  });

  it("says he moved from the first day on, under the same key, so a cleared item stays cleared", () => {
    const onTheDay = movedOutItem("sunrise", rohan, "2026-12-07");
    expect(onTheDay.what).toBe("Rohan Verma moved to 6-A");
    expect(onTheDay.key).toBe(movedOutItem("sunrise", rohan, "2026-12-04").key);
  });
});

describe("reading the moves out of a Class teacher's Sections", () => {
  function db(responsibilities: { section_id: string }[]) {
    return createMockSupabase({
      user: { id: id(9) },
      responses: {
        "responsibility_assignments.select": { data: responsibilities, error: null },
        "teaching_assignments.select": { data: [], error: null },
        "enrollments.select": (chain) =>
          chain.some((c) => c.method === "eq" && c.args[0] === "status")
            ? { data: [{ student_id: ROHAN, admission_id: ADM_ROHAN, section_id: SIX_B, valid_to: "2026-12-06" }], error: null }
            : { data: [{ admission_id: ADM_ROHAN, section_id: SIX_A, valid_from: "2026-12-07", created_at: "2026-12-04T06:00:00+00:00" }], error: null },
        "students.select": { data: [{ id: ROHAN, full_name: "Rohan Verma" }], error: null },
        "sections.select": {
          data: [
            { id: SIX_B, name: "B", class_levels: { name: "Class 6", short_name: "6" } },
            { id: SIX_A, name: "A", class_levels: { name: "Class 6", short_name: "6" } },
          ],
          error: null,
        },
      },
    });
  }

  it("tells Mr Singh, Class teacher of 6-B, from the day the move is recorded", async () => {
    const supabase = db([{ section_id: SIX_B }]);
    expect(await readMovedOutOfMyClass(supabase as never, { schoolId: SCHOOL, staffId: STAFF, today: "2026-12-04" })).toEqual([
      { studentId: ROHAN, name: "Rohan Verma", fromLabel: "6-B", toLabel: "6-A", firstDay: "2026-12-07", arrivedAt: "2026-12-04T06:00:00.000Z" },
    ]);
    // Only places that ended as a Section change, in his Sections, from 30 days back.
    const ended = supabase.callsFor("enrollments");
    expect(ended).toContainEqual(expect.objectContaining({ method: "eq", args: ["status", "section_changed"] }));
    expect(ended).toContainEqual(expect.objectContaining({ method: "in", args: ["section_id", [SIX_B]] }));
    expect(ended).toContainEqual(expect.objectContaining({ method: "gte", args: ["valid_to", "2026-11-04"] }));
  });

  it("tells nobody who is Class teacher of no Section", async () => {
    const supabase = db([]);
    expect(await readMovedOutOfMyClass(supabase as never, { schoolId: SCHOOL, staffId: STAFF, today: "2026-12-04" })).toEqual([]);
    expect(supabase.callsFor("enrollments")).toEqual([]);
  });
});
