import { describe, expect, it } from "vitest";
import { NAMING_WORDS, canTakeNameAway, colleaguesToName, isClassTeacherOn, nameStillCounts, namesToList, namingDays, namingRefusal, offeredDays, upcomingNamings, type Naming } from "./naming";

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

describe("a name that stopped counting is not listed as named (#1262)", () => {
  it("Mr Dev, named for Friday 18 December, still counts while he is a teacher or a principal and has not left", () => {
    expect(nameStillCounts({ role: "teacher", joinedOn: null, leftOn: null }, "2026-12-18")).toBe(true);
    expect(nameStillCounts({ role: "principal", joinedOn: null, leftOn: null }, "2026-12-18")).toBe(true);
  });

  it("moved to the office's kind of account on Wednesday 16 December, he no longer counts for Friday, nor would the counsellor or the admin", () => {
    for (const role of ["office", "custom", "admin"]) expect(nameStillCounts({ role, joinedOn: null, leftOn: null }, "2026-12-18"), role).toBe(false);
  });

  it("with Friday 18 December as his last day he still counts for Friday; with Thursday 17 December as his last day he does not", () => {
    expect(nameStillCounts({ role: "teacher", joinedOn: null, leftOn: "2026-12-18" }, "2026-12-18")).toBe(true);
    expect(nameStillCounts({ role: "teacher", joinedOn: null, leftOn: "2026-12-17" }, "2026-12-18")).toBe(false);
  });
});

describe("a name given for a day before the person joins the school (#1616)", () => {
  it("Mr Dev, who joins on Friday 18 December, counts for Friday; joining on Saturday 19 December, he does not", () => {
    expect(nameStillCounts({ role: "teacher", joinedOn: "2026-12-18", leftOn: null }, "2026-12-18")).toBe(true);
    expect(nameStillCounts({ role: "teacher", joinedOn: "2026-12-19", leftOn: null }, "2026-12-18")).toBe(false);
  });
});

describe("Named so far on 3-A's attendance page (#1262)", () => {
  const sharma = { id: "staff-sharma", full_name: "Mrs Sharma", role: "teacher", joined_on: null, left_on: null };
  const rao = { id: "staff-rao", full_name: "Mrs Rao", role: "admin", joined_on: null, left_on: null };
  const kept = [
    { day: "2026-12-18", staff_id: "staff-dev", named_by: "staff-sharma" },
    { day: "2026-12-16", staff_id: "staff-iyer", named_by: "staff-rao" },
  ];
  const list = (dev: { role: string; joined_on: string | null; left_on: string | null }) =>
    namesToList(kept, [sharma, rao, { id: "staff-dev", full_name: "Mr Dev", ...dev }, { id: "staff-iyer", full_name: "Ms Iyer", role: "teacher", joined_on: null, left_on: null }], {
      adminStaffIds: new Set(["staff-rao"]),
      today: "2026-12-14",
    });

  it("lists Mr Dev for Friday 18 December, named by Mrs Sharma, after Ms Iyer for Wednesday, named by Mrs Rao the admin", () => {
    expect(list({ role: "teacher", joined_on: null, left_on: null })).toEqual([
      { day: "2026-12-16", staffId: "staff-iyer", staffName: "Ms Iyer", namedById: "staff-rao", namedByName: "Mrs Rao", namedByAdmin: true },
      { day: "2026-12-18", staffId: "staff-dev", staffName: "Mr Dev", namedById: "staff-sharma", namedByName: "Mrs Sharma", namedByAdmin: false },
    ]);
  });

  it("no longer lists Mr Dev once he moved to the office's kind of account, or his last day is Thursday 17 December", () => {
    expect(list({ role: "office", joined_on: null, left_on: null }).map((n) => n.staffName)).toEqual(["Ms Iyer"]);
    expect(list({ role: "teacher", joined_on: null, left_on: "2026-12-17" }).map((n) => n.staffName)).toEqual(["Ms Iyer"]);
  });

  it("still lists Mr Dev when Friday 18 December is his last day", () => {
    expect(list({ role: "teacher", joined_on: null, left_on: "2026-12-18" }).map((n) => n.staffName)).toEqual(["Ms Iyer", "Mr Dev"]);
  });

  it("lists nobody it cannot find on the staff list, and no day gone", () => {
    expect(namesToList(kept, [sharma, rao], { adminStaffIds: new Set(["staff-rao"]), today: "2026-12-14" })).toEqual([]);
    expect(list({ role: "teacher", joined_on: null, left_on: null }).length).toBe(2);
    expect(
      namesToList(kept, [sharma, rao, { id: "staff-dev", full_name: "Mr Dev", role: "teacher", joined_on: null, left_on: null }, { id: "staff-iyer", full_name: "Ms Iyer", role: "teacher", joined_on: null, left_on: null }], {
        adminStaffIds: new Set(["staff-rao"]),
        today: "2026-12-17",
      }).map((n) => n.staffName),
    ).toEqual(["Mr Dev"]);
  });
});

