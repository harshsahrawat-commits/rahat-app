import Anthropic, { AnthropicError } from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { CROP_READ_MODEL } from "@/lib/ai-models";
import {
  passesFormat,
  REGION_READ_CONFIDENCE,
  type ExtractedField,
  type FieldKey,
} from "@/lib/ingestion/fields";
import {
  isDateGroundedInTokens,
  isValueGroundedInTokens,
  type SourceRegion,
} from "@/lib/ingestion/source-region";
import type { OcrWord } from "@/lib/ingestion/ocr";

/**
 * The BLIND crop-read arbiter — the shared engine behind both grounding fixes.
 *
 * When token-text grounding disagrees with a value (extraction) or a committed
 * value can't be re-found in its own scan region (post-commit fidelity), the
 * disagreement is settled by a SECOND, INDEPENDENT model read of the exact
 * image region — never by trusting the weaker Google-OCR transcription again.
 * Geometry still comes from Google (its strength — `source_region`); only the
 * text disagreement is arbitrated.
 *
 * "Blind" is the load-bearing property: the reader is handed ONLY the cropped
 * pixels, never the expected value or the field name. So it cannot confabulate
 * agreement — a fabricated value matches neither the cited tokens NOR the blind
 * read, and the anti-hallucination wall stays intact. All comparison semantics
 * are the shipped `source-region.ts` comparators (including Phase A's merged-cell
 * rule 2); this module adds no new comparison logic.
 *
 * `cropRegion` is the single source of the crop geometry (moved here out of
 * crop-fidelity's old stitch step) — both call sites import it.
 */

// Padding on the tight OCR union box — handwriting overshoots it. Same values
// the old stitchCrops used, kept identical so crops don't shift.
const PAD_X = 0.015;
const PAD_Y = 0.008;
// Below this, an extract() would be degenerate — skip the crop (return null).
const MIN_CROP_PX = 4;

const round3 = (n: number) => Math.round(n * 1000) / 1000;

/**
 * EXIF-normalize an image ONCE and report its oriented pixel dimensions. Do this
 * per image, then crop every region from the returned `oriented` buffer with
 * {@link cropRegion} — never re-rotate per crop. Throws when the dimensions are
 * unreadable (the caller treats any throw here as a soft skip).
 *
 * `rotate` is the page's measured rotation (`OcrPage.rotate`) — the quarter-turn
 * to apply AFTER the EXIF auto-orient to reach Google's upright box space, so a
 * box normalized in that space lands on the real handwriting even when the photo
 * was taken sideways (Phase D). It defaults to 0, and at 0 the returned buffer
 * is byte-identical to the pre-Phase-D behavior — a strict no-op for the portrait
 * docs (and every legacy payload, whose pages carry no rotate).
 */
export async function orientImage(
  bytes: Buffer,
  rotate: 0 | 90 | 180 | 270 = 0,
): Promise<{ oriented: Buffer; width: number; height: number }> {
  const sharp = (await import("sharp")).default;
  const exifOriented = await sharp(bytes, { failOn: "none" }).rotate().toBuffer();
  const oriented =
    rotate === 0
      ? exifOriented
      : await sharp(exifOriented, { failOn: "none" }).rotate(rotate).toBuffer();
  const meta = await sharp(oriented).metadata();
  const width = meta.width ?? 0;
  const height = meta.height ?? 0;
  if (!width || !height) throw new Error("unreadable image dimensions");
  return { oriented, width, height };
}

/**
 * Crop one `source_region` out of an already-EXIF-normalized image into a JPEG.
 * `width`/`height` are the oriented pixel dimensions from {@link orientImage}.
 * The box is padded (PAD_X/PAD_Y) and clamped to the image; a region that pads
 * out to under {@link MIN_CROP_PX} on either side returns null (uncroppable).
 */
export async function cropRegion(
  oriented: Buffer,
  region: SourceRegion,
  width: number,
  height: number,
): Promise<Buffer | null> {
  const sharp = (await import("sharp")).default;
  const x0 = Math.max(0, Math.round((region.box.x - PAD_X) * width));
  const y0 = Math.max(0, Math.round((region.box.y - PAD_Y) * height));
  const x1 = Math.min(width, Math.round((region.box.x + region.box.w + PAD_X) * width));
  const y1 = Math.min(height, Math.round((region.box.y + region.box.h + PAD_Y) * height));
  const w = x1 - x0;
  const h = y1 - y0;
  if (w < MIN_CROP_PX || h < MIN_CROP_PX) return null;
  return sharp(oriented)
    .extract({ left: x0, top: y0, width: w, height: h })
    .jpeg({ quality: 92 })
    .toBuffer();
}

