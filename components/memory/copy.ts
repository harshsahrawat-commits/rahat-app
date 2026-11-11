/**
 * The words of memory's notes on a child's page and an application (the
 * memory plan, pull request 6) and of My memory (pull request 5), in one
 * place so the note box, each note, "What changed" and My memory say the same
 * thing. Refusals come from lib/memory/words.ts, shared with the parent side.
 */

export const NOTES_COPY = {
  heading: "Notes",
  boxLabelChild: (first: string) => `A note about ${first}`,
  boxLabelApplication: "A note about this application",
  who: "Who reads it",
  private: "Only I see this",
  record: "For the record",
  recordHintChild: (first: string) => `For the record: the staff who teach or look after ${first} read it. Families don't see it unless you choose to tell them, or it is only a step the school is taking for ${first}, which Rahat may tell them itself.`,
  recordHintApplication: "For the record: everyone who handles admissions reads it.",
  privateHint: "Only you read it, nobody else at the school.",
  by: "By",
  byHint: "A date makes it a promise.",
  byOnRecord: "A note for the record has no date to be done by.",
  aboutOn: "It is about",
  aboutWhat: "About",
  aboutNothing: "Nothing in particular",
  recordNeedsChild: "For the record is for a note about a child: choose the child first.",
  empty: "Write something first.",
  save: "Save note",
  saving: "Saving…",
  saved: "Saved",

  onRecordHeading: "For the record",
  onRecordLeadChild: (first: string) => `Read by the staff who teach or look after ${first}. Families don't see these unless the writer chooses to tell them, or Rahat tells them a plain step the school is taking.`,
  onRecordLeadApplication: "Read by everyone who handles admissions.",
  yoursHeading: "Your notes",
  yoursLead: "Only you see these.",
  noneOnRecord: "Nothing on the record yet.",
  noneYours: "You have no notes here yet.",

  noted: (when: string) => `Noted ${when}`,
  corrected: (when: string) => `Corrected ${when}`,
  about: (when: string) => `about ${when}`,
  by_writer: (who: string, when: string) => `${who}, ${when}`,
  promise: (when: string) => `Promise, by ${when}`,
  promiseDone: (when: string) => `Promise, by ${when}: done`,
  closedFrom: (when: string) => `No longer true from ${when}`,

  markDone: "Done",
  notDone: "Not done after all",
  correct: "Correct",
  correctLabel: "Correct this note",
  saveCorrection: "Save correction",
  cancel: "Cancel",
  close: "No longer true",
  reopen: "True again",
  delete: "Delete",
  deleteAria: "Delete this note",
  deleteQuestion: "Delete this note for good? Rahat keeps no copy, and it cannot be brought back.",
  deleteConfirm: "Delete for good",
  deleting: "Deleting…",
  remove: "Remove",
  removeAria: "Remove this note from the record",
  removeQuestion: "Remove this note from the record for everyone? It cannot be brought back.",
  removeConfirm: "Remove for good",
  removing: "Removing…",
  /** Under a note the child's family was told about (memory's idea B): who told them and when. */
  toldByWriter: (who: string, when: string) => `${who} told the family on ${when}.`,
  toldByRahat: (section: string | null, when: string) =>
    section ? `Rahat told the family on ${when}, for ${section}'s school team.` : `Rahat told the family on ${when}, for the school team.`,
  toldWrong: (when: string) => `Marked "shouldn't have gone" on ${when}. Rahat now asks the writer before telling any family at this school.`,
  wrong: "Shouldn't have gone",
  wrongAria: "Mark what Rahat told the family as something that shouldn't have gone",
  wrongQuestion:
    "Mark this as something the family shouldn't have been told? They keep what they read, but from now on Rahat asks the writer before telling any family at this school.",
  wrongConfirm: "Mark it",
  wronging: "Marking…",
  wrongRefused: {
    out_of_reach: "You can't read this child's notes any more.",
    not_direct: "Only what Rahat told a family on its own can be marked here.",
  },
  showClosed: (n: number) => (n === 1 ? "1 note that is no longer true" : `${n} notes that are no longer true`),
  /** "Related" under an entry on My memory (pull request 8): what Rahat found alike, read through the reader's rules. */
  related: "Related",
  relatedAria: "Show related notes",
  relatedHide: "Hide related",
  relatedLooking: "Looking…",
  relatedNone: "Nothing related found.",
  relatedLead: "Notes like this one that you may read:",

  whatChanged: "What changed",
  asOfLabel: (first: string) => `See ${first} as of`,
  asOfShow: "Show",
  asOfPlace: (when: string, first: string, section: string, teacher: string | null) =>
    teacher ? `On ${when} ${first} was in ${section}. ${first}'s Class teacher was ${teacher}.` : `On ${when} ${first} was in ${section}, with no Class teacher recorded.`,
  asOfNone: (when: string, first: string, sectionWord: string) => `On ${when} ${first} had no place in a ${sectionWord}.`,
  asOfBadDay: "That date doesn't look right. Pick it again.",
  nothingChanged: "Nothing recorded yet.",
  earlier: (n: number) => (n === 1 ? "1 earlier line" : `${n} earlier lines`),
} as const;

