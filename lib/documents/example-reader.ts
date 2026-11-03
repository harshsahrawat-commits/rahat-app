/**
 * Rahat reads a school's own report card (the documents' core, pull request
 * 8, "Show Rahat your card"; the owner's answer to Q2, 1 November 2026): one
 * bounded model call, the card in and its layout out, in a fixed shape
 * (docs/ai-execution-rules.md, "a direct model call"; the brief: "one model
 * call in the core, and only in Show Rahat your card"). The answer is a
 * proposal: lib/documents/example-layout.ts makes it Rahat's JSON, the
 * server checks it against the editor's schema and Rahat's records, and it
 * is saved only as a draft the admin checks before putting it in use.
 *
 * What the model is given:
 * - a PDF as a document (Claude reads each page as a picture with its text);
 * - a photo as a picture, turned upright and brought within 2576 pixels on
 *   its long edge, Claude's own limit before it shrinks one (Anthropic's PDF
 *   support and vision documentation, as lib/calendar/planner-reader.ts);
 * - a Word file as its words and tables, which lib/documents/reading/word.ts
 *   already reads for "Make a Rahat document": Rahat sends the page as HTML
 *   rather than printing it to a picture first, so the model reads the
 *   card's exact words and the server prints nothing. Word's page header,
 *   where a letterhead often sits, is not part of it.
 *
 * Never throws: a missing key, a refusal or any failure comes back as a
 * reason the stage page puts in words. The tokens each call used are
 * returned, for the ledger line and the cost per upload the check reports.
 *
 * For the server only (it reads ANTHROPIC_API_KEY and runs sharp).
 */

import Anthropic, { AnthropicError } from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import sharp from "sharp";
import { EXAMPLE_CARD_EFFORT, EXAMPLE_CARD_MODEL } from "@/lib/ai-models";
import { CardReadingSchema, type CardReading } from "./example-layout";
import { FIELD_GROUPS, FIELDS } from "./fields";

/** The card as the model is given it. */
export type ExampleInput = { kind: "pdf"; data: Buffer } | { kind: "image"; data: Buffer } | { kind: "html"; html: string };

export type ExampleUsage = { inputTokens: number; outputTokens: number };

export type CardReadResult =
  | { ok: true; reading: CardReading; model: string; usage: ExampleUsage }
  | { ok: false; reason: "no_key" | "refused" | "failed" };

/** Claude's longest edge for a picture before it shrinks it. */
export const PHOTO_LONG_EDGE = 2576;

/** Room for a long card's layout and the thinking before it; below the size the SDK asks to be streamed. */
const MAX_TOKENS = 20000;

const GROUP_WORDS: Record<(typeof FIELD_GROUPS)[number], string> = {
  card: "about the card itself",
  child: "about the child",
  attendance: "the child's attendance",
  subjects: "one per subject (a list)",
  assessments: "one per assessment, such as a unit test (a list)",
  areas: "one per area of learning, such as Art Education or Health and Physical Education, with its level or grade (a list)",
  words: "written words",
};

const RECORDS = FIELD_GROUPS.map(
  (g) => `${g}, ${GROUP_WORDS[g]}:\n${FIELDS.filter((f) => f.group === g)
    .map((f) => `- ${f.key}: ${f.label}`)
    .join("\n")}`,
).join("\n\n");

