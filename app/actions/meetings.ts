"use server";

/**
 * Setting up, changing and cancelling a meeting or class by hand (the My
 * calendar plan, pull request 3). Each is one database step (add_meeting,
 * change_meeting, cancel_meeting and cancel_meeting_day, migration
 * 20261107150000), which holds the rules: who may invite whom (families
 * exactly as a notice of the person's reaches them, colleagues freely),
 * that only the organiser changes or cancels a meeting, and that nothing
 * over or cancelled changes. The checks here come first so a refusal
 * arrives in words beside its field.
 *
 * "I can't come" for one day, or taking it back, is answer_meeting() for a
 * member of staff the meeting invites (pull request 5); the organiser sees
 * it on their card and in For your information.
 *
 * The school comes from the address (#34), and the person is read again
 * from their sign-in (staffForAction). A second press of Add, or a retry
 * after a dropped answer, carries the same request key, and the database
 * answers the meeting the first press made instead of adding it twice.
 */

import { revalidatePath } from "next/cache";
import { todayInIndia } from "@/lib/attendance/register";
import { isValidISODate } from "@/lib/dates";
import { checkMeeting, MEETING_FORM_WORDS, type CheckedMeeting, type MeetingField, type MeetingInput } from "@/lib/my-calendar/meeting-form";
import { MY_CALENDAR_WORDS } from "@/lib/my-calendar/words";
import { isUuid } from "@/lib/school/sessions";
import { staffForAction } from "@/lib/school/staff-actor";

const words = MEETING_FORM_WORDS.errors;

export type MeetingResult = { ok: true; id: string; startsOn: string } | { ok: false; error: string; field?: MeetingField };
export type CancelResult = { ok: true } | { ok: false; error: string };

type DbError = { code?: string; hint?: string | null; message?: string };

/** The database's refusals of a meeting, in words, with the field at fault. */
function refusal(error: DbError, where: string): { ok: false; error: string; field?: MeetingField } {
  switch (error.hint) {
    case "meeting_title":
      return { ok: false, error: words.title, field: "title" };
    case "meeting_note":
      return { ok: false, error: words.noteLong, field: "note" };
    case "meeting_link":
      return { ok: false, error: words.link, field: "link" };
    case "meeting_place":
      return { ok: false, error: words.placeLong, field: "place" };
    case "meeting_minutes":
      return { ok: false, error: words.minutes, field: "minutes" };
    case "meeting_when":
      return { ok: false, error: words.startsAt, field: "startsAt" };
    case "meeting_past":
      return { ok: false, error: words.past, field: "startsOn" };
    case "meeting_repeat":
      return { ok: false, error: words.untilFar, field: "untilOn" };
    case "meeting_no_days":
      return { ok: false, error: words.noDays, field: "weekdays" };
    case "meeting_invites":
    case "meeting_audience_unknown":
      return { ok: false, error: words.invites, field: "invites" };
    case "meeting_out_of_reach":
      return { ok: false, error: words.outOfReach, field: "invites" };
    case "meeting_not_staff":
      return { ok: false, error: words.notStaff };
    case "meeting_not_yours":
      return { ok: false, error: words.notYours };
    case "meeting_cancelled":
      return { ok: false, error: words.cancelled };
    case "meeting_over":
      return { ok: false, error: words.over };
  }
  if (error.code === "42501") return { ok: false, error: words.notStaff };
  console.error(`[meetings] ${where} failed:`, error);
  return { ok: false, error: words.tryAgain };
}

const gateWords = (refusal: "sign_in" | "not_staff" | "try_again") =>
  refusal === "sign_in" ? words.signIn : refusal === "not_staff" ? words.notStaff : words.tryAgain;

/** The checked meeting as the database's arguments. */
function fields(m: CheckedMeeting) {
  return {
    p_title: m.title,
    p_starts_on: m.startsOn,
    p_starts_at: m.startsAt,
    p_minutes: m.minutes,
    p_weekdays: m.weekdays,
    ...(m.untilOn ? { p_until_on: m.untilOn } : {}),
    ...(m.link ? { p_link: m.link } : {}),
    ...(m.place ? { p_place: m.place } : {}),
    p_note: m.note,
    p_invites: m.invites,
  };
}

/**
 * Sets up a meeting or class, with its invitations. `cardId` is the person's
 * own Rahat card it came from ("Add to calendar", lib/agent/changes/meetings.ts),
 * which add_meeting() checks is theirs and records; none from the form.
 */
