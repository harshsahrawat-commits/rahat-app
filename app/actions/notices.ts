"use server";

/**
 * Sending, withdrawing and (once) reminding about a notice, and, for a member
 * of staff it reached, Done on it and the Hide switch of "What's
 * happening in school" (docs/build-plan.md, decision 6; the owner's answers of
 * 29 October 2026; the reminder, requests R10).
 * Each notice step is one database step (send_notice, withdraw_notice and
 * mark_notice_done, migration 20261029180000), which holds the rules: who may
 * write to whom, who the notice reaches today, that only its sender withdraws
 * it, and that a person marks only their own. The checks here come first so a
 * refusal arrives in words beside its field.
 *
 * How urgent a notice is: send_notice gives it the level of the sender's own
 * choices (lib/notices/level.ts, levelFromSender), and then, while the sender
 * waits on Send, JEV reads its words and Rahat's server records the level it
 * decides (lib/notices/settle.ts; decision 6a). Without a JEV key, or when
 * JEV cannot answer, the sender's choices stand.
 *
 * The school comes from the address (#34). A second press of Send, or a retry
 * after a dropped answer, carries the same request key, and the database
 * returns the notice the first press made instead of sending it twice.
 *
 * A notice to families can carry an issued form, which each family signs
 * once or twice by the deadline, or only reads (the signing tail's S4c): then
 * it goes through send_notice_carrying (migration 20261111060000), the same
 * send with the attachment in the same transaction. So does a notice to staff
 * that carries a template, copied into each person's Workspace for them to
 * fill in and submit (S5). A notice to families with PDFs or photos the
 * sender added (the owner, 22 December 2026; ./notice-files.ts) goes through
 * send_notice_with_files() (migration 20261224210000), which sends it either
 * of those two ways and puts the files on it in the same transaction.
 */

import { revalidatePath } from "next/cache";
import { todayInIndia } from "@/lib/attendance/register";
import { jevAsker } from "@/lib/jev/system-one";
import { checkNotice, noticesCopy, NOTICE_LIMITS, reachesParents, type NoticeAudience, type NoticeField, type NoticeInput } from "@/lib/notices/compose";
import { CLOSE_REFUSALS, CLOSE_WORDS } from "@/lib/notices/closing";
import { REMINDER_REFUSALS, REMINDER_WORDS } from "@/lib/notices/reminder";
import { settleNoticeLevel } from "@/lib/notices/settle";
import { checkTemplateCarry, type TemplateCarry, type TemplateRefusal } from "@/lib/documents/notice-templates";
import { checkCarry, type CarryRefusal, type NoticeCarry } from "@/lib/documents/signing/notice-forms";
import { NOTICE_ADDED_FILES_WORDS, NOTICE_FILE_WORDS, NOTICE_FORM_WORDS, NOTICE_TEMPLATE_WORDS } from "@/lib/documents/words";
import { isUuid } from "@/lib/school/sessions";
import { staffForAction } from "@/lib/school/staff-actor";
import { DEFAULT_TERMS } from "@/lib/terms";

const words = noticesCopy(DEFAULT_TERMS).errors;

/** A field of the form, or "form" (the attached document), "asksFile" (the file families upload), "template" (the attached template) or "files" (the sender's own). */
export type SendNoticeField = NoticeField | "form" | "asksFile" | "template" | "files";

export type SendNoticeResult =
  | { ok: true; id: string; recipients: number; noSignIn: number }
  | { ok: false; error: string; field?: SendNoticeField };

/** A refusal of the attached form or the file asked for, in words, beside the field at fault. */
function carryRefusal(refusal: CarryRefusal): SendNoticeResult {
  if (refusal === "needsDeadline") return { ok: false, error: NOTICE_FORM_WORDS.errors.needsDeadline, field: "dueOn" };
  if (refusal === "fileNeedsDeadline") return { ok: false, error: NOTICE_FILE_WORDS.errors.needsDeadline, field: "dueOn" };
  if (refusal === "file") return { ok: false, error: NOTICE_FILE_WORDS.errors.file, field: "asksFile" };
  if (refusal === "fileToFamilies") return { ok: false, error: NOTICE_FILE_WORDS.errors.toFamilies, field: "asksFile" };
  if (refusal === "toFamilies") return { ok: false, error: NOTICE_FORM_WORDS.errors.toFamilies, field: "form" };
  return { ok: false, error: NOTICE_FORM_WORDS.errors.form, field: "form" };
}

