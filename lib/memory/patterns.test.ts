import { describe, expect, it } from "vitest";

import { findPatterns, patternLine, type PatternMark, type PatternDay } from "./patterns";

const maths = { subjectId: "sub-maths", subjectName: "Maths" };
const english = { subjectId: "sub-eng", subjectName: "English" };

function mark(id: string, on: string, obtained: number, max = 100, subject = maths): PatternMark {
  return { id, on, obtained, max, ...subject };
}

function day(id: string, on: string, status: string): PatternDay {
  return { id, day: on, status };
}

describe("the nightly checks on a child's marks and attendance", () => {
  it("After Aarav scores 52, 44 and 38 in his last three Maths tests, Rahat finds that Maths fell in each of them", () => {
    const found = findPatterns({
      marks: [mark("m1", "2026-11-02", 52), mark("m2", "2026-11-16", 44), mark("m3", "2026-12-01", 38)],
      attendance: [],
    });
    expect(found).toEqual([
      {
        kind: "marks_falling",
        key: "marks_falling:sub-maths",
        subject_id: "sub-maths",
        facts: { subject: "Maths", scores: [52, 44, 38], max: 100, dates: ["2026-11-02", "2026-11-16", "2026-12-01"] },
        mark_ids: ["m1", "m2", "m3"],
        attendance_ids: [],
      },
    ]);
    expect(patternLine(found[0], "Aarav")).toBe("Maths fell in each of Aarav's last three tests: 52, 44, 38");
  });

  it("only the last three tests count, so an older high mark before a rise finds nothing", () => {
    const found = findPatterns({
      marks: [mark("m0", "2026-10-01", 90), mark("m1", "2026-11-02", 40), mark("m2", "2026-11-16", 44), mark("m3", "2026-12-01", 38)],
      attendance: [],
    });
    expect(found).toEqual([]);
  });

  it("an equal mark is not a fall, and two tests are not enough", () => {
    expect(findPatterns({ marks: [mark("a", "2026-11-02", 52), mark("b", "2026-11-16", 52), mark("c", "2026-12-01", 38)], attendance: [] })).toEqual([]);
    expect(findPatterns({ marks: [mark("a", "2026-11-02", 52), mark("b", "2026-11-16", 44)], attendance: [] })).toEqual([]);
    // The last two equal: 52, 44, 44 is not "fell in each".
    expect(findPatterns({ marks: [mark("a", "2026-11-02", 52), mark("b", "2026-11-16", 44), mark("c", "2026-12-01", 44)], attendance: [] })).toEqual([]);
  });

  it("each subject is checked on its own, by share of the test's marks", () => {
    const found = findPatterns({
      marks: [
        mark("e1", "2026-11-01", 18, 20, english),
        mark("m1", "2026-11-02", 52),
        mark("e2", "2026-11-15", 15, 20, english),
        mark("e3", "2026-12-02", 12, 20, english),
        mark("m2", "2026-11-16", 60),
      ],
      attendance: [],
    });
    expect(found.map((f) => f.key)).toEqual(["marks_falling:sub-eng"]);
    expect(patternLine(found[0], "Aarav")).toBe("English fell in each of Aarav's last three tests: 18, 15, 12 out of 20");
  });

  it("tests out of different totals are compared and shown as a share", () => {
    const found = findPatterns({
      marks: [mark("m1", "2026-11-02", 45, 50), mark("m2", "2026-11-16", 70, 100), mark("m3", "2026-12-01", 12, 20)],
      attendance: [],
    });
    expect(patternLine(found[0], "Aarav")).toBe("Maths fell in each of Aarav's last three tests: 90%, 70%, 60%");
  });

  it("shares that round to the same whole percent are not a fall, so the line never shows 70%, 70%", () => {
    const found = findPatterns({
      marks: [mark("m1", "2026-11-02", 176, 250), mark("m2", "2026-11-16", 351, 500), mark("m3", "2026-12-01", 13, 20)],
      attendance: [],
    });
    expect(found).toEqual([]);
  });

  it("two tests on the same date are taken in the same order every night, whatever order they arrive in", () => {
    const marks = [mark("m1", "2026-11-02", 60), mark("m2b", "2026-11-16", 45), mark("m2a", "2026-11-16", 50), mark("m4", "2026-12-01", 40)];
    const one = findPatterns({ marks, attendance: [] });
    const other = findPatterns({ marks: [...marks].reverse(), attendance: [] });
    expect(other).toEqual(one);
    expect(one.map((p) => p.mark_ids)).toEqual([["m2a", "m2b", "m4"]]);
  });

  it("Absent on 4 of the last 6 Mondays, with all six Mondays as the proof", () => {
    const mondays = ["2026-11-02", "2026-11-09", "2026-11-16", "2026-11-23", "2026-11-30", "2026-12-07"];
    const statuses = ["absent", "present", "absent", "absent", "present", "absent"];
    const attendance = [
      ...mondays.map((d, i) => day(`a${i}`, d, statuses[i])),
      day("t1", "2026-12-08", "present"),
    ];
    const found = findPatterns({ marks: [], attendance });
    expect(found).toEqual([
      {
        kind: "weekday_absence",
        key: "weekday_absence:1",
        subject_id: null,
        facts: { weekday: 1, absent: 4, of: 6, dates: mondays },
        mark_ids: [],
        attendance_ids: ["a0", "a1", "a2", "a3", "a4", "a5"],
      },
    ]);
    expect(patternLine(found[0], "Aarav")).toBe("Absent on 4 of the last 6 Mondays");
  });

  it("3 of the last 6 Mondays, or fewer than six Mondays recorded, finds nothing; leave is not an absence", () => {
    const mondays = ["2026-11-02", "2026-11-09", "2026-11-16", "2026-11-23", "2026-11-30", "2026-12-07"];
    const three = ["absent", "present", "absent", "medical_leave", "present", "absent"];
    expect(findPatterns({ marks: [], attendance: mondays.map((d, i) => day(`a${i}`, d, three[i])) })).toEqual([]);
    expect(findPatterns({ marks: [], attendance: mondays.slice(1).map((d, i) => day(`a${i}`, d, "absent")) }).map((f) => f.kind)).toEqual([
      "long_absence",
    ]);
  });

  it("only the last six of a weekday count: 4 absent Mondays followed by 6 present ones finds nothing", () => {
    const mondays = Array.from({ length: 10 }, (_, i) => new Date(Date.UTC(2026, 8, 7 + 7 * i)).toISOString().slice(0, 10));
    const attendance = mondays.map((d, i) => day(`m${i}`, d, i < 4 ? "absent" : "present"));
    expect(findPatterns({ marks: [], attendance })).toEqual([]);
  });

  it("four weeks absent sick is one long-absence line, not a weekday line for every weekday as well", () => {
    const attendance: PatternDay[] = [];
    // Present Monday to Saturday for four weeks from 19 Oct, then absent every school day for four weeks from 16 Nov.
    for (let w = 0; w < 8; w += 1) {
      for (let d = 0; d < 6; d += 1) {
        const on = new Date(Date.UTC(2026, 9, 19 + 7 * w + d)).toISOString().slice(0, 10);
        attendance.push(day(`d${w}-${d}`, on, w < 4 ? "present" : "absent"));
      }
    }
    const found = findPatterns({ marks: [], attendance });
    expect(found.map((f) => f.kind)).toEqual(["long_absence"]);
    expect(patternLine(found[0], "Aarav")).toBe("Absent for the last 24 school days, since 16 Nov");
    // Back on Monday 14 Dec: the long absence ends, and no weekday line takes its place.
    expect(findPatterns({ marks: [], attendance: [...attendance, day("back", "2026-12-14", "present")] })).toEqual([]);
  });

  it("four days absent is not a long absence, and leave days are not counted in one", () => {
    const four = ["2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05"];
    expect(findPatterns({ marks: [], attendance: [day("p", "2026-12-01", "present"), ...four.map((d, i) => day(`x${i}`, d, "absent"))] })).toEqual([]);
    const afterLeave = [
      day("l1", "2026-11-30", "medical_leave"),
      day("l2", "2026-12-01", "approved_leave"),
      ...["2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-07"].map((d, i) => day(`a${i}`, d, "absent")),
    ];
    const found = findPatterns({ marks: [], attendance: afterLeave });
    expect(found).toEqual([expect.objectContaining({ kind: "long_absence", facts: { days: 5, from: "2026-12-02", to: "2026-12-07" } })]);
    const leaveInside = [
      ...["2026-12-01", "2026-12-02"].map((d, i) => day(`b${i}`, d, "absent")),
      day("l", "2026-12-03", "medical_leave"),
      ...["2026-12-04", "2026-12-05", "2026-12-07"].map((d, i) => day(`c${i}`, d, "absent")),
    ];
    expect(findPatterns({ marks: [], attendance: leaveInside })).toEqual([]);
  });

  it("a long absence: five school days or more in a row, still going on the last day recorded", () => {
    const days = ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-07"];
    const attendance = [day("p", "2026-11-30", "present"), ...days.map((d, i) => day(`x${i}`, d, "absent"))];
    const found = findPatterns({ marks: [], attendance });
    expect(found).toEqual([
      {
        kind: "long_absence",
        key: "long_absence",
        subject_id: null,
        facts: { days: 6, from: "2026-12-01", to: "2026-12-07" },
        mark_ids: [],
        attendance_ids: ["x0", "x1", "x2", "x3", "x4", "x5"],
      },
    ]);
    expect(patternLine(found[0], "Aarav")).toBe("Absent for the last 6 school days, since 1 Dec");
  });

  it("the long absence ends once the child is back, so the line disappears", () => {
    const days = ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05"];
    const attendance = [...days.map((d, i) => day(`x${i}`, d, "absent")), day("back", "2026-12-07", "present")];
    expect(findPatterns({ marks: [], attendance })).toEqual([]);
  });
});

