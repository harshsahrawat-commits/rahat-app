"use server";

/**
 * "Make letter" on a leaver's page in School set-up (L11b of
 * docs/leaving-plan.md, Part 9; docs/leaving.md, "The relieving letter") and
 * in the Workspace page's "Relieving letters": Rahat writes the letter from
 * the person's staff record and the school's name
 * (lib/leaving/relieving-letter.ts), and create_staff_letter() makes it in
 * the maker's own Workspace, about that person. The maker then opens it,
 * changes the words if they like and sends it for the principal's signature
 * from the Issue panel.
 *
 * Whoever issues the school's relieving letters makes them: the admin, and
 * whoever holds "Issue relieving letters" (documents.issue_relieving; audit
 * F-062, migration 20261223160000). Only for someone with a saved last day.
 * The action checks both first, and the database checks them again. The
 * database alone also refuses anyone but the admin their own letter, and a
 * letter about someone while someone else is writing one, since only it sees
 * every Workspace. The school comes from the address (#34).
 */

import { revalidatePath } from "next/cache";
import { ADMIN_COPY } from "@/app/[school]/admin/copy";
import { RELIEVING_WORDS as words, relievingLetterBody, relievingLetterTitle } from "@/lib/leaving/relieving-letter";
import type { Json } from "@/lib/supabase/database.types";
import { readData } from "@/lib/supabase/read-guard";
import { isUuid } from "@/lib/school/sessions";
import { staffForAction } from "@/lib/school/staff-actor";

/** The tick that issues, and since audit F-062 makes, a relieving letter (20261221230000). */
const ISSUE_RELIEVING = "documents.issue_relieving";

type Refusal = { ok: false; error: string };
type DbError = { code?: string; hint?: string | null };

/** The database's refusal in words. */
function refusal(error: DbError): string {
  if (error.hint === "documents_own_letter") return words.errors.ownLetter;
  if (error.hint === "documents_letter_being_written") return words.errors.beingWritten;
  if (error.hint === "documents_not_issuer" || error.code === "42501") return words.errors.notIssuer;
  if (error.hint === "documents_staff_letter") return words.errors.noLastDay;
  console.error("[relieving-letter] create_staff_letter failed:", error);
  return words.errors.tryAgain;
}

/** For whoever issues relieving letters: Rahat's letter for a member of staff with a saved last day, in the maker's own Workspace. Answers the document's id. */
export async function makeRelievingLetter(slug: string, input: { staffId: string }): Promise<{ ok: true; documentId: string } | Refusal> {
  if (!isUuid(input?.staffId)) return { ok: false, error: words.errors.tryAgain };
  // Signs the person in again (supabase.auth.getUser()) and reads their ticks as the database answers them (my_codes).
  const found = await staffForAction(slug);
  if (!found.ok) {
    const refusals = ADMIN_COPY.refusals;
    return { ok: false, error: found.refusal === "sign_in" ? refusals.signIn : found.refusal === "not_staff" ? words.errors.notIssuer : refusals.tryAgain };
  }
  if (!found.actor.codes.includes(ISSUE_RELIEVING)) return { ok: false, error: words.errors.notIssuer };
  const { supabase, schoolId } = found.actor;
  const staffId = input.staffId.toLowerCase();
  try {
    const [person, school] = await Promise.all([
      supabase
        .from("staff")
        .select("id, full_name, email, joined_on, left_on, staff_designations(name)")
        .eq("id", staffId)
        .eq("school_id", schoolId)
        .maybeSingle()
        .then(readData),
      supabase.from("schools").select("name").eq("id", schoolId).maybeSingle().then(readData),
    ]);
    if (!person) return { ok: false, error: words.errors.notFound };
    if (!person.left_on) return { ok: false, error: words.errors.noLastDay };
    const name = person.full_name?.trim() || person.email?.trim() || "";
    if (!name) return { ok: false, error: words.errors.noName };
    const designation = person.staff_designations as { name: string } | { name: string }[] | null;
    const post = (Array.isArray(designation) ? designation[0]?.name : designation?.name) ?? null;
    const made = relievingLetterBody({ name, post, joinedOn: person.joined_on, lastDay: person.left_on, schoolName: school?.name ?? "" });
    if (!made.ok) {
      console.error("[relieving-letter] the letter's words did not fit Rahat's document:", made.problem);
      return { ok: false, error: words.errors.tryAgain };
    }
    const { data, error } = await supabase.rpc("create_staff_letter", {
      p_school_id: schoolId,
      p_staff: staffId,
      p_title: relievingLetterTitle(name),
      p_body: made.body as Json,
    });
    if (error) return { ok: false, error: refusal(error) };
    revalidatePath(`/${slug}/admin/staff/${staffId}`);
    revalidatePath(`/${slug}/workspace`);
    return { ok: true, documentId: data as string };
  } catch (e) {
    console.error("[relieving-letter] making the letter failed:", e);
    return { ok: false, error: words.errors.tryAgain };
  }
}
