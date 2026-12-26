"use server";

/**
 * Homework (the owner, 22 December 2026): a teacher sets it for one or more
 * of the classes they teach, in their own words, with the day it is due, and
 * changes or deletes it later. Every family of the class reads it on their
 * child's page.
 *
 * The database holds every rule (migration 20261223110000): whose class it
 * is, the length, the due day, and that nothing is written for some of the
 * classes when one of them is refused. The checks here come first only so a
 * refusal arrives in plain words.
 *
 * The school comes from the address (#34). A read that fails while checking
 * answers "Couldn't reach Rahat just now", never a wrong refusal (#142).
 */

import { revalidatePath } from "next/cache";
import { HOMEWORK_COPY } from "@/app/[school]/homework/copy";
import { isValidISODate } from "@/lib/dates";
import { HOMEWORK_CLASSES_MAX, HOMEWORK_MAX } from "@/lib/homework/rules";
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
    case "homework_gone":
      return { ok: false, error: words.gone };
  }
  if (error.code === "42501") return { ok: false, error: words.notYours };
  console.error(`[homework] ${where} failed:`, error);
  return { ok: false, error: words.couldntSave };
}

/** The words and the day as sent, checked, or the first thing wrong with them. */
function checkPiece(input: { body: string; dueOn: string }): { ok: true; body: string; dueOn: string } | { ok: false; error: string } {
  const body = input.body.trim();
  if (body === "") return { ok: false, error: words.empty };
  if (body.length > HOMEWORK_MAX) return { ok: false, error: words.tooLong };
  if (input.dueOn === "") return { ok: false, error: words.noDueDay };
  if (!isValidISODate(input.dueOn)) return { ok: false, error: words.dueDay };
  return { ok: true, body, dueOn: input.dueOn };
}

export type SetHomeworkInput = {
  /** The form's own key, so a repeated press sets it once. */
  key: string;
  classIds: string[];
  body: string;
  dueOn: string;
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
  });
  if (error) return refusal(error, "set_homework");
  revalidatePath("/[school]", "layout");
  return { ok: true };
}

export type ChangeHomeworkInput = {
  homeworkId: string;
  /** When the piece had last been changed as the page opened, null when never. */
  changedAt: string | null;
  body: string;
  dueOn: string;
};

/**
 * Changes the words or the due day of one piece.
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
    .select("changed_at, body, due_on")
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
    const saved = now.data.body === checked.body && now.data.due_on === checked.dueOn;
    if (!saved) return { ok: false, error: words.changed };
    revalidatePath("/[school]", "layout");
    return { ok: true };
  }
  const { error } = await g.actor.supabase.rpc("change_homework", {
    p_homework: input.homeworkId,
    p_body: checked.body,
    p_due_on: checked.dueOn,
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
