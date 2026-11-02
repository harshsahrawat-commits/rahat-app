/**
 * The words of School set-up › Documents (the documents' core, pull request
 * 7): the school's letterhead, the font of its documents and the prefix of
 * its issue numbers. Read by app/[school]/admin/copy.test.ts with every other
 * area's words.
 */

import type { LetterheadPreset } from "@/lib/documents/look";

/** Nothing here names a Class or a Section, so the words need none of the school's own. */
export function documentsCopy() {
  return {
    title: "Documents",
    intro:
      "How your school's documents look: the letterhead at the top of the page, the font they are typed in, and the prefix of the numbers on what your school issues. Your staff's documents use them, and report cards and certificates will too.",
    letterhead: {
      heading: "Letterhead",
      note: "Your staff put it at the top of a document with Letterhead, in the editor's toolbar.",
      layout: "Layout",
      presets: {
        centred: {
          label: "Centred",
          description: "Your logo above the name, all centred, the way NCERT's Holistic Progress Cards open.",
        },
        two_logos: {
          label: "Two logos",
          description: "The board's logo on the left and yours on the right, with the name between them, as CBSE asked of report cards in 2017.",
        },
        logo_left: {
          label: "Logo on the left",
          description: "Your logo on the left with the name beside it, as many schools' letterheads are.",
        },
      } satisfies Record<LetterheadPreset, { label: string; description: string }>,
      name: "Name on the letterhead",
      nameHint: (schoolName: string) => `Leave it empty to print "${schoolName}", the name in Settings.`,
      lines: "Lines under the name",
      linesHint: "Up to three, printed smaller. Leave a line empty to leave it out.",
      lineLabel: (n: number) =>
        n === 1 ? "Line 1, such as the address" : n === 2 ? "Line 2, such as the affiliation number, phone and email" : "Line 3, such as your motto",
      logo: "Your school's logo",
      boardLogo: "The board's logo",
      boardLogoNote: "Upload the board's logo from your own copy. Rahat does not provide it.",
      logoHint: "A PNG, JPEG or WebP picture, up to 2 MB. A logo with a see-through background prints best.",
      noLogo: "No logo yet",
      choose: "Upload a picture",
      change: "Upload another",
      remove: "Remove",
      uploading: "Uploading…",
      uploaded: "Uploaded. Press Save to keep it.",
    },
    font: {
      heading: "Font",
      note: "Your documents are typed in it. Hindi is always set in Noto Sans Devanagari beside it.",
      sample: "Report card, Term 1",
      looksLike: (name: string) => `Looks like ${name}`,
    },
    prefix: {
      heading: "Number prefix",
      label: "Prefix",
      hint: "Two to ten capital letters or digits, such as your school's initials.",
      example: (number: string) => `The first report card this session will be numbered ${number}.`,
      noSession: "The numbers carry the current session, which you choose in Session and terms.",
      notSet: "Rahat can't issue documents until the prefix is set.",
      fixed: "Fixed, because your school has issued documents with it.",
      kinds: "Each kind counts on its own: RC for report cards, CT for certificates, CR for circulars and LT for letters.",
    },
    preview: {
      heading: "Preview",
      label: "A page of a circular with your letterhead and font",
      title: "Circular",
      date: "2 November 2026",
      text: "Dear parents, the Parent-Teacher Meeting for Term 1 will be held on Saturday, 14 November, from 9 am to 12 noon. We look forward to meeting you.",
      number: (number: string) => `Number ${number}`,
    },
    cards: {
      heading: "Report cards",
      intro:
        "Rahat has a Holistic Progress Card for each stage, shaped after NCERT's: about the child, their learning, and a summary in the words of the teacher, the child and the parent. Choose the card each stage uses, as it is or with your changes.",
      inUse: (date: string) => `In use since ${date}`,
      notChosen: "Not chosen yet. Rahat's card is ready.",
      draftWaiting: (date: string) => `Changes started on ${date}, not in use yet`,
      look: "Look at it",
      useIt: "Use this card",
      using: "Choosing…",
      back: "School set-up › Documents",
      rahats: "Rahat's card",
      shownInUse: "The card in use",
      shownDraft: "Your changes, not in use yet",
      shownVersion: (date: string) => `An earlier version, made on ${date}`,
      pageLabel: (name: string) => `The ${name} report card`,
      makeChanges: "Make changes",
      starting: "Opening…",
      activate: "Put these changes in use",
      activating: "Putting in use…",
      activateAsk: "Every report card for this stage is made from this layout from now on. The version in use now is kept, and can be used again.",
      activateYes: "Yes, put them in use",
      activated: "In use. Report cards for this stage are made from it now.",
      cancel: "Cancel",
      putBack: "Start again from Rahat's card",
      putBackAsk: "Your changes in this draft are replaced by Rahat's card.",
      putBackYes: "Yes, start again",
      putBackDone: "Started again from Rahat's card.",
      editing: "Change the words, move or delete what you don't need, and put records where you want them. Rahat saves as you type.",
      saving: "Saving…",
      saved: "Saved",
      notSaved: "Not saved. Rahat tries again as you type.",
      records: "Put a record here",
      recordsHint: "Click in the page where it should go, then choose the record. Report cards fill it in for each child.",
      recordsRepeat: "Subjects, assessments and areas: put their records in one row of a table, and the row is repeated for each.",
      groups: {
        card: "The card",
        child: "About the child",
        attendance: "Attendance",
        subjects: "Each subject",
        assessments: "Each assessment",
        areas: "Each area of learning",
        words: "In words",
      },
      versions: "Versions",
      versionsNone: "No versions yet. Rahat's card is used until you choose one.",
      versionLine: (made: string) => `Made on ${made}`,
      versionInUse: "In use",
      versionDraft: "Draft",
      versionRetired: (date: string) => `In use until ${date}`,
      versionFromRahat: "Rahat's card as it is",
      versionRahatChanged: "Rahat's card with your changes",
      versionFromExample: "From your example",
      versionByHand: "Made by hand",
      versionLook: "Look at it",
      versionUseAgain: "Use this version again",
      errors: {
        gone: "That version is not there any more. Reload the page.",
        notDraft: "That version is in use or was used before, so it can't change. Press Make changes to start new changes.",
        body: "Rahat couldn't save that page. Undo the last change and try again.",
        unknownRecord: "The page names a record Rahat doesn't know. Remove it and choose one from Put a record here.",
        unplaced: "Place everything Rahat could not place before putting the card in use.",
      },
    },
    save: "Save",
    saving: "Saving…",
    saved: "Saved. Documents show it the next time they are opened.",
    errors: {
      nameTooLong: "The name can be up to 120 characters.",
      lineTooLong: "Each line can be up to 150 characters.",
      tooManyLines: "The letterhead has room for three lines under the name.",
      prefix: "The prefix is two to ten capital letters or digits, with no spaces.",
      prefixFixed: "The prefix can't change now: your school has issued documents with it.",
      font: "Choose one of the four fonts.",
      layout: "Choose one of the three layouts.",
      logoType: "The logo must be a PNG, JPEG or WebP picture.",
      logoSize: "The logo can be up to 2 MB.",
      logoUnreadable: "Rahat couldn't read that picture. Try saving it again as a PNG.",
      logoGone: "That logo is not there any more. Upload it again.",
    },
  };
}

export type DocumentsCopy = ReturnType<typeof documentsCopy>;