describe("who is offered when a teacher is named for a day", () => {
  // Mrs Sharma, Mr Dev (TGT) and Ms Iyer (the principal) are teachers; Mrs Rao is the admin,
  // Mr Kapoor is in the office and Mr Joshi in accounts.
  const people = [
    { staffId: "staff-sharma", name: "Mrs Sharma" },
    { staffId: "staff-dev", name: "Mr Dev" },
    { staffId: "staff-rao", name: "Mrs Rao" },
    { staffId: "staff-iyer", name: "Ms Iyer" },
    { staffId: "staff-kapoor", name: "Mr Kapoor" },
    { staffId: "staff-joshi", name: "Mr Joshi" },
  ];
  const teacherStaffIds = new Set(["staff-sharma", "staff-dev", "staff-iyer"]);

  it("offers only teachers, the principal among them, and never the person naming (Harsh, 8 December 2026)", () => {
    expect(colleaguesToName(people, { meStaffId: "staff-sharma", teacherStaffIds }).map((p) => p.name)).toEqual(["Mr Dev", "Ms Iyer"]);
  });

  it("offers nobody from the office, accounts or the admin, whom the database refuses", () => {
    const offered = colleaguesToName(people, { meStaffId: "staff-rao", teacherStaffIds }).map((p) => p.name);
    expect(offered).toEqual(["Mr Dev", "Mrs Sharma", "Ms Iyer"]);
    expect(NAMING_WORDS.noColleagues).toBe("No teacher on Rahat can be named yet.");
  });
});

describe("a colleague the address book lists twice", () => {
  it("is offered once", () => {
    const twice = [{ staffId: "staff-iyer", name: "Ms Iyer" }, { staffId: "staff-iyer", name: "Ms Iyer" }];
    expect(colleaguesToName(twice, { meStaffId: "staff-sharma", teacherStaffIds: new Set(["staff-iyer"]) })).toHaveLength(1);
  });
});

describe("who is offered Remove", () => {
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

describe("the days Mrs Sharma and Mrs Rao are offered in the box (#1252, item 1)", () => {
  const year = { startsOn: "2026-04-01", endsOn: "2027-03-31" };
  const window = namingDays("2026-12-10", year);

  it("stop on Friday 18 December for Mrs Sharma (teacher; Class teacher of 3-A), whose time as Class teacher ends that day, and not on Thursday 24 December", () => {
    const sharma = { classTeacherSpans: [{ from: "2026-04-01", to: "2026-12-18" }], iAmAdmin: false };
    expect(offeredDays(window, sharma)).toEqual({ first: "2026-12-10", last: "2026-12-18" });
  });

  it("are all fourteen days for Mrs Sharma while she is Class teacher until further notice", () => {
    const sharma = { classTeacherSpans: [{ from: "2026-04-01", to: null }], iAmAdmin: false };
    expect(offeredDays(window, sharma)).toEqual(window);
  });

  it("are all fourteen days for Mrs Rao (admin), who may name when the Class teacher named nobody, whatever Mrs Sharma's time is", () => {
    const rao = { classTeacherSpans: [], iAmAdmin: true };
    expect(offeredDays(window, rao)).toEqual(window);
  });

  it("are all fourteen days for Mrs Rao as admin even when she is also Class teacher of 3-A only until Friday 18 December", () => {
    const raoToo = { classTeacherSpans: [{ from: "2026-04-01", to: "2026-12-18" }], iAmAdmin: true };
    expect(offeredDays(window, raoToo)).toEqual(window);
  });

  it("run to the end of the later of two stretches as Class teacher of 3-A", () => {
    const twice = { classTeacherSpans: [{ from: "2026-04-01", to: "2026-12-12" }, { from: "2026-12-16", to: "2026-12-21" }], iAmAdmin: false };
    expect(offeredDays(window, twice)).toEqual({ first: "2026-12-10", last: "2026-12-21" });
  });

  it("do not run past the end of the school year when her time as Class teacher goes on beyond it", () => {
    const late = namingDays("2027-03-25", year);
    const sharma = { classTeacherSpans: [{ from: "2026-04-01", to: "2027-06-30" }], iAmAdmin: false };
    expect(offeredDays(late, sharma)).toEqual(late);
  });

  it("have none left when her time as Class teacher of 3-A ended before the school year's first day", () => {
    const beforeYear = namingDays("2027-03-20", { startsOn: "2027-04-01", endsOn: "2028-03-31" });
    const sharma = { classTeacherSpans: [{ from: "2026-04-01", to: "2027-03-28" }], iAmAdmin: false };
    const offered = offeredDays(beforeYear, sharma);
    expect(offered.first > offered.last).toBe(true);
  });
});

describe("the words on the Name a teacher for a day box's buttons (Harsh, 8 December 2026)", () => {
  it("are Name, Remove and Saving…, one word each", () => {
    expect(NAMING_WORDS.submit).toBe("Name");
    expect(NAMING_WORDS.takeAwayLabel).toBe("Remove");
    expect(NAMING_WORDS.pending).toBe("Saving…");
  });

  it("keep telling a screen reader whose name goes: Remove Mr Dev", () => {
    expect(NAMING_WORDS.takeAway("Mr Dev")).toBe("Remove Mr Dev");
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
