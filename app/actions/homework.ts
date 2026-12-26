"use server";

/**
 * Homework (the owner, 22 December 2026): a teacher sets it for one or more
 * of the classes they teach, in their own words, with the day it is due, and
 * changes or deletes it later. Every family of the class reads it on their
 * child's page. From its due day on she can mark a child who did not do it,
 * which no other family reads.
 *
 * The database holds every rule (migration 20261223110000): whose class it
 * is, the length, the due day, and that nothing is written for some of the
 * classes when one of them is refused. The checks here come first only so a
 * refusal arrives in plain words.
 *
 * A worksheet or photo goes on a piece in two steps, as other uploads do: a
 * one-time link takes it from the browser to the folder where files come up,
 * then the stored bytes are checked, kept in the person's own upload folder
 * and recorded (lib/documents/staff-files.ts).
 * It reaches families only when the piece is saved with it.
 *
 * The school comes from the address (#34). A read that fails while checking
 * answers "Couldn't reach Rahat just now", never a wrong refusal (#142).
 */

import { revalidatePath } from "next/cache";
import { HOMEWORK_COPY } from "@/app/[school]/homework/copy";
import { setsHomeworkAt } from "@/app/[school]/homework/read";
import { isValidISODate } from "@/lib/dates";
import { familyFileProblem, isFamilyFileType, type FamilyFileType } from "@/lib/documents/signing/family-file-rules";
import { keepStaffFile, staffFileLink } from "@/lib/documents/staff-files";
import { HOMEWORK_CLASSES_MAX, HOMEWORK_FILES_MAX, HOMEWORK_MAX, changedFiles } from "@/lib/homework/rules";
import { isAdminRole } from "@/lib/roles";
import { isUuid } from "@/lib/school/sessions";
import { staffForAction, type StaffActor } from "@/lib/school/staff-actor";

const words = HOMEWORK_COPY.refusals;

export type HomeworkResult = { ok: true } | { ok: false; error: string };

/** The person, in the school of the address, or why not. */
async function gate(slug: string): Promise<{ ok: true; actor: StaffActor } | { ok: false; error: string }> {
  const result = await staffForAction(slug);
  if (result.ok) return result;
  return { ok: false, error: result.refusal === "try_again" ? words.tryAgain : result.refusal === "sign_in" ? words.signIn : words.notYours };
}

/** The database's refusals, in words. */
function refusal(error: { code?: string; hint?: string | null; message?: string }, where: string): { ok: false; error: string } {
  switch (error.hint) {
    case "homework_not_yours":
      return { ok: false, error: words.notYours };
    case "homework_words":
      return { ok: false, error: words.tooLong };
    case "homework_due_day":
      return { ok: false, error: words.dueDay };
    case "homework_no_children":
      return { ok: false, error: words.noChildren };
    case "homework_classes":
      return { ok: false, error: words.noClasses };
    case "homework_file":
      return { ok: false, error: words.fileNotKept };
    case "homework_not_due":
      return { ok: false, error: words.notDue };
    case "homework_not_in_class":
      return { ok: false, error: words.notInClass };
    case "homework_gone":
      return { ok: false, error: words.gone };
  }
  if (error.code === "42501") return { ok: false, error: words.notYours };
  console.error(`[homework] ${where} failed:`, error);
  return { ok: false, error: words.couldntSave };
}

/** What a piece says: the words, the day, and the uploads on it in the order they show. */
type Piece<Files extends string[] | null = string[]> = { body: string; dueOn: string; fileIds: Files };

