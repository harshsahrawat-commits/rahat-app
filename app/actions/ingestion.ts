"use server";

import { createClient } from "@/lib/supabase/server";
import { actorForAction } from "@/lib/supabase/access";
import { recordEvent } from "@/lib/events";
import {
  DOCUMENTS_BUCKET,
  MAX_DOCUMENT_BYTES,
  isAllowedMime,
} from "@/lib/ingestion/documents";
import { extForMime, storagePathFor } from "@/lib/ingestion/path";

// A content hash is a 64-char lowercase hex sha-256. We never trust the client's
// claim beyond shape here — the blob is staged evidence, reconciled at extraction.
const HASH_RE = /^[0-9a-f]{64}$/;

// The document id is minted server-side by prepareDocumentUpload
// (crypto.randomUUID) and is a `uuid` column. Shape-check it before it becomes
// a folder name in the storage path, so a caller can't hand us anything else.
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const SIGN_IN_AGAIN = "Please sign in again.";

export type PrepareUploadInput = {
  contentHash: string;
  mime: string;
  byteSize: number;
};

export type PrepareUploadResult =
  | { ok: true; alreadyOnFile: true; documentId: string }
  | {
      ok: true;
      alreadyOnFile: false;
      documentId: string;
      path: string;
      token: string;
    }
  | { ok: false; error: string };

/**
 * Step 1 of capture. Validate the file's claimed fingerprint, dedup it against
 * this school's documents, and — only if it's new — mint a one-time signed URL
 * the browser uploads the bytes to directly.
 *
 * The signed URL is minted under the caller's RLS session against a path whose
 * first folder is THIS school (server-resolved), so the storage wall's
 * `is_member()` insert policy is enforced right here, before any byte moves —
 * and the bytes themselves never touch this server (keeps the app light, and
 * stays under Vercel's request-body cap).
 */
export async function prepareDocumentUpload(
  input: PrepareUploadInput,
): Promise<PrepareUploadResult> {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: SIGN_IN_AGAIN };

  const contentHash = input.contentHash?.trim().toLowerCase() ?? "";
  const mime = input.mime;
  if (!HASH_RE.test(contentHash)) {
    return { ok: false, error: "That file couldn't be read. Try again." };
  }
  if (!isAllowedMime(mime)) {
    return {
      ok: false,
      error: "That file type isn't supported. Use a photo or a PDF.",
    };
  }
  if (!Number.isFinite(input.byteSize) || input.byteSize <= 0) {
    return { ok: false, error: "That file couldn't be read. Try again." };
  }
  if (input.byteSize > MAX_DOCUMENT_BYTES) {
    return { ok: false, error: "That file is too large. Keep it under 15 MB." };
  }

  const actor = await actorForAction({ signInAgain: SIGN_IN_AGAIN });
  if (!actor.ok) return actor;

  // Dedup: do we already hold this exact file for this school? If so, skip the
  // upload entirely — a re-capture costs one tiny round-trip, not megabytes.
  const { data: existing } = await supabase
    .from("documents")
    .select("id")
    .eq("school_id", actor.schoolId)
    .eq("content_hash", contentHash)
    .maybeSingle();

  if (existing) {
    return { ok: true, alreadyOnFile: true, documentId: existing.id };
  }

  const documentId = crypto.randomUUID();
  const path = storagePathFor(actor.schoolId, documentId, extForMime(mime));

  const { data: signed, error } = await supabase.storage
    .from(DOCUMENTS_BUCKET)
    .createSignedUploadUrl(path);

  if (error || !signed) {
    return { ok: false, error: "Couldn't start the upload. Try again." };
  }

  return {
    ok: true,
    alreadyOnFile: false,
    documentId,
    path,
    token: signed.token,
  };
}

export type FinalizeInput = {
  documentId: string;
  contentHash: string;
  mime: string;
  byteSize: number;
};

export type FinalizeResult =
  | { ok: true; documentId: string; alreadyOnFile: boolean }
  | { ok: false; error: string };

/**
 * Step 2 of capture. Record the tiny `documents` pointer row for the just-
 * uploaded blob — the only thing the database ever stores; the bytes stay in
 * Storage.
 *
 * Idempotent by design: a re-capture race the pre-check missed lands on the
 * `UNIQUE(school_id, content_hash)` constraint, which we treat as a calm
 * "already on file", never an error. Capture stops at `extraction_status`'s
 * default `'pending'` — the file is staged evidence, never auto-advanced or
 * auto-committed. The storage path is re-derived server-side, not trusted from
 * the client.
 */
