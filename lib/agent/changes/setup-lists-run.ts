/**
 * The server's half of the admin's School set-up cards, part 1's second half
 * (./setup-lists.ts holds the pure half): each carried out by the School
 * set-up page's own action, under the admin's own sign-in in the school of
 * the address, so the database decides exactly as for the page.
 *
 * - Classes, Sections or subjects added are taken away by the page's own
 *   remove. Undo first looks at them as they are now: one renamed or given
 *   other seats or a short name since, a subject stopped since, or one with
 *   something put on it since (a Section on a new Class; children, a Class
 *   teacher or an ability in a new Section; a Class taught a new subject),
 *   leaves them all as they are (#640).
 * - A subject renamed, stopped or offered again is put back, unless it was
 *   changed since.
 * - How a Class is taught its subjects is put back, unless it changed since
 *   or a teacher was given one of them there since; a card that took a
 *   subject away or stopped teaching it to the whole Section cannot be
 *   undone (./setup-lists.ts says why).
 * - A card is carried out only on what it showed: a list, a Class's subjects,
 *   a subject renamed since or the school's word for Class that someone
 *   changed since the card was made is refused, so Approve never does more
 *   than the card said (#596).
 * - Names are kept as the page saves them (cleanName: trimmed, inner spaces
 *   folded to one), so an Undo compares like with like (#596).
 *
 * The actions and the reads are handed in, so the tests run without a database.
 */

import type { addSectionsToClasses, addUsualClasses, removeClass, removeSection } from "@/app/actions/setup-classes";
import type { addSubjects, archiveSubject, copyClassSubjects, removeSubject, restoreSubject, saveClassSubjects, updateSubject } from "@/app/actions/setup-subjects";
import { cleanName, cleanOptionalName, sameName } from "@/lib/school/validate";
import { readSchoolSettings } from "@/lib/settings/read";
import type { ClassWord } from "@/lib/settings/registry";
import { todayInIndia } from "@/lib/attendance/register";
import { readData } from "@/lib/supabase/read-guard";
import type { ServerSupabase } from "../tools/context";
import type { ChangeRuntime } from "./carry-out";
import { noUndo, REAL_TROUBLE, removeBack, runtime, same, SETUP_WORDS, str, plannedMoveInto } from "./setup-run";
import {
  ClassSubjectsCopy,
  ClassSubjectsSet,
  copyEndsTeaching,
  endsTeaching,
  SectionsForClasses,
  SETUP_LIST_SUMMARIES,
  SubjectEdit,
  SubjectRef,
  SubjectsAdd,
  UsualClasses,
  usualToAdd,
  type Taught,
  type Way,
} from "./setup-lists";

export type SetupListActions = {
  addUsualClasses: typeof addUsualClasses;
  addSectionsToClasses: typeof addSectionsToClasses;
  removeClass: typeof removeClass;
  removeSection: typeof removeSection;
  addSubjects: typeof addSubjects;
  updateSubject: typeof updateSubject;
  removeSubject: typeof removeSubject;
  archiveSubject: typeof archiveSubject;
  restoreSubject: typeof restoreSubject;
  saveClassSubjects: typeof saveClassSubjects;
  copyClassSubjects: typeof copyClassSubjects;
};

/** One row of "this subject is taught in this Class in this session". */
export type TaughtNow = { id: string; classId: string; subjectId: string; way: Way };