export async function addMeeting(slug: string, requestKey: string, input: MeetingInput, cardId: string | null = null): Promise<MeetingResult> {
  const checked = checkMeeting(input, todayInIndia(), words);
  if (!checked.ok) return checked;
  if (!isUuid(requestKey) || (cardId !== null && !isUuid(cardId))) return { ok: false, error: words.tryAgain };

  const gate = await staffForAction(slug);
  if (!gate.ok) return { ok: false, error: gateWords(gate.refusal) };
  const { supabase, schoolId } = gate.actor;

  const { data, error } = await supabase.rpc("add_meeting", { p_school_id: schoolId, p_request_key: requestKey, ...fields(checked.meeting), ...(cardId ? { p_card: cardId } : {}) });
  if (error) return refusal(error, "add_meeting");
  if (!data) return { ok: false, error: words.tryAgain };
  revalidatePath("/[school]", "layout");
  return { ok: true, id: data, startsOn: checked.meeting.startsOn };
}

/** The organiser changes their meeting: everything at once. `keepsStart` is its first day as it was. */
export async function changeMeeting(slug: string, meetingId: string, keepsStart: string, input: MeetingInput): Promise<MeetingResult> {
  if (!isUuid(meetingId)) return { ok: false, error: words.notYours };
  const checked = checkMeeting(input, todayInIndia(), words, isValidISODate(keepsStart) ? keepsStart : null);
  if (!checked.ok) return checked;

  const gate = await staffForAction(slug);
  if (!gate.ok) return { ok: false, error: gateWords(gate.refusal) };

  const { error } = await gate.actor.supabase.rpc("change_meeting", { p_meeting_id: meetingId, ...fields(checked.meeting) });
  if (error) return refusal(error, "change_meeting");
  revalidatePath("/[school]", "layout");
  return { ok: true, id: meetingId, startsOn: checked.meeting.startsOn };
}

const cancelWords = MY_CALENDAR_WORDS.card.meeting;

/** The organiser cancels one day of their meeting, or, with no day, every day still to come. */
export async function cancelMeeting(slug: string, meetingId: string, on: string | null): Promise<CancelResult> {
  if (!isUuid(meetingId) || (on !== null && !isValidISODate(on))) return { ok: false, error: cancelWords.failed };
  const gate = await staffForAction(slug);
  if (!gate.ok) return { ok: false, error: gateWords(gate.refusal) };

  const { error } =
    on === null
      ? await gate.actor.supabase.rpc("cancel_meeting", { p_meeting_id: meetingId })
      : await gate.actor.supabase.rpc("cancel_meeting_day", { p_meeting_id: meetingId, p_on: on });
  if (error) {
    const said = refusal(error, on === null ? "cancel_meeting" : "cancel_meeting_day");
    return { ok: false, error: said.error === words.tryAgain ? cancelWords.failed : said.error };
  }
  revalidatePath("/[school]", "layout");
  return { ok: true };
}

/** "I can't come" to one day of a meeting that invites the person, or taking it back (cantCome false). */
export async function answerMeeting(slug: string, meetingId: string, on: string, cantCome: boolean): Promise<CancelResult> {
  const failed = MY_CALENDAR_WORDS.card.meeting.answerFailed;
  if (!isUuid(meetingId) || !isValidISODate(on) || typeof cantCome !== "boolean") return { ok: false, error: failed };
  const gate = await staffForAction(slug);
  if (!gate.ok) return { ok: false, error: gateWords(gate.refusal) };

  const { error } = await gate.actor.supabase.rpc("answer_meeting", { p_meeting_id: meetingId, p_on: on, p_cant_come: cantCome });
  if (error) {
    if (error.hint === "meeting_cancelled") return { ok: false, error: MY_CALENDAR_WORDS.card.meeting.answerCancelled };
    if (error.hint === "meeting_over") return { ok: false, error: MY_CALENDAR_WORDS.card.meeting.answerOver };
    if (error.hint !== "meeting_not_invited" && error.hint !== "meeting_no_such_day" && error.hint !== "meeting_yours") {
      console.error("[meetings] answer_meeting failed:", error);
    }
    return { ok: false, error: failed };
  }
  revalidatePath("/[school]", "layout");
  return { ok: true };
}