export async function finalizeDocument(
  input: FinalizeInput,
): Promise<FinalizeResult> {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: SIGN_IN_AGAIN };

  const contentHash = input.contentHash?.trim().toLowerCase() ?? "";
  const mime = input.mime;
  if (!HASH_RE.test(contentHash) || !isAllowedMime(mime)) {
    return { ok: false, error: "That file couldn't be saved. Try again." };
  }
  // Prepare validated these too, but finalize is a server action a caller can
  // reach directly — so it re-checks rather than trusting that prepare ran.
  // Unbounded here, `byte_size` is whatever the client claims (negative, absurd)
  // and the id becomes an arbitrary storage folder name.
  if (!UUID_RE.test(input.documentId)) {
    return { ok: false, error: "That file couldn't be saved. Try again." };
  }
  if (
    !Number.isFinite(input.byteSize) ||
    input.byteSize <= 0 ||
    input.byteSize > MAX_DOCUMENT_BYTES
  ) {
    return { ok: false, error: "That file couldn't be saved. Try again." };
  }

  const actor = await actorForAction({ signInAgain: SIGN_IN_AGAIN });
  if (!actor.ok) return actor;

  const storagePath = storagePathFor(
    actor.schoolId,
    input.documentId,
    extForMime(mime),
  );

  // The path is derived from the mime passed HERE, but the blob was uploaded to
  // the path derived from the mime passed to prepare. If the two disagree, the
  // extension differs and this row would point at a blob that doesn't exist:
  // extraction can never read it, so it sits at 'pending' forever AND — because
  // dedup is keyed on the content hash — it shadows every later re-capture of
  // the same file, which returns "already on file" and hands back the dead row.
  // So Storage, not the client, is the authority on where the bytes actually
  // landed: only record the pointer if the object is really there.
  //
  // This closes the third sub-fix of spec-phaseF1 (the "or validate they match"
  // half): the probe must VALIDATE the match, not merely fail to disprove it.
  // No `documents` row exists before finalize — the row lands here — so Storage
  // is the only authority available, and a listing that errors or comes back in
  // an unexpected shape verifies nothing. Unverifiable therefore means refused:
  // the retry costs one tap, while the dead row it would otherwise mint is
  // permanent and shadows every future re-capture of the same file through the
  // `(school_id, content_hash)` dedup.
  try {
    const folder = `${actor.schoolId}/${input.documentId}`;
    const filename = `original.${extForMime(mime)}`;
    const { data: objects, error: listError } = await supabase.storage
      .from(DOCUMENTS_BUCKET)
      .list(folder, { search: filename, limit: 100 });
    if (listError || !Array.isArray(objects)) {
      return { ok: false, error: "Couldn't verify the upload. Try again." };
    }
    if (!objects.some((o) => o?.name === filename)) {
      return { ok: false, error: "That upload didn't finish. Try again." };
    }
  } catch {
    return { ok: false, error: "Couldn't verify the upload. Try again." };
  }

  // ignoreDuplicates → ON CONFLICT DO NOTHING: a concurrent identical capture
  // yields zero rows rather than an error. `extraction_status` is omitted so the
  // DB default 'pending' applies — capture can never auto-advance the state
  // machine.
  const { data: inserted, error } = await supabase
    .from("documents")
    .upsert(
      {
        id: input.documentId,
        school_id: actor.schoolId,
        storage_path: storagePath,
        content_hash: contentHash,
        mime,
        byte_size: input.byteSize,
        uploaded_by: actor.staffId,
      },
      { onConflict: "school_id,content_hash", ignoreDuplicates: true },
    )
    .select("id");

  if (error) {
    return { ok: false, error: "Couldn't save the document. Try again." };
  }

  // Zero rows = it was already on file (the race). Return the existing doc as a
  // calm success and record NO event (no state actually changed).
  if (!inserted || inserted.length === 0) {
    const { data: dup } = await supabase
      .from("documents")
      .select("id")
      .eq("school_id", actor.schoolId)
      .eq("content_hash", contentHash)
      .maybeSingle();
    return {
      ok: true,
      documentId: dup?.id ?? input.documentId,
      alreadyOnFile: true,
    };
  }

  await recordEvent(supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "document",
    entityId: input.documentId,
    action: "document.captured",
    sourceDocumentId: input.documentId,
    // Non-PII only — never the bytes, never a filename that could carry a name.
    payload: { mime, byte_size: input.byteSize, content_hash: contentHash },
  });

  return { ok: true, documentId: input.documentId, alreadyOnFile: false };
}