export const SYSTEM_PROMPT = `You rebuild an Indian school's own report card as a layout in Rahat, the school's software, so that Rahat can print every child's card in the school's own format. The school's admin uploaded the card as an example. It may be a blank form or a card filled in for one child. Your layout is checked by the admin before it is used.

Rebuild the card's structure faithfully, from the top of the first page to the end:
- blocks, in order: letterhead, heading1, heading2, heading3, paragraph, table, divider (a printed line across the page), page_break (where the card's next page starts; never first or last).
- A paragraph or heading is a list of runs. A run is printed words (text, record "none"), or a place for a record (record set, text ""). bold is true for words printed in bold.
- A table keeps the card's rows and columns. Each row says whether it is a header row; each cell has its runs, colspan and rowspan (1 when not merged). A merged cell appears once, in the row and column where it starts. column_widths gives each column's share of the table's width in percent, one number per column of the full grid. For other blocks, rows and column_widths are empty.
- align is left, center or right. Use runs only for paragraphs and headings; leave runs empty for other blocks.
- Keep the card's printed words exactly as printed (labels, headings, instructions, grading scales, notes to parents), including words in Hindi. Split long text into paragraphs where the card does.

The letterhead: if the card starts with the school's letterhead (its name, logo, address, affiliation number, contact details), begin with one letterhead block and leave the letterhead's words out. Rahat draws the school's own letterhead there.

Records: Rahat fills each record from its own data for every child. Use these keys only:

${RECORDS}

Placing records:
- Put a record wherever the card has a place to fill for each child: the blank after a label, an empty cell under or beside a heading, or, on a filled card, where that child's details are.
- Use a record only when the card's words clearly mean it. "Working days" or "Total meetings" is attendance.school_days; "Days present" or "Attendance" in days is attendance.present; "Name of the student" is child.name; "Class/Sec" is child.class_section.
- Lists: when the card has one row per subject, write a single row with the subject records in their columns (subjects.name, then subjects.marks, subjects.grade, subjects.remark as the columns show), even when the subjects' names are printed. Rahat repeats that row for each of the child's subjects. Do the same for assessments (one row per test) and areas of learning (one row per area, with areas.name and areas.level).
- Never copy one child's details into the layout: no names, numbers, dates, marks, grades, remarks, results or signatures from a filled card. Put the record there, or leave the place empty.
- When a place has no record that fits, such as a column for one test's marks ("Periodic Test (10)", "Half Yearly (80)"), a photograph, a house, a blood group or height and weight, keep its label and leave the place empty, and list it in unplaced with reason no_record. A column of such places is one item.
- When you are not sure which record a place is, leave it empty and list it in unplaced with reason unsure, naming the record it might be in maybe. Never guess.

unplaced: every place to fill that you left empty. label is the card's own words for it, as printed. block is the position of its block in your blocks list, counting from 0, or -1. maybe is a record key, or none. note is one short sentence in plain English for the admin, under 120 characters, saying where it is and what it is.

If the file is not a school report card or a form for one, answer is_card false with no blocks and nothing unplaced.`;

/** A photo, upright and within Claude's long edge, as JPEG. */
async function preparePhoto(data: Buffer): Promise<string> {
  const out = await sharp(data, { limitInputPixels: 80_000_000 })
    .autoOrient()
    .resize(PHOTO_LONG_EDGE, PHOTO_LONG_EDGE, { fit: "inside", withoutEnlargement: true })
    .flatten({ background: "#ffffff" })
    .jpeg({ quality: 85 })
    .toBuffer();
  return out.toString("base64");
}

/** The card as the request's blocks. */
export async function cardBlocks(input: ExampleInput): Promise<Anthropic.ContentBlockParam[]> {
  if (input.kind === "pdf") {
    return [
      { type: "document", source: { type: "base64", media_type: "application/pdf", data: input.data.toString("base64") } },
      { type: "text", text: "Rebuild the report card above as a layout." },
    ];
  }
  if (input.kind === "image") {
    return [
      { type: "image", source: { type: "base64", media_type: "image/jpeg", data: await preparePhoto(input.data) } },
      { type: "text", text: "Rebuild the report card in this photo as a layout." },
    ];
  }
  return [
    {
      type: "text",
      text: `The report card, from the school's Word file, as HTML (the file's page header is not included):\n\n<card>\n${input.html}\n</card>\n\nRebuild this report card as a layout.`,
    },
  ];
}

/** The efforts a reading may be sent with. The app always sends EXAMPLE_CARD_EFFORT; the by-hand check may try a neighbour. */
export type CardEffort = "low" | "medium" | "high";

/**
 * Reads one uploaded card. Never throws. The model is EXAMPLE_CARD_MODEL at
 * EXAMPLE_CARD_EFFORT; the by-hand comparison (example-reader.live.test.ts)
 * may name one of EXAMPLE_CARD_CANDIDATES or another effort instead.
 */
export async function readExampleCard(
  input: ExampleInput,
  model: string = EXAMPLE_CARD_MODEL,
  effort: CardEffort = EXAMPLE_CARD_EFFORT,
): Promise<CardReadResult> {
  if (!process.env.ANTHROPIC_API_KEY) return { ok: false, reason: "no_key" };
  try {
    const content = await cardBlocks(input);
    // One try, cut off at four and a half minutes, inside the stage page's
    // five (its maxDuration): a long card's layout takes a while to write.
    const client = new Anthropic({ timeout: 270_000, maxRetries: 0 });
    const response = await client.messages.parse({
      model,
      max_tokens: MAX_TOKENS,
      system: SYSTEM_PROMPT,
      messages: [{ role: "user", content }],
      output_config: { effort, format: zodOutputFormat(CardReadingSchema) },
    });
    if (response.stop_reason === "refusal") return { ok: false, reason: "refused" };
    if (!response.parsed_output) return { ok: false, reason: "failed" };
    return {
      ok: true,
      reading: response.parsed_output,
      model,
      usage: { inputTokens: response.usage.input_tokens, outputTokens: response.usage.output_tokens },
    };
  } catch (e) {
    if (e instanceof Anthropic.APIError || e instanceof AnthropicError) {
      console.error("[example-card] reading failed:", e.message);
    } else {
      console.error("[example-card] reading failed:", e);
    }
    return { ok: false, reason: "failed" };
  }
}
