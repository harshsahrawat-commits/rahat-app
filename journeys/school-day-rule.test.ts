// The rules that make today a school day for the user journeys
// (journeys/school-day-rule.ts), and the guard that keeps them on the local
// test stack.
import { describe, expect, it } from "vitest";
import { addDays, type CalendarDay, type SessionCalendar } from "../lib/calendar/days";
import { todayInIndia } from "../lib/attendance/register";
import { closedClasses, isLocalDatabase, leavesWithinTwoWeeks, needsWeek, nextOpenDay } from "./school-day-rule";
import { MINUTES_A_WALK_NEEDS, waitForNewDay } from "./wait-for-new-day";

const CLASS_IV = "class-iv";
const CLASS_VIII = "class-viii";
const BOTH = [CLASS_IV, CLASS_VIII];

function day(kind: CalendarDay["kind"], startsOn: string, endsOn: string, classLevelIds: string[] = [], createdAt = "2026-12-01T00:00:00.000000Z"): CalendarDay {
  return { id: `${kind}-${startsOn}-${createdAt}`, kind, name: kind, startsOn, endsOn, wholeSchool: classLevelIds.length === 0, classLevelIds, marksDueOn: null, createdAt };
}

function calendar(saturdays: SessionCalendar["saturdays"], days: CalendarDay[] = []): SessionCalendar {
  return { saturdays, classSaturdays: new Map(), days };
}

describe("the journeys make today a school day for the test school", () => {
  it("on a run on Sunday 13 December 2026 with no calendar yet, both Classes are closed and the school's week comes first", () => {
    expect(closedClasses(null, "2026-12-13", BOTH)).toEqual(BOTH);
    expect(needsWeek(null)).toBe(true);
  });

  it("on Sunday 13 December 2026 a working day for the whole school opens both Classes", () => {
    const open = calendar("all", [day("open", "2026-12-13", "2026-12-13", [], "2026-12-13T01:00:00.000000Z")]);
    expect(closedClasses(open, "2026-12-13", BOTH)).toEqual([]);
  });

  it("on Saturday 12 December 2026, the second Saturday, a school that takes it off is closed", () => {
    expect(closedClasses(calendar("second_fourth_off"), "2026-12-12", BOTH)).toEqual(BOTH);
  });

  it("a holiday for Class IV alone on Friday 11 December 2026 closes Class IV only, even after a whole-school working day", () => {
    const cal = calendar("all", [
      day("closed", "2026-12-11", "2026-12-11", [CLASS_IV]),
      day("open", "2026-12-11", "2026-12-11", [], "2026-12-11T01:00:00.000000Z"),
    ]);
    expect(closedClasses(cal, "2026-12-11", BOTH)).toEqual([CLASS_IV]);
  });

  it("on an ordinary Wednesday, 9 December 2026, nothing is closed and nothing needs adding", () => {
    expect(closedClasses(null, "2026-12-09", BOTH)).toEqual([]);
    expect(closedClasses(calendar("all"), "2026-12-09", BOTH)).toEqual([]);
  });
});

describe("the next school day, for journeys that need a later day (leave, a notice's deadline)", () => {
  it("after Saturday 12 December 2026 with no calendar yet, it is Monday 14 December: Sunday is closed", () => {
    expect(nextOpenDay(null, "2026-12-12", "2027-03-31", BOTH)).toBe("2026-12-14");
  });

  it("after Friday 11 December 2026, in a school that takes the second Saturday off, it is Monday 14 December", () => {
    expect(nextOpenDay(calendar("second_fourth_off"), "2026-12-11", "2027-03-31", BOTH)).toBe("2026-12-14");
  });

  it("a holiday for Class IV alone on Thursday 10 December 2026 skips that day, since a journey's day must suit every Class", () => {
    expect(nextOpenDay(calendar("all", [day("closed", "2026-12-10", "2026-12-10", [CLASS_IV])]), "2026-12-09", "2027-03-31", BOTH)).toBe("2026-12-11");
  });

  it("on Wednesday 31 March 2027, the session's last day, there is none in the session", () => {
    expect(nextOpenDay(calendar("all"), "2027-03-31", "2027-03-31", BOTH)).toBeNull();
  });

  it("on Saturday 27 March 2027, with only the Sunday and a closed Monday to 31 March left, there is none in the session", () => {
    expect(nextOpenDay(calendar("all", [day("closed", "2027-03-29", "2027-03-31")]), "2027-03-27", "2027-03-31", BOTH)).toBeNull();
  });
});

