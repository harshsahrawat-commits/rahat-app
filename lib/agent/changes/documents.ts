/**
 * A document Rahat makes in the person's own Workspace (docs/documents-plan.md,
 * "The helper's four document tools", create_file): "Write a circular for
 * the PTM on 14 November" makes a new Rahat document, named, blank or from
 * one of the person's working templates, with the words Rahat wrote.
 *
 * Writing in the person's own Workspace changes no record (the plan, "By
 * itself, no tap: … draft or complete a person's own working file"), so the
 * card is carried out as soon as Rahat proposes it, with Undo for 30
 * minutes (CardProposal.setAtOnce), as a reminder that goes off once is. In
 * a run Rahat's clock started while the person was away it waits for
 * Approve, like any card.
 *
 * "Make a sheet of 4-A's children with columns for UT1 and UT2" makes a
 * Rahat sheet the same way (the sheet plan, pull request 6): its tabs,
 * cells and charts as Rahat wrote them (lib/sheets/rahat.ts,
 * sheetFromRows), made and checked before the card, so the card holds
 * exactly the sheet that is made.
 *
 * "Make a presentation for the PTM" makes a Rahat presentation the same way
 * (the slides plan, pull request 6): its slides as Rahat outlined them
 * (lib/slides/rahat.ts, deckFromOutline), in the school's own look unless
 * the person asked for another, made and checked before the card.
 *
 * A change to the document the person is editing on screen (edit_text):
 * "Change the meeting time to 11 am" replaces the block that says it, puts
 * new blocks after one, or adds them at the end (lib/documents/editor/
 * edits.ts), saved at once as a new version under the person's own lock, so
 * it shows on their page at once and Ctrl+Z there takes it back, with Undo
 * on the card for 30 minutes too.
 *
 * Pure: the card in the browser draws from this, and ./documents-run.ts
 * carries it out.
 */

import { z } from "zod";
import { EDIT_OPERATIONS } from "@/lib/documents/editor/edits";
import { MARKDOWN_MAX } from "@/lib/documents/editor/markdown";
import { TITLE_MAX } from "@/lib/documents/rules";
import { cellName } from "@/lib/sheets/address";
import { inputFromCell } from "@/lib/sheets/input";
import { checkSheet, type Sheet } from "@/lib/sheets/model";
import { LAYOUTS } from "@/lib/slides/layouts";
import { THEME_NAMES } from "@/lib/slides/look";
import { checkDeck, type Deck } from "@/lib/slides/model";
import { slideTitle } from "@/lib/slides/text";
import type { ChangeSpec } from "./spec";

export const CREATE_FILE_TOOL = "create_file";
export const EDIT_TEXT_TOOL = "edit_text";

export const CreateFile = z
  .object({
    /** A Rahat document, sheet or presentation; a card made before sheets has none, and is a document. */
    kind: z.enum(["document", "sheet", "slides"]).optional(),
    title: z.string().trim().min(1).max(TITLE_MAX),
    /** One of the person's working templates, or one shared with them, to start from; null for a blank page. */
    templateId: z.uuid().nullable(),
    /** The template's name, for the card. */
    templateTitle: z.string().trim().min(1).max(TITLE_MAX).nullable(),
    /** Rahat's words, as Markdown (lib/documents/editor/markdown.ts), after the template's; null for none. */
    words: z.string().max(MARKDOWN_MAX).nullable(),
    /** A sheet's tabs, cells and charts, as lib/sheets/rahat.ts made them from Rahat's rows; only for a sheet. */
    sheet: z.custom<Sheet>((v) => checkSheet(v).ok, "a sheet as Rahat keeps it").optional(),
    /** A presentation's slides, as lib/slides/rahat.ts made them from Rahat's outline; only for a presentation. */
    deck: z.custom<Deck>((v) => checkDeck(v).ok, "a presentation as Rahat keeps it").optional(),
  })
  // A sheet holds its own cells and a presentation its own slides, never a template's or a document's words; a document holds neither.
  .refine((p) => {
    if (p.kind === "sheet") return p.sheet !== undefined && p.deck === undefined && p.templateId === null && p.words === null;
    if (p.kind === "slides") return p.deck !== undefined && p.sheet === undefined && p.templateId === null && p.words === null;
    return p.sheet === undefined && p.deck === undefined;
  }, "a document's words, a sheet's cells or a presentation's slides");
export type CreateFile = z.infer<typeof CreateFile>;

