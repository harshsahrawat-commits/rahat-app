import { describe, expect, it } from "vitest";
import { countWords, MIN_ROLE_HOLDERS, pluralRole, roleKey, rolesToShow, whoSays, type GroupMember } from "./attribution";

// The group of the plan's own picture (docs/adapting-plan.md, section 1): the
// principal, a vice principal, the admin, Mr Verma in Accounts and twelve
// teachers, Mrs Sharma among them.
const group: GroupMember[] = [
  { id: "kapoor", role: "Principal" },
  { id: "vp", role: "Vice principal" },
  { id: "admin", role: "Admin" },
  { id: "verma", role: "Accounts" },
  ...Array.from({ length: 12 }, (_, i) => ({ id: i === 0 ? "sharma" : `teacher-${i}`, role: "Class teacher" })),
];

describe("rolesToShow", () => {
  it("shows a role held by at least three people, with how many backers hold it", () => {
    expect(rolesToShow(group, ["sharma", "teacher-1", "teacher-2"])).toEqual([{ role: "Class teacher", count: 3 }]);
    expect(rolesToShow(group, ["sharma"])).toEqual([{ role: "Class teacher", count: 1 }]);
  });

  it("gives a finding backed only by a role one person holds with no source at all", () => {
    expect(rolesToShow(group, ["verma"])).toEqual([]);
    expect(rolesToShow(group, ["vp", "admin", "kapoor"])).toEqual([]);
  });

  it("leaves out a role when all of its holders, or all but one, back the finding, since the count would name them", () => {
    const clerks: GroupMember[] = ["a", "b", "c"].map((id) => ({ id, role: "Clerk" }));
    // "Three Clerks say" in a school of three clerks names all three.
    expect(rolesToShow(clerks, ["a", "b", "c"])).toEqual([]);
    // "Two Clerks say" tells the third which two.
    expect(rolesToShow(clerks, ["a", "b"])).toEqual([]);
    expect(rolesToShow(clerks, ["a"])).toEqual([{ role: "Clerk", count: 1 }]);
    const teachers = group.filter((m) => m.role === "Class teacher").map((m) => m.id);
    expect(rolesToShow(group, teachers)).toEqual([]);
    expect(rolesToShow(group, teachers.slice(1))).toEqual([]);
    expect(rolesToShow(group, teachers.slice(2))).toEqual([{ role: "Class teacher", count: 10 }]);
  });

  it("leaves out a backer whose role is the person, and says nothing of them beside the others", () => {
    // Saying "and one other" would point straight at the vice principal.
    expect(rolesToShow(group, ["sharma", "teacher-1", "vp"])).toEqual([{ role: "Class teacher", count: 2 }]);
  });

  it("needs exactly MIN_ROLE_HOLDERS holders, not more", () => {
    expect(MIN_ROLE_HOLDERS).toBe(3);
    const two: GroupMember[] = [
      { id: "a", role: "Clerk" },
      { id: "b", role: "Clerk" },
    ];
    expect(rolesToShow(two, ["a"])).toEqual([]);
    const three = [...two, { id: "c", role: "Clerk" }];
    expect(rolesToShow(three, ["a"])).toEqual([{ role: "Clerk", count: 1 }]);
  });

  it("counts holders of a role written in different ways as one role, shown as first written", () => {
    const mixed: GroupMember[] = [
      { id: "a", role: "Class teacher" },
      { id: "b", role: "class  Teacher" },
      { id: "c", role: " CLASS TEACHER " },
      { id: "d", role: "Class teacher" },
    ];
    expect(rolesToShow(mixed, ["b", "c"])).toEqual([{ role: "Class teacher", count: 2 }]);
  });

  it("counts each backer once, however often they are named", () => {
    expect(rolesToShow(group, ["sharma", "sharma", "sharma"])).toEqual([{ role: "Class teacher", count: 1 }]);
  });

  it("keeps a person to one role, so listing them twice cannot make a role look bigger", () => {
    const listedTwice: GroupMember[] = [
      { id: "a", role: "Coordinator" },
      { id: "a", role: "Coordinator" },
      { id: "a", role: "Coordinator" },
      { id: "b", role: "Teacher" },
    ];
    expect(rolesToShow(listedTwice, ["a"])).toEqual([]);
    const twoRoles: GroupMember[] = [
      { id: "a", role: "Teacher" },
      { id: "a", role: "Coordinator" },
      { id: "b", role: "Coordinator" },
      { id: "c", role: "Coordinator" },
    ];
    // "a" keeps the first role written, so Coordinator has two holders and is not shown.
    expect(rolesToShow(twoRoles, ["b"])).toEqual([]);
    const blankFirst: GroupMember[] = [
      { id: "a", role: "" },
      { id: "a", role: "Clerk" },
      { id: "b", role: "Clerk" },
      { id: "c", role: "Clerk" },
    ];
    // "a" keeps the blank role written first, so has none, and Clerk has two holders.
    expect(rolesToShow(blankFirst, ["a"])).toEqual([]);
    expect(rolesToShow(blankFirst, ["b"])).toEqual([]);
  });

  it("leaves out a backer who is not in the group, or whose role is blank", () => {
    const blank: GroupMember[] = [
      { id: "a", role: "  " },
      { id: "b", role: "" },
      { id: "c", role: "" },
    ];
    expect(rolesToShow(blank, ["a", "b", "c"])).toEqual([]);
    expect(rolesToShow(group, ["someone-else"])).toEqual([]);
    expect(rolesToShow(group, [])).toEqual([]);
  });

  it("puts the role with the most backers first, then follows the group's order", () => {
    const school: GroupMember[] = [
      ...["p1", "p2", "p3", "p4", "p5"].map((id) => ({ id, role: "Parent" })),
      ...["t1", "t2", "t3", "t4", "t5"].map((id) => ({ id, role: "Class teacher" })),
    ];
    expect(rolesToShow(school, ["t1", "t2", "p1"])).toEqual([
      { role: "Class teacher", count: 2 },
      { role: "Parent", count: 1 },
    ]);
    expect(rolesToShow(school, ["t1", "p1"])).toEqual([
      { role: "Parent", count: 1 },
      { role: "Class teacher", count: 1 },
    ]);
  });
});

