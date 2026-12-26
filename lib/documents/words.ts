/**
 * The Workspace's words: its refusals and the checks that come before
 * anything is sent, for the staff actions (app/actions/documents.ts). The
 * screens that show them come next (the documents' core, pull requests 3 and
 * 4); the words are settled here so every screen says the same thing.
 */

import type { DocumentsRefusal } from "./operations";
import type { DownloadKind } from "./print/downloads";
import { PDF_PAGES_SHOWN, PDF_TYPE } from "./reading/kinds";
import { COMMENT_MAX, DELETED_DAYS, TITLE_MAX, UPLOADS_AT_ONCE, VERSION_NAME_MAX, type ShareAccess, type UploadProblem } from "./rules";
import { SCHOOL_DOCUMENT_KIND_NAMES } from "./school-documents";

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
  /** A sheet's cells that fail the check before saving (lib/sheets/model.ts). */
  sheetBody: "This sheet couldn't be read. Reload the page and try again.",
  /** A presentation's slides that fail the check before saving (lib/slides/model.ts). */
  deckBody: "This presentation couldn't be read. Reload the page and try again.",
  /** The school's slide template (the slides plan, pull request 7): gone, or set by someone who may not. */
  noSlidesTemplate: "The school's slide template isn't there any more. Start a blank presentation instead.",
  slidesTemplateNotAllowed: "Only the school's admin or principal chooses its slide template.",
  slidesTemplateNotYours: "The school's slide template is one of your own presentations, and not one in the Deleted list.",
  picture: "A picture in this document isn't one Rahat can keep. Remove it, then add it again with Picture.",
  person: "Pick a colleague from the list.",
  access: "Choose whether they can view or edit.",
  gone: "That document isn't in your Workspace any more.",
  version: "That version isn't there any more. Reload the page.",
  uploadStart: "Couldn't start the upload. Try again.",
  uploadArrived: "That file didn't finish uploading. Try it again.",
  unavailable: "Uploads are switched off just now. Try again later.",
  fileGone: "That file isn't there any more.",
  /** New document from one of the school's documents in use (the owner's answer 2a, 3 November 2026). */
  format: {
    gone: "That document isn't in use any more. Reload the page and choose again.",
    child: "Choose a child first.",
    term: "Choose a term first.",
    childGone: "Rahat couldn't find that child. Choose again.",
    noPlace: "That child has no place on the school's register yet. Choose another child.",
    /** The new document's name: the school's document, and the child it is filled for. */
    title: (name: string, child: string | null) => (child ? `${name}, ${child}` : name),
  },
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
    waiting: "This document was sent to be issued, so it can't be changed now. Your changes since the last save are still here: save them as a copy.",
    signing:
      "This document was sent for signing, so it can't be changed while signatures are collected. Your changes since the last save are still here: save them as a copy.",
  },
  refusals: {
    not_staff: "Only the school's current staff work with its documents.",
    title: `A title is 1 to ${TITLE_MAX} characters.`,
    kind: "An uploaded file is viewed in Rahat, not edited. Press Make document to edit it.",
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
    waiting: "This document is waiting to be issued, so it can't be changed. Press Take back to change it.",
    signing: "This document was sent for signing, so it can't be changed while signatures are collected. To change it, withdraw the signing and send the new version.",
    picture: "A picture on these slides isn't one you can open. Remove it, then add it again from your computer or your Workspace.",
    letter_being_written: "Someone else is now writing a relieving letter about this person, so this one can't come back. Ask them to share theirs with you.",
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
  /** A Rahat sheet (migration 20261110090000): the button, a new one's name, and its row's label. */
  newSheet: "New sheet",
  untitledSheet: "Untitled sheet",
  sheet: "Sheet",
  /** A Rahat presentation (migration 20261112200000): the button, a new one's name, and its row's label. */
  newPresentation: "New presentation",
  untitledPresentation: "Untitled presentation",
  presentation: "Presentation",
  /**
   * New presentation when the school has a slide template (the slides plan,
   * pull request 7): a blank one or the school's, as Google Slides offers a
   * blank deck beside the organisation's templates.
   */
  presentationFrom: "Start a presentation from",
  presentationFromHint: "A blank presentation, or the school's slide template that every member of staff starts from.",
  blankPresentation: "Blank slides",
  schoolSlidesTemplate: "School template",
  schoolSlidesTemplateHint: "Its slides, words and pictures, in a copy that is yours",
  /** On the admin's or the principal's own presentation: making it the school's template, or no longer. */
  makeSlidesTemplate: "Make template",
  makeSlidesTemplateHint: "Every member of staff can then start a new presentation from a copy of it. A change here changes what they start from.",
  slidesTemplateBanner: "This is the school's slide template. New presentation offers every member of staff a copy of it, and a change here changes what they start from.",
  stopSlidesTemplate: "Remove template",
  tabs: { mine: "My documents", shared: "Shared with me", deleted: "Deleted" },
  tabsLabel: "Which documents",
  find: "Find a document by its name",
  columns: { name: "Name", changed: "Last changed", sharedWith: "Shared with", owner: "Owner", deleted: "Deleted", actions: "What you can do" },
  upload: "Uploaded file",
  template: "Template",
  notShared: "Not shared",
  none: {
    mine: "No documents yet. New document starts one on an A4 page, New sheet a grid like Excel's, and New presentation slides like PowerPoint's; Upload files brings in your PDF, Word, Excel and PowerPoint files.",
    shared: "Nothing shared with you yet. When a colleague shares a document with you, it appears here.",
    deleted: `Nothing deleted in the last ${DELETED_DAYS} days.`,
    found: "No document has that in its name.",
  },
  footnote: `Newest change first. A deleted document waits under Deleted for ${DELETED_DAYS} days, so it can be put back.`,
  share: "Share",
  delete: "Delete",
  deleteNote: `It waits under Deleted for ${DELETED_DAYS} days, so it can be put back.`,
  restore: "Restore",
  open: "Open",
  // The document page.
  back: "Workspace",
  rename: "Rename",
  renameLabel: "Name",
  saveName: "Save name",
  cancel: "Cancel",
  doneEditing: "Done editing",
  edit: "Edit",
  youEdit: "You are editing. Colleagues can read and comment.",
  /** While Rahat answers a question asked on this page, the words are held still (lib/documents/rahat-writes.ts). */
  rahatAnswering: "Rahat is answering. You can type again as soon as it finishes.",
  viewOnly: "You can read and comment. Ask the owner if you need to edit.",
  saveAsCopy: "Save copy",
  copySaved: "Saved as a copy in your Workspace.",
  openCopy: "Open copy",
  saveAsTemplate: "Save template",
  templateSaved: "Saved as a template in My documents. New document offers it to start from.",
  openTemplate: "Open template",
  templateBanner: "This is a template. New document offers it to start from, and a change here changes the template.",
  startFrom: "Start from",
  startFromHint: "A blank page, one of your templates and those shared with you, or one of the school's documents.",
  blankPage: "Blank page",
  yourTemplate: "Your template",
  theirTemplate: (name: string) => `${name}'s template`,
  templates: "Templates",
  schoolDocuments: "The school's documents",
  /** Starting from one of the school's documents that names a child: which child, and which term when the page needs one. */
  fromFormat: {
    heading: (name: string) => `${name}: for which child?`,
    headingTerm: (name: string) => `${name}: for which child and term?`,
    intro:
      "Rahat fills in the child's details you can already see, and the school's own. Anything Rahat doesn't keep, or you can't see, says No record yet, for you to fill in. The document opens in My documents.",
    child: "Child",
    childHint: "Type part of a name, or an admission number.",
    searching: "Looking…",
    noMatch: "No child matches that.",
    more: "More children match. Type more of the name.",
    otherChild: "Change child",
    where: { never: "Not placed yet", joins: (label: string) => `Joins ${label}`, last: (label: string) => `Last in ${label}` },
    term: "Term",
    termNoMarks: (name: string) => `${name} (no marks yet)`,
    noTerms: "This document needs a term, and the current session has none yet. Ask the school's admin to add them in School set-up › Session.",
    make: "Make it",
    cancel: "Cancel",
  },
  takeOver: "Take over",
  takeOverSure: (name: string) =>
    `Take over from ${name}? Everything they saved stays, and they will see that you took over. Anything they typed in the last few seconds stays on their screen for them to keep as a copy.`,
  takeOverYes: "Take over",
  deletedBanner: "This document is in the Deleted list. Restore it to edit it.",
  deletedNotYours: "This document is in the Deleted list. Only its owner can restore it.",
  editingNow: (name: string) => `${name} is editing this document. You can read it and comment; it updates as they save.`,
  opening: "Opening it for editing…",
  showNewest: "Show newest",
  openFile: "Open file",
  fileNote: "An uploaded file is kept as it is. Open it to read it.",
  panelLabel: "Comments and versions",
  comments: "Comments",
  versions: "Versions",
  versionsIntro: "Rahat keeps a version each time the document is saved. Name one to find it again.",
  versionsIntroSheet: "Rahat keeps a version each time the sheet is saved. Name one to find it again.",
  versionsIntroSlides: "Rahat keeps a version each time the presentation is saved. Name one to find it again.",
  nameVersion: "Name version",
  nameVersionLabel: "Version name",
  onScreen: "On screen",
  named: "Named",
  lookAtIt: "Preview",
  lookingNow: "Previewing",
  lookingAt: (when: string, name: string | null = null) =>
    name ? `You are looking at the version "${name}", saved ${when}.` : `You are looking at the version of ${when}.`,
  backToNewest: "Newest",
  bringBack: "Restore",
  broughtBack: "That version is now the newest. The one before it is kept in Versions.",
  noComments: "No comments yet.",
  noOpenComments: "No open comments.",
  onWords: (quote: string) => `On "${quote}"`,
  wholeDocument: "Whole document",
  addComment: "Add comment",
  commentHint: "Select words in the page to comment on them, or write about the whole document.",
  wholeSheet: "Whole sheet",
  commentHintSheet: "Select cells to comment on them, or write about the whole sheet.",
  wholePresentation: "Whole presentation",
  commentHintSlides: "Your comment is about the slide in view, or the whole presentation.",
  comment: "Comment",
  reply: "Reply",
  replyLabel: "Your reply",
  sendReply: "Send reply",
  resolve: "Resolve",
  resolved: (n: number) => `Resolved (${n})`,
  // Sharing.
  shareTitle: (title: string) => `Share "${title}"`,
  addColleague: "Add colleague",
  noColleague: "No colleague has that name.",
  access: { view: "Can view", edit: "Can edit" } satisfies Record<ShareAccess, string>,
  accessLabel: "What they can do",
  whoCanOpen: "People who can open it",
  ownerWord: "Owner",
  remove: "Remove",
  shareNote: "Only your school's current staff can be added. They find it under Shared with me. No parent, and nobody else, can open it.",
  /**
   * "@" and a colleague's name in a document (audit F-272, Harsh, 5 December 2026): the list's name, the
   * owner's share step, what it says once shared, and what a colleague who does not own it is told.
   */
  mentionList: "Colleagues",
  mentionAsk: (name: string) => `Share with ${name}?`,
  mentionAskNote: (name: string) => `It isn't shared with ${name} yet. Once you share it, they find it under Shared with me.`,
  mentionNotNow: "Not now",
  mentionShared: (name: string) => `Shared with ${name}. They find it under Shared with me.`,
  mentionOwnerOnly: (owner: string, name: string) => `Only ${owner}, who owns this document, can share it with ${name}.`,
  mentionClose: "Close",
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
    xlsx: { label: "Excel", note: "Every tab, with formulas and charts" },
    csv: { label: "CSV", note: "This tab's cells, as they show" },
    pptx: { label: "PowerPoint", note: "To edit or present on a computer" },
  } satisfies Record<DownloadKind, { label: string; note: string }>,
  newest: "The newest saved version.",
  preparing: "Preparing…",
  signIn: "Your sign-in has ended. Sign in again, then try once more.",
  gone: "This document is not there any more, or you cannot open it.",
  kind: "Rahat does not make that kind of file. Reload the page, then choose from the Download menu.",
  upload: "An uploaded file is kept as it is. Press Open file to read or save it.",
  sheet: "A sheet downloads as an Excel or CSV file.",
  document: "A document downloads as a PDF or Word file.",
  slides: "A presentation downloads as a PowerPoint file or a PDF.",
  allHidden: "Every slide in this presentation is hidden. Show a slide to download it as a PDF.",
  deleted: "This document is in the Deleted list. Restore it to download it.",
  tooMany: "Too many downloads at once. Wait a moment, then try again.",
  failed: "Rahat could not make the file just now. Try again in a moment.",
} as const;

