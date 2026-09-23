import Anthropic, { AnthropicError } from "@anthropic-ai/sdk";
import { createClient } from "@/lib/supabase/server";
import { actorForAction } from "@/lib/supabase/access";
import { recordEvent } from "@/lib/events";
import { DOCUMENTS_BUCKET } from "@/lib/ingestion/documents";
import { heicToJpeg } from "@/lib/ingestion/transcode";
import {
  IDENTITY_FORM_MODEL,
  runIdentityFormModel,
} from "@/lib/ingestion/identity-form";
import {
  assembleFields,
  FIELD_KEYS,
  type FieldsPayload,
  type IdentityDocType,
} from "@/lib/ingestion/fields";
import {
  arbitrateField,
  cropRegion,
  orientImage,
  readCropsBlind,
} from "@/lib/ingestion/region-read";
import { pageRotate, type OcrPayload } from "@/lib/ingestion/ocr";
import type { Json } from "@/lib/supabase/database.types";

export type ExtractFieldsResult =
  | { ok: true; alreadyDone?: boolean; documentType?: IdentityDocType }
  | {
      ok: false;
      reason: "not-wired-up" | "extract-failed" | "rate-limited" | "no-ocr" | "not-found";
    }
  | { ok: false; error: string };

/**
 * Typed extraction — the second half of M3's understanding step. Reads an
 * already-OCR'd identity-bearing form (admission form or ID-card application
 * form) into `documents.extraction.fields` as a grounded DRAFT, advancing
 * `extracted → staged`.
 *
 * Same hard invariant as OCR: the blob and the OCR layer already exist, so every
 * failure path here leaves the row untouched (still `extracted`), re-runnable,
 * nothing lost. Only ever advances FROM `extracted` (a conditional update), so a
 * concurrent run can't double-write or double-event. Nothing commits HERE —
 * the staged draft flows on to resolution and the triage engine (ADR 0012),
 * which auto-commits clean cases and routes every doubt to a person.
 */
