/**
 * The reads behind the notices a member of staff receives (docs/build-plan.md,
 * decision 6; the owner's answers of 29 October 2026): their notices, read
 * once per request for "Waiting for you", "For your information", the bell
 * and "What's happening in school" (staff_notices(), migration
 * 20261029180000); who joins and who leaves the staff, for "What's
 * happening"; the notices they sent that asked for a reply, with when the
 * family replied; and whether the person hid that section. Each read goes through
 * the person's own client, and a failed read throws to the "couldn't load"
 * screen rather than showing nothing (lib/supabase/read-guard.ts).
 */

import { cache } from "react";
import { addDays, todayInIndia } from "@/lib/attendance/register";
import type { AskedReply, StaffChange, StaffNoticeRow } from "@/lib/notices/staff-items";
import { isAdminRole } from "@/lib/roles";
import { staffForPage, type StaffActor } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";
import { INFO_DAYS } from "@/lib/waiting/information";
import { readClosedAt } from "./read";

/** The person's notices at the school in the address, from the last year, or null when they are not its staff. */
export const staffNotices = cache(async (slug: string): Promise<StaffNoticeRow[] | null> => {
  const actor = await staffForPage(slug);
  if (!actor) return null;
  return readData(await actor.supabase.rpc("staff_notices", { s: actor.schoolId })) ?? [];
});

/**
 * The notices the person sent here in the last year that asked one child's
 * parents for a reply and still stand, with when the family replied
 * (sent_notices(), and the recipients' rows their sender reads). A notice
 * closed past its deadline (should-have a46) stays only for a reply that came
 * before: no reply can come once it is closed, so none is waited for.
 */
export async function readAskedReplies(actor: StaffActor): Promise<AskedReply[]> {
  const asked = (readData(await actor.supabase.rpc("sent_notices", { s: actor.schoolId })) ?? []).filter(
    (n) => n.asks_reply && n.withdrawn_at === null,
  );
  const closed = await readClosedAt(
    actor,
    asked.filter((n) => n.reply_count === 0).map((n) => n.notice_id),
  );
  const sent = asked.filter((n) => n.reply_count > 0 || !closed.has(n.notice_id));
  const answered = sent.filter((n) => n.reply_count > 0).map((n) => n.notice_id);
  const replies =
    answered.length > 0
      ? (readData(
          await actor.supabase
            .from("notice_recipients")
            .select("notice_id, replied_at")
            .eq("school_id", actor.schoolId)
            .in("notice_id", answered)
            .not("replied_at", "is", null),
        ) ?? [])
      : [];
  const repliedAt = new Map<string, string>();
  for (const r of replies) {
    if (r.replied_at && (!repliedAt.has(r.notice_id) || r.replied_at < repliedAt.get(r.notice_id)!)) repliedAt.set(r.notice_id, r.replied_at);
  }
  return sent.map((n) => ({
    noticeId: n.notice_id,
    title: n.title,
    audienceLabel: n.audience_label,
    sentAt: n.sent_at,
    dueOn: n.due_on,
    repliedAt: repliedAt.get(n.notice_id) ?? null,
  }));
}

/**
 * The staff whose first or last day is within the last 30 days or still to
 * come, with their designation. The admin's account is the school's, not a
 * person who joins or leaves.
 */
export async function readStaffChanges(actor: StaffActor): Promise<StaffChange[]> {
  const since = addDays(todayInIndia(), -INFO_DAYS);
  const [people, designations] = await Promise.all([
    actor.supabase
      .from("staff")
      .select("id, full_name, role, designation_id, joined_on, left_on, created_at, updated_at")
      .eq("school_id", actor.schoolId)
      .or(`joined_on.gt.${since},left_on.gt.${since}`),
    actor.supabase.from("staff_designations").select("id, name").eq("school_id", actor.schoolId),
  ]);
  const names = new Map((readData(designations) ?? []).map((d) => [d.id, d.name] as const));
  return (readData(people) ?? [])
    .filter((p) => !isAdminRole(p.role) && p.full_name)
    .map((p) => ({
      staffId: p.id,
      name: p.full_name!,
      designation: p.designation_id ? (names.get(p.designation_id) ?? null) : null,
      joinedOn: p.joined_on,
      leftOn: p.left_on,
      createdAt: p.created_at,
      updatedAt: p.updated_at,
    }));
}

/** Whether the person hid "What's happening in school" here (person_state.hides_school_news; shown until they do). */
export async function readHidesSchoolNews(actor: StaffActor): Promise<boolean> {
  const row = readData(
    await actor.supabase.from("person_state").select("hides_school_news").eq("school_id", actor.schoolId).maybeSingle(),
  );
  return row?.hides_school_news ?? false;
}
