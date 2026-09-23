import { createClient } from "@/lib/supabase/server";
import { actorForAction } from "@/lib/supabase/access";
import { recordEvent } from "@/lib/events";
import { DOCUMENTS_BUCKET } from "@/lib/ingestion/documents";
import { runDocumentAiOcr, OcrUnavailableError } from "@/lib/ingestion/ocr/document-ai";
import { heicToJpeg } from "@/lib/ingestion/transcode";
import type { OcrPayload } from "@/lib/ingestion/ocr";
import type { Json } from "@/lib/supabase/database.types";

export type ExtractResult =
  | { ok: true; alreadyDone?: boolean }
  | {
      ok: false;
      reason: "not-wired-up" | "ocr-failed" | "unsupported-for-ocr" | "not-found";
    }
  | { ok: false; error: string };

/**
 * OCR a captured document into `full_text` (searchable) + `extraction.ocr`
 * (per-word boxes), advancing `pending → extracted`.
 *
 * The hard invariant: the blob and the `pending` row already exist (capture
 * guarantees it), so EVERY failure path here simply leaves the row at `pending`
 * — re-runnable, nothing lost. The status only ever advances FROM `pending`
 * (a conditional update), so a concurrent run can't double-write or double-event.
 */
export async function extractDocument(documentId: string): Promise<ExtractResult> {
  const actor = await actorForAction({ signInAgain: "Please sign in again." });
  if (!actor.ok) return actor;

  const supabase = await createClient();

  const { data: doc } = await supabase
    .from("documents")
    .select("id, storage_path, mime, extraction_status")
    .eq("id", documentId)
    .eq("school_id", actor.schoolId)
    .maybeSingle();

  if (!doc) return { ok: false, reason: "not-found" };
  if (doc.extraction_status !== "pending") {
    return { ok: true, alreadyDone: true }; // already done / not eligible
  }
  if (!doc.mime) {
    return { ok: false, reason: "unsupported-for-ocr" };
  }

  // Pull the blob back from Storage (RLS server client, scoped to our school's
  // folder) to send to Document AI. This is backend work — the teacher's upload
  // already finished; nothing here is on the capture path.
  const { data: blob, error: dlError } = await supabase.storage
    .from(DOCUMENTS_BUCKET)
    .download(doc.storage_path);
  if (dlError || !blob) return { ok: false, reason: "ocr-failed" };

  // Document OCR can't read HEIC (iPhone's default format) — transcode it to JPEG
  // first so the camera path works. Other allowed types pass through unchanged.
  let ocrBytes: Buffer = Buffer.from(await blob.arrayBuffer());
  let ocrMime = doc.mime;
  if (doc.mime === "image/heic") {
    try {
      ocrBytes = await heicToJpeg(ocrBytes);
      ocrMime = "image/jpeg";
    } catch (e) {
      console.error("[extract] HEIC transcode failed:", e);
      return { ok: false, reason: "ocr-failed" };
    }
  }
  const base64 = ocrBytes.toString("base64");

  let fullText: string;
  let payload: OcrPayload;
  try {
    const ocr = await runDocumentAiOcr(base64, ocrMime);
    fullText = ocr.fullText;
    payload = ocr.payload;
  } catch (e) {
    if (e instanceof OcrUnavailableError) {
      console.warn("[extract] Document OCR not configured; leaving document pending.");
      return { ok: false, reason: "not-wired-up" };
    }
    console.error("[extract] Document OCR failed:", e);
    return { ok: false, reason: "ocr-failed" };
  }

  // Conditional write: only advances FROM 'pending'. Zero rows ⇒ a concurrent
  // run already advanced it — a calm success, not an error, and no second event.
  const { data: updated, error: upError } = await supabase
    .from("documents")
    .update({
      full_text: fullText,
      extraction: { ocr: payload } as unknown as Json,
      extraction_status: "extracted",
    })
    .eq("id", documentId)
    .eq("school_id", actor.schoolId)
    .eq("extraction_status", "pending")
    .select("id");

  if (upError) return { ok: false, reason: "ocr-failed" };
  if (!updated || updated.length === 0) {
    return { ok: true, alreadyDone: true };
  }

  await recordEvent(supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "document",
    entityId: documentId,
    action: "document.extracted",
    sourceDocumentId: documentId,
    // Non-PII only — never the text or the word strings.
    payload: {
      engine: payload.engine,
      pages: payload.pages.length,
      word_count: payload.words.length,
    },
  });

  return { ok: true };
}