export async function extractFields(documentId: string): Promise<ExtractFieldsResult> {
  const actor = await actorForAction({ signInAgain: "Please sign in again." });
  if (!actor.ok) return actor;

  const supabase = await createClient();

  const { data: doc } = await supabase
    .from("documents")
    .select("id, storage_path, mime, extraction_status, full_text, extraction")
    .eq("id", documentId)
    .eq("school_id", actor.schoolId)
    .maybeSingle();

  if (!doc) return { ok: false, reason: "not-found" };

  // State machine: typed extraction runs FROM 'extracted' only.
  //  - 'pending'  → OCR hasn't run yet; nothing to ground against.
  //  - 'staged'/reviewed/committed/rejected → fields already drafted or past this
  //     stage → a calm no-op (a re-extract is a deliberate op, not this path).
  if (doc.extraction_status === "pending") return { ok: false, reason: "no-ocr" };
  if (doc.extraction_status !== "extracted") return { ok: true, alreadyDone: true };

  const ocr = (doc.extraction as unknown as { ocr?: OcrPayload } | null)?.ocr;
  if (!ocr || !Array.isArray(ocr.words) || ocr.words.length === 0) {
    return { ok: false, reason: "no-ocr" };
  }

  // Graceful degradation: our misconfiguration, not a real failure. The doc stays
  // safely at 'extracted', re-runnable once the key is set.
  if (!process.env.ANTHROPIC_API_KEY) {
    console.warn("[extract-fields] ANTHROPIC_API_KEY not set; leaving document extracted.");
    return { ok: false, reason: "not-wired-up" };
  }

  const { data: blob, error: dlError } = await supabase.storage
    .from(DOCUMENTS_BUCKET)
    .download(doc.storage_path);
  if (dlError || !blob) return { ok: false, reason: "extract-failed" };

  // Match the blob to a content block the model can read. HEIC (iPhone default)
  // is transcoded to JPEG, same as the OCR step; PDFs go in as a document block.
  let bytes: Buffer = Buffer.from(await blob.arrayBuffer());
  let isPdf = false;
  let mediaType = "image/jpeg";
  if (doc.mime === "application/pdf") {
    isPdf = true;
    mediaType = "application/pdf";
  } else if (doc.mime === "image/heic") {
    try {
      bytes = await heicToJpeg(bytes);
    } catch (e) {
      console.error("[extract-fields] HEIC transcode failed:", e);
      return { ok: false, reason: "extract-failed" };
    }
  } else if (doc.mime === "image/png") {
    mediaType = "image/png";
  }

  // Token ids the model cites are indices into ocr.words — send id, text, page.
  const tokens = ocr.words.map((w, id) => ({ id, text: w.text, page: w.page }));

  const client = new Anthropic();
  let extraction;
  try {
    extraction = await runIdentityFormModel(client, {
      imageBase64: bytes.toString("base64"),
      imageMediaType: mediaType,
      isPdf,
      tokens,
      fullText: doc.full_text ?? "",
    });
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return { ok: false, reason: "rate-limited" };
    // APIError (upstream) and a bare AnthropicError (structured-output validation
    // failed / no parsed_output) both mean "no usable answer" — retry later.
    if (e instanceof AnthropicError) {
      console.error("[extract-fields] model error:", e.message);
      return { ok: false, reason: "extract-failed" };
    }
    console.error("[extract-fields] unexpected error:", e);
    return { ok: false, reason: "extract-failed" };
  }

  // Derive grounding + region + confidence deterministically from the cited
  // tokens (never the model's self-rating).
  const fields = assembleFields(ocr.words, {
    full_name: extraction.full_name,
    date_of_birth: extraction.date_of_birth,
    admission_no: extraction.admission_no,
    father_name: extraction.father_name,
    mother_name: extraction.mother_name,
    father_mobile: extraction.father_mobile,
    mother_mobile: extraction.mother_mobile,
  });

  // The BLIND crop-read arbiter (images only — a PDF can't be cropped
  // serverless-side). Google-OCR's text can garble handwriting the model read
  // correctly; a token-grounding FAILURE is settled by a second, independent
  // model read of the exact scan region (`region-read.ts`), never by trusting
  // the weaker transcription again. Records the second opinion (agree or not) on
  // each field; on agreement the value flips to grounded via region_read.
  // SOFT by construction: any failure (API/rate-limit/crop/length) is swallowed
  // to a console line and extraction proceeds with the fields exactly as
  // assembled — the same doctrine as the post-commit fidelity check.
  let regionReadCount = 0;
  let regionGroundedCount = 0;
  if (!isPdf) {
    const doubted = FIELD_KEYS.filter(
      (k) => fields[k].value !== null && !fields[k].grounded && fields[k].source_region !== null,
    );
    if (doubted.length > 0) {
      try {
        // Apply each page's own measured rotation so a box normalized in
        // Google's upright space crops the real handwriting even on a sideways
        // photo (Phase D). The doubted fields are grouped by the page their
        // region sits on and the image is oriented ONCE per distinct page, so a
        // multi-page form photographed at mixed angles crops every region from
        // the buffer oriented for its own page. A legacy payload without a
        // rotate resolves to 0 → today's exact behavior.
        const byPage = new Map<number, (typeof doubted)[number][]>();
        for (const key of doubted) {
          const page = fields[key].source_region!.page;
          const group = byPage.get(page);
          if (group) group.push(key);
          else byPage.set(page, [key]);
        }
        const cropped: { key: (typeof doubted)[number]; crop: Buffer }[] = [];
        for (const [page, keys] of byPage) {
          const { oriented, width, height } = await orientImage(bytes, pageRotate(ocr, page));
          for (const key of keys) {
            const crop = await cropRegion(oriented, fields[key].source_region!, width, height);
            if (crop) cropped.push({ key, crop });
          }
        }
        if (cropped.length > 0) {
          const texts = await readCropsBlind(client, cropped.map((c) => c.crop));
          const at = new Date().toISOString();
          regionReadCount = cropped.length;
          for (let i = 0; i < cropped.length; i++) {
            const { key } = cropped[i]!;
            fields[key] = arbitrateField(key, fields[key], texts[i]!, at);
            if (fields[key].grounded_via === "region_read") regionGroundedCount++;
          }
        }
      } catch (e) {
        console.error("[extract-fields] region-read arbiter failed (soft):", e);
      }
    }
  }

  const payload: FieldsPayload = {
    schema: "identity_form",
    model: IDENTITY_FORM_MODEL,
    extractedAt: new Date().toISOString(),
    docType: {
      type: extraction.document_type.type,
      label: extraction.document_type.label,
      confidence: extraction.document_type.confidence,
    },
    fields,
  };

  // Write the sibling `fields` block, leaving `ocr` untouched. Conditional on
  // 'extracted' so a concurrent run can't double-advance; zero rows ⇒ someone
  // beat us to it → a calm success, no second event.
  const nextExtraction = {
    ...((doc.extraction as unknown as Record<string, unknown>) ?? {}),
    fields: payload,
  };
  const { data: updated, error: upError } = await supabase
    .from("documents")
    .update({
      extraction: nextExtraction as unknown as Json,
      // 'other' is a classification result, not a document type we can vouch
      // for — the column stays null and the label lives in the payload.
      doc_type: payload.docType.type === "other" ? null : payload.docType.type,
      extraction_status: "staged",
    })
    .eq("id", documentId)
    .eq("school_id", actor.schoolId)
    .eq("extraction_status", "extracted")
    .select("id");

  if (upError) return { ok: false, reason: "extract-failed" };
  if (!updated || updated.length === 0) return { ok: true, alreadyDone: true };

  const groundedCount = FIELD_KEYS.filter((k) => fields[k].grounded).length;
  await recordEvent(supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "document",
    entityId: documentId,
    action: "document.fields_extracted",
    sourceDocumentId: documentId,
    // Non-PII only — never the extracted values themselves. The arbiter counts
    // are pure counts (how many doubted fields got a blind second read, how many
    // that grounded); no field names, no read texts.
    payload: {
      schema: "identity_form",
      model: payload.model,
      doc_type: payload.docType.type,
      grounded_count: groundedCount,
      field_count: FIELD_KEYS.length,
      region_read_count: regionReadCount,
      region_grounded_count: regionGroundedCount,
    },
  });

  return { ok: true, documentType: payload.docType.type };
}
