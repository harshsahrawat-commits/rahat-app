/**
 * Rahat's own relieving letter (L11b of docs/leaving-plan.md, Part 9: "the
 * office issues it from the leaver's page, with a number, a check line and
 * the principal's signature"; docs/leaving.md, "The relieving letter").
 *
 * Here, with nothing that runs only on the server or only in the browser:
 *   * the words "Make letter" starts from, in the school's
 *     letterhead, filled with the person's name, post, the day they joined
 *     and their last day, with the number and date left for Issue to fill in
 *     and a place for the principal's signature on the right. The admin can
 *     change any of it in the Workspace before it is issued;
 *   * the signer the Issue panel starts with: the principal, the admin's tap
 *     issuing it once she signs; when the principal is the one leaving, or
 *     there is none, the admin chooses;
 *   * which issued letters "Your time at the school" lists: those no
 *     correction has replaced, the newest first.
 *
 * The person's own words (a name, the school's name, a post) go in as words,
 * never read as Markdown: a name with an asterisk stays a name. Who may make,
 * issue and read a relieving letter is the database's (migration
 * 20261203090000_relieving_letter.sql).
 */

import { blocksFromMarkdown, withRecordPlaces } from "@/lib/documents/editor/markdown";
import { checkDocumentBody, type BodyProblem } from "@/lib/documents/editor/schema";
import { fieldChip } from "@/lib/documents/fields";
import { dayInWords } from "@/lib/school/dates";
import type { SigningSuggestion } from "@/lib/admissions/leaving";

export const RELIEVING_WORDS = {
  heading: "Relieving letter",
  greeting: "To whom it may concern",
  number: "Number:",
  date: "Date:",
  thanks: "We thank them for their service to the school and wish them every success.",
  principalRole: "Principal",
  /** The line under "It needs signatures before it is issued" on the Issue panel. */
  signersHint: "A relieving letter: the principal signs it in Rahat. Check who signs below; it is issued when the last signature, or your tap, completes it.",
  /** The school's name, when the school has none on record. */
  theSchool: "the school",
  /** The leaver's page in School set-up. */
  page: {
    intro: (name: string) =>
      `Rahat writes ${name}'s relieving letter in the school's letterhead, with the post, the day they joined and the last day. It opens in your Workspace, where you can change the words and send it for the principal's signature.`,
    make: "Make letter",
    making: "Making…",
    writing: "Being written",
    open: "Open",
    issuedHeading: "Issued",
    beingSigned: "Being signed",
    withdrawn: "Signing withdrawn",
    replacedBy: (number: string) => `Replaced by ${number}`,
    issuedOn: (number: string, day: string) => `${number}, issued on ${day}`,
    download: "Download",
    /** Who reads it: the admin, whoever holds "Issue relieving letters" (20261221230000, §5) and the person. */
    whoReads: (name: string) => `Once issued, only the school's admin, those who issue relieving letters and ${name} can read it.`,
    /** Someone else who issues relieving letters is writing one about them (audit F-062): in a Workspace the admin cannot open, or shared with the admin and listed above (#1573 review). */
    writtenBy: (writer: string, shared: boolean) =>
      `${writer || "Someone else who issues relieving letters"} is writing a relieving letter about them. ${shared ? "They shared it with you: open it above." : "Ask them to share it with you."}`,
  },
  /**
   * The Workspace page's "Relieving letters", for whoever issues the school's
   * relieving letters, who makes them too (audit F-062; Harsh, 5 December
   * 2026: a responsibility each school gives to any member of staff).
   */
  workspace: {
    heading: "Relieving letters",
    intro:
      "Staff whose last day is saved, in the past year or still to come. Make letter has Rahat write one in your Workspace, with their post, the day they joined and their last day, for you to check and send for the principal's signature.",
    lastDay: (day: string) => `Last day ${day}`,
    issued: (number: string) => `Issued as ${number}`,
    writing: "Being written",
    /** In someone else's Workspace ("" when their name is not saved). */
    writtenBy: (name: string) => (name ? `Being written by ${name}` : "Being written by someone else"),
    open: "Open",
    make: "Make letter",
    making: "Making…",
  },
  /** "Your time at the school". */
  yours: {
    heading: "Your relieving letter",
    none: "The school has not issued your relieving letter yet. Once it does, it will be here to download.",
    issuedOn: (number: string, day: string) => `${number}, issued on ${day}`,
    download: "Download letter",
  },
  /** The Issue panel, for a letter about a member of staff. */
  issue: {
    hint: (name: string) => `A letter about ${name}. Only the admin, those who issue relieving letters and ${name} can read it once it is issued.`,
  },
  errors: {
    noLastDay: "Save the last day first: the relieving letter names it.",
    noName: "Add the person's name first: the relieving letter names them.",
    notIssuer: "Only those who issue the school's relieving letters can make one.",
    ownLetter: "Your own relieving letter is made by the admin or another person who issues them.",
    beingWritten: "Someone else is already writing a relieving letter about this person. Ask them to share it with you.",
    notFound: "This member of staff is not on the school's list.",
    tryAgain: "Rahat couldn't make the letter just now. Please try again.",
  },
} as const;

