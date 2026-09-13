import Anthropic, { AnthropicError } from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { IDENTITY_FORM_MODEL } from "@/lib/ai-models";
import { IDENTITY_DOC_TYPES } from "@/lib/ingestion/fields";

/**
 * The typed identity extractor: read a photographed identity-bearing school
 * form's core identity into structured, grounded fields. Two document types
 * carry that identity and are extracted — the admission form (the document
 * that CREATES a student) and the ID-card application form/performa (filled
 * ABOUT a student, but carrying the same field set, admission number and
 * parent mobiles included). Everything else is classified 'other' and comes
 * back with null fields. This module owns the model contract — the Zod schema, the system
 * prompt, and the one `messages.parse()` call. Everything geometric/derived
 * (source regions, grounding, confidence) lives in `source-region.ts` /
 * `fields.ts`; this file just gets a faithful, cited answer out of the model.
 *
 * Anti-hallucination shape: the model is handed the photo AND the OCR token
 * list (each token with an id), and must return, per field, the value plus the
 * ids of the tokens it read that value from. It never guesses coordinates; we
 * map ids → boxes ourselves.
 */

// The Anthropic model — defined in lib/ai-models.ts (deliberately different
// from DEFAULT_MODEL: this correctness-critical, image-grounded step needs
// the top vision model; rationale lives with the constant). Re-exported here
// so existing importers of this module keep working.
export { IDENTITY_FORM_MODEL };

// `.nullable()` not `.optional()` — Anthropic structured outputs need every
// property declared, made explicitly nullable when a field may be absent.
function rawField(valueDescription: string) {
  return z.object({
    value: z.string().nullable().describe(valueDescription),
    source_token_ids: z
      .array(z.number().int())
      .describe(
        "The ids of the OCR tokens (from the provided TOKENS list) you read this value from — cite every token that composes the value. Empty array when value is null. Never cite a token whose text does not contain part of the value.",
      ),
  });
}

export const IdentityFormExtractionSchema = z.object({
  document_type: z
    .object({
      type: z
        .enum(IDENTITY_DOC_TYPES)
        .describe(
          "'admission_form' for a school student admission / enrolment form. 'id_card_form' for an ID-card application form (performa) — the pre-printed slip a parent fills in so the school can print the student's identity card. 'other' for everything else: a report card, marksheet, fee receipt, transfer certificate, a finished printed ID card itself, or any unrelated document.",
        ),
      label: z
        .string()
        .nullable()
        .describe(
          "A short label for what this document actually is (e.g. 'admission form', 'ID card form', 'report card', 'fee receipt'), or null if unclear.",
        ),
      confidence: z
        .number()
        .describe("Your confidence from 0 to 1 that the chosen type is correct."),
    })
    .describe("Classify the document before extracting."),
  full_name: rawField(
    "The student's full name exactly as written. null if absent or illegible.",
  ),
  date_of_birth: rawField(
    "The student's date of birth as ISO YYYY-MM-DD. Indian forms usually write DD/MM/YYYY or a spelled month like '31 OCTOBER 2017' — convert only when the day/month order is unambiguous, otherwise null. Still cite the tokens you read the date from.",
  ),
  admission_no: rawField(
    "The admission / enrolment number exactly as written (keep leading zeros, letters, slashes, hyphens). null if absent.",
  ),
  father_name: rawField(
    "The father's name only — drop prefixes like 'S/o', 'Shri', 'Mr'. null if absent.",
  ),
  mother_name: rawField(
    "The mother's name only — drop prefixes like 'D/o', 'W/o', 'Smt', 'Mrs'. null if absent.",
  ),
  father_mobile: rawField(
    "The father's mobile number as exactly 10 digits — strip a +91 or leading 0 prefix, spaces, and dashes. If one cell holds two numbers, return the FIRST. If the form has one unlabelled parent/guardian mobile, put it here. null if absent or you cannot read all 10 digits.",
  ),
  mother_mobile: rawField(
    "The mother's mobile number as exactly 10 digits — same rules as father_mobile. Only fill this when the form labels a number as the mother's; never copy the father's number here. null if absent.",
  ),
});

