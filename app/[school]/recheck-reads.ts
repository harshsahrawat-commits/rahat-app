/**
 * The reads behind the re-check of everything dated (docs/recheck.md,
 * "Everything else dated"; lib/recheck/dated-cards.ts), under the person's
 * own sign-in, for "Waiting for you" and the bell (./waiting.ts) and for the
 * cards' buttons (app/actions/recheck-dated.ts), which work the cards out
 * again before they act:
 *   - their meetings and classes (staff_meetings(), read once per request
 *     in ./calendar/meeting-reads.ts), of which only their own count;
 *   - the tests of the groups they keep the marks of (groups_i_mark()), not
 *     yet held or published, with each group's label and Classes;
 *   - whether they may set an exam week's "Marks due by": the admin, the
 *     principal, or the examination in-charge today, as
 *     set_exam_marks_due() allows (their own responsibility rows);
 *   - the notices they sent, not withdrawn, with a deadline still to come,
 *     and the Classes each reached, for the note to their sender in "For
 *     your information" (./information.ts);
 *   - the calendar as it stands and its history (lib/recheck/history-read.ts),
 *     read once per request for both lists;
 *   - which of the cards they kept: their own rows of cleared_items, read by
 *     the cards' keys.
 * A failed read throws (readData), so a card is never dropped because a read
 * went wrong.
 */

import { cache } from "react";
import { readData } from "@/lib/supabase/read-guard";
import type { StaffActor } from "@/lib/school/staff-actor";
import type { DatedCalendar } from "@/lib/calendar/days";
import {
  examCards,
  meetingCards,
  noticeNotes,
  testCards,
  type ExamCard,
  type MeetingCard,
  type NoticeNote,
  type SentDeadline,
  type TestCard,
  type UpcomingTest,
} from "@/lib/recheck/dated-cards";
import type { NoticeAudience } from "@/lib/notices/compose";
import { isAdminRole, roleSatisfies } from "@/lib/roles";
import { readCalendarHistory } from "@/lib/recheck/history-read";
import { meetingReachNotes, type ClosedGroup, type ReachNote } from "@/lib/recheck/reach-notes";
import type { MeetingSeries } from "@/lib/my-calendar/meetings";
import { readStaffMeetings } from "./calendar/meeting-reads";
import { describeGroups } from "./marks/read";

export type DatedRecheckCards = { meetings: MeetingCard[]; tests: TestCard[]; exams: ExamCard[] };

const NONE_KEPT: ReadonlySet<string> = new Set();

/** The calendar's history, read once per request: "Waiting for you" and "For your information" both need it. */
const historyOf = cache((supabase: StaffActor["supabase"], schoolId: string) => readCalendarHistory(supabase, schoolId));

/** Card keys a read of cleared_items. */
const KEYS_PER_READ = 50;

/** The person's tests not yet held or published, of the groups they keep the marks of. */
export async function readUpcomingTests(actor: Pick<StaffActor, "supabase" | "schoolId">, today: string): Promise<UpcomingTest[]> {
  const { supabase, schoolId } = actor;
  const groupIds = readData(await supabase.rpc("groups_i_mark")) ?? [];
  if (groupIds.length === 0) return [];
  const tests =
    readData(
      await supabase
        .from("assessments")
        .select("id, name, conducted_on, marks_due_on, teaching_group_id, created_at")
        .eq("school_id", schoolId)
        .in("teaching_group_id", groupIds)
        .is("published_at", null)
        .is("archived_at", null)
        .gte("conducted_on", today),
    ) ?? [];
  if (tests.length === 0) return [];
  // A closed group drops out of describeGroups, and its tests with it.
  const groups = await describeGroups(actor, [...new Set(tests.map((t) => t.teaching_group_id))]);
  const groupOf = new Map(groups.map((g) => [g.id, g] as const));
  return tests.flatMap((t) => {
    const g = groupOf.get(t.teaching_group_id);
    if (!g || t.conducted_on === null) return [];
    return [{ testId: t.id, name: t.name, groupLabel: g.label, conductedOn: t.conducted_on, marksDueOn: t.marks_due_on, classLevelIds: g.classLevelIds, addedAt: t.created_at }];
  });
}

