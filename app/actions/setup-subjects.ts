"use server";

/**
 * School set-up: the school's own list of subjects, and which of them are
 * taught in each Class in each session (docs/school-architecture.md, part 6).
 * The admin adds subjects in the school's own words, renames them, removes one
 * added by mistake or stops offering one the school no longer teaches, and
 * says for each Class whether a subject is taught to the whole Section or
 * chosen by each child.
 *
 * Every action re-checks who is asking (gateAdmin: signed in, and the admin of
 * the school in the address), then writes through the admin's own Supabase
 * session, so row-level security and the migration's keys still decide
 * (20260922180000). The checks here come first only so a refusal can say what
 * it is about; the database has the last word.
 *
 * ROWS KEEP THEIR IDENTITY. Step 4 hangs teaching groups on each row of
 * class_subjects, so saving or copying a Class's subjects changes rows in place
 * and deletes only the rows of subjects set to Not taught (see logic.ts). A
 * save touches only the subjects the page sent, so a subject added in another
 * tab meanwhile is never removed by a stale page.
 *
 * NOT ONE TRANSACTION. Supabase's client sends each write on its own, so a save
 * that fails half-way leaves the part already written. Every save is worked
 * out afresh from what is stored, so saving again finishes the job, and the
 * refusal says to reload.
 */

import { revalidatePath } from "next/cache";
import { gateAdmin } from "@/app/[school]/admin/action-gate";
import { ADMIN_COPY } from "@/app/[school]/admin/copy";
import { subjectsCopy, type AddedSubjects } from "@/app/[school]/admin/subjects/copy";
import {
  choiceSpeller,
  isTaughtTo,
  parseSubjectList,
  planCopy,
  planTaughtChanges,
  sessionNotEnded,
  sortNewSubjects,
  todayInIndia,
  type TaughtChange,
  type TaughtRow,
  type TaughtTo,
} from "@/app/[school]/admin/subjects/logic";
import { recordEvent } from "@/lib/events";
import type { AdminActor } from "@/lib/school/admin-action";
import { isUuid } from "@/lib/school/sessions";
import { setupErrorKind } from "@/lib/school/setup-errors";
import type { SetupField, SetupResult } from "@/lib/school/setup-result";
import { cleanName, cleanOptionalName, sameName } from "@/lib/school/validate";
import { readSchoolSettings } from "@/lib/settings/read";
import { DEFAULT_TERMS, termsFor } from "@/lib/terms";
import { FIELD_LIMITS, tooLong } from "@/lib/text-input";

export type SubjectInput = { name: string; shortName: string | null };

/** One subject on a Class's form: how it is taught there (null: not taught). */
export type ClassSubjectEntry = { subjectId: string; taughtTo: TaughtTo | null; choiceName?: string | null };

type Refusal = { ok: false; error: string; field?: SetupField };

/** Adding subjects reports which were added and which the school already had. */
export type AddSubjectsResult = ({ ok: true } & AddedSubjects) | Refusal;

/** A refusal about one subject on the form names it, so the form can focus it. */
export type SaveClassSubjectsResult = { ok: true; id?: string } | (Refusal & { subjectId?: string });

const copy = subjectsCopy(DEFAULT_TERMS);

/** The words, in the school's own terms, for a refusal that names a Class. */
async function wordsFor(actor: AdminActor) {
  try {
    return subjectsCopy(termsFor(await readSchoolSettings(actor.supabase, actor.schoolId)));
  } catch {
    return copy;
  }
}

function failed(where: string, error: unknown): Refusal {
  console.error(`[setup-subjects] ${where} failed:`, error);
  return { ok: false, error: ADMIN_COPY.refusals.tryAgain };
}

type DbError = { code?: string; message?: string; hint?: string };

// ─── the school's list of subjects ───────────────────────────────────────────

