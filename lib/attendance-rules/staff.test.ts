// Tests what the school side says about a child and an attendance rule: the child's line, the Class teacher's items, the letter Rahat drafts.
import { describe, expect, it } from "vitest";
import { standingOf, type Standing } from "./count";
import type { ChildUnderRule, SectionRule } from "./section";
import { attendanceRuleItems, draftLetter, familyWarnedLine, letterHref, STAFF_RULE_WORDS } from "./staff";

const TODAY = "2026-11-23";

const standing = (over: Partial<Standing>): Standing => ({
  band: "met",
  marked: 100,
  present: 80,
  absent: 20,
  approvedLeave: 0,
  medicalLeave: 0,
  percent: 80,
  meets: true,
  final: false,
  toCome: 12,
  canMiss: 8,
  ...over,
});

const child = (over: Partial<ChildUnderRule> & { standing: Standing }): ChildUnderRule => ({
  studentId: "aarav",
  name: "Aarav Sharma",
  toldAhead: 0,
  warned: null,
  warnedBeforeChange: null,
  needsWarning: false,
  ...over,
});

const rule = (children: ChildUnderRule[]): SectionRule => ({
  id: "r-board",
  setBy: "board",
  minPercent: 75,
  countedUntil: "2026-12-05",
  closeDays: 3,
  source: null,
  className: "Class X",
  children,
  counts: { below: 0, close: 0, early: 0, met: 0 },
});

describe("STAFF_RULE_WORDS.child", () => {
  const line = STAFF_RULE_WORDS.child;
  it("Aarav, present on 373 of 500 marked days, reads 74.6% on the Class teacher's page, below the line", () => {
    const aarav = standingOf({ present: 373, absent: 127, approvedLeave: 0, medicalLeave: 0 }, { minPercent: 75, countedUntil: "2026-12-05", closeDays: 3 }, TODAY, 20);
    expect(aarav.band).toBe("below");
    expect(line(aarav)).toBe("74.6%, can still reach it by missing no more than 3 of 20 school days left");
  });

  it("the figure beside a name on the shortage page keeps one decimal, and reads 0.0% with no day marked", () => {
    expect(STAFF_RULE_WORDS.figure(74.6)).toBe("74.6%");
    expect(STAFF_RULE_WORDS.figure(60)).toBe("60.0%");
    expect(STAFF_RULE_WORDS.figure(null)).toBe("0.0%");
  });

  it("a child at 74.96% reads 74.9% there, never 75.0%", () => {
    const close = standingOf({ present: 1874, absent: 626, approvedLeave: 0, medicalLeave: 0 }, { minPercent: 75, countedUntil: "2026-12-05", closeDays: 3 }, TODAY, 20);
    expect(line(close).startsWith("74.9%, ")).toBe(true);
  });

  it("says what each child can still miss, or that they can no longer reach the line", () => {
    expect(line(standing({ band: "met", percent: 80, canMiss: 8 }))).toBe("80.0%, can miss 8 more school days");
    expect(line(standing({ band: "close", percent: 76, canMiss: 1 }))).toBe("76.0%, can miss 1 more school day");
    expect(line(standing({ band: "close", percent: 75, canMiss: 0 }))).toBe("75.0%, can miss no more school days");
    // A leave already told can take more days than a child who meets the line has to spare.
    expect(line(standing({ band: "close", percent: 75, canMiss: -1 }))).toBe("75.0%, can no longer meet it");
    expect(line(standing({ band: "below", percent: 74, canMiss: 2, toCome: 12, meets: false }))).toBe(
      "74.0%, can still reach it by missing no more than 2 of 12 school days left",
    );
    expect(line(standing({ band: "below", percent: 74, canMiss: 0, toCome: 1, meets: false }))).toBe("74.0%, can still reach it by being in school on the 1 school day left");
    expect(line(standing({ band: "below", percent: 83, canMiss: 0, toCome: 34, meets: false }))).toBe("83.0%, can still reach it by being in school on all 34 school days left");
    expect(line(standing({ band: "below", percent: 60, canMiss: -12, meets: false }))).toBe("60.0%, can no longer reach it");
    // Meeting the line with no school day left before the rule's day, or none besides a leave already told.
    expect(line(standing({ band: "met", percent: 95, canMiss: 0, toCome: 0 }))).toBe("95.0%, meets it with no school days left");
    expect(line(standing({ band: "met", percent: 95, canMiss: 0, toCome: 2 }), 2)).toBe(
      "95.0%, meets it with no other school days left, after 2 school days of leave already told",
    );
  });

  it("names the days left besides a leave already told, and says what the child can miss after it", () => {
    // 12 to come, 3 of them on a leave already told.
    expect(line(standing({ band: "below", percent: 74, canMiss: 2, toCome: 12, meets: false }), 3)).toBe(
      "74.0%, can still reach it by missing no more than 2 of 9 other school days left, besides 3 school days of leave already told",
    );
    expect(line(standing({ band: "below", percent: 83, canMiss: 0, toCome: 34, meets: false }), 3)).toBe(
      "83.0%, can still reach it by being in school on all 31 other school days left, besides 3 school days of leave already told",
    );
    expect(line(standing({ band: "close", percent: 78, canMiss: 1 }), 2)).toBe("78.0%, can miss 1 more school day, after 2 school days of leave already told");
    expect(line(standing({ band: "close", percent: 76, canMiss: -1 }), 4)).toBe("76.0%, can no longer meet it, after 4 school days of leave already told");
  });

  it("says too early to say with the days marked, and the final figure once the rule's day has passed", () => {
    expect(line(standing({ band: "early", marked: 0, percent: null, canMiss: 12 }))).toBe("No days marked yet");
    expect(line(standing({ band: "early", marked: 4, percent: 75, canMiss: 3 }))).toBe("75.0% so far, 4 of 10 days marked");
    expect(line(standing({ band: "met", final: true, percent: 81, canMiss: null, toCome: 0 }))).toBe("81.0%, met");
    expect(line(standing({ band: "below", final: true, percent: 70, canMiss: null, toCome: 0, meets: false }))).toBe("70.0%, under the line");
    // No day marked at all: still no verdict after the rule's day, never "0.0%, met".
    expect(line(standing({ band: "early", final: true, marked: 0, present: 0, percent: null, canMiss: null, toCome: 0, meets: false }))).toBe("No days marked yet");
  });
});

