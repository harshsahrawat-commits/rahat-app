/**
 * The reads behind "Before your last day" on a leaving member of staff's
 * home page (L15 of docs/leaving-plan.md, Part 5; check 5): her last day,
 * the parent-teacher meetings on the school's calendar, the classes she
 * writes remarks for with how many children still have none of hers, and
 * the notices she sent. Which lines show is lib/leaving/before-last-day.ts.
 *
 * Everything is read as the person, so each answer is the database's: her
 * own staff row, her own groups (groups_i_teach()), her own open remarks,
 * and the notices she sent (sent_notices()). Nothing is read for someone
 * with no last day saved, or once it has passed. A failed read throws
 * (readData), as every page read does: a list that silently came back short
 * would tell her nothing more is hers to finish.
 *
 * Server-only.
 */

import { beforeLastDay, remarkMeetings, showsBeforeLastDay, type BeforeView, type RemarkGroup } from "@/lib/leaving/before-last-day";
import type { StaffActor } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";
import type { WaitingItem } from "@/lib/waiting/items";
import { schoolCalendars } from "./calendar-reads";
import { readGroupRoster, readRemarkGroups, writesRemarks } from "./remarks/read";

export async function readBeforeLastDay(actor: StaffActor, slug: string, today: string, waiting: readonly WaitingItem[]): Promise<BeforeView | null> {
  const { supabase, schoolId, staffId } = actor;
  const me = readData(await supabase.from("staff").select("left_on").eq("id", staffId).eq("school_id", schoolId).maybeSingle());
  const leftOn = me?.left_on ?? null;
  if (!showsBeforeLastDay(leftOn, today)) return null;

  const [calendars, sent] = await Promise.all([schoolCalendars(schoolId), supabase.rpc("sent_notices", { s: schoolId })]);
  const calendarDays = calendars.flatMap((c) => c.calendar.days);
  // Remarks are read only when a PTM falls before she goes, and only for the classes it is for.
  const ptms = remarkMeetings(calendarDays, today, leftOn);
  let remarkGroups: RemarkGroup[] = [];
  if (ptms.length > 0 && writesRemarks(actor)) {
    const groups = (await readRemarkGroups(actor)).filter((g) => ptms.some((d) => d.wholeSchool || d.classLevelIds.some((c) => g.classLevelIds.includes(c))));
    remarkGroups = await Promise.all(
      groups.map(async (g) => {
        const roster = await readGroupRoster(actor, g);
        return { groupId: g.id, label: g.label, classLevelIds: g.classLevelIds, without: roster.filter((r) => !r.remarkId).length, children: roster.length };
      }),
    );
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
