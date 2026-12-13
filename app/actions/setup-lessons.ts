"use server";

/**
 * School set-up › Timetable, the week of lessons (docs/timetable.md): the
 * admin sets a Section's lesson in one box of the week (a period on a
 * weekday) with its subject's teaching group, its teacher and maybe a room,
 * changes the teacher or room, or takes the lesson off.
 *
 * Lessons are dated, so the week as it was stays on record. A change starts
 * today while the session runs (or on its first day before it starts): a
 * lesson that starts then is changed or removed in place; one already taught
 * is ended the day before and, for a change, a new one starts that day, as
 * the migration's guard requires (20261115060000, lessons_guard and
 * lessons_remove_guard). Those guards still decide everything else: no
 * teacher in two places, no room holding two groups, nothing beside a
 * whole-Section lesson, a cover keeping its lesson.
 *
 * Every action re-checks who is asking (gateTimetable, which re-reads the
 * user): the admin, or the Timetable in Charge for a Section of their Classes
 * (audit F-250), whose own Supabase session it writes through, so the
 * lessons' write rules refuse anything else too. A read that fails
 * answers "couldn't reach", never "no longer there" (#142).
 */

import { revalidatePath } from "next/cache";
import { gateTimetable, type TimetableActor } from "@/app/[school]/admin/action-gate";
import { groupIsMine } from "@/lib/timetable/holder";
import { ADMIN_COPY } from "@/app/[school]/admin/copy";
import { todayInIndia } from "@/app/[school]/admin/subjects/logic";
import { timetableCopy } from "@/app/[school]/admin/timetable/copy";
import { recordEvent } from "@/lib/events";
import type { AdminActor } from "@/lib/school/admin-action";
import { isUuid } from "@/lib/school/sessions";
import { setupErrorKind } from "@/lib/school/setup-errors";
import type { SetupField, SetupResult } from "@/lib/school/setup-result";
import { COULDNT_REACH } from "@/lib/supabase/access";
import { changeDay, dayBefore, isWeekday } from "@/lib/timetable/week";

const copy = timetableCopy();
const E = copy.sectionWeek.errors;

type Refusal = { ok: false; error: string; field?: SetupField };

export type LessonInput = {
  groupId: string;
  periodId: string;
  /** 1 Monday to 6 Saturday. */
  weekday: number;
  staffId: string;
  roomId: string | null;
};

export type LessonChange = { staffId: string; roomId: string | null };

function failed(where: string, error: unknown): Refusal {
  console.error(`[setup-lessons] ${where} failed:`, error);
  return { ok: false, error: ADMIN_COPY.refusals.tryAgain };
}

const ENDED = copy.week.ended("This session");

function lessonRefusal(error: { code?: string; message?: string; hint?: string }, where: string): Refusal {
  switch (setupErrorKind(error)) {
    case "lesson_teacher_busy":
      return { ok: false, error: E.teacherBusy, field: "staff" };
    case "lesson_room_busy":
      return { ok: false, error: E.roomBusy, field: "room" };
    case "lesson_section_busy":
      return { ok: false, error: E.childrenBusy, field: "subject" };
    case "lesson_group_closed":
      return { ok: false, error: E.groupClosed, field: "subject" };
    case "lesson_teacher_admin":
      return { ok: false, error: E.teacherAdmin, field: "staff" };
    case "lesson_teacher_left":
      return { ok: false, error: E.teacherLeft, field: "staff" };
    case "lesson_has_cover":
      return { ok: false, error: E.hasCover };
    case "lesson_outside_session":
      return { ok: false, error: ENDED };
    // The page was out of date: a lesson moved, started or was ended by
    // someone else, or a period, room, group or teacher it named has gone.
    case "lesson_moves":
    case "lesson_started":
    case "lesson_dates":
    case "in_use":
      return { ok: false, error: E.stale };
    case "not_admin":
      return { ok: false, error: ADMIN_COPY.refusals.notAdmin };
    default:
      return failed(where, error);
  }
}

/** The session's dates and the day a change to its week starts, or why there is none. */
async function sessionDay(
  supabase: AdminActor["supabase"],
  schoolId: string,
  sessionId: string,
): Promise<{ ok: true; day: string } | Refusal> {
  const session = await supabase
    .from("academic_sessions")
    .select("starts_on, ends_on")
    .eq("school_id", schoolId)
    .eq("id", sessionId)
    .maybeSingle();
  if (session.error) return { ok: false, error: COULDNT_REACH };
  if (!session.data) return { ok: false, error: E.stale };
  const day = changeDay(todayInIndia(), { startsOn: session.data.starts_on, endsOn: session.data.ends_on });
  return day ? { ok: true, day } : { ok: false, error: ENDED };
}

/** Narrows a lesson update to the lesson while its last day is still the one read. */
function endsWhereRead<Q extends { is(column: "valid_to", value: null): Q; eq(column: "valid_to", value: string): Q }>(
  query: Q,
  validTo: string | null,
): Q {
  return validTo === null ? query.is("valid_to", null) : query.eq("valid_to", validTo);
}

function roomOk(roomId: unknown): roomId is string | null {
  return roomId === null || (typeof roomId === "string" && isUuid(roomId));
}

