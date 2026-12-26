/**
 * What a member of staff's tools are handed for one question: the person's
 * own sign-in (so the database decides what each read returns, exactly as
 * for their screens), the school from the address, today in India, and this
 * session's Sections, read once and shared by the tools that name one.
 *
 * The model names a Section by the label the briefing gave it ("4-A",
 * "Nursery"); findSection matches it whatever its spacing, dash or case.
 */

import { sectionLabel } from "@/lib/school/labels";
import { readData } from "@/lib/supabase/read-guard";
import type { createClient } from "@/lib/supabase/server";

export type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

export type SectionRef = { id: string; label: string };

/** Who the person is at the school, as the pages' own gates ask it. */
export type StaffWho = {
  /** The school's admin, who reads every record, and holds "admit children" among their codes (#1025). */
  admin: boolean;
  /** The permission codes the person holds anywhere in the school (my_codes). */
  codes: readonly string[];
};

export type StaffToolContext = {
  db: ServerSupabase;
  /**
   * The person's own user id, from whoever built the context: their sign-in
   * for a question they typed, or Rahat's clock for a task run while they
   * are away, whose client (a one-minute pass, lib/supabase/away.ts) cannot
   * ask Supabase Auth who it is. A tool takes the person from here, never
   * from db.auth.
   */
  userId: string;
  schoolId: string;
  /**
   * The school's part of every staff page's address ("dev-school"), for a
   * read's button to one of the person's own pages ("Vihaan Mehta's
   * application", #623).
   */
  slug: string;
  /** Today in India, YYYY-MM-DD. */
  today: string;
  /** This session's Sections, read on first use and kept for the question. */
  sections(): Promise<SectionRef[]>;
  who: StaffWho;
  /**
   * The page the person asked from, as the bar sends it ("/dev-school/workspace/…"),
   * so "this document" is the one open on screen (./documents.ts); null for a
   * task Rahat's clock runs, which no page asked.
   */
  place?: string | null;
};

export function staffToolContext(
  db: ServerSupabase,
  school: { id: string; slug: string },
  today: string,
  who: StaffWho,
  userId: string,
  place: string | null = null,
): StaffToolContext {
  let read: Promise<SectionRef[]> | null = null;
  return { db, userId, schoolId: school.id, slug: school.slug, today, who, place, sections: () => (read ??= readSessionSections(db, school.id)) };
}

/** This session's Sections with their labels, as the briefing names them; none without a session. */
export async function readSessionSections(db: ServerSupabase, schoolId: string): Promise<SectionRef[]> {
  const school = readData(await db.from("schools").select("current_session_id").eq("id", schoolId).maybeSingle());
  const sessionId = school?.current_session_id ?? null;
  if (!sessionId) return [];
  const rows = readData(await db.from("sections").select("id, name, class_levels(name, short_name)").eq("school_id", schoolId).eq("session_id", sessionId)) ?? [];
  return rows
    .filter((s) => s.class_levels)
    .map((s) => ({ id: s.id, label: sectionLabel({ name: s.class_levels!.name, shortName: s.class_levels!.short_name }, s.name) }));
}

/**
 * A label without its spacing, dashes or case: "4 a", "4-A" and "4A" are one.
 * Letters and numbers of any script stay, with their vowel signs, so a school
 * whose Sections are "4-अ" and "4-ब" keeps them apart (sections_name_check
 * allows any name).
 */
const squash = (label: string) => label.normalize("NFC").toUpperCase().replace(/[^\p{L}\p{M}\p{N}]/gu, "");

/** A Class said as a word ("four") or as a Roman numeral ("IV"), as schools write Class VIII-A for 8-A. */
const CLASS_WORDS: Readonly<Record<string, number>> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
};
const ROMAN: Readonly<Record<string, number>> = {
  i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10, xi: 11, xii: 12,
};

/** Whether a word is a Class number in Roman numerals, I to XII, in any case. */
export const isRomanClass = (word: string): boolean => Object.hasOwn(ROMAN, word.toLowerCase());

/** The words before a roll number: "roll 4 a" gives roll 4 a leave, it does not name 4-A. */
const ROLL_WORDS = new Set(["roll", "number", "no", "num"]);

/**
 * A Class's number from one word: figures (Latin or Devanagari), a word or a Roman numeral. In what a
 * person says, a one-letter Roman numeral counts only in capitals, so "i" and "v" stay words; a
 * Section's own label is read in any case.
 */
export function classNumber(word: string, fromLabel: boolean): number | null {
  const figures = word.replace(/[\u0966-\u096F]/g, (d) => String(d.charCodeAt(0) - 0x0966));
  if (/^[0-9]+$/.test(figures)) return Number(figures);
  const lower = word.toLowerCase();
  if (CLASS_WORDS[lower] !== undefined) return CLASS_WORDS[lower];
  if (ROMAN[lower] !== undefined && (fromLabel || word.length > 1 || word === word.toUpperCase())) return ROMAN[lower];
  return null;
}

