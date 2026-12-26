/**
 * What Board registration shows of each child: which details are missing, do
 * not match the admission form or are not written as the board asks, who can
 * put each right, and the counts of a Section (Harsh, 22 December 2026; the
 * plan's checks 2 and 7).
 *
 * The office types only the APAAR ID (audit F-006 a). A name, a birth date,
 * the gender and the category are the family's to change, so for those the
 * office can only ask the family (audit F-004). CBSE asks for full names, with
 * no initials and no title (its circular of 11 September 2025); "Late" round a
 * parent's name is told as a school's own list is read
 * (lib/adapting/student-list.ts). What only looks wrong (an initial, a
 * name unlike the form's) stops being something to check once the family has
 * confirmed the details: they have looked, and a child may have no more name
 * than that. A missing birth date, gender, category or APAAR ID is missing
 * whoever confirmed.
 *
 * The database decides which children the person sees and which details they
 * may read (board_registration(), migrations 20261225040000 and 20261225070000). Pure: no
 * Supabase, no React.
 */

import { formatDate } from "@/lib/dates";
import { NAME_TITLES, namePartsWith } from "@/lib/adapting/student-list";
import { CHILD_ID_WORDS } from "@/lib/admissions/child-ids";
import { checkLabel, dueByAsk, isDue, NOTE_LONGEST, toConfirmation } from "@/lib/parent/confirmation";
import { indianDay } from "@/lib/pay/payslip";
import { sectionLabel } from "@/lib/school/labels";

/** The details of the page the office can ask a family to check. */
export type AskField = "full_name" | "date_of_birth" | "gender" | "social_category" | "father_name" | "mother_name";

/** One child, as board_registration() gives them. */
export type BoardChildRow = {
  id: string;
  name: string;
  admission_no: string | null;
  /** Whether the person may read the birth date, and the parents' names, on the child's record. */
  sees_details: boolean;
  date_of_birth: string | null;
  sees_family: boolean;
  father_name: string | null;
  mother_name: string | null;
  /** As kept (lib/admissions/gender-category.ts), null until the family gives it; whoever admits children reads both. */
  gender: string | null;
  social_category: string | null;
  apaar_id: string | null;
  /** What the family wrote on the admission form, for a child who came by it. */
  form: { name: string; date_of_birth: string | null; apaar_id: string | null; apaar_declined: boolean } | null;
  /** When the office last asked the family to check a detail, while it waits for them. */
  asked: Partial<Record<AskField, string>>;
  /** The last day, when it comes before the board's days end. */
  leaves_on: string | null;
  /** Whether a parent signs in for the child. */
  on_rahat: boolean;
  needed_since: string | null;
  confirmed_at: string | null;
  confirmed_by_name: string | null;
  confirmed_by_relation: string | null;
};

export type BoardSectionRow = { section_id: string; standard_level: number; asks_from: string; asks_until: string; children: BoardChildRow[] };

export type SectionRow = { id: string; name: string | null; class_levels: { name: string; short_name: string; sort_order: number } | null };

/** One thing the page says of a child's detail. */
export type BoardLine =
  /** Only the family changes it: the office asks them, with this note to start from. */
  | { kind: "ask"; field: AskField; label: string; text: string; note: string; askedAt: string | null }
  /** The office types it. `counts` is false when the family declined it, so there is nothing to put right. */
  | { kind: "apaar"; label: string; text: string; offered: string | null; counts: boolean }
  /** Only to know. */
  | { kind: "note"; label: string; text: string };

export type BoardCounts = { children: number; confirmed: number; toCheck: number; leaving: number };
export type BoardSection = { id: string; label: string; children: BoardChildRow[]; counts: BoardCounts };

const MISSING = "Missing.";
const PLEASE_ADD = "Please add it: the board needs it.";
const says = (value: string) => `The admission form says ${value}.`;
const blank = (value: string | null) => value === null || value.trim() === "";

/** A name as two writings of it are compared: capitals, dots and spaces apart. */
const plain = (name: string) => name.normalize("NFC").toLocaleLowerCase("en-IN").replace(/[.\s]+/g, " ").trim();

/** Titles that are part of a child's or a mother's own name: "Sri Lakshmi", "Shri Devi". */
const IN_A_NAME = new Set(["shriman", "shri", "sri", "श्री"]);
const HER_TITLES = NAME_TITLES.filter((t) => !IN_A_NAME.has(t));
/** Each name apart from the titles before it and the words that say the parent has died. A father is no "MS" and a mother no "MR": in capitals those are initials. */
const NAME_OF = {
  full_name: namePartsWith(HER_TITLES),
  father_name: namePartsWith(NAME_TITLES, ["ms", "km", "smt", "mrs"]),
  mother_name: namePartsWith(HER_TITLES, ["mr", "sh"]),
};

