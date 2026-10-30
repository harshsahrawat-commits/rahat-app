import { describe, expect, it } from "vitest";
import type { CalendarDay } from "@/lib/calendar/days";
import { ATTENDANCE_COPY as COPY } from "./copy";

/** Why the register says the school is closed on a day, by its calendar. */

const DIWALI: CalendarDay = {
  id: "d1",
  kind: "closed",
  name: "Diwali break",
  startsOn: "2026-11-06",
  endsOn: "2026-11-10",
  wholeSchool: true,
  classLevelIds: [],
  marksDueOn: null,
  createdAt: "2026-06-01T10:00:00Z",
};

describe("a closed day on the register", () => {
  it("names the holiday, the Saturday off or the Sunday, and nothing on a school day", () => {
    expect(COPY.closedWhy({ open: false, why: "day", day: DIWALI })).toBe("Diwali break");
    expect(COPY.closedWhy({ open: false, why: "saturday_off", saturday: 2 })).toBe("Second Saturday");
    expect(COPY.closedWhy({ open: false, why: "sunday" })).toBe("Sunday");
    expect(COPY.closedWhy({ open: false, why: "no_calendar" })).toBe("Sunday");
    expect(COPY.closedWhy({ open: true, why: "week" })).toBeNull();
    expect(COPY.closedWhy({ open: true, why: "day", day: { ...DIWALI, kind: "open", name: "Working Saturday" } })).toBeNull();
  });

  it("says so on the day's button and above the register", () => {
    expect(COPY.closedDay("Sat 14 Nov", "Second Saturday")).toBe("Sat 14 Nov · Second Saturday");
    expect(COPY.closed("Diwali break")).toBe("The school is closed on this day (Diwali break). Mark the register only if this class came in.");
  });
});
