/**
 * The admin's School set-up, part 1's second half (the Rahat bar, pull
 * request 13; docs/school-architecture.md, parts 5 and 6): the usual Classes
 * added in one go, the same Sections given to several Classes at once, a
 * read of the school's subjects and how a Class is taught them, and cards
 * for the subjects page's own steps.
 *
 * "Give Classes I to V Sections A and B" proposes the card "Add Sections to
 * several Classes in 2026-27", which changes nothing until the admin presses
 * Approve (lib/agent/changes/setup-lists.ts and ./setup-lists-run.ts there).
 *
 * School set-up is the admin's, as its pages are: anyone else is told so
 * plainly. Every read and every change runs under the admin's own sign-in.
 * Staff and post titles come next; teaching, Class teachers, kinds,
 * abilities and settings with part 2.
 *
 * The reads are handed in, so the tests run without a database.
 */

import { z } from "zod";
import { checkSectionNameList } from "@/app/[school]/admin/classes/helpers";
import { parseSubjectList, sessionNotEnded, sortNewSubjects } from "@/app/[school]/admin/subjects/logic";
import { classNumeral, NUMBER_STYLES, usualClasses, type NumberStyle } from "@/lib/school/usual-classes";
import { readSchoolSettings } from "@/lib/settings/read";
import { CLASS_WORDS, type ClassWord } from "@/lib/settings/registry";
import { readData } from "@/lib/supabase/read-guard";
import {
  ADD_SECTIONS_TOOL,
  ADD_SUBJECTS_TOOL,
  ADD_USUAL_CLASSES_TOOL,
  ClassSubjectsCopy,
  ClassSubjectsSet,
  COPY_CLASS_SUBJECTS_TOOL,
  copyEndsTeaching,
  EDIT_SUBJECT_TOOL,
  endsTeaching,
  listed,
  REMOVE_SUBJECT_TOOL,
  RESTORE_SUBJECT_TOOL,
  SectionsForClasses,
  SET_CLASS_SUBJECTS_TOOL,
  SETUP_LIST_TITLES,
  STOP_SUBJECT_TOOL,
  styleWords,
  SubjectEdit,
  SubjectRef,
  SubjectsAdd,
  UsualClasses,
  usualToAdd,
  wayWords,
  type Taught,
  type Way,
} from "../changes/setup-lists";
import type { StaffToolContext } from "./context";
import { classNamed } from "./office";
import { card, not, notTheAdmin, REAL_SETUP_READS, SESSION, sessionNamed, squash, type SetupReads, type SetupSession } from "./setup";
import type { AnyRahatTool, RahatTool, ToolOutcome } from "./shape";

export type SetupSubject = { id: string; name: string; shortName: string | null; archived: boolean };
/** A subject taught in a Class in a session, in the school's words. */
export type SetupTaught = { classId: string; sessionId: string; subjectId: string; way: Way };

export type SetupListReads = Pick<SetupReads, "sessions" | "classes" | "sections"> & {
  /** The school's word for Class ("Class", "Grade" or "Standard"). */
  classWord(ctx: StaffToolContext): Promise<ClassWord>;
  /** The school's subjects, offered or not. */
  subjects(ctx: StaffToolContext): Promise<SetupSubject[]>;
  /** Every subject taught in every Class, in every session. */
  taught(ctx: StaffToolContext): Promise<SetupTaught[]>;
};

export const REAL_SETUP_LIST_READS: SetupListReads = {
  sessions: REAL_SETUP_READS.sessions,
  classes: REAL_SETUP_READS.classes,
  sections: REAL_SETUP_READS.sections,
  async classWord(ctx) {
    return (await readSchoolSettings(ctx.db, ctx.schoolId)).termForClass;
  },
  async subjects(ctx) {
    const rows = readData(await ctx.db.from("subjects").select("id, name, short_name, archived_at").eq("school_id", ctx.schoolId).order("name")) ?? [];
    return rows.map((s) => ({ id: s.id, name: s.name, shortName: s.short_name, archived: s.archived_at !== null }));
  },
  async taught(ctx) {
    const rows = readData(await ctx.db.from("class_subjects").select("class_level_id, session_id, subject_id, taught_to, choice_block").eq("school_id", ctx.schoolId)) ?? [];
    return rows.map((r) => ({
      classId: r.class_level_id,
      sessionId: r.session_id,
      subjectId: r.subject_id,
      way: r.taught_to === "by_choice" ? { taught: "by_choice" as const, choice: r.choice_block ?? "" } : { taught: "whole_section" as const, choice: null },
    }));
  },
};

