import { describe, expect, it } from "vitest";
import { NAMING_WORDS, canTakeNameAway, colleaguesToName, isClassTeacherOn, namingDays, namingRefusal, upcomingNamings, type Naming } from "./naming";

/**
 * Naming a teacher for a day (audit F-046, the owner, 5 and 8 December 2026;
 * docs/school-architecture.md, part 9). The database decides who may name
 * (name_register_teacher(), proven in the tenant-isolation suite); these
 * checks hold what the screen shows around it, in the owner's words.
 */

const dev: Naming = { day: "2026-12-14", staffId: "staff-dev", staffName: "Mr Dev", namedById: "staff-sharma", namedByName: "Mrs Sharma", namedByAdmin: false };
const iyer: Naming = { day: "2026-12-16", staffId: "staff-iyer", staffName: "Ms Iyer", namedById: "staff-rao", namedByName: "Mrs Rao", namedByAdmin: true };

describe("the names kept for 3-A's attendance page", () => {
  it("shows Mr Dev's name for Monday 14 December on that Monday, and not on Tuesday 15 December", () => {
    expect(upcomingNamings([dev], "2026-12-14")).toEqual([dev]);
    expect(upcomingNamings([dev], "2026-12-15")).toEqual([]);
  });

  it("lists the days still to come, earliest first", () => {
    expect(upcomingNamings([iyer, dev], "2026-12-10").map((n) => n.staffName)).toEqual(["Mr Dev", "Ms Iyer"]);
  });
});

describe("who is offered when a teacher is named for a day", () => {
  const people = [
    { staffId: "staff-sharma", name: "Mrs Sharma" },
    { staffId: "staff-dev", name: "Mr Dev" },
    { staffId: "staff-rao", name: "Mrs Rao" },
    { staffId: "staff-iyer", name: "Ms Iyer" },
  ];

  it("leaves out the person naming and the school's admin, whom the database never accepts", () => {
    expect(colleaguesToName(people, { meStaffId: "staff-sharma", adminStaffIds: new Set(["staff-rao"]) }).map((p) => p.name)).toEqual(["Mr Dev", "Ms Iyer"]);
  });
});

describe("a colleague the address book lists twice", () => {
  it("is offered once", () => {
    const twice = [{ staffId: "staff-iyer", name: "Ms Iyer" }, { staffId: "staff-iyer", name: "Ms Iyer" }];
    expect(colleaguesToName(twice, { meStaffId: "staff-sharma", adminStaffIds: new Set() })).toHaveLength(1);
  });
});

describe("who is offered Take the name away", () => {
  const sharma = { classTeacherSpans: [{ from: "2026-04-01", to: null }], iAmAdmin: false };
  const rao = { classTeacherSpans: [], iAmAdmin: true };

  it("is Mrs Sharma, the Class teacher, for any name, and Mrs Rao, the admin, only for one an admin gave", () => {
    expect(canTakeNameAway(dev, sharma)).toBe(true);
    expect(canTakeNameAway(iyer, sharma)).toBe(true);
    expect(canTakeNameAway(dev, rao)).toBe(false);
    expect(canTakeNameAway(iyer, rao)).toBe(true);
  });

  it("is not Mrs Sharma for a day after her time as Class teacher ends on Saturday 12 December", () => {
    const endsSaturday = { classTeacherSpans: [{ from: "2026-04-01", to: "2026-12-12" }], iAmAdmin: false };
    expect(isClassTeacherOn(endsSaturday.classTeacherSpans, "2026-12-12")).toBe(true);
    expect(isClassTeacherOn(endsSaturday.classTeacherSpans, "2026-12-14")).toBe(false);
    expect(canTakeNameAway(dev, endsSaturday)).toBe(false);
  });

  it("is a new Class teacher for the days from the day she starts, not before", () => {
    const startsTuesday = [{ from: "2026-12-15", to: null }];
    expect(isClassTeacherOn(startsTuesday, "2026-12-14")).toBe(false);
    expect(isClassTeacherOn(startsTuesday, "2026-12-15")).toBe(true);
  });
});

describe("the days a name may be given for", () => {
  const year = { startsOn: "2026-04-01", endsOn: "2027-03-31" };

  it("are today and the fourteen days after it", () => {
    expect(namingDays("2026-12-10", year)).toEqual({ first: "2026-12-10", last: "2026-12-24" });
  });

  it("stop at the school year's last day, and have none left once it is over", () => {
    expect(namingDays("2027-03-25", year)).toEqual({ first: "2027-03-25", last: "2027-03-31" });
    const over = namingDays("2027-04-02", year);
    expect(over.first > over.last).toBe(true);
  });

  it("start on the school year's first day when it has not begun", () => {
    expect(namingDays("2026-03-28", year).first).toBe("2026-04-01");
  });

  it("have none left while the school year is still more than two weeks away, and the page says when it begins", () => {
    const days = namingDays("2026-03-10", year);
    expect(days.first > days.last).toBe(true);
    expect(NAMING_WORDS.notBegun(days.first)).toContain("Wednesday, 1 April 2026");
  });
});

describe("the database's refusals to name, in words", () => {
  it("tells Mrs Rao the Class teacher already named a teacher for that day", () => {
    expect(namingRefusal("register_name_taken")).toBe(NAMING_WORDS.refusals.taken);
    expect(NAMING_WORDS.refusals.taken).toMatch(/Class teacher already named/);
  });

  it("has words for every hint the database gives, and none for one it does not", () => {
    for (const hint of ["register_name_sign_in", "register_name_not_yours", "register_name_day", "register_name_staff", "register_name_self"]) {
      expect(namingRefusal(hint), hint).toBeTruthy();
    }
    expect(namingRefusal("something_else")).toBeNull();
    expect(namingRefusal(null)).toBeNull();
  });

  it("never says cover", () => {
    expect(JSON.stringify(NAMING_WORDS).toLowerCase()).not.toContain("cover");
  });
});
