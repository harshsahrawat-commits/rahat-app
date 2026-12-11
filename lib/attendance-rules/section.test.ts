// Tests a Section's children against its Class's attendance rules: standings, warnings given, who needs one.
import { describe, expect, it } from "vitest";
import { dayInIndia, sectionRules, warningsBelongTo, type RuleCountRow, type SectionRuleRow } from "./section";

// Monday 23 November 2026; Monday to Saturday are school days.
const TODAY = "2026-11-23";
const open = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay() !== 0;

const board: SectionRuleRow = { id: "r-board", set_by: "board", min_percent: 75, counted_until: "2026-12-05", close_days: 3, source: null };
const count = (student_id: string, present: number, absent: number, medical = 0): RuleCountRow => ({
  student_id,
  present,
  absent,
  approved_leave: 0,
  medical_leave: medical,
});
const children = [
  { studentId: "aarav", name: "Aarav Test" },
  { studentId: "diya", name: "Diya Test" },
  { studentId: "kabir", name: "Kabir Test" },
  { studentId: "meera", name: "Meera Test" },
];
// To come, today unmarked: 23 to 28 November and 30 November to 5 December, 12 school days.
const counts = new Map([
  [
    "r-board",
    [
      count("aarav", 60, 40), // 60%: 100 (72) - 75 (112) = -1200, 12 short: out of reach.
      count("diya", 76, 24), // 76%: 100 (88) - 75 (112) = 400, 4 more: met (close is 3 or fewer).
      count("kabir", 75, 23, 2), // 75 of 100, medical leave counted away: 100 (87) - 75 (112) = 300, 3 more: close.
      count("meera", 3, 1), // 4 marked: too early to say, though 100 (15) - 75 (16) = 300.
    ],
  ],
]);

const base = {
  className: "Class X",
  sessionStarts: "2026-04-01",
  sessionEnds: "2027-03-31",
  rules: [board],
  counts,
  children,
  open,
  markedToday: new Set<string>(),
  leaves: [],
  warnings: [],
  today: TODAY,
};

describe("sectionRules", () => {
  it("gives each child's standing, the ones needing care first, with the counts", () => {
    const [rule] = sectionRules(base);
    expect(rule).toMatchObject({ id: "r-board", setBy: "board", minPercent: 75, countedUntil: "2026-12-05", className: "Class X" });
    expect(rule!.children.map((c) => [c.name, c.standing.band, c.standing.canMiss, c.needsWarning])).toEqual([
      ["Aarav Test", "below", -12, true],
      ["Kabir Test", "close", 3, true],
      ["Meera Test", "early", 3, false],
      ["Diya Test", "met", 4, false],
    ]);
    expect(rule!.counts).toEqual({ below: 1, close: 1, early: 1, met: 1 });
    expect(rule!.children.find((c) => c.name === "Kabir Test")!.standing.medicalLeave).toBe(2);
  });

  it("asks for a warning once at each band: a family warned close is asked again once the child falls below", () => {
    const warned = sectionRules({
      ...base,
      warnings: [
        { rule_id: "r-board", student_id: "kabir", band: "close", sent_at: "2026-11-20T05:00:00Z" },
        { rule_id: "r-board", student_id: "aarav", band: "close", sent_at: "2026-11-10T05:00:00Z" },
        { rule_id: "r-other", student_id: "diya", band: "below", sent_at: "2026-11-10T05:00:00Z" },
      ],
    })[0]!;
    const of = (id: string) => warned.children.find((c) => c.studentId === id)!;
    expect([of("kabir").warned, of("kabir").needsWarning]).toEqual([{ band: "close", on: "2026-11-20" }, false]);
    expect([of("aarav").warned?.band, of("aarav").needsWarning]).toEqual(["close", true]);
    // Warned below: not asked again for this rule.
    const below = sectionRules({ ...base, warnings: [{ rule_id: "r-board", student_id: "aarav", band: "below", sent_at: "2026-11-21T05:00:00Z" }] })[0]!;
    expect(below.children.find((c) => c.studentId === "aarav")!.needsWarning).toBe(false);
  });

  it("takes a leave already told off what a child can still miss, not one taken back", () => {
    const [rule] = sectionRules({
      ...base,
      leaves: [
        { student_id: "diya", starts_on: "2026-11-25", ends_on: "2026-11-26", withdrawn_at: null },
        { student_id: "diya", starts_on: "2026-11-27", ends_on: "2026-11-27", withdrawn_at: "2026-11-22T05:00:00Z" },
      ],
    });
    const diya = rule!.children.find((c) => c.studentId === "diya")!;
    expect([diya.toldAhead, diya.standing.canMiss, diya.standing.band, diya.needsWarning]).toEqual([2, 2, "close", true]);
  });

  it("leaves today out of the days to come for a child marked today", () => {
    const [rule] = sectionRules({ ...base, markedToday: new Set(["diya"]) });
    expect(rule!.children.find((c) => c.studentId === "diya")!.standing.toCome).toBe(11);
  });

  it("counts a rule with no day of its own to the school year's last day, and a child with no days as too early", () => {
    const [rule] = sectionRules({ ...base, rules: [{ ...board, counted_until: null }], counts: new Map() });
    expect(rule!.countedUntil).toBe("2027-03-31");
    expect(rule!.children.every((c) => c.standing.band === "early" && !c.needsWarning)).toBe(true);
  });
});

