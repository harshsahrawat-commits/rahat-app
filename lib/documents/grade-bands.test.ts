import { describe, expect, it } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import { CBSE_BANDS, gradeOn } from "./card-marks";
import { bandsFor, checkGradeBands, gradesFromSettings, isCbse, readSchoolGrades } from "./grade-bands";

/**
 * A school's own grade bands on its report cards (#512): CBSE's eight on
 * every stage until the admin changes one (the owner's answer 4a of
 * 3 November 2026), each stage's own once she does, since schools grade
 * differently (audit F-122, 5 December 2026). The checks are the database's
 * grade_bands_ok(), and supabase/rls.integration.test.ts runs the same lists
 * through both on a real Postgres.
 */

/** Classes 3 to 5's grades at a school that prints A+ to C. */
const PRIMARY = [
  { grade: "A+", from: 90 },
  { grade: "A", from: 75 },
  { grade: "B", from: 60 },
  { grade: "C", from: 0 },
];

describe("checkGradeBands", () => {
  it("takes the admin's list as typed, grades trimmed and percentages as whole numbers", () => {
    expect(checkGradeBands([{ grade: " A+ ", from: "90" }, { grade: "A", from: 75 }, { grade: "B", from: "60" }, { grade: "C", from: "0" }])).toEqual({
      ok: true,
      bands: PRIMARY,
    });
    expect(checkGradeBands(CBSE_BANDS)).toEqual({ ok: true, bands: CBSE_BANDS });
    expect(checkGradeBands([{ grade: "Outstanding", from: 100 }, { grade: "Needs more practice", from: 0 }])).toMatchObject({ ok: true });
  });

  it("refuses a list that leaves a percentage without a grade, or with two, and names the row at fault", () => {
    // B from 80 below A from 70: 80 to 100 would be both.
    expect(checkGradeBands([{ grade: "A", from: 70 }, { grade: "B", from: 80 }, { grade: "C", from: 0 }])).toEqual({ ok: false, problem: "order", row: 1 });
    expect(checkGradeBands([{ grade: "A", from: 70 }, { grade: "B", from: 70 }, { grade: "C", from: 0 }])).toEqual({ ok: false, problem: "order", row: 1 });
    // Nothing for 0 to 39.
    expect(checkGradeBands([{ grade: "A", from: 70 }, { grade: "B", from: 40 }])).toEqual({ ok: false, problem: "last", row: 1 });
  });

  it("refuses a repeated grade in any capitals, an empty or over-long one, and a percentage that is not a whole number from 0 to 100", () => {
    expect(checkGradeBands([{ grade: "A", from: 50 }, { grade: "a", from: 0 }])).toEqual({ ok: false, problem: "repeated", row: 1 });
    expect(checkGradeBands([{ grade: "  ", from: 50 }, { grade: "B", from: 0 }])).toEqual({ ok: false, problem: "grade", row: 0 });
    expect(checkGradeBands([{ grade: "x".repeat(25), from: 50 }, { grade: "B", from: 0 }])).toEqual({ ok: false, problem: "grade", row: 0 });
    // Spaces at either end go, as the database's btrim() takes them; a line break stays and is refused, as there.
    expect(checkGradeBands([{ grade: " A ", from: 50 }, { grade: "B", from: 0 }])).toEqual({ ok: true, bands: [{ grade: "A", from: 50 }, { grade: "B", from: 0 }] });
    expect(checkGradeBands([{ grade: "A\n", from: 50 }, { grade: "B", from: 0 }])).toEqual({ ok: false, problem: "grade", row: 0 });
    expect(checkGradeBands([{ grade: "A\u0007", from: 50 }, { grade: "B", from: 0 }])).toEqual({ ok: false, problem: "grade", row: 0 });
    for (const from of [85.5, "85.5", 101, -1, "", "ninety", null, undefined]) {
      expect(checkGradeBands([{ grade: "A", from }, { grade: "B", from: 0 }]), String(from)).toEqual({ ok: false, problem: "from", row: 0 });
    }
  });

  it("counts a grade's length in characters, as the database does: 24 in Hindi or 24 emoji are allowed, 25 are not", () => {
    const hindi = "उत्कृष्ट".repeat(3); // 8 characters, 3 times
    expect([...hindi].length).toBe(24);
    expect(checkGradeBands([{ grade: hindi, from: 50 }, { grade: "B", from: 0 }])).toMatchObject({ ok: true });
    expect(checkGradeBands([{ grade: "⭐".repeat(24), from: 50 }, { grade: "B", from: 0 }])).toMatchObject({ ok: true });
    expect(checkGradeBands([{ grade: "🌟".repeat(24), from: 50 }, { grade: "B", from: 0 }])).toMatchObject({ ok: true });
    expect(checkGradeBands([{ grade: "🌟".repeat(25), from: 50 }, { grade: "B", from: 0 }])).toEqual({ ok: false, problem: "grade", row: 0 });
  });

  it("takes 2 to 12 bands", () => {
    expect(checkGradeBands([{ grade: "All", from: 0 }])).toEqual({ ok: false, problem: "count", row: null });
    const thirteen = Array.from({ length: 13 }, (_, i) => ({ grade: `G${i}`, from: 96 - i * 8 }));
    expect(checkGradeBands(thirteen)).toEqual({ ok: false, problem: "count", row: null });
    expect(checkGradeBands(thirteen.slice(1).map((b, i, all) => (i === all.length - 1 ? { ...b, from: 0 } : b)))).toMatchObject({ ok: true });
    expect(checkGradeBands("A1, A2")).toEqual({ ok: false, problem: "count", row: null });
  });
});

