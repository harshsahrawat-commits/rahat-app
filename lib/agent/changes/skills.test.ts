import { describe, expect, it, vi } from "vitest";
import { changeRuntime } from "./carry-out";
import { changeSpec, draftFrom, editedVersion } from "./index";
import { KEEP_SKILL_TOOL, keepSkillChange, keepSkillSummary } from "./skills";
import { keepSkillRuntime, SKILL_WORDS, type SkillWrites } from "./skills-run";

const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";
const SHARMA = "bbbbbbbb-0000-4000-8000-000000000001";
const CARD = "cccccccc-0000-4000-8000-000000000001";
const SKILL = "dddddddd-0000-4000-8000-000000000001";
const VERSION = "eeeeeeee-0000-4000-8000-000000000001";
const ctx = { slug: "dev-school", db: {} as never, cardId: CARD };

const FRIDAY = {
  name: "Friday absences",
  steps: "List who in 3-A was absent twice or more this week\nDraft a note to each of their families, in the words used last time",
  scope: "personal" as const,
};

function writes(over: Partial<SkillWrites> = {}) {
  return {
    user: vi.fn(async () => SHARMA),
    card: vi.fn(async () => ({ schoolId: SCHOOL, userId: SHARMA, side: "staff" })),
    isAdmin: vi.fn(async () => false),
    keep: vi.fn(async () => ({ ok: true as const, skillId: SKILL, versionId: VERSION })),
    read: vi.fn(async () => ({ status: "active", currentVersion: 1 })),
    remove: vi.fn(async () => {}),
    ...over,
  } satisfies SkillWrites;
}

describe("the card to keep a skill", () => {
  it("reads the name, the steps numbered and who uses it", () => {
    expect(keepSkillChange.lines(FRIDAY)).toEqual([
      '"Friday absences"',
      "1. List who in 3-A was absent twice or more this week",
      "2. Draft a note to each of their families, in the words used last time",
      "Only you use it",
    ]);
    expect(keepSkillChange.lines({ ...FRIDAY, scope: "school" }).at(-1)).toBe("For all staff at the school, once the admin approves it");
    expect(changeSpec(KEEP_SKILL_TOOL)).toBe(keepSkillChange);
    expect(keepSkillChange.title).toBe("Keep as a skill");
  });

  it("opens Edit with the name, the steps and who uses it, and checks an edit as the server does", () => {
    expect(draftFrom(keepSkillChange, FRIDAY)).toEqual({ name: FRIDAY.name, steps: FRIDAY.steps, scope: "personal" });
    const edited = editedVersion(keepSkillChange, FRIDAY, { name: " Friday notes ", steps: "1. List who was absent\n2. Draft the notes", scope: "school" });
    expect(edited).toEqual({ name: "Friday notes", steps: "1. List who was absent\n2. Draft the notes", scope: "school" });
    expect(editedVersion(keepSkillChange, FRIDAY, { name: "", steps: FRIDAY.steps, scope: "personal" })).toBeNull();
    expect(editedVersion(keepSkillChange, FRIDAY, { name: "Friday", steps: " \n ", scope: "personal" })).toBeNull();
    expect(editedVersion(keepSkillChange, FRIDAY, { name: "Friday", steps: FRIDAY.steps, scope: "everyone" })).toBeNull();
    expect(editedVersion(keepSkillChange, FRIDAY, { name: "Friday", steps: Array.from({ length: 13 }, (_, i) => `Step ${i}`).join("\n"), scope: "personal" })).toBeNull();
  });

  it("keeps its line for What Rahat did for you", () => {
    expect(keepSkillSummary(FRIDAY, false)).toBe("Kept a skill: Friday absences");
    expect(keepSkillSummary({ name: "PTM slips", scope: "school" }, true)).toBe("Asked the admin to approve a skill for the school: PTM slips");
    expect(keepSkillSummary({ name: "PTM slips", scope: "school" }, false)).toBe("Kept a skill for the school: PTM slips");
    expect(keepSkillSummary({ name: "x".repeat(80), scope: "school" }, true).length).toBeLessThanOrEqual(300);
  });

  it("is carried out by the staff side's runtime", () => {
    expect(changeRuntime(KEEP_SKILL_TOOL)).not.toBeNull();
  });
});

