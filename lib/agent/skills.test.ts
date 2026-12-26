import { describe, expect, it } from "vitest";
import { keptSteps, namedSkill, numberedSteps, sameSkillName, SKILL_MAX_STEPS, skillName, skillsNote, stepList, toolWordIn, type ShelfSkill } from "./skills";

const skill = (name: string, over: Partial<ShelfSkill> = {}): ShelfSkill => ({
  skillId: `skill-${name}`,
  versionId: `version-${name}`,
  n: 1,
  name,
  steps: "List who in 3-A was absent twice or more this week\nDraft a note to each of their families",
  scope: "personal",
  ...over,
});

describe("a skill's steps", () => {
  it("are kept one a line, without the numbers or bullets a person types, in single spaces", () => {
    expect(stepList("1. List who was absent\n2)  Draft   a note\n\n- Put it in Waiting for you\n• Tell me\n")).toEqual([
      "List who was absent",
      "Draft a note",
      "Put it in Waiting for you",
      "Tell me",
    ]);
    expect(keptSteps(" 1. List who was absent \r\n 2. Draft a note ")).toBe("List who was absent\nDraft a note");
    expect(numberedSteps("List who was absent\nDraft a note")).toEqual(["1. List who was absent", "2. Draft a note"]);
  });

  it("are refused when there are none, more than twelve, or one is too long", () => {
    expect(keptSteps("  \n 1. \n")).toBeNull();
    expect(keptSteps(Array.from({ length: SKILL_MAX_STEPS + 1 }, (_, i) => `Step ${i}`).join("\n"))).toBeNull();
    expect(keptSteps(Array.from({ length: SKILL_MAX_STEPS }, (_, i) => `Step ${i}`).join("\n"))).not.toBeNull();
    expect(keptSteps("x".repeat(301))).toBeNull();
    // A year in a step is words, not a number to take off.
    expect(keptSteps("2026 timetable for 3-A")).toBe("2026 timetable for 3-A");
  });

  it("keep the time a step starts with whole, also when the kept steps are read again: \"8.30 am\" is not step 8", () => {
    const kept = keptSteps("1. 8.30 am: ring the first bell\n2) 9.15 am: take attendance\n8.45 am: open the gate");
    expect(kept).toBe("8.30 am: ring the first bell\n9.15 am: take attendance\n8.45 am: open the gate");
    expect(keptSteps(kept!)).toBe(kept);
    expect(numberedSteps(kept!)[0]).toBe("1. 8.30 am: ring the first bell");
    // A number typed right against its words is still only a number.
    expect(stepList("1.Ring the driver\n2)Tell the front desk")).toEqual(["Ring the driver", "Tell the front desk"]);
  });

  it("find a tool's name a model copied in, and nothing in a person's own words", () => {
    expect(toolWordIn("Check the Section's register for the day with section_attendance if needed")).toBe("section_attendance");
    expect(toolWordIn("Read 8-A\nPropose it with mark_register")).toBe("mark_register");
    expect(toolWordIn("List who in 3-A was absent twice or more this week\nDraft a note to each of their families")).toBeNull();
    expect(toolWordIn("Check 8-A's register for 5 November 2026, on the PTM slips' day-to-day page")).toBeNull();
  });

  it("keeps a name in single spaces, and compares names without case or punctuation", () => {
    expect(skillName("  Friday   absences ")).toBe("Friday absences");
    expect(sameSkillName("Friday absences", "friday-ABSENCES")).toBe(true);
    expect(sameSkillName("Friday absences", "Monday absences")).toBe(false);
  });
});

describe("the skill a question names", () => {
  const shelf = [skill("Friday absences"), skill("PTM slips", { scope: "school" }), skill("absences")];

  it("is one whose whole name is in the question as words, whatever its case", () => {
    expect(namedSkill("Friday absences", shelf)?.name).toBe("Friday absences");
    expect(namedSkill("do my FRIDAY ABSENCES for 3-A, please", shelf)?.name).toBe("Friday absences");
    expect(namedSkill("PTM slips", shelf)?.scope).toBe("school");
    // Part of a word is not the name.
    expect(namedSkill("Show me the PTM slipsheet", shelf)).toBeNull();
    expect(namedSkill("Who is absent today?", shelf)).toBeNull();
  });

  it("is the longest name when several match, and the person's own before the school's", () => {
    expect(namedSkill("friday absences", shelf)?.name).toBe("Friday absences");
    expect(namedSkill("absences this week", shelf)?.name).toBe("absences");
    const both = [skill("PTM slips", { scope: "school", skillId: "school" }), skill("PTM slips", { skillId: "mine" })];
    expect(namedSkill("PTM slips", both)?.skillId).toBe("mine");
    expect(namedSkill("PTM slips", [...both].reverse())?.skillId).toBe("mine");
  });

  it("works for names in another script", () => {
    expect(namedSkill("शुक्रवार की अनुपस्थिति करो", [skill("शुक्रवार की अनुपस्थिति")])?.name).toBe("शुक्रवार की अनुपस्थिति");
  });
});

describe("what Rahat is told about the person's skills", () => {
  it("names the skills the person can say, and the school's as the school's", () => {
    expect(skillsNote([skill("Friday absences"), skill("PTM slips", { scope: "school" })], null)).toBe(
      'The person\'s skills, which they use by saying a skill\'s name: "Friday absences"; "PTM slips" (the school\'s). When they seem to ask for one without its name, tell them its name.',
    );
  });

  it("gives the steps of the skill the chat uses, numbered, with its version", () => {
    const using = skill("Friday absences", { n: 2 });
    const note = skillsNote([using], using)!;
    expect(note).toContain('This chat uses the skill "Friday absences" (version 2).');
    expect(note).toContain("every change is still a card for them to approve");
    expect(note.endsWith("Its steps:\n1. List who in 3-A was absent twice or more this week\n2. Draft a note to each of their families")).toBe(true);
  });

  it("says nothing when the person has no skills", () => {
    expect(skillsNote([], null)).toBeNull();
  });
});