/** A refusal of the attached template, in words, beside the field at fault. */
function templateRefusal(refusal: TemplateRefusal): SendNoticeResult {
  if (refusal === "needsDeadline") return { ok: false, error: NOTICE_TEMPLATE_WORDS.errors.needsDeadline, field: "dueOn" };
  if (refusal === "toStaff") return { ok: false, error: NOTICE_TEMPLATE_WORDS.errors.toStaff, field: "template" };
  return { ok: false, error: NOTICE_TEMPLATE_WORDS.errors.template, field: "template" };
}

/** What is wrong with the files the sender added, in words, before the database is asked; null for nothing. */
function filesProblem(fileIds: readonly string[], audience: NoticeAudience): string | null {
  const { errors } = NOTICE_ADDED_FILES_WORDS;
  if (fileIds.length === 0) return null;
  if (!reachesParents(audience)) return errors.onlyToParents;
  if (fileIds.length > NOTICE_LIMITS.files) return errors.tooMany(NOTICE_LIMITS.files);
  return fileIds.every(isUuid) ? null : errors.notKept;
}

export type WithdrawNoticeResult = { ok: true } | { ok: false; error: string };

type DbError = { code?: string; hint?: string | null; message?: string };

/** The database's refusals of a notice, in words, with the field at fault. */
function sendRefusal(error: DbError, carrying: "form" | "file" | "template" | null, withFiles: boolean): SendNoticeResult {
  switch (error.hint) {
    case "notice_title":
      return { ok: false, error: words.titleTooLong, field: "title" };
    case "notice_body":
      return { ok: false, error: words.bodyTooLong, field: "body" };
    case "notice_due":
      return { ok: false, error: words.duePast, field: "dueOn" };
    case "notice_lead_days":
      return { ok: false, error: words.leadDays, field: "leadDays" };
    case "notice_audience_unknown":
    case "notice_out_of_reach":
      return { ok: false, error: words.gone, field: "targets" };
    case "notice_reply_only_child":
      return { ok: false, error: words.replyOnlyChild, field: "audience" };
    case "notice_no_recipients":
      return { ok: false, error: words.nobody, field: "targets" };
    case "notice_not_staff":
      return { ok: false, error: words.notStaff };
    case "notice_key_taken":
      // The first press sent the notice bare and its answer was lost; what she added since can't join it.
      return { ok: false, error: carrying !== null || withFiles ? words.alreadyGone : words.couldntSend };
    case "notice_added_files":
      return { ok: false, error: NOTICE_ADDED_FILES_WORDS.errors.notKept, field: "files" };
    case "notice_attachment":
      return carrying === "template" ? templateRefusal("template") : carryRefusal(carrying === "file" ? "file" : "form");
  }
  if (error.code === "42501") return { ok: false, error: words.notStaff };
  console.error("[notices] send_notice failed:", error);
  return { ok: false, error: words.couldntSend };
}

/**
 * Sends a notice as the signed-in member of staff, to an audience they may
 * write to. `requestKey` is made once by the form, so a second press sends
 * nothing more. `carry`, on a notice to families, attaches an issued form,
 * with whether each family signs it once, twice, or only reads it (null),
 * and/or names a file each family uploads; on a notice to staff, a template
 * from the sender's Workspace. `fileIds`, on a notice to families, are the
 * sender's own uploads that go with it, in their order.
 */
