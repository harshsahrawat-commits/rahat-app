/**
 * The reads behind the Library page (docs/library.md, part 2): who may open
 * it, the people and the copies the Find box names, one person before a book
 * is given (their books, how many were late, the school's rule for them), and
 * every book that is out.
 *
 * Every page asks libraryForPage() first: the signed-in person's staff row in
 * the school of the address, and the database's own answer that they keep the
 * library there today with the module on (schools_i_keep_library()), the rule
 * the library's tables and functions keep. Everyone else finds the page not
 * there.
 *
 * Due days and late days are the database's (library_out()), never worked out
 * here. A failed read throws, so the page says it couldn't load rather than
 * that no book is out.
 */

import { cache } from "react";
import { readChildrenByIds, searchChildren } from "@/app/[school]/students/read";
import type { Place } from "@/app/[school]/students/place";
import { everyRow } from "@/lib/fees/reads";
import { canBeGiven } from "@/lib/library/may-give";
import { sectionLabel } from "@/lib/school/labels";
import { isUuid } from "@/lib/school/sessions";
import { staffForPage, type StaffActor } from "@/lib/school/staff-actor";
import { readStaffList } from "@/lib/staff-page/read";
import { readData } from "@/lib/supabase/read-guard";

type Reader = Pick<StaffActor, "supabase" | "schoolId">;

/** Whether this person keeps the library at this school, as the database answers it. */
export async function keepsLibraryAt(actor: Reader): Promise<boolean> {
  const schools = readData(await actor.supabase.rpc("schools_i_keep_library")) ?? [];
  return schools.includes(actor.schoolId);
}

/** The person and the school, when they keep the library there today; null otherwise, and the page answers not found. */
export const libraryForPage = cache(async (slug: string): Promise<StaffActor | null> => {
  const actor = await staffForPage(slug);
  if (!actor) return null;
  return (await keepsLibraryAt(actor)) ? actor : null;
});

export type Copy = {
  id: string;
  /** Null until someone types the number of a copy given without one. */
  number: string | null;
  standing: "shelf" | "lost" | "withdrawn";
  referenceOnly: boolean;
  title: string;
  author: string | null;
  shelf: string | null;
};

/** At most this many copies of a title are listed. */
export const COPIES_SHOWN = 20;

/** Words as the database keeps them (library_words()): one space between, none around. */
export const libraryWords = (raw: string) => raw.replace(/\s+/g, " ").trim();
/** A literal text for ilike: its wildcards and backslash escaped. */
const literally = (text: string) => text.replace(/[\\%_]/g, (c) => `\\${c}`);

const COPY = "id, accession_no, standing, reference_only, library_books!inner(title, author, shelf)" as const;
type CopyRow = {
  id: string;
  accession_no: string | null;
  standing: string;
  reference_only: boolean;
  library_books: { title: string; author: string | null; shelf: string | null };
};
const copyOf = (r: CopyRow): Copy => ({
  id: r.id,
  number: r.accession_no,
  standing: r.standing as Copy["standing"],
  referenceOnly: r.reference_only,
  title: r.library_books.title,
  author: r.library_books.author,
  shelf: r.library_books.shelf,
});

/** One copy of this school's library. */
export async function readCopy(actor: Reader, id: string): Promise<Copy | null> {
  const row = readData(await actor.supabase.from("library_copies").select(COPY).eq("school_id", actor.schoolId).eq("id", id).maybeSingle());
  return row ? copyOf(row) : null;
}

/**
 * The copies of a title a person may be given now, under any author: for the
 * question which copy is being given. Those with no number come first, because
 * any other can be named by its number when there are more than are shown.
 */