describe("sectionRules once the rule's day has passed", () => {
  it("counts only the children of the Section who were placed in the Class on that day", () => {
    // The rule was counted up to Saturday 21 November; Meera joined the Class after it and has no count.
    const [rule] = sectionRules({ ...base, rules: [{ ...board, counted_until: "2026-11-21" }], counts: new Map([["r-board", [count("aarav", 60, 40), count("diya", 76, 24)]]]) });
    expect(rule!.children.map((c) => [c.studentId, c.standing.band, c.standing.final])).toEqual([
      ["aarav", "below", true],
      ["diya", "met", true],
    ]);
    expect(rule!.counts).toEqual({ below: 1, close: 0, early: 0, met: 1 });
  });
});

describe("dayInIndia", () => {
  it("gives the day in India of a time", () => {
    expect(dayInIndia("2026-11-20T19:00:00Z")).toBe("2026-11-21");
    expect(dayInIndia("2026-11-20T18:00:00Z")).toBe("2026-11-20");
  });
});

describe("which warnings still count after an attendance rule is saved again (audit F-050)", () => {
  // Class 10's Board rule, saved again and again this year; the newest save is in force.
  const save = (id: string, over: object, removed_at: string | null) => ({
    id,
    set_by: "board",
    min_percent: 75,
    counted_until: "2027-01-01",
    close_days: 5,
    removed_at,
    ...over,
  });
  const belong = (rows: ReturnType<typeof save>[]) =>
    Object.fromEntries([...warningsBelongTo(rows, (r) => r.set_by, "2027-03-31")].map(([id, to]) => [id, `${to.ruleId}${to.beforeChange ? ", before the change" : ""}`]));

  it("keeps the warnings of a save that only corrected where the rule comes from", () => {
    const rows = [save("typo", { source: "CBSE circular of 4 Agust 2025" }, "2026-12-10T05:00:00Z"), save("fixed", { source: "CBSE circular of 4 August 2025" }, null)];
    expect(belong(rows)).toEqual({ fixed: "fixed", typo: "fixed" });
  });

  it("files the warnings from before a new line, day or close days as given before the change", () => {
    for (const changed of [{ min_percent: 80 }, { counted_until: "2027-02-01" }, { close_days: 10 }]) {
      expect(belong([save("first", {}, "2026-12-10T05:00:00Z"), save("now", changed, null)])).toEqual({ now: "now", first: "now, before the change" });
    }
  });

  it("asks again after a line raised and put back: 75%, then 80%, then 75% again", () => {
    const rows = [save("75", {}, "2026-12-05T05:00:00Z"), save("80", { min_percent: 80 }, "2026-12-10T05:00:00Z"), save("75-again", {}, null)];
    expect(belong(rows)).toEqual({ "75": "75-again, before the change", "80": "75-again, before the change", "75-again": "75-again" });
  });

  it("takes a rule with no day of its own as counted to the school year's last day, so naming that day is no change", () => {
    expect(belong([save("no-day", { counted_until: null }, "2026-12-10T05:00:00Z"), save("year-end", { counted_until: "2027-03-31" }, null)])).toEqual({
      "no-day": "year-end",
      "year-end": "year-end",
    });
  });

  it("leaves the school's own rule out of the Board's, and a removed kind with no rule in force out altogether", () => {
    const rows = [save("board", {}, null), save("school-gone", { set_by: "school", min_percent: 85 }, "2026-11-01T05:00:00Z")];
    expect(belong(rows)).toEqual({ board: "board" });
  });
});