/**
 * Whether a word of a name is initials: one letter, or two or three in capitals ("KP Singh", "Suresh RK", "MS Nair" after
 * his title). Where the whole name is in capitals only letters that no name could be are ("KP SINGH"; "OM RAO" and
 * "RAM LAL" are names), and a last word of three letters that can be a name is a surname in capitals ("Rohan DAS").
 */
function isInitials(word: string, allCapitals: boolean, last: boolean): boolean {
  if (/^\p{L}$/u.test(word)) return true;
  if (!/^\p{Lu}{2,3}$/u.test(word) || word === "SRI") return false;
  const canBeAName = /[AEIOUY]/.test(word);
  return !canBeAName || !(allCapitals || (last && word.length === 3));
}

/** "Late Shri", as the page quotes "Late. Shri."; the dots of a day ("Died 12.3.2021") stay. */
const withoutDots = (words: string) => words.replace(/\.(?!\p{N})/gu, " ").replace(/\s+/g, " ").replace(/ (?=[)\]])/g, "").trim();

/** What a name has that the board does not take: words round it, or initials in it. Null when it has neither. */
function notFull(field: keyof typeof NAME_OF, written: string): string | null {
  const { before, name, after } = NAME_OF[field](written);
  if (name === "") return `Says only "${after}". The board asks for the name.`;
  const said: string[] = [];
  const round = [before && `begins with "${withoutDots(before)}"`, after && `ends with "${after}"`].filter(Boolean).join(" and ");
  if (round) said.push(`${round.charAt(0).toUpperCase()}${round.slice(1)}. The board asks for the name alone.`);
  const words = name.split(/[.,()\s]+/).filter((w) => w !== "");
  const allCapitals = !/\p{Ll}/u.test(name);
  const initials = words.length > 1 ? words.filter((w, i) => isInitials(w, allCapitals, i === words.length - 1)) : [];
  if (initials.length > 0) {
    const quoted = initials.map((w) => `"${w}"`).join(" and ");
    said.push(`Has ${initials.join("").length === 1 ? "an initial" : "initials"}, ${quoted}. The board asks for full names.`);
  }
  return said.length > 0 ? said.join(" ") : null;
}

/** The note an ask starts from, never longer than an ask holds. */
const asNote = (text: string) => (text.length <= NOTE_LONGEST ? text : `${text.slice(0, NOTE_LONGEST - 1).trimEnd()}…`);

/** Everything to say of a child's details, in the page's order; nothing for a child who leaves before the board's days end. */
export function linesFor(c: BoardChildRow): BoardLine[] {
  if (c.leaves_on !== null) return [];
  const confirmed = c.confirmed_at !== null;
  const lines: BoardLine[] = [];
  const ask = (field: AskField, text: string, note: string) =>
    lines.push({ kind: "ask", field, label: checkLabel(field), text, note: asNote(note), askedAt: c.asked[field] ?? null });
  const know = (field: AskField, text: string) => lines.push({ kind: "note", label: checkLabel(field), text });

  const formName = c.form && !blank(c.form.name) && plain(c.form.name) !== plain(c.name) ? says(`"${c.form.name.trim()}"`) : null;
  if (confirmed) {
    if (formName) know("full_name", formName);
  } else {
    const wrong = notFull("full_name", c.name);
    if (formName || wrong) ask("full_name", [formName, wrong].filter(Boolean).join(" "), formName ? `${formName} Which is right?` : lower(wrong!));
  }

  if (c.sees_details) {
    const onForm = c.form?.date_of_birth ?? null;
    if (c.date_of_birth === null) {
      const help = onForm ? ` ${says(formatDate(onForm))}` : "";
      ask("date_of_birth", MISSING + help, PLEASE_ADD + help);
    } else if (onForm !== null && onForm !== c.date_of_birth) {
      const other = says(formatDate(onForm));
      if (confirmed) know("date_of_birth", other);
      else ask("date_of_birth", other, `${other} Which is right?`);
    }
  }

  for (const field of ["gender", "social_category"] as const) {
    if (blank(c[field])) ask(field, MISSING, PLEASE_ADD);
  }

  if (c.sees_family && !confirmed) {
    for (const [field, name] of [["father_name", c.father_name], ["mother_name", c.mother_name]] as const) {
      if (blank(name)) ask(field, MISSING, PLEASE_ADD);
      else {
        const wrong = notFull(field, name!);
        if (wrong) ask(field, wrong, lower(wrong));
      }
    }
  }

  if (blank(c.apaar_id)) {
    const offered = c.form?.apaar_id ?? null;
    const label = CHILD_ID_WORDS.label.apaar;
    if (offered === null && c.form?.apaar_declined) lines.push({ kind: "apaar", label, text: "Declined on the admission form.", offered: null, counts: false });
    else lines.push({ kind: "apaar", label, text: offered ? `${MISSING} ${says(offered)}` : MISSING, offered, counts: true });
  }
  return lines;
}

