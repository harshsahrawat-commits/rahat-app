/**
 * The words of "What Rahat read" on a school's case file (docs/adapting-plan.md,
 * section 5.2, step 1; pull request A3), kept apart from the code that works
 * a reading out (reading-view.ts) so the forms in the browser carry the
 * words alone, not the readers' shapes and the editor's schema.
 *
 * The case file is the Rahat team's alone (the owner's decisions 8 and 18):
 * these words are never shown to anyone at a school.
 */

import type { CaseReader, ReaderMisfit } from "@/lib/adapting/case-reading";
import type { ProposeFailure } from "@/lib/adapting/propose";
import { SCHOOL_DOCUMENT_KIND_NAMES } from "@/lib/documents/school-documents";

export const READ_COPY = {
  /** On the case's list, under a document or a photo. */
  list: {
    link: "What Rahat read",
    linkAria: (title: string) => `What Rahat read in ${title}`,
    notRead: "Rahat has not read this yet.",
    checked: "checked",
    notChecked: "not checked yet",
  },
  back: (school: string) => `${school}, case file`,
  noSource: "That is not in this school's case file.",
  note: "A note is your own words, kept whole. There is no file for Rahat to read.",
  removed: "This was removed from the case file, so nothing is read from it. Put it back on the case file's page to read it.",
  original: {
    title: "The original",
    lead: "Kept as it was handed over.",
    open: "Open",
    openAria: (name: string) => `Open ${name}`,
    part: (n: number) => `Page ${n}`,
    pictureAlt: (name: string) => `The picture ${name}`,
    none: "This has no file.",
  },
  read: {
    title: "What Rahat read",
    lead: "What one of Rahat's readers made of this file, kept here as proposed set-up for you to check against the original. Nothing is saved to the school: it is applied only with the week-two plan, after the heads' go-ahead.",
    empty: "Rahat has not read this yet.",
    readOn: (day: string) => `Read on ${day}`,
    checked: (day: string) => `Checked against the file on ${day}`,
    notChecked: "Not checked against the file yet",
    cannotShow: "Rahat can't show this reading. Read the file again.",
    cutRows: (shown: number, all: number) => `The first ${shown} of ${all} are shown.`,
    earlier: "Earlier readings",
    earlierLead: "Kept, and no longer the reading in use.",
    removedOn: (day: string) => `Set aside on ${day}`,
  },
  marks: {
    check: "I checked this against the file",
    checkAria: (what: string) => `Record that you checked ${what} against the file`,
    uncheck: "Not checked after all",
    uncheckAria: (what: string) => `Take back that ${what} was checked`,
    remove: "This is wrong: set it aside",
    removeAria: (what: string) => `Set ${what} aside`,
    removeQuestion: "Set this reading aside? It is kept and marked, and you can put it back or read the file again.",
    removeConfirm: "Set aside",
    removing: "Setting aside…",
    cancel: "Cancel",
    putBack: "Put back",
    putBackAria: (what: string) => `Put ${what} back as the reading in use`,
    saving: "Saving…",
    gone: "That reading is no longer in this case file. Reload the page.",
    checkRemoved: "That reading was set aside. Put it back before recording that you checked it.",
    sourceRemoved: "This was removed from the case file. Put it back on the case file's page first.",
    noPicture: "The logo of this reading was not kept, so it can't be put back. Read the file again.",
  },
  ask: {
    title: "Read this file",
    again: "Read it again",
    lead: "Choose what this file is. Rahat reads it the way School set-up does and keeps what it read here.",
    reader: "This is a",
    readers: {
      planner: "Year planner",
      timetable: "Timetable sheet",
      report_card: "Report card",
      document: "Certificate, letter, circular or form",
      letterhead: "Letterhead",
      salary_sheet: "Salary sheet",
    } satisfies Record<CaseReader, string>,
    choose: "Choose",
    noneFit:
      "None of Rahat's set-up readers takes this kind of file. The year planner is a PDF or up to three photos; a report card, a certificate or a letter is a PDF, a picture or a Word file; a letterhead is a picture; the timetable and the salary sheet are Excel (.xlsx) or CSV.",
    tooLarge:
      "This file is larger than Rahat's set-up readers take: up to 10 MB for a year planner, a report card, a certificate or a letter, and 2 MB for a timetable sheet or a salary sheet.",
    several: "These are several files. A year planner is one PDF or up to three photos, and every other reader reads one file. Upload the one you want read on its own.",
    sessionName: "Session",
    sessionNameHint: "As the school writes it: 2026-27. A planner writes most dates without a year, so Rahat places them in this session.",
    sessionStartsOn: "First day",
    sessionEndsOn: "Last day",
    documentKind: "Kind of document",
    documentKinds: SCHOOL_DOCUMENT_KIND_NAMES,
    submit: "Read it",
    reading: "Reading… this can take a minute or two.",
    done: "Read. What Rahat made of it is above.",
    replaces: "Reading it again keeps the new reading and sets the one above aside.",
    errors: {
      reader: "Choose what this file is.",
      sessionName: "Type the session, as the school writes it: 2026-27.",
      sessionNameLong: "Keep the session's name to 40 characters.",
      sessionStart: "Choose the session's first day.",
      sessionEnd: "Choose the session's last day.",
      sessionOrder: "The last day must be on or after the first.",
      documentKind: "Choose the kind of document.",
      roles: "Choose what each column holds.",
    },
  },
  salary: {
    title: "Read the columns your way",
    lead: "Change any column Rahat read wrongly and read the sheet again. Only headings are read: no person's name or pay is copied.",
    holds: (letter: string, heading: string) => `Column ${letter}, "${heading}", holds`,
    submit: "Read it again with these",
  },
  misfit: {
    none: "This has no file to read.",
    type: "That reader doesn't take this kind of file.",
    size: "This file is larger than that reader takes.",
    pages: "A year planner is one PDF or up to three photos.",
    several: "That reader reads one file, and this has several.",
    letterheadPdf: "Rahat reads a letterhead from a picture, because the logo is cut from the very picture it reads. Upload a photo or a screenshot of this page and read that.",
  } satisfies Record<ReaderMisfit, string>,
  failures: {
    type: "That reader doesn't take this kind of file.",
    size: "This file is larger than that reader takes.",
    empty: "Rahat found nothing in this file to read.",
    pages: "A year planner is one PDF or up to three photos.",
    unreadable: "Rahat could not open this file. It may be damaged, or not the kind its name says.",
    session: "Check the session: its name, and its first and last day in order.",
    no_headings: "Rahat could not find the headings row in this sheet.",
    too_many: "This sheet has more rows than a school's week.",
    not_this_kind: "Rahat read the file and it is not that kind of paper. Choose what it is and read it again.",
    no_key: "Rahat's reader is not switched on here.",
    refused: "Rahat's reader would not read this file.",
    failed: "Rahat couldn't read it this time. Try again.",
  } satisfies Record<ProposeFailure, string>,
  refusals: {
    gone: "That is no longer in this case file. Reload the page.",
    removed: "That was removed from the case file. Put it back before reading it.",
    note: "A note has no file to read.",
    fetch: "The file couldn't be fetched. Try again.",
    changed: "The stored file is not the one the case recorded, so Rahat did not read it. Upload it again.",
    tooLarge: "What Rahat read is too much to keep as one reading.",
    keep: "Rahat read it but couldn't keep the reading. Try again.",
  },
  kinds: {
    calendar: "Year planner",
    timetable: "Timetable",
    report_card: "Report card",
    document: "Document",
    letterhead: "Letterhead",
    salary_sheet: "Salary sheet",
  } as Record<string, string>,
} as const;

