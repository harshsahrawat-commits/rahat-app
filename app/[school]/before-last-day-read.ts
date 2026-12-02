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
 * and the notices she sent (sent_notices()). Nothing is read for someone
 * with no last day saved, or once it has passed. A failed read throws
 * (readData), as every page read does: a list that silently came back short
 * would tell her nothing more is hers to finish.
 *
 * Server-only.
 */

import { BEFORE_WORDS, beforeLastDay, remarkMeetings, showsBeforeLastDay, type BeforeView, type RemarkGroup } from "@/lib/leaving/before-last-day";
import type { StaffActor } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";
import type { WaitingItem } from "@/lib/waiting/items";
import { schoolCalendars } from "./calendar-reads";
import { readGroupRoster, readRemarkGroups, readSectionRoster, writesRemarks } from "./remarks/read";
import { readMyClassSections } from "./your-class/read";

export async function readBeforeLastDay(actor: StaffActor, slug: string, today: string, waiting: readonly WaitingItem[]): Promise<BeforeView | null> {
  const { supabase, schoolId, staffId } = actor;
  const me = readData(await supabase.from("staff").select("left_on").eq("id", staffId).eq("school_id", schoolId).maybeSingle());
  const leftOn = me?.left_on ?? null;
  if (!showsBeforeLastDay(leftOn, today)) return null;

  const [calendars, sent] = await Promise.all([schoolCalendars(schoolId), supabase.rpc("sent_notices", { s: schoolId })]);
  const calendarDays = calendars.flatMap((c) => c.calendar.days);
  // Remarks are read only when a PTM falls before she goes, and only for the classes it is for.
  const ptms = remarkMeetings(calendarDays, today, leftOn);
  const meets = (classLevelIds: readonly string[]) => ptms.some((d) => d.wholeSchool || d.classLevelIds.some((c) => classLevelIds.includes(c)));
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
        return { groupId: g.id, label: g.label, classLevelIds: g.classLevelIds, without: roster.filter((r) => !r.remarkId).length, children: roster.length };
      }),
      // As Class teacher, her own remark on each child of her Section, as the remarks page counts it.
      ...sections.map(async (s): Promise<RemarkGroup> => {
        const { rows } = await readSectionRoster(actor, s.id);
        return { groupId: s.id, kind: "section", label: BEFORE_WORDS.yourClass(s.label), classLevelIds: [s.level], without: rows.filter((r) => !r.remarkId).length, children: rows.length };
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

  return beforeLastDay({ slug, today, leftOn, waiting, remarkGroups, calendarDays, notices });
}
