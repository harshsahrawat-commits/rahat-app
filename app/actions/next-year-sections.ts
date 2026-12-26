"use server";

/**
 * Next year's Sections (docs/school-architecture.md, part 8; the owner, 22
 * December 2026): starting a Class's list, which Rahat fills the school's
 * way; changing where chosen children go; and saving it. Everything runs as
 * the person through the list functions of migration 20261224230000, so the
 * database decides who may (whoever places children in that Class next year,
 * or the admin) and records each change. No one approves a list. Nothing
 * here moves a child: a saved list is carried out on the first day of the
 * new year. The school comes from the address (#34).
 */

import { revalidatePath } from "next/cache";
import { nextYearCopy } from "@/app/[school]/next-year/copy";
import { can } from "@/lib/permissions/check";
import { MOST_AT_ONCE } from "@/lib/school/next-year";
import { isUuid } from "@/lib/school/sessions";
import { staffForAction, type StaffActor } from "@/lib/school/staff-actor";
import { readSchoolSettings } from "@/lib/settings/read";
import { DEFAULT_TERMS, termsFor } from "@/lib/terms";

type Words = ReturnType<typeof nextYearCopy>["errors"];
type DbError = { code?: string; hint?: string | null; details?: string | null; message?: string };
export type NextYearResult = { ok: true } | { ok: false; error: string; studentId?: string };

/** The database's refusal in words; anything unexpected is logged and is "try again". */
function refusal(words: Words, error: DbError): string {
  if (error.hint === "next_year_no_sections") return words.noSections;
  if (error.hint === "next_year_archived") return words.archived;
  if (error.hint === "next_year_no_year_before") return words.noYearBefore;
  if (error.hint === "next_year_list_done") return words.done;
  if (error.hint === "next_year_not_on_list") return words.notOnList;
  if (error.hint === "next_year_section_not_in_class") return words.wrongSection;
  if (error.code === "42501") return words.notAllowed;
  console.error("[next-year-sections] refused:", error.code, error.hint, error.message);
  return words.tryAgain;
}

/** The person, when they place children at this school, with the school's own words. */
async function arranger(slug: string): Promise<{ ok: true; actor: StaffActor; words: Words } | { ok: false; error: string }> {
  const plain = nextYearCopy(DEFAULT_TERMS).errors;
  const gate = await staffForAction(slug);
  if (!gate.ok) return { ok: false, error: gate.refusal === "sign_in" ? plain.signIn : gate.refusal === "try_again" ? plain.tryAgain : plain.notAllowed };
  const words = nextYearCopy(termsFor(await readSchoolSettings(gate.actor.supabase, gate.actor.schoolId))).errors;
  if (!can(gate.actor, "pupils.place")) return { ok: false, error: words.notAllowed };
  return { ok: true, actor: gate.actor, words };
}

/** The list, when it is one of the school in the address (#34): a list of another school the person works at is not found. */
async function listHere(actor: StaffActor, listId: string): Promise<{ data: { id: string; class_level_id: string } | null; error: DbError | null }> {
  return actor.supabase.from("next_year_lists").select("id, class_level_id").eq("id", listId).eq("school_id", actor.schoolId).maybeSingle();
}

const refresh = (slug: string) => revalidatePath(`/${slug}/next-year`, "layout");

export async function startNextYearList(slug: string, input: { classId: string; yearId: string }): Promise<NextYearResult> {
  const gate = await arranger(slug);
  if (!gate.ok) return gate;
  const { actor, words } = gate;
  if (!isUuid(input?.classId) || !isUuid(input?.yearId)) return { ok: false, error: words.noSections };
  const { data, error } = await actor.supabase.from("class_levels").select("id").eq("id", input.classId).eq("school_id", actor.schoolId).maybeSingle();
  if (error) return { ok: false, error: refusal(words, error) };
  if (!data) return { ok: false, error: words.noSections };
  const opened = await actor.supabase.rpc("open_next_year_list", { p_class_level: input.classId, p_session: input.yearId });
  if (opened.error) return { ok: false, error: refusal(words, opened.error) };
  refresh(slug);
  return { ok: true };
}

/**
 * Puts the chosen children in one Section, or marks them as repeating or
 * leaving. One child at a time, as the database takes them; the first refusal
 * stops it and says how many were changed before it.
 */
export async function setNextYearPlaces(
  slug: string,
  input: { listId: string; studentIds: string[]; outcome: "placed" | "repeats" | "leaves"; toSectionId?: string },
): Promise<NextYearResult> {
  const gate = await arranger(slug);
  if (!gate.ok) return gate;
  const { actor, words } = gate;
  const ids = Array.isArray(input?.studentIds) ? [...new Set(input.studentIds)] : [];
  if (ids.length === 0) return { ok: false, error: words.nothingChosen };
  if (ids.length > MOST_AT_ONCE) return { ok: false, error: words.tooMany };
  if (!isUuid(input.listId) || !ids.every(isUuid)) return { ok: false, error: words.notOnList };
  if (!["placed", "repeats", "leaves"].includes(input.outcome)) return { ok: false, error: words.tryAgain };
  if (input.outcome === "placed" && !isUuid(input.toSectionId)) return { ok: false, error: words.wrongSection };
  const list = await listHere(actor, input.listId);
  if (list.error) return { ok: false, error: refusal(words, list.error) };
  if (!list.data) return { ok: false, error: words.notAllowed };
  let changed = 0;
  for (const studentId of ids) {
    const { error } = await actor.supabase.rpc("set_next_year_place", {
      p_list: list.data.id,
      p_student: studentId,
      p_outcome: input.outcome,
      ...(input.outcome === "placed" ? { p_to_section: input.toSectionId } : {}),
    });
    if (error) {
      if (changed > 0) refresh(slug);
      // Refused here, "no Sections" is about the child's own Class, not this list's.
      const why = error.hint === "next_year_no_sections" ? words.repeatNoSections : refusal(words, error);
      return { ok: false, error: [why, changed > 0 ? words.someChanged(changed) : null].filter(Boolean).join(" "), studentId };
    }
    changed += 1;
  }
  refresh(slug);
  return { ok: true };
}

/** Saves the list. Refused while a child on it has no place, naming the child. */
export async function saveNextYearList(slug: string, listId: string): Promise<NextYearResult> {
  const gate = await arranger(slug);
  if (!gate.ok) return gate;
  const { actor, words } = gate;
  if (!isUuid(listId)) return { ok: false, error: words.notAllowed };
  const list = await listHere(actor, listId);
  if (list.error) return { ok: false, error: refusal(words, list.error) };
  if (!list.data) return { ok: false, error: words.notAllowed };
  const { error } = await actor.supabase.rpc("save_next_year_list", { p_list: list.data.id });
  if (error) {
    const child = error.hint === "next_year_child_unplaced" && isUuid(error.details) ? error.details : null;
    if (error.hint === "next_year_child_unplaced") {
      const named = child ? await actor.supabase.from("students").select("full_name").eq("id", child).eq("school_id", actor.schoolId).maybeSingle() : null;
      return { ok: false, error: words.unplaced(named?.data?.full_name ?? null), ...(child ? { studentId: child } : {}) };
    }
    return { ok: false, error: refusal(words, error) };
  }
  refresh(slug);
  return { ok: true };
}
