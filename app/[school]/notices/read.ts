/**
 * The reads behind the Notices pages (docs/build-plan.md, decision 6): what a
 * person may write to, the notices they sent with how each is going, and one
 * notice with its report. Each goes through the database's own answer
 * (migration 20261029180000) with the person's own client, and a failed read
 * throws to the "couldn't load" screen rather than showing nothing
 * (lib/supabase/read-guard.ts).
 */

import { cache } from "react";
import { audienceKinds, reachesAChild, reachesParents, targetsFor, type AudienceKind, type AudienceRow, type NoticeAudience } from "@/lib/notices/compose";
import type { NoticeLevel } from "@/lib/notices/level";
import { classFamilyNotices, waitingFamiliesOf, type ClassFamilyNotice, type WaitingFamily } from "@/lib/notices/waiting-families";
import { can } from "@/lib/permissions/check";
import { childrenInScope } from "@/lib/permissions/children-in-scope";
import type { StaffActor } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";

/**
 * What the person may write to, as the form offers it. "One child's parents"
 * is offered to whoever holds "Send notices to parents" and has a child
 * within reach (reachesAChild()), so the teacher in charge of a house, club or
 * team alone is offered that alone.
 */
export const readAudienceKinds = cache(async (actor: StaffActor): Promise<AudienceKind[]> => {
  const rows: AudienceRow[] = readData(await actor.supabase.rpc("notice_audiences", { s: actor.schoolId })) ?? [];
  return audienceKinds(rows, reachesAChild(rows) && can(actor, "notices.send"));
});

/**
 * Whether the person could send a notice to the same audience today, so
 * "Withdraw & edit" is offered only when the corrected one can go (#1683): a
 * group may have closed, the admin taken the sending of notices away, the
 * child's admission been taken back, or nobody be left in it. The audience
 * must be one the form still offers, every target included, and the database
 * answers the rest: notice_reach() runs send_notice()'s own checks and counts
 * who it would reach.
 */
export async function mayWriteAgain(actor: StaffActor, n: { audience: NoticeAudience; targets: readonly string[] }): Promise<boolean> {
  const kind = (await readAudienceKinds(actor)).find((k) => k.audience === n.audience);
  if (!kind) return false;
  // One child has no list of choices: the database alone says whether that child is within reach.
  if (targetsFor(n.audience) !== "none" && n.audience !== "child" && !n.targets.every((t) => kind.options.some((o) => o.id === t))) return false;
  const answer = await actor.supabase.rpc("notice_reach", { p_school_id: actor.schoolId, p_audience: n.audience, p_targets: [...n.targets] });
  // A refusal of this audience is an answer; anything else is a failed read.
  if (answer.error?.hint?.startsWith("notice_")) return false;
  return (readData(answer)?.[0]?.recipient_count ?? 0) > 0;
}

export type SentNotice = {
  id: string;
  audience: NoticeAudience;
  audienceLabel: string;
  title: string;
  sentAt: string;
  dueOn: string | null;
  level: NoticeLevel;
  withdrawnAt: string | null;
  /**
   * When it was closed past its deadline without being withdrawn (should-have
   * a46), or null. In the Notices list it is read only for a notice still
   * waiting on a family's reply, the one place its row says so; one notice's
   * page reads it always.
   */
  closedAt: string | null;
  recipients: number;
  noSignIn: number;
  done: number;
  toParents: boolean;
  /** It asked one child's parents for a reply. */
  asksReply: boolean;
  /** How many families replied: 0 or 1, as it reached one child's. */
  replies: number;
};

/** How many notices one read asks about by id, so its address stays short. */
export const CLOSED_READ_IDS = 100;

/**
 * When each of these notices was closed past its deadline (should-have a46),
 * for those that were. sent_notices() does not say, and a closed notice
 * takes no more replies, so the Notices list and "For your information" stop
 * waiting for one. Asked by id, of the notices the caller holds that still
 * wait on a reply, a hundred at a time: never every closed notice the person
 * may read, which for the principal and the admin is the whole school's, past
 * the 1,000 rows one answer carries.
 */
export async function readClosedAt(actor: StaffActor, ids: readonly string[]): Promise<Map<string, string>> {
  const closed = new Map<string, string>();
  for (let i = 0; i < ids.length; i += CLOSED_READ_IDS) {
    const rows =
      readData(
        await actor.supabase
          .from("notices")
          .select("id, closed_at")
          .eq("school_id", actor.schoolId)
          .in("id", ids.slice(i, i + CLOSED_READ_IDS))
          .not("closed_at", "is", null),
      ) ?? [];
    for (const r of rows) if (r.closed_at) closed.set(r.id, r.closed_at);
  }
  return closed;
}

