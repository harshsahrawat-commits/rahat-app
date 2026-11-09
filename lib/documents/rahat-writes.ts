/**
 * The Rahat bar and a document's page, on the same screen, while Rahat
 * changes the document the person is editing (lib/agent/tools/documents.ts,
 * edit_text; docs/documents-plan.md: "a pending placeholder shows while the
 * helper writes; each edit is one transaction, saved as a version first, so
 * plain undo and capability 2's 30-minute rewind both work").
 *
 * Rahat's change is made on the server, to the newest saved version, and
 * saved as the next one under the person's own lock. So before a question
 * goes from the bar (or a card's Approve or Undo that changes the page), the
 * page saves what the person typed and holds its words still while Rahat
 * answers: nothing typed then could be saved over Rahat's version, or be
 * lost under it. Once the answer ends the page lets go and, when Rahat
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

/** How long the bar waits for the page to save before it asks anyway. */
export const SAVE_WAIT_MS = 4_000;

/** The changes whose card, once done or undone, changed the document on the page: a Workspace document, or a layout's draft in School set-up. */
export const PAGE_CHANGING_TOOLS: ReadonlySet<string> = new Set(["edit_text", "change_layout"]);

/** What the page adds to the event: its save, for the bar to wait on. */
export type WritingDetail = { waits: Promise<unknown>[] };
/** Whether Rahat changed the document, so the page reads its newest version. */
export type WroteDetail = { changed: boolean };

/**
 * Before Rahat answers, or a card that changes the page is decided: the page
 * open on a document being edited saves what is unsaved and holds its words
 * still. Settles once that save is done, or after SAVE_WAIT_MS.
 */
export async function holdPageForRahat(target: EventTarget = window): Promise<void> {
  const detail: WritingDetail = { waits: [] };
  target.dispatchEvent(new CustomEvent<WritingDetail>(RAHAT_WRITING, { detail }));
  if (detail.waits.length === 0) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([Promise.allSettled(detail.waits), new Promise((done) => (timer = setTimeout(done, SAVE_WAIT_MS)))]);
  clearTimeout(timer);
}

/** Once Rahat's answer ended: the page lets go, and shows Rahat's version when it changed the document. */
export function releasePageAfterRahat(changed: boolean, target: EventTarget = window): void {
  target.dispatchEvent(new CustomEvent<WroteDetail>(RAHAT_WROTE, { detail: { changed } }));
}
