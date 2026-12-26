/**
 * A child's APAAR ID and PEN, the two government numbers the office types on
 * the child's record after admission (the families-own-details plan, P6,
 * check 8; Harsh, 2 December 2026: the school-issued numbers stay with the
 * office; audit F-006 a). The words the office's page, its action and the
 * family's page use, and a refusal of set_child_id() put into words.
 *
 * The database decides who may type one and what a number looks like
 * (migration 20261222170000): the screen never works either out again, it
 * only says what the database answered.
 */

export type ChildIdKind = "apaar" | "pen";

export const CHILD_ID_KINDS: readonly ChildIdKind[] = ["apaar", "pen"];

export function isChildIdKind(value: unknown): value is ChildIdKind {
  return value === "apaar" || value === "pen";
}

/** What set_child_id() answers on a save: an empty box takes the number off ("removed"). */
export type ChildIdOutcome = "added" | "changed" | "removed" | "unchanged";

export const CHILD_ID_WORDS = {
  label: { apaar: "APAAR ID", pen: "PEN" } satisfies Record<ChildIdKind, string>,
  /** Under the box while it is open: how long the number is. */
  hint: { apaar: "12 digits", pen: "11 digits" } satisfies Record<ChildIdKind, string>,
  add: "Add",
  change: "Change",
  save: "Save",
  cancel: "Cancel",
  /** Beside "Change": how to take a number off, typed on the wrong child, and what a correction leaves behind. */
  correctionNote: "Save it empty to take it off. A correction keeps the old number in the record.",
  done(outcome: ChildIdOutcome, kind: ChildIdKind, first: string): string {
    const label = CHILD_ID_WORDS.label[kind];
    if (outcome === "added") return `${label} saved.`;
    if (outcome === "changed") return `${label} corrected.`;
    if (outcome === "removed") return `${label} taken off.`;
    return `That is already ${first}'s ${label}.`;
  },
  errors: {
    notAllowed: "Only the office and the admin type these numbers.",
    format: { apaar: "An APAAR ID is 12 digits.", pen: "A PEN is 11 digits." } satisfies Record<ChildIdKind, string>,
    taken: { apaar: "Another child of the school has this APAAR ID. Check the number.", pen: "Another child of the school has this PEN. Check the number." } satisfies Record<ChildIdKind, string>,
    noChild: "This child isn't on the school's record.",
    tryAgain: "Couldn't save. Try again.",
  },
} as const;

/**
 * Whether a box holds no number at all: it is empty, or has only a dash for "none". set_child_id() leaves spaces and dashes
 * out and reads nothing as "take the number off", so a page that only adds a number asks this first; the two are compared
 * on a real database in supabase/rls.integration.test.ts.
 */
export function holdsNoNumber(typed: string): boolean {
  return !/[0-9]/.test(typed);
}

/** set_child_id()'s refusal, by its hint, in words; anything else is "try again". */
export function childIdRefusal(hint: string | null | undefined, kind: ChildIdKind): string {
  switch (hint) {
    case "child_id_not_allowed":
      return CHILD_ID_WORDS.errors.notAllowed;
    case "child_id_format":
      return CHILD_ID_WORDS.errors.format[kind];
    case "child_id_taken":
      return CHILD_ID_WORDS.errors.taken[kind];
    case "child_id_no_child":
      return CHILD_ID_WORDS.errors.noChild;
    default:
      return CHILD_ID_WORDS.errors.tryAgain;
  }
}