export async function copiesToGive(actor: Reader, title: string): Promise<FoundCopies> {
  const words = libraryWords(title);
  if (!words) return { copies: [], more: false };
  const rows =
    readData(
      await actor.supabase
        .from("library_copies")
        .select(`${COPY}, library_loans(id)`)
        .eq("school_id", actor.schoolId)
        .eq("standing", "shelf")
        .eq("reference_only", false)
        // The copies with no open loan: those that are out never take up the places of the ones on the shelf.
        .is("library_loans.ended_on", null)
        .is("library_loans", null)
        .ilike("library_books.title", literally(words))
        .order("accession_no", { nullsFirst: true })
        .limit(COPIES_SHOWN + 1),
    ) ?? [];
  // ilike's star also means any letters: only the title itself counts.
  const same = words.toLocaleLowerCase("en");
  const copies = rows
    .map((r) => ({ ...copyOf(r), isOut: r.library_loans.length > 0 }))
    .filter((c) => canBeGiven(c) && c.title.toLocaleLowerCase("en") === same)
    .map(({ isOut: _, ...c }) => c);
  return { copies: copies.slice(0, COPIES_SHOWN), more: rows.length > COPIES_SHOWN };
}

/**
 * The copies worth asking about when a title is typed with no number: every one
 * but the copy of that very author with no number, which is taken without asking.
 */
export function sameTitleAsked(copies: Copy[], author: string): Copy[] {
  const same = libraryWords(author).toLocaleLowerCase("en");
  return copies.some((c) => c.number !== null || (c.author ?? "").toLocaleLowerCase("en") !== same) ? copies : [];
}

export type FoundCopies = { copies: Copy[]; more: boolean };

/**
 * The copies the Find box names: the one with that accession number, in
 * capitals or not, first, and then those whose title holds the words, so the
 * novel 1984 is found beside the copy numbered 1984.
 */
export async function findCopies(actor: Reader, asked: string): Promise<FoundCopies> {
  const words = libraryWords(asked);
  if (!words) return { copies: [], more: false };
  const base = () => actor.supabase.from("library_copies").select(COPY).eq("school_id", actor.schoolId);
  // PostgREST reads a star in ilike as "any letters" and has no way to escape it, so a number holding one is matched exactly.
  const numbered = words.includes("*") ? base().eq("accession_no", words) : base().ilike("accession_no", literally(words));
  const [one, titled] = await Promise.all([
    numbered.maybeSingle(),
    base().ilike("library_books.title", `%${literally(words)}%`).order("accession_no").limit(COPIES_SHOWN + 1),
  ]);
  const first = readData(one);
  const rows = [...(first ? [first] : []), ...(readData(titled) ?? []).filter((r) => r.id !== first?.id)];
  return { copies: rows.slice(0, COPIES_SHOWN).map(copyOf), more: rows.length > COPIES_SHOWN };
}

/** One child or one member of staff. */
export type Who = { kind: "child" | "staff"; id: string };
/** The person in the page's address (?person=child:<id>), and back again. */
export const whoAt = (w: Who) => `${w.kind}:${w.id}`;
export function whoOf(asked: string): Who | null {
  const [kind, id, more] = asked.split(":");
  return (kind === "child" || kind === "staff") && id && more === undefined && isUuid(id) ? { kind, id: id.toLowerCase() } : null;
}

export type Loan = {
  id: string;
  copyId: string;
  number: string | null;
  title: string;
  /** Who has it, as the page's address names them. */
  who: Who;
  name: string;
  /** The child's Section today; null for a member of staff, or a child in none. */
  section: string | null;
  isStaff: boolean;
  givenOn: string;
  dueOn: string;
  daysLate: number;
  renewals: number;
  leavesOn: string | null;
};

