// Where the cursor stands when a page opens (the Mac check of the documents'
// core, pull request 7a, 2 November 2026). ProseMirror opens a page whose
// first block is the letterhead with the letterhead itself selected. A key
// pressed before the browser has reported a click in the page (End or Home
// straight after the click) then acts on that selection, and the next letter
// typed replaces the whole letterhead. So a page opens with the cursor at the
// start of its first line of text instead. A page with no line of text keeps
// ProseMirror's own choice.

import type { Node as PmNode } from "@tiptap/pm/model";
import { Selection } from "@tiptap/pm/state";

/** The cursor at the start of the page's first line of text, or null when it has none. */
export function openingSelection(doc: PmNode): Selection | null {
  return Selection.findFrom(doc.resolve(0), 1, true);
}