export async function addLesson(slug: string, sectionId: string, input: LessonInput): Promise<SetupResult> {
  if (!isUuid(input?.groupId ?? "")) return { ok: false, error: E.groupRequired, field: "subject" };
  if (!isUuid(input?.staffId ?? "")) return { ok: false, error: E.teacherRequired, field: "staff" };
  if (!isUuid(sectionId ?? "") || !isUuid(input.periodId ?? "") || !isWeekday(input.weekday) || !roomOk(input.roomId)) {
    return { ok: false, error: E.stale };
  }

  const gate = await gateTimetable(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;
  if (actor.sections !== null && !actor.sections.has(sectionId)) return { ok: false, error: E.notYours };

  const section = await actor.supabase
    .from("sections")
    .select("id, session_id")
    .eq("school_id", actor.schoolId)
    .eq("id", sectionId)
    .maybeSingle();
  if (section.error) return { ok: false, error: COULDNT_REACH };
  if (!section.data) return { ok: false, error: E.stale };

  const when = await sessionDay(actor.supabase, actor.schoolId, section.data.session_id);
  if (!when.ok) return when;

  // The subject offered must be one these children are taught.
  const drawsFrom = await actor.supabase
    .from("teaching_group_sections")
    .select("teaching_group_id")
    .eq("school_id", actor.schoolId)
    .eq("teaching_group_id", input.groupId)
    .eq("section_id", sectionId)
    .maybeSingle();
  if (drawsFrom.error) return { ok: false, error: COULDNT_REACH };
  if (!drawsFrom.data) return { ok: false, error: E.notInGroup, field: "subject" };
  const theirs = await groupIsTheirs(actor, input.groupId);
  if (!theirs.ok) return theirs;

  const row = await actor.supabase
    .from("lessons")
    .insert({
      school_id: actor.schoolId,
      session_id: section.data.session_id,
      period_id: input.periodId,
      weekday: input.weekday,
      teaching_group_id: input.groupId,
      staff_id: input.staffId,
      room_id: input.roomId,
      valid_from: when.day,
    })
    .select("id")
    .single();
  if (row.error) return lessonRefusal(row.error, "lesson insert");

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "lesson",
    entityId: row.data.id,
    action: "lesson.added",
    payload: {
      section_id: sectionId,
      teaching_group_id: input.groupId,
      period_id: input.periodId,
      weekday: input.weekday,
      staff_id: input.staffId,
      room_id: input.roomId,
      valid_from: when.day,
    },
  });
  revalidatePath("/[school]", "layout");
  return { ok: true, id: row.data.id };
}

type LessonRead = {
  id: string;
  session_id: string;
  period_id: string;
  weekday: number;
  teaching_group_id: string;
  staff_id: string;
  room_id: string | null;
  valid_from: string;
  valid_to: string | null;
  one_time: boolean;
};

/**
 * Whether the Timetable in Charge writes this group's lessons: every Section
 * it draws from is one of theirs, as writes_timetable_for_group() decides.
 * The admin writes every group's.
 */
async function groupIsTheirs(actor: TimetableActor, groupId: string): Promise<{ ok: true } | Refusal> {
  if (actor.sections === null) return { ok: true };
  const drawn = await actor.supabase
    .from("teaching_group_sections")
    .select("section_id")
    .eq("school_id", actor.schoolId)
    .eq("teaching_group_id", groupId);
  if (drawn.error) return { ok: false, error: COULDNT_REACH };
  const sections = (drawn.data ?? []).map((g) => g.section_id);
  if (groupIsMine(sections, actor.sections)) return { ok: true };
  // A group drawn from one of their Sections and another Class's is the admin's for a different reason than a Class that is not theirs.
  return { ok: false, error: sections.some((id) => actor.sections!.has(id)) ? E.sharedGroup : E.notYours };
}

/** The lesson and the day a change to it starts, while it still stands then. */
async function lessonAndDay(
  supabase: AdminActor["supabase"],
  schoolId: string,
  lessonId: string,
): Promise<{ ok: true; lesson: LessonRead; day: string } | Refusal> {
  const found = await supabase
    .from("lessons")
    .select("id, session_id, period_id, weekday, teaching_group_id, staff_id, room_id, valid_from, valid_to, one_time")
    .eq("school_id", schoolId)
    .eq("id", lessonId)
    .maybeSingle();
  if (found.error) return { ok: false, error: COULDNT_REACH };
  if (!found.data) return { ok: false, error: E.gone };
  const when = await sessionDay(supabase, schoolId, found.data.session_id);
  if (!when.ok) return when;
  // Ended before the day a change would start: it is history, not this week.
  if (found.data.valid_to !== null && found.data.valid_to < when.day) return { ok: false, error: E.gone };
  return { ok: true, lesson: found.data, day: when.day };
}