const NOT_TAUGHT: Way = { taught: "not_taught", choice: null };
/** The same way, a choice's name in any case: the page keeps the spelling the Class already uses. */
const sameWay = (a: Way, b: Way) => a.taught === b.taught && (a.choice ?? "").toLowerCase() === (b.choice ?? "").toLowerCase();

const USUAL = usualClasses("Class", "roman");

/** A place in the usual list, Nursery (0) to Class XII (14), as the admin names it ("UKG", "Class 5", "V", "Grade XII"). */
export function usualIndex(asked: string): number | null {
  const key = squash(asked).replace(/^(class|grade|standard|std)/, "");
  const i = USUAL.findIndex((c) => (c.standardLevel <= 0 ? squash(c.name) === key : key === String(c.standardLevel) || key === squash(classNumeral(c.standardLevel, "roman"))));
  return i < 0 ? null : i;
}

const NAME = z.string().trim().min(1).max(60);

export function setupListTools(ctx: StaffToolContext, reads: SetupListReads = REAL_SETUP_LIST_READS): AnyRahatTool[] {
  const subjectNamed = (all: readonly SetupSubject[], asked: string) => {
    const key = squash(asked);
    const found = all.filter((s) => squash(s.name) === key || (s.shortName !== null && squash(s.shortName) === key));
    return found.length === 1 ? found[0]! : null;
  };
  const noSubject = (all: readonly SetupSubject[], asked: string | null): ToolOutcome => ({
    output: { notFound: asked ? `No subject called "${asked}".` : "Ask the admin which subject.", subjects: all.map((s) => s.name) },
    line: "Which subject?",
  });
  const noClass = (classes: readonly { name: string }[], asked: string | null): ToolOutcome => ({
    output: { notFound: asked ? `No Class called "${asked}".` : "Ask the admin which Class.", classes: classes.map((c) => c.name) },
    line: "Which Class?",
  });

  type BulkAsk = {
    what: "usual_classes" | "sections";
    session: string | null;
    classNames: string[] | null;
    sectionNames: string[] | null;
    word: ClassWord | null;
    numbers: NumberStyle | null;
    from: string | null;
    to: string | null;
  };

  const inBulk: RahatTool<BulkAsk> = {
    name: "add_in_bulk",
    does: "draft",
    description: [
      "Proposes, as a card, one of School set-up's shortcuts for setting up many at once.",
      'usual_classes adds the usual Classes, Nursery, LKG, UKG and Class I to Class XII (or the part from "from" to "to", such as "Class I" to "Class V"), leaving alone any the school already has. word is the school\'s word for Class (null keeps the school\'s own); numbers is how they are written: "roman_names_number_labels" (Class VIII with Sections 8-A), "roman" (Class VIII with VIII-A) or "numbers" (Class 8 with 8-A); ask the admin when they did not say.',
      "sections gives each of several Classes the same Sections in a session (the current one unless named): sectionNames such as [\"A\", \"B\", \"C\"], or [] for one Section with no name each. classNames are the Classes, or null for every Class with no Sections yet in that session; only Classes with no Sections in the session can be given them this way.",
      "It changes nothing until the admin presses Approve; Undo takes away what it added, unless something was put on it since. Only for the school's admin.",
    ].join(" "),
    input: z.object({
      what: z.enum(["usual_classes", "sections"]),
      session: SESSION.nullable(),
      classNames: z.array(z.string().trim().min(1).max(40)).max(40).nullable(),
      sectionNames: z.array(z.string().trim().min(1).max(20)).max(26).nullable(),
      word: z.enum(CLASS_WORDS).nullable(),
      numbers: z.enum(NUMBER_STYLES as unknown as [NumberStyle, ...NumberStyle[]]).nullable(),
      from: z.string().trim().min(1).max(40).nullable(),
      to: z.string().trim().min(1).max(40).nullable(),
    }),
    async run(a) {
      const no = notTheAdmin(ctx);
      if (no) return no;
      if (a.what === "usual_classes") {
        // The usual list is read from from and to alone: names dropped here would add all of it (#1557).
        if (a.classNames?.length) return not("Ask the admin for the first and last Class of the usual list to add, and give them in from and to.", "Which part of the list?");
        const [classes, schoolWord] = await Promise.all([reads.classes(ctx), reads.classWord(ctx)]);
        const word = a.word ?? schoolWord;
        if (!a.numbers) {
          return not(`Ask the admin how the Classes are written: ${NUMBER_STYLES.map((s) => styleWords(word, s)).join("; or ")}.`, "Which way of writing?");
        }
        const fromIndex = a.from ? usualIndex(a.from) : 0;
        const toIndex = a.to ? usualIndex(a.to) : USUAL.length - 1;
        if (fromIndex === null || toIndex === null) return not(`The usual list runs ${USUAL.map((c) => c.name).join(", ")}: ask the admin where to start and stop.`, "Which part of the list?");
        if (fromIndex > toIndex) return not("The part of the list starts after it ends: ask the admin.", "Which part of the list?");
        const names = usualToAdd(word, a.numbers, fromIndex, toIndex, classes);
        if (names.length === 0) return not("The school already has every one of those Classes.", "Already there");
        const chosen = usualClasses(word, a.numbers).slice(fromIndex, toIndex + 1).map((c) => c.name);
        const p = UsualClasses.safeParse({
          schoolId: ctx.schoolId,
          word,
          style: a.numbers,
          fromIndex,
          toIndex,
          names,
          skipped: chosen.filter((c) => !names.includes(c)),
          wordFrom: word !== schoolWord ? schoolWord : null,
        });
        if (!p.success) return not("This could not be put on a card.", "Nothing to propose");
        return card(ADD_USUAL_CLASSES_TOOL, SETUP_LIST_TITLES.addUsualClasses(names.length), p.data, false, `add ${listed(names, 3)}`);
      }

      // from and to are the usual list's: dropped here, the card would give every Class Sections (#1557).
      if ((a.from || a.to) && !a.classNames?.length) return not("Ask the admin which Classes get the Sections, and name each in classNames.", "Which Classes?");
      const [all, classes] = await Promise.all([reads.sessions(ctx), reads.classes(ctx)]);
      const s = sessionNamed(all, a.session);
      if (!("id" in s)) return s;
      const held = new Set((await reads.sections(ctx, s.id)).map((x) => x.classId));
      let chosen = classes.filter((c) => !held.has(c.id));
      if (a.classNames) {
        const found = a.classNames.map((n) => ({ asked: n, k: classNamed(classes, n) }));
        const missing = found.find((f) => !f.k);
        if (missing) return noClass(classes, missing.asked);
        chosen = [...new Map(found.map((f) => [f.k!.id, f.k!])).values()];
        const already = chosen.filter((c) => held.has(c.id));
        if (already.length > 0) {
          return not(`${listed(already.map((c) => c.name))} already ${already.length === 1 ? "has" : "have"} Sections in ${s.name}: add a Section to ${already.length === 1 ? "it" : "each"} one at a time.`, "Already have Sections");
        }
      }
      if (chosen.length === 0) return not(`Every Class already has Sections in ${s.name}.`, "Nothing to add");
      if (a.sectionNames === null) return not("Ask the admin which Sections each Class gets, such as A, B and C, or one Section with no name each.", "Which Sections?");
      const list = checkSectionNameList(a.sectionNames);
      if (!list.ok) {
        const why = list.reason === "duplicate" ? `${list.name} is named twice` : list.reason === "too_long" ? `${list.name} is too long for a Section's name` : "that is more Sections than one Class takes at once";
        return not(`Those Sections' names can't be used: ${why}.`, "Names not right");
      }
      const p = SectionsForClasses.safeParse({ sessionId: s.id, session: s.name, classes: chosen.map((c) => ({ id: c.id, name: c.name, shortName: c.shortName })), names: list.names });
      if (!p.success) return not("This could not be put on a card.", "Nothing to propose");
      return card(ADD_SECTIONS_TOOL, SETUP_LIST_TITLES.addSections(s.name), p.data, false, `add Sections to ${listed(chosen.map((c) => c.name), 3)}`);
    },
  };

  const schoolSubjects: RahatTool<{ session: string | null; className: string | null }> = {
    name: "school_subjects",
    does: "read",
    description:
      "The school's list of subjects as School set-up holds it: each with its short name, whether the school still offers it, and how many Classes are taught it in the session asked (the current one by default). With className, how that Class is taught each of its subjects in the session: to the whole Section, or chosen by each child in a named choice. Only for the school's admin.",
    input: z.object({
      session: SESSION.nullable().describe('The session as the school names it ("2026-27"), or null for the current one'),
      className: z.string().trim().min(1).max(40).nullable(),
    }),
    async run(a) {
      const no = notTheAdmin(ctx);
      if (no) return no;
      const [all, subjects, taught, classes] = await Promise.all([reads.sessions(ctx), reads.subjects(ctx), reads.taught(ctx), reads.classes(ctx)]);
      const s = sessionNamed(all, a.session);
      if (!("id" in s)) return s;
      const inSession = taught.filter((t) => t.sessionId === s.id);
      const list = subjects.map((x) => ({
        name: x.name,
        ...(x.shortName ? { shortName: x.shortName } : {}),
        ...(x.archived ? { noLongerOffered: true } : {}),
        classesTaughtIt: inSession.filter((t) => t.subjectId === x.id).length,
      }));
      if (!a.className) return { output: { subjects: list, session: s.name }, line: `${subjects.length} subjects` };
      const k = classNamed(classes, a.className);
      if (!k) return noClass(classes, a.className);
      const own = inSession.filter((t) => t.classId === k.id);
      return {
        output: {
          subjects: list,
          session: s.name,
          className: k.name,
          taughtInThisClass: own.map((t) => `${subjects.find((x) => x.id === t.subjectId)?.name ?? "A subject"}: ${wayWords(t.way)}`),
        },
        line: `${k.name}: ${own.length} subjects`,
      };
    },
  };

  type SubjectAsk = { do: "add" | "edit" | "remove" | "stop" | "restore"; subject: string | null; names: string[] | null; name: string | null; shortName: string | null };

  const changeSubject: RahatTool<SubjectAsk> = {
    name: "change_subject",
    does: "draft",
    description: [
      "Proposes, as a card, one of School set-up's steps on the school's list of subjects: add subjects (names, in the school's own words), edit one's name or short name, remove one added by mistake (only one no Class has ever been taught), stop offering one the school no longer teaches (it stays where it was taught in past sessions), or offer one again.",
      "subject is the existing subject's name or short name, for edit, remove, stop and restore. For edit, give only what changes. It changes nothing until the admin presses Approve; a removal cannot be undone, the rest can. Only for the school's admin.",
    ].join(" "),
    input: z.object({
      do: z.enum(["add", "edit", "remove", "stop", "restore"]),
      subject: NAME.nullable(),
      names: z.array(NAME).max(100).nullable(),
      name: NAME.nullable(),
      shortName: z.string().trim().min(1).max(12).nullable(),
    }),
    async run(a) {
      const no = notTheAdmin(ctx);
      if (no) return no;
      const subjects = await reads.subjects(ctx);
      if (a.do === "add") {
        const parsed = parseSubjectList((a.names ?? []).join("\n"));
        if (!parsed.ok) return not(parsed.reason === "too_long" ? `${parsed.name} is too long for a subject's name.` : parsed.reason === "too_many" ? "That is more subjects than can be added at once." : "Ask the admin which subjects to add.", "Which subjects?");
        const sorted = sortNewSubjects(parsed.names, subjects.map((s) => ({ name: s.name, archived_at: s.archived ? "yes" : null })));
        if (sorted.toAdd.length === 0) {
          return not(`The school's list already has ${listed([...sorted.alreadyListed, ...sorted.noLongerOffered])}${sorted.noLongerOffered.length > 0 ? `; ${listed(sorted.noLongerOffered)} can be offered again` : ""}.`, "Already there");
        }
        const p = SubjectsAdd.safeParse({ schoolId: ctx.schoolId, names: sorted.toAdd, alreadyListed: sorted.alreadyListed, noLongerOffered: sorted.noLongerOffered });
        if (!p.success) return not("This could not be put on a card.", "Nothing to propose");
        return card(ADD_SUBJECTS_TOOL, SETUP_LIST_TITLES.addSubjects(sorted.toAdd.length), p.data, false, `add ${listed(sorted.toAdd, 3)}`);
      }
      const x = a.subject ? subjectNamed(subjects, a.subject) : null;
      if (!x) return noSubject(subjects, a.subject);
      if (a.do === "edit") {
        const twin = a.name ? subjects.find((y) => y.id !== x.id && squash(y.name) === squash(a.name!)) : undefined;
        if (twin) return not(`The school already has a subject called ${twin.name}${twin.archived ? ", no longer offered" : ""}.`, "Already there");
        const p = SubjectEdit.safeParse({ subjectId: x.id, before: { name: x.name, shortName: x.shortName }, name: a.name ?? x.name, shortName: a.shortName ?? x.shortName });
        if (!p.success) return not(`That leaves ${x.name} as it is.`, "Nothing to change");
        return card(EDIT_SUBJECT_TOOL, SETUP_LIST_TITLES.editSubject(x.name), p.data, false, `change ${x.name}`);
      }
      const ref = SubjectRef.parse({ subjectId: x.id, name: x.name });
      if (a.do === "restore") {
        if (!x.archived) return not(`${x.name} is offered already.`, "Already offered");
        return card(RESTORE_SUBJECT_TOOL, SETUP_LIST_TITLES.restoreSubject(x.name), ref, false, `offer ${x.name} again`);
      }
      const [taught, sessions] = await Promise.all([reads.taught(ctx), reads.sessions(ctx)]);
      const taughtIn = new Set(taught.filter((t) => t.subjectId === x.id).map((t) => t.sessionId));
      if (a.do === "remove") {
        if (taughtIn.size > 0) return not(`${x.name} is taught in Classes, so it stays on the list. Stop offering it instead, once its sessions have ended.`, "It is taught");
        return card(REMOVE_SUBJECT_TOOL, SETUP_LIST_TITLES.removeSubject(x.name), ref, true, `remove ${x.name}`);
      }
      if (x.archived) return not(`${x.name} is no longer offered already.`, "Already stopped");
      const open = sessions.filter((s) => taughtIn.has(s.id) && sessionNotEnded(s.endsOn, ctx.today)).map((s) => s.name);
      if (open.length > 0) return not(`${x.name} is still taught in ${listed(open)}, which ${open.length === 1 ? "hasn't" : "haven't"} ended: take it away from those Classes first.`, "Still taught");
      return card(STOP_SUBJECT_TOOL, SETUP_LIST_TITLES.stopSubject(x.name), ref, false, `stop offering ${x.name}`);
    },
  };

  type ClassSubjectsAsk = {
    do: "set" | "copy";
    session: string | null;
    className: string | null;
    subjects: { subject: string; taught: Taught; choice: string | null }[] | null;
    toClasses: string[] | null;
  };

  const classSubjects: RahatTool<ClassSubjectsAsk> = {
    name: "class_subjects",
    does: "draft",
    description: [
      "Proposes, as a card, how a Class is taught its subjects in a session (the current one unless named), as School set-up's subjects page sets it.",
      'set: for className, each subject named in subjects is "whole_section" (taught to the whole Section), "by_choice" (chosen by each child; choice names the choice it is an option of, such as "Second language") or "not_taught" (taken away from the Class); subjects not named stay as they are.',
      "copy: each of toClasses gets exactly className's subjects, taught the same way, in place of its own.",
      "It changes nothing until the admin presses Approve. Undo puts it back, except when the card takes a subject away from a Class or stops teaching it to the whole Section, which ends its teachers' teaching of it there. Only for the school's admin.",
    ].join(" "),
    input: z.object({
      do: z.enum(["set", "copy"]),
      session: SESSION.nullable(),
      className: z.string().trim().min(1).max(40).nullable(),
      subjects: z
        .array(z.object({ subject: NAME, taught: z.enum(["whole_section", "by_choice", "not_taught"]), choice: z.string().trim().min(1).max(40).nullable() }))
        .max(60)
        .nullable(),
      toClasses: z.array(z.string().trim().min(1).max(40)).max(40).nullable(),
    }),
    async run(a) {
      const no = notTheAdmin(ctx);
      if (no) return no;
      const [all, classes, subjects, taught] = await Promise.all([reads.sessions(ctx), reads.classes(ctx), reads.subjects(ctx), reads.taught(ctx)]);
      const s: SetupSession | ToolOutcome = sessionNamed(all, a.session);
      if (!("id" in s)) return s;
      const k = a.className ? classNamed(classes, a.className) : null;
      if (!k) return noClass(classes, a.className);
      const rowsOf = (classId: string) => taught.filter((t) => t.sessionId === s.id && t.classId === classId);
      const nameOf = (id: string) => subjects.find((x) => x.id === id)?.name ?? "A subject";

      if (a.do === "set") {
        if (!a.subjects || a.subjects.length === 0) return not(`Ask the admin which subjects ${k.name} is taught, and how.`, "Which subjects?");
        const own = rowsOf(k.id);
        const entries: { subjectId: string; subject: string; before: Way; after: Way }[] = [];
        for (const asked of a.subjects) {
          const x = subjectNamed(subjects, asked.subject);
          if (!x) return noSubject(subjects, asked.subject);
          if (asked.taught === "by_choice" && !asked.choice) return not(`Ask the admin which choice ${x.name} is an option of in ${k.name}, such as Second language.`, "Which choice?");
          const before = own.find((r) => r.subjectId === x.id)?.way ?? NOT_TAUGHT;
          const after: Way = asked.taught === "by_choice" ? { taught: "by_choice", choice: asked.choice } : { taught: asked.taught, choice: null };
          if (after.taught !== "not_taught" && x.archived && before.taught === "not_taught") return not(`${x.name} is no longer offered: offer it again first.`, "Not offered");
          if (sameWay(before, after) || entries.some((e) => e.subjectId === x.id)) continue;
          entries.push({ subjectId: x.id, subject: x.name, before, after });
        }
        if (entries.length === 0) return not(`That is how ${k.name} is taught them already.`, "Nothing to change");
        const p = ClassSubjectsSet.safeParse({ sessionId: s.id, session: s.name, classId: k.id, className: k.name, entries });
        if (!p.success) return not("This could not be put on a card.", "Nothing to propose");
        return card(SET_CLASS_SUBJECTS_TOOL, SETUP_LIST_TITLES.setClassSubjects(k.name, s.name), p.data, p.data.entries.some((e) => endsTeaching(e.before, e.after)), `set ${k.name}'s subjects`);
      }

      if (!a.toClasses || a.toClasses.length === 0) return not(`Ask the admin which Classes get ${k.name}'s subjects.`, "Which Classes?");
      const targets: { id: string; name: string }[] = [];
      for (const asked of a.toClasses) {
        const t = classNamed(classes, asked);
        if (!t) return noClass(classes, asked);
        if (t.id === k.id) return not(`${k.name} can't be copied onto itself.`, "Onto itself");
        if (!targets.some((x) => x.id === t.id)) targets.push(t);
      }
      const ref = (r: { subjectId: string; way: Way }) => ({ subjectId: r.subjectId, subject: nameOf(r.subjectId), way: r.way });
      const source = rowsOf(k.id).map(ref);
      for (const x of subjects.filter((y) => y.archived && source.some((r) => r.subjectId === y.id))) {
        if (!targets.every((t) => rowsOf(t.id).some((r) => r.subjectId === x.id))) return not(`${x.name} is no longer offered, so it can't be newly set in a Class: offer it again first.`, "Not offered");
      }
      const withBefore = targets.map((t) => ({ id: t.id, name: t.name, before: rowsOf(t.id).map(ref) }));
      const alike = (t: (typeof withBefore)[number]) => t.before.length === source.length && source.every((r) => t.before.some((b) => b.subjectId === r.subjectId && sameWay(b.way, r.way)));
      if (withBefore.every(alike)) return not(`${listed(targets.map((t) => t.name))} already ${targets.length === 1 ? "has" : "have"} exactly ${k.name}'s subjects.`, "Nothing to change");
      const p = ClassSubjectsCopy.safeParse({ sessionId: s.id, session: s.name, fromId: k.id, fromName: k.name, source, targets: withBefore });
      if (!p.success) return not("This could not be put on a card.", "Nothing to propose");
      return card(COPY_CLASS_SUBJECTS_TOOL, SETUP_LIST_TITLES.copyClassSubjects(k.name), p.data, copyEndsTeaching(p.data), `copy ${k.name}'s subjects`);
    },
  };

  return [inBulk, changeSubject, classSubjects, schoolSubjects];
}