/** "Page 2", "Pages 2 and 5", "Pages 2 to 9": pages in a row are said as one run. */
function pageList(pages: number[]): string {
  const runs: [number, number][] = [];
  for (const p of pages) {
    const last = runs[runs.length - 1];
    if (last && p === last[1] + 1) last[1] = p;
    else runs.push([p, p]);
  }
  const said = runs.flatMap(([a, b]) => (a === b ? [`${a}`] : b === a + 1 ? [`${a}`, `${b}`] : [`${a} to ${b}`]));
  const all = said.length > 1 ? `${said.slice(0, -1).join(", ")} and ${said[said.length - 1]}` : said[0];
  return `${pages.length === 1 ? "Page" : "Pages"} ${all}`;
}

/**
 * Uploading files into the Workspace and reading them there (the documents'
 * core, pull request 6): the Upload button, the file's page, and what the
 * preview route answers (app/api/documents/[documentId]/preview/route.ts).
 */
export const FILE_WORDS = {
  upload: "Upload files",
  uploadHint: `PDF, pictures, Word, Excel, PowerPoint, text and CSV files, up to 25 MB each and ${UPLOADS_AT_ONCE} at a time.`,
  dropHere: "Drop the files here to upload them",
  uploading: (done: number, total: number) => `Uploading ${done} of ${total}…`,
  uploaded: (n: number) => (n === 1 ? "1 file uploaded. It is in My documents." : `${n} files uploaded. They are in My documents.`),
  failedFile: (name: string, error: string) => `${name}: ${error}`,
  // The file's page.
  opening: "Opening the file…",
  openFile: "Open file",
  saveCopy: "Save copy",
  old: "Rahat can't show this older kind of file. Press Open file to read it on your computer.",
  unreadable: "Rahat couldn't read this file. It may be damaged, or not the kind its name says. Press Open file to try it on your computer.",
  askPassword: "This PDF is locked. Type its password to read it here.",
  wrongPassword: "That password didn't open the PDF. Type it again.",
  locked: "This PDF is locked with a password, so its pages aren't shown here.",
  too_large: "This file is too large to show here. Press Open file to read it.",
  failed: "Couldn't show the file just now. Try again in a moment.",
  tryAgain: "Try again",
  page: (n: number, total: number) => `Page ${n} of ${total}`,
  pagesShown: (shown: number, total: number) => `Showing the first ${shown} of ${total} pages. Press Open file for the rest.`,
  wordNote: "How this Word file reads in Rahat. Press Open file to see it exactly as Word shows it.",
  picturesLeftOut: (n: number) =>
    n === 1 ? "1 picture in the file couldn't be shown here; it is still in the file." : `${n} pictures in the file couldn't be shown here; they are still in the file.`,
  sheetsLabel: "Sheets",
  emptySheet: "This sheet is empty.",
  rowsShown: (shown: number, total: number) => `Showing the first ${shown.toLocaleString("en-IN")} of ${total.toLocaleString("en-IN")} rows. Press Open file for all of them.`,
  columnsShown: (shown: number, total: number) => `Showing the first ${shown} of ${total} columns.`,
  moreSheets: (n: number) => (n === 1 ? "1 more sheet is in the file." : `${n} more sheets are in the file.`),
  slidesNote: "The words on each slide. Press Open file to see the slides as they look.",
  slide: (n: number) => `Slide ${n}`,
  emptySlide: "No words on this slide.",
  moreSlides: (n: number) => (n === 1 ? "1 more slide is in the file." : `${n} more slides are in the file.`),
  textCut: "Showing the first part of this file. Press Open file for the rest.",
  makeDocument: "Make document",
  makeNote: "Press Make document to edit, share and download it in Rahat. This file stays as it is, beside it.",
  notWord: "Only a Word file (.docx) can be made into a Rahat document.",
  notYourUpload: "Only the person who uploaded this file can make a Rahat document from it. Press Open file, save it, and upload your own copy.",
  wordTooLarge: "This Word file is too large for one Rahat document. Split it into two in Word, then upload each part.",
  // A PDF made into a document (audit F-271), read in the person's own browser.
  makePdfNote: "Press Make document to edit this PDF's words in Rahat. Fonts, colours and drawn shapes don't come across. This file stays as it is, beside it.",
  notPdf: "Only a PDF can be made into a Rahat document this way.",
  readingPage: (page: number, pages: number) => (pages === 0 ? "Opening the PDF…" : `Reading page ${page} of ${pages}…`),
  readingLabel: "Pages read",
  savingPdf: "Saving the document…",
  stop: "Stop",
  stopped: "Stopped. No document was made.",
  pdfProblems: {
    locked: "This PDF is locked with a password. Open it with its password, save a copy without one, then upload that copy.",
    unreadable: "Rahat couldn't read this PDF. It may be damaged. Press Open file to try it on your computer.",
    too_long: `This PDF has more than ${PDF_PAGES_SHOWN} pages. Split it into smaller PDFs, then upload each part.`,
    scan: "This PDF's pages are photos or scans, so it has no words to edit. Ask for the original Word file, or type it into a new document.",
    scrambled: "The letters in this PDF don't read out right, as in many Hindi PDFs, so Rahat would get its words wrong. Ask for the original Word file, or type it into a new document.",
    empty: "This PDF has nothing on its pages to edit.",
    unreachable: COULDNT_REACH,
    too_large: "This PDF is too large for one Rahat document. Split it into two, then upload each part.",
  },
  documentMade: "The Rahat document is made, with this PDF kept beside it.",
  scanPages: (pages: number[]) =>
    pages.length === 1 ? `Page ${pages[0]} is a photo or a scan, so its words can't be edited. It is in the document as a picture.` : `${pageList(pages)} are photos or scans, so their words can't be edited. They are in the document as pictures.`,
  scrambledPages: (pages: number[]) =>
    pages.length === 1
      ? `The letters on page ${pages[0]} don't read out right, so its words can't be edited. It is in the document as a picture.`
      : `The letters on ${pageList(pages).toLowerCase()} don't read out right, so their words can't be edited. They are in the document as pictures.`,
  scannerPages: (pages: number[]) => `The words of ${pageList(pages).toLowerCase()} were read by a scanner. Check them against the PDF before you use them.`,
  overPicturePages: (pages: number[]) =>
    pages.length === 1
      ? `Page ${pages[0]} has a few words over a picture of the whole page. The document has both the words and the picture, so delete the one you don't need.`
      : `${pageList(pages)} have a few words over a picture of the whole page. The document has both the words and the pictures, so delete the ones you don't need.`,
  overPictureLostPages: (pages: number[]) =>
    pages.length === 1
      ? `Page ${pages[0]} has a few words over a picture of the whole page. The document has the words, but the picture couldn't be kept. It is only in the PDF.`
      : `${pageList(pages)} have a few words over a picture of the whole page. The document has the words, but the pictures couldn't be kept. They are only in the PDF.`,
  partlyPages: (pages: number[]) => `Some words or signs on ${pageList(pages).toLowerCase()} are not as they are printed, such as words struck out or set at a slant. Check them against the PDF.`,
  pagesLeftOut: (pages: number[]) =>
    pages.length === 1
      ? `Page ${pages[0]} can't be edited, and its picture couldn't be kept. It is only in the PDF.`
      : `${pageList(pages)} can't be edited, and their pictures couldn't be kept. They are only in the PDF.`,
  pdfPicturesLeftOut: (n: number) => (n === 1 ? "1 picture stayed in the PDF: it stands behind the words, or couldn't be kept." : `${n} pictures stayed in the PDF: they stand behind the words, or couldn't be kept.`),
  openDocument: "Open document",
  makeSheet: "Make sheet",
  makeSheetNote:
    "Press Make sheet to edit, share and download this file in Rahat. Its values, the formulas Rahat knows, number formats, tabs and column widths come across; charts and colours do not. This file stays as it is, beside it.",
  notSheet: "Only an Excel file (.xlsx) or a CSV file can be made into a Rahat sheet.",
  sheetTooLarge: "This file is too large for one Rahat sheet. Split it into smaller files in Excel, then upload each one.",
  sheetMade: "The Rahat sheet is made, with this file kept beside it.",
  tabsLeftOut: (n: number) =>
    n === 1 ? "1 worksheet stayed in the file: a hidden one, or one past the tenth." : `${n} worksheets stayed in the file: hidden ones, or ones past the tenth.`,
  linesLeftOut: "Rows past 1,000 and columns past AZ stayed in the file.",
  formulasAsValues: (n: number) =>
    n === 1
      ? "1 formula Rahat doesn't work out the same way kept its last result as a plain value."
      : `${n} formulas Rahat doesn't work out the same way kept their last results as plain values.`,
  cellsCut: (n: number) => (n === 1 ? "1 cell longer than 5,000 characters was cut there." : `${n} cells longer than 5,000 characters were cut there.`),
  openSheet: "Open sheet",
  makeDeck: "Make slides",
  makeDeckNote:
    "Press Make slides to edit, present, share and download this file in Rahat. Its slides, titles, words, pictures, tables and speaker notes come across onto Rahat's layouts, in the school's look; its own design (backgrounds, colours, animations and drawn shapes), charts and videos do not. This file stays as it is, beside it.",
  notPowerPoint: "Only a PowerPoint file (.pptx) can be made into a Rahat presentation.",
  noSlides: "This PowerPoint file has no slides to bring across.",
  deckTooLarge: "This file is too large for one Rahat presentation. Split it into two in PowerPoint, then upload each part.",
  deckMade: "The Rahat presentation is made, with this file kept beside it.",
  slidesLeftOut: (n: number) => (n === 1 ? "1 slide past the 100th stayed in the file." : `${n} slides past the 100th stayed in the file.`),
  deckPicturesLeftOut: (n: number) =>
    n === 1
      ? "1 picture stayed in the file: a drawing Rahat doesn't keep, a picture past the 40th, or one that couldn't be read."
      : `${n} pictures stayed in the file: drawings Rahat doesn't keep, pictures past the 40th, or ones that couldn't be read.`,
  chartsLeftOut: (n: number) => (n === 1 ? "1 chart, diagram or video stayed in the file." : `${n} charts, diagrams or videos stayed in the file.`),
  deckWordsCut: (n: number) =>
    n === 1 ? "The words of 1 box were longer than a box holds (3,000 characters), and were cut." : `The words of ${n} boxes were longer than a box holds (3,000 characters), and were cut.`,
  deckTablesCut: (n: number) =>
    n === 1 ? "1 table was larger than a slide's table (20 rows of 10 columns), and was cut." : `${n} tables were larger than a slide's table (20 rows of 10 columns), and were cut.`,
  boxesLeftOut: (n: number) => (n === 1 ? "1 box past the 20th on a slide stayed in the file." : `${n} boxes past the 20th on a slide stayed in the file.`),
  notesCut: (n: number) =>
    n === 1 ? "The speaker notes of 1 slide were longer than a slide holds (5,000 characters), and were cut." : `The speaker notes of ${n} slides were longer than a slide holds (5,000 characters), and were cut.`,
  openDeck: "Open slides",
  // The original a Rahat document (a Word file), sheet (an Excel or CSV file) or presentation (a PowerPoint file) was made from.
  madeFrom: (name: string, contentType: string) =>
    `Made from the ${contentType === "text/csv" ? "CSV" : contentType.includes("spreadsheetml") ? "Excel" : contentType.includes("presentationml") ? "PowerPoint" : contentType === PDF_TYPE ? "PDF" : "Word"} file "${name}", kept beside it.`,
  // To the original upload's own page in the Workspace, when it is the person's to open (#813).
  openOriginal: "Open original",
  // When it is not (a colleague's file, shared only as the document made from it): saved under its own name.
  saveOriginal: "Save original",
  // The preview route's refusals.
  signIn: "Your sign-in has ended. Sign in again, then try once more.",
  gone: "This file is not there any more, or you cannot open it.",
  notUpload: "This is a Rahat document. It opens on its own page.",
  shownAsItIs: "This file is shown on its page as it is.",
  deleted: "This file is in the Deleted list. Restore it to read it.",
  tooMany: "Too many files opened at once. Wait a moment, then try again.",
} as const;

