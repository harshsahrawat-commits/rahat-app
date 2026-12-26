"use server";

/**
 * The Books page's saves (docs/library.md, part 5): a book added with its
 * copies, more copies of a book, a book's or a copy's details corrected, and
 * a copy withdrawn, lost or put back.
 *
 * Each answers the address of Books with what happened (?added, ?saved) or
 * ?error=<word> (lib/library/books-words.ts), which SaveForm opens as a full
 * page load (#252). The database holds every rule (20261223210000): the
 * tables' policies and functions let only whoever keeps the library write,
 * and the person is re-read from their sign-in (staffForAction). A correction
 * asks for the row it changed, because an update the policy refuses, or one
 * of another school's book, changes nothing and says nothing.
 */

import { revalidatePath } from "next/cache";
import { amountFrom, saveMark } from "@/lib/fees/plan-form";
import { BOOK_BOXES, bookErrorOf, COPY_BOXES, MRP_MOST, NEW_BOOK_BOXES, type BookError } from "@/lib/library/books-words";
import { libraryWords } from "@/lib/library/words-kept";
import { isUuid } from "@/lib/school/sessions";
import { staffForAction, type StaffActor } from "@/lib/school/staff-actor";

/** What a box may hold, as the tables' own checks have it. */
const LONGEST = { title: 200, author: 200, publisher: 200, isbn: 20, subject: 60, shelf: 40 } as const;
type Details = { title: string } & Record<Exclude<keyof typeof LONGEST, "title">, string | null> & { mrp: number | null };

type Outcome = { ok: true; asked: Record<string, string> } | { ok: false; error: BookError; typed?: Record<string, string> };

const words = (form: FormData, name: string) => {
  const v = form.get(name);
  return typeof v === "string" ? libraryWords(v) : "";
};
/** As the database counts letters (char_length). */
const long = (text: string, most: number) => Array.from(text).length > most;

function details(form: FormData): { ok: true; book: Details } | { ok: false; error: BookError } {
  const title = words(form, "title");
  if (!title || long(title, LONGEST.title)) return { ok: false, error: "title" };
  const rest = { author: null, publisher: null, isbn: null, subject: null, shelf: null } as Omit<Details, "title" | "mrp">;
  for (const box of Object.keys(rest) as (keyof typeof rest)[]) {
    const typed = words(form, box);
    if (long(typed, LONGEST[box])) return { ok: false, error: "too_long" };
    rest[box] = typed || null;
  }
  const mrp = amountFrom(words(form, "mrp"));
  if (mrp === null || mrp === 0 || (mrp ?? 0) > MRP_MOST) return { ok: false, error: "mrp" };
  return { ok: true, book: { title, ...rest, mrp: mrp ?? null } };
}

function refused(error: { code?: string; hint?: string | null; message?: string }, what: string): Outcome {
  const word = bookErrorOf(error);
  if (word === "try_again") console.error(`[library-books] ${what} failed:`, error.code, error.hint ?? error);
  return { ok: false, error: word };
}

/** Runs one save as the signed-in person and answers the page to open next: the same book and search. */
async function saved(slug: string, form: FormData, run: (actor: StaffActor) => Promise<Outcome>): Promise<string> {
  const page = `/${slug}/library/books`;
  const me = await staffForAction(slug);
  const outcome: Outcome = me.ok ? await run(me.actor) : { ok: false, error: me.refusal === "not_staff" ? "not_yours" : me.refusal };
  revalidatePath(page);
  const at: Record<string, string> = {};
  if (isUuid(words(form, "book"))) at.book = words(form, "book");
  if (words(form, "q")) at.q = words(form, "q");
  return `${page}?${new URLSearchParams({ ...at, ...(outcome.ok ? outcome.asked : { error: outcome.error, ...outcome.typed }) })}&n=${saveMark()}`;
}

/** The numbers typed or pasted, one a copy: a comma, a line break or a tab parts two, so a column or a row of a sheet can be pasted. */
const numbersOf = (form: FormData) => String(form.get("numbers") ?? "").split(/[,\n\t]/).map(libraryWords).filter(Boolean);
/** The most letters of numbers the page's address carries back. */
const NUMBERS_CARRIED = 3000;

/**
 * A refused save with what was typed, which the page puts back into the boxes
 * of the form it came from (`new`, `more` or `edit`). A list of numbers longer
 * than an address carries is left out whole, because cut short it would lose
 * copies and end in part of a number; `list=long` has the page say so.
 */
function keeping(outcome: Outcome, form: FormData, of: "new" | "more" | "edit", boxes: readonly (typeof NEW_BOOK_BOXES)[number][]): Outcome {
  if (outcome.ok) return outcome;
  const numbers = numbersOf(form).join(", ");
  const back = (box: (typeof NEW_BOOK_BOXES)[number]) => (box !== "numbers" ? words(form, box).slice(0, 300) : numbers.length <= NUMBERS_CARRIED ? numbers : "");
  const typed = Object.fromEntries(boxes.map((box) => [`${of}_${box}`, back(box)] as const).filter(([, v]) => v));
  return { ...outcome, typed: of !== "edit" && numbers.length > NUMBERS_CARRIED ? { ...typed, list: "long" } : typed };
}

