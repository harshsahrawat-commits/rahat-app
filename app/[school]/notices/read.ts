/**
 * The reads behind the Notices pages (docs/build-plan.md, decision 6): what a
 * person may write to, the notices they sent with how each is going, and one
 * notice with its report. Each goes through the database's own answer
 * (migration 20261029180000) with the person's own client, and a failed read
 * throws to the "couldn't load" screen rather than showing nothing
 * (lib/supabase/read-guard.ts).
 */

import { cache } from "react";
import { audienceKinds, reachesParents, type AudienceKind, type AudienceRow, type NoticeAudience } from "@/lib/notices/compose";
import type { NoticeLevel } from "@/lib/notices/level";
import { classFamilyNotices, waitingFamiliesOf, type ClassFamilyNotice, type WaitingFamily } from "@/lib/notices/waiting-families";
import { can } from "@/lib/permissions/check";
import type { StaffActor } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";

/**
 * What the person may write to, as the form offers it. "One child's parents"
 * is offered to whoever holds "Send notices to parents" and writes to some
 * parents already: a child within their reach is always among those.
 */
export const readAudienceKinds = cache(async (actor: StaffActor): Promise<AudienceKind[]> => {
  const rows: AudienceRow[] = readData(await actor.supabase.rpc("notice_audiences", { s: actor.schoolId })) ?? [];
  const writesToParents = rows.some((r) => r.audience === "school" || r.audience === "classes" || r.audience === "section" || r.audience === "group");
  return audienceKinds(rows, writesToParents && can(actor, "notices.send"));
});

export type SentNotice = {
  id: string;
  audience: NoticeAudience;
  audienceLabel: string;
  title: string;
  sentAt: string;
  dueOn: string | null;
  level: NoticeLevel;
  withdrawnAt: string | null;
  recipients: number;
  noSignIn: number;
  done: number;
  toParents: boolean;
  /** It asked one child's parents for a reply. */
  asksReply: boolean;
  /** How many families replied: 0 or 1, as it reached one child's. */
  replies: number;
};

/** The notices the person sent here in the last year, the newest first, with their counts. */
export async function readSentNotices(actor: StaffActor): Promise<SentNotice[]> {
  const rows = readData(await actor.supabase.rpc("sent_notices", { s: actor.schoolId })) ?? [];
  return rows.map((r) => ({
    id: r.notice_id,
    audience: r.audience as NoticeAudience,
    audienceLabel: r.audience_label,
    title: r.title,
    sentAt: r.sent_at,
    dueOn: r.due_on,
    level: r.level as NoticeLevel,
    withdrawnAt: r.withdrawn_at,
    recipients: r.recipient_count,
    noSignIn: r.no_sign_in_count,
    done: r.done_count,
    toParents: reachesParents(r.audience as NoticeAudience),
    asksReply: r.asks_reply,
    replies: r.reply_count,
  }));
}

/** A notice still collecting answers that a colleague who left passed to the person (L7a), with its sender's name. */
export type HeldNotice = SentNotice & { senderName: string };

/**
 * The notices still collecting answers that colleagues whose last day has
 * passed left to the person: as their post's next holder or as the admin
 * (notices_held_for_me(), migration 20261201140000). Never part of the
 * notices they sent.
 */
export async function readHeldNotices(actor: StaffActor): Promise<HeldNotice[]> {
  const rows = readData(await actor.supabase.rpc("notices_held_for_me", { s: actor.schoolId })) ?? [];
  return rows.map((r) => ({
    id: r.notice_id,
    audience: r.audience as NoticeAudience,
    audienceLabel: r.audience_label,
    title: r.title,
    sentAt: r.sent_at,
    dueOn: r.due_on,
    level: r.level as NoticeLevel,
    withdrawnAt: r.withdrawn_at,
    recipients: r.recipient_count,
    noSignIn: r.no_sign_in_count,
    done: r.done_count,
    toParents: reachesParents(r.audience as NoticeAudience),
    asksReply: r.asks_reply,
    replies: r.reply_count,
    senderName: r.sender_name,
  }));
}

export type OneNotice = SentNotice & {
  body: string;
  leadDays: number | null;
  urgent: boolean;
  senderName: string;
  /** The signed-in person sent it, or their staff record did, or they hold it for a sender who has left (L7a): they may remind and withdraw. */
  mine: boolean;
  /** It is the person's only because its sender left and they hold it now (L7a): it still says she sent it. */
  takenOver: boolean;
  /** Who withdrew it, once withdrawn: the person, or a name (the sender, or whoever held it after she left). */
  withdrawnBy: { you: boolean; name: string } | null;
  /** What it was sent to, so "Withdraw and correct" can fill the form in again. */
  targets: string[];
  /** The family's reply to a notice that asked for one, or null. */
  reply: { text: string; at: string } | null;
  /** When its sender reminded those not done, once (lib/notices/reminder.ts), or null. */
  remindedAt: string | null;
};

/**
 * One notice, for its sender or the school's admin: the table's own rule
 * shows it to no one else, and null comes back (the page then says it
 * doesn't exist).
 */
