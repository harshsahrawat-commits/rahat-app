import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TextAreaField, TextField, WIDTH } from "@/app/[school]/admin/ui/fields";
import { addBook, addCopies, markCopy, saveBook, saveCopy } from "@/app/actions/library-books";
import { SaveForm } from "@/components/app/SaveForm";
import Button from "@/components/ui/Button";
import { todayInIndia } from "@/lib/attendance/register";
import { BOOKS_SHOWN, readBook, readBooks, type Book, type BookCopy } from "@/lib/library/books";
import { BOOK_BOXES, bookError, booksDone, BOOKS_WORDS as W, COPY_BOXES, NEW_BOOK_BOXES } from "@/lib/library/books-words";
import { libraryForPage, readFoundCharge } from "@/lib/library/reads";
import { LIBRARY_WORDS } from "@/lib/library/words";
import { PAGE_GUTTER } from "@/lib/page-frame";
import { isUuid } from "@/lib/school/sessions";
import UploadBooks from "./UploadBooks";

// Books (docs/library.md, part 5): every title the library holds, found by
// title, author or a copy's number; one title's details and copies, corrected
// in place; a book added by hand; and the library's own sheet uploaded (part 8).
// Giving is the Library page's. What is open lives in the address. Only for
// whoever keeps the library, and the admin (libraryForPage()).
export const metadata: Metadata = { title: W.title };

const LINK = "text-primary underline-offset-4 hover:text-primary-hover hover:underline";
const TICK = "h-5 w-5 accent-primary";

type Search = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

/** The boxes of a book, empty for a new one; the MRP as it stands on the book, or as it was typed. */
function BookBoxes({ id, book }: { id: string; book?: Partial<Omit<Book, "id" | "copies" | "mrp">> & { mrp?: string | number | null } }) {
  const B = W.boxes;
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <TextField id={`${id}-title`} name="title" label={B.title} defaultValue={book?.title} maxLength={200} required frameClassName="md:col-span-2" width={WIDTH.wide} />
      <TextField id={`${id}-author`} name="author" label={B.author} defaultValue={book?.author ?? ""} maxLength={200} />
      <TextField id={`${id}-publisher`} name="publisher" label={B.publisher} defaultValue={book?.publisher ?? ""} maxLength={200} />
      <TextField id={`${id}-isbn`} name="isbn" label={B.isbn} defaultValue={book?.isbn ?? ""} maxLength={20} />
      <TextField id={`${id}-subject`} name="subject" label={B.subject} defaultValue={book?.subject ?? ""} maxLength={60} />
      <TextField id={`${id}-shelf`} name="shelf" label={B.shelf} defaultValue={book?.shelf ?? ""} maxLength={40} />
      <TextField id={`${id}-mrp`} name="mrp" label={B.mrp} hint={W.mrpHint} defaultValue={book?.mrp ?? ""} inputMode="decimal" autoComplete="off" maxLength={12} />
    </div>
  );
}

/** The numbers of the copies to add, and whether they are reference copies. */
function CopyBoxes({ id, numbers = "", reference = false }: { id: string; numbers?: string; reference?: boolean }) {
  return (
    <>
      <TextAreaField id={`${id}-numbers`} rows={2} name="numbers" label={W.numbers} hint={W.numbersHint} defaultValue={numbers} autoComplete="off" required width={WIDTH.wide} />
      <label className="flex items-start gap-3 text-[16px] text-text">
        <input type="checkbox" name="reference" defaultChecked={reference} className={`mt-0.5 ${TICK}`} />
        <span>
          {W.reference}
          <span className="block text-[15px] text-muted">{W.referenceHint}</span>
        </span>
      </label>
    </>
  );
}

/** What can be done with a copy as it stands; one that is out is dealt with on the Library page. */
const actionsOf = (c: BookCopy): { standing: string; words: string }[] =>
  c.isOut
    ? []
    : c.standing === "shelf"
      ? [
          { standing: "withdrawn", words: W.withdraw },
          { standing: "lost", words: W.lost },
        ]
      : [{ standing: "shelf", words: c.standing === "lost" ? W.found : W.restore }];