/** A word of the person's words, with what stands between it and the word before ("" when they are joined, as in "4a"). */
type SaidWord = { text: string; before: string; after: string };

function saidWords(words: string): SaidWord[] {
  const found = [...words.matchAll(/\p{N}+|[\p{L}\p{M}]+/gu)];
  return found.map((m, k) => {
    const start = m.index ?? 0;
    const end = start + m[0].length;
    const previousEnd = k === 0 ? 0 : (found[k - 1]!.index ?? 0) + found[k - 1]![0].length;
    const nextStart = k + 1 < found.length ? found[k + 1]!.index ?? words.length : words.length;
    return { text: m[0], before: words.slice(previousEnd, start), after: words.slice(end, nextStart) };
  });
}

/** Whether two words of a Section's name are said together: joined ("4a"), with spaces ("4 a") or with a dash ("4 - a"). */
const together = (between: string) => /^\s*$/.test(between) || /^\s*[-‐‑–—]\s*$/.test(between);

const sameWord = (a: string, b: string) => a.toUpperCase() === b.toUpperCase();

/**
 * Whether the person's words name this Section: "4-A", "4A", "4 a", "4 - A", "four A", "IV A",
 * "class 4 section A", and "8-A" for a school that writes VIII-A, each as words of their own ("14-A"
 * and "4-AB" are other Sections). The Class is compared by its number. A number after "roll" or
 * "number" is a roll number, not a Class, and a lone "a" after a number with another word following
 * ("Riya of 4 a medical leave") is the word "a", unless the person joined it to the number or said
 * "class" or "section". A name the bar hears is judged over every child the person could mean unless
 * they named the Section (#1550).
 */
export function sectionNamedIn(words: string, label: string): boolean {
  const name = saidWords(label.normalize("NFC"));
  if (name.length < 2) return wholeLabelIn(words, label);
  const said = saidWords(words.normalize("NFC"));
  const classPart = name.slice(0, -1).map((w) => w.text);
  const sectionPart = name[name.length - 1]!.text;
  return said.some((_, at) => sectionNamedAt(said, at, classPart, sectionPart));
}

function sectionNamedAt(said: readonly SaidWord[], at: number, classPart: readonly string[], sectionPart: string): boolean {
  const first = said[at]!;
  const before = said[at - 1]?.text.toLowerCase();
  let introduced = before === "class" || before === "section";
  if (at > 0 && first.before === "" && !introduced) return false;
  if (before !== undefined && ROLL_WORDS.has(before) && /^\.?\s*$/.test(first.before)) return false;
  let next = at;
  for (const [k, part] of classPart.entries()) {
    const word = said[next];
    if (word === undefined || (k > 0 && !together(word.before))) return false;
    const wanted = classNumber(part, true);
    if (wanted !== null ? classNumber(word.text, false) !== wanted : !sameWord(word.text, part)) return false;
    next += 1;
  }
  if (said[next]?.text.toLowerCase() === "section" && /^[\s,]+$/.test(said[next]!.before)) {
    introduced = true;
    next += 1;
  }
  const section = said[next];
  if (section === undefined || !together(section.before) || !sameWord(section.text, sectionPart)) return false;
  const following = said[next + 1];
  if (following !== undefined && section.after === "") return false;
  // Only a small "a", the word: "4 A today" with a capital is the Section, as "4 B today" is (the second reading of #1636).
  const loneA = section.text === "a" && /^\s+$/.test(section.before) && !introduced;
  if (loneA && following !== undefined && (/^[^\S\n]+$/.test(section.after) || !/\s/.test(section.after))) return false;
  return true;
}

/** A one-word Section name ("Nursery"), as a word of its own. */
function wholeLabelIn(words: string, label: string): boolean {
  const parts = label.normalize("NFC").split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);
  if (parts.length === 0) return false;
  const escaped = parts.map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const edge = "[\\p{L}\\p{M}\\p{N}]";
  return new RegExp(`(?<!${edge})${escaped.join("[\\s\\-‐‑–—]*")}(?!${edge})`, "iu").test(words.normalize("NFC"));
}

/** Whether the person asked from a page of one of these (a Section's, a group's or a test's), by its id in the page's address. */
export function onPageOf(ctx: Pick<StaffToolContext, "place">, ids: readonly string[]): boolean {
  const parts = new Set((ctx.place ?? "").split(/[/?#&=]/));
  return ids.some((id) => parts.has(id));
}

/** The Section the model named, or null when none (or more than one) is called that. */
export function findSection(sections: readonly SectionRef[], asked: string): SectionRef | null {
  const key = squash(asked);
  if (key.length === 0) return null;
  const found = sections.filter((s) => squash(s.label) === key);
  return found.length === 1 ? found[0] : null;
}

/** What a tool hands back when the model names a Section the school does not have: the ones it does. */
export function noSuchSection(sections: readonly SectionRef[], asked: string) {
  return {
    output: { notFound: `No Section called "${asked}" this session.`, sections: sections.map((s) => s.label) },
    line: "No such Section",
  };
}
