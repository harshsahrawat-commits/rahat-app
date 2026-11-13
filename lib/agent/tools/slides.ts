/**
 * Rahat's changes to the Rahat presentation open on the person's screen (the
 * slides plan, section 9 of docs/documents-plan.md, pull request 6;
 * read_file and create_file read and make presentations in ./documents.ts):
 *
 * - edit_slides: "Add a slide about the Annual Day timings after the
 *   second", "Make the third slide's title shorter", "Hide the last slide",
 *   "Move the marks slide to the end": slides added, changed, deleted,
 *   moved, hidden and shown, up to ten changes in one call, all or none.
 *
 * It follows edit_text's settled rules (docs/documents-plan.md, "The
 * helper's four document tools"): only the presentation open on screen,
 * only while the person holds its lock, made at once and saved as a new
 * version with Undo for 30 minutes (../changes/slides.ts), and shown on the
 * page at once as one step Ctrl+Z takes back. A slide is changed or deleted
 * only while it still holds what Rahat read, by its fingerprint
 * (lib/slides/rahat.ts, changeDeck), so the person's typing since is never
 * written over. Rahat never adds a picture: a Picture and words slide keeps
 * its place for the person to fill.
 *
 * The reads are handed in, so the tests run without a database.
 */

import { z } from "zod";
import { checkDeck, type Deck } from "@/lib/slides/model";
import { CHANGES_MAX, changeDeck, pinChanges, slideIndex, type ChangeRefusal } from "@/lib/slides/rahat";
import { slideTitle } from "@/lib/slides/text";
import { CARD_WAITING } from "../cards";
import { DeckChangeInput, EDIT_SLIDES_TOOL, EditSlides, editSlidesChange, slideLabel } from "../changes/slides";
import type { StaffToolContext } from "./context";
import { documentOnScreen, REAL_DOCUMENT_READS, type DocumentReads } from "./documents";
import type { AnyRahatTool, RahatTool } from "./shape";

type EditSlidesInput = { changes: z.infer<typeof DeckChangeInput>[] };

/** What the model is told when the slides could not be changed as asked; `at` is the change's place in the call, from 1. */
export const SLIDES_NOT_CHANGED: Record<ChangeRefusal, (at: number) => string> = {
  changed: (n) => `The slide of change ${n} changed after you read it: the person may have typed on it. Read the presentation again with read_file, then make the change.`,
  no_fingerprint: (n) => `Change ${n} changes or deletes a slide: give its fingerprint from read_file.`,
  not_found: (n) => `Change ${n} names a slide that is not in the presentation. Name slides by their id from read_file, or "#3" for the third.`,
  no_slide: (n) => `Change ${n} needs the slide it changes: its id from read_file, or "#3".`,
  no_layout: (n) => `Change ${n} adds a slide: give its layout.`,
  last_slide: () => "A presentation keeps at least one slide.",
  too_many: () => `Make up to ${CHANGES_MAX} changes at a time.`,
  too_many_slides: () => "A presentation holds up to 100 slides.",
  box_words: (n) => `The words of change ${n} are longer than a box holds (3,000 characters). Make them shorter, or spread them over more slides.`,
  table: (n) => `The table of change ${n} is too large: up to 20 rows of 10 cells, each up to 500 characters.`,
  chart: (n) => `Change ${n}'s chart can't be drawn: give one number (or null) for each category, at most 60 categories and 8 sets of numbers, and a pie one set.`,
  notes: (n) => `The speaker notes of change ${n} are longer than a slide holds (5,000 characters).`,
  shape: () => "Rahat couldn't make those changes to the slides. Read the presentation again with read_file and write them again.",
};

