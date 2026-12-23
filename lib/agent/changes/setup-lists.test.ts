import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import { describe, expect, it, vi } from "vitest";
import { ADMIN_COPY } from "@/app/[school]/admin/copy";
import { changeRuntime } from "./carry-out";
import { changeSpec, draftFrom, editedVersion } from "./index";
import {
  addSectionsChange,
  addSubjectsChange,
  addUsualClassesChange,
  copyClassSubjectsChange,
  editSubjectChange,
  endsTeaching,
  ENDS_TEACHING_LINE,
  setClassSubjectsChange,
  SETUP_LIST_CHANGES,
  SETUP_LIST_SUMMARIES,
  usualToAdd,
  type ClassSubjectsCopy,
  type ClassSubjectsSet,
  type Way,
} from "./setup-lists";
import { REAL_LIST_NOW, setupListRuntimes, SETUP_LIST_WORDS, type SetupListActions, type SetupListNow, type TaughtNow } from "./setup-lists-run";
import { SETUP_WORDS } from "./setup-run";

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const CTX = { slug: "dev-school", db: {} as never, cardId: uid(900) };
const SCHOOL = uid(1);

const WHOLE: Way = { taught: "whole_section", choice: null };
const LANG: Way = { taught: "by_choice", choice: "Second language" };
const NONE: Way = { taught: "not_taught", choice: null };

const USUAL = { schoolId: SCHOOL, word: "Class" as const, style: "roman_names_number_labels" as const, fromIndex: 3, toIndex: 7, names: ["Class II", "Class III", "Class IV", "Class V"], skipped: ["Class I"], wordFrom: null };
const SECTIONS = { sessionId: uid(26), session: "2026-27", classes: [{ id: uid(2), name: "Class II", shortName: "2" }, { id: uid(3), name: "Class III", shortName: "3" }], names: ["A", "B"] };
const SUBJECTS = { schoolId: SCHOOL, names: ["Sanskrit", "Robotics"], alreadyListed: ["English"], noLongerOffered: [] };
const EDIT = { subjectId: uid(71), before: { name: "Maths", shortName: null }, name: "Mathematics", shortName: "Maths" };
const SET: ClassSubjectsSet = {
  sessionId: uid(26),
  session: "2026-27",
  classId: uid(8),
  className: "Class VIII",
  entries: [
    { subjectId: uid(71), subject: "Mathematics", before: NONE, after: WHOLE },
    { subjectId: uid(72), subject: "Sanskrit", before: NONE, after: LANG },
  ],
};
const COPY: ClassSubjectsCopy = {
  sessionId: uid(26),
  session: "2026-27",
  fromId: uid(6),
  fromName: "Class VI",
  source: [
    { subjectId: uid(71), subject: "Mathematics", way: WHOLE },
    { subjectId: uid(72), subject: "Sanskrit", way: LANG },
  ],
  targets: [
    { id: uid(7), name: "Class VII", before: [] },
    { id: uid(8), name: "Class VIII", before: [{ subjectId: uid(71), subject: "Mathematics", way: WHOLE }] },
  ],
};

function actions(over: Partial<SetupListActions> = {}): SetupListActions {
  const ok = vi.fn(async () => ({ ok: true as const }));
  return {
    addUsualClasses: vi.fn(async () => ({ ok: true as const, added: 4, skipped: ["Class I"] })),
    addSectionsToClasses: ok,
    removeClass: vi.fn(async () => ({ ok: true as const })),
    removeSection: vi.fn(async () => ({ ok: true as const })),
    addSubjects: vi.fn(async () => ({ ok: true as const, added: ["Sanskrit", "Robotics"], alreadyListed: ["English"], noLongerOffered: [] })),
    updateSubject: vi.fn(async () => ({ ok: true as const })),
    removeSubject: vi.fn(async () => ({ ok: true as const })),
    archiveSubject: vi.fn(async () => ({ ok: true as const })),
    restoreSubject: vi.fn(async () => ({ ok: true as const })),
    saveClassSubjects: vi.fn(async () => ({ ok: true as const })),
    copyClassSubjects: vi.fn(async () => ({ ok: true as const })),
    ...over,
  };
}