/**
 * The cards of My memory on both sides (layout B, a card per child: the
 * owner's choice of 1 November 2026, over one long list;
 * components/memory/cards.ts).
 */
export const CARD_COPY = {
  count: (n: number) => (n === 1 ? "1 note" : `${n} notes`),
  place: (place: string, n: number) => `${place}, ${n === 1 ? "1 note" : `${n} notes`}`,
  seeIt: "See it",
  seeAll: (n: number) => `See all ${n}`,
  childPage: (first: string) => `${first}'s page`,
  seeAllOnPage: (n: number, first: string) => `See all ${n} on ${first}'s page`,
  addOne: "Add one",
  seeItOrAdd: "See it, or add one",
  seeAllOrAdd: (n: number) => `See all ${n}, or add one`,
  linkLabel: (text: string, heading: string) => `${text}: ${heading}`,
  nothingYet: "Nothing noted yet.",
  /** A card whose notes are all no longer true: they are still kept, behind its link. */
  nothingTrue: "Nothing here is still true.",
  seeClosed: (n: number) => (n === 1 ? "See the 1 note that is no longer true" : `See the ${n} notes that are no longer true`),
  back: "Back to all of My memory",
  nothingHere: "Nothing here now.",
} as const;

/** My memory on the staff side (the memory plan, pull request 5; layout B, a card per child). */
export const MY_MEMORY_COPY = {
  title: "My memory",
  intro:
    "What you noted in Rahat, child by child. Your own notes are read by you alone, and by nobody else at the school. A note you put on the record is read by the staff who teach that child.",

  writeHeading: "Write a note",
  boxLabel: "Your note",
  aboutHint: "To note something about another child, open the child's page from Students.",
  aboutHintNoClass: "To note something about a child, open the child's page from Students.",

  search: "Search your memory",
  includeClosed: "Show what is no longer true",
  find: "Search",
  clear: "Clear",

  promisesHeading: "Promises",
  promisesNone: "No promises waiting. A note with a By date becomes one.",
  dueBy: (when: string) => `By ${when}`,
  wasDue: (when: string) => `Was due ${when}`,
  done: "Done",
  doneLabel: (what: string) => `Done: ${what}`,
  saving: "Saving…",
  byRahat: "Rahat picked this up from your note",
  notAPromise: "Not a promise",
  notAPromiseLabel: (what: string) => `Not a promise: ${what}`,

  cardsHeading: "By child",
  none: "You haven't noted anything yet. Write a note here, or from a child's page.",
  resultsHeading: "Search results",
  shown: (n: number, of: number) => `${n} of ${of} shown`,
  /** When the words were looked for by meaning: the closest first, not the newest. */
  found: (n: number, of: number) => (n === of ? `${n} found, the closest first` : `${n} of ${of} found, the closest first`),
  showMore: "Show more",
  showOlder: "Show older",
  noneMatch: "Nothing matches. Try other words, or clear the search.",

  onlyYou: "Only you",
  onRecordChild: (first: string) => `On the record: read by the staff who teach ${first}`,
  onRecordApplication: "On the record: read by everyone who handles admissions",
  onRecordPlain: "On the record",
  notAboutChild: "Not about a child",
  aboutSection: (sectionWord: string, label: string) => `${sectionWord} ${label}`,
  aboutApplication: "An admission application",
  aboutColleague: (name: string) => `About ${name}`,
  aboutMasked: "A child you no longer teach",
  applicationsCard: "Admission applications",
  maskedCard: "Children you no longer teach",

  howIWork: "How I like to work",
  howIWorkLead: "Only you read these.",
  howIWorkNone: "Nothing here yet.",
  addHowIWork: "Add how you like to work",
  addHowIWorkSave: "Add",
} as const;
