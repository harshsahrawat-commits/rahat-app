import { describe, expect, it, vi } from "vitest";
import { answeredWhen, childAudiences, findKeptAnswer, KEPT_CHECKED, keptAnswerWords, type KeptAnswer, type KeptDeps } from "./standing-find";
import type { StandingChecks } from "./standing-checks";

/**
 * Rahat looking first for a kept answer (R13's third part): whose answers
 * are looked at, in what words one is given, and that nothing is given
 * unchecked. The two checks themselves are standing-checks.test.ts's.
 */

const NOW = new Date("2026-11-11T09:00:00Z"); // 2:30 pm in India
const SCHOOL = "school";

const audiences = childAudiences(
  [
    { via: "class_teacher", label: "Class teacher of 4-A", viaSectionId: "sec-4a", viaGroupId: null },
    { via: "subject_teacher", label: "Hindi teacher", viaSectionId: null, viaGroupId: "grp-hindi" },
    { via: "person", label: "Librarian", viaSectionId: null, viaGroupId: null },
  ],
  "4-A",
);

function kept(over: Partial<KeptAnswer> = {}): KeptAnswer {
  return {
    id: "k1",
    authorStaffId: "st-ritu",
    authorName: "Ritu Sharma",
    audience: "section",
    sectionId: "sec-4a",
    groupId: null,
    question: "What chapters are in next week's Hindi test?",
    answer: "Chapters 4 to 7.",
    answeredAt: "2026-11-11T04:00:00Z",
    untilAt: "2026-11-12T16:00:00Z",
    reuseCount: 0,
    ...over,
  };
}

function checks(say: (earlier: string) => { same: boolean; forEveryone: boolean }): StandingChecks & { judge: ReturnType<typeof vi.fn> } {
  return { id: "stand-in", judge: vi.fn(async (c) => ({ ...say(c.earlierQuestion), model: "stand-in" })) };
}

function deps(rows: KeptAnswer[], who: StandingChecks | null): KeptDeps & { kept: ReturnType<typeof vi.fn>; countGiven: ReturnType<typeof vi.fn> } {
  return { kept: vi.fn(async () => rows), countGiven: vi.fn(async () => {}), checks: who };
}

const ASKED = { schoolId: SCHOOL, audiences, question: "Which chapters will the Hindi unit test cover?", now: NOW };

describe("the child's Sections and groups", () => {
  it("are the Class teacher's Section and each subject teacher's group, with the words for their parents", () => {
    expect([...audiences.sections]).toEqual([["sec-4a", "the parents of 4-A"]]);
    expect([...audiences.groups]).toEqual([["grp-hindi", "the parents of 4-A in Hindi"]]);
  });
});

describe("the words a kept answer is given in", () => {
  it("names its author, whom it was for and the day, in India", () => {
    expect(answeredWhen("2026-11-11T04:00:00Z", NOW)).toBe("today");
    // 11:30 pm on the 10th in India, though already the 11th in UTC an hour later.
    expect(answeredWhen("2026-11-10T18:00:00Z", NOW)).toBe("yesterday");
    expect(answeredWhen("2026-11-09T08:00:00Z", NOW)).toBe("on 9 November");
    expect(keptAnswerWords(kept(), "the parents of 4-A", NOW)).toBe("Ritu Sharma answered this for the parents of 4-A today: Chapters 4 to 7.");
  });
});

describe("looking first for a kept answer", () => {
  it("gives the newest that both checks pass, counts it, and reads only the child's Section and groups", async () => {
    const d = deps([kept({ id: "k-new", question: "When is the Hindi test?" }), kept({ id: "k-old" })], checks((q) => ({ same: q.startsWith("What chapters"), forEveryone: true })));
    const found = await findKeptAnswer(d, ASKED);
    expect(d.kept).toHaveBeenCalledWith(SCHOOL, ["sec-4a"], ["grp-hindi"], NOW);
    expect(found).toMatchObject({ found: { id: "k-old" }, parents: "the parents of 4-A", says: "Ritu Sharma answered this for the parents of 4-A today: Chapters 4 to 7." });
    expect(d.countGiven).toHaveBeenCalledTimes(1);
    expect(d.countGiven.mock.calls[0]![0]).toMatchObject({ id: "k-old" });
  });

  it("checks a group's answer with the group's parents", async () => {
    const who = checks(() => ({ same: true, forEveryone: true }));
    const found = await findKeptAnswer(deps([kept({ audience: "group", sectionId: null, groupId: "grp-hindi", authorName: "Meera Iyer" })], who), ASKED);
    expect(who.judge.mock.calls[0]![0]).toMatchObject({ parents: "the parents of 4-A in Hindi", question: ASKED.question });
    expect(found).toMatchObject({ says: "Meera Iyer answered this for the parents of 4-A in Hindi today: Chapters 4 to 7." });
  });

  it("never gives one about one child, nor one for another Section, nor one past its window", async () => {
    const personal = deps([kept()], checks(() => ({ same: true, forEveryone: false })));
    expect(await findKeptAnswer(personal, ASKED)).toEqual({ none: "none_fits", checked: 1 });
    expect(personal.countGiven).not.toHaveBeenCalled();

    const who = checks(() => ({ same: true, forEveryone: true }));
    const elsewhere = deps([kept({ sectionId: "sec-4b" }), kept({ audience: "group", sectionId: null, groupId: "grp-maths-4b" }), kept({ untilAt: "2026-11-11T08:59:00Z" })], who);
    expect(await findKeptAnswer(elsewhere, ASKED)).toEqual({ none: "nothing_kept", checked: 0 });
    expect(who.judge).not.toHaveBeenCalled();
  });

  it("gives nothing when nobody can check, or a check fails, and reads nothing for a child with no teachers", async () => {
    const unchecked = deps([kept()], null);
    expect(await findKeptAnswer(unchecked, ASKED)).toEqual({ none: "cannot_check", checked: 0 });
    expect(unchecked.countGiven).not.toHaveBeenCalled();

    const broken: StandingChecks = { id: "jev", judge: async () => Promise.reject(new Error("JEV answered 503")) };
    expect(await findKeptAnswer(deps([kept()], broken), ASKED)).toEqual({ none: "none_fits", checked: 1 });

    const alone = deps([kept()], checks(() => ({ same: true, forEveryone: true })));
    expect(await findKeptAnswer(alone, { ...ASKED, audiences: childAudiences([], "4-A") })).toEqual({ none: "nothing_kept", checked: 0 });
    expect(alone.kept).not.toHaveBeenCalled();
  });

  it(`checks at most ${KEPT_CHECKED} kept answers for one question`, async () => {
    const who = checks(() => ({ same: false, forEveryone: true }));
    const many = Array.from({ length: 6 }, (_, i) => kept({ id: `k${i}` }));
    expect(await findKeptAnswer(deps(many, who), ASKED)).toEqual({ none: "none_fits", checked: KEPT_CHECKED });
    expect(who.judge).toHaveBeenCalledTimes(KEPT_CHECKED);
  });
});