const HAVE = [
  { id: uid(10), name: "Nursery", shortName: "Nursery" },
  { id: uid(11), name: "Class I", shortName: "1" },
];
const ADDED = [
  { id: uid(12), name: "Class II", shortName: "2" },
  { id: uid(13), name: "Class III", shortName: "3" },
  { id: uid(14), name: "Class IV", shortName: "4" },
  { id: uid(15), name: "Class V", shortName: "5" },
];
const row = (n: number, classId: string, subjectId: string, way: Way): TaughtNow => ({ id: uid(n), classId, subjectId, way });

function now(over: Partial<SetupListNow> = {}): SetupListNow {
  return {
    classes: vi.fn(async () => [...HAVE, ...ADDED]),
    classWord: vi.fn(async () => "Class" as const),
    classesHeld: vi.fn(async () => false),
    sectionsOf: vi.fn(async () => [
      { id: uid(21), classId: uid(2), name: "A", capacity: 40 },
      { id: uid(22), classId: uid(2), name: "B", capacity: 40 },
    ]),
    sectionsHeld: vi.fn(async () => false),
    subjects: vi.fn(async () => [
      { id: uid(72), name: "Sanskrit", shortName: null, archived: false },
      { id: uid(73), name: "Robotics", shortName: null, archived: false },
    ]),
    subject: vi.fn(async () => ({ name: "Mathematics", shortName: "Maths", archived: false })),
    subjectsTaught: vi.fn(async () => false),
    taught: vi.fn(async () => [row(81, uid(8), uid(71), WHOLE), row(82, uid(8), uid(72), { taught: "by_choice", choice: "second language" })]),
    teachersSince: vi.fn(async () => false),
    ...over,
  };
}

