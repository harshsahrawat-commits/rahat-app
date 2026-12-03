"use server";

/**
 * Signing an issued document, for staff (the signing tail's S2;
 * docs/documents.md, section 4, "Signing"): the issuer sends a
 * Workspace document for signing instead of issuing it at once; each signer
 * asks for an emailed code and signs in turn; the issuer taps to complete,
 * where their own signature doesn't, or withdraws.
 *
 * The database decides who may do each (send_for_signing(),
 * signing_code_make(), record_signature(), tap_to_complete(),
 * withdraw_signing()); the checks here come first only so a refusal arrives in
 * plain words (lib/documents/words.ts, SIGNING_WORDS). The work itself is
 * lib/documents/issuing.ts (sending) and lib/documents/signing/signing.ts.
 *
 * A photo of the person's handwritten signature is kept here too, from My
 * details: a one-time link into their own upload folder, then the stored
 * bytes are fingerprinted on the server and kept (save_signature_image()).
 *
 * The school comes from the address (#34).
 */

import { createHash, randomUUID } from "node:crypto";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { todayInIndia } from "@/lib/attendance/register";
import { getClientIp } from "@/lib/client-ip";
import { issueDocument, type SigningCompletes } from "@/lib/documents/issuing";
import { recordUpload } from "@/lib/documents/operations";
import { uploadPath, WORKSPACE_BUCKET } from "@/lib/documents/rules";
import { isSignaturePhotoType, SIGNATURE_PHOTO_MAX_BYTES, signaturePhotoProblem } from "@/lib/documents/signing/photo";
import { requestSigningCode, signDocument, tapToComplete, withdrawSigning } from "@/lib/documents/signing/signing";
import {
  DOCUMENTS_WORDS,
  ISSUE_WORDS,
  SIGNATURE_PHOTO_WORDS,
  SIGNER_ROLE_MAX,
  SIGNERS_MAX,
  SIGNING_WORDS,
} from "@/lib/documents/words";
import { emailLetterNote } from "@/lib/leaving/after-days";
import { createAdminClient } from "@/lib/supabase/admin";
import { isUuid } from "@/lib/school/sessions";
import { staffForAction } from "@/lib/school/staff-actor";

type Failure = { ok: false; error: string };

const words = DOCUMENTS_WORDS;

async function signedIn(slug: string) {
  const result = await staffForAction(slug);
  if (!result.ok) {
    return {
      ok: false as const,
      error: result.refusal === "sign_in" ? words.signIn : result.refusal === "not_staff" ? words.refusals.not_staff : words.refusals.try_again,
    };
  }
  const {
    data: { user },
  } = await result.actor.supabase.auth.getUser();
  if (!user) return { ok: false as const, error: words.signIn };
  return { ok: true as const, actor: result.actor, user };
}

/** The pages that show a signing: the signer's page, the home's waiting list, and the document's page. */
function refresh(slug: string, o: { signingId?: string; documentId?: string; studentId?: string | null }) {
  revalidatePath(`/${slug}`);
  if (o.signingId) revalidatePath(`/${slug}/signing/${o.signingId}`);
  if (o.documentId) revalidatePath(`/${slug}/workspace/${o.documentId}`);
  if (o.studentId) revalidatePath(`/${slug}/students/${o.studentId}`);
}

/** The signers as the issuer chose them, first signer first; null when the list can't be one. */
function cleanSigners(raw: unknown): { userId: string; role: string }[] | null {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > SIGNERS_MAX) return null;
  const signers: { userId: string; role: string }[] = [];
  for (const s of raw) {
    const userId = typeof s?.userId === "string" ? s.userId.toLowerCase() : "";
    const role = typeof s?.role === "string" ? s.role.trim() : "";
    if (!isUuid(userId) || !role || role.length > SIGNER_ROLE_MAX) return null;
    signers.push({ userId, role });
  }
  return signers;
}

/**
 * Send for signing, from a Workspace document's page: numbered, dated,
 * headed and printed once as Issue does, then signed in the order given; the
 * family sees it only when it completes.
 */
