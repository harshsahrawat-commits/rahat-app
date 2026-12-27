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

describe("a child on leave on the register (docs/children-leave.md)", () => {
  it("says who is on leave and that Approved leave is ready to save, never that it is saved", () => {
    expect(COPY.leave.offer("Aarav", 1, true)).toBe("Aarav is on leave today, as the school was told. Approved leave is ready for you to save.");
    expect(COPY.leave.offer("Aarav and Riya", 2, false)).toBe("Aarav and Riya are on leave on this day, as the school was told. Approved leave is ready for you to save.");
    expect(COPY.leave.save("Aarav and Riya", 2)).toBe("Save Approved leave for Aarav and Riya");
    expect(COPY.leave.save("Aarav, Riya, Kabir and Meera", 4)).toBe("Save Approved leave for these 4 children");
  });

  it("offers the change for a child marked absent, naming today only on today's register", () => {
    expect(COPY.leave.change(true)).toBe("Change today's mark to Approved leave");
    expect(COPY.leave.change(false)).toBe("Change the mark to Approved leave");
  });

  it("tells the teacher who speaks the register how to say it", () => {
    expect(COPY.speak.onLeave("Aarav and Riya", "Aarav")).toBe('On leave, as the school was told: Aarav and Riya. Say "Aarav on leave" to save it.');
    expect(COPY.speak.toldOnLeave("Aarav")).toBe('The school was told Aarav is on leave. Say "Aarav on leave" to change the mark.');
  });
});

describe("speaking the register", () => {
  it("says Rahat has no late mark and that nothing was saved, so the teacher taps the row (the coordinator, 26 December 2026)", () => {
    expect(COPY.speak.late("harsh late")).toBe(`Heard "harsh late". Rahat has no late mark, so nothing was saved. Tap the child's row to mark them.`);
  });
});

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