/** How things stand now, read under the admin's sign-in, for the checks before a card and before an Undo. */
export type SetupListNow = {
  classes(db: ServerSupabase, schoolId: string): Promise<{ id: string; name: string; shortName: string }[]>;
  classWord(db: ServerSupabase, schoolId: string): Promise<ClassWord>;
  /** Whether any of these Classes has a Section, in any session. */
  classesHeld(db: ServerSupabase, classIds: readonly string[]): Promise<boolean>;
  sectionsOf(db: ServerSupabase, sessionId: string, classIds: readonly string[]): Promise<{ id: string; classId: string; name: string | null; capacity: number | null }[]>;
  /** Whether a child, a Class teacher or an ability was put in any of these Sections. */
  sectionsHeld(db: ServerSupabase, sectionIds: readonly string[]): Promise<boolean>;
  subjects(db: ServerSupabase, schoolId: string): Promise<{ id: string; name: string; shortName: string | null; archived: boolean }[]>;
  /** One subject as it is now; null when it is gone. */
  subject(db: ServerSupabase, id: string): Promise<{ name: string; shortName: string | null; archived: boolean } | null>;
  /** Whether any of these subjects is taught in a Class, in any session. */
  subjectsTaught(db: ServerSupabase, subjectIds: readonly string[]): Promise<boolean>;
  taught(db: ServerSupabase, sessionId: string, classIds: readonly string[]): Promise<TaughtNow[]>;
  /** Whether a teacher was given a teaching group of any of these rows after a moment. */
  teachersSince(db: ServerSupabase, rowIds: readonly string[], since: string): Promise<boolean>;
};

// Loaded when a card is carried out, as every page action is.
const classesActions = () => import("@/app/actions/setup-classes");
const subjectsActions = () => import("@/app/actions/setup-subjects");
const REAL: SetupListActions = {
  addUsualClasses: async (...a) => (await classesActions()).addUsualClasses(...a),
  addSectionsToClasses: async (...a) => (await classesActions()).addSectionsToClasses(...a),
  removeClass: async (...a) => (await classesActions()).removeClass(...a),
  removeSection: async (...a) => (await classesActions()).removeSection(...a),
  addSubjects: async (...a) => (await subjectsActions()).addSubjects(...a),
  updateSubject: async (...a) => (await subjectsActions()).updateSubject(...a),
  removeSubject: async (...a) => (await subjectsActions()).removeSubject(...a),
  archiveSubject: async (...a) => (await subjectsActions()).archiveSubject(...a),
  restoreSubject: async (...a) => (await subjectsActions()).restoreSubject(...a),
  saveClassSubjects: async (...a) => (await subjectsActions()).saveClassSubjects(...a),
  copyClassSubjects: async (...a) => (await subjectsActions()).copyClassSubjects(...a),
};

const taughtWay = (taughtTo: string, choice: string | null): Way =>
  taughtTo === "by_choice" ? { taught: "by_choice", choice: choice ?? "" } : { taught: "whole_section", choice: null };