export async function addSubjects(slug: string, text: string): Promise<AddSubjectsResult> {
  const parsed = parseSubjectList(text);
  if (!parsed.ok) {
    const error =
      parsed.reason === "too_long"
        ? copy.errors.listNameTooLong(parsed.name)
        : parsed.reason === "too_many"
          ? copy.errors.tooMany
          : copy.errors.listEmpty;
    return { ok: false, error, field: "name" };
  }
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  // Offered or not: the database's unique name covers both.
  const existing = await actor.supabase.from("subjects").select("name, archived_at").eq("school_id", actor.schoolId);
  if (existing.error) return failed("subject read", existing.error);
  const sorted = sortNewSubjects(parsed.names, existing.data ?? []);
  const result = {
    ok: true as const,
    added: sorted.toAdd,
    alreadyListed: sorted.alreadyListed,
    noLongerOffered: sorted.noLongerOffered,
  };
  if (sorted.toAdd.length === 0) return result;

  const { data, error } = await actor.supabase
    .from("subjects")
    .insert(sorted.toAdd.map((name) => ({ school_id: actor.schoolId, name })))
    .select("id, name");
  if (error) {
    switch (setupErrorKind(error)) {
      case "duplicate":
        // Added in another tab since the list above was read.
        return { ok: false, error: copy.errors.addedMeanwhile, field: "name" };
      case "not_admin":
        return { ok: false, error: ADMIN_COPY.refusals.notAdmin };
      default:
        return failed("subject insert", error);
    }
  }

  await Promise.all(
    (data ?? []).map((row) =>
      recordEvent(actor.supabase, {
        schoolId: actor.schoolId,
        actorId: actor.staffId,
        entityType: "subject",
        entityId: row.id,
        action: "subject.created",
        payload: { name: row.name },
      }),
    ),
  );
  revalidatePath("/[school]", "layout");
  return result;
}

function checkSubjectInput(input: SubjectInput): { ok: true; name: string; shortName: string | null } | Refusal {
  const name = cleanName(input?.name);
  if (!name) return { ok: false, error: copy.errors.nameRequired, field: "name" };
  if (tooLong(name, FIELD_LIMITS.subjectName)) return { ok: false, error: copy.errors.nameTooLong, field: "name" };
  const shortName = cleanOptionalName(input?.shortName);
  if (shortName && tooLong(shortName, FIELD_LIMITS.subjectShortName)) {
    return { ok: false, error: copy.errors.shortNameTooLong, field: "shortName" };
  }
  return { ok: true, name, shortName };
}

export async function updateSubject(slug: string, subjectId: string, input: SubjectInput): Promise<SetupResult> {
  const checked = checkSubjectInput(input);
  if (!checked.ok) return checked;
  if (!isUuid(subjectId)) return { ok: false, error: copy.errors.gone };
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  // A clash with another subject, offered or not, named before the database
  // refuses it, so the admin knows where the other one is.
  const others = await actor.supabase.from("subjects").select("id, name, archived_at").eq("school_id", actor.schoolId);
  if (others.error) return failed("subject read", others.error);
  const twin = (others.data ?? []).find((s) => s.id !== subjectId && sameName(s.name, checked.name));
  if (twin) {
    return {
      ok: false,
      error: twin.archived_at ? copy.errors.duplicateArchived(twin.name) : copy.errors.duplicate(twin.name),
      field: "name",
    };
  }

  const { data, error } = await actor.supabase
    .from("subjects")
    .update({ name: checked.name, short_name: checked.shortName })
    .eq("id", subjectId)
    .eq("school_id", actor.schoolId)
    .select("id");
  if (error) {
    switch (setupErrorKind(error)) {
      case "duplicate":
        return { ok: false, error: copy.errors.duplicate(checked.name), field: "name" };
      case "not_admin":
        return { ok: false, error: ADMIN_COPY.refusals.notAdmin };
      default:
        return failed("subject update", error);
    }
  }
  if (!data || data.length === 0) return { ok: false, error: copy.errors.gone };

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "subject",
    entityId: subjectId,
    action: "subject.updated",
    payload: { name: checked.name, short_name: checked.shortName },
  });
  revalidatePath("/[school]", "layout");
  return { ok: true, id: subjectId };
}

/** Removes a subject added by mistake. One taught in any Class, in any session, stays. */
export async function removeSubject(slug: string, subjectId: string): Promise<SetupResult> {
  if (!isUuid(subjectId)) return { ok: false, error: copy.errors.gone };
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  // Read first, to name it if the database refuses.
  const subject = await actor.supabase
    .from("subjects")
    .select("id, name")
    .eq("id", subjectId)
    .eq("school_id", actor.schoolId)
    .maybeSingle();
  if (subject.error) return failed("subject read", subject.error);
  if (!subject.data) return { ok: false, error: copy.errors.gone };

  const { data, error } = await actor.supabase
    .from("subjects")
    .delete()
    .eq("id", subjectId)
    .eq("school_id", actor.schoolId)
    .select("id, name");
  if (error) {
    switch (setupErrorKind(error)) {
      case "in_use":
        // class_subjects points at it (ON DELETE RESTRICT).
        return { ok: false, error: (await wordsFor(actor)).errors.removeTaught(subject.data.name) };
      case "not_admin":
        return { ok: false, error: ADMIN_COPY.refusals.notAdmin };
      default:
        return failed("subject delete", error);
    }
  }
  if (!data || data.length === 0) return { ok: false, error: copy.errors.gone };

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "subject",
    entityId: subjectId,
    action: "subject.removed",
    payload: { name: data[0].name },
  });
  revalidatePath("/[school]", "layout");
  return { ok: true };
}

