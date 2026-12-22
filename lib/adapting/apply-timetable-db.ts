/**
 * Putting a school's timetable sheet into its week when its week-two plan is
 * applied (docs/adapting-plan.md, section 5.5; called by applyPlan() in
 * ./apply-db.ts, inside its one transaction and after the school's lists, so
 * the sheet finds the Sections and teachers they brought in).
 * ./apply-timetable.ts decides what goes in; this reads what the school holds
 * and writes the rows: the periods, rooms and subjects the week needs, who
 * teaches what, and every lesson through replace_timetable_add(), the
 * function School set-up's Upload from Excel saves a row with, so the same
 * guard checks it and a refusal names its row.
 *
 * TWO LINES OF THE PLAN'S RECORD. The week is one thing: a put back takes all
 * of it off, or leaves all of it once the school has changed any of it. The
 * periods, rooms and subjects stay, because the school may use them for more
 * than these lessons.
 */

import { clashWords, refusedRow } from "@/app/[school]/admin/timetable/upload-words";
import { dayInWords } from "@/lib/school/dates";
import { shortTime } from "@/lib/timetable/times";
import type { UploadLists } from "@/lib/timetable/upload";
import { changeDay } from "@/lib/timetable/week";
import type { ReadingInPlan } from "./apply";
import type { Sql } from "./apply-db";
import { names } from "./apply-lists";
import { TIMETABLE_WORDS, timetableToAdd, type TimetableHeld } from "./apply-timetable";
import { keptProposal } from "./case-reading";
import type { TimetableProposal } from "./proposals";

/** The two tables a timetable's lines of the plan's record name: what the week needs, and the week. */
export const NEEDS_TABLE = "timetable_periods";
export const WEEK_TABLE = "lessons";
export type TimetableChange = { table: typeof NEEDS_TABLE | typeof WEEK_TABLE; session: string; summary: string; after: Record<string, unknown> };
export type TimetableLoaded = { ok: true; changes: TimetableChange[]; notes: string[] } | { ok: false; why: string };

const many = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`;

export const WEEK_WORDS = {
  noSession: "The school has no current session in Rahat, so its timetable waits: the admin adds the session, then put the plan back and apply it again.",
  ended: (session: string) => `The school's current session in Rahat, ${session}, has ended, so its timetable waits: the admin makes the new session current, then put the plan back and apply it again.`,
  hasWeek: (session: string) => `The school already has a timetable for ${session} in Rahat, so the plan's timetable was not added. The admin can upload it on School set-up's Timetable page, which replaces the week.`,
  clash: (row: string, why: string) => `${row} of the timetable: ${why} Nothing was applied.`,
  needs: (periods: readonly string[], rooms: readonly string[], subjects: readonly string[]) =>
    `Added for the timetable: ${[
      ...(periods.length > 0 ? [`the ${periods.length === 1 ? "period" : "periods"} ${names(periods)}`] : []),
      ...(rooms.length > 0 ? [`the ${rooms.length === 1 ? "room" : "rooms"} ${names(rooms)}`] : []),
      ...(subjects.length > 0 ? [`the ${subjects.length === 1 ? "subject" : "subjects"} ${names(subjects)}`] : []),
    ].join("; ")}`,
  week: (session: string, lessons: number, from: string, teaching: number) =>
    `Set the timetable of ${session}: ${many(lessons, "lesson", "lessons")} a week from ${dayInWords(from) ?? from}, with ${many(teaching, "entry", "entries")} in Who teaches what`,
  // Why a put back leaves them.
  needsStay: "the periods, rooms and subjects stay, because the school may use them for more than these lessons",
  over: "its session has ended, so its lessons are the school's record of the year",
  taken: "a colleague has taken one of its lessons since, as a substitute or for a teacher who is leaving",
} as const;

