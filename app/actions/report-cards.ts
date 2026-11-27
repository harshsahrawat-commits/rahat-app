"use server";

/**
 * A Section's report cards, from Your Class › Report cards (the documents'
 * core, pull request 11, part b): the Class teacher types the places Rahat
 * keeps no record of on each child's card (the child's words, the parent's
 * feedback, the result of the year; the owner's answer 1a of 3 November
 * 2026) and sends the cards to the principal with a note (answer 2a).
 *
 * The principal (whoever may issue for the child) and the admin issue each
 * card, child by child, or send one back with a note (answer 2a), from
 * Report cards › a Section (app/[school]/report-cards/).
 *
 * "Download all for printing" hands whoever issues a short-lived link to
 * each card issued for a Section and term, in roll-number order, for the
 * browser to join into one PDF (answer 3a; lib/documents/cards-to-print.ts).
 *
 * The database decides who may (migration 20261103180000); the checks here
 * come first only so a refusal arrives in plain words. The work itself is
 * lib/documents/card-journey.ts.
 *
 * The school comes from the address (#34).
 */

import { revalidatePath } from "next/cache";
import { todayInIndia } from "@/lib/attendance/register";
import { CARD_JOURNEY_WORDS, isTypedField, sendBackCard, sendCards, typeOnCard, type TypedField } from "@/lib/documents/card-journey";
import { issueReportCard as issueCard } from "@/lib/documents/card-issuing";
import { PRINT_WORDS, readCardsToPrint } from "@/lib/documents/cards-to-print";
import { issuesCards } from "@/lib/documents/issuer-cards";
import { WORKSPACE_BUCKET } from "@/lib/documents/rules";
import { DOCUMENTS_WORDS } from "@/lib/documents/words";
import { isUuid } from "@/lib/school/sessions";
import { staffForAction } from "@/lib/school/staff-actor";
import { createAdminClient } from "@/lib/supabase/admin";

type Answer<T = undefined> = { ok: true; value: T } | { ok: false; error: string };

const words = DOCUMENTS_WORDS;
const e = CARD_JOURNEY_WORDS.errors;

/** How long a link to an issued card lasts: long enough for the browser to fetch a Section's cards, too short to pass around. */
const PRINT_LINK_SECONDS = 300;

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
  return { ok: true as const, actor: result.actor, userId: user.id };
}

/** Your Class › Report cards, the issuer's Report cards, and the school's pages (home and the bell), refreshed after a change. */
function refresh(slug: string) {
  revalidatePath(`/${slug}/your-class/report-cards`);
  // The route pattern, as the remarks actions do, so a Section's page never keeps the old card number (#531).
  revalidatePath("/[school]", "layout");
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

/** Issues one child's report card for a term, in place of the card standing for that term, if any. Answers its number, and whether the family sees it already. */
export async function issueReportCard(
  slug: string,
  input: { sectionId: string; studentId: string; termId: string },
): Promise<Answer<{ number: string; replaced: string | null; shown: boolean | null }>> {
  if (!isUuid(input?.sectionId) || !isUuid(input?.studentId) || !isUuid(input?.termId)) return { ok: false, error: e.term };
  const g = await signedIn(slug);
  if (!g.ok) return g;
  const done = await issueCard(
    g.actor.supabase,
    {
      schoolId: g.actor.schoolId,
      userId: g.userId,
      sectionId: input.sectionId.toLowerCase(),
      studentId: input.studentId.toLowerCase(),
      termId: input.termId.toLowerCase(),
      today: todayInIndia(),
    },
    words.refusals.try_again,
  );
  refresh(slug);
  return done.ok ? { ok: true, value: { number: done.number, replaced: done.replaced, shown: done.shown } } : done;
}

/** "Send back": a waiting card returns to the Class teacher with a note on what to change. */
export async function sendBackReportCard(slug: string, input: { requestId: string; reply: string }): Promise<Answer> {
  if (!isUuid(input?.requestId)) return { ok: false, error: e.gone };
  const g = await signedIn(slug);
  if (!g.ok) return g;
  const done = await sendBackCard(g.actor.supabase, { requestId: input.requestId.toLowerCase(), reply: input.reply });
  refresh(slug);
  return done;
}

/**
 * "Download all for printing": a link to each card issued for the Section and
 * term, in roll-number order, and the title of the one file the browser joins
 * them into. Changes nothing, so nothing is refreshed.
 */
export async function reportCardsToPrint(slug: string, input: { sectionId: string; termId: string }): Promise<Answer<{ title: string; links: string[] }>> {
  if (!isUuid(input?.sectionId) || !isUuid(input?.termId)) return { ok: false, error: PRINT_WORDS.gone };
  const g = await signedIn(slug);
  if (!g.ok) return g;
  if (!issuesCards(g.actor)) return { ok: false, error: PRINT_WORDS.notIssuer };
  try {
    const found = await readCardsToPrint(g.actor, { sectionId: input.sectionId.toLowerCase(), termId: input.termId.toLowerCase(), today: todayInIndia() });
    if (!found) return { ok: false, error: PRINT_WORDS.gone };
    if (found.cards.length === 0) return { ok: false, error: PRINT_WORDS.none };
    // Only now, with every card the person's to read, are links made with the secret key.
    const paths = found.cards.map((c) => c.path);
    const signed = await createAdminClient().storage.from(WORKSPACE_BUCKET).createSignedUrls(paths, PRINT_LINK_SECONDS);
    if (signed.error) throw signed.error;
    const linkOf = new Map((signed.data ?? []).flatMap((l) => (l.path && l.signedUrl && !l.error ? [[l.path, l.signedUrl] as const] : [])));
    const links = paths.map((p) => linkOf.get(p));
    if (links.some((l) => !l)) throw new Error("A card's link couldn't be made.");
    return { ok: true, value: { title: found.title, links: links as string[] } };
  } catch (error) {
    console.error("[report-cards/print] finding the cards failed:", error);
    return { ok: false, error: PRINT_WORDS.failed };
  }
}