export async function changeLesson(slug: string, lessonId: string, input: LessonChange): Promise<SetupResult> {
  if (!isUuid(input?.staffId ?? "")) return { ok: false, error: E.teacherRequired, field: "staff" };
  if (!isUuid(lessonId ?? "") || !roomOk(input.roomId)) return { ok: false, error: E.stale };

  const gate = await gateTimetable(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  const read = await lessonAndDay(actor.supabase, actor.schoolId, lessonId);
  if (!read.ok) return read;
  const theirs = await groupIsTheirs(actor, read.lesson.teaching_group_id);
  if (!theirs.ok) return theirs;
  const { lesson, day } = read;
  if (lesson.staff_id === input.staffId && lesson.room_id === input.roomId) return { ok: true, id: lesson.id };

  let newId = lesson.id;
  if (lesson.valid_from >= day) {
    // Not taught yet: change it in place.
    const row = await actor.supabase
      .from("lessons")
      .update({ staff_id: input.staffId, room_id: input.roomId })
      .eq("school_id", actor.schoolId)
      .eq("id", lesson.id)
      .select("id")
      .maybeSingle();
    if (row.error) return lessonRefusal(row.error, "lesson update");
    if (!row.data) return { ok: false, error: E.gone };
  } else {
    // Already taught: it ends the day before, and the changed lesson starts
    // that day, to the same last day. The end is taken back if the new
    // lesson is refused, so the week is never left with a gap. The end is
    // written only while the lesson still ends where it was read, so two
    // saves at once cannot both end it and leave two lessons in one box.
    const ended = await endsWhereRead(
      actor.supabase
        .from("lessons")
        .update({ valid_to: dayBefore(day) })
        .eq("school_id", actor.schoolId)
        .eq("id", lesson.id),
      lesson.valid_to,
    )
      .select("id")
      .maybeSingle();
    if (ended.error) return lessonRefusal(ended.error, "lesson end");
    if (!ended.data) return { ok: false, error: E.stale };

    const row = await actor.supabase
      .from("lessons")
      .insert({
        school_id: actor.schoolId,
        session_id: lesson.session_id,
        period_id: lesson.period_id,
        weekday: lesson.weekday,
        teaching_group_id: lesson.teaching_group_id,
        staff_id: input.staffId,
        room_id: input.roomId,
        valid_from: day,
        valid_to: lesson.valid_to,
        // An exam day's or an event's lesson stays one-time when its room changes.
        one_time: lesson.one_time,
      })
      .select("id")
      .single();
    if (row.error) {
      const back = await actor.supabase
        .from("lessons")
        .update({ valid_to: lesson.valid_to })
        .eq("school_id", actor.schoolId)
        .eq("id", lesson.id)
        .eq("valid_to", dayBefore(day));
      if (back.error) console.error("[setup-lessons] taking back a lesson's end failed:", lesson.id, back.error);
      return lessonRefusal(row.error, "changed lesson insert");
    }
    newId = row.data.id;
  }

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "lesson",
    entityId: newId,
    action: "lesson.changed",
    payload: {
      from_lesson_id: lesson.id,
      from: { staff_id: lesson.staff_id, room_id: lesson.room_id },
      to: { staff_id: input.staffId, room_id: input.roomId },
      valid_from: day,
    },
  });
  revalidatePath("/[school]", "layout");
  return { ok: true, id: newId };
}

export async function removeLesson(slug: string, lessonId: string): Promise<SetupResult> {
  if (!isUuid(lessonId ?? "")) return { ok: false, error: E.gone };

  const gate = await gateTimetable(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  const read = await lessonAndDay(actor.supabase, actor.schoolId, lessonId);
  if (!read.ok) return read;
  const theirs = await groupIsTheirs(actor, read.lesson.teaching_group_id);
  if (!theirs.ok) return theirs;
  const { lesson, day } = read;

  // Not taught yet: removed. Already taught: it ends the day before, while
  // it still ends where it was read.
  const removing = lesson.valid_from >= day;
  const row = removing
    ? await actor.supabase
        .from("lessons")
        .delete()
        .eq("school_id", actor.schoolId)
        .eq("id", lesson.id)
        .select("id")
        .maybeSingle()
    : await endsWhereRead(
        actor.supabase
          .from("lessons")
          .update({ valid_to: dayBefore(day) })
          .eq("school_id", actor.schoolId)
          .eq("id", lesson.id),
        lesson.valid_to,
      )
        .select("id")
        .maybeSingle();
  if (row.error) {
    // A lesson not taught yet that a cover names, live or called off, stays
    // on record (lessons_remove_guard), and it cannot end before its first
    // day: it comes off once that day has passed.
    if (removing && setupErrorKind(row.error) === "lesson_has_cover") return { ok: false, error: E.coverOnRecord };
    return lessonRefusal(row.error, removing ? "lesson delete" : "lesson end");
  }
  if (!row.data) return { ok: false, error: removing ? E.gone : E.stale };

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "lesson",
    entityId: lesson.id,
    action: removing ? "lesson.removed" : "lesson.ended",
    payload: {
      teaching_group_id: lesson.teaching_group_id,
      period_id: lesson.period_id,
      weekday: lesson.weekday,
      staff_id: lesson.staff_id,
      ...(removing ? {} : { valid_to: dayBefore(day) }),
    },
  });
  revalidatePath("/[school]", "layout");
  return { ok: true, id: lesson.id };
}