describe("STAFF_RULE_WORDS.writeLabel", () => {
  it("names the rule, so a child under two rules has two letter links a screen reader tells apart (#997)", () => {
    expect(STAFF_RULE_WORDS.writeLabel("Aarav Sharma", "board")).toBe("Write to the family of Aarav Sharma about the Board's rule");
    expect(STAFF_RULE_WORDS.writeLabel("Aarav Sharma", "school")).toBe("Write to the family of Aarav Sharma about the school's own rule");
    // It starts with the button's own words, for a person who clicks by voice.
    expect(STAFF_RULE_WORDS.writeLabel("Aarav Sharma", "board").startsWith(STAFF_RULE_WORDS.write)).toBe(true);
  });
});

describe("attendanceRuleItems", () => {
  it("gives one item for each child who needs a warning, by the child's first name and the rule, and none for the rest", () => {
    const items = attendanceRuleItems(
      "dev-school",
      "10-A",
      [
        rule([
          child({ studentId: "aarav", name: "Aarav Sharma", standing: standing({ band: "below", percent: 60, canMiss: -12, meets: false }), needsWarning: true }),
          child({ studentId: "kabir", name: "Kabir Rao", standing: standing({ band: "close", percent: 75, canMiss: 3 }), needsWarning: true }),
          // Close, but the family was already warned at this band.
          child({ studentId: "diya", name: "Diya Iyer", standing: standing({ band: "close", canMiss: 2 }), warned: { band: "close", on: "2026-11-20" } }),
          child({ studentId: "meera", name: "Meera Das", standing: standing({ band: "met" }) }),
        ]),
      ],
      TODAY,
    );
    expect(items.map((i) => i.key)).toEqual(["attendance-rule:r-board:aarav:below", "attendance-rule:r-board:kabir:close"]);
    expect(items[0]).toMatchObject({
      what: "Aarav Sharma is under the Board's 75%",
      detail: "10-A: 60.0%, can no longer reach it, up to 5 December 2026. The family has not been warned yet.",
      href: "/dev-school/students/aarav/attendance-letter?rule=r-board",
      action: "Write to the family",
      arrivedOn: TODAY,
      dueOn: null,
      urgent: false,
    });
    expect(items[1]!.what).toBe("Kabir Rao is close to the Board's 75%");
  });

  it("says a child who meets the line today can no longer meet it when a leave already told takes more days than they have to spare", () => {
    const told = child({ name: "Kabir Rao", toldAhead: 3, standing: standing({ band: "close", percent: 83, canMiss: -1 }), needsWarning: true });
    const [item] = attendanceRuleItems("dev-school", "10-A", [rule([told])], TODAY);
    expect(item).toMatchObject({
      key: "attendance-rule:r-board:aarav:close",
      what: "Kabir Rao can no longer meet the Board's 75%",
      detail: "10-A: 83.0%, can no longer meet it, after 3 school days of leave already told, up to 5 December 2026. The family has not been warned yet.",
    });
  });

  it("names the school's own rule as the school's", () => {
    const own = { ...rule([child({ standing: standing({ band: "close", canMiss: 1 }), needsWarning: true })]), id: "r-own", setBy: "school" as const, minPercent: 85 };
    expect(attendanceRuleItems("dev-school", "4-A", [own], TODAY)[0]!.what).toBe("Aarav Sharma is close to the school's own 85%");
  });

  it("says when the family was warned before the rule changed, in the item that asks the Class teacher again (audit F-050)", () => {
    const kabir = child({
      studentId: "kabir",
      name: "Kabir Rao",
      standing: standing({ band: "below", percent: 74.6, canMiss: -2, meets: false }),
      warnedBeforeChange: { band: "below", on: "2026-12-01" },
      needsWarning: true,
    });
    const [item] = attendanceRuleItems("dev-school", "10-A", [rule([kabir])], TODAY);
    expect(item!.detail).toBe("10-A: 74.6%, can no longer reach it, up to 5 December 2026. The family was warned on 1 December 2026, before the rule changed.");
  });

  it("says when the family was warned that the child was close, in the item that asks again now the child is below", () => {
    // Kabir's family was told on 1 December that he was close to 75%; he has since gone under it.
    const kabir = child({
      studentId: "kabir",
      name: "Kabir Rao",
      standing: standing({ band: "below", percent: 74.6, canMiss: -2, meets: false }),
      warned: { band: "close", on: "2026-12-01" },
      needsWarning: true,
    });
    const [item] = attendanceRuleItems("dev-school", "10-A", [rule([kabir])], TODAY);
    expect(item!.detail).toBe("10-A: 74.6%, can no longer reach it, up to 5 December 2026. The family was warned on 1 December 2026 that the child was close to the line.");
  });

  it("writes the letter's address from the school, the child and the rule", () => {
    expect(letterHref("dev-school", "s-1", "r-1")).toBe("/dev-school/students/s-1/attendance-letter?rule=r-1");
  });
});