/** Every book that is out, the earliest due first, as library_out() answers it. */
export async function readLoans(actor: Reader): Promise<Loan[]> {
  const [rows, sections] = await Promise.all([
    everyRow((from, to) =>
      actor.supabase
        .rpc("library_out", { p_school: actor.schoolId })
        .order("due_on", { ascending: true })
        .order("loan_id", { ascending: true })
        .range(from, to),
    ),
    everyRow((from, to) =>
      actor.supabase.from("sections").select("id, name, class_levels(name, short_name)").eq("school_id", actor.schoolId).order("id").range(from, to),
    ),
  ]);
  const labels = new Map(
    sections.flatMap((s) => (s.class_levels ? [[s.id, sectionLabel({ name: s.class_levels.name, shortName: s.class_levels.short_name }, s.name)] as const] : [])),
  );
  return rows.map((r) => ({
    id: r.loan_id,
    copyId: r.copy_id,
    number: r.accession_no,
    title: r.title,
    who: r.staff_id !== null ? { kind: "staff" as const, id: r.staff_id } : { kind: "child" as const, id: r.student_id! },
    name: r.borrower ?? "",
    section: r.section_id ? (labels.get(r.section_id) ?? null) : null,
    isStaff: r.staff_id !== null,
    givenOn: r.issued_on,
    dueOn: r.due_on,
    daysLate: r.days_late,
    renewals: r.renewals,
    leavesOn: r.left_on,
  }));
}

export type Borrower =
  | { kind: "child"; id: string; name: string; admissionNo: string | null; place: Place }
  | { kind: "staff"; id: string; name: string; post: string | null };

/** The children and the staff the Find box names: children by name or admission number, staff by name. */
export async function findBorrowers(actor: Reader, asked: string, today: string): Promise<{ people: Borrower[]; more: boolean }> {
  const words = libraryWords(asked);
  if (!words) return { people: [], more: false };
  const [children, staff] = await Promise.all([searchChildren(actor, words, today), readStaffList(actor.supabase, actor.schoolId, today)]);
  const low = words.toLocaleLowerCase("en");
  const people: Borrower[] = [
    // Every child found, those out of a Section too: a child between two Sections is still at the
    // school, and only library_issue() decides who is; it refuses one who has left.
    ...children.children.map((c) => ({ kind: "child" as const, id: c.id, name: c.name, admissionNo: c.admissionNo, place: c.place })),
    ...staff.filter((p) => p.name.toLocaleLowerCase("en").includes(low)).map((p) => ({ kind: "staff" as const, id: p.id, name: p.name, post: p.post })),
  ];
  return { people, more: children.more };
}

export type Person = {
  who: Who;
  /** Null for someone no longer on the school's lists; the books they still have carry their name. */
  borrower: Borrower | null;
  /** At the school today, so a book can be given. */
  atSchool: boolean;
  /** The school's rule for this person; null where it has typed none. */
  days: number | null;
  limit: number | null;
  /** How many of their books came back late, were renewed late, or were lost late. */
  timesLate: number;
};

/** One person before a book is given, as library_borrower() answers it; null when they are not this school's. */
export async function readPerson(actor: StaffActor, who: Who, today: string): Promise<Person | null> {
  const row = readData(
    await actor.supabase.rpc("library_borrower", {
      p_school: actor.schoolId,
      p_student: who.kind === "child" ? who.id : null,
      p_staff: who.kind === "staff" ? who.id : null,
    }),
  )?.[0];
  if (!row) return null;
  let borrower: Borrower | null = null;
  if (who.kind === "child") {
    const c = (await readChildrenByIds(actor, [who.id], today)).get(who.id);
    if (c) borrower = { kind: "child", id: c.id, name: c.name, admissionNo: c.admissionNo, place: c.place };
  } else {
    const p = (await readStaffList(actor.supabase, actor.schoolId, today)).find((s) => s.id === who.id);
    if (p) borrower = { kind: "staff", id: p.id, name: p.name, post: p.post };
  }
  return { who, borrower, atSchool: row.at_school, days: row.loan_days, limit: row.books_at_once, timesLate: row.times_late };
}

export type SavedLoan = { number: string | null; title: string; daysLate: number };

/** The book of one loan of this school, open or ended, for the line that says what was just saved. */
export async function readSavedLoan(actor: Reader, id: string): Promise<SavedLoan | null> {
  const row = readData(
    await actor.supabase
      .from("library_loans")
      .select("days_kept_late, library_copies!inner(accession_no, library_books!inner(title))")
      .eq("school_id", actor.schoolId)
      .eq("id", id)
      .maybeSingle(),
  );
  return row ? { number: row.library_copies.accession_no, title: row.library_copies.library_books.title, daysLate: row.days_kept_late } : null;
}