/**
 * Issue on a document's page, and the strip along the bottom of every page of
 * an issued PDF (the documents' core, pull request 10, part a; the owner's
 * answers 1a and 2b of 3 November 2026).
 */
export const ISSUE_WORDS = {
  issue: "Issue",
  heading: "Issue this document",
  kind: "Kind",
  chooseKind: "Choose kind",
  kinds: SCHOOL_DOCUMENT_KIND_NAMES,
  about: "About",
  aboutHint: (layout: string) => `From the school's ${layout} it was made from.`,
  aboutNone: "No child. It is the school's own.",
  aboutOptional: "Leave it empty for a document about no child.",
  child: "Child",
  title: "Title",
  family: (child: string) => `Show it to ${child}'s family on Rahat`,
  familyHint: "They see it on the child's page. Once shown, it can't be hidden again.",
  whatHappens: (child: string | null) =>
    `Rahat gives it the school's next number and today's date, prints it once as a PDF, and files it ${child ? `on ${child}'s record` : "with the school's documents"}. It can't be changed after: a mistake is put right by issuing a correction.`,
  sure: "Issue it now? Once issued, it can't be changed.",
  sureYes: "Issue",
  notNow: "Not now",
  cancel: "Cancel",
  issued: (number: string, date: string, by: string | null) => `Issued as ${number} on ${date}${by ? ` by ${by}` : ""}.`,
  filedOn: (child: string) => `Filed on ${child}'s record.`,
  filedSchool: "Filed with the school's documents.",
  shown: "Shown to the family on Rahat.",
  notShown: "Not shown to the family.",
  showFamily: "Show family",
  showFamilySure: "Show family on Rahat? Once shown, it can't be hidden again.",
  showFamilyYes: "Show family",
  download: "Download PDF",
  /** A correction (the tenth pull request, part c; the owner's answer of 3 November 2026, "Yes, it replaces it"). */
  replaces: (number: string, date: string) => `This replaces ${number}, issued ${date}`,
  replacesHint: (number: string) =>
    `${number} then reads "Replaced by" the new number, for staff, for the family and on the check page. Untick to issue it as a separate document.`,
  familyHas: (child: string, number: string) => `${child}'s family has ${number}, so they get the correction too.`,
  replacedBy: (number: string) => `Replaced by ${number}.`,
  correct: "Correct it",
  correcting: (number: string) => `You're correcting ${number}. Change what's wrong, then press Issue: the new copy replaces ${number}.`,
  correctingReadOnly: (number: string) =>
    `You're correcting ${number}, but you can only read this document. Press Save copy, change it in your own Workspace and issue it from there: it will replace ${number}.`,
  saveCopyToCorrect: "Save copy",
  errors: {
    notIssuer: "You do not issue this kind of document for this child. Request issue sends it to whoever does.",
    waitingKind: "It waits to be issued as a kind you do not issue. Whoever issues that kind answers it.",
    noPrefix: "The school has no number prefix yet. You can issue once it is set in School set-up › Documents, the school admin's page.",
    kind: "Choose what kind of document it is.",
    child: "Choose the child it is about.",
    title: `A title is 1 to ${TITLE_MAX} characters.`,
    empty: "This document has nothing on it yet.",
    editing: (name: string) => `${name} is editing this document. Issue it once they are done, so their newest words are in it.`,
    noSession: "The school has no current session, so Rahat can't number the document. It is set in School set-up › Session, the school admin's page.",
    notSaved: "Your newest changes couldn't be saved, so nothing was issued. Once they are saved, press Issue again.",
    notPrinted: (number: string) =>
      `Rahat numbered it ${number} but couldn't print it, so nothing was issued. Try Issue again: it will get the next number.`,
    notShown: (number: string) => `Issued as ${number}, but Rahat couldn't show it to the family just now. Press Show family on its line above.`,
    gone: "This document is not there any more, or you cannot open it.",
    cantShow: "This one can't be shown to the family from here: it is shown already, or it is a report card, which families see after the parent-teacher meeting.",
    replaced: (number: string) =>
      `${number} can't be replaced by this: it was corrected already, or it is of another kind or child. Untick "This replaces ${number}" to issue it as a separate document.`,
    cardStanding: "This child already has a report card for this term, issued a moment ago. Reload the page: issuing again then replaces it.",
    /** start_issue() or finish_issue() refused a second relieving letter about the same person (documents_letter_standing, audit F-062). */
    letterStanding:
      'This person already has a relieving letter, issued or being signed, and only one can stand. Reload the page and issue this one as its correction, with "This replaces" ticked; one being signed is completed or withdrawn first.',
    cardTerm: "This term isn't one of the current session's, so its report cards can't be issued. Reload the page.",
  },
  strip: {
    issuedBy: (school: string, date: string) => `Issued by ${school} on ${date}`,
    /** A document printed when it is sent for signing: every signer signs these bytes, so its words hold whether it completes or is withdrawn (#771). */
    sentForSigning: (school: string, date: string) => `Sent for signing by ${school} on ${date}. Valid only once everyone has signed`,
    check: (page: string) => `Check that it is genuine: scan the code, or open ${page} and type`,
    page: "Page",
    of: "of",
  },
} as const;

