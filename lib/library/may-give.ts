/**
 * What the Library page works out before a book is given, so it never offers
 * what library_issue() would refuse: whether a person may have another book,
 * and whether a copy can be given at all. The database decides both again; the
 * tenant-isolation suite puts these two beside it on a real database.
 */

/** Whether a person with some books out has as many as the school's rule allows; no limit where the school typed none. */
export const atLimit = (booksOut: number, limit: number | null): boolean => limit !== null && booksOut >= limit;

/** Whether a copy can be given: on the shelf, not a reference copy, and with nobody. */
export const canBeGiven = (copy: { standing: string; referenceOnly: boolean; isOut: boolean }): boolean =>
  copy.standing === "shelf" && !copy.referenceOnly && !copy.isOut;