describe("the nightly check for attendance under the Class's rule", () => {
  /** One mark a day from 1 June 2026, the first `present` present and the rest absent. */
  function days(marked: number, present: number, rest = "absent"): PatternDay[] {
    return Array.from({ length: marked }, (_, i) =>
      day(`d${String(i).padStart(3, "0")}`, new Date(Date.UTC(2026, 5, 1 + i)).toISOString().slice(0, 10), i < present ? "present" : rest),
    );
  }
  const rule = (attendance: PatternDay[], minPercent = 75, countedUntil = "2027-01-01", ruleId = "rule-board") => ({ ruleId, minPercent, countedUntil, attendance });
  const below = (rules: ReturnType<typeof rule>[], today = "2027-01-05") => findPatterns({ marks: [], attendance: [], rules, today });

  it("Aarav, present on 88 of 125 days to 1 January under his Class's 75% rule, reads 'Present on 70.4% of school days to 1 Jan; the Class's rule is 75%'", () => {
    const all = days(125, 88);
    const found = below([rule(all)]);
    expect(found).toEqual([
      {
        kind: "attendance_below_rule",
        key: "attendance_below_rule",
        subject_id: null,
        facts: { rule_id: "rule-board", min_percent: 75, percent: 70.4, present: 88, marked: 125, until: "2027-01-01" },
        mark_ids: [],
        attendance_ids: all.map((d) => d.id),
      },
    ]);
    expect(patternLine(found[0], "Aarav")).toBe("Present on 70.4% of school days to 1 Jan; the Class's rule is 75%");
  });

  it("every day on leave, approved or medical, counts as a day away and is part of the proof", () => {
    const all = [...days(80, 70), day("l1", "2026-09-01", "approved_leave"), ...Array.from({ length: 19 }, (_, i) => day(`m${i}`, `2026-10-${String(i + 1).padStart(2, "0")}`, "medical_leave"))];
    const [found] = below([rule(all)]);
    expect(found.facts).toMatchObject({ present: 70, marked: 100, percent: 70 });
    expect(found.attendance_ids).toHaveLength(100);
    expect(patternLine(found, "Aarav")).toBe("Present on 70.0% of school days to 1 Jan; the Class's rule is 75%");
  });

  it("the percentage is rounded down, so 373 of 500 days reads 74.6% and 299 of 400 reads 74.7%, never 75%", () => {
    // Days run past 1 January here, so these rules count to the end of 2028.
    expect(patternLine(below([rule(days(500, 373), 75, "2028-12-31")])[0], "Aarav")).toContain("74.6%");
    expect(patternLine(below([rule(days(400, 299), 75, "2028-12-31")])[0], "Aarav")).toContain("74.7%");
  });

  it("a child exactly on the line, 75 of 100 days, meets it, so no line is found", () => {
    expect(below([rule(days(100, 75))])).toEqual([]);
  });

  it("no line before 10 days are marked while the rule's day is still ahead: Meera away 3 of her first 9 days", () => {
    expect(below([rule(days(9, 6), 75, "2026-12-14")], "2026-12-14")).toEqual([]);
    expect(below([rule(days(10, 6), 75, "2026-12-14")], "2026-12-14")).toHaveLength(1);
  });

  it("once the rule's day has passed, even a few days marked are a verdict, as on the attendance rules pages", () => {
    expect(below([rule(days(9, 6))], "2027-01-05")).toHaveLength(1);
  });

  it("under both the board's 75% and the school's 80%, one line names the school's 80%", () => {
    const all = days(100, 70);
    const found = below([rule(all, 75, "2027-01-01", "rule-board"), rule(all, 80, "2027-01-01", "rule-school")]);
    expect(found).toHaveLength(1);
    expect(found[0].facts).toMatchObject({ rule_id: "rule-school", min_percent: 80 });
  });

  it("a child who meets the board's 75% but not the school's 80% reads the school's rule", () => {
    const all = days(100, 78);
    const found = below([rule(all, 80, "2027-01-01", "rule-school"), rule(all, 75, "2027-01-01", "rule-board")]);
    expect(found.map((f) => f.facts.rule_id)).toEqual(["rule-school"]);
  });

  it("a mark on the rule's day itself is counted and kept as proof, and a mark after it is not", () => {
    const all = [...days(100, 70), day("onDay", "2027-01-01", "present"), day("late", "2027-01-03", "present")];
    const [found] = below([rule(all)]);
    expect(found.facts).toMatchObject({ present: 71, marked: 101 });
    expect(found.attendance_ids).toContain("onDay");
    expect(found.attendance_ids).not.toContain("late");
  });

  it("with no rule for the child's Class, there is no line", () => {
    expect(below([])).toEqual([]);
  });
});
