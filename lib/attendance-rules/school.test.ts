// Tests the school's attendance rules for the principal and the admin: by Class, rule and Section, each child counted once, and the tile's words.
import { describe, expect, it } from "vitest";
import { placeKey, rulesTileWords, SCHOOL_RULE_WORDS, schoolRules, type SchoolCountRow, type SchoolRuleRow } from "./school";

// Monday 23 November 2026; Monday to Saturday are school days for every Class.
const TODAY = "2026-11-23";
const open = (_klass: string, day: string) => new Date(`${day}T00:00:00Z`).getUTCDay() !== 0;

const row = (id: string, klass: string, set_by: string, counted_until: string | null, min = 75): SchoolRuleRow => ({
  id,
  class_level_id: klass,
  set_by,
  min_percent: min,
  counted_until,
  close_days: 3,
  source: set_by === "board" ? "CBSE circular of 4 August 2025" : null,
});
const count = (student_id: string, section_id: string, present: number, absent: number): SchoolCountRow => ({
  student_id,
  section_id,
  present,
  absent,
  approved_leave: 0,
  medical_leave: 0,
});

const classes = [
  { id: "c12", name: "Class 12", sortOrder: 12, boardExam: true },
  { id: "c4", name: "Class 4", sortOrder: 4, boardExam: false },
  { id: "c10", name: "Class 10", sortOrder: 10, boardExam: true },
];
const sections = [
  { id: "s10b", classLevelId: "c10", label: "10-B" },
  { id: "s10a", classLevelId: "c10", label: "10-A" },
  { id: "s12a", classLevelId: "c12", label: "12-A" },
  { id: "s4a", classLevelId: "c4", label: "4-A" },
];
const names = new Map([
  ["aarav", "Aarav Test"],
  ["diya", "Diya Test"],
  ["kabir", "Kabir Test"],
  ["meera", "Meera Test"],
  ["riya", "Riya Test"],
]);
// To come, today unmarked: 23 to 28 November and 30 November to 5 December, 12 school days.
const base = {
  sessionStarts: "2026-04-01",
  sessionEnds: "2027-03-31",
  classes,
  sections,
  // Every Section of the school year, read or not.
  sectionsPerClass: new Map([
    ["c10", 2],
    ["c12", 1],
    ["c4", 1],
  ]),
  names,
  open,
  markedToday: new Set<string>(),
  // Riya moved from 10-B to 10-A after 5 December.
  placedToday: new Set([placeKey("aarav", "s10a"), placeKey("kabir", "s10a"), placeKey("diya", "s10b"), placeKey("meera", "s12a"), placeKey("riya", "s10a")]),
  leaves: [],
  warnings: [],
  today: TODAY,
};

