/**
 * A Section's remarks in Classes, as the principal and the admin read them
 * (Harsh, 3 November 2026): only the remarks its Class teacher has shared
 * with the families after a parent-teacher meeting, never those still being
 * written ("I don't want to enable the principal to monitor a teacher's
 * work"; option C of the Remarks card). Each meeting is the day its remarks
 * were shared, in India; under it, each child of the Section today by roll
 * number, with what their teachers wrote about them, the remark about the
 * child as a whole first, each with the day it was written: a teacher may
 * write several in one subject through the term, listed in the order written
 * (Harsh, 5 December 2026, audit F-267). The next parent-teacher meeting comes
 * from the school calendar.
 *
 * The table rule on remarks already lets the admin, and whoever sees the
 * child's details, read a shared remark (migration 20261030130000); the
 * read asks for shared remarks only, so a principal who writes remarks never
 * sees their own open ones here. A failed read throws (readData).
 * Server-only.
 */

import type { CalendarDay, DatedCalendar } from "@/lib/calendar/days";
import { istDayOf } from "@/lib/admissions/status-view";
import { forChildren } from "@/lib/documents/section-cards";
import type { StaffActor } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";
import type { SectionChild, SectionView } from "./read";

/** One shared remark: its subject (none: about the child as a whole), who wrote it, what it says and when. */
export type SharedRemark = { subject: string | null; writer: string; body: string; writtenAt: string };

/** A child of the Section and the remarks shared about them at one meeting. */
export type MeetingChild = { studentId: string; name: string; rollNo: string | null; remarks: SharedRemark[] };

/** One meeting's remarks: the day they were shared, in India, and the children they were about, by roll number. */
export type Meeting = { day: string; children: MeetingChild[]; remarks: number };

/** A shared remark as the database hands it back. */
export type RemarkRow = { student_id: string; writer_name: string; subject_id: string | null; body: string; written_at: string; shared_at: string };

/** The remark about the child as a whole first, then by subject, then by writer, then in the order written. */
function wholeFirst(a: SharedRemark, b: SharedRemark): number {
  if (a.subject === null && b.subject !== null) return -1;
  if (a.subject !== null && b.subject === null) return 1;
  return (
    (a.subject ?? "").localeCompare(b.subject ?? "", "en") ||
    a.writer.localeCompare(b.writer, "en") ||
    a.writtenAt.localeCompare(b.writtenAt)
  );
}

/**
 * The meetings, newest first: each day remarks were shared about the
 * Section's children, with each child they were about in the Section's own
 * order (by roll number). A remark about a child no longer in the Section is
 * left out; a subject Rahat can't name shows as none.
 */
export function meetingsOf(rows: readonly RemarkRow[], children: readonly SectionChild[], subjectName: ReadonlyMap<string, string>): Meeting[] {
  const days = new Map<string, Map<string, SharedRemark[]>>();
  const inSection = new Set(children.map((c) => c.studentId));
  for (const r of rows) {
    if (!inSection.has(r.student_id)) continue;
    const day = istDayOf(r.shared_at);
    const byChild = days.get(day) ?? new Map<string, SharedRemark[]>();
    const remark = {
      subject: r.subject_id ? (subjectName.get(r.subject_id) ?? null) : null,
      writer: r.writer_name,
      body: r.body,
      writtenAt: r.written_at,
    };
    byChild.set(r.student_id, [...(byChild.get(r.student_id) ?? []), remark]);
    days.set(day, byChild);
  }
  return [...days.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([day, byChild]) => {
      const list = children.flatMap((c) => {
        const remarks = byChild.get(c.studentId);
        return remarks ? [{ studentId: c.studentId, name: c.name, rollNo: c.rollNo, remarks: [...remarks].sort(wholeFirst) }] : [];
      });
      return { day, children: list, remarks: list.reduce((n, c) => n + c.remarks.length, 0) };
    });
}

/** The meeting the page shows: the one asked for by its day (?on=2026-07-12), else the latest; none when nothing was shared. */
export function meetingToShow(meetings: readonly Meeting[], asked: string | string[] | undefined): Meeting | null {
  const day = typeof asked === "string" ? asked : null;
  return meetings.find((m) => m.day === day) ?? meetings[0] ?? null;
}

/** The remarks shared this session about the children in the Section today, by meeting, newest first. */
export async function readSectionRemarks(actor: StaffActor, view: SectionView, since: string): Promise<Meeting[]> {
  const { supabase: db, schoolId } = actor;
  const ids = view.children.map((c) => c.studentId);
  if (ids.length === 0) return [];
  const [rows, subjectsRes] = await Promise.all([
    forChildren(ids, (piece, from, to) =>
      db
        .from("remarks")
        .select("student_id, writer_name, subject_id, body, written_at, shared_at")
        .eq("school_id", schoolId)
        .in("student_id", piece)
        // Shared ones only: a remark still being written stays with its teachers.
        .not("shared_at", "is", null)
        .gte("shared_at", `${since}T00:00:00+05:30`)
        .order("shared_at", { ascending: false })
        .order("id")
        .range(from, to),
    ),
    db.from("subjects").select("id, name").eq("school_id", schoolId),
  ]);
  const subjectName = new Map((readData(subjectsRes) ?? []).map((s) => [s.id, s.name] as const));
  return meetingsOf(rows as RemarkRow[], view.children, subjectName);
}

/** The next parent-teacher meeting for a Class in the school calendar, one under way today included; none when none is set. */
export function nextMeeting(calendars: readonly DatedCalendar[], classId: string, today: string): CalendarDay | null {
  return (
    calendars
      .flatMap((c) => c.calendar.days)
      .filter((d) => d.kind === "ptm" && (d.wholeSchool || d.classLevelIds.includes(classId)) && d.endsOn >= today)
      .sort((a, b) => a.startsOn.localeCompare(b.startsOn) || a.endsOn.localeCompare(b.endsOn))[0] ?? null
  );
}