describe("a school's grades by stage", () => {
  it("prints CBSE's eight on every stage of a school that changed none", () => {
    const grades = gradesFromSettings(null);
    for (const stage of ["foundational", "preparatory", "middle", "secondary"] as const) expect(grades[stage]).toEqual({ bands: CBSE_BANDS, own: false });
    expect(gradesFromSettings({})).toEqual(grades);
    expect(isCbse(CBSE_BANDS)).toBe(true);
    expect(isCbse(PRIMARY)).toBe(false);
  });

  it("gives Riya in 4-A an A for 82% once the admin sets Classes 3 to 5's grades, while Aarav in 6-B still gets A2", () => {
    const grades = gradesFromSettings({ preparatory: PRIMARY });
    expect(grades.preparatory).toEqual({ bands: PRIMARY, own: true });
    expect(gradeOn(82, bandsFor(grades, "preparatory"))).toBe("A");
    expect(gradeOn(82, bandsFor(grades, "middle"))).toBe("A2");
    // A Class off the usual list has no stage, and prints CBSE's.
    expect(gradeOn(82, bandsFor(grades, null))).toBe("A2");
  });

  it("throws on stored grades the database would never keep, so no card is printed on the wrong bands", () => {
    expect(() => gradesFromSettings({ primary: PRIMARY })).toThrow();
    expect(() => gradesFromSettings({ middle: [{ grade: "A", from: 50 }] })).toThrow();
    expect(() => gradesFromSettings([PRIMARY])).toThrow();
  });

  it("reads the school's grades from its document settings, and throws when the read fails", async () => {
    const db = createMockSupabase({ responses: { "document_settings.select": { data: { grade_bands: { secondary: PRIMARY } } } } });
    const grades = await readSchoolGrades(db as never, "school-1");
    expect(grades.secondary.bands).toEqual(PRIMARY);
    expect(grades.middle.own).toBe(false);
    expect(db.callsFor("document_settings").some((c) => c.method === "eq" && c.args[0] === "school_id" && c.args[1] === "school-1")).toBe(true);
    const none = createMockSupabase({ responses: { "document_settings.select": { data: null } } });
    expect((await readSchoolGrades(none as never, "school-1")).secondary.own).toBe(false);
    const down = createMockSupabase({ responses: { "document_settings.select": { data: null, error: { message: "down" } } } });
    await expect(readSchoolGrades(down as never, "school-1")).rejects.toThrow();
  });
});