describe("schoolRules", () => {
  const rules = [row("r10-board", "c10", "board", "2026-12-05"), row("r10-school", "c10", "school", "2026-12-05", 80), row("r12-board", "c12", "board", "2026-12-05")];
  const counts = new Map([
    [
      "r10-board",
      [
        count("aarav", "s10a", 60, 40), // 60%: below.
        count("kabir", "s10a", 75, 25), // 75%, can miss 0 of 12 more: close.
        count("diya", "s10b", 90, 10), // met.
      ],
    ],
    [
      "r10-school",
      [
        count("aarav", "s10a", 60, 40), // below 80% too.
        count("kabir", "s10a", 75, 25), // below 80%: Kabir's worst band is below.
        count("diya", "s10b", 90, 10), // met.
      ],
    ],
    ["r12-board", [count("meera", "s12a", 90, 10)]],
  ]);

  it("lists the Classes with a rule in the school's order, the Board's rule first, and each Section by its label", () => {
    const school = schoolRules({ ...base, rules: [...rules].reverse(), counts });
    expect(school.classes.map((k) => k.className)).toEqual(["Class 10", "Class 12"]);
    const ten = school.classes[0]!;
    expect(ten.boardExam).toBe(true);
    expect(ten.rules.map((r) => [r.id, r.setBy, r.className])).toEqual([
      ["r10-board", "board", "Class 10"],
      ["r10-school", "school", "Class 10"],
    ]);
    expect(ten.rules[0]!.source).toBe("CBSE circular of 4 August 2025");
    expect(ten.rules[0]!.sections.map((s) => s.label)).toEqual(["10-A", "10-B"]);
  });

  it("counts each Section's children by the one counting rule, and the rule's counts are the Sections' together", () => {
    const board = schoolRules({ ...base, rules, counts }).classes[0]!.rules[0]!;
    const a = board.sections[0]!;
    expect(a.children.map((c) => [c.name, c.standing.band, c.needsWarning])).toEqual([
      ["Aarav Test", "below", true],
      ["Kabir Test", "close", true],
    ]);
    expect(a.counts).toEqual({ below: 1, close: 1, early: 0, met: 0 });
    expect(board.sections[1]!.counts).toEqual({ below: 0, close: 0, early: 0, met: 1 });
    expect(board.counts).toEqual({ below: 1, close: 1, early: 0, met: 1 });
  });

  it("counts each child once for the Class and the school, at the worst band any rule gives them", () => {
    const school = schoolRules({ ...base, rules, counts });
    // Kabir is close under the Board's 75% and below the school's own 80%: below.
    expect(school.classes[0]!.counts).toEqual({ below: 2, close: 0, early: 0, met: 1 });
    expect(school.classes[1]!.counts).toEqual({ below: 0, close: 0, early: 0, met: 1 });
    expect(school.counts).toEqual({ below: 2, close: 0, early: 0, met: 2 });
  });

  it("leaves out a Section the person does not read, a Section with nobody counted, and a Class with no rule", () => {
    const school = schoolRules({ ...base, sections: sections.filter((s) => s.id !== "s10b"), rules, counts });
    expect(school.classes[0]!.rules[0]!.sections.map((s) => s.label)).toEqual(["10-A"]);
    expect([school.classes[0]!.sectionsRead, school.classes[0]!.sectionsThisYear]).toEqual([1, 2]);
    expect(school.classes.map((k) => k.className)).not.toContain("Class 4");
    const quiet = schoolRules({ ...base, rules: [row("r12-board", "c12", "board", "2026-12-05")], counts: new Map() });
    expect(quiet.classes[0]!.rules[0]!.sections).toEqual([]);
    expect(quiet.counts).toEqual({ below: 0, close: 0, early: 0, met: 0 });
  });

  it("counts a rule whose day has passed in the Section each child was in on that day, a child who moved since included", () => {
    // Riya was in 10-B on 5 December and is in 10-A today; the count puts her where the register had her.
    const passed = schoolRules({
      ...base,
      today: "2026-12-20",
      rules: [row("r10-board", "c10", "board", "2026-12-05")],
      counts: new Map([["r10-board", [count("riya", "s10b", 70, 30), count("aarav", "s10a", 80, 20)]]]),
    });
    const [a, b] = passed.classes[0]!.rules[0]!.sections;
    expect([a!.label, a!.children.map((c) => [c.name, c.standing.band, c.standing.final, c.hereToday])]).toEqual(["10-A", [["Aarav Test", "met", true, true]]]);
    // She is no longer in 10-B, so the letter, which counts a child where they are today, is not offered from there.
    expect([b!.label, b!.children.map((c) => [c.name, c.standing.band, c.hereToday])]).toEqual(["10-B", [["Riya Test", "below", false]]]);
  });

  it("marks every child of a rule still running as here today", () => {
    const children = schoolRules({ ...base, rules, counts }).classes.flatMap((k) => k.rules.flatMap((r) => r.sections.flatMap((s) => s.children)));
    expect(children.length).toBeGreaterThan(0);
    expect(children.every((c) => c.hereToday)).toBe(true);
  });

  it("still lists the rules of a Class none of whose Sections the person reads, with no child under them", () => {
    const school = schoolRules({ ...base, sections: [], rules, counts });
    expect(school.classes.map((k) => [k.className, k.rules.map((r) => r.sections.length)])).toEqual([
      ["Class 10", [0, 0]],
      ["Class 12", [0]],
    ]);
    // No Section read, which the Rahat bar tells apart from a Class with nobody counted yet, and from a Class with no Section.
    expect(school.classes.map((k) => [k.sectionsRead, k.sectionsThisYear])).toEqual([
      [0, 2],
      [0, 1],
    ]);
    const none = schoolRules({ ...base, sections: [], sectionsPerClass: new Map(), rules, counts });
    expect(none.classes.map((k) => [k.sectionsRead, k.sectionsThisYear])).toEqual([
      [0, 0],
      [0, 0],
    ]);
    expect(school.counts).toEqual({ below: 0, close: 0, early: 0, met: 0 });
  });

  it("leaves out a rule of a kind Rahat does not know, and a Class whose only rule is one", () => {
    const school = schoolRules({ ...base, rules: [row("r4-x", "c4", "district", null)], counts: new Map([["r4-x", [count("riya", "s4a", 50, 50)]]]) });
    expect(school.classes).toEqual([]);
  });

  it("takes a rule with no day of its own to the school year's last day", () => {
    const school = schoolRules({ ...base, rules: [row("r4", "c4", "school", null)], counts: new Map([["r4", [count("riya", "s4a", 90, 10)]]]) });
    expect(school.classes[0]!.rules[0]!.countedUntil).toBe("2027-03-31");
  });
});