/**
 * Stops offering a subject: it stays where it was taught in past sessions and
 * is no longer listed for choosing. Refused while it is still taught in a
 * session that has not ended (today in India), because those Classes would
 * then list a subject the school says it no longer offers.
 */
export async function archiveSubject(slug: string, subjectId: string): Promise<SetupResult> {
  if (!isUuid(subjectId)) return { ok: false, error: copy.errors.gone };
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  const [subject, taught, sessions] = await Promise.all([
    actor.supabase
      .from("subjects")
      .select("id, name, archived_at")
      .eq("id", subjectId)
      .eq("school_id", actor.schoolId)
      .maybeSingle(),
    actor.supabase.from("class_subjects").select("session_id").eq("school_id", actor.schoolId).eq("subject_id", subjectId),
    actor.supabase.from("academic_sessions").select("id, name, starts_on, ends_on").eq("school_id", actor.schoolId),
  ]);
  if (subject.error) return failed("subject read", subject.error);
  if (taught.error) return failed("class subjects read", taught.error);
  if (sessions.error) return failed("session read", sessions.error);
  if (!subject.data) return { ok: false, error: copy.errors.gone };
  // Already stopped (another tab): nothing to do.
  if (subject.data.archived_at) return { ok: true, id: subjectId };

  const today = todayInIndia();
  const taughtIn = new Set((taught.data ?? []).map((r) => r.session_id));
  const stillOpen = (sessions.data ?? [])
    .filter((s) => taughtIn.has(s.id) && sessionNotEnded(s.ends_on, today))
    .sort((a, b) => a.starts_on.localeCompare(b.starts_on));
  if (stillOpen.length > 0) {
    return { ok: false, error: copy.errors.archiveTaught(subject.data.name, stillOpen.map((s) => s.name)) };
  }

  const { data, error } = await actor.supabase
    .from("subjects")
    .update({ archived_at: new Date().toISOString() })
    .eq("id", subjectId)
    .eq("school_id", actor.schoolId)
    .select("id");
  if (error) {
    const kind = setupErrorKind(error);
    if (kind === "not_admin") return { ok: false, error: ADMIN_COPY.refusals.notAdmin };
    // The database's own check (subjects_guard), when a Class was set in the
    // moments since the read above.
    if (kind === "subject_still_taught") return { ok: false, error: copy.errors.archiveTaughtNow(subject.data.name) };
    return failed("subject archive", error);
  }
  if (!data || data.length === 0) return { ok: false, error: copy.errors.gone };

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "subject",
    entityId: subjectId,
    action: "subject.archived",
    payload: { name: subject.data.name },
  });
  revalidatePath("/[school]", "layout");
  return { ok: true, id: subjectId };
}

/** Offers a subject again: it is listed for choosing once more. */
export async function restoreSubject(slug: string, subjectId: string): Promise<SetupResult> {
  if (!isUuid(subjectId)) return { ok: false, error: copy.errors.gone };
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  const { data, error } = await actor.supabase
    .from("subjects")
    .update({ archived_at: null })
    .eq("id", subjectId)
    .eq("school_id", actor.schoolId)
    .select("id, name");
  if (error) {
    if (setupErrorKind(error) === "not_admin") return { ok: false, error: ADMIN_COPY.refusals.notAdmin };
    return failed("subject restore", error);
  }
  if (!data || data.length === 0) return { ok: false, error: copy.errors.gone };

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "subject",
    entityId: subjectId,
    action: "subject.restored",
    payload: { name: data[0].name },
  });
  revalidatePath("/[school]", "layout");
  return { ok: true, id: subjectId };
}

// ─── the subjects taught in each Class ───────────────────────────────────────

/** More entries than any school has subjects: a forged request. */
const MAX_ENTRIES = 500;
/** More target Classes than any school has. */
const MAX_TARGETS = 100;