/**
 * Documents on a child's page for staff (the documents' core, pull request
 * 10, part c): what the school issued for the child, a corrected one with
 * its earlier copy right below it (the owner's answer of 3 November 2026).
 */
export const CHILD_DOCUMENTS_WORDS = {
  heading: "Documents",
  hint: (child: string) => `What the school issued for ${child}, the newest first. A corrected document keeps its earlier copy below it.`,
  none: (child: string) => `Nothing issued for ${child} yet. Documents are issued from the Workspace.`,
  line: (number: string, date: string, by: string | null) => `${number} · Issued ${date}${by ? ` by ${by}` : ""}`,
  replaces: (number: string) => `Corrects ${number}.`,
  replacedBy: (number: string) => `Replaced by ${number}.`,
  replacedTag: "Replaced",
  lapsedTag: "No longer valid",
  lapsed: "A payment it counted was returned or cancelled.",
} as const;

/**
 * The public check page for an issued document (app/check; docs/documents.md,
 * section 4, "The check page"): only the school, the kind, the number,
 * the date and whether it is still valid. Never anything about the child.
 */
/** The longest note a sender or an issuer writes on a request to issue (the database keeps the same limit). */
export const REQUEST_NOTE_MAX = 1000;

/**
 * "Send to be issued" (the documents' core, pull request 10, part b): the
 * sender's panel and banners, and the issuer's Send back, in one place so the
 * page and the actions say the same thing. While a document waits it stays
 * exactly as sent (the owner's answer of 3 November 2026).
 */
export const REQUEST_WORDS = {
  send: "Request issue",
  heading: "Request issue",
  note: "Note",
  noteHint: "What it is for, or by when it is needed. You can leave it empty.",
  whatHappens:
    "It goes to whoever issues this kind of document, and to the school's admin, under Waiting for you. While it waits, nobody can change it; press Take back to change something. They issue it, or send it back with a note.",
  sendIt: "Send it",
  notNow: "Not now",
  sent: "Sent to be issued. It waits as sent until whoever issues this kind of document issues it or sends it back.",
  waitingMine: (when: string) =>
    `You sent this to be issued, ${when}. It waits as sent until whoever issues this kind of document issues it or sends it back.`,
  waitingOther: (name: string, when: string) =>
    `${name} sent this to be issued, ${when}. It waits as sent until whoever issues this kind of document issues it or sends it back.`,
  forIssuer: (name: string, when: string) => `${name} sent this to be issued, ${when}.`,
  quoted: (words: string) => `“${words}”`,
  takeBack: "Take back",
  takeBackSure: "Take back? It leaves the Waiting for you of whoever issues it, and it can be changed again.",
  takeBackYes: "Take back",
  sendBack: "Send back",
  sendBackLabel: "Changes needed",
  sendBackHint: "The sender sees this note on the document and in their Waiting for you.",
  sendBackYes: "Send back",
  cancel: "Cancel",
  sentBack: (name: string, when: string) => `${name} sent this back, ${when}:`,
  sentBackByYou: (when: string) => `You sent this back, ${when}:`,
  sentBackHint: "Change it, then send it to be issued again.",
  errors: {
    waiting: "It is already waiting to be issued.",
    editing: "Someone else is editing it just now. Send it once they are done, so their newest words are in it.",
    kind: "A certificate is about a child, and a circular is the school's own. Check the kind and the child.",
    note: `A note is up to ${REQUEST_NOTE_MAX.toLocaleString("en-IN")} characters.`,
    reply: `Say what should be changed, in up to ${REQUEST_NOTE_MAX.toLocaleString("en-IN")} characters.`,
    notADocument: "Only a Rahat document, not an upload or a template, is sent to be issued.",
    gone: "This isn't waiting any more: it was issued, sent back or taken back. The page now shows where it stands.",
    notSaved: "Your newest changes couldn't be saved, so nothing was sent. Once they are saved, press Send it again.",
  },
} as const;

/** "Today, 10:42 am" in the middle of a sentence: "today, 10:42 am". Days and dates keep their capitals. */
export const inSentence = (when: string) => when.replace(/^(Today|Yesterday)\b/, (m) => m.toLowerCase());

