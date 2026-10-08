"use server";

/**
 * Ending an offered seat on an entry-level list without an admission
 * (docs/admissions.md, step 21a): the family turned it down, the time to
 * complete the admission passed, or an original paper didn't match its
 * upload. Whoever holds "admit children" (pupils.admit) does it; the admin
 * only sees. The database holds the rules (end_entry_offer, migration
 * 20261008160000): the offer must be open, a seat lapses only after its
 * deadline, twins lose it together, and a mismatched claim is refused, the
 * child staying for the next list (the owner, 8 October 2026). Then Rahat
 * emails the family, best effort, when the offer lapsed or was withdrawn; a
 * family that turned the seat down told the school itself. The school comes
 * from the address (#34).
 *
 * Before a later list is published, every offer on the earlier lists is
 * settled (step 21b): the Lists page marks those past their last day lapsed
 * in one go (lapseOffers), each family emailed as one lapse would be.
 */

import { revalidatePath } from "next/cache";
import { applicationCopy } from "@/app/[school]/admissions/[applicationId]/copy";
import { listsCopy } from "@/app/[school]/admissions/entry-level/lists/copy";
import { ROUND_STEP, type ListGroup, type Round } from "@/lib/admissions/entry-lists";
import { offerDeadline, type OfferEnd } from "@/lib/admissions/entry-offers";
import { readCriterionKinds } from "@/lib/admissions/entry-scheme";
import { sendOfferEnded } from "@/lib/email/offer-ended";
import { can } from "@/lib/permissions/check";
import { isUuid } from "@/lib/school/sessions";
import { staffForAction, type StaffActor } from "@/lib/school/staff-actor";
import { DEFAULT_TERMS } from "@/lib/terms";

const words = applicationCopy(DEFAULT_TERMS).errors;
const lists = listsCopy(DEFAULT_TERMS);

export type EndOfferResult = { ok: true; emailedTo: string | null; emailFailed: boolean } | { ok: false; error: string };
/** Marking several offers lapsed: how many ended, how many families the email reached, and how many it didn't. */
export type LapseResult = { ok: true; lapsed: number; emailed: number; notEmailed: number } | { ok: false; error: string };

const HINTS: Record<string, string> = {
  entry_offers_not_allowed: words.notAllowed,
  entry_offer_closed: words.offerClosed,
  entry_offer_not_lapsed: words.notLapsed,
  entry_offer_claim: words.offerClaim,
  entry_offer_invalid: words.invalid,
};

const REASONS: readonly OfferEnd[] = ["turned_down", "lapsed", "original_mismatch"];

/** Ends an open offer; for an original that didn't match, `claimKind` names the claim. */
export async function endOffer(slug: string, applicationId: string, reason: OfferEnd, claimKind: string | null, note: string): Promise<EndOfferResult> {
  const text = note.trim();
  if (!isUuid(applicationId) || !REASONS.includes(reason) || (reason === "original_mismatch") !== Boolean(claimKind)) return { ok: false, error: words.invalid };
  if (text.length > 300) return { ok: false, error: words.noteTooLong };
  const gate = await staffForAction(slug);
  if (!gate.ok) return { ok: false, error: gate.refusal === "try_again" ? words.tryAgain : gate.refusal === "sign_in" ? words.signIn : words.notAllowed };
  const { actor } = gate;
  if (!can(actor, "pupils.admit")) return { ok: false, error: words.notAllowed };

  const { data: ended, error } = await actor.supabase.rpc("end_entry_offer", {
    p_application_id: applicationId,
    p_reason: reason,
    ...(claimKind ? { p_claim_kind: claimKind } : {}),
    ...(text ? { p_note: text } : {}),
  });
  if (error) {
    if (error.hint && HINTS[error.hint]) return { ok: false, error: HINTS[error.hint]! };
    if (error.code === "42501") return { ok: false, error: words.notAllowed };
    console.error("[entry-offers] end failed:", error);
    return { ok: false, error: words.couldntSave };
  }
  revalidatePath("/[school]", "layout");
  if (reason === "turned_down") return { ok: true, emailedTo: null, emailFailed: false };
  const told = await tellFamily(actor, ended ?? [applicationId], reason, claimKind);
  return { ok: true, ...told };
}

/**
 * Marks lapsed every one of these offers whose family's last day has passed,
 * one at a time (twins together, as end_entry_offer does), emailing each
 * family. An offer that is no longer open, or not yet past its day, is left
 * as it is; the first other refusal stops the rest and is said.
 */