type CheckedEntry = { subjectId: string; taughtTo: TaughtTo | null; choiceName: string | null };

function checkEntries(entries: unknown): { ok: true; entries: CheckedEntry[] } | (Refusal & { subjectId?: string }) {
  if (!Array.isArray(entries) || entries.length > MAX_ENTRIES) return { ok: false, error: copy.errors.outOfDate };
  const seen = new Set<string>();
  const out: CheckedEntry[] = [];
  for (const raw of entries as unknown[]) {
    const e = (raw ?? {}) as Partial<ClassSubjectEntry>;
    if (!isUuid(e.subjectId) || seen.has(e.subjectId)) return { ok: false, error: copy.errors.outOfDate };
    seen.add(e.subjectId);
    const taughtTo = e.taughtTo ?? null;
    if (taughtTo !== null && !isTaughtTo(taughtTo)) return { ok: false, error: copy.errors.outOfDate };
    let choiceName: string | null = null;
    if (taughtTo === "by_choice") {
      choiceName = cleanName(e.choiceName);
      if (!choiceName) return { ok: false, error: copy.errors.choiceRequired, subjectId: e.subjectId };
      if (tooLong(choiceName, FIELD_LIMITS.choiceName)) {
        return { ok: false, error: copy.errors.choiceTooLong, subjectId: e.subjectId };
      }
    }
    out.push({ subjectId: e.subjectId, taughtTo, choiceName });
  }
  return { ok: true, entries: out };
}

type Change = TaughtChange & { classId: string };

/** The ids of the stored rows a set of changes updates, or removes. */
function rowIds(changes: readonly Change[], kind: "update" | "delete"): string[] {
  return changes.flatMap((c) => (c.kind !== "insert" && c.kind === kind ? [c.id] : []));
}

type Applied = { created: { id: string; class_level_id: string; subject_id: string }[] };

/** The database's refusal of a change to the subjects taught in a Class, in words. */
function taughtRefusal(error: DbError): Refusal {
  switch (setupErrorKind(error)) {
    case "duplicate": // the same subject added to the Class in another tab
    case "in_use": // its session, Class or subject removed in another tab
    case "subject_not_offered": // the subject stopped being offered in another tab
    case "class_subject_moves": // never sent by this page; the database's guard
      return { ok: false, error: copy.errors.changedMeanwhile };
    // A subject no longer taught to the whole Section closes its group there
    // (sync_section_teaching()), and a child's mark in a test of that group
    // dated after today holds it open (#1020).
    case "membership_would_strand_marks":
      return { ok: false, error: copy.errors.taughtHasMarks };
    case "not_admin":
      return { ok: false, error: ADMIN_COPY.refusals.notAdmin };
    default:
      return failed("class subjects write", error);
  }
}

/**
 * Writes the changes: removals, then changes in place, then additions. A row
 * that has gone since it was read (a removal or change that finds nothing)
 * is reported as a change made meanwhile.
 */
async function applyChanges(
  actor: AdminActor,
  sessionId: string,
  changes: readonly Change[],
): Promise<{ ok: true; applied: Applied } | Refusal> {
  const deletes = changes.filter((c) => c.kind === "delete");
  const updates = changes.filter((c) => c.kind === "update");
  const inserts = changes.filter((c) => c.kind === "insert");

  if (deletes.length > 0) {
    const { data, error } = await actor.supabase
      .from("class_subjects")
      .delete()
      .in("id", deletes.map((d) => d.id))
      .eq("school_id", actor.schoolId)
      .select("id");
    if (error) return taughtRefusal(error);
    if ((data ?? []).length !== deletes.length) return { ok: false, error: copy.errors.changedMeanwhile };
  }

  const updated = await Promise.all(
    updates.map((u) =>
      actor.supabase
        .from("class_subjects")
        .update({ taught_to: u.taughtTo, choice_block: u.choiceBlock })
        .eq("id", u.id)
        .eq("school_id", actor.schoolId)
        .select("id"),
    ),
  );
  for (const { data, error } of updated) {
    if (error) return taughtRefusal(error);
    if (!data || data.length === 0) return { ok: false, error: copy.errors.changedMeanwhile };
  }

  let created: Applied["created"] = [];
  if (inserts.length > 0) {
    const { data, error } = await actor.supabase
      .from("class_subjects")
      .insert(
        inserts.map((i) => ({
          school_id: actor.schoolId,
          session_id: sessionId,
          class_level_id: i.classId,
          subject_id: i.subjectId,
          taught_to: i.taughtTo,
          choice_block: i.choiceBlock,
        })),
      )
      .select("id, class_level_id, subject_id");
    if (error) return taughtRefusal(error);
    created = data ?? [];
  }
  return { ok: true, applied: { created } };
}

