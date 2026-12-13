import { describe, expect, it } from "vitest";
import { staffTiles } from "./tiles";

/**
 * The numbers on the Staff page's tiles (Harsh, 13 December 2026, answer a):
 * one tile for each part, each opening its own page. Here, what each tile
 * counts on Saturday 12 December 2026.
 */

const TODAY = "2026-12-12";
const person = (id: string, joinedOn: string | null, leftOn: string | null) => ({ id, joinedOn, leftOn });
const holds = (sectionId: string | null, from: string, to: string | null) => ({ sectionId, from, to });

describe("the numbers on the Staff page's tiles", () => {
  const counts = staffTiles(
    {
      staff: [person("asha", "2026-04-01", null), person("ravi", "2026-04-01", "2026-12-31"), person("old", "2025-04-01", "2026-11-30"), person("new", "2027-01-04", null)],
      kinds: [{ active: true }, { active: true }, { active: false }],
      designations: [{ archived: false }, { archived: false }, { archived: true }],
      shown: { name: "2026-27" },
      sections: [{ id: "4a" }, { id: "4b" }, { id: "8a" }],
      classTeacherRows: [holds("4a", "2026-04-01", null), holds("4b", "2026-04-01", "2026-11-30"), holds("8a", "2026-04-01", "2026-12-12")],
      otherRows: [holds(null, "2026-04-01", null), holds(null, "2026-04-01", "2026-10-31"), holds(null, "2027-01-01", null)],
    },
    TODAY,
  );

  it("counts Asha and Ravi on the staff, Ravi with a last day ahead, and not someone who left on 30 November", () => {
    expect(counts.staff).toEqual({ onStaff: 3, leaving: 1 });
  });

  it("counts someone added ahead of their first day as on the staff, since the admin sees them in the list", () => {
    expect(counts.staff.onStaff).toBe(3);
  });

  it("counts the kinds of account and post titles in use, leaving out retired and no-longer-used ones", () => {
    expect(counts.kinds).toBe(2);
    expect(counts.titles).toBe(2);
  });

  it("says 2 of 3 Sections have a Class teacher today: 4-A, and 8-A whose Class teacher's last day is today; 4-B's ended", () => {
    expect(counts.classTeachers).toEqual({ session: "2026-27", have: 2, all: 3 });
  });

  it("counts the responsibilities held today, not one that ended or one that starts next year", () => {
    expect(counts.responsibilities).toBe(1);
  });

  it("has no Class teacher count while the school has no session", () => {
    expect(staffTiles({ staff: [], kinds: [], designations: [], shown: null, sections: [], classTeacherRows: [], otherRows: [] }, TODAY).classTeachers).toBeNull();
  });
});
