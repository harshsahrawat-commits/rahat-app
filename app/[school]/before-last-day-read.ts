/**
 * The reads behind "Before your last day" on a leaving member of staff's
 * home page (L15 of docs/leaving-plan.md, Part 5; check 5): her last day,
 * the parent-teacher meetings on the school's calendar, the classes she
 * writes remarks for with how many children still have none of hers (the
 * groups she teaches, and as Class teacher each child of her Section, where
 * her remark is about the child as a whole), and the notices she sent. Which lines show is lib/leaving/before-last-day.ts.
 *
 * Everything is read as the person, so each answer is the database's: her
 * own staff row, her own groups (groups_i_teach()), the Sections she is
 * Class teacher of today, her own open remarks,
 * the notices she sent (sent_notices()), and her parts to hand over with
 * her note for each, for the note boxes (handover_package(), L16b), and
 * where Rahat sends each of her working files (file_sort_for(), F-068,
 * L17c), which she reads and never changes. Nothing is read for someone
 * with no last day saved, or once it has passed. A failed read throws
 * (readData), as every page read does: a list that silently came back short
 * would tell her nothing more is hers to finish.
 *
 * Server-only.
 */

import { BEFORE_WORDS, beforeLastDay, meetingFor, remarkMeetings, showsBeforeLastDay, type BeforeView, type RemarkGroup } from "@/lib/leaving/before-last-day";
import { noteBoxes } from "@/lib/leaving/handover-package";
import { filesPassed, leaverView, workingFiles, type WorkingFilesView } from "@/lib/leaving/working-files";
import { packageRows, readPartNames } from "./handover/[staffId]/read";
import type { StaffActor } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";
import type { WaitingItem } from "@/lib/waiting/items";
import { schoolCalendars } from "./calendar-reads";
import { readGroupRoster, readRemarkGroups, readSectionRoster, writesRemarks } from "./remarks/read";
import { readMyClassSections } from "./your-class/read";

export async function readBeforeLastDay(
  actor: StaffActor,
  slug: string,
  today: string,
  waiting: readonly WaitingItem[],
): Promise<(BeforeView & { files: WorkingFilesView }) | null> {
  const { supabase, schoolId, staffId } = actor;
  const me = readData(await supabase.from("staff").select("left_on").eq("id", staffId).eq("school_id", schoolId).maybeSingle());
  const leftOn = me?.left_on ?? null;
  if (!showsBeforeLastDay(leftOn, today)) return null;

  const [calendars, sent, handover, sort] = await Promise.all([
    schoolCalendars(schoolId),
    supabase.rpc("sent_notices", { s: schoolId }),
    // Her parts to hand over, with whether each has her note yet (L16b).
    supabase.rpc("handover_package", { p_school: schoolId, p_leaver: staffId }),
    // Where each of her working files goes, which the database lets her read up to the end of her last day.
    supabase.rpc("file_sort_for", { p_school: schoolId, p_leaver: staffId }),
  ]);
  const calendarDays = calendars.flatMap((c) => c.calendar.days);
  // Remarks are read only when a PTM is still to come, and only for the classes it is for.
  const ptms = remarkMeetings(calendarDays, today);
  const meets = (classLevelIds: readonly string[]) => meetingFor(ptms, classLevelIds) !== undefined;
  // While a class's meeting is under way, a remark of hers shared since its first day was written for it: sharing
  // closes the round ("the next round starts empty"), and the rosters count only remarks not yet shared.
  const sharedForMeeting = async (classLevelIds: readonly string[], studentIds: readonly string[], subjectId: string | null): Promise<Set<string>> => {
    const meeting = meetingFor(ptms, classLevelIds);
    if (!meeting || meeting.startsOn > today || studentIds.length === 0) return new Set();
    let q = supabase
      .from("remarks")
      .select("student_id")
      .eq("school_id", schoolId)
      .eq("writer_staff_id", staffId)
      .gte("shared_at", `${meeting.startsOn}T00:00:00+05:30`)
      .in("student_id", [...studentIds]);
    q = subjectId === null ? q.is("subject_id", null) : q.eq("subject_id", subjectId);
    return new Set((readData(await q) ?? []).map((r) => r.student_id));
  };
  const without = (rows: readonly { studentId: string; remarkId: string | null }[], shared: Set<string>) =>
    rows.filter((r) => !r.remarkId && !shared.has(r.studentId)).length;
  let remarkGroups: RemarkGroup[] = [];
  if (ptms.length > 0 && writesRemarks(actor)) {
    const [allGroups, mySections] = await Promise.all([readRemarkGroups(actor), readMyClassSections(actor)]);
    // Each of her Sections' Class, to match it with the meetings.
    const levelOf = new Map<string, string>();
    if (mySections.length > 0) {
      const rows = readData(await supabase.from("sections").select("id, class_level_id").eq("school_id", schoolId).in("id", mySections.map((s) => s.id))) ?? [];
      for (const r of rows) levelOf.set(r.id, r.class_level_id);
    }
    const groups = allGroups.filter((g) => meets(g.classLevelIds));
    const sections = mySections.flatMap((s) => {
      const level = levelOf.get(s.id);
      return level && meets([level]) ? [{ ...s, level }] : [];
    });
    remarkGroups = await Promise.all([
      ...groups.map(async (g): Promise<RemarkGroup> => {
        const roster = await readGroupRoster(actor, g);
        const shared = await sharedForMeeting(g.classLevelIds, roster.map((r) => r.studentId), g.subjectId);
        return { groupId: g.id, label: g.label, classLevelIds: g.classLevelIds, without: without(roster, shared), children: roster.length };
      }),
      // As Class teacher, her own remark on each child of her Section, as the remarks page counts it.
      ...sections.map(async (s): Promise<RemarkGroup> => {
        const { rows } = await readSectionRoster(actor, s.id);
        const shared = await sharedForMeeting([s.level], rows.map((r) => r.studentId), null);
        return { groupId: s.id, kind: "section", label: BEFORE_WORDS.yourClass(s.label), classLevelIds: [s.level], without: without(rows, shared), children: rows.length };
      }),
    ]);
  }

  const notices = (readData(sent) ?? []).map((n) => ({
    noticeId: n.notice_id,
    title: n.title,
    audienceLabel: n.audience_label,
    sentAt: n.sent_at,
    dueOn: n.due_on,
    asksReply: n.asks_reply,
    withdrawn: n.withdrawn_at !== null,
    replyCount: n.reply_count,
    doneCount: n.done_count,
    recipientCount: n.recipient_count,
    noSignInCount: n.no_sign_in_count,
  }));

  // Her note boxes, one per part of her work, each named as the package page names it (plan check 1).
  const handoverRows = packageRows(readData(handover) ?? []);
  const notes = handoverRows.length > 0 ? noteBoxes(handoverRows, await readPartNames(actor, handoverRows)) : [];
  const view = beforeLastDay({ slug, today, leftOn, waiting, remarkGroups, calendarDays, notices, notes });
  const sorted = readData(sort) ?? [];
  // Hers to read only, whatever the database's can_change says (check 8; a leaving admin's own rows say it, #1371).
  return view ? { ...view, files: leaverView(workingFiles(sorted, { passed: filesPassed(sorted) })) } : null;
}
