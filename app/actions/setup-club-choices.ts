"use server";

/**
 * School set-up › Clubs, houses and teams › Club choices
 * (docs/school-architecture.md, "Families choose the clubs"): the admin
 * writes what each club is, which families read before they choose, then asks
 * every family to choose until the end of a last day, moves that day, or
 * stops asking.
 *
 * Every action re-checks who is asking (gateAdmin) and writes through the
 * admin's own Supabase session, so the rules of migration 20261223230000
 * still decide.
 */

import { revalidatePath } from "next/cache";
import { gateAdmin } from "@/app/[school]/admin/action-gate";
import { clubsCopy } from "@/app/[school]/admin/clubs/copy";
import { ADMIN_COPY } from "@/app/[school]/admin/copy";
import { todayInIndia } from "@/lib/attendance/register";
import { recordEvent } from "@/lib/events";
import type { AdminActor } from "@/lib/school/admin-action";
import { checkClubDetails, CLUB_PLACES_BY, type ClubDetailsTyped } from "@/lib/school/club-choices";
import { dayInWords } from "@/lib/school/dates";
import { isUuid } from "@/lib/school/sessions";
import { setupErrorKind } from "@/lib/school/setup-errors";
import type { SetupResult } from "@/lib/school/setup-result";
import { readSchoolSettings } from "@/lib/settings/read";
import type { Json } from "@/lib/supabase/database.types";
import { termsFor } from "@/lib/terms";

const { errors: E } = clubsCopy();

const ASKING = "asking the families to choose clubs";
const WRONG = { about: E.line, learns: E.line, places: E.places, classes: E.noClass } as const;

/** The refusals in the school's own words for a Class, or Rahat's when they can't be read now. */
async function wordsFor(actor: AdminActor) {
  try {
    return clubsCopy(termsFor(await readSchoolSettings(actor.supabase, actor.schoolId))).errors;
  } catch {
    return E;
  }
}

/** The database's refusal in the admin's words, beside its box where it has one. */
async function refusal(actor: AdminActor, error: Parameters<typeof setupErrorKind>[0], doing: string): Promise<SetupResult> {
  switch (setupErrorKind(error)) {
    case "club_details_bad":
      return { ok: false, error: (await wordsFor(actor)).detailsBad };
    case "club_about_missing":
      return { ok: false, error: doing === ASKING ? E.linesMissing : E.linesKept };
    case "student_group_gone":
      return { ok: false, error: E.closed };
    case "club_round_running":
      return { ok: false, error: E.roundRunning };
    case "club_round_clubs":
      return { ok: false, error: E.roundClubs };
    case "club_round_over":
      return { ok: false, error: E.roundOver };
    case "student_group_not_yours":
    case "not_admin":
      return { ok: false, error: ADMIN_COPY.refusals.notAdmin };
    default:
      console.error(`[setup-club-choices] ${doing} failed:`, error);
      return { ok: false, error: ADMIN_COPY.refusals.tryAgain };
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
  if (saved.error) return refusal(actor, saved.error, "saving a club's details");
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

// ─── asking the families ────────────────────────────────────────────────────

/** Today in India or a later day; the database asks the same (club_round_day). */
const isLastDay = (day: unknown): day is string => typeof day === "string" && dayInWords(day) !== null && day >= todayInIndia();

/** Asks every family to choose among these clubs until the end of the last day, and settles how full clubs give their places. One round at a time (club_round_running), so a second press asks nobody twice. */
export async function askClubChoices(slug: string, input: { clubs?: unknown; lastDay?: unknown; placesBy?: unknown; takeTurns?: unknown }): Promise<SetupResult> {
  const clubs = Array.isArray(input?.clubs) ? [...new Set(input.clubs.map(String))] : [];
  if (clubs.length === 0) return { ok: false, error: E.noClub, field: "clubs" };
  if (!clubs.every((c) => isUuid(c))) return { ok: false, error: E.roundClubs };
  if (!isLastDay(input.lastDay)) return { ok: false, error: E.lastDay, field: "lastDay" };
  const wanted = input.placesBy ?? CLUB_PLACES_BY[0];
  const placesBy = CLUB_PLACES_BY.find((w) => w === wanted);
  if (!placesBy) return { ok: false, error: E.placesBy, field: "placesBy" };
  const takeTurns = placesBy === "draw" && input.takeTurns === true;
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  const asked = await actor.supabase.rpc("ask_club_choices", {
    p_school: actor.schoolId,
    p_clubs: clubs,
    p_last_day: input.lastDay,
    p_places_by: placesBy,
    p_take_turns: takeTurns,
  });
  if (asked.error) return dayRefusal(asked.error) ?? refusal(actor, asked.error, ASKING);
  return keepRound(actor, asked.data, "asked", { clubs, lastDay: input.lastDay, placesBy, takeTurns });
}

/** Another last day for the families, also after the first one is over, until the places are given. */
export async function moveClubRound(slug: string, roundId: string, lastDay: string): Promise<SetupResult> {
  if (!isUuid(roundId ?? "")) return { ok: false, error: E.gone };
  if (!isLastDay(lastDay)) return { ok: false, error: E.lastDay, field: "lastDay" };
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  const { error } = await actor.supabase.rpc("move_club_round", { p_round: roundId, p_last_day: lastDay });
  if (error) return dayRefusal(error) ?? refusal(actor, error, "moving the last day");
  return keepRound(actor, roundId, "moved", { lastDay });
}

/** Stops asking: no family is asked any more, and every child stays where he is. */
export async function stopClubRound(slug: string, roundId: string): Promise<SetupResult> {
  if (!isUuid(roundId ?? "")) return { ok: false, error: E.gone };
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  const { error } = await actor.supabase.rpc("stop_club_round", { p_round: roundId });
  if (error) return refusal(actor, error, "stopping the choice of clubs");
  return keepRound(actor, roundId, "stopped", {});
}

/** The day passed while the form was open. */
function dayRefusal(error: Parameters<typeof setupErrorKind>[0]): SetupResult | null {
  return setupErrorKind(error) === "club_round_day" ? { ok: false, error: E.lastDay, field: "lastDay" } : null;
}

async function keepRound(actor: AdminActor, roundId: string, what: "asked" | "moved" | "stopped", payload: Json): Promise<SetupResult> {
  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "club_choice_round",
    entityId: roundId,
    action: `club_choices.${what}`,
    payload,
  });
  revalidatePath("/[school]", "layout");
  return { ok: true, id: roundId };
}
