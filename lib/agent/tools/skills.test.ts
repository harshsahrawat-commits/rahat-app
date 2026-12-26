import { describe, expect, it, vi } from "vitest";
import { CARD_WAITING } from "../cards";
import type { SkillOffer } from "../skill-offers";
import { SKILL_TOOL_NAMES } from "../skills";
import type { FoundSkill } from "../skills-read";
import type { ServerSupabase, StaffToolContext } from "./context";
import type { AnyRahatTool } from "./shape";
import { skillsTools, type SkillReads } from "./skills";

const ctx: StaffToolContext = { db: {} as ServerSupabase, userId: "user-sharma", schoolId: "school-dev", slug: "dev-school", today: "2026-11-06", sections: async () => [], who: { admin: false, codes: [] } };

const NAMES = ["Friday absences", "PTM slips", "friday absences", "Old one"];
/** A skill's id, as the database gives one: a uuid, one a name. */
const idOf = (name: string) => `00000000-0000-4000-8000-${String(NAMES.indexOf(name) + 1).padStart(12, "0")}`;

const found = (name: string, over: Partial<FoundSkill> = {}): FoundSkill => ({
  skillId: idOf(name),
  versionId: `version-${name}`,
  n: 1,
  name,
  steps: "List who in 3-A was absent twice or more this week\nDraft a note to each of their families",
  scope: "personal",
  status: "active",
  origin: "asked",
  proposedByMe: true,
  proposedBy: "user-sharma",
  ruleOut: false,
  ...over,
});

const VERSIONS = [
  { n: 1, steps: "List who in 3-A was absent this week", writtenAt: "2026-10-23T09:00:00Z" },
  { n: 2, steps: "List who in 3-A was absent twice or more this week\nDraft a note to each of their families", writtenAt: "2026-10-30T09:00:00Z" },
];

function reads(skills: FoundSkill[] = [], me: string | null = "user-sharma", offers: SkillOffer[] = []): SkillReads {
  return {
    me: vi.fn(async () => me),
    skills: vi.fn(async () => skills),
    versions: vi.fn(async () => VERSIONS),
    staffName: vi.fn(async () => "Mrs Sunita Sharma"),
    offers: vi.fn(async () => offers),
  };
}

const tool = (name: string, r: SkillReads = reads(), c: StaffToolContext = ctx): AnyRahatTool => skillsTools(c, r).find((t) => t.name === name)!;
const ADMIN: StaffToolContext = { ...ctx, who: { admin: true, codes: [] } };

const FRIDAY = {
  name: "Friday  absences",
  steps: ["1. List who in 3-A was absent twice or more this week", "Draft a note to each of their families, in the words used last time"],
  forWholeSchool: false,
  offer: null,
};