/** "Has an initial, ..." as a sentence to the family: "It has an initial, ...". */
const lower = (text: string) => `It ${text.charAt(0).toLowerCase()}${text.slice(1)}`;

/** Whether a child has something the office or the family is to put right. */
export function hasToCheck(c: BoardChildRow): boolean {
  return linesFor(c).some((l) => l.kind === "ask" || (l.kind === "apaar" && l.counts));
}

/** Whether the office can put something right from the page: ask a family that has a parent on Rahat and was not asked yet, or type an APAAR ID. */
function canAct(c: BoardChildRow): boolean {
  return linesFor(c).some((l) => (l.kind === "ask" && l.askedAt === null && c.on_rahat) || (l.kind === "apaar" && l.counts));
}

/**
 * What stands under "Unconfirmed": the day the family was asked, or that no parent is on Rahat. Rahat's ask waits on the
 * child's record for whichever parent joins later, so without a parent "Asked on …" would say somebody was told.
 */
export function waitingNote(c: BoardChildRow): { kind: "asked"; on: string } | { kind: "noParent" } | null {
  const confirmation = toConfirmation({ ...c, reason: null })!;
  if (!isDue(confirmation)) return null;
  if (!c.on_rahat) return { kind: "noParent" };
  return dueByAsk(confirmation) ? { kind: "asked", on: indianDay(confirmation.neededSince!) } : null;
}

/**
 * The rows for the children of this session. From 1 November the database gives next year's days, which are for whoever
 * is in these Classes then (`over`). This session's children were registered in the days that have passed, so a last day
 * before next year's end means nothing for them, and none is set apart as leaving.
 */
export function forThisSession(rows: readonly BoardSectionRow[], sessionEnds: string): { over: boolean; rows: BoardSectionRow[] } {
  const over = rows.some((r) => r.asks_from > sessionEnds);
  return { over, rows: over ? rows.map((r) => ({ ...r, children: r.children.map((c) => ({ ...c, leaves_on: null })) })) : [...rows] };
}

/** A Section's counts: a child who leaves before the board's days end is counted apart. */
export function countsOf(children: readonly BoardChildRow[]): BoardCounts {
  const staying = children.filter((c) => c.leaves_on === null);
  return {
    children: staying.length,
    confirmed: staying.filter((c) => c.confirmed_at !== null).length,
    toCheck: staying.filter(hasToCheck).length,
    leaving: children.length - staying.length,
  };
}

/**
 * The Sections in the school's order, each with the children the office can act on first, so the top of the list is always
 * what is left to do; then those that wait for the family, the rest, and those leaving, each by name.
 */
export function boardSections(rows: readonly BoardSectionRow[], sections: readonly SectionRow[]): BoardSection[] {
  const byId = new Map(sections.map((s) => [s.id, s]));
  const order = (id: string) => byId.get(id)?.class_levels?.sort_order ?? 0;
  const nameOf = (id: string) => byId.get(id)?.name ?? "";
  const place = (c: BoardChildRow) => (c.leaves_on !== null ? 3 : canAct(c) ? 0 : hasToCheck(c) ? 1 : 2);
  return [...rows]
    .sort(
      (a, b) =>
        a.standard_level - b.standard_level || order(a.section_id) - order(b.section_id) || nameOf(a.section_id).localeCompare(nameOf(b.section_id), "en", { numeric: true }),
    )
    .map((r) => {
      const s = byId.get(r.section_id);
      return {
        id: r.section_id,
        label: s?.class_levels ? sectionLabel({ name: s.class_levels.name, shortName: s.class_levels.short_name }, s.name) : "",
        children: [...r.children].sort((a, b) => place(a) - place(b) || a.name.localeCompare(b.name, "en")),
        counts: countsOf(r.children),
      };
    });
}
