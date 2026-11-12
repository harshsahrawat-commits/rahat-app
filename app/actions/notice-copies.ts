"use server";

/**
 * Submitting one's copy of the template a notice to staff carries (the
 * signing tail's S5; lib/documents/notice-templates.ts): Rahat's server
 * prints the person's copy as a PDF, exactly as Download makes one from its
 * newest saved version, keeps it in a folder only the server writes
 * (fileServerPdf(), recorded with the person as its giver), and gives it in
 * answer to the notice as the person (give_notice_file(), migration
 * 20261111060000). That marks the notice done for them; giving it again
 * keeps both and the newest counts.
 *
 * The copy is read through the person's own client: their notice_copies row
 * names it, and they own it. The school comes from the address (#34).
 */

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { readDocumentLook } from "@/lib/documents/look-read";
import { fileServerPdf } from "@/lib/documents/issuing";
import { submissionPath } from "@/lib/documents/notice-templates";
import { printablePage } from "@/lib/documents/print/page";
import { printPdf } from "@/lib/documents/print/pdf";
import { readDocument } from "@/lib/documents/reads";
import { MY_COPY_WORDS as words } from "@/lib/documents/words";
import { isUuid } from "@/lib/school/sessions";
import { staffForAction } from "@/lib/school/staff-actor";
import { noticesCopy } from "@/lib/notices/compose";
import { DEFAULT_TERMS } from "@/lib/terms";

const gateWords = noticesCopy(DEFAULT_TERMS).errors;

export type SubmitCopyResult = { ok: true } | { ok: false; error: string };

/** Submits the signed-in member of staff's copy of the notice's template as a PDF. */
export async function submitNoticeCopy(slug: string, noticeId: string): Promise<SubmitCopyResult> {
  if (!isUuid(noticeId)) return { ok: false, error: words.errors.gone };
  const gate = await staffForAction(slug);
  if (!gate.ok) {
    return { ok: false, error: gate.refusal === "sign_in" ? gateWords.signInMark : gate.refusal === "not_staff" ? gateWords.notStaffHere : gateWords.tryAgain };
  }
  const { supabase, schoolId } = gate.actor;
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: gateWords.signInMark };
  const id = noticeId.toLowerCase();

  // The person's own copy (notice_copies: their row only), then the copy itself, which they own.
  const copy = await supabase.from("notice_copies").select("document_id").eq("notice_id", id).eq("school_id", schoolId).maybeSingle();
  if (copy.error) {
    console.error("[notices/copy] reading the copy failed:", copy.error);
    return { ok: false, error: words.errors.failed };
  }
  if (!copy.data) return { ok: false, error: words.errors.notYours };

  let fileId: string;
  try {
    const [view, look] = await Promise.all([
      readDocument(supabase, { schoolId, documentId: copy.data.document_id, userId: user.id }),
      readDocumentLook(supabase, schoolId),
    ]);
    if (!view || view.kind !== "document") return { ok: false, error: words.errors.gone };
    if (view.deletedAt) return { ok: false, error: words.errors.deleted };
    const bytes = await printPdf(await printablePage({ title: view.title, body: view.body, font: look.font, letterhead: look.letterhead }));
    fileId = await fileServerPdf({
      schoolId,
      userId: user.id,
      path: submissionPath(schoolId, id, randomUUID()),
      bytes,
      // Named with the person, so the sender's downloads tell each colleague's apart.
      name: `${gate.actor.fullName ? `${gate.actor.fullName} - ` : ""}${view.title}.pdf`,
    });
  } catch (error) {
    console.error("[notices/copy] making the PDF failed:", error);
    return { ok: false, error: words.errors.failed };
  }

  const given = await supabase.rpc("give_notice_file", { p_notice: id, p_student: null as unknown as string, p_file: fileId });
  if (given.error) {
    // Withdrawn since, or no longer one it reached: the file stays kept, unreferenced.
    if (given.error.hint === "notice_file") return { ok: false, error: given.error.code === "42501" ? words.errors.notYours : words.errors.gone };
    console.error("[notices/copy] give_notice_file failed:", given.error);
    return { ok: false, error: words.errors.failed };
  }
  revalidatePath("/[school]", "layout");
  return { ok: true };
}
