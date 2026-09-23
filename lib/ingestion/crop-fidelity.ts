import Anthropic from "@anthropic-ai/sdk";
import { recordEvent } from "@/lib/events";
import { CROP_READ_MODEL } from "@/lib/ai-models";
import { DOCUMENTS_BUCKET } from "@/lib/ingestion/documents";
import { heicToJpeg } from "@/lib/ingestion/transcode";
import {
  FIELD_KEYS,
  type ExtractedField,
  type FieldKey,
} from "@/lib/ingestion/fields";
import {
  blindReadAgrees,
  cropRegion,
  orientImage,
  readCropsBlind,
} from "@/lib/ingestion/region-read";
import type { SourceRegion } from "@/lib/ingestion/source-region";
import type { Json } from "@/lib/supabase/database.types";
import type { createClient } from "@/lib/supabase/server";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

/**
 * The provenance-fidelity SOFT check (plan 1.7, red-team #5): after a commit,
 * re-read the exact scan regions the committed values came from — BLIND, with no
 * surrounding context the reader could confabulate an expected value from — and
 * flag any value the crop doesn't actually contain. It watches for the failure
 * grounding can't see: the model citing the RIGHT tokens whose OCR text was
 * itself a misread of the handwriting (the silently-flipped digit).
 *
 * The re-read is now the BLIND CROP ARBITER (`region-read.ts`), not a re-OCR:
 * each check's region is cropped INDIVIDUALLY and read by a second, independent
 * model, then each value is compared against ITS OWN crop's text. That kills the
 * old stitched-strip failure mode — one image carrying every region, re-OCR'd by
 * the same weak reader, where a single misread flagged all seven fields at once
 * (the 21-junk-task storms). Per-crop attribution means a mismatch names exactly
 * the field that failed, and the weaker Google transcription is never the
 * arbiter again.
 *
 * Soft by definition: it runs AFTER the commit, never blocks or reverts one, and
 * every failure inside it is swallowed to a console line — a mismatch becomes a
 * routed crop_mismatch task for the clerk (invariant 7b), never an un-commit.
 * Images only: PDFs can't be cropped serverless-side (no rasterizer) and are
 * recorded as skipped in the ledger. No ANTHROPIC_API_KEY → a silent soft skip,
 * the doc untouched.
 *
 * Runs on the AUTO-commit path only, deliberately: a clerk committing from the
 * queue is already looking at the doubted crops; this check exists to watch the
 * path nobody watches.
 */

export type FidelityCheck = {
  field: FieldKey;
  value: string;
  region: SourceRegion;
};

/** The fields a fidelity check can examine: committed document reads with a
 * value and a stored crop region. (Ungrounded values never commit; a value
 * grounded by the region-read arbiter carries a region and is checked too.) */
export function collectCheckableFields(
  fields: Partial<Record<FieldKey, ExtractedField>>,
): FidelityCheck[] {
  const out: FidelityCheck[] = [];
  for (const field of FIELD_KEYS) {
    const f = fields[field];
    if (f?.value && f.grounded && f.source_region) {
      out.push({ field, value: f.value, region: f.source_region });
    }
  }
  return out;
}

/** Which committed values did the blind arbiter NOT confirm in their OWN crop?
 * `texts[i]` is the blind read of `checks[i]`'s crop (null when the crop was
 * unreadable or uncroppable). Each value is compared against only its own crop's
 * text via {@link blindReadAgrees} — the shipped grounding comparators, including
 * Phase A's merged-cell rule 2. A value its crop doesn't confirm is flagged. */
export function missingFromCropReads(
  checks: FidelityCheck[],
  texts: (string | null)[],
): FieldKey[] {
  const missing: FieldKey[] = [];
  for (let i = 0; i < checks.length; i++) {
    const c = checks[i]!;
    if (!blindReadAgrees(c.field, c.value, texts[i] ?? null)) missing.push(c.field);
  }
  return missing;
}

/** The real region-read: EXIF-normalize each page ONCE, crop each check's region
 * from ITS OWN page's oriented buffer, and read every crop blind in ONE model
 * call. Returns one `string | null` per check, in order — null for a check whose
 * OWN region was too small to crop (that field flags itself). Returns `null`
 * (the whole result) when NO region was croppable: the check couldn't examine
 * anything, so the caller soft-skips entirely rather than flag every field — the
 * old stitchCrops "no croppable regions" throw semantic. Injected via
 * {@link FidelityDeps} so tests can supply crop texts without sharp or the API.
 *
 * `pageRotations` maps a page number to that page's measured rotation. Checks are
 * grouped by `check.region.page`, so a document whose pages were photographed at
 * different angles has each region cropped from the buffer oriented for ITS page.
 * A page absent from the map rotates 0, which is what every legacy payload (and
 * every single-page form) resolves to. */
async function readRegions(
  bytes: Buffer,
  checks: FidelityCheck[],
  pageRotations: Record<number, 0 | 90 | 180 | 270> = {},
): Promise<(string | null)[] | null> {
  const byPage = new Map<number, number[]>();
  for (let i = 0; i < checks.length; i++) {
    const page = checks[i]!.region.page;
    const group = byPage.get(page);
    if (group) group.push(i);
    else byPage.set(page, [i]);
  }

  const crops: Buffer[] = [];
  const cropToCheck: number[] = [];
  for (const [page, indexes] of byPage) {
    const { oriented, width, height } = await orientImage(bytes, pageRotations[page] ?? 0);
    for (const i of indexes) {
      const crop = await cropRegion(oriented, checks[i]!.region, width, height);
      if (crop) {
        crops.push(crop);
        cropToCheck.push(i);
      }
    }
  }
  if (crops.length === 0) return null; // nothing croppable → caller soft-skips
  const texts: (string | null)[] = checks.map(() => null);
  const readings = await readCropsBlind(new Anthropic(), crops);
  for (let j = 0; j < cropToCheck.length; j++) {
    texts[cropToCheck[j]!] = readings[j]!;
  }
  return texts;
}

