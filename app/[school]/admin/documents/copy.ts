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
      lineLabel: (n: number) => `Line ${n}`,
      linePlaceholder: (n: number) =>
        n === 1 ? "The address" : n === 2 ? "The affiliation number, phone and email" : "Anything else, such as your motto",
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
      sample: "Report card, Term 1 · रिपोर्ट कार्ड",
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
      text: "Dear parents, the Parent-Teacher Meeting for Term 1 will be held on Saturday, 14 November, from 9 am to 12 noon. अभिभावक-शिक्षक बैठक में आपका स्वागत है।",
      number: (number: string) => `Number ${number}`,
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
