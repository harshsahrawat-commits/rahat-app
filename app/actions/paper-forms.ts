"use server";

/**
 * A family's form signed on paper (should-have a80; Harsh, 22 December 2026,
 * option a; docs/documents.md, "A form signed on paper"). Beside a family
 * under "Families who haven't done it", whoever follows that family's answer
 * presses "Signed on paper", chooses a photo or scan of the slip signed in
 * ink and the answer ticked on it. The photo goes straight from the browser
 * to the person's own upload folder through a one-time link
 * (paperSlipLink()); Rahat's server then reads the stored bytes, checks they
 * are the JPEG, PNG or PDF they claim to be and of up to 10 MB, fingerprints
 * them, records the file as the person's (record_upload()) and the slip on
 * the notice (record_signed_on_paper(), migration 20261223060000), which
 * decides who may and marks the family done.
 *
 * A slip recorded beside the wrong child is marked a mistake from the
 * child's page (markPaperFormMistake(); the coordinator's choice of 22
 * December 2026, for Harsh to overrule): the database decides who may
 * (whoever recorded it, or the admin) and whether the family waits again.
 */

import { createHash, randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { recordUpload } from "@/lib/documents/operations";
import { WORKSPACE_BUCKET } from "@/lib/documents/rules";
import { FAMILY_FILE_MAX_BYTES, FAMILY_FILE_TYPES, familyFileProblem, isFamilyFileType } from "@/lib/documents/signing/family-file-rules";
import { familyUploadPath, looksLikeFamilyFile } from "@/lib/documents/signing/family-files";
import { isPaperAnswer } from "@/lib/documents/signing/paper-forms";
import { DOCUMENTS_WORDS, PAPER_FORM_WORDS as w } from "@/lib/documents/words";
import { createAdminClient } from "@/lib/supabase/admin";
import { isUuid } from "@/lib/school/sessions";
import { staffForAction } from "@/lib/school/staff-actor";

type Failure = { ok: false; error: string };

async function signedIn(slug: string) {
  const result = await staffForAction(slug);
  if (!result.ok) {
    return {
      ok: false as const,
      error:
        result.refusal === "sign_in"
          ? DOCUMENTS_WORDS.signIn
          : result.refusal === "not_staff"
            ? DOCUMENTS_WORDS.refusals.not_staff
            : DOCUMENTS_WORDS.refusals.try_again,
    };
  }
  // The person again, from the sign-in itself, before anything is made.
  const {
    data: { user },
  } = await result.actor.supabase.auth.getUser();
  if (!user) return { ok: false as const, error: DOCUMENTS_WORDS.signIn };
  return { ok: true as const, actor: result.actor, user };
}

/** A one-time link to put the slip's photo or scan in the person's own upload folder. */
export async function paperSlipLink(
  slug: string,
  input: { type: string; size: number },
): Promise<{ ok: true; fileId: string; path: string; token: string } | Failure> {
  const problem = familyFileProblem(input?.type, input?.size);
  if (problem) return { ok: false, error: w.errors[problem] };
  const g = await signedIn(slug);
  if (!g.ok) return g;
  try {
    const fileId = randomUUID();
    const path = familyUploadPath(g.actor.schoolId, g.user.id, fileId, input.type as keyof typeof FAMILY_FILE_TYPES);
    const signed = await createAdminClient().storage.from(WORKSPACE_BUCKET).createSignedUploadUrl(path);
    if (signed.error || !signed.data) throw signed.error ?? new Error("no upload link");
    return { ok: true, fileId, path, token: signed.data.token };
  } catch (error) {
    console.error("[paper-forms] couldn't make an upload link:", error);
    return { ok: false, error: w.errors.failed };
  }
}

/** What the database's refusals mean to the person recording the slip. */
const REFUSALS: Record<string, string> = {
  paper_not_yours: w.errors.notYours,
  paper_no_form: w.errors.noForm,
  paper_signed_on_rahat: w.errors.signedOnRahat,
  paper_file: w.errors.notThat,
  paper_answer: w.errors.noAnswer,
  notice_closed: w.errors.closed,
};

/**
 * Records the slip that arrived: the bytes checked and fingerprinted by
 * Rahat's server, the file recorded as the person's, then the slip on the
 * notice with its answer.
 */
export async function recordPaperForm(
  slug: string,
  input: { noticeId: string; studentId: string; fileId: string; type: string; answer: string },
): Promise<{ ok: true } | Failure> {
  if (!isUuid(input?.noticeId) || !isUuid(input?.studentId) || !isUuid(input?.fileId) || !isFamilyFileType(input?.type)) {
    return { ok: false, error: w.errors.failed };
  }
  if (!isPaperAnswer(input.answer)) return { ok: false, error: w.errors.noAnswer };
  const g = await signedIn(slug);
  if (!g.ok) return g;
  const fileId = input.fileId.toLowerCase();
  const type = input.type;
  let bytes: Uint8Array;
  try {
    const got = await createAdminClient().storage.from(WORKSPACE_BUCKET).download(familyUploadPath(g.actor.schoolId, g.user.id, fileId, type));
    if (got.error || !got.data) throw got.error ?? new Error("nothing there");
    bytes = new Uint8Array(await got.data.arrayBuffer());
  } catch (error) {
    console.error("[paper-forms] the slip did not arrive:", error);
    return { ok: false, error: w.errors.failed };
  }
  if (bytes.length > FAMILY_FILE_MAX_BYTES) return { ok: false, error: w.errors.size };
  if (!looksLikeFamilyFile(bytes, type)) return { ok: false, error: w.errors.notThat };
  const recorded = await recordUpload(g.actor.supabase, {
    schoolId: g.actor.schoolId,
    fileId,
    originalName: `signed-on-paper.${FAMILY_FILE_TYPES[type]}`,
    sha256: createHash("sha256").update(bytes).digest("hex"),
  });
  if (!recorded.ok) return { ok: false, error: w.errors.failed };
  const kept = await g.actor.supabase.rpc("record_signed_on_paper", {
    p_notice: input.noticeId.toLowerCase(),
    p_student: input.studentId.toLowerCase(),
    p_file: fileId,
    p_answer: input.answer,
  });
  if (kept.error) {
    const said = REFUSALS[kept.error.hint ?? ""];
    if (!said) console.error("[paper-forms] recording the slip failed:", kept.error);
    return { ok: false, error: said ?? w.errors.failed };
  }
  // The notice's page, "Your Class" and the child's page show it.
  revalidatePath(`/${slug}/notices/${input.noticeId.toLowerCase()}`);
  revalidatePath(`/${slug}/your-class`);
  revalidatePath(`/${slug}/students/${input.studentId.toLowerCase()}`);
  return { ok: true };
}

/** What the database's refusals of a mistake mark mean to the person. */
const MISTAKE_REFUSALS: Record<string, string> = {
  paper_not_yours: w.errors.mistakeNotYours,
  paper_mistake_marked: w.errors.mistakeAlready,
};

/**
 * Marks a slip recorded beside the wrong child a mistake
 * (mark_paper_form_mistake()): the record stays, and the family waits again
 * unless another answer of theirs stands.
 */
export async function markPaperFormMistake(slug: string, input: { paperId: string; studentId: string }): Promise<{ ok: true } | Failure> {
  if (!isUuid(input?.paperId) || !isUuid(input?.studentId)) return { ok: false, error: w.errors.mistakeFailed };
  const g = await signedIn(slug);
  if (!g.ok) return g;
  const marked = await g.actor.supabase.rpc("mark_paper_form_mistake", { p_paper: input.paperId.toLowerCase() });
  if (marked.error) {
    const said = MISTAKE_REFUSALS[marked.error.hint ?? ""];
    if (!said) console.error("[paper-forms] marking the slip a mistake failed:", marked.error);
    return { ok: false, error: said ?? w.errors.mistakeFailed };
  }
  // The child's page, every notice's page and "Your Class" show the family again.
  revalidatePath(`/${slug}/students/${input.studentId.toLowerCase()}`);
  revalidatePath(`/${slug}/notices`, "layout");
  revalidatePath(`/${slug}/your-class`);
  return { ok: true };
}