export async function sendNotice(
  slug: string,
  requestKey: string,
  input: NoticeInput,
  carry: NoticeCarry | TemplateCarry | null = null,
  fileIds: string[] = [],
): Promise<SendNoticeResult> {
  const checked = checkNotice(input, todayInIndia(), words);
  if (!checked.ok) return checked;
  if (!isUuid(requestKey)) return { ok: false, error: words.couldntSend };
  const where = { audience: checked.notice.audience, dueOn: checked.notice.dueOn };
  const template = carry !== null && "templateId" in carry ? checkTemplateCarry(carry, where) : null;
  if (template && !template.ok) return templateRefusal(template.refusal);
  const carried = carry !== null && !template ? checkCarry(carry, where) : null;
  if (carried && !carried.ok) return carryRefusal(carried.refusal);
  const wrongFiles = filesProblem(fileIds, where.audience);
  if (wrongFiles) return { ok: false, error: wrongFiles, field: "files" };

  const gate = await staffForAction(slug);
  if (!gate.ok) {
    return { ok: false, error: gate.refusal === "sign_in" ? words.signIn : gate.refusal === "not_staff" ? words.notStaff : words.tryAgain };
  }
  const { supabase, schoolId } = gate.actor;
  const n = checked.notice;

  const args = {
    p_school_id: schoolId,
    p_request_key: requestKey,
    p_audience: n.audience,
    p_targets: n.targets,
    p_title: n.title,
    p_body: n.body,
    ...(n.dueOn ? { p_due_on: n.dueOn } : {}),
    ...(n.leadDays !== null ? { p_lead_days: n.leadDays } : {}),
    p_urgent: n.urgent,
    p_asks_reply: n.asksReply,
  };
  const toFamilies = carried?.ok
    ? {
        ...(carried.carry.issueId !== null ? { p_issue_id: carried.carry.issueId } : {}),
        ...(carried.carry.familiesSign !== null ? { p_families_sign: carried.carry.familiesSign } : {}),
        ...(carried.carry.asksFile ? { p_asks_file: carried.carry.asksFile } : {}),
      }
    : null;
  const { data, error } = template?.ok
    ? await supabase.rpc("send_notice_carrying", { ...args, p_template_id: template.carry.templateId })
    : fileIds.length > 0
      ? await supabase.rpc("send_notice_with_files", { ...args, ...toFamilies, p_files: fileIds })
      : toFamilies
        ? await supabase.rpc("send_notice_carrying", { ...args, ...toFamilies })
        : await supabase.rpc("send_notice", args);
  if (error) return sendRefusal(error, template ? "template" : carried?.ok ? (carried.carry.issueId === null ? "file" : "form") : null, fileIds.length > 0);
  const sent = data?.[0];
  if (!sent) return { ok: false, error: words.couldntSend };

  // JEV's level, recorded once by Rahat's server before the notice's page
  // opens; a second press finds the level already settled, so nothing is read
  // or recorded again.
  await settleNoticeLevel(
    {
      asker: jevAsker(process.env),
      read: async (id) => {
        const { data: row, error: readError } = await supabase
          .from("notices")
          .select("title, body, sender_name, audience_label, sent_on, due_on, sender_urgent, asks_reply, level_by")
          .eq("id", id)
          .eq("school_id", schoolId)
          .maybeSingle();
        if (readError) throw new Error(`${readError.code ?? ""} ${readError.message}`.trim());
        if (!row || row.level_by !== "sender") return null;
        return {
          title: row.title,
          text: row.body,
          sender: row.sender_name,
          audience: row.audience_label,
          sentOn: row.sent_on,
          dueOn: row.due_on,
          senderUrgent: row.sender_urgent,
          asksReply: row.asks_reply,
        };
      },
      record: async (id, decision) => {
        if (decision.confidence === null || decision.model === null) return "no answer of JEV's to record";
        // Loaded only here, as the Rahat bar's other changes load their actions
        // (lib/agent/changes/setup-staff-run.ts): the bar's notices card
        // imports this file, and the admin client is server-only.
        const { createAdminClient } = await import("@/lib/supabase/admin");
        const { error: levelError } = await createAdminClient().rpc("set_notice_level", {
          p_notice_id: id,
          p_level: decision.level,
          p_confidence: decision.confidence,
          p_model: decision.model,
          p_fell_back: decision.fellBack,
        });
        return levelError ? `${levelError.code ?? ""} ${levelError.hint ?? levelError.message}`.trim() : null;
      },
    },
    sent.notice_id,
  );

  // The ledger line (notice.sent) is written by the database step itself.
  revalidatePath("/[school]", "layout");
  return { ok: true, id: sent.notice_id, recipients: sent.recipient_count, noSignIn: sent.no_sign_in_count };
}

/** The sender takes their notice back: it leaves every list, and is never sent again. */
export async function withdrawNotice(slug: string, noticeId: string): Promise<WithdrawNoticeResult> {
  if (!isUuid(noticeId)) return { ok: false, error: words.notYours };
  const gate = await staffForAction(slug);
  if (!gate.ok) {
    return { ok: false, error: gate.refusal === "sign_in" ? words.signIn : gate.refusal === "not_staff" ? words.notStaff : words.tryAgain };
  }

  const { error } = await gate.actor.supabase.rpc("withdraw_notice", { p_notice_id: noticeId });
  if (error) {
    if (error.hint === "notice_withdrawn") return { ok: false, error: words.alreadyWithdrawn };
    if (error.hint === "notice_not_yours" || error.code === "42501") return { ok: false, error: words.notYours };
    console.error("[notices] withdraw_notice failed:", error);
    return { ok: false, error: words.couldntWithdraw };
  }
  revalidatePath("/[school]", "layout");
  return { ok: true };
}

export type RemindNoticeResult = { ok: true; reminded: number } | { ok: false; error: string };

/**
 * The sender's one nudge (requests, R10; lib/notices/reminder.ts): the staff
 * it reached who have not pressed Done find it in their bell again. The
 * database holds who may, and that it is once (remind_notice(), migration
 * 20261110190000); it answers how many, never who.
 */