const TAUGHT_COLUMNS = "id, class_level_id, subject_id, taught_to, choice_block";

/**
 * Saves how each subject on a Class's form is taught in one session. Only the
 * subjects in `entries` are touched. A choice name typed in another case than
 * one the Class already uses takes the stored spelling, so the two subjects are
 * options of the same choice. A subject no longer offered can stay where it is
 * set, but is not newly set anywhere.
 */
export async function saveClassSubjects(
  slug: string,
  sessionId: string,
  classId: string,
  entries: ClassSubjectEntry[],
): Promise<SaveClassSubjectsResult> {
  const checked = checkEntries(entries);
  if (!checked.ok) return checked;
  if (!isUuid(sessionId) || !isUuid(classId)) return { ok: false, error: copy.errors.outOfDate };
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;
  if (checked.entries.length === 0) return { ok: true, id: classId };

  const [session, klass, subjects, rows] = await Promise.all([
    actor.supabase.from("academic_sessions").select("id").eq("id", sessionId).eq("school_id", actor.schoolId).maybeSingle(),
    actor.supabase.from("class_levels").select("id, name").eq("id", classId).eq("school_id", actor.schoolId).maybeSingle(),
    actor.supabase
      .from("subjects")
      .select("id, name, archived_at")
      .eq("school_id", actor.schoolId)
      .in("id", checked.entries.map((e) => e.subjectId)),
    actor.supabase
      .from("class_subjects")
      .select(TAUGHT_COLUMNS)
      .eq("school_id", actor.schoolId)
      .eq("session_id", sessionId)
      .eq("class_level_id", classId),
  ]);
  if (session.error) return failed("session read", session.error);
  if (klass.error) return failed("class read", klass.error);
  if (subjects.error) return failed("subject read", subjects.error);
  if (rows.error) return failed("class subjects read", rows.error);
  if (!session.data) return { ok: false, error: copy.errors.sessionGone };
  if (!klass.data) return { ok: false, error: (await wordsFor(actor)).errors.classGone };

  const subjectsById = new Map((subjects.data ?? []).map((s) => [s.id, s] as const));
  // A subject removed in another tab since the page was drawn.
  if (checked.entries.some((e) => !subjectsById.has(e.subjectId))) {
    return { ok: false, error: copy.errors.changedMeanwhile };
  }
  const existing: TaughtRow[] = rows.data ?? [];
  const setHere = new Set(existing.map((r) => r.subject_id));
  for (const e of checked.entries) {
    const subject = subjectsById.get(e.subjectId)!;
    if (e.taughtTo !== null && subject.archived_at && !setHere.has(e.subjectId)) {
      return { ok: false, error: copy.errors.notOffered(subject.name), subjectId: e.subjectId };
    }
  }

  const spell = choiceSpeller(existing.map((r) => r.choice_block));
  const changes: Change[] = planTaughtChanges(
    existing,
    checked.entries.map((e) => ({
      subjectId: e.subjectId,
      taughtTo: e.taughtTo,
      choiceBlock: e.taughtTo === "by_choice" && e.choiceName ? spell(e.choiceName) : null,
    })),
  ).map((c) => ({ ...c, classId }));
  if (changes.length === 0) return { ok: true, id: classId };

  const written = await applyChanges(actor, sessionId, changes);
  if (!written.ok) {
    // Part may have been written before the refusal: redraw what is stored.
    revalidatePath("/[school]", "layout");
    return written;
  }

  const createdId = new Map(written.applied.created.map((r) => [r.subject_id, r.id] as const));
  await Promise.all(
    changes.map((c) =>
      recordEvent(actor.supabase, {
        schoolId: actor.schoolId,
        actorId: actor.staffId,
        entityType: "class_subject",
        entityId: c.kind === "insert" ? (createdId.get(c.subjectId) ?? null) : c.id,
        action:
          c.kind === "insert"
            ? "class_subject.created"
            : c.kind === "update"
              ? "class_subject.updated"
              : "class_subject.removed",
        payload:
          c.kind === "delete"
            ? { session_id: sessionId, class_level_id: classId, subject_id: c.subjectId }
            : {
                session_id: sessionId,
                class_level_id: classId,
                subject_id: c.subjectId,
                taught_to: c.taughtTo,
                choice_block: c.choiceBlock,
              },
      }),
    ),
  );
  revalidatePath("/[school]", "layout");
  return { ok: true, id: classId };
}

