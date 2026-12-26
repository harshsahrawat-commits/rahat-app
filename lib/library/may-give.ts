/**
 * What the Library page works out before a book is given, so it never offers
 * what library_issue() would refuse: whether a person may have another book,
 * whether a copy can be given at all, and whether a child needs the librarian's
 * word first. The database decides each again; the tenant-isolation suite puts
 * them beside it on a real database.
 */

/** Whether a person with some books out has as many as the school's rule allows; no limit where the school typed none. */
export const atLimit = (booksOut: number, limit: number | null): boolean => limit !== null && booksOut >= limit;

/** Whether a copy can be given: on the shelf, not a reference copy, and with nobody. */
export const canBeGiven = (copy: { standing: string; referenceOnly: boolean; isOut: boolean }): boolean =>
  copy.standing === "shelf" && !copy.referenceOnly && !copy.isOut;

/**
 * Whether a child is given another book only when the librarian allows it: they
 * have a book out, and a late fee to pay, from a book that came back or running
 * now on one that is late (the owner, 26 December 2026). A late fee the family
 * says it has paid is Accounts' to confirm and holds nothing up, and nor does
 * the MRP of a book the child lost, which is no late fee. Staff pay no late
 * fee, so none is ever read for them.
 */
export const needsAllow = (booksOut: number, feesRunning: number, owed: readonly { waiting: boolean; kind: "late" | "lost" }[]): boolean =>
  booksOut > 0 && (feesRunning > 0 || owed.some((f) => f.kind === "late" && !f.waiting));