/** The first words Rahat wrote, as plain words on one line, for the card. */
export function firstWords(markdown: string, room = 120): string {
  const line =
    markdown
      .split(/\r?\n/)
      .map((l) =>
        l
          .replace(/^\s*(#{1,6}|[-*+]|\d{1,4}[.)])\s+/, "")
          .replace(/<\/?u>/gi, "")
          .replace(/\*\*|[*_]/g, "")
          .replace(/^\|\s*|\s*\|$/g, "")
          .trim(),
      )
      .find((l) => l.length > 0 && !/^\[(page break|the school['’]s letterhead)\]$/i.test(l) && !/^[-|: ]+$/.test(l)) ?? "";
  return line.length <= room ? line : `${line.slice(0, room - 1).trimEnd()}…`;
}

/** What "What Rahat did for you" and the card say once it is made. */
export function createSummary(p: Pick<CreateFile, "title" | "kind">): string {
  const title = p.title.replace(/\s+/g, " ").trim();
  const lead = `Made a ${p.kind === "sheet" ? "sheet" : p.kind === "slides" ? "presentation" : "document"} in My documents: `;
  const room = 300 - lead.length;
  return `${lead}${title.length <= room ? title : `${title.slice(0, room - 1).trimEnd()}…`}`;
}

/** A new sheet's first row as typed, on one line, for the card: "Name, UT1, UT2". */
function firstRow(sheet: Sheet, room = 120): string {
  const tab = sheet.tabs[0]!;
  const words: string[] = [];
  for (let col = 0; col < tab.cols; col += 1) {
    const typed = inputFromCell(tab.cells[cellName({ row: 0, col })]).replace(/\s+/g, " ").trim();
    if (typed) words.push(typed);
  }
  const line = words.join(", ");
  return line.length <= room ? line : `${line.slice(0, room - 1).trimEnd()}…`;
}

/** The card's lines for a new sheet: its tabs, how it starts, and its charts. */
function sheetLines(sheet: Sheet): string[] {
  const names = sheet.tabs.map((t) => t.name);
  const charts = sheet.tabs.reduce((n, t) => n + (t.charts?.length ?? 0), 0);
  const start = firstRow(sheet);
  return [
    names.length === 1 ? `A sheet with one tab, ${names[0]}` : `A sheet with ${names.length} tabs: ${names.join(", ")}`,
    start ? `Starts: ${start}` : "Empty, ready for you to type in",
    charts > 0 ? (charts === 1 ? "With a chart drawn from its cells" : `With ${charts} charts drawn from its cells`) : null,
  ].filter((l): l is string => l !== null);
}

/** The card's lines for a new presentation: its slides, how it starts, and its look. */
function deckLines(deck: Deck): string[] {
  const n = deck.slides.length;
  const first = deck.slides.map((s) => slideTitle(s)).find((t) => t !== null) ?? null;
  return [
    n === 1 ? `One slide, ${LAYOUTS[deck.slides[0]!.layout].name}` : `${n} slides`,
    first ? `Starts: ${first}` : null,
    `Look: ${THEME_NAMES[deck.theme]}`,
  ].filter((l): l is string => l !== null);
}

/** A new sheet's card is titled for what it makes; createFileChange.title is a document's. */
export const CREATE_SHEET_TITLE = "Make a sheet";
/** A new presentation's card, likewise. */
export const CREATE_DECK_TITLE = "Make a presentation";

export const createFileChange: ChangeSpec<CreateFile> = {
  tool: CREATE_FILE_TOOL,
  title: "Make a document",
  schema: CreateFile,
  lines: (p) =>
    [
      p.title,
      ...(p.kind === "sheet" && p.sheet
        ? sheetLines(p.sheet)
        : p.kind === "slides" && p.deck
          ? deckLines(p.deck)
          : [p.templateTitle ? `From the template "${p.templateTitle}"` : "On a blank page", p.words && firstWords(p.words) ? `Starts: ${firstWords(p.words)}` : null]),
      "In My documents, where only you can open it until you share it",
    ].filter((l): l is string => l !== null),
  fields: [{ key: "title", label: "Name", kind: "text" }],
};

export const EditText = z.object({
  /** The document open on the person's screen. */
  documentId: z.uuid(),
  /** Its name, for the card. */
  title: z.string().trim().min(1).max(TITLE_MAX),
  operation: z.enum(EDIT_OPERATIONS),
  /** The block's reference as the tool found it; null to add at the end. */
  target: z.string().trim().min(1).max(200).nullable(),
  /** The block's first words, for the card. */
  targetWords: z.string().max(200).nullable(),
  /** Rahat's new words, as Markdown; empty to take the block out. */
  words: z.string().max(MARKDOWN_MAX),
  /** The block's fingerprint as Rahat read it, checked again when it is carried out. */
  fingerprint: z.string().trim().min(1).max(40).nullable(),
});
export type EditText = z.infer<typeof EditText>;

/** What "What Rahat did for you" and the card say once it is changed. */
export function editSummary(p: Pick<EditText, "title">): string {
  const title = p.title.replace(/\s+/g, " ").trim();
  const room = 300 - "Changed the words of ".length;
  return `Changed the words of ${title.length <= room ? title : `${title.slice(0, room - 1).trimEnd()}…`}`;
}

/** What the card says is done where: "Replaces: …", "After: …", "At the end". */
function whereLine(p: EditText): string {
  const at = p.targetWords ? `"${p.targetWords}"` : "a block";
  if (p.operation === "append") return "At the end of the document";
  if (p.operation === "insert_after") return `After ${at}`;
  return p.words.trim() ? `In place of ${at}` : `Takes out ${at}`;
}

export const editTextChange: ChangeSpec<EditText> = {
  tool: EDIT_TEXT_TOOL,
  title: "Change the document",
  schema: EditText,
  lines: (p) =>
    [
      p.title,
      whereLine(p),
      p.words.trim() && firstWords(p.words) ? `New words: ${firstWords(p.words)}` : null,
      "Saved as a new version, on your page at once; the page's Undo takes it back too",
    ].filter((l): l is string => l !== null),
  fields: [],
};
