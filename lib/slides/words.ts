/**
 * The slide editor's words (the slides plan, section 9 of
 * docs/documents-plan.md, pull request 2): its buttons, its menus and what it
 * says about a slide, settled here so every screen that shows a deck says the
 * same thing. The Workspace's own words (New presentation, the saving line,
 * the refusals) stay in lib/documents/words.ts.
 */

import { MAX_BOXES, MAX_NOTES_CHARS, MAX_SLIDES, type TextRole } from "./model";

export const SLIDES_WORDS = {
  slides: "Slides",
  slidesLabel: "The presentation's slides",
  slideLabel: (n: number, title: string | null, hidden: boolean) => `Slide ${n}${title ? `, ${title}` : ""}${hidden ? ", hidden" : ""}`,
  hidden: "Hidden",
  commented: "Has comments",
  newSlide: "New slide",
  layout: "Layout",
  layoutsLabel: "Choose a layout",
  theme: "Theme",
  themesLabel: "Choose a theme",
  duplicate: "Duplicate",
  hide: "Hide slide",
  show: "Show slide",
  deleteSlide: "Delete slide",
  moveUp: "Move up",
  moveDown: "Move down",
  textBox: "Text box",
  table: "Table",
  picture: "Picture",
  picturesLabel: "Add a picture",
  fromComputer: "From this computer",
  fromWorkspace: "From your Workspace",
  workspacePicturesLabel: "Pictures in your Workspace",
  loadingPictures: "Finding your pictures…",
  noWorkspacePictures: "Your Workspace has no pictures yet. Upload one there, or add one from this computer.",
  replacePicture: "Replace picture",
  addingPicture: "Adding the picture…",
  altLabel: "What the picture shows",
  altHint: "For someone who can't see it",
  pictureType: "A picture can be a PNG, JPEG or WebP file.",
  pictureUnreadable: "That picture couldn't be read. Try another file.",
  addRow: "Add row",
  addColumn: "Add column",
  deleteRow: "Delete row",
  deleteColumn: "Delete column",
  headingRow: "Heading row",
  cell: (row: number, column: number, heading: boolean) => `Row ${row}, column ${column}${heading ? ", a heading" : ""}`,
  front: "Bring to front",
  back: "Send to back",
  deleteBox: "Delete box",
  undo: "Undo",
  redo: "Redo",
  stage: (n: number, of: number) => `Slide ${n} of ${of}. Select a box, then type, drag it or use the arrow keys; Delete removes it.`,
  stageReading: (n: number, of: number) => `Slide ${n} of ${of}.`,
  box: (role: TextRole | "picture" | "table" | "chart") =>
    ({ title: "Title", subtitle: "Subtitle", body: "Words", picture: "Picture", table: "Table", chart: "Chart" })[role],
  resize: "Drag to resize",
  notes: "Speaker notes",
  notesHint: "What you want to say with this slide. Only you and the people you share with see them.",
  noNotes: "No speaker notes on this slide.",
  tooManySlides: `A presentation holds up to ${MAX_SLIDES} slides.`,
  tooManyBoxes: `A slide holds up to ${MAX_BOXES} boxes.`,
  notesMax: MAX_NOTES_CHARS,
  unreadable: "This presentation couldn't be read. Reload the page, or ask its owner.",
  /** A comment about a slide: where it is, as the comments list shows it. */
  commentOn: (n: number, title: string | null) => `Slide ${n}${title ? `: ${title}` : ""}`,
} as const;
