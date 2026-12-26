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
 * The school's other documents are read the same way ("Show Rahat your
 * document", after pull request 9; the owner, 3 November 2026: "There can
 * be other types of documents that admin uploads and wants to save as
 * templates"): readExampleDocument() sends the same file with instructions
 * of their own (documentPrompt(), for the kind the admin says the document
 * is: a certificate, a letter, a circular, a form or something else), the
 * same records, and the same page shape under a different yes or no. The
 * report card's instructions stay as they were measured.
 *
 * Never throws: a missing key, a refusal or any failure comes back as a
 * reason the page puts in words. The tokens each call used are
 * returned, for the ledger line and the cost per upload the check reports.
 *
 * For the server only (it reads ANTHROPIC_API_KEY and runs sharp).
 */

import Anthropic, { AnthropicError } from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import sharp from "sharp";
import type { z } from "zod";
import { EXAMPLE_CARD_EFFORT, EXAMPLE_CARD_MODEL, EXAMPLE_DOCUMENT_EFFORT, EXAMPLE_DOCUMENT_MODEL } from "@/lib/ai-models";
import { CardReadingSchema, DocumentReadingSchema, type CardReading, type DocumentReading } from "./example-layout";
import { FIELD_GROUPS, FIELDS } from "./fields";
import type { SchoolDocumentKind } from "./school-documents";

/** The card as the model is given it. */
export type ExampleInput = { kind: "pdf"; data: Buffer } | { kind: "image"; data: Buffer } | { kind: "html"; html: string };

export type ExampleUsage = { inputTokens: number; outputTokens: number };

type ReadResult<R> = { ok: true; reading: R; model: string; usage: ExampleUsage } | { ok: false; reason: "no_key" | "refused" | "failed" };

export type CardReadResult = ReadResult<CardReading>;
export type DocumentReadResult = ReadResult<DocumentReading>;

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

/** Every record by group, as the instructions list them. */
function recordsList(words: Record<(typeof FIELD_GROUPS)[number], string>): string {
  return FIELD_GROUPS.map(
    (g) => `${g}, ${words[g]}:\n${FIELDS.filter((f) => f.group === g)
      .map((f) => `- ${f.key}: ${f.label}`)
      .join("\n")}`,
  ).join("\n\n");
}

const RECORDS = recordsList(GROUP_WORDS);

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

/** What the admin said the document is, in the words the instructions use. */
const KIND_WORDS: Record<SchoolDocumentKind, string> = {
  certificate:
    "a certificate the school issues for one child, such as a bonafide certificate, a character certificate, a transfer or school leaving certificate, or a certificate of merit or participation",
  letter: "a letter the school writes, often to one child's parents about the child",
  circular: "a circular or notice the school sends to all its parents or all its staff",
  form: "a form the school hands out to be filled in, such as a consent form, a leave application or a fee form",
  other: "a document the school uses",
};

/** Rahat's records, grouped, with the card's own group in a document's words. */
const DOCUMENT_RECORDS = recordsList({ ...GROUP_WORDS, card: "about the document itself and the school" });

/**
 * The instructions for one of the school's other documents: the card's way
 * of rebuilding a page and placing records, for a document of the kind the
 * admin said, with the places such documents leave for a child's details
 * (inside a sentence as often as after a label).
 */