/** What the school holds of a week, for the reader both this and School set-up use. */
async function heldFor(db: Sql, schoolId: string, sessionId: string, day: string): Promise<TimetableHeld> {
  const all = async <T>(sql: string, values: unknown[]) => (await db.query(sql, values)).rows as unknown as T[];
  return {
    periods: await all(`select id, name, starts_at::text as "startsAt", ends_at::text as "endsAt" from public.timetable_periods where session_id = $1 order by starts_at`, [sessionId]),
    rooms: await all("select id, name from public.rooms where school_id = $1 order by name", [schoolId]),
    // As School set-up's upload has it: everyone who signs in but the admin, a leaving teacher until the last day.
    teachers: await all<UploadLists["teachers"][number]>(
      `select st.id, coalesce(st.full_name, st.email, '') as name, st.email from public.staff st join public.staff_kinds k on k.id = st.kind_id
        where st.school_id = $1 and st.role <> 'admin' and not k.no_sign_in and (st.left_on is null or st.left_on >= $2::date) order by st.full_name`,
      [schoolId, day],
    ),
    sections: await all(
      `select s.id, public.section_label(c.name, c.short_name, s.name) as label, c.name as "className", s.name, c.id as "classId"
         from public.sections s join public.class_levels c on c.id = s.class_level_id where s.session_id = $1 order by c.sort_order, s.name nulls first`,
      [sessionId],
    ),
    groups: await all(
      `select g.id, case when g.kind = 'whole_section' or g.name is null then sub.name else g.name end as label, g.kind = 'whole_section' as whole,
              array(select gs.section_id::text from public.teaching_group_sections gs join public.sections s on s.id = gs.section_id
                     where gs.teaching_group_id = g.id order by s.name) as "sectionIds",
              array(select distinct a.staff_id::text from public.teaching_assignments a
                     where a.teaching_group_id = g.id and (a.valid_to is null or a.valid_to >= $2::date)) as "teacherIds"
         from public.teaching_groups g join public.subjects sub on sub.id = g.subject_id
        where g.session_id = $1 and (g.closed_on is null or g.closed_on > $2::date)`,
      [sessionId, day],
    ),
    subjects: await all("select id, name, archived_at is not null as archived from public.subjects where school_id = $1 order by name", [schoolId]),
    classSubjects: await all(`select class_level_id as "classId", subject_id as "subjectId" from public.class_subjects where session_id = $1`, [sessionId]),
  };
}

