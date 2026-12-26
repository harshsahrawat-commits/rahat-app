"use server";

/**
 * Early collection on a child's record (docs/early-collection.md): the office
 * records a child collected at reception after checking an ID, says one was
 * a wrong entry the same day, and, at a school where the office keeps the
 * list, adds and takes off the people other than the parents who may
 * collect. record_early_collection(), early_collection_in_error(),
 * add_collect_person() and remove_collect_person() hold every rule, who may
 * do it included; their refusals come back in words here. The school comes
 * from the address (#34), and the child must be that school's.
 *
 * Each answers with the child's early collection as it now stands, so the
 * record shows the change without a refresh (#252); null when the change was
 * saved but could not be read again, and the page then reads itself again. A
 * refusal that means a colleague or the admin changed the record since the
 * page read it carries the record as it now stands too, as `present` (#1631).
 */

import { revalidatePath } from "next/cache";
import { todayInIndia } from "@/lib/attendance/register";
import { changedSince, COLLECT_WORDS, collectRefusal, isCollectHint, isIdCheck } from "@/lib/early-collection/collect";
import { readChildCollect, type ChildCollect } from "@/lib/early-collection/read";
import { firstNameOf } from "@/lib/requests/absence";
import { isUuid } from "@/lib/school/sessions";
import { staffForAction, type StaffActor, type StaffRefusal } from "@/lib/school/staff-actor";

export type CollectResult = { ok: true; collect: ChildCollect | null } | { ok: false; error: string; present?: ChildCollect };

const words = COLLECT_WORDS;

const gateWords = (refusal: StaffRefusal) => (refusal === "sign_in" ? words.signIn : refusal === "try_again" ? words.tryAgain : words.notAllowed);

type DbError = { code?: string; hint?: string | null; message?: string };

/** The database's refusal in words; anything unexpected is logged and is "try again". */
function refusal(error: DbError, child: string, what: string, notAllowed: string = words.notAllowed): { ok: false; error: string } {
  if (isCollectHint(error.hint)) return { ok: false, error: collectRefusal(error.hint, child) };
  if (error.code === "42501") return { ok: false, error: notAllowed };
  console.error(`[early-collection] ${what} failed:`, error);
  return { ok: false, error: words.tryAgain };
}

/** The signed-in member of staff and the child, who must be the school's in the address. */
async function gateChild(slug: string, studentId: unknown): Promise<{ ok: true; actor: StaffActor; studentId: string; first: string } | { ok: false; error: string }> {
  if (!isUuid(studentId)) return { ok: false, error: words.tryAgain };
  const gate = await staffForAction(slug);
  if (!gate.ok) return { ok: false, error: gateWords(gate.refusal) };
  const { actor } = gate;
  const id = studentId.toLowerCase();
  const child = await actor.supabase.from("students").select("id, full_name").eq("id", id).eq("school_id", actor.schoolId).maybeSingle();
  if (child.error) return refusal(child.error, "", "reading the child");
  if (!child.data) return { ok: false, error: words.notAllowed };
  return { ok: true, actor, studentId: id, first: firstNameOf(child.data.full_name) };
}

/** The child's early collection after a change, which is saved either way. */
async function collectNow(actor: StaffActor, slug: string, studentId: string): Promise<CollectResult> {
  revalidatePath(`/${slug}/students/${studentId}`);
  revalidatePath(`/${slug}/sections`, "layout");
  const read = await readChildCollect(actor.supabase, { schoolId: actor.schoolId, studentId });
  if (read.error) console.error("[early-collection] saved, but couldn't read it again:", read.error);
  return { ok: true, collect: read.data };
}

/**
 * A refusal because the record changed since the page read it, with the child's early collection as it now stands,
 * so the page stops offering what was just refused: a person already off the list, a collection already marked a
 * wrong entry (#1631). The words alone when it cannot be read: they are true either way.
 */
async function refusedNow(actor: StaffActor, studentId: string, error: string): Promise<CollectResult> {
  const read = await readChildCollect(actor.supabase, { schoolId: actor.schoolId, studentId });
  if (read.error) console.error("[early-collection] refused, and couldn't read the record again:", read.error);
  return read.data ? { ok: false, error, present: read.data } : { ok: false, error };
}

