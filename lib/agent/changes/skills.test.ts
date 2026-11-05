import { describe, expect, it, vi } from "vitest";
import { changeRuntime } from "./carry-out";
import { changeSpec, draftFrom, editedVersion } from "./index";
import {
  ANSWER_SKILL_TOOL,
  answerSkillChange,
  CHANGE_SKILL_TOOL,
  changeSkillChange,
  KEEP_SKILL_TOOL,
  keepSkillChange,
  keepSkillSummary,
  STOP_SKILL_TOOL,
  stopSkillChange,
  USE_VERSION_TOOL,
  useVersionChange,
} from "./skills";
import {
  answerSkillRuntime,
  changeSkillRuntime,
  keepSkillRuntime,
  SKILL_TAP_WORDS,
  SKILL_WORDS,
  stopSkillRuntime,
  goBackRuntime,
  type SkillTaps,
  type SkillWrites,
} from "./skills-run";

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

/** The habits engine's offer of the same job, as keep_as_skill puts it on the card. */
const OFFERED = { ...FRIDAY, offer: { key: "draft_notice+section_attendance|5", weekday: 5, days: 3, outOf: 4 } };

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

  it("says, on a card the habits engine offered, how often the person did the job and what Decline means", () => {
    expect(keepSkillChange.lines(OFFERED)).toEqual([
      '"Friday absences"',
      "1. List who in 3-A was absent twice or more this week",
      "2. Draft a note to each of their families, in the words used last time",
      "Only you use it",
      "You did this the same way on 3 of the last 4 Fridays. Decline, and Rahat won't offer it again for four weeks.",
    ]);
    const everyDay = { ...OFFERED, offer: { key: "mark_register+section_attendance|*", weekday: null, days: 14, outOf: 20 } };
    expect(keepSkillChange.lines(everyDay).at(-1)).toBe("You did this the same way on 14 of the last 20 days you used Rahat. Decline, and Rahat won't offer it again for four weeks.");
    // An offer the database would not hold is no offer.
    expect(keepSkillChange.schema.safeParse({ ...FRIDAY, offer: { ...OFFERED.offer, key: "Draft notice; drop table" } }).success).toBe(false);
    expect(keepSkillChange.schema.safeParse({ ...FRIDAY, offer: { ...OFFERED.offer, weekday: 8 } }).success).toBe(false);
  });

  it("keeps the offer through Edit, which has no field for it", () => {
    expect(draftFrom(keepSkillChange, OFFERED)).toEqual({ name: FRIDAY.name, steps: FRIDAY.steps, scope: "personal" });
    expect(editedVersion(keepSkillChange, OFFERED, { name: "Friday notes", steps: FRIDAY.steps, scope: "personal" })).toEqual({
      ...OFFERED,
      name: "Friday notes",
    });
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

  it("keeps a skill the habits engine offered as one it offered", async () => {
    const w = writes();
    const done = await keepSkillRuntime(w).carryOut(OFFERED, ctx);
    expect(done).toMatchObject({ ok: true, summary: "Kept a skill: Friday absences" });
    expect(w.keep).toHaveBeenCalledWith(expect.objectContaining({ name: "Friday absences", origin: "pattern" }));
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

function taps(over: Partial<SkillTaps> = {}) {
  return {
    current: vi.fn(async () => ({ status: "active", currentVersion: 2 })),
    newVersion: vi.fn(async () => ({ ok: true as const, value: 3 })),
    goBack: vi.fn(async () => ({ ok: true as const, value: null })),
    stop: vi.fn(async () => ({ ok: true as const, value: null })),
    answer: vi.fn(async () => ({ ok: true as const, value: null })),
    ...over,
  } satisfies SkillTaps;
}

const CHANGE = { skillId: SKILL, name: "Friday absences", steps: "List who in 3-A was absent\nDraft the notes", fromVersion: 2 };

describe("the cards that change a skill", () => {
  it("read as the person decides them, and are carried out by the staff side", () => {
    expect(changeSkillChange.lines(CHANGE)).toEqual(['"Friday absences"', "1. List who in 3-A was absent", "2. Draft the notes", "Version 2, in use now, stays under Older versions"]);
    expect(useVersionChange.lines({ skillId: SKILL, name: "Friday absences", version: 1, fromVersion: 2, steps: "List who was absent" })).toEqual([
      '"Friday absences"',
      "Use version 1 again, in place of version 2",
      "1. List who was absent",
    ]);
    expect(stopSkillChange.lines({ skillId: SKILL, name: "PTM slips", scope: "school" })).toEqual([
      '"PTM slips"',
      "No member of staff can use it after this",
      "A stopped skill can't be started again; you can keep a new one",
    ]);
    expect(answerSkillChange.lines({ skillId: SKILL, name: "PTM slips", approve: false, proposedBy: "Mrs Sunita Sharma", steps: "List the children" })).toEqual([
      '"PTM slips"',
      "Proposed by Mrs Sunita Sharma",
      "1. List the children",
      "Decline: nobody uses it, and it can't be approved later",
    ]);
    // Only new steps are edited; the others have nothing to edit.
    expect(draftFrom(changeSkillChange, CHANGE)).toEqual({ steps: CHANGE.steps });
    expect(editedVersion(changeSkillChange, CHANGE, { steps: "1. Only this" })).toEqual({ ...CHANGE, steps: "1. Only this" });
    for (const tool of [CHANGE_SKILL_TOOL, USE_VERSION_TOOL, STOP_SKILL_TOOL, ANSWER_SKILL_TOOL]) {
      expect(changeSpec(tool), tool).not.toBeNull();
      expect(changeRuntime(tool), tool).not.toBeNull();
    }
  });
});

describe("changing a skill's steps", () => {
  it("writes a new version under the person's sign-in, and Undo goes back to the one in use before", async () => {
    const t = taps();
    const done = await changeSkillRuntime(t).carryOut({ ...CHANGE, steps: "1. List who in 3-A was absent\n2. Draft the notes" }, ctx);
    expect(done).toEqual({
      ok: true,
      summary: "Changed the steps of the skill Friday absences (now version 3)",
      before: { version: 2 },
      after: { version: 3 },
      undoWith: { skillId: SKILL, useVersion: 2 },
    });
    expect(t.newVersion).toHaveBeenCalledWith(ctx.db, SKILL, "List who in 3-A was absent\nDraft the notes");

    const back = taps({ current: vi.fn(async () => ({ status: "active", currentVersion: 3 })) });
    expect(await changeSkillRuntime(back).undo({ after: { version: 3 }, undoWith: { skillId: SKILL, useVersion: 2 } }, ctx)).toEqual({ ok: true, outcome: "undone" });
    expect(back.goBack).toHaveBeenCalledWith(ctx.db, SKILL, 2);
  });

  it("refuses a card on a skill that moved on since, or was stopped, with nothing done", async () => {
    const moved = taps({ current: vi.fn(async () => ({ status: "active", currentVersion: 3 })) });
    expect(await changeSkillRuntime(moved).carryOut(CHANGE, ctx)).toEqual({ ok: false, reason: "changed_since", words: SKILL_TAP_WORDS.changed });
    expect(moved.newVersion).not.toHaveBeenCalled();
    const stopped = taps({ current: vi.fn(async () => ({ status: "stopped", currentVersion: 2 })) });
    expect(await changeSkillRuntime(stopped).carryOut(CHANGE, ctx)).toEqual({ ok: false, reason: "skill_state", words: SKILL_TAP_WORDS.stopped });
    const unseen = taps({ current: vi.fn(async () => null) });
    expect(await changeSkillRuntime(unseen).carryOut(CHANGE, ctx)).toEqual({ ok: false, reason: "not_yours", words: SKILL_TAP_WORDS.notYours });
  });

  it("passes on the database's own refusal in the person's words", async () => {
    const notAdmin = taps({ newVersion: vi.fn(async () => ({ ok: false as const, hint: "rahat_not_admin" })) });
    expect(await changeSkillRuntime(notAdmin).carryOut(CHANGE, ctx)).toEqual({ ok: false, reason: "not_admin", words: SKILL_TAP_WORDS.notAdmin });
    const other = taps({ newVersion: vi.fn(async () => ({ ok: false as const, hint: null })) });
    expect(await changeSkillRuntime(other).carryOut(CHANGE, ctx)).toEqual({ ok: false, reason: "refused", words: SKILL_TAP_WORDS.error });
  });

  it("leaves the skill as it is on Undo when it changed since", async () => {
    for (const now of [{ status: "active", currentVersion: 4 }, { status: "stopped", currentVersion: 3 }, null]) {
      const t = taps({ current: vi.fn(async () => now) });
      expect(await changeSkillRuntime(t).undo({ after: { version: 3 }, undoWith: { skillId: SKILL, useVersion: 2 } }, ctx)).toEqual({ ok: true, outcome: "changed_since" });
      expect(t.goBack).not.toHaveBeenCalled();
    }
  });
});

describe("going back to an older version", () => {
  const BACK = { skillId: SKILL, name: "Friday absences", version: 1, fromVersion: 2, steps: "List who was absent" };

  it("uses that version again, and Undo returns to the one in use before", async () => {
    const t = taps();
    expect(await goBackRuntime(t).carryOut(BACK, ctx)).toEqual({
      ok: true,
      summary: "Went back to version 1 of the skill Friday absences",
      before: { version: 2 },
      after: { version: 1 },
      undoWith: { skillId: SKILL, useVersion: 2 },
    });
    expect(t.goBack).toHaveBeenCalledWith(ctx.db, SKILL, 1);
    const back = taps({ current: vi.fn(async () => ({ status: "active", currentVersion: 1 })) });
    expect(await goBackRuntime(back).undo({ after: { version: 1 }, undoWith: { skillId: SKILL, useVersion: 2 } }, ctx)).toEqual({ ok: true, outcome: "undone" });
    expect(back.goBack).toHaveBeenCalledWith(ctx.db, SKILL, 2);
  });

  it("refuses going back to the version in use, or on a skill that moved on", async () => {
    expect((await goBackRuntime(taps()).carryOut({ ...BACK, version: 2 }, ctx)).ok).toBe(false);
    const moved = taps({ current: vi.fn(async () => ({ status: "active", currentVersion: 3 })) });
    expect(await goBackRuntime(moved).carryOut(BACK, ctx)).toEqual({ ok: false, reason: "changed_since", words: SKILL_TAP_WORDS.changed });
  });
});

describe("stopping a skill and the admin's answer", () => {
  it("stops it for good, with no Undo", async () => {
    const t = taps();
    expect(await stopSkillRuntime(t).carryOut({ skillId: SKILL, name: "Friday absences", scope: "personal" }, ctx)).toEqual({
      ok: true,
      summary: "Stopped using the skill Friday absences",
      before: { status: "active" },
      after: { status: "stopped" },
      undoWith: {},
    });
    expect(t.stop).toHaveBeenCalledWith(ctx.db, SKILL);
    expect(await stopSkillRuntime(t).undo({ after: { status: "stopped" }, undoWith: {} }, ctx)).toEqual({ ok: false, words: SKILL_TAP_WORDS.cannotUndo });
  });

  it("approves or declines a waiting school's skill, and only one still waiting", async () => {
    const waiting = taps({ current: vi.fn(async () => ({ status: "waiting", currentVersion: 1 })) });
    const p = { skillId: SKILL, name: "PTM slips", approve: true, proposedBy: null, steps: "List the children" };
    expect(await answerSkillRuntime(waiting).carryOut(p, ctx)).toEqual({
      ok: true,
      summary: "Approved the skill PTM slips for the school",
      before: { status: "waiting" },
      after: { status: "active" },
      undoWith: {},
    });
    expect(waiting.answer).toHaveBeenCalledWith(ctx.db, SKILL, true);
    expect(await answerSkillRuntime(waiting).carryOut({ ...p, approve: false }, ctx)).toMatchObject({ ok: true, summary: "Declined the skill PTM slips for the school", after: { status: "declined" } });

    const answered = taps();
    expect(await answerSkillRuntime(answered).carryOut(p, ctx)).toEqual({ ok: false, reason: "changed_since", words: SKILL_TAP_WORDS.changed });
    expect(answered.answer).not.toHaveBeenCalled();
  });
});