describe("draftLetter", () => {
  const signOff = ["Priya Menon", "Class teacher, 10-A"];
  const draft = (c: ChildUnderRule, over: { boardExam?: boolean; today?: string } = {}) =>
    draftLetter({ child: c, rule: rule([]), boardExam: over.boardExam ?? true, today: over.today ?? TODAY, signOff });

  it("Aarav's letter says 74.6% for 373 of 500 days", () => {
    const aarav = standingOf({ present: 373, absent: 127, approvedLeave: 0, medicalLeave: 0 }, { minPercent: 75, countedUntil: "2026-12-05", closeDays: 3 }, TODAY, 20);
    expect(draft(child({ standing: aarav })).body).toContain("Aarav's attendance this school year is 74.6%: in school on 373 of the 500 days");
  });

  it("drafts a letter for a close child: the figure, the rule, what the child can still miss and the ask, by first name", () => {
    const letter = draft(child({ standing: standing({ band: "close", percent: 75, present: 75, marked: 100, canMiss: 3 }) }));
    expect(letter.title).toBe("Aarav's attendance");
    expect(letter.body).toBe(
      [
        "Dear parent,",
        "Aarav's attendance this school year is 75.0%: in school on 75 of the 100 days the register was taken, up to 23 November 2026.",
        "The Board's rule for Class X asks for at least 75% attendance, counted up to 5 December 2026. A child under it may not be allowed to sit the Board exams.",
        "Aarav can miss only 3 more school days up to then and still meet it.",
        "Please make sure Aarav comes to school on every school day, and tell us through Rahat if Aarav has to be away.",
        "Priya Menon\nClass teacher, 10-A",
      ].join("\n\n"),
    );
    expect(letter.body).not.toMatch(/\b(he|she|his|her|him)\b/i);
  });

  it("says no more days for a close child with none to spare, and leaves out the Board exam line for a rule that is not the Board's line for a Board Class", () => {
    const body = draft(child({ standing: standing({ band: "close", canMiss: 0 }) }), { boardExam: false }).body;
    expect(body).toContain("Aarav can miss no more school days up to then and still meet it.");
    expect(body).not.toContain("Board exams");
  });

  it("tells the family of a child below how many of the days left bring the child back, or that the line is out of reach", () => {
    const reach = draft(child({ standing: standing({ band: "below", meets: false, percent: 74, canMiss: 2, toCome: 12 }) })).body;
    expect(reach).toContain("Aarav is under it now. Being in school on all but 2 of the 12 school days left up to then brings Aarav back to it.");
    const every = draft(child({ standing: standing({ band: "below", meets: false, percent: 74, canMiss: 0, toCome: 12 }) })).body;
    expect(every).toContain("Being in school on every one of the 12 school days left up to then brings Aarav back to it.");
    const last = draft(child({ standing: standing({ band: "below", meets: false, percent: 74, canMiss: 0, toCome: 1 }) })).body;
    expect(last).toContain("Being in school on the 1 school day left up to then brings Aarav back to it.");
    const gone = draft(child({ standing: standing({ band: "below", meets: false, percent: 60, canMiss: -12 }) })).body;
    expect(gone).toContain("Aarav is under it now and can no longer reach it by 5 December 2026. Please speak to me about it.");
  });

  it("names the other school days left for a child below with a leave already told", () => {
    const body = draft(child({ toldAhead: 3, standing: standing({ band: "below", meets: false, percent: 83, canMiss: 0, toCome: 34 }) })).body;
    expect(body).toContain(
      "Aarav is under it now. Being in school on every one of the 31 other school days left up to then brings Aarav back to it. This counts the 3 school days of leave already told.",
    );
    const some = draft(child({ toldAhead: 2, standing: standing({ band: "below", meets: false, percent: 74, canMiss: 1, toCome: 12 }) })).body;
    expect(some).toContain("Being in school on all but 1 of the 10 other school days left up to then brings Aarav back to it.");
  });

  it("tells the family of a child who meets the line today that a leave already told puts it out of reach", () => {
    const body = draft(child({ toldAhead: 3, standing: standing({ band: "close", percent: 83, canMiss: -1 }) })).body;
    expect(body).toContain(
      "Aarav meets it today, but can no longer meet it by 5 December 2026, even in school on every other day left. Please speak to me about it. This counts the 3 school days of leave already told.",
    );
  });

  it("counts the leave already told and lists the medical leave apart", () => {
    const body = draft(child({ toldAhead: 2, standing: standing({ band: "close", canMiss: 1, medicalLeave: 3 }) })).body;
    expect(body).toContain(
      "Aarav can miss only 1 more school day up to then and still meet it. This counts the 2 school days of leave already told. Of the days away, 3 were medical leave.",
    );
    expect(draft(child({ standing: standing({ band: "close", canMiss: 1, medicalLeave: 1 }) })).body).toContain("Of the days away, 1 was medical leave.");
  });

  it("gives the figure up to the rule's day once it has passed, and leaves out an empty sign-off", () => {
    const after = draftLetter({
      child: child({ standing: standing({ band: "below", final: true, meets: false, canMiss: null, toCome: 0 }) }),
      rule: rule([]),
      boardExam: true,
      today: "2026-12-10",
      signOff: [],
    }).body;
    expect(after).toContain("up to 5 December 2026.");
    // The day has passed: the figure is the one on that day, never "can no longer reach it by" a day gone by (#996).
    expect(after).toContain("Aarav was under it on 5 December 2026, the day it is counted up to. Please speak to me about it.");
    expect(after).not.toContain("can no longer reach");
    expect(after.endsWith("has to be away.")).toBe(true);
  });
});

describe("the line under a child that says when the family was warned", () => {
  const met = standing({ band: "below", meets: false });
  it("says when the family was warned under the rule as it stands", () => {
    expect(familyWarnedLine(child({ standing: met, warned: { band: "below", on: "2026-12-01" } }))).toBe("Family warned on 1 December 2026, below the line");
  });
  it("says a warning given before the rule last changed is from before the change (audit F-050)", () => {
    expect(familyWarnedLine(child({ standing: met, warnedBeforeChange: { band: "below", on: "2026-12-01" } }))).toBe(
      "Family warned on 1 December 2026, before the rule changed",
    );
  });
  it("says nothing when the family was never warned", () => {
    expect(familyWarnedLine(child({ standing: met }))).toBeNull();
  });
});
