"use server";

/**
 * School set-up › Clubs, houses and teams › Club choices
 * (docs/school-architecture.md, "Families choose the clubs"): the admin
 * writes what each club is, which families read before they choose.
 *
 * Every action re-checks who is asking (gateAdmin) and writes through the
 * admin's own Supabase session, so the rules of migration 20261223230000
 * still decide.
 */

import { revalidatePath } from "next/cache";
import { gateAdmin } from "@/app/[school]/admin/action-gate";
import { clubsCopy } from "@/app/[school]/admin/clubs/copy";
import { ADMIN_COPY } from "@/app/[school]/admin/copy";
import { recordEvent } from "@/lib/events";
import type { AdminActor } from "@/lib/school/admin-action";
import { checkClubDetails, type ClubDetailsTyped } from "@/lib/school/club-choices";
import { isUuid } from "@/lib/school/sessions";
import { setupErrorKind } from "@/lib/school/setup-errors";
import type { SetupResult } from "@/lib/school/setup-result";
import { readSchoolSettings } from "@/lib/settings/read";
import { termsFor } from "@/lib/terms";

const { errors: E } = clubsCopy();

const WRONG = { about: E.line, learns: E.line, places: E.places, classes: E.noClass } as const;

/** The refusals in the school's own words for a Class, or Rahat's when they can't be read now. */
async function wordsFor(actor: AdminActor) {
  try {
    return clubsCopy(termsFor(await readSchoolSettings(actor.supabase, actor.schoolId))).errors;
  } catch {
    return E;
  }
}

/** Saves what a club is, what children learn there, its places and its Classes, together. */
export async function saveClubDetails(slug: string, clubId: string, input: ClubDetailsTyped): Promise<SetupResult> {
  if (!isUuid(clubId ?? "")) return { ok: false, error: E.gone };
  const typed = checkClubDetails(input);
  if (!typed.ok) return { ok: false, error: WRONG[typed.wrong], field: typed.wrong };
  const { details } = typed;
  if (!details.classes.every((c) => isUuid(c))) return { ok: false, error: E.detailsBad };
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  const saved = await actor.supabase.rpc("save_club_details", {
    p_club: clubId,
    p_about: details.about,
    p_learns: details.learns,
    p_places: details.places,
    p_classes: details.classes,
  });
  if (saved.error) {
    switch (setupErrorKind(saved.error)) {
      case "club_details_bad":
        return { ok: false, error: (await wordsFor(actor)).detailsBad };
      case "club_about_missing":
        return { ok: false, error: E.linesKept };
      case "student_group_gone":
        return { ok: false, error: E.closed };
      case "student_group_not_yours":
      case "not_admin":
        return { ok: false, error: ADMIN_COPY.refusals.notAdmin };
      default:
        console.error("[setup-club-choices] saving a club's details failed:", saved.error);
        return { ok: false, error: ADMIN_COPY.refusals.tryAgain };
    }
  }
  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "student_group",
    entityId: clubId,
    action: "student_group.described",
    payload: details,
  });
  revalidatePath("/[school]", "layout");
  return { ok: true, id: clubId };
}