/** The notices the person sent here in the last year, the newest first, with their counts. */
export async function readSentNotices(actor: StaffActor): Promise<SentNotice[]> {
  const rows = readData(await actor.supabase.rpc("sent_notices", { s: actor.schoolId })) ?? [];
  const closed = await readClosedAt(
    actor,
    rows.filter((r) => r.asks_reply && r.reply_count === 0).map((r) => r.notice_id),
  );
  return rows.map((r) => ({
    id: r.notice_id,
    audience: r.audience as NoticeAudience,
    audienceLabel: r.audience_label,
    title: r.title,
    sentAt: r.sent_at,
    dueOn: r.due_on,
    level: r.level as NoticeLevel,
    withdrawnAt: r.withdrawn_at,
    closedAt: closed.get(r.notice_id) ?? null,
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
    // A notice is held only until its deadline (notices_i_hold()), and closed only after it.
    closedAt: null,
    recipients: r.recipient_count,
    noSignIn: r.no_sign_in_count,
    done: r.done_count,
    toParents: reachesParents(r.audience as NoticeAudience),
    asksReply: r.asks_reply,
    replies: r.reply_count,
    senderName: r.sender_name,
  }));
}

/** What the Notices page shows: whether the person may write a new notice, what they sent, and what they hold from colleagues who left. */
export type NoticesPage = { mayWrite: boolean; sent: SentNotice[]; held: HeldNotice[] };

/**
 * The Notices page, or null for whoever has none: it is for whoever may write
 * a notice to anyone, and stays with whoever sent one in the last year or
 * holds one from a colleague who left, also once the families they wrote to
 * were taken from them (#1682), so they can still see who replied. The side
 * menu asks the same (menu-reach.ts).
 */
export async function readNoticesPage(actor: StaffActor): Promise<NoticesPage | null> {
  const [kinds, sent, held] = await Promise.all([readAudienceKinds(actor), readSentNotices(actor), readHeldNotices(actor)]);
  const mayWrite = kinds.length > 0;
  return mayWrite || sent.length > 0 || held.length > 0 ? { mayWrite, sent, held } : null;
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
  /** What it was sent to, so "Withdraw & edit" can fill the form in again. */
  targets: string[];
  /** The family's reply to a notice that asked for one, or null. */
  reply: { text: string; at: string } | null;
  /** When its sender reminded those not done, once (lib/notices/reminder.ts), or null. */
  remindedAt: string | null;
  /**
   * Who withdrew it, by name that day, as the notice keeps it (#1149); null
   * for one not withdrawn, or withdrawn before Rahat kept who did, when the
   * page names its sender as before.
   */
  withdrawnByName: string | null;
  /** The signed-in person withdrew it themselves. */
  withdrawnByMe: boolean;
  /** Who closed it, by name that day. */
  closedByName: string | null;
  /** The signed-in person closed it themselves. */
  closedByMe: boolean;
  /** The database says the signed-in person may close it today (notice_may_close(), migration 20261223050000). */
  mayClose: boolean;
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
        "id, audience, audience_label, title, body, sent_at, due_on, lead_days, level, sender_urgent, sender_name, sender_user_id, sender_staff_id, withdrawn_at, withdrawn_by_user_id, withdrawn_by_name, recipient_count, no_sign_in_count, class_level_ids, section_id, teaching_group_id, student_group_id, student_id, subject_id, department_id, asks_reply, reminded_at, closed_at, closed_by_user_id, closed_by_name",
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
  const audience = n.audience as NoticeAudience;
  // Whether this person may close it today (should-have a46) is the
  // database's alone to say, so the page never works the rule out again.
  const mayClose = readData(await actor.supabase.rpc("notice_may_close", { p_notice: id })) ?? false;
  const one = (v: string | null) => (v ? [v] : []);
  const targets =
    audience === "classes" || audience === "staff_classes"
      ? (n.class_level_ids ?? [])
      : audience === "section"
        ? one(n.section_id)
        : audience === "group"
          ? one(n.teaching_group_id)
          : audience === "student_group"
            ? one(n.student_group_id)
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
    targets,
    asksReply: n.asks_reply,
    replies: replied ? 1 : 0,
    reply: replied?.reply_text && replied.replied_at ? { text: replied.reply_text, at: replied.replied_at } : null,
    remindedAt: n.reminded_at,
    withdrawnByName: n.withdrawn_at ? n.withdrawn_by_name : null,
    // A notice withdrawn before Rahat kept who did was withdrawn by its sender, as it then could only be.
    withdrawnByMe: n.withdrawn_at !== null && (n.withdrawn_by_user_id !== null ? n.withdrawn_by_user_id === userId : sent),
    closedAt: n.closed_at,
    closedByName: n.closed_at ? n.closed_by_name : null,
    closedByMe: n.closed_at !== null && n.closed_by_user_id === userId,
    mayClose,
  };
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
 * Of these children, the ones whose family the person may write to by
 * themselves: "Message family" on a notice to a house, club or team, whose
 * teacher in charge need not reach the children any other way. It is the rule
 * request_people() offers a child's family by (children_in_scope('notices.send')),
 * and request_people() itself answers for one child.
 */
export function familiesIMayWriteTo(actor: StaffActor, studentIds: readonly string[]): Promise<Set<string>> {
  return childrenInScope(actor.supabase, "notices.send", studentIds, async (id) =>
    (readData(await actor.supabase.rpc("request_people", { s: actor.schoolId, p_side: "staff", p_student: id })) ?? []).some((p) => p.kind === "family"),
  );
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