export const CHECK_WORDS = {
  title: "Check a school document",
  intro: "Type the code printed along the bottom of the document, or scan its QR code.",
  code: "Code",
  codeHint: "Twelve letters and numbers, such as K7P2-9QXM-4DHT.",
  check: "Check",
  valid: "Genuine and valid",
  replaced: "Replaced by a correction",
  school: "School",
  kind: "Kind",
  number: "Number",
  issuedOn: "Issued on",
  replacedBy: "Replaced by",
  // A leaving child's progress record and cover page (docs/leaving.md), and a fee receipt, its cancellation and the yearly fee certificate (docs/fees.md), are Rahat's own documents, not a school format.
  kinds: {
    report_card: "Report card",
    progress_record: "Progress record",
    transfer_cover: "School transfer package (cover page)",
    fee_receipt: "Fee receipt",
    fee_cancellation: "Fee receipt cancellation",
    fee_tax_certificate: "Fee certificate for income tax",
    ...SCHOOL_DOCUMENT_KIND_NAMES,
  } as Record<string, string>,
  compare: "Compare this with the paper in front of you. If the number or the date differ, the paper is not the one the school issued.",
  askNewer: "Ask the family or the school for the newer document.",
  notFound: "Rahat has no issued document with this code. Check that you typed it as printed.",
  notACode: "That is not a code Rahat gives. Check the twelve letters and numbers printed along the bottom of the document.",
  failed: "Rahat couldn't check it just now. Try again in a moment.",
  privacy: "This page shows only who issued the document and when. It never shows anything about the child.",
  another: "Another code",
  /** Sent for signing (the signing tail's S2): never valid until everyone has signed and it is issued. */
  waiting: "Being signed, not issued yet",
  waitingHint: "The school sent this document for signing. It is issued only once everyone has signed, so this paper is not valid yet. Ask the school for the signed copy.",
  withdrawn: "Withdrawn before it was issued",
  withdrawnHint: "The school withdrew this document before it was signed and issued, so it was never valid. Ask the school for the current one.",
  numbered: "Numbered on",
  /** A fee certificate for income tax that no longer stands (docs/fees.md, part 9); never why, which is the family's own matter. */
  lapsed: "No longer valid",
  lapsedHint: "The school issued this document, but it no longer stands. Ask the family or the school for the newer one.",
  signedCopies: "Signed copies",
  signedCopiesHint:
    "Families sign their own copy of this form in Rahat. Each signed copy below is kept by the school; its fingerprint changes if a single letter of the file does, so a copy whose fingerprint matches is the one the family signed.",
  signedCopy: (day: string) => `Signed copy completed on ${day}`,
  fingerprint: "Fingerprint (SHA-256)",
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

const SIGNED_AT = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Kolkata",
  day: "numeric",
  month: "long",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

/** "11 November 2026, 9:42 am IST": a moment on a signed document, always in India's time. */
export function signedAtInWords(at: Date | string): string {
  const d = typeof at === "string" ? new Date(at) : at;
  if (Number.isNaN(d.getTime())) return "";
  const parts = Object.fromEntries(SIGNED_AT.formatToParts(d).map((p) => [p.type, p.value]));
  return `${parts.day} ${parts.month} ${parts.year}, ${parts.hour}:${parts.minute} ${String(parts.dayPeriod).toLowerCase()} IST`;
}

/** A typed name on a signature: 1 to 100 characters. */
export const TYPED_NAME_MAX = 100;

/** A photo of a person's handwritten signature, under My details (lib/documents/signing/photo.ts). */
export const SIGNATURE_PHOTO_WORDS = {
  heading: "Your signature",
  hint: "A photo of your handwritten signature on plain white paper, cropped close. When you sign a document in Rahat you can choose to place it, with the time printed under it; without it, your typed name stands in.",
  none: "No photo of your signature yet.",
  current: "The photo Rahat places when you choose it:",
  alt: "Your handwritten signature",
  choose: "Choose photo",
  replace: "Replace photo",
  saving: "Saving…",
  saved: "Saved. Rahat places this photo when you sign and choose it.",
  errors: {
    type: "A signature photo is a PNG or JPEG.",
    size: "A signature photo is up to 5 MB.",
    notAPhoto: "That file isn't a PNG or JPEG photo. Take a new photo and try again.",
    failed: "Rahat couldn't save the photo just now. Try again in a moment.",
  },
} as const;

/** The role a signer signs in (document_signers.role_label): 1 to 60 characters. */
export const SIGNER_ROLE_MAX = 60;

/** One to ten signers, the issuer included when they sign last (send_for_signing()). */
export const SIGNERS_MAX = 10;

/**
 * Signing a document (the signing tail's S2; docs/documents.md, section 4,
 * "Signing"): the words a signer agrees to, the stamp, the
 * signatures page, the certificate of completion, the emailed code and the
 * refusals. Rahat never calls its signature equivalent to a handwritten one
 * or to Aadhaar eSign (decision 9), so nothing here says so.
 */
export const SIGNING_WORDS = {
  /** The exact words a member of staff agrees to, shown above the name box and kept on the certificate. */
  agreed: (number: string, title: string, role: string) => `I have read ${number}, "${title}", and I sign it as ${role}.`,
  stamp: {
    by: (name: string, role: string) => `${name}, ${role}`,
    at: (when: string) => `Signed ${when} with Rahat`,
  },
  signaturesPage: {
    heading: "Signatures",
    of: (number: string, title: string) => `${number} · ${title}`,
    place: (position: number, role: string, name: string | null) => `${position}. ${role}${name ? `: ${name}` : ""}`,
  },
  certificate: {
    heading: "Certificate of completion",
    document: (number: string, title: string) => `${number} · ${title}`,
    issuedBy: (school: string, day: string) => `Issued by ${school} on ${day}`,
    sentBy: (name: string, when: string) => `Sent for signing by ${name} on ${when}.`,
    completed: (when: string) => `Completed on ${when}.`,
    signature: (place: number, role: string) => `${place}. ${role}`,
    typedName: "Name typed",
    account: "Signed in as",
    checked: "How they were checked",
    checkedBy: { emailed_code: "A fresh six-digit code Rahat emailed them" } as Record<string, string>,
    words: "Words agreed",
    answer: "Answer",
    answers: { consent: "I give consent", no_consent: "I do not give consent" } as Record<string, string>,
    signedAt: "Signed",
    ip: "IP address",
    device: "Device",
    image: "Signature",
    imageUsed: "Their photo of their handwritten signature, with the time under it",
    nameUsed: "Their typed name, with the time under it",
    fingerprint: "Fingerprint of the PDF after this signature (SHA-256)",
    unknown: "Not recorded",
    howItWorks:
      "Each person was signed in to Rahat, read the document, saw the words above and typed their name and a fresh code Rahat emailed them. Each signature was added to the PDF printed when it was sent for signing, so those bytes begin this file unchanged.",
  },
  email: {
    subject: (number: string) => `Your code to sign ${number}`,
    text: (d: { firstName: string; code: string; number: string; title: string; school: string }) => `Hello ${d.firstName},

Your code to sign ${d.number}, "${d.title}", at ${d.school} is:

${d.code}

Type it on the signing page in Rahat within 10 minutes. Keep it to yourself: it is how Rahat knows the signature is yours.

If you didn't ask to sign, you can ignore this email: nothing is signed without the code.

Rahat, for ${d.school}`,
  },
  errors: {
    notIssuer: "Only the person who issued this document sends it for signing, withdraws it or completes it.",
    signers: "Choose one to ten people from the school's current staff, each with a role. When your own signature completes it, you sign last.",
    issue: "This document can't be sent for signing now. Issue it again and send it for signing straight away.",
    notPrinted: (number: string) =>
      `Rahat numbered it ${number} but couldn't print it, so nothing was sent for signing. Try again: it will get the next number.`,
    notOpen: "This signing is complete or withdrawn, so there is nothing to sign.",
    notYourTurn: "It isn't your turn to sign yet. Rahat shows it under Waiting for you when it is.",
    notReady: "Not everyone has signed yet.",
    codeTooSoon: "A new code can be sent once a minute, and five times an hour. Wait a moment, then ask again.",
    codeNotSent: "Rahat couldn't email your code just now. Wait a minute, then ask for a new one.",
    codeNone: "Ask Rahat to email you a code first.",
    codeUsed: "That code was used already. Ask for a new one.",
    codeExpired: "That code has expired: a code works for 10 minutes. Ask for a new one.",
    codeTries: "That code was typed wrong five times, so it no longer works. Ask for a new one.",
    codeWrong: "That isn't the code Rahat emailed you. Check it and type it again.",
    codeShape: "The code is the six digits in Rahat's email.",
    typedName: `Type your name as you sign it, up to ${TYPED_NAME_MAX} characters.`,
    notSigned: "Rahat checked your code but couldn't add your signature just now. Ask for a new code and sign again.",
    notCompleted: (number: string) =>
      `Every signature is in, but Rahat couldn't finish ${number} just now. Press Complete to try again.`,
    replacedMeanwhile: "The document this corrects was corrected again meanwhile. Withdraw this signing.",
    /** complete_signing() refused: another relieving letter about the same person stands (documents_letter_standing, audit F-062). */
    letterStanding: "Another relieving letter about this person was issued meanwhile, and only one can stand. Withdraw this signing, then correct the issued one if it needs this text.",
    image: "A signature photo is a PNG or JPEG of up to 5 MB.",
  },
} as const;

/**
 * Signing's screens (the signing tail's S2b): sending for signing from the
 * issue panel, the signing page and its item under Waiting for you.
 */
export const SIGNING_SCREEN_WORDS = {
  needsSignatures: "It needs signatures before it is issued",
  needsSignaturesHint: "Rahat numbers and prints it now, and each person signs it in turn in Rahat. It is issued when the last signature, or your tap, completes it.",
  suggestedHint:
    "A transfer certificate: the Class teacher, the person who checked it, and the principal sign it in turn in Rahat. Check who signs below; it is issued when the last signature, or your tap, completes it.",
  whoSigns: "Who signs, in order",
  /** Signature places (lib/documents/signing/places.ts): the n-th signer's stamp lands in the n-th place. */
  placesHint:
    "Each person signs in the document's signature place of the same number: the first to sign in Signature 1, and so on. Anyone without a place of their own signs on a page Rahat adds at the end.",
  person: (n: number) => `Signer ${n}`,
  choosePerson: "Choose person",
  role: "Signs as",
  rolePlaceholder: "Class teacher, Checked by…",
  remove: "Remove",
  addSigner: "Add signer",
  completes: "How it is completed",
  iSignLast: "I sign last",
  iSignLastHint: "Your own signature, after everyone else's, issues it.",
  myRole: "Sign as",
  iTap: "I tap Complete once everyone has signed",
  iTapHint: "You don't sign; your tap issues it.",
  you: (name: string) => `${name} (you)`,
  inPlaceOf: (holder: string, leaver: string) => `${holder}, in place of ${leaver}, who has left`,
  whatHappens: (child: string | null) =>
    `Rahat gives it the school's next number and today's date and prints it once as a PDF. Nobody can change it after: each signature is added to that PDF, and once it is complete it is filed ${child ? `on ${child}'s record` : "with the school's documents"}. To change it, withdraw it and send the new version.`,
  send: "Start signing",
  sure: "Send it for signing now? Once sent, it can't be changed.",
  sureYes: "Send",
  /** The document's page, above the page. */
  collecting: (number: string, signed: number, of: number) => `Sent for signing as ${number}: ${signed} of ${of} signed.`,
  openSigning: "Open signing",
  /** The signing page. */
  back: "Home",
  status: {
    printing: "Being printed",
    waiting: "Collecting signatures",
    complete: "Signed and issued",
    withdrawn: "Withdrawn",
  } as Record<string, string>,
  sentBy: (name: string, when: string) => `Sent for signing by ${name}, ${when}`,
  signers: "Signers",
  signedAt: (when: string) => `Signed ${when}`,
  waitingFor: "Waiting",
  turn: "Their turn",
  yourTurn: "Your turn",
  notYet: "Not yet",
  yourSignature: "Your signature",
  agreeIntro: "By signing you agree to these words, which Rahat keeps with your signature:",
  typedName: "Your name",
  typedNameHint: "As you sign it. It stands in for your signature where you have no photo of it.",
  usePhoto: "Use photo",
  usePhotoHint: "Your photo of your handwritten signature, from My details. The time is printed under it.",
  emailCode: "Email code",
  emailAgain: "Resend code",
  codeSent: (email: string) => `Rahat emailed a six-digit code to ${email}. It works for 10 minutes.`,
  code: "Emailed code",
  sign: "Sign",
  signed: "Signed. Rahat added your signature to the PDF.",
  completedNow: "Signed, and that completed it: it is issued.",
  complete: "Complete",
  completeHint: "Everyone has signed. Your tap issues it, with the certificate of completion at the end.",
  completed: "Completed: it is issued.",
  withdraw: "Withdraw",
  withdrawSure: "Withdraw this signing? It is never issued, and the signatures given stay on record. To change the document, send the new version.",
  withdrawYes: "Withdraw",
  withdrawn: "Withdrawn. It will never be issued.",
  cancel: "Cancel",
  download: "Download PDF",
  issuedLine: (number: string) => `Issued as ${number}.`,
  /** Waiting for you. */
  itemSign: (title: string) => `Sign: ${title}`,
  itemComplete: (title: string) => `Complete: ${title}`,
  itemAs: (role: string, by: string) => `As ${role} · Sent by ${by}`,
  itemEveryone: "Everyone has signed",
  itemOpenSign: "Sign",
  itemOpenComplete: "Complete",
  itemPassed: (title: string) => `A signer has left: ${title}`,
  itemPassedAs: (role: string) => `Whoever holds their post now signs as ${role}, or the admin`,
  itemOpenPassed: "Open signing",
} as const;

/**
 * A family signing a form the school sent them (the signing tail's S4;
 * docs/documents.md, section 4, "Signing" and "A form families sign"):
 * the exact words, the stamp, the signatures page and the certificate of
 * completion on the family's signed copy, and what goes wrong in words. The
 * code's own email and its refusals are SIGNING_WORDS'.
 */
export const FAMILY_SIGNING_WORDS = {
  /** The role every family signature carries; record_signature() keeps the same words. */
  role: "Parent or guardian",
  answers: { consent: "I give consent", no_consent: "I do not give consent" } as Record<string, string>,
  /** The exact words a parent agrees to, shown above the name box and kept on the certificate. */
  agreed: (number: string, title: string, child: string, answer: string) =>
    `I have read ${number}, "${title}", for ${child}. My answer: ${answer}.`,
  /** The stamp's second part, after the typed name. */
  stampRole: (answer: string) => `Parent or guardian · ${answer}`,
  /** The signatures page: what it is for, and each place. */
  signaturesOf: (title: string, child: string) => `${title}, for ${child}`,
  place: (slot: number, of: number) => (of > 1 ? (slot === 1 ? "Parent or guardian, first signature" : "Parent or guardian, second signature") : "Parent or guardian"),
  certificate: {
    forChild: (child: string, place: string | null) => `For ${child}${place ? `, ${place}` : ""}.`,
    from: (school: string) => `From ${school}.`,
    sentBy: (name: string, when: string) => `Sent to the family by ${name} on ${when}.`,
    /** Decision 17: two signatures from one family account. */
    twoHands:
      "This form asks for two signatures. Both were given from the family's one Rahat account: Rahat records two names and two stamps, and cannot prove that two people made them.",
    howItWorks:
      "Each signature was given by a parent signed in to Rahat, who read the form, saw the words above, chose an answer and typed their name and a fresh code Rahat emailed them. Each signature was added to the PDF the school issued, so those bytes begin this file unchanged.",
  },
  errors: {
    notHere: "That form wasn't sent to your family.",
    notOpen: "This form is signed already, or the school withdrew or closed the notice, so there is nothing to sign.",
    answer: "Choose your answer: I give consent, or I do not give consent.",
    notSigned: "Rahat checked your code but couldn't add your signature just now. Ask for a new code and sign again.",
    notFinished: "Every signature is in, but Rahat couldn't finish your signed copy just now. Press Finish to try again.",
    notReady: "Your signed copy still waits for a signature.",
  },
} as const;

/**
 * The family's side of a form on a notice (the signing tail's S4b): the
 * document it carries and the signing card, on the notice's page
 * (app/parent/NoticeCarries.tsx), and signed copies on the child's Documents.
 */
export const FAMILY_SIGNING_SCREEN_WORDS = {
  documentHeading: "The document",
  documentHint: "As the school issued it.",
  download: "Download PDF",
  signHeading: (child: string | null) => (child ? `Sign for ${child}` : "Sign the form"),
  signHint: "Read the document, choose your answer, and sign with your name and a code Rahat emails you.",
  twoSignatures: "This form asks for two signatures. Each parent signs here in turn, from this account.",
  signatureOf: (n: number, of: number) => `Signature ${n} of ${of}`,
  firstDone: "The first signature is in. The second parent signs here next.",
  answer: "Your answer",
  answers: [
    { value: "consent", label: "I give consent" },
    { value: "no_consent", label: "I do not give consent" },
  ],
  answerHint: "Either answer signs the form. The school sees your answer.",
  agreeIntro: "By signing you agree to these words, which Rahat keeps with your signature:",
  typedName: "Your name",
  typedNameHint: "As you sign it. Rahat prints it as your signature.",
  usePhoto: "Use photo",
  usePhotoHint: "Your photo of your handwritten signature, from My details. The time is printed under it.",
  usePhotoOwn: "From My details, and only on your own signature: the other parent's shows the name they type.",
  emailCode: "Email code",
  emailAgain: "Resend code",
  codeSent: (email: string | null) =>
    email ? `Rahat emailed a six-digit code to ${email}. It works for 10 minutes.` : "Rahat emailed you a six-digit code. It works for 10 minutes.",
  code: "Emailed code",
  sign: "Sign",
  signing: "Signing…",
  sending: "Sending…",
  signedOn: (day: string) => `Signed on ${day}.`,
  /** The family returned the printed form signed in ink and the school recorded it (a80). */
  signedOnPaper: (day: string, answer: string) => `Signed on paper. The school recorded it on ${day}, with the answer "${answer}".`,
  paperHint: "There is nothing to sign here. The photo of the slip is under Signed forms on your child's Documents.",
  downloadCopy: "Download copy",
  finishHint: "Every signature is in, but Rahat couldn't finish your signed copy. Press Finish to try again.",
  finish: "Finish",
  finishing: "Finishing…",
  /** What the notice's Done waits on: the form signed, the file uploaded, or both. */
  doneFollows: (waits: "sign" | "file" | "both") =>
    waits === "file"
      ? "This notice is done once the file is uploaded."
      : waits === "both"
        ? "This notice is done once the form is signed and the file is uploaded."
        : "This notice is done once the form is signed.",
  /** The child's Documents. */
  signedHeading: "Signed forms",
  signedLine: (number: string, day: string) => `${number} · Signed ${day}`,
  /** A slip your family signed in ink that the school recorded (a80). */
  paperLine: (number: string, day: string) => `${number} · Signed on paper ${day}`,
  signedHint: "Forms the school asked your family to sign: on Rahat with your signatures and the certificate Rahat adds, or on paper with a photo of the slip.",
  downloadPhoto: "Download photo",
  answersLine: (answers: readonly string[]) => (answers.length > 1 ? `Answers: ${answers.join("; ")}` : `Answer: ${answers[0] ?? ""}`),
} as const;

/**
 * "Write a notice": attaching an issued form to a notice to families, and
 * whether each family signs it (the signing tail's S4c;
 * lib/documents/signing/notice-forms.ts).
 */
export const NOTICE_FORM_WORDS = {
  heading: "Attach a form",
  label: "A document the school issued",
  hint: "Families read and download it on the notice. The school's own documents are listed, the newest first; one about a single child stays on that child's page.",
  none: "No document",
  issuedOn: (day: string) => `issued ${day}`,
  signLegend: "Each family signs this",
  signHint: "Each family answers \"I give consent\" or \"I do not give consent\" by the deadline, and the notice waits for their signature instead of Done.",
  signOptions: [
    { value: "0", label: "No, only to read" },
    { value: "1", label: "Yes, one signature" },
    { value: "2", label: "Yes, two signatures (both parents)" },
  ],
  /** Added to "Send now"'s question. */
  confirmCarries: (number: string, signs: 1 | 2 | null) =>
    signs === null ? `It carries ${number}, to read.` : `It carries ${number}, which each family signs ${signs === 2 ? "twice, once for each parent" : "once"}.`,
  errors: {
    form: "That document can't go with this notice: it may have been corrected or withdrawn since. Choose it again.",
    needsDeadline: "A form families sign needs a deadline.",
    toFamilies: "Only a notice to parents carries a form.",
  },
} as const;

/** The notice's page, for its sender: how the families' signatures on its form stand (S4c). */
export const NOTICE_CONSENTS_WORDS = {
  heading: "The form",
  carries: (number: string, title: string) => `${number}, "${title}"`,
  download: "Download form",
  toRead: "Families read and download it. Nobody signs it.",
  asks: (signs: 1 | 2) => (signs === 2 ? "Each family signs it twice, once for each parent." : "Each family signs it once."),
  answersHeading: "Answers",
  tally: (signed: number, consent: number, noConsent: number, mixed: number) => {
    if (signed === 0) return "No family has signed yet.";
    const parts = [`${consent} gave consent`, `${noConsent} did not`];
    if (mixed > 0) parts.push(`${mixed} gave one of each`);
    return `${signed} ${signed === 1 ? "family has" : "families have"} signed: ${parts.join(", ")}.`;
  },
  started: (n: number) => `${n} ${n === 1 ? "family has" : "families have"} begun: one signature of two is in.`,
  unnamed: "A child",
  waiting: (done: number, needed: number) => (done >= needed ? "Signed. Rahat is still finishing the family's copy" : "One signature of two is in"),
  signedOn: (day: string) => `Signed ${day}`,
  /** A family's slip signed in ink, recorded by the school (20261223060000). */
  onPaper: (day: string) => `Signed on paper ${day}`,
  photo: "Download photo",
  downloadCopy: "Signed copy",
  /** Where the families still to sign are listed. */
  waitingHint: "The families still to sign are under \"Families who haven't done it\".",
} as const;

/**
 * "Signed on paper" beside a family under "Families who haven't done it"
 * (should-have a80; Harsh, 22 December 2026, option a): a photo of the slip
 * signed in ink and its answer, recorded on the notice
 * (app/actions/paper-forms.ts).
 */
export const PAPER_FORM_WORDS = {
  // button-words-allow: the name in the option Harsh chose for this button (22 December 2026, a80 option a)
  open: "Signed on paper",
  /** Said aloud only: the child's name stands beside the button. */
  openAria: (name: string) => `Signed on paper: ${name}`,
  heading: (name: string) => `${name}'s slip signed in ink`,
  photo: "Photo",
  photoHint: "A photo or scan of the signed slip: JPEG, PNG or PDF, up to 10 MB.",
  answer: "Answer",
  consent: "Gave consent",
  noConsent: "No consent",
  save: "Save",
  saving: "Saving…",
  cancel: "Cancel",
  saved: (name: string) => `Recorded: ${name}'s family signed the form on paper.`,
  /** Under the answer: two parents who answered differently on one slip (the coordinator's choice, 22 December 2026). */
  twoAnswers: "If the parents ticked different answers, choose No consent.",
  /** On the child's page, beside a slip recorded beside the wrong child: whoever recorded it, or the admin. */
  mistake: "Mistake",
  mistakeAria: (title: string) => `Mistake: ${title}`,
  /** Under a slip a newer one replaced, shown only to whoever may mark it a mistake. */
  replaced: "A newer slip replaced this one. If this slip is not this child's, mark it a mistake.",
  mistakeSure:
    "Was this slip recorded for the wrong child? It stays on record, marked a mistake, and can't be unmarked. The family is asked to sign again unless another answer of theirs stands. On a notice that was closed or withdrawn, nobody is asked again and no new slip can be recorded.",
  mistakeYes: "Mark mistake",
  /** In place of the button, beside a family that signed already and owes only the file the notice also asks for. */
  signedAlready: (on: "rahat" | "paper") => (on === "paper" ? "Signed on paper; file to come" : "Signed on Rahat; file to come"),
  errors: {
    noPhoto: "Choose a photo or scan of the signed slip.",
    noAnswer: "Choose the answer ticked on the slip.",
    type: "That isn't a photo or a PDF. Choose a JPEG, PNG or PDF.",
    size: "That file is over 10 MB. Choose a smaller photo or scan.",
    notThat: "That file isn't the photo or PDF it says it is. Choose another.",
    notYours: "You can't record this family's form. Its sender, the principal, the admin and the child's Class teacher can.",
    noForm: "This notice has no form to sign any more, or it was withdrawn.",
    signedOnRahat: "This family has already signed the form on Rahat.",
    /** The notice was closed past its deadline meanwhile, by its sender or, once the sender has left, the admin (20261223050000). */
    closed: "This notice was closed, so it takes no more answers, a slip signed on paper included.",
    failed: "Rahat couldn't record the slip. Try again.",
    mistakeNotYours: "Only whoever recorded this slip, or the admin, can mark it a mistake.",
    mistakeAlready: "This slip is already marked a mistake.",
    mistakeFailed: "Rahat couldn't mark the slip. Try again.",
  },
} as const;

/** The staff child page: the forms the child's family signed (S4c). */
export const CHILD_SIGNED_WORDS = {
  heading: "Signed forms",
  hint: "Forms the school asked the family to sign, with their answers: signed on Rahat with the certificate Rahat adds, or on paper with a photo of the slip.",
  line: (number: string, day: string) => `${number} · Signed ${day}`,
  /** A slip signed in ink that the school recorded (a80). */
  paperLine: (number: string, day: string) => `${number} · Signed on paper ${day}`,
  answer: (answers: readonly string[]) => (answers.length > 1 ? `Answers: ${answers.join("; ")}` : `Answer: ${answers[0] ?? ""}`),
  download: "Download copy",
  photo: "Download photo",
} as const;

/** "Write a notice": the template a notice to staff carries (S5). */
export const NOTICE_TEMPLATE_WORDS = {
  heading: "Attach a template",
  label: "A template from your Workspace",
  hint: "Each person it reaches gets their own copy in their Workspace, writes in it, and submits it as a PDF that only you see. Your templates and those shared with you are listed; to use another document, open it and save it as a template.",
  none: "No template",
  sharedBy: (owner: string) => `shared by ${owner}`,
  /** Added to "Send now"'s question. */
  confirmCarries: (title: string) => `It carries the template "${title}": each person gets their own copy to fill in and submit.`,
  errors: {
    template: "That template can't go with this notice: it may have been deleted or unshared since. Choose it again.",
    needsDeadline: "A notice with a template needs a deadline, so each person knows when to submit.",
    toStaff: "Only a notice to staff carries a template.",
  },
} as const;

/** A notice that carries a template, for a member of staff it reached: their own copy and their submission (S5). */
export const MY_COPY_WORDS = {
  heading: "Your copy",
  hint: (sender: string) => `Write in your copy, then submit it. Rahat makes a PDF of it as last saved and sends it to ${sender} only.`,
  open: "Open copy",
  submit: "Submit",
  submitting: "Making PDF…",
  submitted: (day: string) => `You submitted your copy on ${day}.`,
  download: "Download PDF",
  again: "Resubmit",
  againHint: "The newest one you submit is the one that counts.",
  errors: {
    gone: "Your copy isn't in your Workspace any more, or the notice was withdrawn.",
    deleted: "Your copy is in Deleted. Restore it, then submit it.",
    failed: "Couldn't make the PDF of your copy. Try again in a moment.",
    notYours: "This notice asks no copy of you.",
  },
} as const;

/** A notice that carries a template, for its sender: who has submitted, with each file (S5). */
export const SUBMISSIONS_WORDS = {
  heading: "Submissions",
  template: (title: string) => `Each person filled in their own copy of "${title}".`,
  count: (done: number, total: number) => (done === 0 ? "Nobody has submitted yet." : `${done} of ${total} have submitted.`),
  line: (day: string) => `Submitted ${day}`,
  unnamed: "A colleague",
  download: "Download",
  hint: "Each person's newest submission is listed. Submitting marks the notice done for them, so the report counts it.",
} as const;

/** "Write a notice": the file a notice to parents asks each family to upload (S6). */
export const NOTICE_FILE_WORDS = {
  label: "Ask each family for a file",
  hint: "Name it so a parent knows what to send, like \"A photo of the child's Aadhaar card\". Each family uploads it by the deadline, and the notice waits for it instead of Done.",
  /** Added to "Send now"'s question. */
  confirmAsks: (what: string) => `It asks each family to upload "${what}".`,
  errors: {
    file: "Name the file in up to 120 characters.",
    needsDeadline: "A file families upload needs a deadline.",
    toFamilies: "Only a notice to parents asks families for a file.",
  },
} as const;

/** The PDFs and photos on a notice to families: a form given out on paper goes through Rahat as well (Harsh, 22 December 2026). */
export const NOTICE_ADDED_FILES_WORDS = {
  label: "Files",
  hint: (max: number) => `PDFs or photos for families to open, such as a form you gave out on paper. Up to ${max}, each up to 10 MB.`,
  add: "Add files",
  adding: "Adding…",
  remove: "Remove",
  removeAria: (name: string) => `Remove ${name}`,
  /** Added to "Send now"'s question. */
  confirmCarries: (names: readonly string[]) => (names.length === 1 ? `This file goes with it: ${names[0]}.` : `These ${names.length} files go with it: ${names.join(", ")}.`),
  errors: {
    signIn: "Your sign-in has ended. Sign in again, then add it.",
    toFamilies: "Only someone who writes to families can add files for them.",
    onlyToParents: "Only a notice to parents takes files.",
    tooMany: (max: number) => `A notice takes up to ${max} files.`,
    type: "Choose a PDF or a photo (JPEG or PNG).",
    size: "That file is larger than 10 MB. Choose a smaller one.",
    empty: "That file is empty.",
    notThat: "That file isn't the PDF or photo it says it is. Choose it again.",
    failed: "Couldn't add that file. Try again.",
    notKept: "One of the files can't go with this notice. Remove it, then add it again.",
  },
} as const;

/** The parent's notice page: the file the school asks the family to upload (S6). */
export const FAMILY_FILE_WORDS = {
  heading: (child: string | null) => (child ? `Upload for ${child}` : "Upload the file"),
  asks: "The school asks for",
  hint: "A photo (JPEG or PNG) or a PDF, up to 10 MB. The school's staff who look after your child see it.",
  choose: "The file",
  upload: "Upload",
  uploading: "Uploading…",
  uploadedOn: (day: string) => `Uploaded on ${day}.`,
  download: "Download file",
  again: "Upload new",
  againHint: "The school sees the newest one you upload.",
  errors: {
    type: "Choose a photo (JPEG or PNG) or a PDF.",
    size: "That file is larger than 10 MB. Choose a smaller one, or take the photo again.",
    notThat: "That file isn't the photo or PDF it says it is. Choose it again.",
    notYours: "That notice asks no file of your family for that child.",
    gone: "That notice was withdrawn, so it takes no file now.",
  },
} as const;

/** The notice's page, for its sender: the files families uploaded (S6). */
export const NOTICE_FAMILY_FILES_WORDS = {
  heading: "Files from families",
  asks: (what: string) => `Each family uploads "${what}".`,
  count: (done: number, total: number) =>
    done === 0 ? "No family has uploaded it yet." : `${done} of ${total} ${total === 1 ? "family has" : "families have"} uploaded it.`,
  line: (day: string) => `Uploaded ${day}`,
  unnamed: "A child",
  download: "Download",
  hint: "Each family's newest upload is listed. Uploading marks the notice done for them, unless they also have a form to sign.",
} as const;

/** The staff child page's Documents: files the family uploaded in answer to a notice (S6). */
export const CHILD_FAMILY_FILES_WORDS = {
  heading: "From the family",
  hint: "Files the family uploaded because a notice asked for them.",
  line: (what: string, day: string) => `${what} · Uploaded ${day}`,
  notice: (title: string) => `For the notice "${title}"`,
  download: "Download",
} as const;

/** "Your signature" under a parent's My details (S6): the photo kept at each of their children's schools. */
export const FAMILY_SIGNATURE_PHOTO_WORDS = {
  atSchool: (school: string) => `Your signature at ${school}`,
  hint: "A photo of your handwritten signature on plain white paper, cropped close. When you sign a form the school sends on a notice, you can choose to place it, with the time printed under it; without it, your typed name stands in.",
  noSchool: "Once you confirm a child, you can keep a photo of your signature here for their school.",
  errors: {
    notYours: "Rahat keeps a signature only for a school your children are at.",
  },
} as const;

/**
 * The name on a signer's line: the signer, or, once a leaver's place has
 * passed to her post's next holder, "Mr Rao, in place of Mrs Sharma, who has
 * left". The reader's own name says "(you)".
 */
export function signerWho(x: { userId: string | null; name: string | null; holderId: string | null; holderName: string | null }, me: string | null): string {
  const named = (id: string | null, name: string) => (id !== null && id === me ? SIGNING_SCREEN_WORDS.you(name) : name);
  if (x.holderId && x.holderName && x.holderId !== x.userId) return SIGNING_SCREEN_WORDS.inPlaceOf(named(x.holderId, x.holderName), x.name ?? "a colleague");
  return x.name ? named(x.userId, x.name) : "";
}