describe("rulesTileWords", () => {
  const counts = (below: number, close: number, met: number, early: number) => ({ below, close, met, early });

  it("says how many children are below large, how many are close, and each Class with either", () => {
    expect(
      rulesTileWords({
        counts: counts(4, 9, 60, 0),
        classes: [
          { name: "Class 10", counts: counts(3, 5, 30, 0) },
          { name: "Class 11", counts: counts(0, 0, 10, 0) },
          { name: "Class 12", counts: counts(1, 4, 20, 0) },
        ],
      }),
    ).toEqual({
      label: "Attendance rules",
      count: "4 below",
      line: "9 close to the line",
      details: ["Class 10: 3 below, 5 close", "Class 12: 1 below, 4 close"],
      failed: false,
    });
  });

  it("puts the close children first when nobody is below", () => {
    const t = rulesTileWords({ counts: counts(0, 1, 20, 0), classes: [{ name: "Class 10", counts: counts(0, 1, 20, 0) }] });
    expect([t.count, t.line, t.details]).toEqual([null, "1 close to the line", ["Class 10: 1 close"]]);
    expect(rulesTileWords({ counts: counts(2, 0, 20, 0), classes: [{ name: "Class 10", counts: counts(2, 0, 20, 0) }] }).line).toBe("None close to the line");
  });

  it("never says every child meets a rule while some have too few days marked to say", () => {
    expect(rulesTileWords({ counts: counts(0, 0, 20, 3), classes: [] }).line).toBe("No child is below the line or close to it so far.");
    expect(rulesTileWords({ counts: counts(0, 0, 0, 3), classes: [] }).line).toBe("Too few days are marked to say yet.");
    expect(rulesTileWords({ counts: counts(0, 0, 0, 0), classes: [] }).line).toBe("No child is counted under them yet.");
  });

  it("says a count that failed, with no number", () => {
    expect(rulesTileWords({ failed: true })).toEqual({
      label: "Attendance rules",
      count: null,
      line: "Couldn't count the children under the attendance rules. Reload the page to try again.",
      details: [],
      failed: true,
    });
  });
});

describe("the tag beside a child's name on the term's attendance page", () => {
  it("gives the year's figure with one decimal: Aarav at 74.6% reads Below, 74.6% this school year", () => {
    expect(SCHOOL_RULE_WORDS.termPage.tag("Below", 74.6)).toBe("Below, 74.6% this school year");
    expect(SCHOOL_RULE_WORDS.termPage.tag("Close", 75)).toBe("Close, 75.0% this school year");
  });
});