describe("a plural given beside the role", () => {
  it("is used in place of Rahat's guess, the first given for the role", () => {
    const pgts: GroupMember[] = [
      { id: "a", role: "PGT Maths" },
      { id: "b", role: "PGT Maths", plural: " PGTs  (Maths) " },
      { id: "c", role: "PGT Maths", plural: "ignored" },
      { id: "d", role: "PGT Maths" },
    ];
    const roles = rolesToShow(pgts, ["a", "b"]);
    expect(roles).toEqual([{ role: "PGT Maths", plural: "PGTs (Maths)", count: 2 }]);
    expect(whoSays(roles)).toBe("Two PGTs (Maths) say");
    // One holder is written as the role, not the plural.
    expect(whoSays(rolesToShow(pgts, ["a"]))).toBe("One PGT Maths says");
  });
});

describe("whoSays", () => {
  it("opens the finding's sentence with the count and the role", () => {
    expect(whoSays([{ role: "Class teacher", count: 3 }])).toBe("Three Class teachers say");
    expect(whoSays([{ role: "parent", count: 1 }])).toBe("One parent says");
    expect(whoSays([{ role: "Class teacher", count: 15 }])).toBe("15 Class teachers say");
  });

  it("joins several roles as a sentence does", () => {
    expect(
      whoSays([
        { role: "Class teacher", count: 4 },
        { role: "parent", count: 3 },
      ]),
    ).toBe("Four Class teachers and three parents say");
    expect(
      whoSays([
        { role: "Class teacher", count: 1 },
        { role: "parent", count: 1 },
        { role: "Clerk", count: 2 },
      ]),
    ).toBe("One Class teacher, one parent and two Clerks say");
  });

  it("gives no words for a finding with no source", () => {
    expect(whoSays([])).toBeNull();
    expect(whoSays([{ role: "Clerk", count: 0 }])).toBeNull();
    expect(whoSays([{ role: "  ", count: 3 }])).toBeNull();
  });

  it("uses Rahat's own plural when the one given is blank, and counts only the roles it shows", () => {
    expect(whoSays([{ role: "Class teacher", plural: " ", count: 2 }])).toBe("Two Class teachers say");
    expect(whoSays([{ role: "Class  teacher", plural: "", count: 3 }])).toBe("Three Class teachers say");
    expect(
      whoSays([
        { role: "", count: 4 },
        { role: "parent", count: 1 },
      ]),
    ).toBe("One parent says");
  });

  it("writes what rolesToShow gives for the plan's own example", () => {
    expect(whoSays(rolesToShow(group, ["sharma", "teacher-4", "teacher-9"]))).toBe("Three Class teachers say");
    expect(whoSays(rolesToShow(group, ["verma"]))).toBeNull();
  });
});