/** The presentation open on screen, as the person may change it now, or what the model is told instead. */
async function deckOnScreen(
  ctx: StaffToolContext,
  reads: DocumentReads,
): Promise<{ ok: true; id: string; title: string; deck: Deck } | { ok: false; output: unknown; line: string }> {
  const id = documentOnScreen(ctx);
  if (!id) {
    return {
      ok: false,
      output: { notProposed: "You change only the presentation open on the person's screen, while they edit it. Ask them to open it and press Edit, or offer to make a new presentation with create_file." },
      line: "No presentation on screen",
    };
  }
  const view = await reads.document(ctx, id);
  if (!view || view.deletedAt) return { ok: false, output: { notProposed: "The person cannot open the presentation on their screen any more." }, line: "Can't open it" };
  if (view.kind === "document") return { ok: false, output: { notProposed: "The document on screen is not a presentation: change its words with edit_text." }, line: "Not a presentation" };
  if (view.kind === "sheet") return { ok: false, output: { notProposed: "The file on screen is a sheet, not a presentation: change its cells with edit_cells." }, line: "Not a presentation" };
  if (view.kind !== "slides") return { ok: false, output: { notProposed: "An uploaded file is not changed in Rahat. Offer to make a Rahat presentation from its words with create_file." }, line: "An uploaded file" };
  if (view.access === "view") return { ok: false, output: { notProposed: "The person may only read this presentation, so it is not changed." }, line: "Only for reading" };
  if (!view.lock?.byMe) {
    const who = view.lock ? `${view.lock.name} is editing it now, so it is not changed.` : "The person is not editing it now. Ask them to press Edit on the page, then ask again.";
    return { ok: false, output: { notProposed: who }, line: "Not being edited" };
  }
  const checked = checkDeck(view.body);
  if (!checked.ok) return { ok: false, output: { notProposed: "Rahat couldn't read this presentation's slides." }, line: "Couldn't read it" };
  return { ok: true, id, title: view.title, deck: checked.deck };
}

export function slidesTools(ctx: StaffToolContext, reads: DocumentReads = REAL_DOCUMENT_READS): AnyRahatTool[] {
  const editSlides: RahatTool<EditSlidesInput> = {
    name: EDIT_SLIDES_TOOL,
    does: "draft",
    description: `Changes the Rahat presentation open on the person's screen, while they are editing it: adds slides after one, changes a slide (its layout, title, subtitle, points, table, chart or speaker notes; a part you give null stays as it is), deletes, moves, hides or shows slides. Use it when the person asks you to add to, correct, shorten, reorder or tidy the slides they are working on: "add a slide about the timings after the second", "make the third slide's title shorter", "hide the last slide". Read the presentation with read_file first; name each slide by its id from read_file, or "#3" for the third slide as you read it, and give its fingerprint to change or delete it, so a slide the person changed since is never written over. Up to ${CHANGES_MAX} changes per call, made in order, all or none; slides added after the same slide come in the order you give them. Write points as short lines, a line each, a sub-point set in by two spaces; put a chart's or a table's numbers in only from a tool's read (marks, attendance) or the person's words, never made up. You never add a picture: a Picture and words slide keeps its picture's place for the person. It is saved at once as a new version and shows on their page at once, with Undo on its card for 30 minutes (the page's own Undo, Ctrl+Z or ⌘Z on a Mac, takes it back too); its result gives the added and changed slides' ids and fingerprints, for another change. Only the presentation open on screen, never another. Never share, send or delete it.`,
    input: z.object({
      changes: z.array(DeckChangeInput).min(1).max(CHANGES_MAX).describe("The changes, in the order they are made"),
    }),
    async run(input) {
      const open = await deckOnScreen(ctx, reads);
      if (!open.ok) return { output: open.output, line: open.line };
      // Made once here, so a change that can't be made is refused before the card; made again on the newest version when the card is carried out.
      const tried = changeDeck(open.deck, input.changes);
      if (!tried.ok) return { output: { notProposed: SLIDES_NOT_CHANGED[tried.why](tried.at + 1) }, line: tried.why === "changed" ? "A slide changed since" : "Couldn't change the slides" };
      const changes = pinChanges(open.deck, input.changes);
      const labels = changes.map((c) => {
        if (c.action === "add") return (c.title ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
        const i = c.slide === null ? -1 : slideIndex(open.deck, c.slide);
        return i === -1 ? "" : slideLabel(i + 1, slideTitle(open.deck.slides[i]!));
      });
      const proposal: EditSlides = { documentId: open.id, title: open.title, changes, labels };
      return {
        // Made at once, so the socket replaces this with what came of it, and the slides' ids and fingerprints.
        output: { waiting: CARD_WAITING },
        line: "Slides to change",
        card: { tool: EDIT_SLIDES_TOOL, title: editSlidesChange.title, proposal, cannotUndo: false, setAtOnce: true },
      };
    },
  };

  return [editSlides];
}