/** Puts the plan's timetable into the current session's week, from today or the session's first day. `bell` is what PLAN_BELL holds. */
export async function loadTimetable(db: Sql, schoolId: string, readings: readonly ReadingInPlan[], today: string, bell: unknown): Promise<TimetableLoaded> {
  const nothing = (...notes: string[]): TimetableLoaded => ({ ok: true, changes: [], notes });
  // The Rahat team's choice to leave it: the command names it as still to set up by hand.
  if (bell === null) return nothing();
  const sheets: { title: string; proposal: TimetableProposal }[] = [];
  for (const reading of readings.filter((r) => r.kind === "timetable")) {
    const kept = keptProposal(reading.kind, reading.body);
    if (kept?.kind !== "timetable") return { ok: false, why: TIMETABLE_WORDS.notKept };
    const source = await db.query("select s.title from public.case_proposals p join public.case_sources s on s.id = p.source_id where p.id = $1", [reading.id]);
    sheets.push({ title: (source.rows[0]!.title as string | null) ?? "Timetable", proposal: kept });
  }
  if (sheets.length === 0) return bell === undefined ? nothing() : { ok: false, why: TIMETABLE_WORDS.noTimetable };

  const session = (
    await db.query(
      `select a.id, a.name, a.starts_on::text as "startsOn", a.ends_on::text as "endsOn" from public.schools s join public.academic_sessions a on a.id = s.current_session_id where s.id = $1`,
      [schoolId],
    )
  ).rows[0] as { id: string; name: string; startsOn: string; endsOn: string } | undefined;
  if (!session) return nothing(WEEK_WORDS.noSession);
  const day = changeDay(today, session);
  if (day === null) return nothing(WEEK_WORDS.ended(session.name));
  if ((await db.query("select 1 from public.lessons where session_id = $1 and (valid_to is null or valid_to >= $2::date) limit 1", [session.id, day])).rows.length > 0) {
    return nothing(WEEK_WORDS.hasWeek(session.name));
  }

  const held = await heldFor(db, schoolId, session.id, day);
  const read = timetableToAdd(sheets, bell, held);
  if (!read.ok) return read;
  const { week } = read;
  if (week.lessons.length === 0) return nothing(...week.notes);

  // Each new row's own id, by the id it stood under.
  const ids = new Map<string, string>();
  const real = (id: string) => ids.get(id) ?? id;
  const insert = async (id: string, sql: string, values: unknown[]) => {
    ids.set(id, (await db.query(`${sql} returning id`, values)).rows[0]!.id as string);
    return real(id);
  };
  const periods: string[] = [];
  for (const p of week.periods) {
    periods.push(await insert(p.id, "insert into public.timetable_periods (school_id, session_id, name, starts_at, ends_at) values ($1, $2, $3, $4, $5)", [schoolId, session.id, p.name, shortTime(p.startsAt), shortTime(p.endsAt)]));
  }
  const rooms: string[] = [];
  for (const r of week.rooms) rooms.push(await insert(r.id, "insert into public.rooms (school_id, name) values ($1, $2)", [schoolId, r.name]));
  const subjects: string[] = [];
  for (const s of week.subjects) subjects.push(await insert(s.id, "insert into public.subjects (school_id, name) values ($1, $2)", [schoolId, s.name]));
  const classSubjects: string[] = [];
  for (const c of week.classSubjects) {
    // A subject its whole Class takes brings each Section its teaching group (class_subjects_sync_teaching()).
    const id = (await db.query("insert into public.class_subjects (school_id, session_id, class_level_id, subject_id) values ($1, $2, $3, $4) returning id", [schoolId, session.id, c.classId, real(c.subjectId)])).rows[0]!.id as string;
    classSubjects.push(id);
    const groups = (
      await db.query("select g.id, gs.section_id from public.teaching_groups g join public.teaching_group_sections gs on gs.teaching_group_id = g.id where g.class_subject_id = $1", [id])
    ).rows as { id: string; section_id: string }[];
    for (const g of c.groups) ids.set(g.id, groups.find((made) => made.section_id === g.sectionId)!.id);
  }

  // Nobody teaches past their last day, nor a group past the day it closes.
  const teaching = (
    await db.query(
      `insert into public.teaching_assignments (school_id, staff_id, teaching_group_id, valid_from, valid_to)
       select $1, x.staff, x.grp, $2::date, least(st.left_on, g.closed_on)
         from jsonb_to_recordset($3::jsonb) as x(staff uuid, grp uuid) join public.staff st on st.id = x.staff join public.teaching_groups g on g.id = x.grp
       returning id`,
      [schoolId, day, JSON.stringify(week.teaching.map((t) => ({ staff: t.staffId, grp: real(t.groupId) })))],
    )
  ).rows.map((r) => r.id as string);
  try {
    await db.query(
      `select public.replace_timetable_add($1, $2, l.n, l.grp, l.period, l.weekday, l.staff, l.room, $3::date, l.last)
         from (select x.*, case when st.left_on <= $4::date then st.left_on end as last
                 from jsonb_to_recordset($5::jsonb) as x(n int, grp uuid, period uuid, weekday int, staff uuid, room uuid) join public.staff st on st.id = x.staff order by x.n) l`,
      [schoolId, session.id, day, session.endsOn, JSON.stringify(week.lessons.map((l) => ({ n: l.row, grp: real(l.groupId), period: real(l.periodId), weekday: l.weekday, staff: l.staffId, room: l.roomId && real(l.roomId) })))],
    );
  } catch (e) {
    const error = e as { code?: string; message?: string; hint?: string };
    const [row, why] = [refusedRow(error), clashWords(error)];
    if (row === null || why === null) throw e;
    return { ok: false, why: WEEK_WORDS.clash(week.rowName(row), why) };
  }
  // This writing's own lessons: now() is the moment it began, so one the school saved meanwhile is not among them.
  const lessons = (await db.query("select id from public.lessons where session_id = $1 and valid_from = $2::date and created_at = now() order by id", [session.id, day])).rows.map((r) => r.id as string);

  const changes: TimetableChange[] = [];
  if (periods.length + rooms.length + classSubjects.length > 0) {
    const className = new Map(held.sections.map((s) => [s.classId, s.className] as const));
    const subjectName = new Map([...held.subjects, ...week.subjects].map((s) => [s.id, s.name] as const));
    const taken = [...new Set(week.classSubjects.map((c) => c.subjectId))].map(
      (id) => `${subjectName.get(id)} for ${names(week.classSubjects.filter((c) => c.subjectId === id).map((c) => className.get(c.classId)!))}`,
    );
    changes.push({
      table: NEEDS_TABLE,
      session: session.id,
      summary: WEEK_WORDS.needs(week.periods.map((p) => p.name), week.rooms.map((r) => r.name), taken),
      after: { session: session.id, periods, rooms, subjects, class_subjects: classSubjects },
    });
  }
  changes.push({
    table: WEEK_TABLE,
    session: session.id,
    summary: WEEK_WORDS.week(session.name, lessons.length, day, teaching.length),
    after: { session: session.id, from: day, lessons, teaching },
  });
  return { ok: true, changes, notes: week.notes };
}