describe("the words", () => {
  it("makes a role plural on the right word", () => {
    expect(pluralRole("Class teacher")).toBe("Class teachers");
    expect(pluralRole("Vice principal")).toBe("Vice principals");
    expect(pluralRole("Head of department")).toBe("Heads of department");
    expect(pluralRole("Sports in-charge")).toBe("Sports in-charges");
    expect(pluralRole("Secretary")).toBe("Secretaries");
    expect(pluralRole("Coach")).toBe("Coaches");
    expect(pluralRole("Bus driver")).toBe("Bus drivers");
    expect(pluralRole("Support staff")).toBe("Support staff");
    expect(pluralRole("Accounts")).toBe("Accounts");
    expect(pluralRole("Lab assistant (Physics)")).toBe("Lab assistants (Physics)");
    expect(pluralRole("Class teacher 4-A")).toBe("Class teachers 4-A");
    expect(pluralRole("Teacher-in-charge")).toBe("Teachers-in-charge");
    expect(pluralRole("Watchman")).toBe("Watchmen");
    expect(pluralRole("Chairwoman")).toBe("Chairwomen");
    expect(pluralRole("CLASS TEACHER")).toBe("CLASS TEACHERS");
    expect(pluralRole("WATCHMAN")).toBe("WATCHMEN");
    expect(pluralRole("अध्यापक")).toBe("अध्यापक");
    expect(pluralRole("PGT")).toBe("PGTs");
    expect(pluralRole("HOD")).toBe("HODs");
    expect(pluralRole("PEON")).toBe("PEONS");
    expect(pluralRole("Teacher, Primary")).toBe("Teachers, Primary");
    expect(pluralRole("Teacher on probation")).toBe("Teachers on probation");
    expect(pluralRole("Teacher in charge")).toBe("Teachers in charge");
    expect(pluralRole("Teacher in charge of Exams")).toBe("Teachers in charge of Exams");
    expect(pluralRole("Exam in charge")).toBe("Exam in charges");
    expect(pluralRole("Class in charge (Senior)")).toBe("Class in charges (Senior)");
    expect(pluralRole("COMPUTER LAB IN CHARGE")).toBe("COMPUTER LAB IN CHARGES");
    expect(pluralRole("Vice Principal in charge")).toBe("Vice Principals in charge");
    expect(pluralRole("Hostel warden in charge")).toBe("Hostel wardens in charge");
    expect(pluralRole("Librarian in charge")).toBe("Librarians in charge");
    expect(pluralRole("PGT in charge")).toBe("PGTs in charge");
    expect(pluralRole("UDC")).toBe("UDCs");
    expect(pluralRole("AO (Accounts)")).toBe("AOs (Accounts)");
    expect(pluralRole("German teacher")).toBe("German teachers");
    expect(pluralRole("German")).toBe("Germans");
  });

  it("counts in words up to twelve", () => {
    expect(countWords(1)).toBe("one");
    expect(countWords(12)).toBe("twelve");
    expect(countWords(13)).toBe("13");
  });

  it("reads a role's key without case or spacing", () => {
    expect(roleKey("  Class   Teacher ")).toBe("class teacher");
  });
});