/** Records the child collected now, by one of the parents (parentId) or a person on the list (personId), once an ID was checked. */
export async function recordEarlyCollection(
  slug: string,
  input: { studentId: string; parentId: string | null; personId: string | null; idChecked: string },
): Promise<CollectResult> {
  const gate = await gateChild(slug, input?.studentId);
  if (!gate.ok) return gate;
  const { actor, studentId, first } = gate;
  const parent = input.parentId && isUuid(input.parentId) ? input.parentId.toLowerCase() : null;
  const person = input.personId && isUuid(input.personId) ? input.personId.toLowerCase() : null;
  if ((parent === null) === (person === null)) return { ok: false, error: collectRefusal("who", first) };
  if (!isIdCheck(input.idChecked)) return { ok: false, error: collectRefusal("id_checked", first) };
  const { error } = await actor.supabase.rpc("record_early_collection", {
    p_student: studentId,
    p_parent: parent,
    p_person: person,
    p_id_checked: input.idChecked,
  });
  // Two desks recording the same child at once: the day's unique index refuses the second without the function's hint.
  if (error?.code === "23505") return refusedNow(actor, studentId, collectRefusal("already", first));
  // A parent picked under "Collected by" whom the database no longer counts as his ("who") stopped being linked to him
  // since the page read it: the answer brings his parents as they now stand, so that parent is no longer offered (#1663).
  if (error && (changedSince(error.hint) || (error.hint === "who" && parent !== null))) {
    return refusedNow(actor, studentId, refusal(error, first, "record_early_collection").error);
  }
  if (error) return refusal(error, first, "record_early_collection");
  return collectNow(actor, slug, studentId);
}

/** Says a collection recorded today was a wrong entry: whoever recorded it, or the admin. */
export async function markCollectionWrong(slug: string, input: { studentId: string; collectionId: string }): Promise<CollectResult> {
  const gate = await gateChild(slug, input?.studentId);
  if (!gate.ok) return gate;
  const { actor, studentId, first } = gate;
  if (!isUuid(input.collectionId)) return { ok: false, error: words.tryAgain };
  const collectionId = input.collectionId.toLowerCase();
  // The collection must be this child's, at the school in the address: the function finds it by its id alone.
  const row = await actor.supabase
    .from("early_collections")
    .select("id, collected_on, in_error_at, in_error_by_name")
    .eq("id", collectionId)
    .eq("school_id", actor.schoolId)
    .eq("student_id", studentId)
    .maybeSingle();
  if (row.error) return refusal(row.error, first, "reading the collection");
  if (!row.data) return { ok: false, error: words.notAllowed };
  // The database refuses these two with "not allowed" alone, so the true reason is told from the row: a colleague
  // marked it since the page was read, or the day is over (early_collection_in_error() allows only the same day).
  if (row.data.in_error_at) return refusedNow(actor, studentId, words.alreadyWrong(row.data.in_error_by_name));
  if (row.data.collected_on !== todayInIndia()) return { ok: false, error: words.wrongDayOver };
  const { error } = await actor.supabase.rpc("early_collection_in_error", { p_collection: collectionId });
  if (error) return refusal(error, first, "early_collection_in_error");
  return collectNow(actor, slug, studentId);
}

/** Adds a person who may collect the child, at a school where the office keeps the list. */
export async function addCollectPersonAsOffice(
  slug: string,
  input: { studentId: string; name: string; relation: string; phone: string },
): Promise<CollectResult> {
  const gate = await gateChild(slug, input?.studentId);
  if (!gate.ok) return gate;
  const { actor, studentId, first } = gate;
  const { error } = await actor.supabase.rpc("add_collect_person", {
    p_student: studentId,
    p_name: String(input.name ?? ""),
    p_relation: String(input.relation ?? ""),
    p_phone: String(input.phone ?? ""),
  });
  // A full list, or a list the school has since handed to the family (42501 with no hint), changed since the page read it.
  if (error && (changedSince(error.hint) || (error.code === "42501" && !isCollectHint(error.hint)))) {
    return refusedNow(actor, studentId, refusal(error, first, "add_collect_person", words.notYourList).error);
  }
  if (error) return refusal(error, first, "add_collect_person", words.notYourList);
  return collectNow(actor, slug, studentId);
}

/** Takes a person off the child's list, at a school where the office keeps it. */
export async function removeCollectPersonAsOffice(slug: string, input: { studentId: string; personId: string }): Promise<CollectResult> {
  const gate = await gateChild(slug, input?.studentId);
  if (!gate.ok) return gate;
  const { actor, studentId, first } = gate;
  if (!isUuid(input.personId)) return { ok: false, error: words.tryAgain };
  const personId = input.personId.toLowerCase();
  const row = await actor.supabase
    .from("early_collection_people")
    .select("id, full_name, removed_at")
    .eq("id", personId)
    .eq("school_id", actor.schoolId)
    .eq("student_id", studentId)
    .maybeSingle();
  if (row.error) return refusal(row.error, first, "reading the person", words.notYourList);
  if (!row.data) return { ok: false, error: words.notYourList };
  // Taken off by a colleague since the page was read: remove_collect_person() would refuse with "not allowed" alone.
  if (row.data.removed_at) return refusedNow(actor, studentId, words.alreadyOff(row.data.full_name));
  const { error } = await actor.supabase.rpc("remove_collect_person", { p_person: personId });
  // A list the school has since handed to the family (42501 with no hint) changed since the page read it.
  if (error?.code === "42501" && !isCollectHint(error.hint)) return refusedNow(actor, studentId, words.notYourList);
  if (error) return refusal(error, first, "remove_collect_person", words.notYourList);
  return collectNow(actor, slug, studentId);
}
