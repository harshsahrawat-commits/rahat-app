"use server";

/**
 * A PDF or photo on its way onto a notice to families (the owner, 22 December
 * 2026): a one-time link for the browser to send it with, then Rahat's own
 * check of what arrived (lib/documents/staff-files.ts, shared with homework's
 * worksheets). It reaches nobody until the notice is sent with it
 * (./notices.ts), where the database checks it is the sender's own.
 *
 * Only for someone who may write to some families of the school, by
 * notice_audiences(), as the "Write a notice" form offers it.
 *
 * Beside ./notices.ts rather than in it, because the Rahat bar's notices card
 * imports that file and the storage client here is server-only.
 */

import { familyFileProblem, isFamilyFileType, type FamilyFileType } from "@/lib/documents/signing/family-file-rules";
import { keepStaffFile, staffFileLink } from "@/lib/documents/staff-files";
import { NOTICE_ADDED_FILES_WORDS } from "@/lib/documents/words";
import { isNoticeAudience, reachesParents } from "@/lib/notices/compose";
import { isUuid } from "@/lib/school/sessions";
import { staffForAction, type StaffActor } from "@/lib/school/staff-actor";

const words = NOTICE_ADDED_FILES_WORDS.errors;

/** The person adding a file: staff of the school who may write to some of its families. */
async function writesToFamilies(slug: string): Promise<{ ok: true; actor: StaffActor; userId: string } | { ok: false; error: string }> {
  const gate = await staffForAction(slug);
  if (!gate.ok) return { ok: false, error: gate.refusal === "sign_in" ? words.signIn : gate.refusal === "not_staff" ? words.toFamilies : words.failed };
  const { supabase, schoolId } = gate.actor;
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: words.signIn };
  const { data, error } = await supabase.rpc("notice_audiences", { s: schoolId });
  if (error) {
    console.error("[notices] notice_audiences failed:", error);
    return { ok: false, error: words.failed };
  }
  if (!(data ?? []).some((a) => isNoticeAudience(a.audience) && reachesParents(a.audience))) return { ok: false, error: words.toFamilies };
  return { ok: true, actor: gate.actor, userId: user.id };
}

/** A one-time link that takes one file from the browser to the folder where files come up (staff-files.ts). */
export async function noticeFileLink(
  slug: string,
  input: { type: string; size: number },
): Promise<{ ok: true; fileId: string; path: string; token: string } | { ok: false; error: string }> {
  const problem = familyFileProblem(input?.type, input?.size);
  if (problem) return { ok: false, error: problem === "type" ? words.type : input.size === 0 ? words.empty : words.size };
  const who = await writesToFamilies(slug);
  if (!who.ok) return who;
  const link = await staffFileLink({ schoolId: who.actor.schoolId, userId: who.userId }, input.type as FamilyFileType);
  return link ? { ok: true, ...link } : { ok: false, error: words.failed };
}

/** Checks and records the file that arrived, ready to go with a notice. */
export async function keepNoticeFile(
  slug: string,
  input: { fileId: string; type: string; name: string },
): Promise<{ ok: true; fileId: string; name: string } | { ok: false; error: string }> {
  if (!isUuid(input?.fileId) || !isFamilyFileType(input?.type)) return { ok: false, error: words.failed };
  const who = await writesToFamilies(slug);
  if (!who.ok) return who;
  const kept = await keepStaffFile(
    who.actor.supabase,
    { schoolId: who.actor.schoolId, userId: who.userId },
    { fileId: input.fileId, type: input.type, name: input.name },
  );
  if (kept.ok) return kept;
  return { ok: false, error: kept.why === "size" ? words.size : kept.why === "notThat" ? words.notThat : words.failed };
}