/** What the letter is filled with, from the person's staff record and the school. */
export type RelievingLetterFacts = {
  name: string;
  /** Their post (designation), when the record has one. */
  post: string | null;
  /** The day they joined, when the record has one. */
  joinedOn: string | null;
  /** Their last day. */
  lastDay: string;
  schoolName: string;
};

/** The letter's title in the Workspace and on the issued copy. */
export function relievingLetterTitle(name: string): string {
  return `${RELIEVING_WORDS.heading}: ${name.trim()}`;
}

type Json = Record<string, unknown>;

const day = (iso: string) => dayInWords(iso) ?? iso;

/**
 * The letter as a Rahat document, checked by the editor's own schema. The
 * person's words take places written {{letter.…}} in the Markdown, so they
 * are never read as Markdown; the number and date of issue are Issue's own
 * places (card.number, card.date), filled in when it is issued.
 */
export function relievingLetterBody(f: RelievingLetterFacts): { ok: true; body: Json } | { ok: false; problem: BodyProblem } {
  const w = RELIEVING_WORDS;
  const words: Record<string, string> = {
    "letter.name": f.name.trim(),
    "letter.school": f.schoolName.trim() || w.theSchool,
    "letter.post": f.post?.trim() ?? "",
  };
  const post = words["letter.post"] ? " as {{letter.post}}" : "";
  const span = f.joinedOn ? ` from ${day(f.joinedOn)} to ${day(f.lastDay)}` : ` until ${day(f.lastDay)}`;
  const markdown = [
    "[The school's letterhead]",
    "",
    `${w.number} {{card.number}}`,
    `${w.date} {{card.date}}`,
    "",
    `## ${w.heading}`,
    "",
    w.greeting,
    "",
    `This is to certify that **{{letter.name}}** worked at {{letter.school}}${post}${span}, and was relieved of all duties at the close of work on ${day(f.lastDay)}.`,
    "",
    w.thanks,
    "",
    "[Signature place, right]",
  ].join("\n");
  const place = (key: string): Json | null => {
    if (key === "card.number" || key === "card.date") return fieldChip(key);
    const text = words[key];
    if (!text) return null;
    return key === "letter.name" ? { type: "text", text, marks: [{ type: "bold" }] } : { type: "text", text };
  };
  return checkDocumentBody({ type: "doc", content: withRecordPlaces(blocksFromMarkdown(markdown), place) });
}

/**
 * The signer the Issue panel starts a relieving letter with: the principal,
 * signing as Principal, and the admin's tap issuing it once she has signed.
 * When the principal is the one leaving, is not on the school's current
 * staff, or there is none, the place is left for the admin to fill.
 */
export function relievingLetterSigners(s: {
  me: string;
  principal: string | null;
  leaver: string | null;
  staff: readonly { userId: string }[];
}): SigningSuggestion {
  const ok = s.principal !== null && s.principal !== s.leaver && s.principal !== s.me && s.staff.some((x) => x.userId === s.principal);
  return {
    rows: [ok ? { userId: s.principal as string, role: RELIEVING_WORDS.principalRole } : { userId: "", role: "" }],
    completes: "issuer_taps",
    myRole: "",
    hint: RELIEVING_WORDS.signersHint,
  };
}

/** An issued letter about the person, as "Your time at the school" reads it. */
export type IssuedLetter = { id: string; number: string; title: string; issuedOn: string; replacesId: string | null };

/** The letters no correction has replaced, the newest first. */
export function standingLetters<T extends IssuedLetter>(letters: readonly T[]): T[] {
  const replaced = new Set(letters.map((x) => x.replacesId).filter((x): x is string => x !== null));
  return letters
    .filter((x) => !replaced.has(x.id))
    .sort((a, b) => (a.issuedOn === b.issuedOn ? b.number.localeCompare(a.number) : b.issuedOn.localeCompare(a.issuedOn)));
}