export type FidelityDeps = {
  readRegions: (
    bytes: Buffer,
    checks: FidelityCheck[],
    pageRotations: Record<number, 0 | 90 | 180 | 270>,
  ) => Promise<(string | null)[] | null>;
};

const realDeps: FidelityDeps = { readRegions };

export async function verifyCropFidelity(
  supabase: ServerSupabase,
  input: {
    schoolId: string;
    staffId: string;
    documentId: string;
    studentId: string | null;
    storagePath: string;
    mime: string | null;
    fields: Partial<Record<FieldKey, ExtractedField>>;
    // Each page's measured rotation (Phase D), keyed by page number — every crop
    // is read from the same upright box space the extractor used, matched to the
    // page its own region sits on. A page absent from the map (and a legacy
    // payload, which carries no map at all) rotates 0.
    pageRotations?: Record<number, 0 | 90 | 180 | 270>;
  },
  deps: FidelityDeps = realDeps,
): Promise<void> {
  try {
    const checks = collectCheckableFields(input.fields);
    if (checks.length === 0) return;

    if (!input.mime || input.mime === "application/pdf") {
      // No serverless PDF rasterizer — the original stays the backstop.
      await recordEvent(supabase, {
        schoolId: input.schoolId,
        actorId: input.staffId,
        entityType: "document",
        entityId: input.documentId,
        action: "document.fidelity_checked",
        sourceDocumentId: input.documentId,
        payload: { skipped: "unsupported-mime" },
      });
      return;
    }

    // Not wired up (no key) → a silent soft skip, doc untouched, no event
    // (parity with the old OcrUnavailableError path).
    if (!process.env.ANTHROPIC_API_KEY) return;

    const { data: blob, error } = await supabase.storage
      .from(DOCUMENTS_BUCKET)
      .download(input.storagePath);
    if (error || !blob) return;

    let bytes: Buffer = Buffer.from(await blob.arrayBuffer());
    if (input.mime === "image/heic") bytes = await heicToJpeg(bytes);

    const texts = await deps.readRegions(bytes, checks, input.pageRotations ?? {});
    // No region was croppable — the check examined nothing, so soft-skip
    // entirely (no tasks, no mismatch event), rather than flag every field.
    if (texts === null) return;
    const missing = missingFromCropReads(checks, texts);

    // Per-field evidence: the blind read and whether it agreed. Persisted ONLY
    // inside documents.extraction (school-scoped, already PII-bearing) — never in
    // an event or a task payload.
    const missingSet = new Set<FieldKey>(missing);
    const reads: Record<string, { text: string | null; matched: boolean }> = {};
    for (let i = 0; i < checks.length; i++) {
      const c = checks[i]!;
      reads[c.field] = { text: texts[i] ?? null, matched: !missingSet.has(c.field) };
    }

    // Insert ONE STATEMENT AT A TIME (never a batch): a single 23505 on an
    // already-queued doubt must not abort the whole insert and silently drop the
    // genuinely-new mismatch tasks beside it — the same hole old repository PR #167 closed on
    // the triage path (invariant 7b). Any other error is a soft console line.
    for (const field of missing) {
      const row = {
        school_id: input.schoolId,
        document_id: input.documentId,
        student_id: input.studentId,
        field,
        reason: "crop_mismatch",
        route_target: "clerk",
        created_by: input.staffId,
        details: { check: "model_crop_read" },
      };
      const { error: insertError } = await supabase.from("verification_tasks").insert([row]);
      if (insertError && insertError.code !== "23505") {
        console.error("[crop-fidelity] task insert failed:", insertError);
      }
    }

    // Merge the fidelity evidence beside ocr/fields: spread the existing
    // extraction jsonb and add/overwrite ONLY the `fidelity` sibling (same
    // conditional-spread pattern as extract-fields; ocr/fields are never
    // touched). Scoped to the doc's school AND gated on extraction_status =
    // 'committed' — the fidelity check only ever runs post-commit, so this guards
    // against clobbering a concurrent extraction writer. A zero-row match (status
    // moved on) is a soft no-op; a failed persist is a console line, never a
    // throw — the check itself already did its job.
    const { data: docRow } = await supabase
      .from("documents")
      .select("extraction")
      .eq("id", input.documentId)
      .eq("school_id", input.schoolId)
      .maybeSingle();
    const nextExtraction = {
      ...((docRow?.extraction as Record<string, unknown> | null) ?? {}),
      fidelity: { at: new Date().toISOString(), model: CROP_READ_MODEL, reads },
    };
    const { error: persistError } = await supabase
      .from("documents")
      .update({ extraction: nextExtraction as unknown as Json })
      .eq("id", input.documentId)
      .eq("school_id", input.schoolId)
      .eq("extraction_status", "committed");
    if (persistError) {
      console.error("[crop-fidelity] fidelity evidence persist failed (soft):", persistError);
    }

    await recordEvent(supabase, {
      schoolId: input.schoolId,
      actorId: input.staffId,
      entityType: "document",
      entityId: input.documentId,
      action: "document.fidelity_checked",
      sourceDocumentId: input.documentId,
      // Non-PII: counts, field names, and the check kind only — never values.
      payload: {
        checked_count: checks.length,
        mismatch_count: missing.length,
        mismatched_fields: missing,
        check: "model_crop_read",
      },
    });
  } catch (e) {
    console.error("[crop-fidelity] check failed (soft):", e);
  }
}