export async function lapseOffers(slug: string, applicationIds: string[]): Promise<LapseResult> {
  if (applicationIds.length === 0 || applicationIds.length > 200 || !applicationIds.every(isUuid)) return { ok: false, error: words.invalid };
  const gate = await staffForAction(slug);
  if (!gate.ok) return { ok: false, error: gate.refusal === "try_again" ? words.tryAgain : gate.refusal === "sign_in" ? words.signIn : words.notAllowed };
  const { actor } = gate;
  if (!can(actor, "pupils.admit")) return { ok: false, error: words.notAllowed };

  const done = new Set<string>();
  let lapsed = 0;
  let emailed = 0;
  let notEmailed = 0;
  for (const id of applicationIds) {
    if (done.has(id)) continue;
    const { data: ended, error } = await actor.supabase.rpc("end_entry_offer", { p_application_id: id, p_reason: "lapsed" });
    if (error) {
      // Settled meanwhile, or its day not passed: leave it.
      if (error.hint === "entry_offer_closed" || error.hint === "entry_offer_not_lapsed") continue;
      revalidatePath("/[school]", "layout");
      if (error.hint && HINTS[error.hint]) return { ok: false, error: HINTS[error.hint]! };
      if (error.code === "42501") return { ok: false, error: words.notAllowed };
      console.error("[entry-offers] lapse failed:", error);
      return { ok: false, error: words.couldntSave };
    }
    const ids = ended ?? [id];
    for (const x of ids) done.add(x);
    lapsed += ids.length;
    const told = await tellFamily(actor, ids, "lapsed", null);
    if (told.emailedTo) emailed += 1;
    else notEmailed += 1;
  }
  revalidatePath("/[school]", "layout");
  return { ok: true, lapsed, emailed, notEmailed };
}

/** One email to the family of the child (and twins) whose offer ended. */
async function tellFamily(actor: StaffActor, ids: string[], reason: "lapsed" | "original_mismatch", claimKind: string | null): Promise<{ emailedTo: string | null; emailFailed: boolean }> {
  const { supabase } = actor;
  try {
    const [apps, people, school] = await Promise.all([
      supabase.from("admission_applications").select("id, reference, first_name, last_name, entry_scheme_id, class_level_id, class_levels!inner(name)").in("id", ids),
      supabase.from("admission_application_people").select("application_id, full_name, email").in("application_id", ids).eq("for_sign_in", true),
      supabase.from("schools").select("name").eq("id", actor.schoolId).single(),
    ]);
    if (apps.error || people.error || school.error || !apps.data?.length) throw new Error("couldn't read the family");
    const first = apps.data[0]!;
    const person = (people.data ?? []).find((p) => p.email);
    if (!person?.email || !first.entry_scheme_id) return { emailedTo: null, emailFailed: true };
    // The list the offer was on: the one its ending names, the latest.
    const [end, steps, kinds] = await Promise.all([
      supabase.from("entry_offer_ends").select("list_id, entry_lists!inner(round)").eq("application_id", first.id).order("ended_at", { ascending: false }).limit(1).single(),
      supabase.from("entry_scheme_steps").select("step, starts_on").eq("scheme_id", first.entry_scheme_id),
      readCriterionKinds(supabase),
    ]);
    if (end.error || steps.error) throw new Error("couldn't read the list");
    const entry = await supabase.from("entry_list_entries").select("seat_group").eq("list_id", end.data.list_id).eq("application_id", first.id).single();
    if (entry.error) throw entry.error;
    const round = (end.data.entry_lists as unknown as { round: Round }).round;
    const listOn = steps.data.find((s) => s.step === ROUND_STEP[round])?.starts_on ?? "";
    const base = {
      to: person.email,
      parentName: person.full_name,
      children: apps.data.map((a) => ({ name: [a.first_name, a.last_name].filter(Boolean).join(" "), reference: a.reference })),
      school: school.data.name,
      className: (first.class_levels as unknown as { name: string }).name,
      seats: lists.groupPhrase(entry.data.seat_group as ListGroup),
    };
    const sent =
      reason === "original_mismatch"
        ? await sendOfferEnded({ ...base, reason, claim: kinds.find((k) => k.code === claimKind)?.label ?? claimKind ?? "" })
        : await sendOfferEnded({ ...base, reason, deadline: offerDeadline(steps.data, listOn) ?? listOn });
    return sent.ok ? { emailedTo: person.email, emailFailed: false } : { emailedTo: null, emailFailed: true };
  } catch (err) {
    console.error("[entry-offers] the family's email failed (the offer has ended):", err);
    return { emailedTo: null, emailFailed: true };
  }
}
