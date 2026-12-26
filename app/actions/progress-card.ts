"use server";

/**
 * The progress card (audit F-162; Harsh, 22 December 2026: "Mrs Das (UKG-A)
 * opens Aarav's progress card, marks a level in each area, writes a remark,
 * and the parents read it at the end of term. She never sees a marks
 * screen."). The child's Class teacher saves a level, and a remark if she
 * likes, in each of six areas for a term, and shares the term's finished
 * cards (a level in every area) with the families, after which each is kept
 * as it was.
 *
 * The database holds every rule (migration 20261224080000): who writes and
 * shares (whoever keeps a Section the child sat in that term: its Class
 * teacher today while its school year lasts, and once it is over last year's
 * Class teacher or the admin, progress_card_sections()),
 * which Classes keep a card (the module and the setting progress_card_up_to),
 * which terms (the Section's session, begun), the areas' shape, which cards
 * Share sends (finished ones), permanence once shared, and that a save from a
 * page that read the card before someone else saved it is refused
 * (progress_card_stale), so two Class teachers of a split term, or two tabs,
 * never wipe each other's areas unseen. The checks
 * here come first only so a refusal arrives in plain words; the
 * place-in-class check (#96), the rule every remark keeps, is the one rule of
 * this file's own.
 *
 * The school comes from the address (#34). A read that fails while checking
 * answers "Couldn't reach Rahat just now", never a wrong refusal (#142).
 */

import { revalidatePath } from "next/cache";
import { PROGRESS_CARD_COPY } from "@/app/[school]/your-class/progress-card/copy";
import { AREA_REMARK_MAX, areasFromInput, type AreaInput } from "@/lib/progress-card/areas";
import { findRankPhrase } from "@/lib/remarks/place-in-class";
import { isUuid } from "@/lib/school/sessions";
import { staffForAction, type StaffActor } from "@/lib/school/staff-actor";

const words = PROGRESS_CARD_COPY.refusals;

export type ProgressCardResult = { ok: true } | { ok: false; error: string };

/** A save answers the moment it saved, which the page sends with its next save; stale when someone saved the card first. */
export type ProgressCardSaved = { ok: true; savedAt: string } | { ok: false; error: string; stale?: true };

/** A moment as the database writes it ("2027-03-12T09:15:02.123456+00:00"), passed back as it came, never through a Date, which keeps only milliseconds. */
const MOMENT = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}(:?\d{2})?)$/;

/** The person, in the school of the address, or why not. */
async function gate(slug: string): Promise<{ ok: true; actor: StaffActor } | { ok: false; error: string }> {
  const result = await staffForAction(slug);
  if (result.ok) return result;
  return { ok: false, error: result.refusal === "try_again" ? words.tryAgain : result.refusal === "sign_in" ? words.signIn : words.notClassTeacher };
}

/** The database's refusals, in words. */
function refusal(error: { code?: string; hint?: string | null; message?: string }, where: string, fallback: string): { ok: false; error: string; stale?: true } {
  switch (error.hint) {
    case "progress_card_stale":
      return { ok: false, error: words.stale, stale: true };
    case "progress_card_not_class_teacher":
      return { ok: false, error: words.notClassTeacher };
    case "progress_card_off":
      return { ok: false, error: words.off };
    case "progress_card_term":
      return { ok: false, error: words.term };
    case "progress_card_areas":
      return { ok: false, error: words.areas };
    case "progress_card_shared":
      return { ok: false, error: words.shared };
  }
  if (error.code === "42501") return { ok: false, error: words.notClassTeacher };
  console.error(`[progress-card] ${where} failed:`, error);
  return { ok: false, error: fallback };
}

export type ProgressCardInput = {
  studentId: string;
  termId: string;
  /** Each area's level (or none) and remark, by the area's key. */
  areas: Partial<Record<string, AreaInput>>;
  /** When the card the page shows was last saved, as the database wrote it, or null when it had no card yet. */
  seen: string | null;
};

/** Saves the child's card for the term: written new, or changed until it is shared. */
export async function saveProgressCard(slug: string, input: ProgressCardInput): Promise<ProgressCardSaved> {
  const g = await gate(slug);
  if (!g.ok) return g;
  if (!isUuid(input.studentId)) return { ok: false, error: words.notClassTeacher };
  if (!isUuid(input.termId)) return { ok: false, error: words.term };
  if (input.seen !== null && (typeof input.seen !== "string" || !MOMENT.test(input.seen))) return { ok: false, error: words.stale, stale: true };
  const built = areasFromInput(input.areas);
  if (!built.ok) return { ok: false, error: words.remarkWithoutLevel(built.remarkWithoutLevel) };
  for (const area of Object.values(built.areas)) {
    if (!area?.remark) continue;
    if (area.remark.length > AREA_REMARK_MAX) return { ok: false, error: words.areas };
    const rank = findRankPhrase(area.remark);
    if (rank) return { ok: false, error: words.rank(rank) };
  }

  const { data, error } = await g.actor.supabase.rpc("write_progress_card", {
    p_student: input.studentId,
    p_term: input.termId,
    p_areas: built.areas,
    p_seen: input.seen,
  });
  if (error) return refusal(error, "write_progress_card", words.couldntSave);
  revalidatePath("/[school]", "layout");
  const savedAt = Array.isArray(data) ? data[0]?.saved_at : undefined;
  if (typeof savedAt !== "string") {
    // Saved, but the moment did not come back: the page's next save would be refused, so it opens the card again.
    console.error("[progress-card] write_progress_card answered no moment");
    return { ok: false, error: words.stale, stale: true };
  }
  return { ok: true, savedAt };
}

/** The Class teacher shares the term's finished cards of her Section with the families; answers how many went. */
export async function shareProgressCards(
  slug: string,
  sectionId: string,
  termId: string,
): Promise<{ ok: true; shared: number } | { ok: false; error: string }> {
  const g = await gate(slug);
  if (!g.ok) return g;
  if (!isUuid(sectionId)) return { ok: false, error: words.notClassTeacher };
  if (!isUuid(termId)) return { ok: false, error: words.term };
  const { data, error } = await g.actor.supabase.rpc("share_progress_cards", { p_section: sectionId, p_term: termId });
  if (error) return refusal(error, "share_progress_cards", words.couldntShare);
  revalidatePath("/[school]", "layout");
  return { ok: true, shared: typeof data === "number" ? data : 0 };
}
