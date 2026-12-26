import { describe, expect, it, vi } from "vitest";
import type { Way } from "../changes/setup-lists";
import type { ServerSupabase, StaffToolContext, StaffWho } from "./context";
import type { SetupClass, SetupSection, SetupSession } from "./setup";
import { setupListTools, usualIndex, type SetupListReads, type SetupSubject, type SetupTaught } from "./setup-lists";
import type { AnyRahatTool } from "./shape";

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const ADMIN: StaffWho = { admin: true, codes: ["setup.school"] };
const TEACHER: StaffWho = { admin: false, codes: ["attendance.take"] };
const ctxFor = (who: StaffWho): StaffToolContext => ({ db: {} as ServerSupabase, userId: "user-sharma", schoolId: uid(1), slug: "dev-school", today: "2026-11-05", sections: async () => [], who });

const NOW: SetupSession = { id: uid(26), name: "2026-27", startsOn: "2026-04-01", endsOn: "2027-03-31", current: true, terms: [], hasSections: true, hasSubjects: true };
const PAST: SetupSession = { id: uid(25), name: "2025-26", startsOn: "2025-04-01", endsOn: "2026-03-31", current: false, terms: [], hasSections: true, hasSubjects: true };
const CLASSES: SetupClass[] = [
  { id: uid(10), name: "Nursery", shortName: "Nursery", standardLevel: -2 },
  { id: uid(11), name: "Class I", shortName: "1", standardLevel: 1 },
  { id: uid(12), name: "Class II", shortName: "2", standardLevel: 2 },
  { id: uid(13), name: "Class III", shortName: "3", standardLevel: 3 },
];
const SECTIONS: SetupSection[] = [{ id: uid(41), classId: uid(11), name: "A", capacity: 30 }];
const SUBJECTS: SetupSubject[] = [
  { id: uid(71), name: "Mathematics", shortName: "Maths", archived: false },
  { id: uid(72), name: "Sanskrit", shortName: null, archived: false },
  { id: uid(73), name: "Drawing", shortName: null, archived: true },
  { id: uid(74), name: "Robotics", shortName: null, archived: false },
];
const WHOLE: Way = { taught: "whole_section", choice: null };
const LANG: Way = { taught: "by_choice", choice: "Second language" };
const TAUGHT: SetupTaught[] = [
  { classId: uid(11), sessionId: uid(26), subjectId: uid(71), way: WHOLE },
  { classId: uid(11), sessionId: uid(26), subjectId: uid(72), way: LANG },
  { classId: uid(12), sessionId: uid(26), subjectId: uid(71), way: WHOLE },
  { classId: uid(11), sessionId: uid(25), subjectId: uid(73), way: WHOLE },
];

function reads(over: Partial<SetupListReads> = {}): SetupListReads {
  return {
    sessions: vi.fn(async () => [NOW, PAST]),
    classes: vi.fn(async () => CLASSES),
    sections: vi.fn(async () => SECTIONS),
    classWord: vi.fn(async () => "Class" as const),
    subjects: vi.fn(async () => SUBJECTS),
    taught: vi.fn(async () => TAUGHT),
    ...over,
  };
}

const named = (tools: AnyRahatTool[], name: string) => tools.find((t) => t.name === name)!;
const run = (tools: AnyRahatTool[], name: string, input: unknown) => named(tools, name).run(named(tools, name).input.parse(input), undefined);
const asAdmin = (r: SetupListReads = reads()) => setupListTools(ctxFor(ADMIN), r);

const BULK = { what: "usual_classes", session: null, classNames: null, sectionNames: null, word: null, numbers: null, from: null, to: null };
const SUBJECT = { do: "add", subject: null, names: null, name: null, shortName: null };
const TAUGHT_ASK = { do: "set", session: null, className: null, subjects: null, toClasses: null };

