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
 *  - announceCalendarChange: "Tell staff and families?" answered yes, for a
 *    change in the next seven days (the owner's answer 3): the sentence the
 *    page showed the admin goes to every member of staff and the families of
 *    the day's Classes (announce_calendar_change; lib/calendar/announce.ts).
 *  - plannerUploadLinks, readPlanner, savePlannerDays: the school's year
 *    planner (step 3; the owner's answer 1a). One-time upload links into the
 *    private bucket school-guides, made with the secret key only after the
 *    admin's own read has found the session, so the browser sends the file
 *    straight to storage, as the book lists do; then record_calendar_file
 *    records the pages and Rahat reads them (lib/calendar/planner-reader.ts)
 *    into days the admin reviews; the days the admin keeps are saved in one
 *    call of save_calendar_days, naming the upload they were read from.
 *    Once its days are saved, or 30 days after it arrived if they never
 *    are, Rahat's clock erases the planner's pages and keeps their record
 *    (lib/calendar/planner-clock.ts; audit F-096), so a page being erased is
 *    never read again.
 *
 * Every action re-checks who is asking (gateAdmin: signed in, and the admin of
 * the school in the address), then calls the database's function as the
 * admin, which checks the admin again, checks every rule, keeps the history
 * and writes the ledger line. The checks here come first only so a refusal
 * can name the field and the session's dates; the database has the last word.
 */

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { gateAdmin } from "@/app/[school]/admin/action-gate";
import { ADMIN_COPY } from "@/app/[school]/admin/copy";
import { calendarCopy, type CalendarCopy } from "@/app/[school]/admin/calendar/copy";
import { checkDayFields, outsideSession, type DayFields } from "@/app/[school]/admin/calendar/day-check";
import { TELL_LIMIT } from "@/lib/calendar/announce";
import { isSaturdays } from "@/lib/calendar/days";
import { checkReading, plannerPath, type PlannerReading } from "@/lib/calendar/planner";
import { readPlannerPages, type PlannerPage } from "@/lib/calendar/planner-reader";
import { readSessionCalendar } from "@/lib/calendar/read";
import { createRateLimiter } from "@/lib/rate-limit";
import type { AdminActor } from "@/lib/school/admin-action";
import { isUuid } from "@/lib/school/sessions";
import { cleanName } from "@/lib/school/validate";
import type { SetupResult } from "@/lib/school/setup-result";
import { FILE_TYPES, GUIDE_BUCKET, pagesProblem } from "@/lib/school/welcome-guide-rules";
import { readSchoolSettings } from "@/lib/settings/read";
import { createAdminClient } from "@/lib/supabase/admin";
import { DEFAULT_TERMS, termsFor } from "@/lib/terms";
import { arrivedFolder } from "@/lib/documents/arrived-file";
import { DOCUMENTS_WORDS } from "@/lib/documents/words";
import { arrivingPath } from "@/lib/documents/rules";

export type CalendarWeekInput = { sessionId: string; classLevelId: string | null; saturdays: string };

export type CalendarDayInput = DayFields & {
  sessionId: string;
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
    case "calendar_days_list":
      return { ok: false, error: words.review.nothingTicked };
    case "calendar_file_unknown":
      return { ok: false, error: e.fileGone };
    case "calendar_file_empty":
      return { ok: false, error: e.nothingArrived };
    case "calendar_announcement":
      return { ok: false, error: e.announcement };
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

export async function saveCalendarDay(slug: string, input: CalendarDayInput): Promise<SetupResult> {
  const plain = calendarCopy(DEFAULT_TERMS);
  if (!isUuid(input.sessionId)) return { ok: false, error: plain.errors.sessionGone };
  const checked = checkDayFields(input, plain);
  if (!checked.ok) return checked;
  if (input.replaces !== null && !isUuid(input.replaces)) return { ok: false, error: plain.errors.dayGone };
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
  const outside = outsideSession(input, { name: session.name, startsOn: session.starts_on, endsOn: session.ends_on }, words);
  if (outside) return outside;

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

export async function announceCalendarChange(slug: string, input: { dayId: string; what: string }): Promise<SetupResult> {
  const words = calendarCopy(DEFAULT_TERMS);
  if (!isUuid(input?.dayId)) return { ok: false, error: words.errors.dayGone };
  const what = typeof input.what === "string" ? input.what.trim() : "";
  if (what === "" || what.length > TELL_LIMIT) return { ok: false, error: words.errors.announcement };
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  const { error } = await actor.supabase.rpc("announce_calendar_change", { p_day: input.dayId, p_what: what });
  if (error) return refusal(error, await wordsFor(actor), "announce");
  revalidatePath("/[school]", "layout");
  return { ok: true };
}

// ─── the year planner ───────────────────────────────────────────────────────

/** Each reading is a paid model call: a few per admin in ten minutes is plenty. */
const readings = createRateLimiter({ windowMs: 10 * 60_000, max: 6 });

/** The session, read as the admin: one of this school's, with its dates. */
async function readSession(actor: AdminActor, sessionId: string) {
  return actor.supabase
    .from("academic_sessions")
    .select("name, starts_on, ends_on")
    .eq("school_id", actor.schoolId)
    .eq("id", sessionId)
    .maybeSingle();
}

export type PlannerLinksResult =
  | { ok: true; fileId: string; links: { n: number; path: string; token: string }[] }
  | { ok: false; error: string };

/** One-time links to upload a session's planner straight to storage. */
export async function plannerUploadLinks(
  slug: string,
  input: { sessionId: string; files: { type: string; size: number }[] },
): Promise<PlannerLinksResult> {
  const words = calendarCopy(DEFAULT_TERMS);
  if (!isUuid(input?.sessionId)) return { ok: false, error: words.errors.sessionGone };
  const files = (Array.isArray(input?.files) ? input.files : []).map((f) => ({ type: String(f?.type ?? ""), size: Number(f?.size ?? 0) }));
  const problem = pagesProblem(files);
  if (problem) return { ok: false, error: words.errors.files[problem] };
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  const session = await readSession(actor, input.sessionId);
  if (session.error) return failed("planner session read", session.error);
  if (!session.data) return { ok: false, error: words.errors.sessionGone };

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch (e) {
    console.error("[setup-calendar] admin client unavailable:", e);
    return { ok: false, error: words.errors.uploadsUnavailable };
  }
  const fileId = randomUUID();
  try {
    const links = await Promise.all(
      files.map(async (f, i) => {
        const path = plannerPath(actor.schoolId, input.sessionId, fileId, i + 1, f.type as keyof typeof FILE_TYPES);
        const signed = await admin.storage.from(GUIDE_BUCKET).createSignedUploadUrl(arrivingPath(path));
        if (signed.error || !signed.data) throw signed.error ?? new Error("no upload link");
        return { n: i + 1, path: arrivingPath(path), token: signed.data.token };
      }),
    );
    return { ok: true, fileId, links };
  } catch (e) {
    console.error("[setup-calendar] couldn't make upload links:", e);
    return { ok: false, error: words.errors.uploadStart };
  }
}

export type ReadPlannerResult = { ok: true; fileId: string; reading: PlannerReading } | { ok: false; error: string };

/**
 * Records the pages that arrived (record_calendar_file, which checks the admin
 * again and each file's type and size), then has Rahat read them. The pages
 * are kept whatever the reading gives; the reading itself is only returned,
 * for the admin to review, and saved by savePlannerDays.
 */
export async function readPlanner(slug: string, input: { sessionId: string; fileId: string }): Promise<ReadPlannerResult> {
  const plain = calendarCopy(DEFAULT_TERMS);
  if (!isUuid(input?.sessionId)) return { ok: false, error: plain.errors.sessionGone };
  if (!isUuid(input?.fileId)) return { ok: false, error: plain.errors.fileGone };
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;
  const words = await wordsFor(actor);

  // Pages just sent lose the place they were taken before they are recorded
  // (#1916); pages already kept are not waiting, and are read as they are.
  const clean = await arrivedFolder(GUIDE_BUCKET, `${actor.schoolId}/calendars/${input.sessionId}`, `${input.fileId}-`);
  if (!clean.ok) return { ok: false, error: clean.why === "notThat" ? DOCUMENTS_WORDS.photoUnreadable : words.errors.readFailed };
  const recorded = await actor.supabase.rpc("record_calendar_file", { p_session: input.sessionId, p_file: input.fileId });
  if (recorded.error) return refusal(recorded.error, words, "planner record");
  revalidatePath("/[school]", "layout");

  if (!readings.check(actor.staffId).ok) return { ok: false, error: words.errors.tooManyReads };

  let pages: PlannerPage[];
  let context: Parameters<typeof checkReading>[1];
  let session: { name: string; starts_on: string; ends_on: string };
  let classes: { id: string; name: string }[];
  try {
    const [sessionRes, classesRes, filesRes, calendar] = await Promise.all([
      readSession(actor, input.sessionId),
      actor.supabase.from("class_levels").select("id, name").eq("school_id", actor.schoolId).order("sort_order"),
      actor.supabase
        .from("calendar_files")
        .select("n, storage_path, content_type, erasing_since")
        .eq("school_id", actor.schoolId)
        .eq("session_id", input.sessionId)
        .eq("file_id", input.fileId)
        .order("n"),
      readSessionCalendar(actor.supabase, actor.schoolId, input.sessionId),
    ]);
    if (sessionRes.error || classesRes.error || filesRes.error) throw sessionRes.error ?? classesRes.error ?? filesRes.error;
    if (!sessionRes.data) return { ok: false, error: words.errors.sessionGone };
    // A planner read in has its pages erased by the clock (audit F-096): once claimed, nobody reads them again.
    if (!filesRes.data?.length || filesRes.data.some((f) => Boolean(f.erasing_since))) {
      readings.forget(actor.staffId);
      return { ok: false, error: words.errors.fileGone };
    }
    session = sessionRes.data;
    classes = classesRes.data ?? [];
    context = {
      session: { startsOn: session.starts_on, endsOn: session.ends_on },
      classes,
      existing: calendar.calendar.days,
    };
    const storage = createAdminClient().storage.from(GUIDE_BUCKET);
    pages = await Promise.all(
      filesRes.data.map(async (f) => {
        const { data, error } = await storage.download(f.storage_path);
        if (error || !data) throw error ?? new Error("no file");
        return { contentType: f.content_type as PlannerPage["contentType"], data: Buffer.from(await data.arrayBuffer()) };
      }),
    );
  } catch (e) {
    readings.forget(actor.staffId);
    return failed("planner read", e);
  }

  const result = await readPlannerPages(pages, {
    sessionName: session.name,
    startsOn: session.starts_on,
    endsOn: session.ends_on,
    classes: classes.map((c) => c.name),
  });
  if (!result.ok) {
    readings.forget(actor.staffId);
    return { ok: false, error: result.reason === "no_key" ? words.errors.readUnavailable : words.errors.readFailed };
  }
  return { ok: true, fileId: input.fileId, reading: checkReading(result.reading, context) };
}

export type PlannerSaveInput = {
  sessionId: string;
  /** The upload the days were read from. */
  fileId: string;
  /** The school's Saturdays to save with them, or empty to keep the calendar's. */
  saturdays: string;
  days: DayFields[];
};

/**
 * Saves what the admin kept of a reading: the school's Saturdays first when
 * they start the calendar or change it, then every day in one call of
 * save_calendar_days, which takes them all or none and names the upload.
 */
export async function savePlannerDays(slug: string, input: PlannerSaveInput): Promise<SetupResult> {
  const plain = calendarCopy(DEFAULT_TERMS);
  if (!isUuid(input?.sessionId)) return { ok: false, error: plain.errors.sessionGone };
  if (!isUuid(input?.fileId)) return { ok: false, error: plain.errors.fileGone };
  if (input.saturdays !== "" && !isSaturdays(input.saturdays)) return { ok: false, error: plain.errors.saturdays, field: "saturdays" };
  const days = Array.isArray(input.days) ? input.days : [];
  const checked: { name: string; marksDueOn: string | null; day: DayFields }[] = [];
  for (const day of days) {
    const c = checkDayFields(day, plain);
    if (!c.ok) return { ok: false, error: plain.review.lineProblem(cleanName(day?.name) || "A line", c.error) };
    checked.push({ name: c.name, marksDueOn: c.marksDueOn, day });
  }
  if (checked.length === 0 && input.saturdays === "") return { ok: false, error: plain.review.nothingTicked };
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;
  const words = await wordsFor(actor);

  const [sessionRes, weekRes] = await Promise.all([
    readSession(actor, input.sessionId),
    actor.supabase
      .from("calendar_weeks")
      .select("saturdays")
      .eq("school_id", actor.schoolId)
      .eq("session_id", input.sessionId)
      .is("class_level_id", null)
      .is("removed_at", null)
      .maybeSingle(),
  ]);
  if (sessionRes.error) return failed("planner session read", sessionRes.error);
  if (weekRes.error) return failed("planner week read", weekRes.error);
  const session = sessionRes.data;
  if (!session) return { ok: false, error: words.errors.sessionGone };
  for (const c of checked) {
    const outside = outsideSession(c.day, { name: session.name, startsOn: session.starts_on, endsOn: session.ends_on }, words);
    if (outside) return { ok: false, error: words.review.lineProblem(c.name, outside.error) };
  }

  const now = weekRes.data?.saturdays ?? null;
  if (now === null && input.saturdays === "") return { ok: false, error: words.errors.notStarted, field: "saturdays" };
  if (input.saturdays !== "" && input.saturdays !== now) {
    const week = await actor.supabase.rpc("save_calendar_week", {
      p_session: input.sessionId,
      p_class_level: null,
      p_saturdays: input.saturdays,
    });
    if (week.error) return refusal(week.error, words, "planner week save");
  }

  if (checked.length > 0) {
    const { error } = await actor.supabase.rpc("save_calendar_days", {
      p_session: input.sessionId,
      p_file: input.fileId,
      p_days: checked.map((c) => ({
        kind: c.day.kind,
        name: c.name,
        starts_on: c.day.startsOn,
        ends_on: c.day.endsOn,
        whole_school: c.day.wholeSchool,
        class_level_ids: c.day.wholeSchool ? [] : [...c.day.classLevelIds],
        marks_due_on: c.marksDueOn,
        replaces: null,
      })),
    });
    if (error) {
      revalidatePath("/[school]", "layout");
      return refusal(error, words, "planner days save");
    }
  }
  revalidatePath("/[school]", "layout");
  return { ok: true };
}
