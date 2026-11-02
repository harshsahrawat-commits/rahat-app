/**
 * The Workspace's words: its refusals and the checks that come before
 * anything is sent, for the staff actions (app/actions/documents.ts). The
 * screens that show them come next (the documents' core, pull requests 3 and
 * 4); the words are settled here so every screen says the same thing.
 */

import type { DocumentsRefusal } from "./operations";
import type { DownloadKind } from "./print/downloads";
import { COMMENT_MAX, DELETED_DAYS, TITLE_MAX, UPLOADS_AT_ONCE, VERSION_NAME_MAX, type ShareAccess, type UploadProblem } from "./rules";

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
    idle: "You stopped editing after 10 minutes without typing, so a colleague can edit. Edit to carry on.",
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

/** The Workspace's pages (app/[school]/workspace): the list and the document page. */
export const WORKSPACE_WORDS = {
  title: "Workspace",
  intro: "Your documents and files, and those colleagues share with you. Only you and the people you share with can open them.",
  newDocument: "New document",
  untitled: "Untitled document",
  tabs: { mine: "My documents", shared: "Shared with me", deleted: "Deleted" },
  tabsLabel: "Which documents",
  find: "Find a document by its name",
  columns: { name: "Name", changed: "Last changed", sharedWith: "Shared with", owner: "Owner", deleted: "Deleted", actions: "What you can do" },
  upload: "Uploaded file",
  template: "Template",
  notShared: "Not shared",
  none: {
    mine: "No documents yet. New document starts one on an A4 page.",
    shared: "Nothing shared with you yet. When a colleague shares a document with you, it appears here.",
    deleted: `Nothing deleted in the last ${DELETED_DAYS} days.`,
    found: "No document has that in its name.",
  },
  footnote: `Newest change first. A deleted document waits under Deleted for ${DELETED_DAYS} days, so it can be put back.`,
  share: "Share",
  delete: "Delete",
  deleteSure: "Delete it?",
  deleteYes: "Yes, delete",
  keep: "Keep it",
  restore: "Put it back",
  open: "Open",
  // The document page.
  back: "Workspace",
  rename: "Rename",
  renameLabel: "The document's name",
  saveName: "Save name",
  cancel: "Cancel",
  doneEditing: "Done editing",
  edit: "Edit",
  youEdit: "You are editing. Colleagues can read and comment.",
  viewOnly: "You can read and comment. Ask the owner if you need to edit.",
  saveAsCopy: "Save as a copy",
  copySaved: "Saved as a copy in your Workspace.",
  openCopy: "Open the copy",
  takeOver: "Take over",
  takeOverSure: (name: string) =>
    `Take over from ${name}? Everything they saved stays, and they will see that you took over. Anything they typed in the last few seconds stays on their screen for them to keep as a copy.`,
  takeOverYes: "Yes, take over",
  deletedBanner: "This document is in the Deleted list. Put it back to edit it.",
  deletedNotYours: "This document is in the Deleted list. Only its owner can put it back.",
  editingNow: (name: string) => `${name} is editing this document. You can read it and comment; it updates as they save.`,
  opening: "Opening it for editing…",
  showNewest: "Show the newest",
  openFile: "Open the file",
  fileNote: "An uploaded file is kept as it is. Open it to read it.",
  panelLabel: "Comments and versions",
  comments: "Comments",
  versions: "Versions",
  versionsIntro: "Rahat keeps a version each time the document is saved. Name one to find it again.",
  nameVersion: "Name this version",
  nameVersionLabel: "A name for this version",
  onScreen: "On screen",
  named: "Named",
  lookAtIt: "Look at it",
  lookingNow: "Looking at it",
  lookingAt: (when: string, name: string | null = null) =>
    name ? `You are looking at the version "${name}", saved ${when}.` : `You are looking at the version of ${when}.`,
  backToNewest: "Back to the newest",
  bringBack: "Bring this version back",
  broughtBack: "That version is now the newest. The one before it is kept in Versions.",
  noComments: "No comments yet.",
  noOpenComments: "No open comments.",
  onWords: (quote: string) => `On "${quote}"`,
  wholeDocument: "Comment on the whole document instead",
  addComment: "Add a comment",
  commentHint: "Select words in the page to comment on them, or write about the whole document.",
  comment: "Comment",
  reply: "Reply",
  replyLabel: "Your reply",
  sendReply: "Send reply",
  resolve: "Resolve",
  resolved: (n: number) => (n === 1 ? "1 resolved comment" : `${n} resolved comments`),
  // Sharing.
  shareTitle: (title: string) => `Share "${title}"`,
  addColleague: "Add a colleague by name",
  noColleague: "No colleague has that name.",
  access: { view: "Can view", edit: "Can edit" } satisfies Record<ShareAccess, string>,
  accessLabel: "What they can do",
  whoCanOpen: "People who can open it",
  ownerWord: "Owner",
  remove: "Remove",
  shareNote: "Only your school's current staff can be added. They find it under Shared with me. No parent, and nobody else, can open it.",
  done: "Done",
  you: "You",
} as const;

/**
 * The document page's Download menu and what the download route answers
 * (app/api/documents/[documentId]/download/route.ts; the documents' core,
 * pull request 5).
 */
export const DOWNLOAD_WORDS = {
  menu: "Download",
  kinds: {
    pdf: { label: "PDF", note: "To print or send" },
    docx: { label: "Word", note: "To edit on a computer" },
    txt: { label: "Plain text", note: "The words only" },
  } satisfies Record<DownloadKind, { label: string; note: string }>,
  newest: "The newest saved version.",
  preparing: "Preparing the file…",
  signIn: "Your sign-in has ended. Sign in again, then try once more.",
  gone: "This document is not there any more, or you cannot open it.",
  upload: "An uploaded file is kept as it is. Open the file to read or save it.",
  deleted: "This document is in the Deleted list. Put it back to download it.",
  tooMany: "Too many downloads at once. Wait a moment, then try again.",
  failed: "Rahat could not make the file just now. Try again in a moment.",
} as const;

const IST_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" });
const dayInIndia = (at: Date) => IST_DAY.format(at);
const TIME = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", hour12: true });
const DAY_MONTH = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", weekday: "long", day: "numeric", month: "long" });
const DAY_MONTH_YEAR = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", day: "numeric", month: "long", year: "numeric" });

/** "Today, 10:42 am", "Yesterday, 4:15 pm", "Thursday, 29 October", or "29 October 2025", in India's time. */
export function whenInWords(iso: string, now: Date = new Date()): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return "";
  const day = dayInIndia(at);
  const today = dayInIndia(now);
  const time = TIME.format(at).toLowerCase();
  if (day === today) return `Today, ${time}`;
  if (day === dayInIndia(new Date(now.getTime() - 86_400_000))) return `Yesterday, ${time}`;
  if (day.slice(0, 4) === today.slice(0, 4)) return DAY_MONTH.format(at).replace(/^(\w+) /, "$1, ");
  return DAY_MONTH_YEAR.format(at);
}