/** Adds copies of one book, all or none; the database joins them to the book with the same title, author and ISBN. */
async function add(actor: StaffActor, book: Details, form: FormData): Promise<Outcome> {
  const numbers = numbersOf(form);
  if (numbers.length === 0 || numbers.some((n) => long(n, 30))) return { ok: false, error: "numbers" };
  const reference = form.get("reference") === "on";
  const { data, error } = await actor.supabase.rpc("library_add_books", {
    p_school: actor.schoolId,
    p_rows: numbers.map((n) => ({ ...book, accession_no: n, reference })),
  });
  if (error) return refused(error, "adding copies");
  const did = data?.[0];
  return did ? { ok: true, asked: { added: String(did.copies_added), already: String(did.copies_already) } } : { ok: false, error: "try_again" };
}

/** Adds a book with the copies whose numbers are typed. */
export async function addBook(slug: string, form: FormData): Promise<string> {
  return saved(slug, form, async (actor) => {
    const typed = details(form);
    return keeping(typed.ok ? await add(actor, typed.book, form) : typed, form, "new", NEW_BOOK_BOXES);
  });
}

/** Adds more copies of a book the library has. */
export async function addCopies(slug: string, form: FormData): Promise<string> {
  return saved(slug, form, async (actor) => {
    const id = words(form, "book");
    if (!isUuid(id)) return { ok: false, error: "try_again" };
    const { data, error } = await actor.supabase
      .from("library_books")
      .select("title, author, publisher, isbn, subject, shelf, mrp")
      .eq("id", id)
      .eq("school_id", actor.schoolId)
      .maybeSingle();
    if (error) return refused(error, "reading a book");
    return data ? keeping(await add(actor, data, form), form, "more", COPY_BOXES) : { ok: false, error: "not_yours" };
  });
}

/** Saves a book's corrected details. */
export async function saveBook(slug: string, form: FormData): Promise<string> {
  return saved(slug, form, async (actor) => {
    const id = words(form, "book");
    if (!isUuid(id)) return { ok: false, error: "try_again" };
    const typed = details(form);
    if (!typed.ok) return keeping(typed, form, "edit", BOOK_BOXES);
    const { data, error } = await actor.supabase.from("library_books").update(typed.book).eq("id", id).eq("school_id", actor.schoolId).select("id");
    if (error) return keeping(refused(error, "saving a book"), form, "edit", BOOK_BOXES);
    return data?.length ? { ok: true, asked: { saved: "book" } } : { ok: false, error: "not_yours" };
  });
}

/** Saves a copy's corrected number, and whether it is a reference copy. A copy that has no number yet may be saved without one; a number is never taken off. */
export async function saveCopy(slug: string, form: FormData): Promise<string> {
  return saved(slug, form, async (actor) => {
    const id = words(form, "copy");
    if (!isUuid(id)) return { ok: false, error: "try_again" };
    const number = words(form, "number");
    const reference_only = form.get("reference") === "on";
    // A refusal goes back to that copy's own row, with its number and its Reference tick as they were typed.
    const no = (outcome: Outcome): Outcome =>
      outcome.ok ? outcome : { ...outcome, typed: { row: id.toLowerCase(), row_number: number.slice(0, 300), ...(reference_only ? { row_reference: "on" } : {}) } };
    if (long(number, 30)) return no({ ok: false, error: "numbers" });
    const copy = actor.supabase
      .from("library_copies")
      .update(number ? { accession_no: number, reference_only } : { reference_only })
      .eq("id", id)
      .eq("school_id", actor.schoolId);
    const { data, error } = await (number ? copy : copy.is("accession_no", null)).select("id");
    if (error) return no(refused(error, "saving a copy"));
    if (!number && !data?.length) return no({ ok: false, error: "numbers" });
    return data?.length ? { ok: true, asked: { saved: "copy" } } : { ok: false, error: "not_yours" };
  });
}

/** Withdraws a copy, marks it lost, or puts it back on the shelf, by the button pressed. */
export async function markCopy(slug: string, form: FormData): Promise<string> {
  return saved(slug, form, async (actor) => {
    const id = words(form, "copy");
    const standing = words(form, "standing");
    if (!isUuid(id) || !["shelf", "lost", "withdrawn"].includes(standing)) return { ok: false, error: "try_again" };
    // library_mark_copy() acts on any library the person keeps: only a copy of this school's is handed to it.
    const here = await actor.supabase.from("library_copies").select("id, standing").eq("id", id).eq("school_id", actor.schoolId).maybeSingle();
    if (here.error) return refused(here.error, "reading a copy");
    if (!here.data) return { ok: false, error: "not_yours" };
    if (standing === "lost") {
      // Marking a copy lost ends the loan it is on. Books offers Lost only for a copy on the shelf,
      // so one given out since the page was opened is refused: the Library page marks it, with who has it in view.
      const out = await actor.supabase.from("library_loans").select("id").eq("copy_id", id).eq("school_id", actor.schoolId).is("ended_on", null).limit(1);
      if (out.error) return refused(out.error, "reading a copy's loan");
      if (out.data.length > 0) return { ok: false, error: "copy_out" };
    }
    const { error } = await actor.supabase.rpc("library_mark_copy", { p_copy: id, p_standing: standing });
    if (error) return refused(error, "marking a copy");
    // A lost copy found again: the page says what became of the MRP its family was charged.
    return { ok: true, asked: standing === "shelf" && here.data.standing === "lost" ? { saved: "found", copy: id } : { saved: "copy" } };
  });
}
