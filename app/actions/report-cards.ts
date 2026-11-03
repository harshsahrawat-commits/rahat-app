"use server";

/**
 * A Section's report cards, from Your Class › Report cards (the documents'
 * core, pull request 11, part b): the Class teacher types the places Rahat
 * keeps no record of on each child's card (the child's words, the parent's
 * feedback, the result of the year; the owner's answer 1a of 3 November
 * 2026) and sends the cards to the principal with a note (answer 2a).
 *
 * The database decides who may (migration 20261103180000); the checks here
 * come first only so a refusal arrives in plain words. The work itself is
 * lib/documents/card-journey.ts.
 *
 * The school comes from the address (#34).
 */

import { revalidatePath } from "next/cache";
import { CARD_JOURNEY_WORDS, isTypedField, sendCards, typeOnCard, type TypedField } from "@/lib/documents/card-journey";
import { DOCUMENTS_WORDS } from "@/lib/documents/words";
import { isUuid } from "@/lib/school/sessions";
import { staffForAction } from "@/lib/school/staff-actor";

type Answer<T = undefined> = { ok: true; value: T } | { ok: false; error: string };

const words = DOCUMENTS_WORDS;
const e = CARD_JOURNEY_WORDS.errors;

/** The member of staff, signed in, at the school in the address; or the reason in words. */
async function signedIn(slug: string) {
  const result = await staffForAction(slug);
  if (!result.ok) {
    return {
      ok: false as const,
      error: result.refusal === "sign_in" ? words.signIn : result.refusal === "not_staff" ? words.refusals.not_staff : words.refusals.try_again,
    };
  }
  const {
    data: { user },
  } = await result.actor.supabase.auth.getUser();
  if (!user) return { ok: false as const, error: words.signIn };
  return { ok: true as const, actor: result.actor };
}

/** Your Class › Report cards, and the school's pages (home and the bell), refreshed after a change. */
function refresh(slug: string) {
  revalidatePath(`/${slug}/your-class/report-cards`);
  revalidatePath(`/${slug}`, "layout");
}

/** Saves what is typed on one child's card for a term: only the places given, an empty one cleared. */
export async function typeOnReportCard(
  slug: string,
  input: { studentId: string; termId: string; typed: Record<string, string> },
): Promise<Answer> {
  if (!isUuid(input?.studentId) || !isUuid(input?.termId)) return { ok: false, error: e.term };
  const typed: Partial<Record<TypedField, string>> = {};
  for (const [field, body] of Object.entries(input.typed ?? {})) {
    if (!isTypedField(field)) return { ok: false, error: e.field };
    typed[field] = typeof body === "string" ? body : "";
  }
  const g = await signedIn(slug);
  if (!g.ok) return g;
  const done = await typeOnCard(g.actor.supabase, { studentId: input.studentId.toLowerCase(), termId: input.termId.toLowerCase(), typed });
  refresh(slug);
  return done;
}

/** "Send to the principal": the cards of the children named, for a term, with a note. Answers how many went. */
export async function sendReportCards(
  slug: string,
  input: { sectionId: string; termId: string; studentIds: string[]; note?: string | null },
): Promise<Answer<number>> {
  if (!isUuid(input?.sectionId) || !isUuid(input?.termId)) return { ok: false, error: e.term };
  const studentIds = Array.isArray(input.studentIds) ? input.studentIds : [];
  if (!studentIds.every(isUuid)) return { ok: false, error: e.notInSection };
  const g = await signedIn(slug);
  if (!g.ok) return g;
  const done = await sendCards(g.actor.supabase, {
    sectionId: input.sectionId.toLowerCase(),
    termId: input.termId.toLowerCase(),
    studentIds: studentIds.map((id) => id.toLowerCase()),
    note: input.note ?? null,
  });
  // Refreshed either way: a refusal most often means the page is out of date.
  refresh(slug);
  return done;
}
