import { describe, it, expect } from "vitest";
import { FIELD_LIMITS, tooLong } from "./text-input";

describe("FIELD_LIMITS", () => {
  it("pins the documented cap for every free-text field", () => {
    // These values are load-bearing: actions validate against them and the
    // docstring's rationale ("comfortably above the longest realistic value,
    // well below abuse") was written for exactly these numbers. Changing a
    // cap should be a deliberate, reviewed edit — this test makes it one.
    expect(FIELD_LIMITS).toEqual({
      fullName: 80,
      rollNo: 16,
      admissionNo: 32,
      fatherName: 80,
      motherName: 80,
      parentMobile: 16,
      className: 60,
      classSubject: 40,
      classSection: 16,
      assessmentName: 80,
      notes: 500,
      sessionName: 40,
      termName: 40,
      classLevelName: 40,
      classShortName: 12,
      sectionName: 20,
      subjectName: 60,
      subjectShortName: 12,
      choiceName: 40,
      schoolName: 100,
      board: 60,
      designationName: 40,
      kindName: 40,
      kindDescription: 600,
      groupName: 60,
      responsibilityLabel: 40,
      responsibilityCode: 40,
      assignmentNote: 200,
      // The timetable (docs/timetable.md): the database's own checks say the same.
      periodName: 30,
      roomName: 40,
      // Staff leave (docs/leave.md): a kind of leave's name, as the database's check.
      leaveTypeName: 40,
      leaveNote: 300,
      leaveDeclineReason: 300,
      emergencyNote: 300,
    });
  });

  it("every cap is a positive integer", () => {
    for (const [field, cap] of Object.entries(FIELD_LIMITS)) {
      expect(Number.isInteger(cap), `${field} cap should be an integer`).toBe(
        true,
      );
      expect(cap, `${field} cap should be positive`).toBeGreaterThan(0);
    }
  });
});

describe("tooLong", () => {
  it("passes a value exactly at the cap", () => {
    expect(tooLong("x".repeat(80), FIELD_LIMITS.fullName)).toBe(false);
  });

  it("fails a value one character over the cap", () => {
    expect(tooLong("x".repeat(81), FIELD_LIMITS.fullName)).toBe(true);
  });

  it("passes the empty string against any cap", () => {
    expect(tooLong("", FIELD_LIMITS.notes)).toBe(false);
  });

  it("counts raw characters — callers are expected to trim first", () => {
    // The implementation deliberately does NOT trim (see its docstring);
    // padding counts unless the caller trims, matching the actions-layer
    // trim-then-check pattern.
    const padded = " ".repeat(10) + "x".repeat(75);
    expect(tooLong(padded, FIELD_LIMITS.fullName)).toBe(true);
    expect(tooLong(padded.trim(), FIELD_LIMITS.fullName)).toBe(false);
  });
});