/** The habits engine's open offer of Mrs Sharma's Friday job. */
const FRIDAY_OFFER: SkillOffer = { key: "draft_notice+section_attendance|5", tools: ["draft_notice", "section_attendance"], weekday: 5, days: 3, outOf: 4 };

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

  it("names the habits engine's offer on the card, with its evidence from the database, only while it is open", async () => {
    const r = reads([], "user-sharma", [FRIDAY_OFFER]);
    const done = await tool("keep_as_skill", r).run({ ...FRIDAY, offer: FRIDAY_OFFER.key }, undefined);
    expect(done.card?.proposal).toEqual({
      name: "Friday absences",
      steps: "List who in 3-A was absent twice or more this week\nDraft a note to each of their families, in the words used last time",
      scope: "personal",
      offer: { key: "draft_notice+section_attendance|5", weekday: 5, days: 3, outOf: 4 },
    });
    expect(done.line).toBe("Card waiting: keep as a skill, as offered");
    expect(r.offers).toHaveBeenCalledWith(ctx);
    // An offer the person does not have open (answered, offered already, or made up) is left off: the card is a plain keep.
    const unknown = await tool("keep_as_skill", r).run({ ...FRIDAY, offer: "draft_notice|1" }, undefined);
    expect(unknown.card?.proposal).not.toHaveProperty("offer");
    expect(unknown.line).toBe("Card waiting: keep as a skill");
    // Asked for, with no offer: the open offers are not read at all.
    const asked = reads([], "user-sharma", [FRIDAY_OFFER]);
    await tool("keep_as_skill", asked).run(FRIDAY, undefined);
    expect(asked.offers).not.toHaveBeenCalled();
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

  it("sends back steps that name a tool, which the person would read on the card (the browser check of 5 November 2026)", async () => {
    const steps = ["Check the Section's register for the day with section_attendance if needed", "Propose marks for each child the teacher names"];
    const done = await tool("keep_as_skill", reads([])).run({ ...FRIDAY, steps }, undefined);
    expect(done.card).toBeUndefined();
    expect(done.line).toBe("Steps not in plain words");
    expect(done.output).toEqual({ notProposed: expect.stringContaining('"section_attendance" is a tool\'s name') });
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

  it("tells the admin that nobody uses a skill while its rule is taken out of School rules", async () => {
    const done = await tool("my_skills", reads([found("PTM slips", { scope: "school", ruleOut: true })]), ADMIN).run({}, undefined);
    expect(done.output).toMatchObject({ skills: [{ name: "PTM slips", whose: "the school's", status: "not in use for now: its rule is taken out of School rules" }] });
  });

  it("says the person has none yet, and how to keep one", async () => {
    const done = await tool("my_skills").run({}, undefined);
    expect(done.output).toMatchObject({ skills: [] });
    expect(done.line).toBe("No skills");
  });
});

describe("skill_versions", () => {
  it("lists every version of the skill named, with its steps and day, and the one in use", async () => {
    const r = reads([found("Friday absences", { n: 2 })]);
    const done = await tool("skill_versions", r).run({ skill: "friday absences", whose: null }, undefined);
    expect(done.output).toEqual({
      skill: "Friday absences",
      inUse: 2,
      versions: [
        { version: 1, written: "2026-10-23", steps: ["List who in 3-A was absent this week"] },
        { version: 2, written: "2026-10-30", steps: ["List who in 3-A was absent twice or more this week", "Draft a note to each of their families"] },
      ],
    });
    expect(r.versions).toHaveBeenCalledWith(ctx, idOf("Friday absences"));
  });

  it("names the skills there are when none has that name", async () => {
    const done = await tool("skill_versions", reads([found("Friday absences")])).run({ skill: "Monday register", whose: null }, undefined);
    expect(done.output).toEqual({ notFound: 'No skill called "Monday register".', skills: ["Friday absences"] });
  });
});

describe("change_skill", () => {
  it("proposes the new steps as a card on the version in use, the person's own first", async () => {
    const r = reads([found("Friday absences", { scope: "school", skillId: "00000000-0000-4000-8000-000000000099" }), found("Friday absences", { n: 2 })]);
    const done = await tool("change_skill", r).run({ skill: "Friday absences", whose: null, steps: ["List who in 3-A was absent", "2. Draft the notes"] }, undefined);
    expect(done.card).toEqual({
      tool: "change_skill",
      title: "Change a skill's steps",
      cannotUndo: false,
      proposal: { skillId: idOf("Friday absences"), name: "Friday absences", steps: "List who in 3-A was absent\nDraft the notes", fromVersion: 2 },
    });
  });

  it("sends back new steps that name a tool", async () => {
    const done = await tool("change_skill", reads([found("Friday absences")])).run({ skill: "Friday absences", whose: null, steps: ["Read 4-A with section_attendance", "Draft the notes"] }, undefined);
    expect(done.card).toBeUndefined();
    expect(done.line).toBe("Steps not in plain words");
  });

  it("tells someone who is not the admin that the school's skills are the admin's, and lets the admin propose", async () => {
    const school = [found("PTM slips", { scope: "school" })];
    const teacher = await tool("change_skill", reads(school)).run({ skill: "PTM slips", whose: "school", steps: ["List the children"] }, undefined);
    expect(teacher.card).toBeUndefined();
    expect(teacher.output).toEqual({ notProposed: '"PTM slips" is the school\'s skill: only the school\'s admin changes or stops it.' });
    const admin = await tool("change_skill", reads(school), ADMIN).run({ skill: "PTM slips", whose: "school", steps: ["List the children"] }, undefined);
    expect(admin.card?.proposal).toMatchObject({ skillId: idOf("PTM slips"), steps: "List the children" });
  });

  it("proposes nothing for the steps it already has, or a skill that is stopped", async () => {
    const same = await tool("change_skill", reads([found("Friday absences")])).run(
      { skill: "Friday absences", whose: "mine", steps: ["List who in 3-A was absent twice or more this week", "Draft a note to each of their families"] },
      undefined,
    );
    expect(same.line).toBe("No change");
    const stopped = await tool("change_skill", reads([found("Friday absences", { status: "stopped" })])).run({ skill: "Friday absences", whose: null, steps: ["x"] }, undefined);
    expect(stopped.line).toBe("No such skill");
  });
});

describe("use_skill_version", () => {
  it("proposes going back to a version the skill has, with its steps on the card", async () => {
    const done = await tool("use_skill_version", reads([found("Friday absences", { n: 2 })])).run({ skill: "Friday absences", whose: null, version: 1 }, undefined);
    expect(done.card).toEqual({
      tool: "use_skill_version",
      title: "Go back to an older version",
      cannotUndo: false,
      proposal: { skillId: idOf("Friday absences"), name: "Friday absences", version: 1, fromVersion: 2, steps: "List who in 3-A was absent this week" },
    });
  });

  it("proposes nothing for the version in use or one it does not have", async () => {
    const r = reads([found("Friday absences", { n: 2 })]);
    expect((await tool("use_skill_version", r).run({ skill: "Friday absences", whose: null, version: 2 }, undefined)).line).toBe("Already in use");
    expect((await tool("use_skill_version", r).run({ skill: "Friday absences", whose: null, version: 5 }, undefined)).output).toEqual({ notProposed: '"Friday absences" has no version 5.', versions: [1, 2] });
  });
});

describe("stop_skill", () => {
  it("proposes stopping the skill for good, as a card that cannot be undone", async () => {
    const done = await tool("stop_skill", reads([found("Friday absences")])).run({ skill: "Friday absences", whose: null }, undefined);
    expect(done.card).toEqual({ tool: "stop_skill", title: "Stop using a skill", cannotUndo: true, proposal: { skillId: idOf("Friday absences"), name: "Friday absences", scope: "personal" } });
    const teacher = await tool("stop_skill", reads([found("PTM slips", { scope: "school" })])).run({ skill: "PTM slips", whose: null }, undefined);
    expect(teacher.card).toBeUndefined();
  });
});

describe("answer_school_skill", () => {
  const waiting = [found("PTM slips", { scope: "school", status: "waiting", proposedBy: "user-sharma" })];

  it("proposes the admin's answer on a waiting school skill, naming who proposed it, as a card that cannot be undone", async () => {
    const r = reads(waiting);
    const done = await tool("answer_school_skill", r, ADMIN).run({ skill: "PTM slips", approve: true }, undefined);
    expect(done.card).toEqual({
      tool: "answer_school_skill",
      title: "Approve a skill for the school",
      cannotUndo: true,
      proposal: {
        skillId: idOf("PTM slips"),
        name: "PTM slips",
        approve: true,
        proposedBy: "Mrs Sunita Sharma",
        steps: "List who in 3-A was absent twice or more this week\nDraft a note to each of their families",
      },
    });
    expect(r.staffName).toHaveBeenCalledWith(ADMIN, "user-sharma");
    expect((await tool("answer_school_skill", reads(waiting), ADMIN).run({ skill: "PTM slips", approve: false }, undefined)).card?.title).toBe("Decline a skill for the school");
  });

  it("is the admin's alone, and only for a skill still waiting", async () => {
    expect((await tool("answer_school_skill", reads(waiting)).run({ skill: "PTM slips", approve: true }, undefined)).line).toBe("Not the admin");
    const active = await tool("answer_school_skill", reads([found("PTM slips", { scope: "school" })]), ADMIN).run({ skill: "PTM slips", approve: true }, undefined);
    expect(active.output).toEqual({ notProposed: '"PTM slips" is not waiting for an answer: it is in use.' });
  });
});

describe("the skill tools' names", () => {
  it("are the ones a run that only talks about a skill takes, as the database's habits_skill_tools() lists them", async () => {
    const names = skillsTools(ctx).map((t) => t.name).sort();
    expect([...SKILL_TOOL_NAMES].sort()).toEqual(names);
    // The migration that keeps this list in the database (habits_skill_tools()).
    const { readFileSync } = await import("node:fs");
    const sql = readFileSync("supabase/migrations/20261105120000_skills_from_habits.sql", "utf8");
    const listed = /array\[([^\]]+)\]/.exec(sql.slice(sql.indexOf("function public.habits_skill_tools()")))![1];
    expect(listed.split(",").map((n) => n.trim().replace(/'/g, "")).sort()).toEqual(names);
  });
});
