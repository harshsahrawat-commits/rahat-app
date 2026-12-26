/**
 * A child's library books, as items of the family's "For your information"
 * (docs/library.md, part 9; the owner, 22 December 2026): one line when the
 * school's library gives a book, with the return date and the school's own
 * late fee, and a new one when it is renewed or its return date is changed; one the day it becomes late; and one more a week later while it
 * is still out. There is no third, and once the book is back there is none.
 * Each stays 30 days or until the family clears it, and asks for nothing else.
 *
 * One line a book at a time, the newest, so a late book is not also told as
 * a borrowed one, and never dated before the loan was typed into Rahat, so a
 * book typed in weeks after it was given is told too. The due day and how late
 * a book is are the database's (library_child_books()), never worked out here.
 *
 * A line's key holds the day its return date was set, never the due day, which
 * moves by itself when the school closes that day: a cleared line stays cleared.
 *
 * Pure: no Supabase, no React.
 */

import { addDays } from "@/lib/attendance/register";
import { formatDate } from "@/lib/dates";
import type { ChildBook } from "@/lib/library/child-books";
import type { LateFee } from "@/lib/library/late-fee";
import { lateFeeWords } from "@/lib/library/words";
import { formatRupees } from "@/lib/pay/payslip";
import { INFO_DAYS, type InfoItem } from "./information";

/** A book is a week late on its eighth day: late from the day after it was due, and one week on. */
const WEEK_LATE = 8;

const soFarWords = (soFar: number) => (soFar > 0 ? ` The late fee so far is ${formatRupees(soFar)}.` : "");

export const LIBRARY_ITEM_COPY = {
  given: (child: string, title: string) => `${child} borrowed ${title} from the school library`,
  newDate: (child: string, title: string) => `New return date for ${child}'s library book ${title}`,
  /** A book renewed after it was late has a late fee already, which one charged once a book does not add to. */
  returnBy: (due: string, fee: LateFee | null, soFar: number) =>
    `Return it by ${formatDate(due)}.${fee && !(soFar > 0 && fee.charged === "book") ? ` After that the late fee is ${lateFeeWords(fee)}.` : ""}${soFarWords(soFar)}`,
  late: (child: string, title: string) => `${child}'s library book ${title} is late`,
  weekLate: (child: string, title: string) => `${child}'s library book ${title} is still out, a week late`,
  /** Late with nothing charged yet, as on the day after a school holiday, still names the school's late fee. */
  wasDue: (due: string, fee: LateFee | null, soFar: number) => `It was due on ${formatDate(due)}.${fee && soFar === 0 ? ` The late fee is ${lateFeeWords(fee)}.` : soFarWords(soFar)}`,
  open: "Open books",
} as const;

/** The family's lines about the library books one child has now. */
export function libraryItems(child: { id: string; fullName: string }, books: readonly Pick<ChildBook, "id" | "title" | "given" | "typed" | "due" | "dueSet" | "daysLate" | "lateFee" | "feeSoFar">[], today: string): InfoItem[] {
  const first = addDays(today, -(INFO_DAYS - 1));
  return books
    .map((b) => {
      const news =
        b.daysLate >= WEEK_LATE
          ? { key: `week-late:${b.dueSet}`, what: LIBRARY_ITEM_COPY.weekLate(child.fullName, b.title), day: addDays(b.due, WEEK_LATE) }
          : b.daysLate > 0
            ? { key: `late:${b.dueSet}`, what: LIBRARY_ITEM_COPY.late(child.fullName, b.title), day: addDays(b.due, 1) }
            : { key: `given:${b.dueSet}`, what: b.dueSet > b.typed ? LIBRARY_ITEM_COPY.newDate(child.fullName, b.title) : LIBRARY_ITEM_COPY.given(child.fullName, b.title), day: b.dueSet };
      return { ...news, detail: b.daysLate > 0 ? LIBRARY_ITEM_COPY.wasDue(b.due, b.lateFee, b.feeSoFar) : LIBRARY_ITEM_COPY.returnBy(b.due, b.lateFee, b.feeSoFar), day: news.day < b.typed ? b.typed : news.day, id: b.id };
    })
    .filter((n) => n.day >= first)
    .map((n) => ({
      key: `library:${n.id}:${n.key}`,
      what: n.what,
      detail: n.detail,
      arrivedAt: `${n.day}T00:00:00+05:30`,
      href: "/parent/library",
      action: LIBRARY_ITEM_COPY.open,
    }));
}