export async function sendDocumentForSigning(
  slug: string,
  input: {
    documentId: string;
    kind: string;
    studentId?: string | null;
    title: string;
    showFamily: boolean;
    replaces?: string | null;
    signers: { userId: string; role: string }[];
    completes: SigningCompletes;
  },
): Promise<{ ok: true; signingId: string; number: string } | Failure> {
  if (!isUuid(input?.documentId)) return { ok: false, error: ISSUE_WORDS.errors.gone };
  const studentId = input.studentId ? String(input.studentId).toLowerCase() : null;
  if (studentId !== null && !isUuid(studentId)) return { ok: false, error: ISSUE_WORDS.errors.child };
  const replaces = input.replaces ? String(input.replaces).toLowerCase() : null;
  if (replaces !== null && !isUuid(replaces)) return { ok: false, error: ISSUE_WORDS.errors.gone };
  const signers = cleanSigners(input.signers);
  if (!signers || (input.completes !== "issuer_signs" && input.completes !== "issuer_taps")) {
    return { ok: false, error: SIGNING_WORDS.errors.signers };
  }
  const g = await signedIn(slug);
  if (!g.ok) return g;
  if (input.completes === "issuer_signs" && signers[signers.length - 1]!.userId !== g.user.id) {
    return { ok: false, error: SIGNING_WORDS.errors.signers };
  }
  const documentId = input.documentId.toLowerCase();
  const done = await issueDocument(
    g.actor.supabase,
    {
      schoolId: g.actor.schoolId,
      userId: g.user.id,
      documentId,
      kind: input.kind,
      studentId,
      title: input.title,
      showFamily: input.showFamily === true,
      replaces,
      signing: { signers, completes: input.completes },
    },
    words.refusals.try_again,
  );
  if (!done.ok) return done;
  if (!done.signingId) return { ok: false, error: words.refusals.try_again };
  refresh(slug, { signingId: done.signingId, documentId, studentId: done.studentId });
  return { ok: true, signingId: done.signingId, number: done.number };
}

/** A fresh code emailed to the signer whose turn it is. */
export async function requestCodeToSign(slug: string, input: { signingId: string }): Promise<{ ok: true } | Failure> {
  if (!isUuid(input?.signingId)) return { ok: false, error: SIGNING_WORDS.errors.notOpen };
  const g = await signedIn(slug);
  if (!g.ok) return g;
  return requestSigningCode(
    g.actor.supabase,
    { signingId: input.signingId.toLowerCase(), userId: g.user.id, email: g.user.email ?? null },
    words.refusals.try_again,
  );
}

/** The signer's signature: their typed name and the emailed code, with their photo placed when they choose. */
export async function signWithCode(
  slug: string,
  input: { signingId: string; code: string; typedName: string; useImage: boolean },
): Promise<{ ok: true; completed: boolean; warning: string | null; emailNote?: string } | Failure> {
  if (!isUuid(input?.signingId)) return { ok: false, error: SIGNING_WORDS.errors.notOpen };
  const g = await signedIn(slug);
  if (!g.ok) return g;
  const h = await headers();
  const ip = getClientIp({ headers: h });
  const signingId = input.signingId.toLowerCase();
  const done = await signDocument(
    g.actor.supabase,
    {
      signingId,
      userId: g.user.id,
      code: input.code,
      typedName: input.typedName,
      useImage: input.useImage === true,
      ip: ip === "unknown" ? null : ip,
      device: h.get("user-agent"),
    },
    words.refusals.try_again,
  );
  if (!done.ok) return done;
  refresh(slug, { signingId });
  // The issuer's own last signature completed it: a relieving letter whose person's days are over goes by email (L13).
  const emailNote = done.completed ? await emailLetterNote(g.actor.supabase, { schoolId: g.actor.schoolId, signingId, today: todayInIndia() }) : null;
  return emailNote ? { ...done, emailNote } : done;
}

/** The issuer's tap once everyone has signed; again after a failed end, it tries the end again. */
export async function completeSigningByTap(slug: string, input: { signingId: string }): Promise<{ ok: true; emailNote?: string } | Failure> {
  if (!isUuid(input?.signingId)) return { ok: false, error: SIGNING_WORDS.errors.notOpen };
  const g = await signedIn(slug);
  if (!g.ok) return g;
  const signingId = input.signingId.toLowerCase();
  const done = await tapToComplete(g.actor.supabase, { signingId, userId: g.user.id }, words.refusals.try_again);
  if (!done.ok) return done;
  refresh(slug, { signingId });
  // Issued now: a relieving letter whose person's days in Rahat are over goes to them by email (L13).
  const emailNote = await emailLetterNote(g.actor.supabase, { schoolId: g.actor.schoolId, signingId, today: todayInIndia() });
  return emailNote ? { ok: true, emailNote } : { ok: true };
}