/**
 * Whether the person may set an exam week's "Marks due by", as
 * set_exam_marks_due() decides: the admin, the principal (has_role, which
 * admits the admin too), or whoever is the examination in-charge today.
 */
export async function setsExamMarksDue(actor: Pick<StaffActor, "supabase" | "schoolId" | "staffId" | "role">, today: string): Promise<boolean> {
  if (roleSatisfies(actor.role, ["principal"])) return true;
  const rows =
    readData(
      await actor.supabase
        .from("responsibility_assignments")
        .select("id")
        .eq("school_id", actor.schoolId)
        .eq("staff_id", actor.staffId)
        .eq("code", "examination_in_charge")
        .lte("valid_from", today)
        .or(`valid_to.is.null,valid_to.gte.${today}`)
        .limit(1),
    ) ?? [];
  return rows.length > 0;
}

/**
 * Which of these cards the person kept: their own rows of cleared_items
 * among the keys, read by key, so the read stays as small as the cards.
 */
export async function readKeptAmong(actor: Pick<StaffActor, "supabase" | "schoolId">, keys: readonly string[]): Promise<Set<string>> {
  const kept = new Set<string>();
  // A few keys a read, so the address never grows too long (as ./information.ts reads its keys).
  for (let i = 0; i < keys.length; i += KEYS_PER_READ) {
    const rows =
      readData(
        await actor.supabase
          .from("cleared_items")
          .select("item_key")
          .eq("school_id", actor.schoolId)
          .in("item_key", keys.slice(i, i + KEYS_PER_READ)),
      ) ?? [];
    for (const r of rows) kept.add(r.item_key);
  }
  return kept;
}

/**
 * The worked-out cards that stand for the person now, those they kept
 * included: "Waiting for you" leaves those out (readKeptAmong), and the
 * buttons find a card kept in another tab, so Keep twice is no error.
 */
export async function readDatedRecheckCards(actor: StaffActor, today: string, calendars: readonly DatedCalendar[], now: Date): Promise<DatedRecheckCards> {
  const [meetings, tests, setsMarksDue] = await Promise.all([readStaffMeetings(actor), readUpcomingTests(actor, today), setsExamMarksDue(actor, today)]);
  const own = meetings.filter((m) => m.mine);
  // Most people have none of these, and then the calendar's history is not read.
  if (own.length === 0 && tests.length === 0 && !setsMarksDue) return { meetings: [], tests: [], exams: [] };
  const history = await historyOf(actor.supabase, actor.schoolId);
  return {
    meetings: meetingCards(own, history, today, now, NONE_KEPT),
    tests: testCards(tests, calendars, history, today, now, NONE_KEPT),
    // Only the admin keeps the school calendar, where a date with none to propose is changed.
    exams: setsMarksDue ? examCards(history, calendars, today, now, NONE_KEPT, isAdminRole(actor.role)) : [],
  };
}

/**
 * The audiences asked about by the school's own calendar: every family, and
 * staff, the teachers of a Class included, since a day closed for a Class's
 * children is still a working day for its teachers. A house, a club or a team
 * draws its children from many Classes, and who is in it changes.
 */
const WHOLE_SCHOOL: ReadonlySet<NoticeAudience> = new Set(["school", "student_group", "staff", "staff_classes", "staff_subject", "staff_department"]);

/**
 * The notices the person sent, by their account or their staff record (a
 * notice loaded from the school's history, #443), not withdrawn, with a
 * deadline from today on, and the Classes each reached: the Classes whose
 * families it names, or the Class of its Section, of its group's Sections,
 * or of its child's Section today. When those cannot be read (a group closed
 * since, a child no longer placed), it counts as the school's as a whole.
 */