/**
 * Gives each target Class exactly the source Class's subjects in one session,
 * taught the same way: the target's own set is replaced, but a subject both
 * have keeps the target's row (step 4's teaching groups hang on it).
 */
export async function copyClassSubjects(
  slug: string,
  sessionId: string,
  fromClassId: string,
  toClassIds: string[],
): Promise<SetupResult> {
  if (
    !isUuid(sessionId) ||
    !isUuid(fromClassId) ||
    !Array.isArray(toClassIds) ||
    toClassIds.length > MAX_TARGETS ||
    !toClassIds.every(isUuid)
  ) {
    return { ok: false, error: copy.errors.outOfDate };
  }
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  const targets = [...new Set(toClassIds)];
  if (targets.length === 0) return { ok: false, error: (await wordsFor(actor)).errors.copyNothingChosen };
  if (targets.includes(fromClassId)) return { ok: false, error: (await wordsFor(actor)).errors.copyOntoItself };
  const classIds = [fromClassId, ...targets];

  const [session, classes, rows, subjects] = await Promise.all([
    actor.supabase.from("academic_sessions").select("id").eq("id", sessionId).eq("school_id", actor.schoolId).maybeSingle(),
    actor.supabase.from("class_levels").select("id").eq("school_id", actor.schoolId).in("id", classIds),
    actor.supabase
      .from("class_subjects")
      .select(TAUGHT_COLUMNS)
      .eq("school_id", actor.schoolId)
      .eq("session_id", sessionId)
      .in("class_level_id", classIds),
    actor.supabase.from("subjects").select("id, name, archived_at").eq("school_id", actor.schoolId),
  ]);
  if (session.error) return failed("session read", session.error);
  if (classes.error) return failed("class read", classes.error);
  if (rows.error) return failed("class subjects read", rows.error);
  if (subjects.error) return failed("subject read", subjects.error);
  if (!session.data) return { ok: false, error: copy.errors.sessionGone };
  const known = new Set((classes.data ?? []).map((c) => c.id));
  if (!classIds.every((c) => known.has(c))) return { ok: false, error: (await wordsFor(actor)).errors.classGone };

  const all: TaughtRow[] = rows.data ?? [];
  const source = all.filter((r) => r.class_level_id === fromClassId);

  // A subject the school no longer offers cannot be newly set in a Class
  // (the database refuses it too). Without this the copy would remove the
  // targets' own subjects and then be refused, leaving them with none.
  const withdrawn = (subjects.data ?? []).filter((s) => s.archived_at);
  for (const s of withdrawn) {
    if (!source.some((r) => r.subject_id === s.id)) continue;
    const setEverywhere = targets.every((to) =>
      all.some((r) => r.class_level_id === to && r.subject_id === s.id),
    );
    if (!setEverywhere) return { ok: false, error: (await wordsFor(actor)).errors.notOffered(s.name) };
  }
  const perTarget = targets.map((to) => ({
    to,
    changes: planCopy(source, all.filter((r) => r.class_level_id === to)).map((c): Change => ({ ...c, classId: to })),
  }));
  const changes = perTarget.flatMap((p) => p.changes);

  if (changes.length > 0) {
    const written = await applyChanges(actor, sessionId, changes);
    if (!written.ok) {
      revalidatePath("/[school]", "layout");
      return written;
    }
    const created = written.applied.created;
    await Promise.all(
      perTarget.map((p) =>
        recordEvent(actor.supabase, {
          schoolId: actor.schoolId,
          actorId: actor.staffId,
          entityType: "class_subject",
          entityId: null,
          action: "class_subject.copied",
          payload: {
            session_id: sessionId,
            from_class_level_id: fromClassId,
            to_class_level_id: p.to,
            created: created.filter((r) => r.class_level_id === p.to).map((r) => r.id),
            updated: rowIds(p.changes, "update"),
            removed: rowIds(p.changes, "delete"),
          },
        }),
      ),
    );
    revalidatePath("/[school]", "layout");
  }
  return { ok: true };
}