/** The piece as sent, checked, or the first thing wrong with it. */
function checkPiece<Files extends string[] | null>(input: Piece<Files>): ({ ok: true } & Piece<Files>) | { ok: false; error: string } {
  const body = input.body.trim();
  if (body === "") return { ok: false, error: words.empty };
  if (body.length > HOMEWORK_MAX) return { ok: false, error: words.tooLong };
  if (input.dueOn === "") return { ok: false, error: words.noDueDay };
  if (!isValidISODate(input.dueOn)) return { ok: false, error: words.dueDay };
  if (input.fileIds && input.fileIds.length > HOMEWORK_FILES_MAX) return { ok: false, error: words.tooManyFiles };
  if (input.fileIds && !input.fileIds.every(isUuid)) return { ok: false, error: words.fileNotKept };
  return { ok: true, body, dueOn: input.dueOn, fileIds: input.fileIds };
}

export type SetHomeworkInput = Piece & {
  /** The form's own key, so a repeated press sets it once. */
  key: string;
  classIds: string[];
};

/** Sets one piece for each class chosen: all of them, or none. */
export async function setHomework(slug: string, input: SetHomeworkInput): Promise<HomeworkResult> {
  const g = await gate(slug);
  if (!g.ok) return g;
  const classIds = [...new Set(input.classIds)];
  if (classIds.length === 0) return { ok: false, error: words.noClasses };
  if (classIds.length > HOMEWORK_CLASSES_MAX) return { ok: false, error: words.tooManyClasses };
  if (!isUuid(input.key) || !classIds.every(isUuid)) return { ok: false, error: words.couldntSave };
  const checked = checkPiece(input);
  if (!checked.ok) return checked;
  const { error } = await g.actor.supabase.rpc("set_homework", {
    p_key: input.key,
    p_groups: classIds,
    p_body: checked.body,
    p_due_on: checked.dueOn,
    p_files: checked.fileIds,
  });
  if (error) return refusal(error, "set_homework");
  revalidatePath("/[school]", "layout");
  return { ok: true };
}

export type ChangeHomeworkInput = Piece<string[] | null> & {
  homeworkId: string;
  /** When the piece had last been changed as the page opened, null when never. */
  changedAt: string | null;
};

/**
 * Changes the words, the due day or the worksheets of one piece. An upload no
 * longer named comes off it; with no list at all the worksheets stay as they
 * are.
 *
 * Every teacher of the class, its substitute today and the admin can change
 * it, and the form sends both the words and the day. So a piece somebody
 * changed since the page opened is refused: a corrected page number must not
 * quietly take back the new day a colleague gave it. The look and the change
 * are two requests, so two saves in the same moment can still pass each
 * other; closing that needs the database to look (#1860).
 */
export async function changeHomework(slug: string, input: ChangeHomeworkInput): Promise<HomeworkResult> {
  const g = await gate(slug);
  if (!g.ok) return g;
  if (!isUuid(input.homeworkId)) return { ok: false, error: words.notYours };
  const checked = checkPiece(input);
  if (!checked.ok) return checked;
  const now = await g.actor.supabase
    .from("homework")
    .select("changed_at, body, due_on, files:homework_files(file_id, position)")
    .eq("school_id", g.actor.schoolId)
    .eq("id", input.homeworkId)
    .maybeSingle();
  if (now.error) {
    console.error("[homework] reading the piece failed:", now.error);
    return { ok: false, error: words.tryAgain };
  }
  // A piece the person can't read, or one deleted meanwhile, is the database's to refuse.
  if (now.data && now.data.changed_at !== input.changedAt) {
    // It says what is sent already: their own Save went through and only its answer was lost, so this one is done too.
    const files = [...now.data.files].sort((a, b) => a.position - b.position).map((f) => f.file_id);
    const saved =
      now.data.body === checked.body && now.data.due_on === checked.dueOn && (checked.fileIds === null || changedFiles(files, checked.fileIds) === null);
    if (!saved) return { ok: false, error: words.changed };
    revalidatePath("/[school]", "layout");
    return { ok: true };
  }
  const { error } = await g.actor.supabase.rpc("change_homework", {
    p_homework: input.homeworkId,
    p_body: checked.body,
    p_due_on: checked.dueOn,
    ...(checked.fileIds ? { p_files: checked.fileIds } : {}),
  });
  if (error) return refusal(error, "change_homework");
  revalidatePath("/[school]", "layout");
  return { ok: true };
}

