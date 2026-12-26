/**
 * "Library books" on a child's page (docs/library.md, part 10): the books the
 * child has now, for whoever may see them (library_child_readable(): whoever
 * keeps the library, the principal, the admin and the child's Class teacher).
 * Left out when there is none, so it never says "none" to someone who simply
 * cannot see them. The late fee is between the family and the library, so no
 * amount is shown here. No hooks: it renders on the server.
 */

import { formatDate } from "@/lib/dates";
import type { ChildBook } from "@/lib/library/child-books";
import { LIBRARY_WORDS as W } from "@/lib/library/words";

export default function ChildBooks({ books }: { books: ChildBook[] | null }) {
  if (!books || books.length === 0) return null;
  return (
    <section aria-label={W.childBooks} className="mt-10">
      <h2 className="font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight">{W.childBooks}</h2>
      <ul className="mt-4 divide-y divide-border rounded-xl border border-border">
        {books.map((b) => (
          <li key={b.id} className="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-1 px-5 py-3 text-[16px]">
            <span className="text-text">
              {b.title} {b.number ? <span className="text-muted">· {b.number}</span> : null}
            </span>
            <span className="tabular-nums text-text">
              {W.due} {formatDate(b.due)}
              {b.daysLate > 0 ? <span className="ml-3 font-medium text-error">{W.late(b.daysLate)}</span> : null}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