export async function remindNotice(slug: string, noticeId: string): Promise<RemindNoticeResult> {
  if (!isUuid(noticeId)) return { ok: false, error: REMINDER_WORDS.errors.notYours };
  const gate = await staffForAction(slug);
  if (!gate.ok) {
    return { ok: false, error: gate.refusal === "sign_in" ? words.signIn : gate.refusal === "not_staff" ? words.notStaff : words.tryAgain };
  }
  const { data, error } = await gate.actor.supabase.rpc("remind_notice", { p_notice_id: noticeId });
  if (error) {
    const refusal = (error.hint && REMINDER_REFUSALS[error.hint]) || (error.code === "42501" ? REMINDER_WORDS.errors.notYours : null);
    if (refusal) return { ok: false, error: refusal };
    console.error("[notices] remind_notice failed:", error);
    return { ok: false, error: REMINDER_WORDS.errors.couldnt };
  }
  revalidatePath("/[school]", "layout");
  return { ok: true, reminded: typeof data === "number" ? data : 0 };
}

export type CloseNoticeResult = { ok: true } | { ok: false; error: string };

/**
 * The sender closes a family's overdue deadline item without withdrawing it
 * (should-have a46; lib/notices/closing.ts): the families still waiting are
 * no longer asked, and its words and answers stay. The database holds who
 * may, and when (close_notice(), migration 20261223050000).
 */
export async function closeNotice(slug: string, noticeId: string): Promise<CloseNoticeResult> {
  if (!isUuid(noticeId)) return { ok: false, error: CLOSE_WORDS.errors.notYours };
  const gate = await staffForAction(slug);
  if (!gate.ok) {
    return { ok: false, error: gate.refusal === "sign_in" ? words.signIn : gate.refusal === "not_staff" ? words.notStaff : words.tryAgain };
  }
  const { error } = await gate.actor.supabase.rpc("close_notice", { p_notice_id: noticeId });
  if (error) {
    const refusal = (error.hint && CLOSE_REFUSALS[error.hint]) || (error.code === "42501" ? CLOSE_WORDS.errors.notYours : null);
    if (refusal) return { ok: false, error: refusal };
    console.error("[notices] close_notice failed:", error);
    return { ok: false, error: CLOSE_WORDS.errors.couldnt };
  }
  revalidatePath("/[school]", "layout");
  return { ok: true };
}

export type NoticeStepResult = { ok: true } | { ok: false; error: string };

/**
 * Done on a notice that reached the signed-in member of staff: it leaves
 * their "Waiting for you" and their bell, and counts in the sender's report.
 * Pressing it again, or on a notice withdrawn meanwhile, changes nothing and
 * is no error.
 */
export async function markNoticeDone(slug: string, noticeId: string): Promise<NoticeStepResult> {
  if (!isUuid(noticeId)) return { ok: false, error: words.couldntMark };
  const gate = await staffForAction(slug);
  if (!gate.ok) {
    return { ok: false, error: gate.refusal === "sign_in" ? words.signInMark : gate.refusal === "not_staff" ? words.notStaffHere : words.tryAgain };
  }
  const { error } = await gate.actor.supabase.rpc("mark_notice_done", { p_notice_id: noticeId });
  if (error) {
    console.error("[notices] mark_notice_done failed:", error);
    return { ok: false, error: words.couldntMark };
  }
  revalidatePath("/[school]", "layout");
  return { ok: true };
}

/**
 * Hides or shows "What's happening in school" on the person's own home page
 * at this school (person_state.hides_school_news): nobody else's changes, and
 * nothing in their own two lists, which nobody can hide.
 */
export async function showSchoolNews(slug: string, show: boolean): Promise<NoticeStepResult> {
  const gate = await staffForAction(slug);
  if (!gate.ok) {
    return { ok: false, error: gate.refusal === "sign_in" ? words.signInMark : gate.refusal === "not_staff" ? words.notStaffHere : words.tryAgain };
  }
  const { supabase, schoolId } = gate.actor;
  // The person is the row's owner by default (user_id = auth.uid()); the row
  // usually exists already, since every page records the visit in it.
  const { error } = await supabase
    .from("person_state")
    .upsert({ school_id: schoolId, hides_school_news: !show }, { onConflict: "user_id,school_id" });
  if (error) {
    console.error("[notices] hiding What's happening failed:", error);
    return { ok: false, error: words.tryAgain };
  }
  revalidatePath("/[school]", "layout");
  return { ok: true };
}