describe("School set-up's cards, part 1's second half", () => {
  it("are the changes Rahat knows, each with its own server half", () => {
    for (const spec of SETUP_LIST_CHANGES) {
      expect(changeSpec(spec.tool), spec.tool).toBe(spec);
      expect(changeRuntime(spec.tool), spec.tool).not.toBeNull();
    }
    expect(SETUP_LIST_CHANGES).toHaveLength(9);
  });

  it("read what each one does", () => {
    expect(addUsualClassesChange.lines({ ...USUAL, word: "Grade", wordFrom: "Class" })).toEqual([
      "Adds 4 Classes, in this order: Class II, Class III, Class IV, Class V",
      "Written like Grade VIII, with Sections written 8-A",
      "Already there, and left as they are: Class I",
      "The school's word for Class becomes Grade, in place of Class, on every page. Undo leaves the word as it is.",
      "Each Class's year of school is set; its Sections are added each session.",
    ]);
    expect(addSectionsChange.lines(SECTIONS)).toEqual([
      "In 2026-27, each of these Classes gets the Sections A, B, such as 2-A, 2-B",
      "The Classes: Class II, Class III",
      "4 Sections in all, with no seats recorded yet",
    ]);
    expect(addSectionsChange.lines({ ...SECTIONS, names: [] })[0]).toBe("In 2026-27, each of these Classes gets one Section with no name, such as Class II");
    expect(addSubjectsChange.lines(SUBJECTS)).toEqual(["Adds to the school's list: Sanskrit, Robotics", "Already on the list: English", "Then set which Classes are taught them."]);
    // One subject reads as one (#650).
    expect(addSubjectsChange.lines({ ...SUBJECTS, names: ["Robotics"], alreadyListed: [], noLongerOffered: ["Drawing"] })).toEqual([
      "Adds to the school's list: Robotics",
      "On the list but no longer offered, so offer it again instead: Drawing",
      "Then set which Classes are taught it.",
    ]);
    expect(SETUP_LIST_SUMMARIES.addSubjects({ ...SUBJECTS, names: ["Robotics"] })).toBe("Added the subject Robotics");
    expect(SETUP_LIST_SUMMARIES.addSubjects(SUBJECTS)).toBe("Added the subjects Sanskrit, Robotics");
    expect(setClassSubjectsChange.lines(SET)).toEqual([
      "Class VIII in 2026-27:",
      "Mathematics: taught to the whole Section (it was not taught)",
      "Sanskrit: chosen by each child, in the choice Second language (it was not taught)",
    ]);
    const away = { ...SET, entries: [{ subjectId: uid(71), subject: "Mathematics", before: WHOLE, after: NONE }] };
    expect(setClassSubjectsChange.lines(away).at(-1)).toBe(ENDS_TEACHING_LINE);
    const copyAway = { ...COPY, targets: [{ id: uid(9), name: "Class IX", before: [{ subjectId: uid(74), subject: "Drawing", way: WHOLE }] }] };
    expect(copyClassSubjectsChange.lines(copyAway)).toEqual([
      "Class IX gets exactly Class VI's subjects in 2026-27, taught the same way:",
      "Mathematics (taught to the whole Section), Sanskrit (chosen by each child, in the choice Second language)",
      "Subjects Class VI isn't taught are taken away from it.",
      ENDS_TEACHING_LINE,
    ]);
    expect(copyClassSubjectsChange.lines(COPY)).toHaveLength(2);
  });

  it("says which ways of teaching end a teacher's teaching of a subject", () => {
    expect(endsTeaching(WHOLE, NONE)).toBe(true);
    expect(endsTeaching(WHOLE, LANG)).toBe(true);
    expect(endsTeaching(LANG, NONE)).toBe(true);
    expect(endsTeaching(NONE, WHOLE)).toBe(false);
    expect(endsTeaching(LANG, WHOLE)).toBe(false);
    expect(endsTeaching(LANG, { taught: "by_choice", choice: "Third language" })).toBe(false);
  });

  it("works out the usual Classes still to add, by name or short name", () => {
    expect(usualToAdd("Class", "roman_names_number_labels", 2, 5, HAVE)).toEqual(["UKG", "Class II", "Class III"]);
    expect(usualToAdd("Grade", "numbers", 0, 1, [{ name: "Pre-school", shortName: "LKG" }])).toEqual(["Nursery"]);
  });

  it("lets the admin edit a subject's names, an empty short name as none", () => {
    expect(draftFrom(editSubjectChange, EDIT)).toEqual({ name: "Mathematics", shortName: "Maths" });
    expect(editedVersion(editSubjectChange, EDIT, { name: "Mathematics", shortName: "" })).toMatchObject({ shortName: null });
    expect(editedVersion(editSubjectChange, EDIT, { name: "Maths", shortName: "" })).toBeNull();
  });

  it("adds the usual Classes only as the card showed them, and takes them away again", async () => {
    const a = actions();
    const run = setupListRuntimes(a, now({ classes: vi.fn().mockResolvedValueOnce(HAVE).mockResolvedValue([...HAVE, ...ADDED]) })).add_usual_classes!;
    const done = await run.carryOut(USUAL, CTX);
    expect(a.addUsualClasses).toHaveBeenCalledWith("dev-school", { word: "Class", style: "roman_names_number_labels", fromIndex: 3, toIndex: 7 });
    expect(done).toMatchObject({ ok: true, summary: "Added 4 Classes: Class II, Class III, Class IV, Class V" });
    const undoWith = done.ok ? done.undoWith : null;
    expect(undoWith).toMatchObject({ classes: ADDED.map((c) => ({ id: c.id, name: c.name })) });

    const back = setupListRuntimes(a, now());
    expect(await back.add_usual_classes!.undo({ after: undoWith, undoWith }, CTX)).toEqual({ ok: true, outcome: "undone" });
    expect(a.removeClass).toHaveBeenCalledTimes(4);

    // Renamed, or given a Section since: left as they are.
    const renamed = now({ classes: vi.fn(async () => [...HAVE, { ...ADDED[0]!, name: "Class 2" }, ...ADDED.slice(1)]) });
    expect(await setupListRuntimes(actions(), renamed).add_usual_classes!.undo({ after: undoWith, undoWith }, CTX)).toEqual({ ok: true, outcome: "changed_since" });
    expect(await setupListRuntimes(actions(), now({ classesHeld: vi.fn(async () => true) })).add_usual_classes!.undo({ after: undoWith, undoWith }, CTX)).toEqual({ ok: true, outcome: "changed_since" });
    // The sign-in, not a change: said so.
    const trouble = actions({ removeClass: vi.fn(async () => ({ ok: false as const, error: ADMIN_COPY.refusals.tryAgain })) });
    expect(await setupListRuntimes(trouble, now()).add_usual_classes!.undo({ after: undoWith, undoWith }, CTX)).toEqual({ ok: false, words: ADMIN_COPY.refusals.tryAgain });
  });

  // Removing the Class would be refused (#1589), so Undo leaves every one of them as it was (#640).
  it.each([
    ["a job or an ability names one of them", "responsibility_assignments"],
    ["an ability names one of them", "staff_abilities"],
  ])("Undo of the usual Classes removes none when %s", async (_, table) => {
    const db = createMockSupabase({ responses: { "sections.select": { data: [] }, [`${table}.select`]: { data: [{ id: uid(500) }] } } });
    await expect(REAL_LIST_NOW.classesHeld(db as never, [uid(12), uid(13)])).resolves.toBe(true);
    expect(db.callsFor(table).filter((c) => c.method === "overlaps").map((c) => c.args)).toContainEqual(["class_level_ids", [uid(12), uid(13)]]);
  });

  it("Undo of the usual Classes goes ahead when nothing names them", async () => {
    const db = createMockSupabase({});
    await expect(REAL_LIST_NOW.classesHeld(db as never, [uid(12)])).resolves.toBe(false);
  });

  it("refuses the usual Classes when the school's Classes or its word changed since the card", async () => {
    const a = actions();
    const more = now({ classes: vi.fn(async () => [...HAVE, ADDED[0]!]) });
    expect(await setupListRuntimes(a, more).add_usual_classes!.carryOut(USUAL, CTX)).toEqual({ ok: false, reason: "changed_since", words: SETUP_WORDS.changedSince });
    const word = now({ classes: vi.fn(async () => HAVE), classWord: vi.fn(async () => "Grade" as const) });
    expect(await setupListRuntimes(a, word).add_usual_classes!.carryOut(USUAL, CTX)).toMatchObject({ ok: false, reason: "changed_since" });
    expect(a.addUsualClasses).not.toHaveBeenCalled();
  });

  it("gives several Classes their Sections, and takes them away unless something was put in them", async () => {
    const a = actions();
    const done = await setupListRuntimes(a, now()).add_sections_to_classes!.carryOut(SECTIONS, CTX);
    expect(a.addSectionsToClasses).toHaveBeenCalledWith("dev-school", uid(26), [uid(2), uid(3)], ["A", "B"]);
    const undoWith = done.ok ? done.undoWith : null;
    expect(undoWith).toMatchObject({ sessionId: uid(26), classIds: [uid(2), uid(3)], sections: [{ id: uid(21), name: "A", capacity: 40 }, { id: uid(22), name: "B", capacity: 40 }] });

    expect(await setupListRuntimes(a, now()).add_sections_to_classes!.undo({ after: undoWith, undoWith }, CTX)).toEqual({ ok: true, outcome: "undone" });
    expect(a.removeSection).toHaveBeenCalledWith("dev-school", uid(21));
    expect(a.removeSection).toHaveBeenCalledWith("dev-school", uid(22));

    const held = actions();
    expect(await setupListRuntimes(held, now({ sectionsHeld: vi.fn(async () => true) })).add_sections_to_classes!.undo({ after: undoWith, undoWith }, CTX)).toEqual({ ok: true, outcome: "changed_since" });
    const renamed = now({ sectionsOf: vi.fn(async () => [{ id: uid(21), classId: uid(2), name: "Rose", capacity: 40 }, { id: uid(22), classId: uid(2), name: "B", capacity: 40 }]) });
    expect(await setupListRuntimes(held, renamed).add_sections_to_classes!.undo({ after: undoWith, undoWith }, CTX)).toEqual({ ok: true, outcome: "changed_since" });
    // Someone gave one of them other seats since (#640).
    const reseated = now({ sectionsOf: vi.fn(async () => [{ id: uid(21), classId: uid(2), name: "A", capacity: 25 }, { id: uid(22), classId: uid(2), name: "B", capacity: 40 }]) });
    expect(await setupListRuntimes(held, reseated).add_sections_to_classes!.undo({ after: undoWith, undoWith }, CTX)).toEqual({ ok: true, outcome: "changed_since" });
    expect(held.removeSection).not.toHaveBeenCalled();
    // A card kept before the seats were kept compares the names only.
    const older = { ...undoWith, sections: [{ id: uid(21), name: "A" }, { id: uid(22), name: "B" }] };
    expect(await setupListRuntimes(actions(), reseated).add_sections_to_classes!.undo({ after: older, undoWith: older }, CTX)).toEqual({ ok: true, outcome: "undone" });
    // One the database still holds: the rest go, that one stays.
    const inUse = actions({ removeSection: vi.fn().mockResolvedValueOnce({ ok: true }).mockResolvedValueOnce({ ok: false, error: "4-B holds children" }) });
    expect(await setupListRuntimes(inUse, now()).add_sections_to_classes!.undo({ after: undoWith, undoWith }, CTX)).toEqual({ ok: true, outcome: "changed_since" });
  });

  it("adds subjects only when none of them is on the list yet, and takes them away unless a Class is taught them", async () => {
    const a = actions();
    const fresh = now({ subjects: vi.fn().mockResolvedValueOnce([]).mockResolvedValue([{ id: uid(72), name: "Sanskrit", shortName: null, archived: false }, { id: uid(73), name: "Robotics", shortName: null, archived: false }]) });
    const done = await setupListRuntimes(a, fresh).add_subjects!.carryOut(SUBJECTS, CTX);
    expect(a.addSubjects).toHaveBeenCalledWith("dev-school", "Sanskrit\nRobotics");
    const undoWith = done.ok ? done.undoWith : null;
    expect(undoWith).toEqual({
      subjects: [
        { id: uid(72), name: "Sanskrit", shortName: null, archived: false },
        { id: uid(73), name: "Robotics", shortName: null, archived: false },
      ],
    });

    // Each subject as it is now, by its id.
    const asAdded = (over: Record<string, { name: string; shortName: string | null; archived: boolean }> = {}) =>
      vi.fn(async (_db: unknown, id: string) => over[id] ?? { name: id === uid(72) ? "Sanskrit" : "Robotics", shortName: null, archived: false });
    expect(await setupListRuntimes(a, now({ subject: asAdded() })).add_subjects!.undo({ after: undoWith, undoWith }, CTX)).toEqual({ ok: true, outcome: "undone" });
    expect(a.removeSubject).toHaveBeenCalledTimes(2);
    expect(await setupListRuntimes(actions(), now({ subject: asAdded(), subjectsTaught: vi.fn(async () => true) })).add_subjects!.undo({ after: undoWith, undoWith }, CTX)).toEqual({ ok: true, outcome: "changed_since" });
    // Renamed, given a short name or stopped since, or gone: left as they are (#640).
    const untouched = actions();
    for (const since of [
      { name: "Sanskrit (optional)", shortName: null, archived: false },
      { name: "Sanskrit", shortName: "Skt", archived: false },
      { name: "Sanskrit", shortName: null, archived: true },
    ]) {
      expect(await setupListRuntimes(untouched, now({ subject: asAdded({ [uid(72)]: since }) })).add_subjects!.undo({ after: undoWith, undoWith }, CTX), since.name).toEqual({ ok: true, outcome: "changed_since" });
    }
    expect(await setupListRuntimes(untouched, now({ subject: vi.fn(async () => null) })).add_subjects!.undo({ after: undoWith, undoWith }, CTX)).toEqual({ ok: true, outcome: "changed_since" });
    expect(untouched.removeSubject).not.toHaveBeenCalled();

    // One added in another tab since the card: refused.
    expect(await setupListRuntimes(actions(), now()).add_subjects!.carryOut(SUBJECTS, CTX)).toMatchObject({ ok: false, reason: "changed_since" });
    // Nothing added after all: said so, not "Added".
    const none = actions({ addSubjects: vi.fn(async () => ({ ok: true as const, added: [], alreadyListed: ["Sanskrit", "Robotics"], noLongerOffered: [] })) });
    expect(await setupListRuntimes(none, now({ subjects: vi.fn(async () => []) })).add_subjects!.carryOut(SUBJECTS, CTX)).toEqual({ ok: false, reason: "refused", words: SETUP_WORDS.refused(SETUP_LIST_WORDS.nothingAdded) });
  });

  it("renames a subject only as the card showed it, and back unless renamed again", async () => {
    const a = actions();
    const before = now({ subject: vi.fn(async () => ({ name: "Maths", shortName: null, archived: false })) });
    const done = await setupListRuntimes(a, before).edit_subject!.carryOut(EDIT, CTX);
    expect(a.updateSubject).toHaveBeenCalledWith("dev-school", uid(71), { name: "Mathematics", shortName: "Maths" });
    const undoWith = done.ok ? done.undoWith : null;
    expect(await setupListRuntimes(a, now()).edit_subject!.undo({ after: undoWith, undoWith }, CTX)).toEqual({ ok: true, outcome: "undone" });
    expect(a.updateSubject).toHaveBeenLastCalledWith("dev-school", uid(71), { name: "Maths", shortName: null });
    expect(await setupListRuntimes(a, before).edit_subject!.undo({ after: undoWith, undoWith }, CTX)).toEqual({ ok: true, outcome: "changed_since" });
    // Renamed by someone else since the card: refused.
    expect(await setupListRuntimes(actions(), now()).edit_subject!.carryOut(EDIT, CTX)).toMatchObject({ ok: false, reason: "changed_since" });
  });

  it("undoes a rename typed with extra spaces, as the page saved it (#596)", async () => {
    const a = actions();
    const typed = { ...EDIT, name: "  Computer   Science ", shortName: " CS " };
    const done = await setupListRuntimes(a, now({ subject: vi.fn(async () => ({ name: "Maths", shortName: null, archived: false })) })).edit_subject!.carryOut(typed, CTX);
    const undoWith = done.ok ? done.undoWith : null;
    expect(undoWith).toMatchObject({ now: { name: "Computer Science", shortName: "CS" } });
    const saved = now({ subject: vi.fn(async () => ({ name: "Computer Science", shortName: "CS", archived: false })) });
    expect(await setupListRuntimes(a, saved).edit_subject!.undo({ after: undoWith, undoWith }, CTX)).toEqual({ ok: true, outcome: "undone" });
    expect(a.updateSubject).toHaveBeenLastCalledWith("dev-school", uid(71), { name: "Maths", shortName: null });
  });

  it("stops and offers subjects again, each undone by the other unless changed since", async () => {
    const ref = { subjectId: uid(72), name: "Sanskrit" };
    const offered = now({ subject: vi.fn(async () => ({ name: "Sanskrit", shortName: null, archived: false })) });
    const stopped = now({ subject: vi.fn(async () => ({ name: "Sanskrit", shortName: null, archived: true })) });
    const a = actions();
    const done = await setupListRuntimes(a, offered).stop_subject!.carryOut(ref, CTX);
    expect(a.archiveSubject).toHaveBeenCalledWith("dev-school", uid(72));
    const undoWith = done.ok ? done.undoWith : null;
    expect(await setupListRuntimes(a, stopped).stop_subject!.undo({ after: undoWith, undoWith }, CTX)).toEqual({ ok: true, outcome: "undone" });
    expect(a.restoreSubject).toHaveBeenCalledWith("dev-school", uid(72));
    expect(await setupListRuntimes(a, offered).stop_subject!.undo({ after: undoWith, undoWith }, CTX)).toEqual({ ok: true, outcome: "changed_since" });
    expect(await setupListRuntimes(actions(), stopped).stop_subject!.carryOut(ref, CTX)).toMatchObject({ ok: false, reason: "changed_since" });

    const again = await setupListRuntimes(actions(), stopped).restore_subject!.carryOut(ref, CTX);
    const back = again.ok ? again.undoWith : null;
    // A Class was set to it since, so it can't stop being offered: left as it is.
    const taught = actions({ archiveSubject: vi.fn(async () => ({ ok: false as const, error: "Sanskrit is still taught in 2026-27." })) });
    expect(await setupListRuntimes(taught, offered).restore_subject!.undo({ after: back, undoWith: back }, CTX)).toEqual({ ok: true, outcome: "changed_since" });
  });

  it("stops, offers again or removes only the subject the card named, not one renamed since (#596)", async () => {
    const ref = { subjectId: uid(72), name: "Robotics" };
    const renamed = (archived: boolean) => now({ subject: vi.fn(async () => ({ name: "Coding", shortName: null, archived })) });
    const a = actions();
    // Renamed "Coding" on the Subjects page before Approve: the card named Robotics, so nothing is done.
    expect(await setupListRuntimes(a, renamed(false)).stop_subject!.carryOut(ref, CTX)).toMatchObject({ ok: false, reason: "changed_since" });
    expect(await setupListRuntimes(a, renamed(true)).restore_subject!.carryOut(ref, CTX)).toMatchObject({ ok: false, reason: "changed_since" });
    expect(await setupListRuntimes(a, renamed(false)).remove_subject!.carryOut(ref, CTX)).toMatchObject({ ok: false, reason: "changed_since" });
    expect(a.archiveSubject).not.toHaveBeenCalled();
    expect(a.restoreSubject).not.toHaveBeenCalled();
    expect(a.removeSubject).not.toHaveBeenCalled();

    // Stopped as Robotics, then renamed before the Undo: left as it is.
    const stopped = now({ subject: vi.fn(async () => ({ name: "Robotics", shortName: null, archived: true })) });
    const done = await setupListRuntimes(a, now({ subject: vi.fn(async () => ({ name: "Robotics", shortName: null, archived: false })) })).stop_subject!.carryOut(ref, CTX);
    const undoWith = done.ok ? done.undoWith : null;
    expect(undoWith).toMatchObject({ name: "Robotics", offered: false });
    expect(await setupListRuntimes(a, renamed(true)).stop_subject!.undo({ after: undoWith, undoWith }, CTX)).toEqual({ ok: true, outcome: "changed_since" });
    expect(a.restoreSubject).not.toHaveBeenCalled();
    expect(await setupListRuntimes(a, stopped).stop_subject!.undo({ after: undoWith, undoWith }, CTX)).toEqual({ ok: true, outcome: "undone" });

    // Offered again as Robotics, then renamed before the Undo: left as it is.
    const again = await setupListRuntimes(actions(), stopped).restore_subject!.carryOut(ref, CTX);
    const back = again.ok ? again.undoWith : null;
    const b = actions();
    expect(await setupListRuntimes(b, renamed(false)).restore_subject!.undo({ after: back, undoWith: back }, CTX)).toEqual({ ok: true, outcome: "changed_since" });
    expect(b.archiveSubject).not.toHaveBeenCalled();

    // An Undo kept before the name was kept with it still checks whether the subject is offered.
    const older = { subjectId: uid(72), offered: false };
    expect(await setupListRuntimes(actions(), stopped).stop_subject!.undo({ after: older, undoWith: older }, CTX)).toEqual({ ok: true, outcome: "undone" });
  });

  it("removes a subject with no Undo", async () => {
    const a = actions();
    const robotics = now({ subject: vi.fn(async () => ({ name: "Robotics", shortName: null, archived: false })) });
    const done = await setupListRuntimes(a, robotics).remove_subject!.carryOut({ subjectId: uid(73), name: "Robotics" }, CTX);
    expect(a.removeSubject).toHaveBeenCalledWith("dev-school", uid(73));
    const undoWith = done.ok ? done.undoWith : null;
    expect(await setupListRuntimes(actions(), now()).remove_subject!.undo({ after: undoWith, undoWith }, CTX)).toEqual({ ok: false, words: SETUP_WORDS.noRemovalUndo });
  });

  it("sets a Class's subjects as the card showed them, and puts them back unless changed or given a teacher since", async () => {
    const a = actions();
    const empty = now({ taught: vi.fn().mockResolvedValueOnce([]).mockResolvedValue([row(81, uid(8), uid(71), WHOLE), row(82, uid(8), uid(72), LANG)]) });
    const done = await setupListRuntimes(a, empty).set_class_subjects!.carryOut(SET, CTX);
    expect(a.saveClassSubjects).toHaveBeenCalledWith("dev-school", uid(26), uid(8), [
      { subjectId: uid(71), taughtTo: "whole_section", choiceName: null },
      { subjectId: uid(72), taughtTo: "by_choice", choiceName: "Second language" },
    ]);
    const undoWith = done.ok ? done.undoWith : null;
    expect(undoWith).toMatchObject({ rows: [uid(81), uid(82)], endsTeaching: false });

    // The page kept the Class's own spelling of the choice: still as Rahat left it.
    expect(await setupListRuntimes(a, now()).set_class_subjects!.undo({ after: undoWith, undoWith }, CTX)).toEqual({ ok: true, outcome: "undone" });
    expect(a.saveClassSubjects).toHaveBeenLastCalledWith("dev-school", uid(26), uid(8), [
      { subjectId: uid(71), taughtTo: null, choiceName: null },
      { subjectId: uid(72), taughtTo: null, choiceName: null },
    ]);
    expect(await setupListRuntimes(actions(), now({ teachersSince: vi.fn(async () => true) })).set_class_subjects!.undo({ after: undoWith, undoWith }, CTX)).toEqual({ ok: true, outcome: "changed_since" });
    expect(await setupListRuntimes(actions(), now({ taught: vi.fn(async () => [row(81, uid(8), uid(71), WHOLE)]) })).set_class_subjects!.undo({ after: undoWith, undoWith }, CTX)).toEqual({ ok: true, outcome: "changed_since" });

    // Set in another tab since the card: refused.
    expect(await setupListRuntimes(actions(), now()).set_class_subjects!.carryOut(SET, CTX)).toMatchObject({ ok: false, reason: "changed_since" });
  });

  it("has no Undo for a card that took a subject away from a Class", async () => {
    const away = { ...SET, entries: [{ subjectId: uid(71), subject: "Mathematics", before: WHOLE, after: NONE }] };
    const run = setupListRuntimes(actions(), now({ taught: vi.fn().mockResolvedValueOnce([row(81, uid(8), uid(71), WHOLE)]).mockResolvedValue([]) })).set_class_subjects!;
    const done = await run.carryOut(away, CTX);
    const undoWith = done.ok ? done.undoWith : null;
    expect(await run.undo({ after: undoWith, undoWith }, CTX)).toEqual({ ok: false, words: SETUP_LIST_WORDS.endsTeaching });
  });

  it("copies a Class's subjects as the card showed them, and puts each Class's own back", async () => {
    const a = actions();
    const at = [row(61, uid(6), uid(71), WHOLE), row(62, uid(6), uid(72), LANG), row(81, uid(8), uid(71), WHOLE)];
    const copied = [row(71, uid(7), uid(71), WHOLE), row(72, uid(7), uid(72), LANG), row(81, uid(8), uid(71), WHOLE), row(83, uid(8), uid(72), LANG)];
    const done = await setupListRuntimes(a, now({ taught: vi.fn().mockResolvedValueOnce(at).mockResolvedValue(copied) })).copy_class_subjects!.carryOut(COPY, CTX);
    expect(a.copyClassSubjects).toHaveBeenCalledWith("dev-school", uid(26), uid(6), [uid(7), uid(8)]);
    const undoWith = done.ok ? done.undoWith : null;
    expect(undoWith).toMatchObject({ endsTeaching: false, rows: copied.map((r) => r.id) });

    expect(await setupListRuntimes(a, now({ taught: vi.fn(async () => copied) })).copy_class_subjects!.undo({ after: undoWith, undoWith }, CTX)).toEqual({ ok: true, outcome: "undone" });
    expect(a.saveClassSubjects).toHaveBeenCalledWith("dev-school", uid(26), uid(7), [
      { subjectId: uid(71), taughtTo: null, choiceName: null },
      { subjectId: uid(72), taughtTo: null, choiceName: null },
    ]);
    expect(a.saveClassSubjects).toHaveBeenCalledWith("dev-school", uid(26), uid(8), [
      { subjectId: uid(71), taughtTo: "whole_section", choiceName: null },
      { subjectId: uid(72), taughtTo: null, choiceName: null },
    ]);

    const changed = now({ taught: vi.fn(async () => copied.slice(1)) });
    expect(await setupListRuntimes(actions(), changed).copy_class_subjects!.undo({ after: undoWith, undoWith }, CTX)).toEqual({ ok: true, outcome: "changed_since" });
    // The source changed since the card: refused.
    expect(await setupListRuntimes(actions(), now({ taught: vi.fn(async () => at.slice(1)) })).copy_class_subjects!.carryOut(COPY, CTX)).toMatchObject({ ok: false, reason: "changed_since" });
  });
});

describe("a Section a child is planned to move to counts as holding something, so Undo leaves it (#1644)", () => {
  it.each([
    ["a move is waiting", [{ id: "p1" }], true],
    ["nothing is in it", [], false],
  ])("when %s", async (_, plans, held) => {
    const db = createMockSupabase({ responses: { "section_move_plans.select": { data: plans } } });
    expect(await REAL_LIST_NOW.sectionsHeld(db as never, ["sec-1"])).toBe(held);
    const asked = db.callsFor("section_move_plans");
    expect(asked.filter((c) => c.method === "in").map((c) => c.args)).toEqual([["to_section_id", ["sec-1"]]]);
    expect(asked.filter((c) => c.method === "eq").map((c) => c.args)).toEqual([["status", "waiting"]]);
  });
});
