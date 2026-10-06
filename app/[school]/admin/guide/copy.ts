/**
 * The words of the welcome guide's set-up page (docs/admissions.md, step 10):
 * the four parts the admin writes, each Class's book list, and how parents see
 * it. Class and Section come from the school's own words (lib/terms.ts).
 */

import type { GuidePart } from "@/lib/school/welcome-guide-rules";
import type { Terms } from "@/lib/terms";

export function welcomeGuideCopy(t: Terms) {
  return {
    title: "Welcome guide",
    intro: `What a new family reads after their first sign-in: your school's timings, the first day, the uniform and whom to contact, and the book list for their child's ${t.Class}. Keep it up to date: parents always see it as it is now.`,
    // Until step 11 of docs/admissions.md shows the guide to parents; that step removes it.
    notYet: "Parents can't open the guide in Rahat yet. It reaches them in the next update: once after they confirm their child, and from their menu.",
    textHeading: "About your school",
    parts: {
      timings: {
        label: "School timings",
        hint: "Such as \"7:45 am to 2 pm, and 8 am to 12 noon for the youngest children.\"",
      },
      first_day: { label: "The first day", hint: "What to bring, where to come, and whom to ask for." },
      uniform: { label: "Uniform", hint: "Where to buy it, and what a child needs." },
      contacts: {
        label: "Whom to contact",
        hint: "The office's phone and email, and when someone answers. Parents also see their child's Class teacher.",
      },
    } satisfies Record<GuidePart, { label: string; hint: string }>,
    count: (used: number, limit: number) => `${used.toLocaleString("en-IN")} of ${limit.toLocaleString("en-IN")} characters`,
    save: "Save the guide",
    saving: "Saving…",
    saved: "Saved.",
    lastSaved: (when: string) => `Last saved ${when}.`,
    listsHeading: "Book lists",
    listsIntro: `Each ${t.Class}'s book list, as your school's own file: one PDF, or up to three photos of the printed list. Upload a new one when the list changes, usually every year. Parents see the newest; the earlier ones stay here as records.`,
    noClasses: `Add your ${t.Classes} first, under ${t.Classes} and ${t.Sections}.`,
    noList: "No book list yet",
    current: (pages: number, when: string) => `${pages === 1 ? "1 page" : `${pages} pages`}, uploaded ${when}`,
    open: (n: number, of: number) => (of === 1 ? "Open" : `Open page ${n}`),
    upload: "Upload a list",
    uploadNew: "Upload a new list",
    choose: (klass: string) => `The book list for ${klass}`,
    chooseHint: "One PDF, or up to three photos: JPEG or PNG, up to 10 MB each.",
    uploading: (done: number, total: number) => (total === 1 ? "Uploading…" : `Uploading ${done} of ${total}…`),
    uploaded: (klass: string) => `Done. This is now the book list for ${klass}.`,
    cancel: "Cancel",
    earlier: (n: number) => (n === 1 ? "1 earlier list" : `${n} earlier lists`),
    earlierList: (when: string, pages: number) => `Uploaded ${when}, ${pages === 1 ? "1 page" : `${pages} pages`}`,
    linksNote: "Each link works for ten minutes; reload the page for new ones.",
    couldntOpen: "Couldn't make the links to the files just now; reload the page.",
    preview: {
      heading: "How parents see it",
      intro: `A parent sees the guide for their own child: these parts, their child's Class teacher once the child is in a ${t.Section}, and their ${t.Class}'s book list.`,
      notWritten: "Not written yet: parents don't see this part.",
      nothing: `Nothing written yet. Parents will see the book list for their child's ${t.Class} on its own.`,
    },
    errors: {
      tooLong: (label: string, limit: number) => `Keep "${label}" to ${limit.toLocaleString("en-IN")} characters.`,
      none: "Choose the book list's file first.",
      many: "Up to three photos make one list. For more pages, upload one PDF.",
      pdf: "A PDF is the whole list on its own: choose it alone, or up to three photos.",
      type: "Choose a PDF, a JPEG or a PNG.",
      size: "Each file can be up to 10 MB.",
      empty: "That file is empty.",
      classGone: `That ${t.Class} is no longer in your school. Reload the page.`,
      uploadStart: "Couldn't start the upload. Try again in a moment.",
      uploadFailed: "The file couldn't be uploaded. Check your connection and try again.",
      nothingArrived: "The file didn't arrive. Try the upload again.",
      unavailable: "Uploads can't be made just now. Try again later.",
      notAllowed: "Only the school's admin writes the welcome guide.",
      tryAgain: "Couldn't reach Rahat just now. Try again in a moment.",
      couldntSave: "Couldn't save. Try again in a moment.",
    },
  };
}