export function documentPrompt(kind: SchoolDocumentKind): string {
  return `You rebuild an Indian school's own document as a layout in Rahat, the school's software, so that Rahat can make it again in the school's own format, filled in from its records. The school's admin uploaded the document as an example and says it is ${KIND_WORDS[kind]}. It may be blank or filled in for one child. Your layout is checked by the admin before it is used.

Rebuild the document's structure faithfully, from the top of the first page to the end:
- blocks, in order: letterhead, heading1, heading2, heading3, paragraph, table, divider (a printed line across the page), page_break (where the document's next page starts; never first or last).
- A paragraph or heading is a list of runs. A run is printed words (text, record "none"), or a place for a record (record set, text ""). bold is true for words printed in bold.
- A table keeps the document's rows and columns. Each row says whether it is a header row; each cell has its runs, colspan and rowspan (1 when not merged). A merged cell appears once, in the row and column where it starts. column_widths gives each column's share of the table's width in percent, one number per column of the full grid. For other blocks, rows and column_widths are empty.
- align is left, center or right. Use runs only for paragraphs and headings; leave runs empty for other blocks.
- Keep the document's printed words exactly as printed (titles, sentences, labels, instructions, notes), including words in Hindi. Split long text into paragraphs where the document does.

The letterhead: if the document starts with the school's letterhead (its name, logo, address, affiliation number, contact details), begin with one letterhead block and leave the letterhead's words out. Rahat draws the school's own letterhead there.

Records: Rahat fills each record from its own data, for one child when the document is about a child. Use these keys only:

${DOCUMENT_RECORDS}

Placing records:
- Put a record wherever the document has a place to fill: a blank line or dots inside a sentence ("This is to certify that ________ son/daughter of ________ is a bonafide student of Class ____"), the blank after a label, an empty cell, or, on a filled document, where that child's details are. A record inside a sentence is a run between the sentence's printed words.
- Use a record only when the document's words clearly mean it. "Name of the student" is child.name; "son/daughter of", "S/o", "D/o" or "Father's name" is child.father; "Mother's name" is child.mother; "Parent's/Guardian's name" is child.guardians; "studying in Class" is child.class and "Class and Section" is child.class_section; "Date of admission" is child.joined; "Date of first admission in the school with Class" is child.joined, then the printed words ", Class ", then child.joined_class: the day and then the Class it was into, which Rahat fills with the Class alone ("6"), as it fills child.class; "Class to which admitted" or "Class at admission" is child.joined_class; "Date on which the pupil's name was struck off the rolls", "Date of leaving" or "Date the pupil left the school" is child.left_on and "Reason for leaving" is child.leaving_reason; the two dates of "was a student of this school from ... to ..." are child.joined and child.left_on; "Date of birth" is child.date_of_birth (Rahat writes a date in words, as "4 March 2015"); "Certificate No.", "Ref. No." or "Circular No." is card.number; "Date of issue" is card.date; any other date line, such as "Date:" or "Dated", is card.today, except a date beside a parent's or a child's signature, which they write themselves when they sign, so it stays empty; "Session" or "Academic year" is card.session; the school's name inside the document's words is card.school; the principal's name is card.principal.
- Words that change with the child, such as "son/daughter", "he/she" or "his/her", stay as printed: Rahat has no record for them.
- Lists: only when the document has a table with one row per subject, write a single row with the subject records in their columns (subjects.name, then subjects.marks, subjects.grade, subjects.remark as the columns show). Rahat repeats that row for each of the child's subjects. Do the same for assessments (one row per test) and areas of learning (one row per area).
- Never copy one child's details into the layout: no names, numbers, dates, marks, grades, remarks, amounts or signatures from a filled document. Put the record there, or leave the place empty.
- When a place has no record that fits, such as a fee amount, conduct, a photograph, or a place for a parent to write, tick or sign, keep its label and leave the place empty, and list it in unplaced with reason no_record. Do not list a place for the school's own signature or stamp.
- When you are not sure which record a place is, leave it empty and list it in unplaced with reason unsure, naming the record it might be in maybe. Never guess.

unplaced: every place to fill that you left empty. label is the document's own words for it, as printed. block is the position of its block in your blocks list, counting from 0, or -1. maybe is a record key, or none. note is one short sentence in plain English for the admin, under 120 characters, saying where it is and what it is.

If the file is not a school's document at all (a photo of a person or a place, a page from a book, a screenshot of something else), answer is_document false with no blocks and nothing unplaced. A document of another kind than the admin said is still rebuilt.`;
}

/** A photo, upright and within Claude's long edge, as JPEG (also the onboarding's document reader's, lib/adapting/document-reader.ts). */
export async function preparePhoto(data: Buffer): Promise<string> {
  const out = await sharp(data, { limitInputPixels: 80_000_000 })
    .autoOrient()
    .resize(PHOTO_LONG_EDGE, PHOTO_LONG_EDGE, { fit: "inside", withoutEnlargement: true })
    .flatten({ background: "#ffffff" })
    .jpeg({ quality: 85 })
    .toBuffer();
  return out.toString("base64");
}

