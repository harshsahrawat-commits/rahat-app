import { describe, expect, it } from "vitest";
import { REGISTER_LATE_AT, schoolAttendanceTileWords, schoolAttendanceToday, type SectionToday } from "./school-today";

const section = (over: Partial<SectionToday>): SectionToday => ({
  sectionId: "s",
  label: "8-B",
  children: 30,
  marked: 0,
  present: 0,
  open: true,
  firstLessonEnds: "08:40",
  ...over,
});

describe("The principal's Attendance today tile: counting the whole school", () => {
  it("counts the children present and marked in every open Section", () => {
    const today = schoolAttendanceToday(
      [
        section({ sectionId: "a", label: "3-A", marked: 30, present: 28 }),
        section({ sectionId: "b", label: "4-A", children: 25, marked: 25, present: 24 }),
        section({ sectionId: "c", label: "5-A", open: false, marked: 0 }),
        section({ sectionId: "d", label: "6-A", children: 0 }),
      ],
      "11:00",
    );
    expect(today).toEqual({ sections: 2, children: 55, marked: 55, present: 52, late: [] });
  });

  it("names an attendance register as late only once the Section's first lesson has ended, or 10:00 am with no lesson", () => {
    const sections = [
      section({ sectionId: "a", label: "10-A", firstLessonEnds: "08:40", marked: 12 }),
      section({ sectionId: "b", label: "9-B", firstLessonEnds: null }),
      section({ sectionId: "c", label: "2-A", firstLessonEnds: "09:20", marked: 30, present: 30 }),
    ];
    expect(schoolAttendanceToday(sections, "08:39").late).toEqual([]);
    expect(schoolAttendanceToday(sections, "08:40").late.map((r) => r.label)).toEqual(["10-A"]);
    expect(schoolAttendanceToday(sections, REGISTER_LATE_AT).late.map((r) => [r.label, r.lateAt])).toEqual([
      ["9-B", "10:00"],
      ["10-A", "08:40"],
    ]);
  });

  it("never names a closed Section or one with nobody placed", () => {
    const late = schoolAttendanceToday([section({ open: false }), section({ children: 0 })], "15:00").late;
    expect(late).toEqual([]);
  });
});

describe("The principal's Attendance today tile: what it says", () => {
  it("shows the count present with how many are marked, and the late attendance registers", () => {
    const words = schoolAttendanceTileWords(
      schoolAttendanceToday(
        [section({ sectionId: "a", label: "3-A", marked: 30, present: 27 }), section({ sectionId: "b", label: "8-B", marked: 10, present: 9 })],
        "09:00",
      ),
    );
    expect(words).toMatchObject({
      count: "36",
      line: "present, of 40 children marked so far (60 in school)",
      detail: "1 attendance register is late:",
      late: [{ sectionId: "b", words: "8-B: 10 of 30 marked (due by 8:40 am)" }],
      more: null,
      failed: false,
    });
  });

  it("says every attendance register is in, no school today, nothing marked yet, or that it failed", () => {
    expect(schoolAttendanceTileWords(schoolAttendanceToday([section({ marked: 30, present: 29 })], "12:00"))).toMatchObject({
      count: "29",
      line: "present, of all 30 children",
      detail: "Every attendance register is in.",
    });
    expect(schoolAttendanceTileWords(schoolAttendanceToday([section({ open: false })], "12:00"))).toMatchObject({ count: null, line: "No Section has school today." });
    expect(schoolAttendanceTileWords(schoolAttendanceToday([section({})], "08:00"))).toMatchObject({ count: null, line: "No attendance register is taken yet today.", detail: null });
    expect(schoolAttendanceTileWords({ failed: true })).toMatchObject({ count: null, failed: true });
  });

  it("names six late attendance registers and counts the rest", () => {
    const many = Array.from({ length: 8 }, (_, i) => section({ sectionId: String(i), label: `${i + 1}-A` }));
    const words = schoolAttendanceTileWords(schoolAttendanceToday(many, "12:00"));
    expect(words.late).toHaveLength(6);
    expect(words.late[0]).toEqual({ sectionId: "0", words: "1-A: not taken (due by 8:40 am)" });
    expect(words.more).toBe("and 2 more");
    expect(words.detail).toBe("8 attendance registers are late:");
  });
});