export default async function BooksPage({ params, searchParams }: { params: Promise<{ school: string }>; searchParams: Promise<Search> }) {
  const [{ school }, asked] = await Promise.all([params, searchParams]);
  const actor = await libraryForPage(school);
  if (!actor) notFound();
  const q = first(asked.q).slice(0, 200).trim();
  const from = q ? 0 : Math.min(Math.max(Math.trunc(Number(first(asked.from))) || 0, 0), 1_000_000);
  const id = first(asked.book).toLowerCase();
  const foundCopy = first(asked.saved) === "found" && isUuid(first(asked.copy)) ? first(asked.copy).toLowerCase() : null;
  const [{ books, total, more }, book, charge] = await Promise.all([
    readBooks(actor, q, from),
    isUuid(id) ? readBook(actor, id) : null,
    foundCopy ? readFoundCharge(actor, foundCopy, todayInIndia()) : null,
  ]);
  const wrong = bookError(first(asked.error));
  const done = wrong ? null : booksDone({ saved: first(asked.saved), added: first(asked.added), already: first(asked.already) }, charge);
  const at = (next: Record<string, string>) => `/${school}/library/books?${new URLSearchParams({ ...(q ? { q } : {}), ...next })}`;
  // A refused save comes back with what was typed, so only the mistake is typed again; null when nothing did.
  const typedIn = (of: "new" | "more" | "edit", boxes: readonly string[]): Record<string, string> | null => {
    const back = Object.fromEntries(boxes.map((box) => [box, first(asked[`${of}_${box}`])]));
    return Object.values(back).some(Boolean) ? back : null;
  };
  const typed = typedIn("new", NEW_BOOK_BOXES);
  const moreTyped = typedIn("more", COPY_BOXES);
  // The copy whose own row was refused, with what stood in its two boxes.
  const row = wrong && isUuid(first(asked.row)) ? { copy: first(asked.row).toLowerCase(), number: first(asked.row_number), reference: first(asked.row_reference) === "on" } : null;
  const kept = (
    <>
      {book ? <input type="hidden" name="book" value={book.id} /> : null}
      <input type="hidden" name="q" value={q} />
    </>
  );

  return (
    <div className={`${PAGE_GUTTER} py-8 sm:py-12`}>
      <p>
        <a href={`/${school}/library`} className="text-[15px] text-muted underline underline-offset-4 decoration-muted/40 hover:text-text">
          ← {LIBRARY_WORDS.title}
        </a>
      </p>
      <h1 className="mt-3 font-heading font-semibold text-text text-[32px] leading-[1.15]">{W.title}</h1>
      {wrong ? (
        <p role="alert" className="mt-4 text-[16px] text-error">
          {wrong}
          {first(asked.list) === "long" ? ` ${W.listTooLong}` : null}
        </p>
      ) : done ? (
        <p role="status" className="mt-4 text-[16px] text-text">
          {done}
        </p>
      ) : null}

      <div className="mt-8 grid items-start gap-10 xl:grid-cols-[minmax(0,1fr)_minmax(680px,1.4fr)]">
        <section aria-label={W.title}>
          <form method="get" className="flex flex-wrap items-end gap-3">
            <TextField id="q" name="q" type="search" label={W.find} hint={W.findHint} defaultValue={q} autoComplete="off" maxLength={200} />
            <Button type="submit" variant="secondary">
              {W.findButton}
            </Button>
          </form>
          {total === 0 || !q ? <p className="mt-5 text-[16px] tabular-nums text-muted">{total === 0 ? W.none : W.total(total)}</p> : null}
          {books.length > 0 ? (
            <ul className="mt-3 divide-y divide-border rounded-xl border border-border">
              {books.map((b) => (
                <li key={b.id} className={`px-5 py-3 ${b.id === book?.id ? "bg-surface" : ""}`}>
                  <a href={at({ book: b.id, ...(from > 0 ? { from: String(from) } : {}) })} aria-current={b.id === book?.id ? "true" : undefined} className={`text-[17px] ${LINK}`}>
                    {b.title}
                  </a>
                  <span className="block text-[15px] text-muted">
                    {[b.author, W.copies(b.copies), b.shelf ? LIBRARY_WORDS.shelf(b.shelf) : null].filter(Boolean).join(" · ")}
                  </span>
                </li>
              ))}
            </ul>
          ) : q && total > 0 ? (
            <p className="mt-3 text-[17px] text-text">{W.notFound(q)}</p>
          ) : null}
          {q ? (
            more ? <p className="mt-3 text-[15px] text-muted">{W.more(BOOKS_SHOWN)}</p> : null
          ) : (
            <nav aria-label={W.title} className="mt-4 flex gap-5 text-[16px]">
              {from > 0 ? (
                <a href={at({ from: String(Math.max(0, from - BOOKS_SHOWN)) })} className={LINK}>
                  {W.previous}
                </a>
              ) : null}
              {more ? (
                <a href={at({ from: String(from + BOOKS_SHOWN) })} className={LINK}>
                  {W.next}
                </a>
              ) : null}
            </nav>
          )}
        </section>

        <div className="flex flex-col gap-10">
          {book ? (
            <section aria-label={book.title} className="rounded-xl border border-border bg-surface px-6 py-5">
              <h2 className="text-[20px] font-semibold leading-snug text-text">{book.title}</h2>
              <SaveForm action={saveBook.bind(null, school)} className="mt-4 flex flex-col items-start gap-5">
                {kept}
                <BookBoxes id="book" book={typedIn("edit", BOOK_BOXES) ?? book} />
                <Button type="submit">{W.save}</Button>
              </SaveForm>

              <h3 className="mt-8 text-[18px] font-semibold text-text">{W.copiesTitle}</h3>
              <p className="mt-1 text-[15px] text-muted">{W.copiesNote}</p>
              <ul className="mt-3 divide-y divide-border">
                {book.copies.map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center gap-x-6 gap-y-3 py-3">
                    <SaveForm action={saveCopy.bind(null, school)} className="flex items-center gap-4">
                      {kept}
                      <input type="hidden" name="copy" value={c.id} />
                      <input
                        name="number"
                        defaultValue={row?.copy === c.id ? row.number : (c.number ?? "")}
                        placeholder={c.number === null ? LIBRARY_WORDS.noNumber : undefined}
                        aria-label={W.numberOf(c.number)}
                        maxLength={30}
                        required={c.number !== null}
                        className="min-h-[44px] w-[9rem] rounded-md border border-edge bg-bg px-3 py-2 text-[17px] tabular-nums text-text"
                      />
                      <label className="flex items-center gap-2 text-[16px] text-text">
                        <input type="checkbox" name="reference" defaultChecked={row?.copy === c.id ? row.reference : c.referenceOnly} aria-label={W.referenceOf(c.number)} className={TICK} />
                        {W.reference}
                      </label>
                      <Button type="submit" variant="secondary" aria-label={W.saveOf(c.number)}>
                        {W.save}
                      </Button>
                    </SaveForm>
                    <span className="min-w-[7rem] text-[16px] text-muted">
                      {c.isOut ? (
                        <a href={`/${school}/library?${new URLSearchParams({ copy: c.id })}`} className={LINK}>
                          {W.standing.out}
                        </a>
                      ) : (
                        W.standing[c.standing]
                      )}
                    </span>
                    {actionsOf(c).length > 0 ? (
                      <SaveForm action={markCopy.bind(null, school)} className="flex gap-2">
                        {kept}
                        <input type="hidden" name="copy" value={c.id} />
                        {actionsOf(c).map((a) => (
                          <Button key={a.standing} type="submit" variant="secondary" name="standing" value={a.standing} aria-label={W.actionOf(a.words, c.number)}>
                            {a.words}
                          </Button>
                        ))}
                      </SaveForm>
                    ) : null}
                  </li>
                ))}
              </ul>
              <details open={moreTyped !== null} className="mt-4">
                <summary className={`cursor-pointer text-[16px] font-medium ${LINK}`}>{W.addCopies}</summary>
                <SaveForm action={addCopies.bind(null, school)} className="mt-3 flex flex-col items-start gap-4">
                  {kept}
                  <CopyBoxes id="more" numbers={moreTyped?.numbers} reference={moreTyped?.reference === "on"} />
                  <Button type="submit">{W.addButton}</Button>
                </SaveForm>
              </details>
            </section>
          ) : null}

          <details open={total === 0 || typed !== null} className="rounded-xl border border-border px-6 py-4">
            <summary className="cursor-pointer text-[18px] font-semibold text-text marker:text-muted">{W.add}</summary>
            <SaveForm action={addBook.bind(null, school)} className="mt-4 flex flex-col items-start gap-5">
              <input type="hidden" name="q" value={q} />
              <BookBoxes id="new" book={typed ?? undefined} />
              <CopyBoxes id="new" numbers={typed?.numbers} reference={typed?.reference === "on"} />
              <Button type="submit">{W.addButton}</Button>
            </SaveForm>
          </details>
          <UploadBooks slug={school} />
        </div>
      </div>
    </div>
  );
}
