import { describe, expect, it } from "vitest";
import type { DatedCalendar } from "@/lib/calendar/days";
import { comingPlaces, noteStartsOn } from "./coming-to-my-class";

/** Which children get Rahat's note the day before they start in a Class teacher's Section, and from when. */

const TODAY = "2026-11-10"; // a Tuesday
const SECTION = "sec-4a";
const LEVELS = new Map([[SECTION, "class-4"]]);
const NO_CALENDAR: DatedCalendar[] = [];
/** Saturdays off, and the 13th (a Friday) a holiday for every Class. */
const CALENDAR: DatedCalendar[] = [
  {
    startsOn: "2026-04-01",
    endsOn: "2027-03-31",
    calendar: {
      saturdays: "none",
      classSaturdays: new Map(),
      days: [{ id: "d1", kind: "closed", name: "Guru Nanak Jayanti", startsOn: "2026-11-13", endsOn: "2026-11-13", wholeSchool: true, classLevelIds: [], marksDueOn: null, createdAt: "2026-04-01T00:00:00Z" }],
    },
  },
];

const place = (over: Partial<{ student_id: string; admission_id: string; section_id: string; valid_from: string; created_at: string }> = {}) => ({
  student_id: "child-aarav",
  admission_id: "adm-aarav",
  section_id: SECTION,
  valid_from: "2026-11-11",
  created_at: "2026-11-05T06:00:00Z",
  ...over,
});
const admissionPlace = (over: Partial<{ admission_id: string; section_id: string; session_id: string; valid_from: string; status: string }> = {}) => ({
  admission_id: "adm-aarav",
  section_id: SECTION,
  session_id: "sess-2026",
  valid_from: "2026-11-11",
  status: "active",
  ...over,
});

describe("when the note starts", () => {
  it("the school day before the first day", () => {
    expect(noteStartsOn(NO_CALENDAR, "2026-11-11", "class-4")).toBe("2026-11-10");
    // With Saturdays off and Friday a holiday, a Monday start is noted from Thursday.
    expect(noteStartsOn(CALENDAR, "2026-11-16", "class-4")).toBe("2026-11-12");
  });
});

describe("which children", () => {
  it("a child joining the school tomorrow", () => {
    expect(comingPlaces([place()], [admissionPlace()], LEVELS, NO_CALENDAR, TODAY)).toEqual([
      { ...place(), noteFrom: "2026-11-10", kind: "joins", sessionId: "sess-2026" },
    ]);
  });

  it("nobody before the school day before, nor on or after the first day, when their own item takes over", () => {
    const later = place({ valid_from: "2026-11-16" });
    expect(comingPlaces([later], [admissionPlace({ valid_from: "2026-11-16" })], LEVELS, CALENDAR, TODAY)).toEqual([]);
    expect(comingPlaces([later], [admissionPlace({ valid_from: "2026-11-16" })], LEVELS, CALENDAR, "2026-11-12").map((p) => p.noteFrom)).toEqual(["2026-11-12"]);
    expect(comingPlaces([place({ valid_from: TODAY })], [admissionPlace({ valid_from: TODAY })], LEVELS, NO_CALENDAR, TODAY)).toEqual([]);
  });

  it("a child moving in from another Section, but not one promoted at a session's start", () => {
    const moving = place({ valid_from: "2026-11-11" });
    const moved = comingPlaces([moving], [admissionPlace({ section_id: "sec-4b", valid_from: "2026-04-01", status: "section_changed" }), admissionPlace()], LEVELS, NO_CALENDAR, TODAY);
    expect(moved).toEqual([{ ...moving, noteFrom: "2026-11-10", kind: "moves", fromSection: "sec-4b" }]);
    const promoted = comingPlaces([moving], [admissionPlace({ section_id: "sec-3a", valid_from: "2025-04-01", status: "promoted" }), admissionPlace()], LEVELS, NO_CALENDAR, TODAY);
    expect(promoted).toEqual([]);
  });
});
