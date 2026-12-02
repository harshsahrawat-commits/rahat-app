"use server";

/**
 * What a member of staff does on "Your time at the school" in the days after
 * their last day (the leaving plan, Part 9 and check 8; migration
 * 20261202230000): write to the office, write again on one of those
 * questions, and open one of their own files. Each asks leaverForAction()
 * afresh, and the database holds every rule: send_question_after_leaving()
 * writes only to the office and only in their days, reply_to_request() only
 * on their own question, and the files rule (file_readable()) only to their
 * own files. Nothing here reads anything else of the school.
 */

import { revalidatePath } from "next/cache";
import { YOUR_TIME_WORDS as words } from "@/lib/leaving/your-time-words";
import { isId, REQUEST_LIMITS } from "@/lib/requests/compose";
import { FILE_LINK_SECONDS, WORKSPACE_BUCKET } from "@/lib/documents/rules";
import { leaverForAction, type LeaverActor } from "@/lib/school/leaver-actor";
import { createAdminClient } from "@/lib/supabase/admin";

export type YourTimeResult<T = undefined> = { ok: true; value: T } | { ok: false; error: string; field?: "title" | "body" };

async function gate(slug: string): Promise<{ ok: true; actor: LeaverActor } | { ok: false; error: string }> {
  try {
    const actor = await leaverForAction(slug);
    return actor ? { ok: true, actor } : { ok: false, error: words.errors.over };
  } catch (e) {
    console.error("[your-time] couldn't read the leaver's days:", e instanceof Error ? e.message : "unknown error");
    return { ok: false, error: words.errors.tryAgain };
  }
}

/** A message's words, trimmed, or the refusal for them in the page's words. */
function checkMessage(value: unknown): { ok: true; body: string } | { ok: false; error: string; field: "body" } {
  const body = typeof value === "string" ? value.trim() : "";
  if (!body) return { ok: false, error: words.errors.body, field: "body" };
  if (body.length > REQUEST_LIMITS.body) return { ok: false, error: words.errors.bodyLong, field: "body" };
  return { ok: true, body };
}

/** The database's refusal in the page's words. */
function refused(hint: string | undefined): string {
  switch (hint) {
    case "request_not_leaver":
    case "request_not_yours":
      return words.errors.over;
    case "request_nobody":
      return words.errors.nobody;
    case "request_body":
      return words.errors.bodyLong;
    case "request_title":
      return words.errors.titleLong;
    case "request_closed":
      return words.errors.closed;
    default:
      return words.errors.tryAgain;
  }
}

/** A question to the office, from the form's key (so pressing Send twice sends it once). */
export async function askOfficeAfterLeaving(
  slug: string,
  input: { requestKey: string; title: string; body: string },
): Promise<YourTimeResult<{ requestId: string; recipientName: string }>> {
  const title = typeof input?.title === "string" ? input.title.trim() : "";
  if (!title) return { ok: false, error: words.errors.title, field: "title" };
  if (title.length > REQUEST_LIMITS.title) return { ok: false, error: words.errors.titleLong, field: "title" };
  const body = checkMessage(input?.body);
  if (!body.ok) return body;
  if (!isId(input?.requestKey)) return { ok: false, error: words.errors.tryAgain };

  const g = await gate(slug);
  if (!g.ok) return g;
  const { data, error } = await g.actor.supabase.rpc("send_question_after_leaving", {
    p_school_id: g.actor.schoolId,
    p_request_key: input.requestKey,
    p_title: title,
    p_body: body.body,
  });
  if (error) return { ok: false, error: refused(error.hint) };
  const sent = (data ?? [])[0];
  if (!sent) return { ok: false, error: words.errors.tryAgain };
  revalidatePath(`/${slug}/your-time`);
  return { ok: true, value: { requestId: sent.request_id, recipientName: sent.recipient_name } };
}

/** Writes again on one of the leaver's own questions to the office. */
export async function replyAfterLeaving(slug: string, input: { requestId: string; messageKey: string; body: string }): Promise<YourTimeResult> {
  const body = checkMessage(input?.body);
  if (!body.ok) return body;
  if (!isId(input?.requestId) || !isId(input?.messageKey)) return { ok: false, error: words.errors.tryAgain };

  const g = await gate(slug);
  if (!g.ok) return g;
  const { error } = await g.actor.supabase.rpc("reply_to_request", {
    p_request_id: input.requestId,
    p_message_key: input.messageKey,
    p_body: body.body,
    p_drafted: false,
  });
  if (error) return { ok: false, error: refused(error.hint) };
  revalidatePath(`/${slug}/your-time/messages/${input.requestId}`);
  return { ok: true, value: undefined };
}

/**
 * A short link to one of the leaver's own uploaded files, to download. The
 * file is first read through their own client, so the files rule decides
 * (their own uploads and the files of documents they may view); only then
 * does Rahat's server sign the link, as the Workspace does.
 */
export async function leaverFileLink(slug: string, fileId: string): Promise<YourTimeResult<string>> {
  if (!isId(fileId)) return { ok: false, error: words.fileFailed };
  const g = await gate(slug);
  if (!g.ok) return g;
  const file = await g.actor.supabase
    .from("files")
    .select("storage_path, original_name")
    .eq("id", fileId)
    .eq("school_id", g.actor.schoolId)
    .maybeSingle();
  if (file.error || !file.data) return { ok: false, error: words.fileFailed };
  try {
    const signed = await createAdminClient()
      .storage.from(WORKSPACE_BUCKET)
      .createSignedUrl(file.data.storage_path, FILE_LINK_SECONDS, { download: file.data.original_name });
    if (signed.error || !signed.data) throw signed.error ?? new Error("no link");
    return { ok: true, value: signed.data.signedUrl };
  } catch (e) {
    console.error("[your-time] couldn't make a file link:", e instanceof Error ? e.message : "unknown error");
    return { ok: false, error: words.fileFailed };
  }
}