export async function readNotice(actor: StaffActor, id: string, userId: string): Promise<OneNotice | null> {
  const n = readData(
    await actor.supabase
      .from("notices")
      .select(
        "id, audience, audience_label, title, body, sent_at, due_on, lead_days, level, sender_urgent, sender_name, sender_user_id, sender_staff_id, withdrawn_at, recipient_count, no_sign_in_count, class_level_ids, section_id, teaching_group_id, student_id, subject_id, department_id, asks_reply, reminded_at",
      )
      .eq("school_id", actor.schoolId)
      .eq("id", id)
      .maybeSingle(),
  );
  if (!n) return null;
  // A number, never who: a staff row is read by nobody but its own member of
  // staff (#743, migration 20261111210000).
  const done = readData(await actor.supabase.rpc("notice_done_count", { p_notice_id: id })) ?? 0;
  // A notice that asked for a reply reached one child's family: the first reply is theirs.
  const replied = n.asks_reply
    ? (readData(
        await actor.supabase
          .from("notice_recipients")
          .select("reply_text, replied_at")
          .eq("school_id", actor.schoolId)
          .eq("notice_id", id)
          .not("reply_text", "is", null)
          .order("replied_at", { ascending: true })
          .limit(1),
      ) ?? [])[0]
    : undefined;
  const sent = n.sender_user_id === userId || (n.sender_staff_id !== null && n.sender_staff_id === actor.staffId);
  const held = !sent && (readData(await actor.supabase.rpc("notice_held_by_me", { p_notice: id })) ?? false);
  const withdrawnBy = n.withdrawn_at ? await whoWithdrew(actor, n, sent) : null;
  const audience = n.audience as NoticeAudience;
  const one = (v: string | null) => (v ? [v] : []);
  const targets =
    audience === "classes" || audience === "staff_classes"
      ? (n.class_level_ids ?? [])
      : audience === "section"
        ? one(n.section_id)
        : audience === "group"
          ? one(n.teaching_group_id)
          : audience === "child"
            ? one(n.student_id)
            : audience === "staff_subject"
              ? one(n.subject_id)
              : audience === "staff_department"
                ? one(n.department_id)
                : [];
  return {
    id: n.id,
    audience,
    audienceLabel: n.audience_label,
    title: n.title,
    body: n.body,
    sentAt: n.sent_at,
    dueOn: n.due_on,
    leadDays: n.lead_days,
    level: n.level as NoticeLevel,
    urgent: n.sender_urgent,
    withdrawnAt: n.withdrawn_at,
    recipients: n.recipient_count,
    noSignIn: n.no_sign_in_count,
    done,
    toParents: reachesParents(audience),
    senderName: n.sender_name,
    // By their account, or by their staff record for a notice loaded from the school's history (#443);
    // or, once its sender's last day has passed, held by her post's next holder or the admin (L7a).
    mine: sent || held,
    takenOver: held,
    withdrawnBy,
    targets,
    asksReply: n.asks_reply,
    replies: replied ? 1 : 0,
    reply: replied?.reply_text && replied.replied_at ? { text: replied.reply_text, at: replied.replied_at } : null,
    remindedAt: n.reminded_at,
  };
}

/**
 * Who withdrew a notice. Until L7a only its sender could; since then whoever
 * holds it after its sender's last day can too (withdraw_notice(), migration
 * 20261201140000), so the ledger's notice.withdrawn line says who it was.
 */
async function whoWithdrew(
  actor: StaffActor,
  n: { id: string; sender_name: string; sender_staff_id: string | null },
  sent: boolean,
): Promise<{ you: boolean; name: string }> {
  const line = (
    readData(
      await actor.supabase
        .from("events")
        .select("actor_id")
        .eq("school_id", actor.schoolId)
        .eq("entity_type", "notice")
        .eq("entity_id", n.id)
        .eq("action", "notice.withdrawn")
        .limit(1),
    ) ?? []
  )[0] as { actor_id: string | null } | undefined;
  const by = line?.actor_id ?? null;
  if (by !== null && by === actor.staffId) return { you: true, name: actor.fullName ?? n.sender_name };
  if (by === null || by === n.sender_staff_id) return sent ? { you: true, name: n.sender_name } : { you: false, name: n.sender_name };
  const who = readData(await actor.supabase.from("staff").select("full_name").eq("school_id", actor.schoolId).eq("id", by).maybeSingle()) as {
    full_name: string;
  } | null;
  return { you: false, name: who?.full_name ?? n.sender_name };
}

/**
 * The families a notice to parents with a deadline is still waiting on, as
 * far as this person may read them: every one for its sender, the principal
 * and the admin; their own Section's for a Class teacher; none for anyone
 * else (notice_waiting_families(), migration 20261111010000).
 */
export async function readWaitingFamilies(actor: StaffActor, noticeId: string): Promise<WaitingFamily[]> {
  return waitingFamiliesOf(readData(await actor.supabase.rpc("notice_waiting_families", { p_notice_id: noticeId })) ?? []);
}

/**
 * For a Class teacher, "Your Class"'s notices waiting on families: this
 * session's notices with a deadline that reached the Section's families,
 * whoever sent them, each with the Section's families who haven't done it
 * (class_family_notices(), migration 20261111010000). Empty for anyone who is
 * not the Section's Class teacher today.
 */
export async function readClassFamilyNotices(actor: StaffActor, sectionId: string): Promise<ClassFamilyNotice[]> {
  const rows = (readData(await actor.supabase.rpc("class_family_notices", { p_section_id: sectionId })) ?? []).filter((r) => r.families > r.done);
  const waiting = new Map(await Promise.all(rows.map(async (r) => [r.notice_id, await readWaitingFamilies(actor, r.notice_id)] as const)));
  return classFamilyNotices(rows, waiting, sectionId);
}
