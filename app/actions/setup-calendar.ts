"use server";

/**
 * School set-up: the session's calendar, typed by the admin (the school
 * calendar flow, step 1; migration 20261030140000).
 *
 *  - saveCalendarWeek: the school's Saturdays, which start a session's
 *    calendar, or a Class's own (save_calendar_week).
 *  - removeCalendarWeek: a Class follows the school's Saturdays again.
 *  - saveCalendarDay: a holiday or break, a working day, an exam week, a PTM
 *    or an event, added or changed (save_calendar_days, one day at a time; a
 *    change is a new row naming the one it replaces).
 *  - removeCalendarDay: a day taken off the calendar, kept as a record.
 *
 * Every action re-checks who is asking (gateAdmin: signed in, and the admin of
 * the school in the address), then calls the database's function as the
 * admin, which checks the admin again, checks every rule, keeps the history
 * and writes the ledger line. The checks here come first only so a refusal
 * can name the field and the session's dates; the database has the last word.
 */

import { revalidatePath } from "next/cache";
import { gateAdmin } from "@/app/[school]/admin/action-gate";
import { ADMIN_COPY } from "@/app/[school]/admin/copy";
import { calendarCopy, type CalendarCopy } from "@/app/[school]/admin/calendar/copy";
import { DAY_NAME_LIMIT, MARKS_DUE_WITHIN, addDays, isDayKind, isSaturdays } from "@/lib/calendar/days";
import type { AdminActor } from "@/lib/school/admin-action";
import { rangeInWords } from "@/lib/school/dates";
import { isUuid } from "@/lib/school/sessions";
import type { SetupResult } from "@/lib/school/setup-result";
import { checkDay, checkRange, cleanName } from "@/lib/school/validate";
import { readSchoolSettings } from "@/lib/settings/read";
import { DEFAULT_TERMS, termsFor } from "@/lib/terms";

export type CalendarWeekInput = { sessionId: string; classLevelId: string | null; saturdays: string };

export type CalendarDayInput = {
  sessionId: string;
  kind: string;
  name: string;
  startsOn: string;
  endsOn: string;
  wholeSchool: boolean;
  classLevelIds: readonly string[];
  /** An exam week's, or empty. */
  marksDueOn: string;
  /** The day this one changes, or null for a new one. */
  replaces: string | null;
};

type Refusal = Extract<SetupResult, { ok: false }>;
type DbError = { code?: string; message?: string; hint?: string };

/** The words, in the school's own terms where a refusal needs them. */
async function wordsFor(actor: AdminActor): Promise<CalendarCopy> {
  try {
    return calendarCopy(termsFor(await readSchoolSettings(actor.supabase, actor.schoolId)));
  } catch {
    return calendarCopy(DEFAULT_TERMS);
  }
}

function failed(where: string, error: unknown): Refusal {
  console.error(`[setup-calendar] ${where} failed:`, error);
  return { ok: false, error: ADMIN_COPY.refusals.tryAgain };
}

/** The database's refusal, in words. */
function refusal(error: DbError, words: CalendarCopy, where: string): Refusal {
  const e = words.errors;
  switch (error.hint) {
    case "calendar_not_allowed":
      return { ok: false, error: ADMIN_COPY.refusals.notAdmin };
    case "calendar_not_started":
      return { ok: false, error: e.notStarted, field: "saturdays" };
    case "calendar_saturdays":
      return { ok: false, error: e.saturdays, field: "saturdays" };
    case "calendar_class_unknown":
      return { ok: false, error: e.classGone, field: "classLevel" };
    case "calendar_week_unknown":
      return { ok: false, error: e.weekGone };
    case "calendar_week_school":
      return { ok: false, error: e.weekSchool };
    case "calendar_day_kind":
      return { ok: false, error: e.kind, field: "kind" };
    case "calendar_day_name":
      return { ok: false, error: e.nameTooLong, field: "name" };
    case "calendar_day_dates":
      return { ok: false, error: e.outsideSessionUnknown, field: "dates" };
    case "calendar_day_classes":
      return { ok: false, error: e.classes, field: "classes" };
    case "calendar_marks_due":
      return { ok: false, error: e.marksDue, field: "marksDue" };
    case "calendar_day_unknown":
      return { ok: false, error: e.dayGone };
    default:
      return error.code === "42501" ? { ok: false, error: ADMIN_COPY.refusals.notAdmin } : failed(where, error);
  }
}

export async function saveCalendarWeek(slug: string, input: CalendarWeekInput): Promise<SetupResult> {
  const words = calendarCopy(DEFAULT_TERMS);
  if (!isUuid(input.sessionId)) return { ok: false, error: words.errors.sessionGone };
  if (!isSaturdays(input.saturdays)) return { ok: false, error: words.errors.saturdays, field: "saturdays" };
  if (input.classLevelId !== null && !isUuid(input.classLevelId)) {
    return { ok: false, error: words.errors.classGone, field: "classLevel" };
  }
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  const { data, error } = await actor.supabase.rpc("save_calendar_week", {
    p_session: input.sessionId,
    p_class_level: input.classLevelId,
    p_saturdays: input.saturdays,
  });
  if (error) return refusal(error, await wordsFor(actor), "week save");
  revalidatePath("/[school]", "layout");
  return { ok: true, id: data ?? undefined };
}