describe("Rahat's School set-up, part 1's second half", () => {
  it("is the admin's: anyone else gets no card", async () => {
    const tools = setupListTools(ctxFor(TEACHER), reads());
    for (const [name, input] of [
      ["add_in_bulk", BULK],
      ["school_subjects", { session: null, className: null }],
      ["change_subject", { ...SUBJECT, names: ["Robotics"] }],
      ["class_subjects", TAUGHT_ASK],
    ] as const) {
      const out = await run(tools, name, input);
      expect(out.card, name).toBeUndefined();
      expect(out.output, name).toMatchObject({ notForThisPerson: expect.stringContaining("admin") });
    }
  });

  it("finds a place in the usual list the way the admin says it", () => {
    expect(usualIndex("Nursery")).toBe(0);
    expect(usualIndex("ukg")).toBe(2);
    expect(usualIndex("Class 5")).toBe(7);
    expect(usualIndex("V")).toBe(7);
    expect(usualIndex("Grade XII")).toBe(14);
    expect(usualIndex("Playgroup")).toBeNull();
  });

  it("proposes the usual Classes the school doesn't have yet, asking first how they are written", async () => {
    const ask = await run(asAdmin(), "add_in_bulk", BULK);
    expect(ask.card).toBeUndefined();
    expect(ask.line).toBe("Which way of writing?");

    const out = await run(asAdmin(), "add_in_bulk", { ...BULK, numbers: "roman_names_number_labels", from: "Nursery", to: "Class V" });
    expect(out.card).toMatchObject({
      tool: "add_usual_classes",
      title: "Add 4 of the usual Classes",
      cannotUndo: false,
      proposal: { schoolId: uid(1), word: "Class", fromIndex: 0, toIndex: 7, names: ["LKG", "UKG", "Class IV", "Class V"], skipped: ["Nursery", "Class I", "Class II", "Class III"], wordFrom: null },
    });
  });

  it("says when the usual Classes change the school's word for Class", async () => {
    const out = await run(asAdmin(), "add_in_bulk", { ...BULK, word: "Grade", numbers: "numbers", from: "Class IV", to: "4" });
    expect(out.card?.proposal).toMatchObject({ word: "Grade", names: ["Grade 4"], wordFrom: "Class" });
    const all = await run(asAdmin(), "add_in_bulk", { ...BULK, numbers: "roman", from: "Class I", to: "Class III" });
    expect(all.line).toBe("Already there");
  });

  it("gives several Classes the same Sections, only Classes with none yet", async () => {
    const ask = await run(asAdmin(), "add_in_bulk", { ...BULK, what: "sections", classNames: ["Class II", "Class III"] });
    expect(ask.line).toBe("Which Sections?");
    const out = await run(asAdmin(), "add_in_bulk", { ...BULK, what: "sections", classNames: ["Class II", "3"], sectionNames: ["A", "B"] });
    expect(out.card).toMatchObject({
      tool: "add_sections_to_classes",
      title: "Add Sections to several Classes in 2026-27",
      proposal: { sessionId: uid(26), classes: [{ id: uid(12) }, { id: uid(13) }], names: ["A", "B"] },
    });
    // Every Class with none yet, when the admin names none.
    const every = await run(asAdmin(), "add_in_bulk", { ...BULK, what: "sections", sectionNames: [] });
    expect(every.card?.proposal).toMatchObject({ classes: [{ name: "Nursery" }, { name: "Class II" }, { name: "Class III" }], names: [] });
    const held = await run(asAdmin(), "add_in_bulk", { ...BULK, what: "sections", classNames: ["Class I"], sectionNames: ["B"] });
    expect(held.line).toBe("Already have Sections");
    const twice = await run(asAdmin(), "add_in_bulk", { ...BULK, what: "sections", classNames: ["Class II"], sectionNames: ["A", "a"] });
    expect(twice.line).toBe("Names not right");
  });

  it("asks for the first and last Class when the usual Classes are asked for by name, never adds them all", async () => {
    const out = await run(asAdmin(), "add_in_bulk", { ...BULK, numbers: "roman", classNames: ["Class I", "Class II"] });
    expect(out.card).toBeUndefined();
    expect(out.line).toBe("Which part of the list?");
  });

  it("asks which Classes get the Sections when only a first and last Class are named, never every Class", async () => {
    for (const part of [{ from: "Class II", to: "Class III" }, { from: "Class II" }, { to: "Class III" }]) {
      const out = await run(asAdmin(), "add_in_bulk", { ...BULK, what: "sections", sectionNames: ["A"], ...part });
      expect(out.card, JSON.stringify(part)).toBeUndefined();
      expect(out.line).toBe("Which Classes?");
    }
  });

  it("reads the school's subjects and how a Class is taught them", async () => {
    const out = await run(asAdmin(), "school_subjects", { session: null, className: "Class I" });
    expect(out.output).toEqual({
      subjects: [
        { name: "Mathematics", shortName: "Maths", classesTaughtIt: 2 },
        { name: "Sanskrit", classesTaughtIt: 1 },
        { name: "Drawing", noLongerOffered: true, classesTaughtIt: 0 },
        { name: "Robotics", classesTaughtIt: 0 },
      ],
      session: "2026-27",
      className: "Class I",
      taughtInThisClass: ["Mathematics: taught to the whole Section", "Sanskrit: chosen by each child, in the choice Second language"],
    });
  });

  it("proposes subjects to add, leaving out those already on the list", async () => {
    const out = await run(asAdmin(), "change_subject", { ...SUBJECT, names: ["Computer Science", "maths", "mathematics", "Drawing"] });
    expect(out.card).toMatchObject({ tool: "add_subjects", title: "Add 2 subjects", proposal: { names: ["Computer Science", "maths"], alreadyListed: ["Mathematics"], noLongerOffered: ["Drawing"] } });
    const none = await run(asAdmin(), "change_subject", { ...SUBJECT, names: ["Mathematics"] });
    expect(none.line).toBe("Already there");
  });

  it("finds a subject by its name or short name for each of its steps", async () => {
    const edit = await run(asAdmin(), "change_subject", { ...SUBJECT, do: "edit", subject: "maths", name: "Maths and Mental Maths" });
    expect(edit.card).toMatchObject({ tool: "edit_subject", proposal: { subjectId: uid(71), before: { name: "Mathematics", shortName: "Maths" }, name: "Maths and Mental Maths", shortName: "Maths" } });
    const clash = await run(asAdmin(), "change_subject", { ...SUBJECT, do: "edit", subject: "Robotics", name: "drawing" });
    expect(clash.line).toBe("Already there");

    // Taught somewhere: it stays; only one never taught is removed, with no Undo.
    expect((await run(asAdmin(), "change_subject", { ...SUBJECT, do: "remove", subject: "Sanskrit" })).line).toBe("It is taught");
    expect((await run(asAdmin(), "change_subject", { ...SUBJECT, do: "remove", subject: "Robotics" })).card).toMatchObject({ tool: "remove_subject", cannotUndo: true });

    // Still taught this session: not stopped yet. Only taught in a past one: stopped.
    expect((await run(asAdmin(), "change_subject", { ...SUBJECT, do: "stop", subject: "Sanskrit" })).line).toBe("Still taught");
    expect((await run(asAdmin(), "change_subject", { ...SUBJECT, do: "stop", subject: "Robotics" })).card).toMatchObject({ tool: "stop_subject", cannotUndo: false });
    expect((await run(asAdmin(), "change_subject", { ...SUBJECT, do: "stop", subject: "Drawing" })).line).toBe("Already stopped");
    expect((await run(asAdmin(), "change_subject", { ...SUBJECT, do: "restore", subject: "Drawing" })).card).toMatchObject({ tool: "restore_subject", proposal: { subjectId: uid(73), name: "Drawing" } });
    expect((await run(asAdmin(), "change_subject", { ...SUBJECT, do: "restore", subject: "Nature study" })).line).toBe("Which subject?");
  });

  it("proposes how a Class is taught its subjects, with no Undo when it ends a subject's teaching", async () => {
    const add = await run(asAdmin(), "class_subjects", { ...TAUGHT_ASK, className: "Class II", subjects: [{ subject: "Sanskrit", taught: "by_choice", choice: "Second language" }, { subject: "Maths", taught: "whole_section", choice: null }] });
    // Mathematics is taught that way already, so only Sanskrit changes.
    expect(add.card).toMatchObject({
      tool: "set_class_subjects",
      title: "Set Class II's subjects in 2026-27",
      cannotUndo: false,
      proposal: { classId: uid(12), entries: [{ subjectId: uid(72), before: { taught: "not_taught", choice: null }, after: LANG }] },
    });
    const away = await run(asAdmin(), "class_subjects", { ...TAUGHT_ASK, className: "Class I", subjects: [{ subject: "Sanskrit", taught: "not_taught", choice: null }] });
    expect(away.card).toMatchObject({ cannotUndo: true });
    expect((await run(asAdmin(), "class_subjects", { ...TAUGHT_ASK, className: "Class I", subjects: [{ subject: "Robotics", taught: "by_choice", choice: null }] })).line).toBe("Which choice?");
    expect((await run(asAdmin(), "class_subjects", { ...TAUGHT_ASK, className: "Class III", subjects: [{ subject: "Drawing", taught: "whole_section", choice: null }] })).line).toBe("Not offered");
    expect((await run(asAdmin(), "class_subjects", { ...TAUGHT_ASK, className: "Class I", subjects: [{ subject: "sanskrit", taught: "by_choice", choice: "second language" }] })).line).toBe("Nothing to change");
  });

  it("proposes copying a Class's subjects onto others", async () => {
    const out = await run(asAdmin(), "class_subjects", { ...TAUGHT_ASK, do: "copy", className: "Class I", toClasses: ["Class II", "Class III"] });
    expect(out.card).toMatchObject({
      tool: "copy_class_subjects",
      title: "Copy Class I's subjects",
      cannotUndo: false,
      proposal: {
        fromId: uid(11),
        source: [{ subjectId: uid(71), way: WHOLE }, { subjectId: uid(72), way: LANG }],
        targets: [{ id: uid(12), before: [{ subjectId: uid(71), way: WHOLE }] }, { id: uid(13), before: [] }],
      },
    });
    // Class II loses Mathematics when Class III, with none, is copied onto it.
    const away = await run(asAdmin(), "class_subjects", { ...TAUGHT_ASK, do: "copy", className: "Class III", toClasses: ["Class II"] });
    expect(away.card).toMatchObject({ cannotUndo: true });
    expect((await run(asAdmin(), "class_subjects", { ...TAUGHT_ASK, do: "copy", className: "Class I", toClasses: ["1"] })).line).toBe("Onto itself");
  });
});