/** The issuer withdraws a signing that has not completed. */
export async function withdrawDocumentSigning(slug: string, input: { signingId: string }): Promise<{ ok: true } | Failure> {
  if (!isUuid(input?.signingId)) return { ok: false, error: SIGNING_WORDS.errors.notOpen };
  const g = await signedIn(slug);
  if (!g.ok) return g;
  const signingId = input.signingId.toLowerCase();
  const done = await withdrawSigning(g.actor.supabase, signingId, words.refusals.try_again);
  if (done.ok) refresh(slug, { signingId });
  return done;
}

const photoWords = SIGNATURE_PHOTO_WORDS;

/** Whether the bytes begin as a PNG or a JPEG file does, whatever the browser called them. */
function looksLikePhoto(bytes: Uint8Array, type: "image/png" | "image/jpeg"): boolean {
  if (type === "image/png") return [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((b, i) => bytes[i] === b);
  return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}

/**
 * A one-time link to upload a photo of the person's handwritten signature
 * into their own folder of workspace-files, made with the secret key once
 * they are found to be current staff here. The browser sends the photo with
 * it (uploadToSignedUrl), then calls saveSignaturePhoto.
 */
export async function signaturePhotoLink(
  slug: string,
  input: { type: string; size: number },
): Promise<{ ok: true; fileId: string; path: string; token: string } | Failure> {
  const problem = signaturePhotoProblem(input?.type, input?.size);
  if (problem) return { ok: false, error: photoWords.errors[problem] };
  const g = await signedIn(slug);
  if (!g.ok) return g;
  try {
    const fileId = randomUUID();
    const path = uploadPath(g.actor.schoolId, g.user.id, fileId, input.type as "image/png" | "image/jpeg");
    const signed = await createAdminClient().storage.from(WORKSPACE_BUCKET).createSignedUploadUrl(path);
    if (signed.error || !signed.data) throw signed.error ?? new Error("no upload link");
    return { ok: true, fileId, path, token: signed.data.token };
  } catch (error) {
    console.error("[signing] couldn't make a signature photo link:", error);
    return { ok: false, error: photoWords.errors.failed };
  }
}

/**
 * Keeps the photo that arrived as the person's signature at this school:
 * Rahat's server reads the stored bytes, checks they are a PNG or JPEG of up
 * to 5 MB and fingerprints them, so neither is the browser's word; the
 * database records the file in their own folder (record_upload()) and keeps
 * it as their signature, the newest placed from then on.
 */
export async function saveSignaturePhoto(slug: string, input: { fileId: string; type: string }): Promise<{ ok: true } | Failure> {
  if (!isUuid(input?.fileId) || !isSignaturePhotoType(input?.type)) return { ok: false, error: photoWords.errors.failed };
  const g = await signedIn(slug);
  if (!g.ok) return g;
  const fileId = input.fileId.toLowerCase();
  const type = input.type;
  let bytes: Uint8Array;
  try {
    const got = await createAdminClient().storage.from(WORKSPACE_BUCKET).download(uploadPath(g.actor.schoolId, g.user.id, fileId, type));
    if (got.error || !got.data) throw got.error ?? new Error("nothing there");
    bytes = new Uint8Array(await got.data.arrayBuffer());
  } catch (error) {
    console.error("[signing] the signature photo did not arrive:", error);
    return { ok: false, error: photoWords.errors.failed };
  }
  if (bytes.length > SIGNATURE_PHOTO_MAX_BYTES) return { ok: false, error: photoWords.errors.size };
  if (!looksLikePhoto(bytes, type)) return { ok: false, error: photoWords.errors.notAPhoto };
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const recorded = await recordUpload(g.actor.supabase, {
    schoolId: g.actor.schoolId,
    fileId,
    originalName: type === "image/png" ? "signature.png" : "signature.jpg",
    sha256,
  });
  if (!recorded.ok) return { ok: false, error: photoWords.errors.failed };
  const kept = await g.actor.supabase.rpc("save_signature_image", { p_school_id: g.actor.schoolId, p_file_id: fileId });
  if (kept.error) {
    console.error("[signing] keeping the signature photo failed:", kept.error);
    return { ok: false, error: kept.error.hint === "signing_image" ? photoWords.errors.notAPhoto : photoWords.errors.failed };
  }
  revalidatePath(`/${slug}/me`);
  return { ok: true };
}
