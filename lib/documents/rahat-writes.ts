/**
 * The Rahat bar and a document's page, on the same screen, while Rahat
 * changes the document the person is editing (lib/agent/tools/documents.ts,
 * edit_text; docs/documents-plan.md: "a pending placeholder shows while the
 * helper writes; each edit is one transaction, saved as a version first, so
 * plain undo and capability 2's 30-minute rewind both work").
 *
 * The same holds for a sheet the person is editing, while Rahat types into
 * its cells or adds a chart (lib/agent/tools/sheets.ts, edit_cells and
 * add_chart; components/documents/sheet/SheetGrid.tsx holds its cells still),
 * and for a presentation, while Rahat changes its slides (lib/agent/tools/
 * slides.ts, edit_slides; components/documents/slides/SlidesEditor.tsx holds
 * its slides still).
 *
 * Rahat's change is made on the server, to the newest saved version, and
 * saved as the next one under the person's own lock. So before a question
 * goes from the bar (or a card's Approve or Undo that changes the page), the
 * page saves what the person typed and holds its words still while Rahat
 * answers: nothing typed then could be saved over Rahat's version, or be
 * lost under it. When that save fails, or takes too long, the bar does not
 * ask (and the card does not go ahead), so what was typed is never lost under
 * a change Rahat made to the older words. Once the answer ends the page lets go and, when Rahat
 * changed the document, shows the new version as one step Ctrl+Z takes back
 * (app/[school]/workspace/[documentId]/DocumentPage.tsx). The admin's page
 * for a layout in School set-up does the same with the layout's draft
 * (app/[school]/admin/documents/report-cards/[stage]/CardEditor.tsx), and
 * shows the draft Rahat made when it was showing another version. Any other
 * page hears nothing, and the bar asks at once.
 *
 * Browser events on the window, so the bar (components/app/rahat-chat.tsx,
 * rahat-card.tsx) and the page need not know each other.
 */

export const RAHAT_WRITING = "rahat:writing";
export const RAHAT_WROTE = "rahat:wrote";

/** How long the bar waits for the page to save before it gives up asking. */
export const SAVE_WAIT_MS = 8_000;

/** The changes whose card, once done or undone, changed the document on the page: a Workspace document, sheet or presentation, or a layout's draft in School set-up. */
export const PAGE_CHANGING_TOOLS: ReadonlySet<string> = new Set(["edit_text", "edit_cells", "add_chart", "edit_slides", "change_layout"]);

/** What the page adds to the event: its save, for the bar to wait on; it answers false when it could not save. */
export type WritingDetail = { waits: Promise<unknown>[] };
/** Whether Rahat changed the document, so the page reads its newest version. */
export type WroteDetail = { changed: boolean };

/**
 * Before Rahat answers, or a card that changes the page is decided: the page
 * open on a document being edited saves what is unsaved and holds its words
 * still. Answers whether it saved: true once its save is done (or when no
 * page holds anything), false when the save failed or took longer than
 * SAVE_WAIT_MS. On false the caller does not ask, and lets the page go with
 * releasePageAfterRahat(false), so the words typed stay on the page to be
 * saved once it can.
 */
export async function holdPageForRahat(target: EventTarget = window): Promise<boolean> {
  const detail: WritingDetail = { waits: [] };
  target.dispatchEvent(new CustomEvent<WritingDetail>(RAHAT_WRITING, { detail }));
  if (detail.waits.length === 0) return true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const saved = Promise.all(detail.waits.map((wait) => wait.then((ok) => ok !== false, () => false))).then((all) => all.every(Boolean));
  const late = new Promise<boolean>((done) => (timer = setTimeout(() => done(false), SAVE_WAIT_MS)));
  const ok = await Promise.race([saved, late]);
  clearTimeout(timer);
  return ok;
}

/** Once Rahat's answer ended: the page lets go, and shows Rahat's version when it changed the document. */
export function releasePageAfterRahat(changed: boolean, target: EventTarget = window): void {
  target.dispatchEvent(new CustomEvent<WroteDetail>(RAHAT_WROTE, { detail: { changed } }));
}