describe("keeping a skill", () => {
  it("keeps the person's own skill in use at once, on the card's school, with its steps as kept", async () => {
    const w = writes();
    const done = await keepSkillRuntime(w).carryOut({ ...FRIDAY, steps: "1. List who in 3-A was absent\n2.  Draft the notes " }, ctx);
    expect(done).toEqual({
      ok: true,
      summary: "Kept a skill: Friday absences",
      before: null,
      after: { skillId: SKILL, versionId: VERSION, name: "Friday absences", scope: "personal", status: "active" },
      undoWith: { remove: SKILL },
    });
    expect(w.card).toHaveBeenCalledWith(ctx.db, CARD);
    expect(w.keep).toHaveBeenCalledWith({
      schoolId: SCHOOL,
      userId: SHARMA,
      scope: "personal",
      name: "Friday absences",
      steps: "List who in 3-A was absent\nDraft the notes",
      status: "active",
      origin: "asked",
    });
    expect(w.isAdmin).not.toHaveBeenCalled();
  });

  it("sends a school's skill to the admin, unless the admin approved the card", async () => {
    const teacher = writes();
    const waiting = await keepSkillRuntime(teacher).carryOut({ ...FRIDAY, name: "PTM slips", scope: "school" }, ctx);
    expect(waiting).toMatchObject({ ok: true, summary: "Asked the admin to approve a skill for the school: PTM slips", after: { status: "waiting", scope: "school" } });
    expect(teacher.isAdmin).toHaveBeenCalledWith(ctx.db, SCHOOL);
    expect(teacher.keep).toHaveBeenCalledWith(expect.objectContaining({ scope: "school", status: "waiting" }));

    const admin = writes({ isAdmin: vi.fn(async () => true) });
    const active = await keepSkillRuntime(admin).carryOut({ ...FRIDAY, name: "PTM slips", scope: "school" }, ctx);
    expect(active).toMatchObject({ ok: true, summary: "Kept a skill for the school: PTM slips", after: { status: "active" } });
  });

  it("refuses a version that is not one, a card that is not the person's own staff card, and a name in use", async () => {
    expect(await keepSkillRuntime(writes()).carryOut({ ...FRIDAY, steps: "" }, ctx)).toEqual({ ok: false, reason: "not_valid", words: SKILL_WORDS.notValid });
    for (const over of [{ user: vi.fn(async () => null) }, { card: vi.fn(async () => null) }, { card: vi.fn(async () => ({ schoolId: SCHOOL, userId: "someone-else", side: "staff" })) }, { card: vi.fn(async () => ({ schoolId: SCHOOL, userId: SHARMA, side: "parent" })) }]) {
      const w = writes(over);
      expect(await keepSkillRuntime(w).carryOut(FRIDAY, ctx)).toEqual({ ok: false, reason: "not_yours", words: SKILL_WORDS.gone });
      expect(w.keep).not.toHaveBeenCalled();
    }
    const taken = writes({ keep: vi.fn(async () => ({ ok: false as const, reason: "taken" as const })) });
    expect(await keepSkillRuntime(taken).carryOut(FRIDAY, ctx)).toEqual({ ok: false, reason: "name_taken", words: SKILL_WORDS.taken("Friday absences") });
    const failed = writes({ keep: vi.fn(async () => ({ ok: false as const, reason: "error" as const })) });
    expect(await keepSkillRuntime(failed).carryOut(FRIDAY, ctx)).toEqual({ ok: false, reason: "refused", words: SKILL_WORDS.error });
  });
});

describe("undoing a kept skill", () => {
  const change = { after: { skillId: SKILL, versionId: VERSION, name: "Friday absences", scope: "personal", status: "active" }, undoWith: { remove: SKILL } };

  it("removes the skill as it was kept", async () => {
    const w = writes();
    expect(await keepSkillRuntime(w).undo(change, ctx)).toEqual({ ok: true, outcome: "undone" });
    expect(w.remove).toHaveBeenCalledWith(SKILL);
  });

  it("leaves it as it is when it was changed since: a new version, the admin's answer, stopped or gone", async () => {
    for (const now of [{ status: "active", currentVersion: 2 }, { status: "stopped", currentVersion: 1 }, null]) {
      const w = writes({ read: vi.fn(async () => now) });
      expect(await keepSkillRuntime(w).undo(change, ctx)).toEqual({ ok: true, outcome: "changed_since" });
      expect(w.remove).not.toHaveBeenCalled();
    }
    const approved = writes({ read: vi.fn(async () => ({ status: "active", currentVersion: 1 })) });
    expect(await keepSkillRuntime(approved).undo({ ...change, after: { ...change.after, status: "waiting" } }, ctx)).toEqual({ ok: true, outcome: "changed_since" });
  });

  it("says so when it cannot find what it kept", async () => {
    expect(await keepSkillRuntime(writes()).undo({ after: null, undoWith: null }, ctx)).toEqual({ ok: false, words: SKILL_WORDS.lost });
  });
});