export async function removeCalendarWeek(slug: string, weekId: string): Promise<SetupResult> {
  const words = calendarCopy(DEFAULT_TERMS);
  if (!isUuid(weekId)) return { ok: false, error: words.errors.weekGone };
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  const { error } = await actor.supabase.rpc("remove_calendar_week", { p_week: weekId });
  if (error) return refusal(error, await wordsFor(actor), "week remove");
  revalidatePath("/[school]", "layout");
  return { ok: true };
}

/** The form's own checks, before anyone is asked: the field at fault, in words. */
function checkDayInput(input: CalendarDayInput, words: CalendarCopy): Refusal | { ok: true; name: string; marksDueOn: string | null } {
  const e = words.errors;
  if (!isDayKind(input.kind)) return { ok: false, error: e.kind, field: "kind" };
  const name = cleanName(input.name);
  if (!name) return { ok: false, error: e.nameRequired, field: "name" };
  if (name.length > DAY_NAME_LIMIT) return { ok: false, error: e.nameTooLong, field: "name" };
  const range = checkRange(input.startsOn, input.endsOn, { allowSameDay: true });
  if (!range.ok) {
    return {
      ok: false,
      field: "dates",
      error: range.reason === "missing" ? e.datesRequired : range.reason === "not_a_date" ? e.notADate : e.endsBeforeStarts,
    };
  }
  const classes = Array.isArray(input.classLevelIds) ? input.classLevelIds : [];
  if (input.wholeSchool ? classes.length > 0 : classes.length === 0 || !classes.every(isUuid)) {
    return { ok: false, error: e.classes, field: "classes" };
  }
  let marksDueOn: string | null = null;
  if (input.kind === "exam" && String(input.marksDueOn ?? "").trim() !== "") {
    const due = checkDay(input.marksDueOn);
    if (!due.ok) return { ok: false, error: e.marksDueNotADate, field: "marksDue" };
    if (due.day < input.endsOn || due.day > addDays(input.endsOn, MARKS_DUE_WITHIN)) {
      return { ok: false, error: e.marksDue, field: "marksDue" };
    }
    marksDueOn = due.day;
  }
  if (input.replaces !== null && !isUuid(input.replaces)) return { ok: false, error: e.dayGone };
  return { ok: true, name, marksDueOn };
}

export async function saveCalendarDay(slug: string, input: CalendarDayInput): Promise<SetupResult> {
  const plain = calendarCopy(DEFAULT_TERMS);
  if (!isUuid(input.sessionId)) return { ok: false, error: plain.errors.sessionGone };
  const checked = checkDayInput(input, plain);
  if (!checked.ok) return checked;
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;
  const words = await wordsFor(actor);

  // The session's dates, so a day outside them is refused with the dates in words.
  const { data: session, error: readError } = await actor.supabase
    .from("academic_sessions")
    .select("name, starts_on, ends_on")
    .eq("school_id", actor.schoolId)
    .eq("id", input.sessionId)
    .maybeSingle();
  if (readError) return failed("session read", readError);
  if (!session) return { ok: false, error: words.errors.sessionGone };
  if (input.startsOn < session.starts_on || input.endsOn > session.ends_on) {
    return {
      ok: false,
      error: words.errors.outsideSession(session.name, rangeInWords(session.starts_on, session.ends_on)),
      field: "dates",
    };
  }

  const { data, error } = await actor.supabase.rpc("save_calendar_days", {
    p_session: input.sessionId,
    p_days: [
      {
        kind: input.kind,
        name: checked.name,
        starts_on: input.startsOn,
        ends_on: input.endsOn,
        whole_school: input.wholeSchool,
        class_level_ids: input.wholeSchool ? [] : [...input.classLevelIds],
        marks_due_on: checked.marksDueOn,
        replaces: input.replaces,
      },
    ],
  });
  if (error) return refusal(error, words, "day save");
  revalidatePath("/[school]", "layout");
  return { ok: true, id: data?.[0] };
}

export async function removeCalendarDay(slug: string, dayId: string): Promise<SetupResult> {
  const words = calendarCopy(DEFAULT_TERMS);
  if (!isUuid(dayId)) return { ok: false, error: words.errors.dayGone };
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  const { error } = await actor.supabase.rpc("remove_calendar_day", { p_day: dayId });
  if (error) return refusal(error, await wordsFor(actor), "day remove");
  revalidatePath("/[school]", "layout");
  return { ok: true };
}