export type IdentityFormExtraction = z.infer<typeof IdentityFormExtractionSchema>;

const SYSTEM_PROMPT = `You read a photographed Indian school document into structured student-identity data. You are given the photo of the document AND a TOKENS list: every word an OCR engine found, each with a numeric id, its text, and its page.

Your job:
- First classify the document into exactly one type:
  - 'admission_form' — a genuine student admission / enrolment form.
  - 'id_card_form' — an ID-card application form or performa: the pre-printed slip a parent fills in so the school can print the student's identity card. Typical typed labels: NAME, CLASS, ADMISSION NO., D.O.B, HOUSE, TRANSPORT, FATHER'S NAME, MOTHER'S NAME, ADDRESS, parent mobile numbers; often a pasted passport photo.
  - 'other' — anything else (report card, marksheet, fee receipt, transfer certificate, a finished printed ID card, blank page, unrelated photo). Give a short label and return null for every field value.
- For an admission_form or an id_card_form, extract exactly these fields: full_name, date_of_birth, admission_no, father_name, mother_name, father_mobile, mother_mobile. The other filled-in fields (class, house, transport, landline, address) are NOT extracted — never move one of them into these seven.
- Parent mobiles: return exactly 10 digits (strip +91 / a leading 0 / spaces / dashes). Two numbers in one cell → the first. A number you cannot attribute to father vs mother goes in father_mobile only if the form treats it as the primary parent/guardian contact; never duplicate one number into both fields.
- Most of these forms are pre-printed: the labels are typed and only the values are handwritten. Use the typed labels to locate each value.
- Read values from the photo, but ground every value in the TOKENS list: for each field, return the ids of the tokens whose text makes up the value. If a value spans several tokens, cite all of them. If the OCR clearly misread a handwritten value and you can read it correctly from the photo, still cite the token(s) at that location — do not invent an id.
- If you cannot find a field, or cannot read it confidently, set value to null and source_token_ids to []. Never guess a name or number to fill a blank. A null is always better than a fabrication on a child's record.
- Do not normalize or "correct" spellings of names. Keep them exactly as written.
- Return only the structured data via the schema.`;

/**
 * Call the model once and return its validated extraction. Throws the SDK's
 * typed errors (RateLimitError / APIError / AnthropicError) — the caller maps
 * them to a friendly "leave the document staged, retry later" outcome. A missing
 * `parsed_output` (e.g. the model hit max_tokens) is surfaced as an
 * `AnthropicError`, same class the zodOutputFormat validation failure throws.
 */
export async function runIdentityFormModel(
  client: Anthropic,
  input: {
    imageBase64: string;
    imageMediaType: string;
    isPdf: boolean;
    tokens: { id: number; text: string; page: number }[];
    fullText: string;
  },
): Promise<IdentityFormExtraction> {
  const source = {
    type: "base64" as const,
    media_type: input.imageMediaType,
    data: input.imageBase64,
  };
  const docBlock = input.isPdf
    ? { type: "document" as const, source: { ...source, media_type: "application/pdf" as const } }
    : {
        type: "image" as const,
        source: { ...source, media_type: input.imageMediaType as "image/jpeg" | "image/png" },
      };

  const instruction = `TOKENS (id, text, page) — cite ids from this list in source_token_ids:
${JSON.stringify(input.tokens)}

Full OCR text (for context):
${input.fullText}

Classify the document and extract its identity fields per the schema. Ground every value in the TOKENS above.`;

  const response = await client.messages.parse({
    model: IDENTITY_FORM_MODEL,
    max_tokens: 16000,
    thinking: { type: "adaptive" },
    system: SYSTEM_PROMPT,
    messages: [{ role: "user", content: [docBlock, { type: "text", text: instruction }] }],
    output_config: { format: zodOutputFormat(IdentityFormExtractionSchema) },
  });

  if (!response.parsed_output) {
    throw new AnthropicError(
      `identity-form extraction returned no parsed_output (stop_reason: ${response.stop_reason})`,
    );
  }
  return response.parsed_output;
}
