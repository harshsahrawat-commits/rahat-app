/**
 * The school's loan rules as its Loan rules page types and reads them
 * (docs/library.md, part 4): how many days a book may be kept, how many books
 * at once and how many renewals, for staff, for children of every Class, and
 * for any one Class whose rule is its own.
 *
 * A row is either all three numbers or empty. An empty Class follows the row
 * for every Class; an empty row for every Class or for staff means there is no
 * limit, and the return date is chosen by hand (library_issue()). The limits
 * are the database's own checks (library_rules, migration 20261223210000),
 * repeated here only so a mistake comes back in words. Pure, tested without a
 * database.
 */

export type Rule = { days: number; books: number; renewals: number };
/** Whom a row is for: staff, children of every Class, or one Class by its id. */
export type RuleKey = "staff" | "every" | (string & {});

export const RULE_LIMITS = { days: [1, 365], books: [0, 50], renewals: [0, 20] } as const satisfies Record<keyof Rule, readonly [number, number]>;
export const RULE_BOXES = ["days", "books", "renewals"] as const satisfies readonly (keyof Rule)[];

export type RuleProblem = "half" | "days" | "books" | "renewals";

/** One row's three boxes: a rule, null when all three are empty, or what is wrong. */
export function ruleFrom(raw: Record<keyof Rule, string>): { ok: true; rule: Rule | null } | { ok: false; problem: RuleProblem } {
  const typed = RULE_BOXES.map((box) => raw[box].trim());
  if (typed.every((v) => v === "")) return { ok: true, rule: null };
  if (typed.some((v) => v === "")) return { ok: false, problem: "half" };
  for (const [i, box] of RULE_BOXES.entries()) {
    const [least, most] = RULE_LIMITS[box];
    if (!/^\d{1,4}$/.test(typed[i]!) || Number(typed[i]) < least || Number(typed[i]) > most) return { ok: false, problem: box };
  }
  return { ok: true, rule: { days: Number(typed[0]), books: Number(typed[1]), renewals: Number(typed[2]) } };
}

/** The name of a box in the form: "days:every". */
export const boxName = (box: keyof Rule, key: RuleKey) => `${box}:${key}`;

type Row = { school_id: string; borrower: "child" | "staff"; class_level_id: string | null };

/** Whom the row of the database is for. */
export const keyOf = (row: { borrower: string; class_level_id: string | null }): RuleKey =>
  row.borrower === "staff" ? "staff" : (row.class_level_id ?? "every");

/** The start of the row of the database that key names. */
export const rowFor = (schoolId: string, key: RuleKey): Row => ({
  school_id: schoolId,
  borrower: key === "staff" ? "staff" : "child",
  class_level_id: key === "staff" || key === "every" ? null : key,
});
