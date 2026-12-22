/**
 * The words of School set-up › Documents (the documents' core, pull request
 * 7): the school's letterhead, the font of its documents and the prefix of
 * its issue numbers. Read by app/[school]/admin/copy.test.ts with every other
 * area's words.
 */

import type { GradeBandsProblem } from "@/lib/documents/grade-bands";
import type { LetterheadPreset } from "@/lib/documents/look";
import { SCHOOL_DOCUMENT_KIND_NAMES } from "@/lib/documents/school-documents";

/** Nothing here names a Class or a Section, so the words need none of the school's own. */
export function documentsCopy() {
  const cards = {
    heading: "Report cards",
    intro:
      "Rahat has a Holistic Progress Card for each stage, shaped after NCERT's: about the child, their learning, and a summary in the words of the teacher, the child and the parent. Choose the card each stage uses, as it is or with your changes.",
    inUse: (date: string) => `In use since ${date}`,
    notChosen: "Not chosen yet. Rahat's card is ready.",
    draftWaiting: (date: string) => `Changes started on ${date}, not in use yet`,
    look: "Preview",
    useIt: "Use card",
    using: "Choosing…",
    back: "School set-up › Documents",
    rahats: "Rahat's card",
    shownInUse: "The card in use",
    shownDraft: "Your changes, not in use yet",
    shownVersion: (date: string) => `An earlier version, made on ${date}`,
    pageLabel: (name: string) => `The ${name} report card`,
    makeChanges: "Make changes",
    starting: "Opening…",
    activate: "Use changes",
    activating: "Using…",
    activateAsk: "Every report card for this stage is made from this layout from now on.",
    // Said only when a version is in use now (#521).
    activateKept: "The version in use now is kept, and can be used again.",
    activateYes: "Use changes",
    activated: "In use. Report cards for this stage are made from it now.",
    cancel: "Cancel",
    putBack: "Reset card",
    putBackAsk: "Your changes in this draft are replaced by Rahat's card.",
    putBackYes: "Reset card",
    putBackDone: "Started again from Rahat's card.",
    editing: "Change the words, move or delete what you don't need, and put records where you want them. Rahat saves as you type.",
    saving: "Saving…",
    saved: "Saved",
    notSaved: "Not saved. Rahat tries again as you type.",
    // While Rahat changes the draft from the bar (lib/documents/rahat-writes.ts).
    rahatAnswering: "Rahat is answering. You can type again as soon as it finishes.",
    rahatChanged: "Rahat changed this draft. Reload the page to see it before you go on.",
    // Coming back to a draft left a moment ago, when it could not be read again.
    lastWords: "Reload the page to see your last words before you go on.",
    records: "Add record",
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
    versionFromExample: "From your school's own card",
    versionByHand: "Made by hand",
    versionLook: "Preview",
    versionUseAgain: "Use again",
    errors: {
      gone: "That version is not there any more. Reload the page.",
      notDraft: "That version is in use or was used before, so it can't change. Press Make changes to start new changes.",
      body: "Rahat couldn't save that page. Undo the last change and try again.",
      unknownRecord: "The page names a record Rahat doesn't know. Remove it and choose one from Add record.",
      unplaced: "Settle everything under For you to place before putting the card in use.",
    },
    // "Show Rahat your card" (pull request 8): the school's own card, rebuilt as a draft.
    example: {
      heading: "Your school's own card",
      intro: "Upload the card your school uses now. Rahat rebuilds it here as a draft, with Rahat's records in their places, for you to check before it is used.",
      open: "Show Rahat your card",
      choose: "The card",
      hint: "One file, up to 10 MB: a PDF of the card, a photo of its page, or a Word file (.docx). A blank card works, and so does one filled in for a child: Rahat copies nothing about the child.",
      draftNote: "Your changes not yet in use stay in Versions. Rahat's reading becomes the new draft.",
      read: "Read card",
      uploading: "Uploading…",
      readingShort: "Reading…",
      reading: "Rahat is reading your card. This takes a minute or two.",
      done: (placed: number, left: number) =>
        left === 0
          ? `Rahat rebuilt your card with ${placed} ${placed === 1 ? "record" : "records"} in place. Check it, then put it in use.`
          : `Rahat rebuilt your card with ${placed} ${placed === 1 ? "record" : "records"} in place, and ${left} ${left === 1 ? "place" : "places"} for you to settle below.`,
      cancel: "Cancel",
      errors: {
        none: "Choose the card first.",
        type: "Choose a PDF, a photo (JPEG, PNG or WebP) or a Word file (.docx).",
        size: "The card can be up to 10 MB.",
        empty: "That file is empty.",
        uploadStart: "Rahat couldn't start the upload. Try again.",
        uploadFailed: "The upload didn't finish. Check your connection and try again.",
        gone: "The upload didn't arrive. Choose the card and try again.",
        notThatKind: "That file isn't the kind its name says. Save it again and upload it once more.",
        unreadable: "Rahat couldn't open that file. Try a PDF of the card.",
        notACard: "That doesn't look like a report card. Upload your school's card, blank or filled in.",
        readUnavailable: "Rahat can't read cards here yet.",
        readFailed: "Rahat couldn't read your card this time. Try again, or try a PDF or a clearer photo.",
        tooMany: "Rahat has read several cards for you in the last few minutes. Wait ten minutes and try again.",
      },
      // The school's card beside the draft Rahat made from it (pull request 9).
      view: {
        heading: "Your card, as uploaded",
        opening: "Opening your card…",
        none: "This version wasn't made from your school's card.",
        gone: "Rahat couldn't find your card. Upload it again with Show Rahat your card.",
        unreadable: "Rahat couldn't open your card to show it here.",
        picture: (name: string) => `Your card as uploaded: ${name}`,
      },
    },
    // The card filled in for one child, only for looking (pull request 9, part 2; the owner's answer 2a).
    fill: {
      show: "What the page shows",
      draft: "Draft",
      layout: "Layout",
      filled: "Filled for a child",
      intro: "Choose a child and a term to see this card filled in with their records. It's only for looking: nothing is saved, issued or sent to the family.",
      child: "Child",
      childHint: "Type part of a name, or an admission number.",
      searching: "Looking…",
      noMatch: "No child matches that.",
      more: "More children match. Type more of the name.",
      where: { never: "Not placed yet", joins: (label: string) => `Joins ${label}`, last: (label: string) => `Last in ${label}` },
      otherChild: "Change child",
      term: "Term",
      termNoMarks: (name: string) => `${name} (no marks published yet)`,
      noTerms: "Add the current session's terms in School set-up › Session to see the card filled in.",
      filling: "Filling in the card…",
      heading: (child: string, term: string) => `Filled for ${child} · ${term}`,
      pageLabel: (name: string, child: string) => `The ${name} report card, filled for ${child}`,
      noPlace: "That child wasn't on the school's register during this term. Choose another term or child.",
      notFound: "Rahat couldn't find that child or term. Reload the page and choose again.",
      // A look-only page: a failed read never says "Couldn't save" (#513).
      readFailed: "Rahat couldn't read the school's records just now. Try again in a moment.",
      retry: "Try again",
    },
    unplaced: {
      heading: "For you to place",
      intro: "Rahat left these places empty on the card. Put a record there with Add record, or leave the place as it is, then press Done.",
      noRecord: "Rahat has no record for this.",
      maybe: (label: string) => `It might be ${label}.`,
      done: "Done",
      waiting: "Settle each place under For you to place first.",
    },
    // The grades this stage's card prints beside each subject's marks (#512; the owner's answer 4a, audit F-122).
    grades: {
      heading: "Grades",
      cbse: "This card prints CBSE's grades until you change them.",
      own: "This card prints your school's grades.",
      noPlace: "This card has no Grade place. Add one with Add record to print these.",
      grade: "Grade",
      marks: "Marks",
      range: (from: number, to: number) => (from === to ? `${from}%` : `${from} to ${to}%`),
      kept: "A card already issued keeps the grades it was printed with.",
      change: "Change",
      from: "From %",
      hint: "Highest first. Each grade starts at the lowest whole percentage that earns it, and the last starts at 0.",
      rowGrade: (row: number) => `Grade, row ${row}`,
      rowFrom: (row: number) => `From %, row ${row}`,
      remove: "Remove",
      add: "Add grade",
      cbseFill: "CBSE grades",
      cbseFillHint: "CBSE grades fills in CBSE's eight. Press Save to use them.",
      save: "Save",
      saving: "Saving…",
      cancel: "Cancel",
      saved: "Saved. Cards filled from now on print these grades.",
      errors: {
        stage: "Rahat couldn't tell which card this is. Reload the page and try again.",
        problem: (problem: GradeBandsProblem, row: number | null) => {
          const at = row === null ? "" : `Row ${row + 1}: `;
          switch (problem) {
            case "count":
              return "Give between 2 and 12 grades.";
            case "grade":
              return `${at}give the grade a name of up to 24 characters.`;
            case "repeated":
              return `${at}that grade is already used above.`;
            case "from":
              return `${at}give a whole percentage from 0 to 100.`;
            case "order":
              return `${at}start this grade below the one above it.`;
            case "last":
              return "Start the last grade at 0, so every mark has a grade.";
          }
        },
        refused: "Rahat couldn't save those grades. Check each row and try again.",
      },
    },
  };

  // "Show Rahat your document" (after pull request 9; the owner, 3 November 2026): the school's other documents,
  // read like its report cards. `editor` is the report card's words where a document's page and review say them differently.
  const showErrors = {
    ...cards.example.errors,
    none: "Choose the document first.",
    size: "The document can be up to 10 MB.",
    gone: "The upload didn't arrive. Choose the document and try again.",
    unreadable: "Rahat couldn't open that file. Try a PDF of the document.",
    notACard: "That doesn't look like a school document. Upload a certificate, a letter, a circular or a form your school uses.",
    readUnavailable: "Rahat can't read documents here yet.",
    readFailed: "Rahat couldn't read your document this time. Try again, or try a PDF or a clearer photo.",
    tooMany: "Rahat has read several documents for you in the last few minutes. Wait ten minutes and try again.",
    kind: "Choose what the document is.",
    name: "Give the document a name, up to 100 characters.",
  };
  const shownDone = (placed: number, left: number) =>
    left === 0
      ? `Rahat rebuilt your document with ${placed} ${placed === 1 ? "record" : "records"} in place. Check it, then put it in use.`
      : `Rahat rebuilt your document with ${placed} ${placed === 1 ? "record" : "records"} in place, and ${left} ${left === 1 ? "place" : "places"} for you to settle.`;
  const schoolDocuments = {
    heading: "The school's documents",
    intro:
      "Certificates, letters, circulars and forms your school already uses. Show Rahat one, and Rahat rebuilds it here in your format, with the child's and the school's details in their places, for you to check before it is used.",
    none: "None yet. Show Rahat a certificate, a letter or a form your school uses.",
    kinds: SCHOOL_DOCUMENT_KIND_NAMES,
    inUse: (date: string) => `In use since ${date}`,
    draftWaiting: (date: string) => `Changes started on ${date}, not in use yet`,
    notInUse: "Not in use yet",
    look: "Preview",
    show: {
      open: "Show Rahat a document",
      heading: "Show Rahat a document",
      choose: "The document",
      hint: "One file, up to 10 MB: a PDF, a photo of the page, or a Word file (.docx). Blank or filled in for a child: Rahat copies nothing about the child.",
      kind: "What is it?",
      name: "Its name",
      nameHint: "As your staff will look for it, such as Bonafide certificate.",
      sameName: "If your school already has a document of this kind with this name, Rahat's reading becomes new changes to it. Every version is kept.",
      read: "Read it",
      uploading: "Uploading…",
      readingShort: "Reading…",
      reading: "Rahat is reading your document. This takes a minute or two.",
      done: shownDone,
      cancel: "Cancel",
      errors: showErrors,
    },
    editor: {
      ...cards,
      heading: "The school's documents",
      shownInUse: "The document in use",
      pageLabel: (name: string) => `${name}, as Rahat makes it`,
      activateAsk: "Your staff make this document from this layout from now on.",
      activateKept: "The version in use now is kept, and can be used again.",
      activated: "In use. Your staff make this document from it now.",
      versionsNone: "No versions yet.",
      versionFromExample: "From your school's own document",
      recordsHint: "Click in the page where it should go, then choose the record. Rahat fills it in for each child.",
      groups: { ...cards.groups, card: "The document and the school" },
      errors: { ...cards.errors, unplaced: "Settle everything under For you to place before putting the document in use." },
      example: {
        ...cards.example,
        heading: "Your school's own document",
        intro: "Upload a new copy of this document. Rahat reads it again as new changes, for you to check before they are used.",
        open: "Show again",
        choose: "The document",
        hint: "One file, up to 10 MB: a PDF, a photo of the page, or a Word file (.docx). Blank or filled in for a child: Rahat copies nothing about the child.",
        read: "Read it",
        reading: "Rahat is reading your document. This takes a minute or two.",
        done: shownDone,
        errors: showErrors,
        view: {
          ...cards.example.view,
          heading: "Your document, as uploaded",
          opening: "Opening your document…",
          none: "This version wasn't made from your school's document.",
          gone: "Rahat couldn't find your document. Upload it again with Show again.",
          unreadable: "Rahat couldn't open your document to show it here.",
          picture: (name: string) => `Your document as uploaded: ${name}`,
        },
      },
      fill: {
        ...cards.fill,
        intro: "Choose a child to see this document filled in with their records. It's only for looking: nothing is saved, issued or sent.",
        introSchool: "This document names no child, so here it is filled in with the school's own records. It's only for looking: nothing is saved, issued or sent.",
        noTerms: "Add the current session's terms in School set-up › Session to see the document filled in.",
        filling: "Filling in the document…",
        headingChild: (child: string) => `Filled for ${child}`,
        headingSchool: "Filled with the school's records",
        pageLabel: (name: string, child: string) => `${name}, filled for ${child}`,
        notFound: "Rahat couldn't find that child. Reload the page and choose again.",
        // A document that needs no term fills from the place the child holds today, else their latest; this is a child who never had one.
        noPlace: "That child has no place on the school's register yet. Choose another child.",
      },
      unplaced: {
        ...cards.unplaced,
        intro: "Rahat left these places empty on the document. Put a record there with Add record, or leave the place as it is, then press Done.",
      },
    },
  };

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
      name: "Name",
      nameHint: (schoolName: string) => `Leave it empty to print "${schoolName}", the name in Settings.`,
      lines: "Lines under the name",
      linesHint: "Up to three, printed smaller. Leave a line empty to leave it out.",
      lineLabel: (n: number) => `Line ${n}`,
      /** What goes on each line, under its box (the label is only "Line 1", "Line 2", "Line 3"). */
      lineHint: (n: number) =>
        n === 1 ? "Such as the address." : n === 2 ? "Such as the affiliation number, phone and email." : "Such as your motto.",
      logo: "School logo",
      boardLogo: "Board logo",
      boardLogoNote: "Upload the board's logo from your own copy. Rahat does not provide it.",
      logoHint: "A PNG, JPEG or WebP picture, up to 2 MB. A logo with a see-through background prints best.",
      noLogo: "No logo yet",
      choose: "Upload picture",
      change: "Upload another",
      remove: "Remove",
      uploading: "Uploading…",
      uploaded: "Uploaded. Press Save to keep it.",
      // "Read paper" (pull request 8, part 2): the letterhead read from the school's own paper.
      read: {
        intro: "Rahat can read your letterhead from a page that carries it, such as a letter or a report card, and fill in the layout, name, lines, logo and font below for you to check.",
        open: "Read paper",
        choose: "The page",
        hint: "One file, up to 10 MB: a PDF, of which Rahat reads the first page, or a photo of the page (JPEG, PNG or WebP).",
        read: "Read letterhead",
        preparing: "Opening…",
        uploading: "Uploading…",
        readingShort: "Reading…",
        reading: "Rahat is reading your letterhead. This takes up to a minute.",
        cancel: "Cancel",
        done: (r: { lines: number; logo: boolean; boardLogo: boolean; twoLogos: boolean }) => {
          const filled = [
            "the layout",
            "the name",
            r.lines > 0 ? `${r.lines} ${r.lines === 1 ? "line" : "lines"} under it` : null,
            r.logo ? (r.twoLogos && r.boardLogo ? "both logos" : "your logo") : null,
            "the font",
          ].filter((x): x is string => x !== null);
          const list = `${filled.slice(0, -1).join(", ")} and ${filled[filled.length - 1]}`;
          const missing = !r.logo
            ? " It found no logo: upload yours below."
            : r.twoLogos && !r.boardLogo
              ? " It found no board's logo: upload it below."
              : "";
          return `Rahat filled in ${list} from your paper.${missing} Check each one, then press Save to keep them.`;
        },
        errors: {
          none: "Choose the page first.",
          type: "Choose a PDF or a photo of the page (JPEG, PNG or WebP).",
          size: "The page can be up to 10 MB.",
          empty: "That file is empty.",
          pdf: "Rahat couldn't open that PDF. Try a photo of the page.",
          uploadStart: "Rahat couldn't start the upload. Try again.",
          uploadFailed: "The upload didn't finish. Check your connection and try again.",
          gone: "The upload didn't arrive. Choose the page and try again.",
          notThatKind: "That file isn't the kind its name says. Save it again and upload it once more.",
          unreadable: "Rahat couldn't open that picture. Try another photo of the page.",
          noLetterhead: "Rahat found no letterhead at the top of that page. Choose a page that opens with your school's name.",
          readUnavailable: "Rahat can't read letterheads here yet.",
          readFailed: "Rahat couldn't read your letterhead this time. Try again, or try a clearer photo.",
          tooMany: "Rahat has read several pages for you in the last few minutes. Wait ten minutes and try again.",
        },
      },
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
      kinds: "Each kind counts on its own: RC for report cards, CT for certificates, CR for circulars, LT for letters, FM for forms and OT for anything else.",
    },
    preview: {
      heading: "Preview",
      label: "A page of a circular with your letterhead and font",
      title: "Circular",
      date: "2 November 2026",
      text: "Dear parents, the Parent-Teacher Meeting for Term 1 will be held on Saturday, 14 November, from 9 am to 12 noon. We look forward to meeting you.",
      number: (number: string) => `Number ${number}`,
    },
    slides: {
      heading: "Presentations",
      intro:
        "Your staff's presentations start in the school's own look: your logo and name from the letterhead above, on the title slide and small in a corner of the others, in your documents' font. Choose the colour of their titles. A teacher can still give a presentation one of four plain looks instead.",
      colour: "Title colour",
      swatches: [
        { name: "Navy, Rahat's own", colour: "#1F3A5F" },
        { name: "Maroon", colour: "#7A1F2B" },
        { name: "Green", colour: "#1E5631" },
        { name: "Blue", colour: "#1D4ED8" },
        { name: "Purple", colour: "#5B2A86" },
        { name: "Teal", colour: "#0F5E63" },
        { name: "Rust", colour: "#9A3412" },
        { name: "Charcoal", colour: "#1F2937" },
      ],
      other: "Another colour",
      chosen: (name: string) => `Titles in ${name}`,
      otherName: (colour: string) => `the colour ${colour}`,
      previewLabel: "Two slides of a presentation in your school's look",
      previewTitle: "Parent-teacher meeting",
      previewSubtitle: "Saturday, 15 November, 9 am to 12 noon",
      previewPointsTitle: "What we will talk about",
      previewPoints: ["How your child is doing this term", "The work of the coming weeks", "Your questions"],
      saved: "Saved. Presentations show the new colour the next time they are opened.",
      error: "Choose one of the colours, or another colour.",
      /** The school's slide template (the slides plan, pull request 7). */
      template: "The school's slide template",
      templateIs: (title: string) =>
        `Staff can start a new presentation from a copy of "${title}", under New presentation in their Workspace. Whoever made it changes it on its own page, and new copies follow.`,
      templateNone:
        "None yet. To give staff one, open one of your own presentations in the Workspace and press Make template. A PowerPoint file you upload there becomes a presentation with Make slides. The principal can do it too.",
      templateStop: "Remove template",
      templateStopped: "Done. New presentation no longer offers it. The presentation itself stays as it was.",
      templateChanged: "The school's slide template has changed since this page opened. Reload the page to see which presentation it is now.",
    },
    cards,
    schoolDocuments,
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