export async function readSentDeadlines(actor: Pick<StaffActor, "supabase" | "schoolId" | "staffId" | "userId">, today: string): Promise<SentDeadline[]> {
  const { supabase, schoolId } = actor;
  const rows =
    readData(
      await supabase
        .from("notices")
        .select("id, title, audience, audience_label, due_on, sent_at, class_level_ids, section_id, teaching_group_id, student_id")
        .eq("school_id", schoolId)
        .or(`sender_user_id.eq.${actor.userId},sender_staff_id.eq.${actor.staffId}`)
        .is("withdrawn_at", null)
        .gte("due_on", today),
    ) ?? [];
  if (rows.length === 0) return [];
  const sectionIds = new Set(rows.flatMap((r) => (r.audience === "section" && r.section_id ? [r.section_id] : [])));
  const groupIds = [...new Set(rows.flatMap((r) => (r.audience === "group" && r.teaching_group_id ? [r.teaching_group_id] : [])))];
  const childIds = [...new Set(rows.flatMap((r) => (r.audience === "child" && r.student_id ? [r.student_id] : [])))];
  // Each child's Section today.
  const placed =
    childIds.length === 0
      ? []
      : (readData(
          await supabase
            .from("enrollments")
            .select("student_id, section_id")
            .eq("school_id", schoolId)
            .in("student_id", childIds)
            .lte("valid_from", today)
            .or(`valid_to.is.null,valid_to.gte.${today}`),
        ) ?? []);
  for (const p of placed) sectionIds.add(p.section_id);
  const [sections, groups] = await Promise.all([
    sectionIds.size === 0
      ? []
      : (readData(await supabase.from("sections").select("id, class_level_id").eq("school_id", schoolId).in("id", [...sectionIds])) ?? []),
    describeGroups(actor, groupIds),
  ]);
  const classOfSection = new Map(sections.map((x) => [x.id, x.class_level_id] as const));
  const classesOfGroup = new Map(groups.map((g) => [g.id, g.classLevelIds] as const));
  const classesOfChild = new Map<string, string[]>();
  for (const p of placed) {
    const c = classOfSection.get(p.section_id);
    if (c) classesOfChild.set(p.student_id, [...(classesOfChild.get(p.student_id) ?? []), c]);
  }
  const known = (ids: readonly string[] | undefined): readonly string[] | null => (ids && ids.length > 0 ? ids : null);
  return rows.flatMap((r) => {
    if (r.due_on === null) return [];
    const audience = r.audience as NoticeAudience;
    const classLevelIds = WHOLE_SCHOOL.has(audience)
      ? null
      : audience === "classes"
        ? known(r.class_level_ids ?? undefined)
        : audience === "section"
          ? known(r.section_id && classOfSection.get(r.section_id) ? [classOfSection.get(r.section_id)!] : undefined)
          : audience === "group"
            ? known(r.teaching_group_id ? classesOfGroup.get(r.teaching_group_id) : undefined)
            : audience === "child"
              ? known(r.student_id ? classesOfChild.get(r.student_id) : undefined)
              : null;
    return [{ noticeId: r.id, title: r.title, audienceLabel: r.audience_label, dueOn: r.due_on, sentAt: r.sent_at, classLevelIds }];
  });
}

/** The notes to the person, as the sender of a notice whose deadline the calendar closed since it was sent. */
export async function readNoticeNotes(actor: StaffActor, today: string, now: Date): Promise<NoticeNote[]> {
  const notices = await readSentDeadlines(actor, today);
  // Most people sent none, and then the calendar's history is not read.
  if (notices.length === 0) return [];
  return noticeNotes(notices, await historyOf(actor.supabase, actor.schoolId), today, now);
}

/**
 * The notes to the person, as the organiser of a meeting or class whose
 * invited teaching group has closed (C4): the groups their own meetings
 * invite, those closed, read only when there are any.
 */
export async function readReachNotes(actor: Pick<StaffActor, "supabase" | "schoolId">, meetings: readonly MeetingSeries[], today: string): Promise<ReachNote[]> {
  const ids = [
    ...new Set(meetings.flatMap((m) => (m.mine && m.cancelledAt === null ? (m.invited ?? []) : []).flatMap((i) => (i.audience === "group" ? i.targets : [])))),
  ];
  if (ids.length === 0) return [];
  const rows =
    readData(
      await actor.supabase
        .from("teaching_groups")
        .select("id, name, closed_on, updated_at")
        .eq("school_id", actor.schoolId)
        .in("id", ids)
        .not("closed_on", "is", null),
    ) ?? [];
  const closed = new Map<string, ClosedGroup>(
    rows.flatMap((r) => (r.closed_on ? [[r.id, { id: r.id, name: r.name, closedOn: r.closed_on, savedAt: r.updated_at }] as const] : [])),
  );
  return closed.size === 0 ? [] : meetingReachNotes(meetings, closed, today);
}