/**
 * Takes the week the plan set off again, with who teaches what: a lesson not
 * taught yet goes, and one already taught ends yesterday, as a new upload
 * would end it. "changed" where the school has changed any of it or set a
 * lesson of its own beside it, or why it stays.
 */
export async function putBackWeek(db: Sql, after: Record<string, unknown>): Promise<"off" | "changed" | { why: string }> {
  const { session, from, lessons, teaching } = after as { session: string; from: string; lessons: string[]; teaching: string[] };
  const now = (
    await db.query(
      `select (select count(*) from public.lessons where id = any($1::uuid[]) and updated_at = created_at) = cardinality($1::uuid[])
              and (select count(*) from public.teaching_assignments where id = any($2::uuid[]) and updated_at = created_at) = cardinality($2::uuid[])
              and not exists (select 1 from public.lessons where session_id = $3 and (valid_to is null or valid_to >= $4::date) and id <> all($1::uuid[])) as same,
              exists (select 1 from public.substitutions where lesson_id = any($1::uuid[]))
              or exists (select 1 from public.notice_plan_changes where lesson_id = any($1::uuid[])) as taken,
              (select ends_on from public.academic_sessions where id = $3) < (now() at time zone 'Asia/Kolkata')::date as over`,
      [lessons, teaching, session, from],
    )
  ).rows[0]!;
  if (now.over === true) return { why: WEEK_WORDS.over };
  if (now.taken === true) return { why: WEEK_WORDS.taken };
  if (now.same !== true) return "changed";
  for (const [table, of] of [["lessons", lessons], ["teaching_assignments", teaching]] as const) {
    await db.query(`delete from public.${table} where id = any($1::uuid[]) and valid_from >= (now() at time zone 'Asia/Kolkata')::date`, [of]);
    await db.query(
      `update public.${table} set valid_to = (now() at time zone 'Asia/Kolkata')::date - 1 where id = any($1::uuid[]) and (valid_to is null or valid_to >= (now() at time zone 'Asia/Kolkata')::date)`,
      [of],
    );
  }
  return "off";
}