// `.nullable()` not `.optional()` — Anthropic structured outputs need every
// property declared, made explicitly nullable when a reading may be absent.
const BlindReadSchema = z.object({
  readings: z
    .array(
      z.object({
        text: z
          .string()
          .nullable()
          .describe(
            "Exactly what is written in this one crop, transcribed character-for-character. null if the crop is blank or unreadable.",
          ),
      }),
    )
    .describe(
      "One reading per crop, in the SAME ORDER the crops were given. The array length MUST equal the number of crops provided.",
    ),
});

// Blind by construction: it names no field and shows no expected value. It only
// asks for a faithful transcription of each crop.
const BLIND_SYSTEM_PROMPT = `Each image you are given is a small crop cut out of a photograph of an Indian school form. Read what is written in each crop.

Rules:
- Transcribe the characters and digits EXACTLY as written. Do not interpret, expand, translate, normalize, or "correct" anything.
- Copy digits and any separators literally — write "13" as "13", "01/02/2017" as "01/02/2017". Never convert a date's format or reformat a number.
- If a crop is blank, smudged, or you genuinely cannot read it, set its text to null. Never guess to fill a crop.
- Return exactly one reading per crop, in the same order the crops were given.`;

/**
 * ONE model call that transcribes every crop blind. Model {@link CROP_READ_MODEL},
 * modest `max_tokens`, thinking OFF (the output is tightly constrained). Returns
 * one `string | null` per crop, in order. Throws (an `AnthropicError`) on a
 * missing `parsed_output` or a reading-count mismatch — both mean "no usable
 * answer", which every caller treats as a SOFT skip. SDK errors (rate limit /
 * API) propagate as their typed selves.
 */
export async function readCropsBlind(
  client: Anthropic,
  crops: Buffer[],
): Promise<(string | null)[]> {
  const content = [
    ...crops.map((crop) => ({
      type: "image" as const,
      source: {
        type: "base64" as const,
        media_type: "image/jpeg" as const,
        data: crop.toString("base64"),
      },
    })),
    {
      type: "text" as const,
      text: `Read each of the ${crops.length} crop(s) above, in order, and return exactly ${crops.length} reading(s).`,
    },
  ];

  const response = await client.messages.parse({
    model: CROP_READ_MODEL,
    max_tokens: 2000,
    system: BLIND_SYSTEM_PROMPT,
    messages: [{ role: "user", content }],
    output_config: { format: zodOutputFormat(BlindReadSchema) },
  });

  if (!response.parsed_output) {
    throw new AnthropicError(
      `blind crop read returned no parsed_output (stop_reason: ${response.stop_reason})`,
    );
  }
  const { readings } = response.parsed_output;
  if (readings.length !== crops.length) {
    throw new AnthropicError(
      `blind crop read length mismatch: got ${readings.length}, expected ${crops.length}`,
    );
  }
  return readings.map((r) => r.text);
}

/**
 * Does the blind read AGREE that `value` is what the crop says? A null read
 * (unreadable crop) never agrees. Otherwise the read text is wrapped as a single
 * synthetic OCR word and run through the SAME shipped grounding comparators the
 * extractor uses against Google's tokens — including Phase A's merged-cell rule 2
 * (a crop of a fused father/mother mobile cell legitimately contains both
 * numbers; rule 2 still grounds the first). Adds no new comparison semantics.
 */
export function blindReadAgrees(
  field: FieldKey,
  value: string,
  readText: string | null,
): boolean {
  if (readText === null) return false;
  const word: OcrWord = {
    text: readText,
    box: { x: 0, y: 0, w: 0, h: 0 },
    confidence: 1,
    page: 1,
  };
  return (
    isValueGroundedInTokens([word], [0], value) ||
    (field === "date_of_birth" && isDateGroundedInTokens([word], [0], value))
  );
}

/**
 * Fold one blind read into an assembled field — the whole arbiter decision for a
 * single value, kept pure so both the extractor hook and the eval exercise the
 * exact same logic. The `region_read` second opinion is recorded whether it
 * agrees or not (evidence either way). Only on AGREEMENT does the value flip to
 * grounded: `grounded_via: "region_read"` and confidence
 * {@link REGION_READ_CONFIDENCE}, halved when the value fails its format check
 * (same penalty token-grounded confidence gets). A null value is never arbitrated
 * upward (there is nothing to confirm).
 */
export function arbitrateField(
  field: FieldKey,
  current: ExtractedField,
  readText: string | null,
  at: string,
): ExtractedField {
  const region_read = { text: readText, model: CROP_READ_MODEL, at };
  if (current.value !== null && blindReadAgrees(field, current.value, readText)) {
    return {
      ...current,
      grounded: true,
      grounded_via: "region_read",
      confidence: round3(
        REGION_READ_CONFIDENCE * (passesFormat(field, current.value) ? 1 : 0.5),
      ),
      region_read,
    };
  }
  return { ...current, region_read };
}