/** The file as the request's blocks, asked about as "the report card" or "the document", its Word words inside <card> or <document>. */
async function fileBlocks(input: ExampleInput, noun: string, tag: string): Promise<Anthropic.ContentBlockParam[]> {
  if (input.kind === "pdf") {
    return [
      { type: "document", source: { type: "base64", media_type: "application/pdf", data: input.data.toString("base64") } },
      { type: "text", text: `Rebuild the ${noun} above as a layout.` },
    ];
  }
  if (input.kind === "image") {
    return [
      { type: "image", source: { type: "base64", media_type: "image/jpeg", data: await preparePhoto(input.data) } },
      { type: "text", text: `Rebuild the ${noun} in this photo as a layout.` },
    ];
  }
  return [
    {
      type: "text",
      text: `The ${noun}, from the school's Word file, as HTML (the file's page header is not included):\n\n<${tag}>\n${input.html}\n</${tag}>\n\nRebuild this ${noun} as a layout.`,
    },
  ];
}

/** The card as the request's blocks. */
export function cardBlocks(input: ExampleInput): Promise<Anthropic.ContentBlockParam[]> {
  return fileBlocks(input, "report card", "card");
}

/** One of the school's other documents as the request's blocks. */
export function documentBlocks(input: ExampleInput): Promise<Anthropic.ContentBlockParam[]> {
  return fileBlocks(input, "document", "document");
}

/** The efforts a reading may be sent with. The app always sends EXAMPLE_CARD_EFFORT; the by-hand check may try a neighbour. */
export type CardEffort = "low" | "medium" | "high";

/**
 * One bounded call: the file in, the page out in the given shape. Never
 * throws. One try, cut off at four and a half minutes, inside the page's
 * five (its maxDuration): a long document's layout takes a while to write.
 */
async function readPage<S extends z.ZodType>(
  schema: S,
  system: string,
  blocks: () => Promise<Anthropic.ContentBlockParam[]>,
  model: string,
  effort: CardEffort,
  where: string,
): Promise<ReadResult<z.infer<S>>> {
  if (!process.env.ANTHROPIC_API_KEY) return { ok: false, reason: "no_key" };
  try {
    const content = await blocks();
    const client = new Anthropic({ timeout: 270_000, maxRetries: 0 });
    // create(), not parse(): a declined answer need not fit the shape, and parse()
    // would throw on it before the stop reason could be read (#508).
    const format = zodOutputFormat(schema);
    const response = await client.messages.create({
      model,
      max_tokens: MAX_TOKENS,
      system,
      messages: [{ role: "user", content }],
      output_config: { effort, format },
    });
    if (response.stop_reason === "refusal") return { ok: false, reason: "refused" };
    const answer = response.content.find((block) => block.type === "text");
    if (!answer) return { ok: false, reason: "failed" };
    return {
      ok: true,
      reading: format.parse(answer.text) as z.infer<S>,
      model,
      usage: { inputTokens: response.usage.input_tokens, outputTokens: response.usage.output_tokens },
    };
  } catch (e) {
    if (e instanceof Anthropic.APIError || e instanceof AnthropicError) {
      console.error(`[${where}] reading failed:`, e.message);
    } else {
      console.error(`[${where}] reading failed:`, e);
    }
    return { ok: false, reason: "failed" };
  }
}

/**
 * Reads one uploaded card. Never throws. The model is EXAMPLE_CARD_MODEL at
 * EXAMPLE_CARD_EFFORT; the by-hand comparison (example-reader.live.test.ts)
 * may name one of EXAMPLE_CARD_CANDIDATES or another effort instead.
 */
export function readExampleCard(
  input: ExampleInput,
  model: string = EXAMPLE_CARD_MODEL,
  effort: CardEffort = EXAMPLE_CARD_EFFORT,
): Promise<CardReadResult> {
  return readPage(CardReadingSchema, SYSTEM_PROMPT, () => cardBlocks(input), model, effort, "example-card");
}

/**
 * Reads one of the school's other documents, of the kind the admin said it
 * is. Never throws. The model is EXAMPLE_DOCUMENT_MODEL at
 * EXAMPLE_DOCUMENT_EFFORT; the by-hand comparison may name another.
 */
export function readExampleDocument(
  input: ExampleInput,
  kind: SchoolDocumentKind,
  model: string = EXAMPLE_DOCUMENT_MODEL,
  effort: CardEffort = EXAMPLE_DOCUMENT_EFFORT,
): Promise<DocumentReadResult> {
  return readPage(DocumentReadingSchema, documentPrompt(kind), () => documentBlocks(input), model, effort, "example-document");
}
