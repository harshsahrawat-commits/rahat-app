"use server";

/**
 * Homework (the owner, 22 December 2026): a teacher sets it for one or more
 * of the classes they teach, in their own words, with the day it is due, and
 * changes or deletes it later. Every family of the class reads it on their
 * child's page. From its due day on she can mark a child who did not do it,
 * which that child's family alone reads.
 *
 * The database holds every rule (migration 20261223110000): whose class it
 * is, the length, the due day, and that nothing is written for some of the
 * classes when one of them is refused. The checks here come first only so a
 * refusal arrives in plain words.
 *
 * A worksheet or photo goes on a piece in two steps, as other uploads do: a
 * one-time link takes it from the browser to the person's own upload folder,
 * then the stored bytes are checked and recorded here. It reaches families
 * only when the piece is saved with it.
 *
 * The school comes from the address (#34). A read that fails while checking
 * answers "Couldn't reach Rahat just now", never a wrong refusal (#142).
 */

import { createHash, randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { HOMEWORK_COPY } from "@/app/[school]/homework/copy";
import { isValidISODate } from "@/lib/dates";
import { recordUpload } from "@/lib/documents/operations";
import { cleanFileName, uploadPath, WORKSPACE_BUCKET } from "@/lib/documents/rules";
import { FAMILY_FILE_MAX_BYTES, familyFileProblem, isFamilyFileType, type FamilyFileType } from "@/lib/documents/signing/family-file-rules";
import { looksLikeFamilyFile } from "@/lib/documents/signing/family-files";
import { HOMEWORK_CLASSES_MAX, HOMEWORK_FILES_MAX, HOMEWORK_MAX } from "@/lib/homework/rules";
import { isAdminRole } from "@/lib/roles";
import { isUuid } from "@/lib/school/sessions";
import { staffForAction, type StaffActor } from "@/lib/school/staff-actor";
import { createAdminClient } from "@/lib/supabase/admin";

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
type Piece = { body: string; dueOn: string; fileIds: string[] };

/** The piece as sent, checked, or the first thing wrong with it. */
function checkPiece(input: Piece): ({ ok: true } & Piece) | { ok: false; error: string } {
  const body = input.body.trim();
  if (body === "") return { ok: false, error: words.empty };
  if (body.length > HOMEWORK_MAX) return { ok: false, error: words.tooLong };
  if (input.dueOn === "") return { ok: false, error: words.noDueDay };
  if (!isValidISODate(input.dueOn)) return { ok: false, error: words.dueDay };
  if (input.fileIds.length > HOMEWORK_FILES_MAX) return { ok: false, error: words.tooManyFiles };
  if (!input.fileIds.every(isUuid)) return { ok: false, error: words.fileNotKept };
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
  if (!isUuid(input.key) || classIds.length > HOMEWORK_CLASSES_MAX || !classIds.every(isUuid)) return { ok: false, error: words.couldntSave };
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

/** Changes one piece to what the form now says; an upload no longer named comes off it. */
export async function changeHomework(slug: string, input: Piece & { homeworkId: string }): Promise<HomeworkResult> {
  const g = await gate(slug);
  if (!g.ok) return g;
  if (!isUuid(input.homeworkId)) return { ok: false, error: words.notYours };
  const checked = checkPiece(input);
  if (!checked.ok) return checked;
  const { error } = await g.actor.supabase.rpc("change_homework", {
    p_homework: input.homeworkId,
    p_body: checked.body,
    p_due_on: checked.dueOn,
    p_files: checked.fileIds,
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
 * redraws no page: the list it is tapped in keeps its own state
 * (HomeworkChildren.tsx), and every other page reads the mark as it opens.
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

/** The person and their own id, when they set homework for some class today or are the admin, who may change any piece. */
async function uploader(slug: string): Promise<{ ok: true; actor: StaffActor; userId: string } | { ok: false; error: string }> {
  const g = await gate(slug);
  if (!g.ok) return g;
  const {
    data: { user },
  } = await g.actor.supabase.auth.getUser();
  if (!user) return { ok: false, error: words.signIn };
  if (!isAdminRole(g.actor.role)) {
    const mine = await g.actor.supabase.rpc("groups_i_set_homework");
    if (mine.error) {
      console.error("[homework] groups_i_set_homework failed:", mine.error);
      return { ok: false, error: words.tryAgain };
    }
    if ((mine.data ?? []).length === 0) return { ok: false, error: words.notYours };
  }
  return { ok: true, actor: g.actor, userId: user.id };
}

/** A one-time link that takes one worksheet or photo from the browser to the person's own upload folder. */
export async function homeworkFileLink(
  slug: string,
  input: { type: string; size: number },
): Promise<{ ok: true; fileId: string; path: string; token: string } | { ok: false; error: string }> {
  const problem = familyFileProblem(input?.type, input?.size);
  if (problem) return { ok: false, error: problem === "type" ? words.fileType : words.fileSize };
  const g = await uploader(slug);
  if (!g.ok) return g;
  try {
    const fileId = randomUUID();
    const path = uploadPath(g.actor.schoolId, g.userId, fileId, input.type as FamilyFileType);
    const signed = await createAdminClient().storage.from(WORKSPACE_BUCKET).createSignedUploadUrl(path);
    if (signed.error || !signed.data) throw signed.error ?? new Error("no upload link");
    return { ok: true, fileId, path, token: signed.data.token };
  } catch (error) {
    console.error("[homework] couldn't make an upload link:", error);
    return { ok: false, error: words.fileFailed };
  }
}

/**
 * Records the worksheet that arrived, ready to go on a piece. Rahat's server
 * reads the stored bytes, checks their size and that they are the PDF or
 * photo they claim to be, and fingerprints them, so none of it is the
 * browser's word. One never saved on a piece is erased with the person's
 * other unused uploads, 30 days later.
 */
export async function keepHomeworkFile(
  slug: string,
  input: { fileId: string; type: string; name: string },
): Promise<{ ok: true; fileId: string; name: string } | { ok: false; error: string }> {
  if (!isUuid(input?.fileId) || !isFamilyFileType(input?.type)) return { ok: false, error: words.fileFailed };
  const g = await uploader(slug);
  if (!g.ok) return g;
  const fileId = input.fileId.toLowerCase();
  let bytes: Uint8Array;
  try {
    const got = await createAdminClient().storage.from(WORKSPACE_BUCKET).download(uploadPath(g.actor.schoolId, g.userId, fileId, input.type));
    if (got.error || !got.data) throw got.error ?? new Error("nothing there");
    bytes = new Uint8Array(await got.data.arrayBuffer());
  } catch (error) {
    console.error("[homework] the upload did not arrive:", error);
    return { ok: false, error: words.fileFailed };
  }
  if (bytes.length > FAMILY_FILE_MAX_BYTES) return { ok: false, error: words.fileSize };
  if (!looksLikeFamilyFile(bytes, input.type)) return { ok: false, error: words.fileNotThat };
  const name = cleanFileName(input.name);
  const recorded = await recordUpload(g.actor.supabase, {
    schoolId: g.actor.schoolId,
    fileId,
    originalName: name,
    sha256: createHash("sha256").update(bytes).digest("hex"),
  });
  if (!recorded.ok) return { ok: false, error: words.fileFailed };
  return { ok: true, fileId, name };
}