export const REAL_LIST_NOW: SetupListNow = {
  async classes(db, schoolId) {
    const rows = readData(await db.from("class_levels").select("id, name, short_name").eq("school_id", schoolId).order("sort_order").order("name")) ?? [];
    return rows.map((c) => ({ id: c.id, name: c.name, shortName: c.short_name }));
  },
  async classWord(db, schoolId) {
    return (await readSchoolSettings(db, schoolId)).termForClass;
  },
  // Whatever removeClass() would refuse for, short of a parent's application: a Section, or a job or ability
  // naming the Class (#1589). One such Class leaves them all as they are (#640).
  async classesHeld(db, classIds) {
    if (classIds.length === 0) return false;
    const ids = [...classIds];
    const live = `valid_to.is.null,valid_to.gt.${todayInIndia()}`;
    const found = await Promise.all([
      db.from("sections").select("id").in("class_level_id", ids).limit(1),
      // A school's own job for one Class holds it for good, ended or not.
      db.from("responsibility_assignments").select("id").in("class_level_id", ids).limit(1),
      db.from("responsibility_assignments").select("id").overlaps("class_level_ids", ids).or(live).limit(1),
      db.from("staff_abilities").select("id").overlaps("class_level_ids", ids).or(live).limit(1),
    ]);
    return found.some((r) => (readData(r) ?? []).length > 0);
  },
  async sectionsOf(db, sessionId, classIds) {
    if (classIds.length === 0) return [];
    const rows = readData(await db.from("sections").select("id, class_level_id, name, capacity").eq("session_id", sessionId).in("class_level_id", [...classIds])) ?? [];
    return rows.map((s) => ({ id: s.id, classId: s.class_level_id, name: s.name, capacity: s.capacity }));
  },
  async sectionsHeld(db, sectionIds) {
    if (sectionIds.length === 0) return false;
    const ids = [...sectionIds];
    const [children, teachers, abilities] = await Promise.all([
      db.from("enrollments").select("id").in("section_id", ids).limit(1),
      db.from("responsibility_assignments").select("id").in("section_id", ids).limit(1),
      db.from("staff_abilities").select("id").in("section_id", ids).limit(1),
    ]);
    return [children, teachers, abilities].some((r) => (readData(r) ?? []).length > 0) || (await plannedMoveInto(db, ids));
  },
  async subjects(db, schoolId) {
    const rows = readData(await db.from("subjects").select("id, name, short_name, archived_at").eq("school_id", schoolId).order("name")) ?? [];
    return rows.map((s) => ({ id: s.id, name: s.name, shortName: s.short_name, archived: s.archived_at !== null }));
  },
  async subject(db, id) {
    const r = readData(await db.from("subjects").select("name, short_name, archived_at").eq("id", id).maybeSingle());
    return r ? { name: r.name, shortName: r.short_name, archived: r.archived_at !== null } : null;
  },
  async subjectsTaught(db, subjectIds) {
    if (subjectIds.length === 0) return false;
    return (readData(await db.from("class_subjects").select("id").in("subject_id", [...subjectIds]).limit(1)) ?? []).length > 0;
  },
  async taught(db, sessionId, classIds) {
    if (classIds.length === 0) return [];
    const rows = readData(await db.from("class_subjects").select("id, class_level_id, subject_id, taught_to, choice_block").eq("session_id", sessionId).in("class_level_id", [...classIds])) ?? [];
    return rows.map((r) => ({ id: r.id, classId: r.class_level_id, subjectId: r.subject_id, way: taughtWay(r.taught_to, r.choice_block) }));
  },
  async teachersSince(db, rowIds, since) {
    if (rowIds.length === 0) return false;
    const groups = (readData(await db.from("teaching_groups").select("id").in("class_subject_id", [...rowIds])) ?? []).map((g) => g.id);
    if (groups.length === 0) return false;
    return (readData(await db.from("teaching_assignments").select("id").in("teaching_group_id", groups).gt("created_at", since).limit(1)) ?? []).length > 0;
  },
};

export const SETUP_LIST_WORDS = {
  endsTeaching: "This took a subject away from a Class, or stopped teaching it to the whole Section, so it can't be undone from here. Set the Class's subjects again in School set-up.",
  nothingAdded: "every one of them was on the list already",
} as const;

/** The page action's word for how a subject is taught. */
const taughtTo = (t: Taught) => (t === "not_taught" ? null : t);
/** The same way, a choice's name in any case: the page keeps the spelling the Class already uses. */
const sameWay = (a: Way | undefined, b: Way) => (a ?? { taught: "not_taught", choice: null }).taught === b.taught && (a?.choice ?? "").toLowerCase() === (b.choice ?? "").toLowerCase();
const NOT_TAUGHT: Way = { taught: "not_taught", choice: null };
/** A subject's names, for comparing with what a card kept. */
const named = (s: { name: string; shortName: string | null } | null) => (s ? { name: s.name, shortName: s.shortName } : null);

/** An undo the page's own action refused: "changed since" unless it was the sign-in or the database. */
const undoRefused = (error: string) => (REAL_TROUBLE.includes(error) ? { ok: false as const, words: error } : { ok: true as const, outcome: "changed_since" as const });

/** Something a card added, as it was once added; a card kept before #640 has only the id and name. */
type Ref = { id: string; name: string; capacity?: number | null; shortName?: string | null; archived?: boolean };
/** One value the card kept, unchanged since; a value the card did not keep is not compared. */
const kept = <V>(was: V | undefined, nowIs: V) => was === undefined || was === nowIs;
/**
 * A subject still as a card showed it: offered or not, and under the name the card named. An Undo
 * kept before the name was kept with it (#596) checks only whether it is offered.
 */
const asShown = (x: { name: string; archived: boolean } | null, name: string | null, archived: boolean) =>
  x !== null && x.archived === archived && (name === null || x.name === name);
