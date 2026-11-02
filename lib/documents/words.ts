/**
 * The Workspace's words: its refusals and the checks that come before
 * anything is sent, for the staff actions (app/actions/documents.ts). The
 * screens that show them come next (the documents' core, pull requests 3 and
 * 4); the words are settled here so every screen says the same thing.
 */

import type { DocumentsRefusal } from "./operations";
import { COMMENT_MAX, TITLE_MAX, UPLOADS_AT_ONCE, VERSION_NAME_MAX, type UploadProblem } from "./rules";

/**
 * The same words as COULDNT_REACH in lib/supabase/access.ts, written out
 * here because the editor's saving line shows them in the browser, and that
 * file reads the server's cookies (a test keeps the two the same).
 */
export const COULDNT_REACH = "Couldn't reach Rahat just now. Try again.";

export const DOCUMENTS_WORDS = {
  signIn: "Your sign-in has ended. Sign in again, then try once more.",
  title: `A title is 1 to ${TITLE_MAX} characters.`,
  versionName: `A version's name is up to ${VERSION_NAME_MAX} characters.`,
  comment: `A comment is 1 to ${COMMENT_MAX.toLocaleString("en-IN")} characters.`,
  anchor: "That comment's place in the document doesn't look right. Select the words again.",
  body: "This document couldn't be read. Reload the page and try again.",
  picture: "A picture in this document isn't one Rahat can keep. Remove it, then add it again with Picture.",
  person: "Pick a colleague from the list.",
  access: "Choose whether they can view or edit.",
  gone: "That document isn't in your Workspace any more.",
  version: "That version isn't there any more. Reload the page.",
  uploadStart: "Couldn't start the upload. Try again.",
  uploadArrived: "That file didn't finish uploading. Try it again.",
  unavailable: "Uploads are switched off just now. Try again later.",
  fileGone: "That file isn't there any more.",
  upload: {
    none: "Choose a file first.",
    too_many: `Upload up to ${UPLOADS_AT_ONCE} files at a time.`,
    type: "Rahat takes PDF, pictures (JPEG, PNG or WebP), Word, Excel, PowerPoint, text and CSV files.",
    size: "A file can be up to 25 MB.",
    empty: "That file is empty.",
  } satisfies Record<UploadProblem, string>,
  /** The line beside the document's title while it is edited (lib/documents/saving.ts). */
  saving: {
    unsaved: "Not saved yet",
    saving: "Saving…",
    retrying: "Couldn't reach Rahat. Trying again; keep this page open so nothing is lost.",
    stale: "Someone saved this document after you opened it. Your changes are still here: save them as a copy, so nothing is lost.",
    taken_over: "Someone else took over this document. Your changes since the last save are still here: save them as a copy.",
    gone: "This document was deleted or is no longer shared with you. Your changes are still on this page: save them as a copy.",
  },
  refusals: {
    not_staff: "Only the school's current staff work with its documents.",
    title: `A title is 1 to ${TITLE_MAX} characters.`,
    kind: "An uploaded file is viewed in Rahat, not edited. Make a Rahat document from it to edit.",
    not_found: "That document isn't in your Workspace any more.",
    no_access: "You can't do that to this document. Ask its owner.",
    locked: "Someone else is editing this document just now.",
    not_locked: "Your turn to edit has ended. Tap Edit to carry on.",
    stale: "Someone saved this document after you opened it. Save yours as a copy, so nothing is lost.",
    body: "This document is too large to save. Split it into two.",
    share: "A document is shared, to view or to edit, with the school's current staff only.",
    comment: `A comment is 1 to ${COMMENT_MAX.toLocaleString("en-IN")} characters, on this document.`,
    deleted: "This document is in the Deleted list. Restore it first.",
    file: "That file isn't one you uploaded here, or it hasn't finished uploading.",
    not_admin: "Only the school's admin can do this.",
    try_again: COULDNT_REACH,
  } satisfies Record<DocumentsRefusal, string>,
} as const;

/** "Saved at 10:42 am", in India's time. */
export function savedAtWords(at: Date | null): string {
  if (!at) return "Saved";
  const time = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", hour12: true }).format(at);
  return `Saved at ${time.toLowerCase()}`;
}
