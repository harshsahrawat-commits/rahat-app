import { describe, expect, it, vi } from "vitest";
import { CARD_WAITING } from "../cards";
import type { FoundSkill } from "../skills-read";
import type { ServerSupabase, StaffToolContext } from "./context";
import type { AnyRahatTool } from "./shape";
import { skillsTools, type SkillReads } from "./skills";

const ctx: StaffToolContext = { db: {} as ServerSupabase, schoolId: "school-dev", today: "2026-11-06", sections: async () => [], who: { admin: false, codes: [] } };

const found = (name: string, over: Partial<FoundSkill> = {}): FoundSkill => ({
  skillId: `skill-${name}`,
  versionId: `version-${name}`,
  n: 1,
  name,
  steps: "List who in 3-A was absent twice or more this week\nDraft a note to each of their families",
  scope: "personal",
  status: "active",
  origin: "asked",
  proposedByMe: true,
  ...over,
});

function reads(skills: FoundSkill[] = [], me: string | null = "user-sharma"): SkillReads {
  return { me: vi.fn(async () => me), skills: vi.fn(async () => skills) };
}

const tool = (name: string, r: SkillReads = reads()): AnyRahatTool => skillsTools(ctx, r).find((t) => t.name === name)!;

const FRIDAY = {
  name: "Friday  absences",
  steps: ["1. List who in 3-A was absent twice or more this week", "Draft a note to each of their families, in the words used last time"],
  forWholeSchool: false,
};

describe("keep_as_skill", () => {
  it("proposes the skill as a card, its steps one a line without numbers, and keeps nothing", async () => {
    const r = reads();
    const done = await tool("keep_as_skill", r).run(FRIDAY, undefined);
    expect(done.card).toEqual({
      tool: "keep_as_skill",
      title: "Keep as a skill",
      cannotUndo: false,
      proposal: {
        name: "Friday absences",
        steps: "List who in 3-A was absent twice or more this week\nDraft a note to each of their families, in the words used last time",
        scope: "personal",
      },
    });
    expect(done.output).toEqual({ waiting: CARD_WAITING });
    expect(r.skills).toHaveBeenCalledWith(ctx, "user-sharma");
  });

  it("proposes a school's skill only when asked for one", async () => {
    const done = await tool("keep_as_skill").run({ ...FRIDAY, name: "PTM slips", forWholeSchool: true }, undefined);
    expect(done.card?.proposal).toMatchObject({ name: "PTM slips", scope: "school" });
  });

  it("says so, with no card, when the person already has a skill of that name, or the school does", async () => {
    const mine = await tool("keep_as_skill", reads([found("friday absences")])).run(FRIDAY, undefined);
    expect(mine.card).toBeUndefined();
    expect(mine.output).toEqual({ notProposed: 'The person already has a skill called "friday absences". Ask them for another name, or whether they want to change that skill.' });

    const school = await tool("keep_as_skill", reads([found("PTM slips", { scope: "school", status: "waiting" })])).run({ ...FRIDAY, name: "PTM slips", forWholeSchool: true }, undefined);
    expect(school.card).toBeUndefined();
    expect(school.output).toMatchObject({ notProposed: expect.stringContaining("The school already has") });

    // A school's skill of that name leaves the person free to keep their own, and a stopped one frees its name.
    expect((await tool("keep_as_skill", reads([found("Friday absences", { scope: "school" })])).run(FRIDAY, undefined)).card).toBeDefined();
    expect((await tool("keep_as_skill", reads([found("Friday absences", { status: "stopped" })])).run(FRIDAY, undefined)).card).toBeDefined();
  });

  it("proposes nothing when the steps are not ones Rahat can keep, or nobody is signed in", async () => {
    const empty = await tool("keep_as_skill").run({ ...FRIDAY, steps: ["1.", " "] }, undefined);
    expect(empty.card).toBeUndefined();
    expect(empty.line).toBe("Nothing to propose");
    const nobody = await tool("keep_as_skill", reads([], null)).run(FRIDAY, undefined);
    expect(nobody.card).toBeUndefined();
  });
});

describe("my_skills", () => {
  it("lists the skills in use and waiting, the person's own and the school's, with their steps", async () => {
    const done = await tool(
      "my_skills",
      reads([found("Friday absences", { n: 2 }), found("PTM slips", { scope: "school", status: "waiting" }), found("Old one", { status: "stopped" })]),
    ).run({}, undefined);
    expect(done.output).toEqual({
      skills: [
        { name: "Friday absences", whose: "theirs", status: "in use", version: 2, steps: ["List who in 3-A was absent twice or more this week", "Draft a note to each of their families"] },
        { name: "PTM slips", whose: "the school's", status: "waiting for the admin's approval", version: 1, steps: ["List who in 3-A was absent twice or more this week", "Draft a note to each of their families"] },
      ],
    });
    expect(done.line).toBe("2 skills");
  });

  it("says the person has none yet, and how to keep one", async () => {
    const done = await tool("my_skills").run({}, undefined);
    expect(done.output).toMatchObject({ skills: [] });
    expect(done.line).toBe("No skills");
  });
});