const refs = (v: unknown): Ref[] | null =>
  Array.isArray(v) && v.every((x) => x && typeof x === "object" && typeof (x as Ref).id === "string" && typeof (x as Ref).name === "string") ? (v as Ref[]) : null;

export function setupListRuntimes(actions: SetupListActions = REAL, now: SetupListNow = REAL_LIST_NOW): Record<string, ChangeRuntime> {
  /** Removes what was added, one by one, through the page's remove; any it refuses was put to use since. */
  async function removeAll(ids: readonly string[], remove: (id: string) => Promise<{ ok: true } | { ok: false; error: string }>) {
    let changedSince = false;
    for (const id of ids) {
      const back = await removeBack(() => remove(id));
      if (!back.ok) return back;
      if (back.outcome === "changed_since") changedSince = true;
    }
    return { ok: true as const, outcome: changedSince ? ("changed_since" as const) : ("undone" as const) };
  }

  /** Each Class's subjects as an entry list for the page's save: every subject named, in the way given. */
  const entriesFor = (ways: readonly { subjectId: string; way: Way }[]) => ways.map((w) => ({ subjectId: w.subjectId, taughtTo: taughtTo(w.way.taught), choiceName: w.way.choice }));

  return {
    add_usual_classes: runtime(
      UsualClasses,
      "That part of the usual list is not right.",
      async (u, ctx) => ({
        done: await actions.addUsualClasses(ctx.slug, { word: u.word, style: u.style, fromIndex: u.fromIndex, toIndex: u.toIndex }),
        before: u.wordFrom ? { word: u.wordFrom } : null,
        after: async () => {
          const added = (await now.classes(ctx.db, u.schoolId)).filter((c) => u.names.some((n) => sameName(n, c.name)));
          return { schoolId: u.schoolId, classes: added.map((c) => ({ id: c.id, name: c.name })), word: u.word };
        },
      }),
      SETUP_LIST_SUMMARIES.addUsualClasses,
      async (c, ctx) => {
        const added = refs(c.undoWith?.classes);
        const schoolId = str(c.undoWith?.schoolId);
        if (!added || added.length === 0 || !schoolId) return { ok: false, words: SETUP_WORDS.lost };
        const have = await now.classes(ctx.db, schoolId);
        if (!added.every((a) => have.some((h) => h.id === a.id && h.name === a.name))) return { ok: true, outcome: "changed_since" };
        if (await now.classesHeld(ctx.db, added.map((a) => a.id))) return { ok: true, outcome: "changed_since" };
        return removeAll(added.map((a) => a.id), (id) => actions.removeClass(ctx.slug, id));
      },
      // The same Classes would be added, under the word the card showed.
      async (u, ctx) => {
        const [have, word] = await Promise.all([now.classes(ctx.db, u.schoolId), now.classWord(ctx.db, u.schoolId)]);
        return word === (u.wordFrom ?? u.word) && same(usualToAdd(u.word, u.style, u.fromIndex, u.toIndex, have), u.names);
      },
    ),

    add_sections_to_classes: runtime(
      SectionsForClasses,
      "Those Classes or Sections' names are not right.",
      async (s, ctx) => {
        const classIds = s.classes.map((c) => c.id);
        return {
          done: await actions.addSectionsToClasses(ctx.slug, s.sessionId, classIds, s.names),
          before: null,
          // The page adds them only to Classes with no Sections in the session, so every one there now is the card's.
          after: async () => ({
            sessionId: s.sessionId,
            classIds,
            sections: (await now.sectionsOf(ctx.db, s.sessionId, classIds)).map((x) => ({ id: x.id, name: x.name ?? "", capacity: x.capacity })),
          }),
        };
      },
      SETUP_LIST_SUMMARIES.addSections,
      async (c, ctx) => {
        const made = refs(c.undoWith?.sections);
        const sessionId = str(c.undoWith?.sessionId);
        const classIds = c.undoWith?.classIds;
        if (!made || made.length === 0 || !sessionId || !Array.isArray(classIds)) return { ok: false, words: SETUP_WORDS.lost };
        const ids = made.map((m) => m.id);
        // Each still there, by the name and seats the card gave it, with nothing put in it since.
        const there = await now.sectionsOf(ctx.db, sessionId, classIds as string[]);
        if (!made.every((m) => there.some((x) => x.id === m.id && (x.name ?? "") === m.name && kept(m.capacity, x.capacity)))) return { ok: true, outcome: "changed_since" };
        if (await now.sectionsHeld(ctx.db, ids)) return { ok: true, outcome: "changed_since" };
        return removeAll(ids, (id) => actions.removeSection(ctx.slug, id));
      },
    ),

    add_subjects: runtime(
      SubjectsAdd,
      "Those subjects' names are not right.",
      async (s, ctx) => {
        const done = await actions.addSubjects(ctx.slug, s.names.join("\n"));
        const added = done.ok ? done.added : [];
        return {
          done: done.ok && added.length === 0 ? { ok: false, error: SETUP_LIST_WORDS.nothingAdded } : done.ok ? { ok: true } : done,
          before: null,
          after: async () => {
            const all = await now.subjects(ctx.db, s.schoolId);
            return { subjects: all.filter((x) => added.some((n) => sameName(n, x.name))).map((x) => ({ id: x.id, name: x.name, shortName: x.shortName, archived: x.archived })) };
          },
        };
      },
      SETUP_LIST_SUMMARIES.addSubjects,
      async (c, ctx) => {
        const added = refs(c.undoWith?.subjects);
        if (!added || added.length === 0) return { ok: false, words: SETUP_WORDS.lost };
        // Renamed, given a short name or stopped since: left as they are.
        const there = await Promise.all(added.map((a) => now.subject(ctx.db, a.id)));
        const asAdded = added.every((a, i) => {
          const x = there[i];
          return !!x && x.name === a.name && kept(a.shortName, x.shortName) && kept(a.archived, x.archived);
        });
        if (!asAdded) return { ok: true, outcome: "changed_since" };
        // Taught in a Class since: left as they are.
        if (await now.subjectsTaught(ctx.db, added.map((a) => a.id))) return { ok: true, outcome: "changed_since" };
        return removeAll(added.map((a) => a.id), (id) => actions.removeSubject(ctx.slug, id));
      },
      // None of them is on the list yet, so the page adds exactly the card's.
      async (s, ctx) => {
        const all = await now.subjects(ctx.db, s.schoolId);
        return s.names.every((n) => !all.some((x) => sameName(x.name, n)));
      },
    ),

    edit_subject: runtime(
      SubjectEdit,
      "That subject's name or short name is not right.",
      async (s, ctx) => ({
        done: await actions.updateSubject(ctx.slug, s.subjectId, { name: s.name, shortName: s.shortName }),
        before: s.before,
        // As the page saves them, so the Undo's check matches a name typed with extra spaces (#596).
        after: () => ({ subjectId: s.subjectId, now: { name: cleanName(s.name), shortName: cleanOptionalName(s.shortName) }, before: s.before }),
      }),
      SETUP_LIST_SUMMARIES.editSubject,
      async (c, ctx) => {
        const id = str(c.undoWith?.subjectId);
        const before = c.undoWith?.before as { name: string; shortName: string | null } | undefined;
        if (!id || !before) return { ok: false, words: SETUP_WORDS.lost };
        if (!same(named(await now.subject(ctx.db, id)), c.undoWith?.now)) return { ok: true, outcome: "changed_since" };
        const back = await actions.updateSubject(ctx.slug, id, before);
        return back.ok ? { ok: true, outcome: "undone" } : { ok: false, words: back.error };
      },
      async (s, ctx) => same(named(await now.subject(ctx.db, s.subjectId)), s.before),
    ),

    remove_subject: runtime(
      SubjectRef,
      "That is not one of the school's subjects.",
      async (s, ctx) => ({ done: await actions.removeSubject(ctx.slug, s.subjectId), before: { name: s.name }, after: () => ({ subjectId: s.subjectId, removed: true }) }),
      SETUP_LIST_SUMMARIES.removeSubject,
      noUndo,
      async (s, ctx) => (await now.subject(ctx.db, s.subjectId))?.name === s.name,
    ),

    stop_subject: runtime(
      SubjectRef,
      "That is not one of the school's subjects.",
      async (s, ctx) => ({ done: await actions.archiveSubject(ctx.slug, s.subjectId), before: { offered: true }, after: () => ({ subjectId: s.subjectId, name: s.name, offered: false }) }),
      SETUP_LIST_SUMMARIES.stopSubject,
      async (c, ctx) => {
        const id = str(c.undoWith?.subjectId);
        if (!id) return { ok: false, words: SETUP_WORDS.lost };
        if (!asShown(await now.subject(ctx.db, id), str(c.undoWith?.name), true)) return { ok: true, outcome: "changed_since" };
        const back = await actions.restoreSubject(ctx.slug, id);
        return back.ok ? { ok: true, outcome: "undone" } : undoRefused(back.error);
      },
      async (s, ctx) => asShown(await now.subject(ctx.db, s.subjectId), s.name, false),
    ),

    restore_subject: runtime(
      SubjectRef,
      "That is not one of the school's subjects.",
      async (s, ctx) => ({ done: await actions.restoreSubject(ctx.slug, s.subjectId), before: { offered: false }, after: () => ({ subjectId: s.subjectId, name: s.name, offered: true }) }),
      SETUP_LIST_SUMMARIES.restoreSubject,
      async (c, ctx) => {
        const id = str(c.undoWith?.subjectId);
        if (!id) return { ok: false, words: SETUP_WORDS.lost };
        if (!asShown(await now.subject(ctx.db, id), str(c.undoWith?.name), false)) return { ok: true, outcome: "changed_since" };
        // Refused because a Class was set to it since: left as it is.
        const back = await actions.archiveSubject(ctx.slug, id);
        return back.ok ? { ok: true, outcome: "undone" } : undoRefused(back.error);
      },
      async (s, ctx) => asShown(await now.subject(ctx.db, s.subjectId), s.name, true),
    ),

    set_class_subjects: runtime(
      ClassSubjectsSet,
      "Those subjects or how they are taught are not right.",
      async (s, ctx) => {
        const at = new Date().toISOString();
        return {
          done: await actions.saveClassSubjects(ctx.slug, s.sessionId, s.classId, entriesFor(s.entries.map((e) => ({ subjectId: e.subjectId, way: e.after })))),
          before: { entries: s.entries.map((e) => ({ subjectId: e.subjectId, way: e.before })) },
          after: async () => ({
            sessionId: s.sessionId,
            classId: s.classId,
            entries: s.entries.map((e) => ({ subjectId: e.subjectId, before: e.before, after: e.after })),
            rows: (await now.taught(ctx.db, s.sessionId, [s.classId])).filter((r) => s.entries.some((e) => e.subjectId === r.subjectId)).map((r) => r.id),
            at,
            endsTeaching: s.entries.some((e) => endsTeaching(e.before, e.after)),
          }),
        };
      },
      SETUP_LIST_SUMMARIES.setClassSubjects,
      async (c, ctx) => {
        if (c.undoWith?.endsTeaching === true) return { ok: false, words: SETUP_LIST_WORDS.endsTeaching };
        const sessionId = str(c.undoWith?.sessionId);
        const classId = str(c.undoWith?.classId);
        const at = str(c.undoWith?.at);
        const entries = c.undoWith?.entries as { subjectId: string; before: Way; after: Way }[] | undefined;
        const rows = c.undoWith?.rows as string[] | undefined;
        if (!sessionId || !classId || !at || !Array.isArray(entries) || !Array.isArray(rows)) return { ok: false, words: SETUP_WORDS.lost };
        const nowRows = await now.taught(ctx.db, sessionId, [classId]);
        if (!entries.every((e) => sameWay(nowRows.find((r) => r.subjectId === e.subjectId)?.way, e.after))) return { ok: true, outcome: "changed_since" };
        if (await now.teachersSince(ctx.db, rows, at)) return { ok: true, outcome: "changed_since" };
        const back = await actions.saveClassSubjects(ctx.slug, sessionId, classId, entriesFor(entries.map((e) => ({ subjectId: e.subjectId, way: e.before }))));
        return back.ok ? { ok: true, outcome: "undone" } : undoRefused(back.error);
      },
      // The Class is taught these subjects as the card showed.
      async (s, ctx) => {
        const rows = await now.taught(ctx.db, s.sessionId, [s.classId]);
        return s.entries.every((e) => same(rows.find((r) => r.subjectId === e.subjectId)?.way ?? NOT_TAUGHT, e.before));
      },
    ),

    copy_class_subjects: runtime(
      ClassSubjectsCopy,
      "Those Classes are not right.",
      async (c, ctx) => {
        const at = new Date().toISOString();
        const targetIds = c.targets.map((t) => t.id);
        return {
          done: await actions.copyClassSubjects(ctx.slug, c.sessionId, c.fromId, targetIds),
          before: { targets: c.targets.map((t) => ({ id: t.id, subjects: t.before.map((b) => ({ subjectId: b.subjectId, way: b.way })) })) },
          after: async () => ({
            sessionId: c.sessionId,
            source: c.source.map((s) => ({ subjectId: s.subjectId, way: s.way })),
            targets: c.targets.map((t) => ({ id: t.id, before: t.before.map((b) => ({ subjectId: b.subjectId, way: b.way })) })),
            rows: (await now.taught(ctx.db, c.sessionId, targetIds)).map((r) => r.id),
            at,
            endsTeaching: copyEndsTeaching(c),
          }),
        };
      },
      SETUP_LIST_SUMMARIES.copyClassSubjects,
      async (c, ctx) => {
        if (c.undoWith?.endsTeaching === true) return { ok: false, words: SETUP_LIST_WORDS.endsTeaching };
        const sessionId = str(c.undoWith?.sessionId);
        const at = str(c.undoWith?.at);
        const source = c.undoWith?.source as { subjectId: string; way: Way }[] | undefined;
        const targets = c.undoWith?.targets as { id: string; before: { subjectId: string; way: Way }[] }[] | undefined;
        const rows = c.undoWith?.rows as string[] | undefined;
        if (!sessionId || !at || !Array.isArray(source) || !Array.isArray(targets) || targets.length === 0 || !Array.isArray(rows)) return { ok: false, words: SETUP_WORDS.lost };
        const nowRows = await now.taught(ctx.db, sessionId, targets.map((t) => t.id));
        // Each Class still has exactly what the copy gave it.
        const asCopied = targets.every((t) => {
          const own = nowRows.filter((r) => r.classId === t.id);
          return own.length === source.length && source.every((s) => sameWay(own.find((r) => r.subjectId === s.subjectId)?.way, s.way));
        });
        if (!asCopied) return { ok: true, outcome: "changed_since" };
        if (await now.teachersSince(ctx.db, rows, at)) return { ok: true, outcome: "changed_since" };
        for (const t of targets) {
          const ids = [...new Set([...source.map((s) => s.subjectId), ...t.before.map((b) => b.subjectId)])];
          const back = await actions.saveClassSubjects(ctx.slug, sessionId, t.id, entriesFor(ids.map((subjectId) => ({ subjectId, way: t.before.find((b) => b.subjectId === subjectId)?.way ?? NOT_TAUGHT }))));
          if (!back.ok) return undoRefused(back.error);
        }
        return { ok: true, outcome: "undone" };
      },
      // The source and every Class it copies onto are taught as the card showed.
      async (c, ctx) => {
        const rows = await now.taught(ctx.db, c.sessionId, [c.fromId, ...c.targets.map((t) => t.id)]);
        const matches = (classId: string, want: readonly { subjectId: string; way: Way }[]) => {
          const own = rows.filter((r) => r.classId === classId);
          return own.length === want.length && want.every((w) => same(own.find((r) => r.subjectId === w.subjectId)?.way, w.way));
        };
        return matches(c.fromId, c.source) && c.targets.every((t) => matches(t.id, t.before));
      },
    ),
  };
}