describe("the journeys write only to the local test stack", () => {
  it("accepts the local stack's database at 127.0.0.1 or localhost", () => {
    expect(isLocalDatabase("postgresql://postgres:postgres@127.0.0.1:54322/postgres")).toBe(true);
    expect(isLocalDatabase("postgres://postgres:postgres@localhost:54322/postgres")).toBe(true);
  });

  it("refuses a hosted database, a look-alike name and an address that is not a database", () => {
    expect(isLocalDatabase("postgresql://postgres:secret@db.example.supabase.co:5432/postgres")).toBe(false);
    expect(isLocalDatabase("postgresql://postgres:secret@127.0.0.1.example.com:5432/postgres")).toBe(false);
    expect(isLocalDatabase("http://127.0.0.1:54322/")).toBe(false);
    expect(isLocalDatabase("not an address")).toBe(false);
  });
});

describe("the journeys do not walk across midnight in India (#1677)", () => {
  /** The school day a half of the check that may start at `start` is set up and walked on, after any wait. */
  const dayItWalks = (start: string) => {
    const at = new Date(start);
    return todayInIndia(new Date(at.getTime() + waitForNewDay(at, MINUTES_A_WALK_NEEDS)));
  };

  it("a walk that would start at 11:59:39 PM India time on 22 December 2026 waits and walks on 23 December", () => {
    expect(dayItWalks("2026-12-22T23:59:39+05:30")).toBe("2026-12-23");
  });

  it("a walk that would start at 11:52 PM India time on 22 December 2026 waits and walks on 23 December", () => {
    expect(dayItWalks("2026-12-22T18:22:39Z")).toBe("2026-12-23");
  });

  it("the wait leaves room for the set-up of up to 11 minutes and the walk of up to 12", () => {
    expect(dayItWalks("2026-12-22T23:38:00+05:30")).toBe("2026-12-23");
  });

  it("the wait ends just after midnight, not before it", () => {
    const at = new Date("2026-12-22T23:50:00+05:30");
    const end = at.getTime() + waitForNewDay(at, MINUTES_A_WALK_NEEDS);
    expect(end).toBeGreaterThan(new Date("2026-12-23T00:00:00+05:30").getTime());
    expect(end).toBeLessThan(new Date("2026-12-23T00:01:00+05:30").getTime());
  });

  it("a walk with the whole time it needs left in the day does not wait", () => {
    for (const start of ["2026-12-22T14:00:00+05:30", "2026-12-22T23:35:00+05:30", "2026-12-23T00:00:01+05:30"]) {
      expect(waitForNewDay(new Date(start), MINUTES_A_WALK_NEEDS), start).toBe(0);
    }
  });
});

describe("the last day Meera Nair (parent; mother of Rohan in 9-B) gives in journey 41", () => {
  const cbse = { opens: "2027-09-01", closes: "2027-10-31" };

  it("is two weeks away on 26 December 2026 and on 10 October 2027", () => {
    expect(leavesWithinTwoWeeks("2026-12-26", { opens: "2026-09-01", closes: "2026-10-31" })).toBe("2027-01-09");
    expect(leavesWithinTwoWeeks("2027-10-10", cbse)).toBe("2027-10-24");
  });

  it("on every day CBSE registers children comes by the last of them, so her family is asked for the transfer certificate and never for both forms at once", () => {
    for (let day = cbse.opens; day <= cbse.closes; day = addDays(day, 1)) {
      const last = leavesWithinTwoWeeks(day, cbse);
      expect(last <= cbse.closes && last >= day, day).toBe(true);
    }
    expect(leavesWithinTwoWeeks("2027-10-18", cbse)).toBe("2027-10-31");
    expect(leavesWithinTwoWeeks("2027-10-31", cbse)).toBe("2027-10-31");
    expect(leavesWithinTwoWeeks("2027-11-01", cbse)).toBe("2027-11-15");
  });
});
