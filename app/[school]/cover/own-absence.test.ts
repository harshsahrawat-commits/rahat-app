import { describe, expect, it } from "vitest";
import { ownAbsenceRefusal } from "./own-absence";

const TODAY = "2026-12-16";
const WORDS = "Fever since the morning.";

describe("her own absence, at a school that offers a kind of leave", () => {
  it("is leave on a day ahead, and an emergency today with one of its three reasons and her words (#1219, #914)", () => {
    expect(ownAbsenceRefusal(TODAY, "2026-12-17", true, "unwell", WORDS)).toBe("ahead_is_leave");
    for (const reason of [null, "personal", "training", "school_duty"]) {
      expect(ownAbsenceRefusal(TODAY, TODAY, true, reason, WORDS), String(reason)).toBe("emergency_reason");
    }
    expect(ownAbsenceRefusal(TODAY, TODAY, true, "unwell", null)).toBe("emergency_words");
    for (const reason of ["unwell", "family_emergency", "other"]) {
      expect(ownAbsenceRefusal(TODAY, TODAY, true, reason, WORDS), reason).toBe(null);
    }
  });

  it("asks nothing at a school that offers no kind of leave, and leaves a day already past to the day check", () => {
    expect(ownAbsenceRefusal(TODAY, TODAY, false, null, null)).toBe(null);
    expect(ownAbsenceRefusal(TODAY, "2026-12-20", false, null, null)).toBe(null);
    expect(ownAbsenceRefusal(TODAY, "2026-12-15", true, null, null)).toBe(null);
  });
});