/** Deletes one piece, once the screen has asked. */
export async function deleteHomework(slug: string, homeworkId: string): Promise<HomeworkResult> {
  const g = await gate(slug);
  if (!g.ok) return g;
  if (!isUuid(homeworkId)) return { ok: false, error: words.notYours };
  const { error } = await g.actor.supabase.rpc("delete_homework", { p_homework: homeworkId });
  if (error) return refusal(error, "delete_homework");
  revalidatePath("/[school]", "layout");
  return { ok: true };
}

/**
 * Marks one child as not having done a piece, or takes the mark back. It
 * redraws no page, so a tap is quick: the list it is tapped in keeps its own
 * state and asks for fresh pages once its last tap is kept
 * (HomeworkChildren.tsx).
 */
export async function markHomeworkNotDone(slug: string, input: { homeworkId: string; studentId: string; notDone: boolean }): Promise<HomeworkResult> {
  const g = await gate(slug);
  if (!g.ok) return g;
  if (!isUuid(input?.homeworkId) || !isUuid(input.studentId) || typeof input.notDone !== "boolean") return { ok: false, error: words.couldntSave };
  const { error } = await g.actor.supabase.rpc("mark_homework_not_done", {
    p_homework: input.homeworkId,
    p_student: input.studentId,
    p_not_done: input.notDone,
  });
  if (error) return refusal(error, "mark_homework_not_done");
  return { ok: true };
}

/** The person and their own id, when they set homework for some class of this school today or are the admin, who may change any piece. */
async function uploader(slug: string): Promise<{ ok: true; actor: StaffActor; userId: string } | { ok: false; error: string }> {
  const g = await gate(slug);
  if (!g.ok) return g;
  const {
    data: { user },
  } = await g.actor.supabase.auth.getUser();
  if (!user) return { ok: false, error: words.signIn };
  if (!isAdminRole(g.actor.role)) {
    const sets = await setsHomeworkAt(g.actor.supabase, g.actor.schoolId).catch((error: unknown) => {
      console.error("[homework] reading whose homework they set failed:", error);
      return null;
    });
    if (sets === null) return { ok: false, error: words.tryAgain };
    if (!sets) return { ok: false, error: words.notYours };
  }
  return { ok: true, actor: g.actor, userId: user.id };
}

/** A one-time link that takes one worksheet or photo from the browser to the folder where files come up. */
export async function homeworkFileLink(
  slug: string,
  input: { type: string; size: number },
): Promise<{ ok: true; fileId: string; path: string; token: string } | { ok: false; error: string }> {
  const problem = familyFileProblem(input?.type, input?.size);
  if (problem) return { ok: false, error: problem === "type" ? words.fileType : input.size === 0 ? words.fileEmpty : words.fileSize };
  const g = await uploader(slug);
  if (!g.ok) return g;
  const link = await staffFileLink({ schoolId: g.actor.schoolId, userId: g.userId }, input.type as FamilyFileType);
  return link ? { ok: true, ...link } : { ok: false, error: words.fileFailed };
}

/** Checks and records the worksheet that arrived (lib/documents/staff-files.ts), ready to go on a piece. */
export async function keepHomeworkFile(
  slug: string,
  input: { fileId: string; type: string; name: string },
): Promise<{ ok: true; fileId: string; name: string } | { ok: false; error: string }> {
  if (!isUuid(input?.fileId) || !isFamilyFileType(input?.type)) return { ok: false, error: words.fileFailed };
  const g = await uploader(slug);
  if (!g.ok) return g;
  const kept = await keepStaffFile(g.actor.supabase, { schoolId: g.actor.schoolId, userId: g.userId }, { fileId: input.fileId, type: input.type, name: input.name });
  if (kept.ok) return kept;
  return { ok: false, error: kept.why === "size" ? words.fileSize : kept.why === "notThat" ? words.fileNotThat : words.fileFailed };
}
