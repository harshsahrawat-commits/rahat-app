/**
 * Matching each row of the accounts office's month sheet to a member of
 * staff (docs/pay.md, "Uploading the month's sheet"; group 2's salary flow,
 * pull request 4). Pay must never land against the wrong person, so a row
 * is matched only when what it gives points to exactly one person on the
 * staff that month, and every other row is shown with the reason:
 *
 *   - an email names that member of staff;
 *   - an employee code names whoever an earlier payslip of the school gave
 *     that code (Rahat's staff list keeps no codes of its own);
 *   - a name, without titles, case or extra spaces, names the one member of
 *     staff called that, and two people called the same are never guessed;
 *   - when these point to different people, nothing is guessed either.
 *
 * Only people on the staff in the month are matched (the rule pay_on_staff()
 * keeps, lib/pay/salaries.ts onStaffIn), and record_pay_sheet() checks each
 * row again when it saves. An email or a code that names someone of the
 * school who is not on the staff that month still names them: such a row is
 * no one's, never passed on to someone else of the same name.
 */

/**
 * A member of staff of the school, as the sheet is matched against them.
 * `here` is false for someone not on the staff that month (left before it,
 * or joined after it): never matched, but their email still names them.
 */
export type StaffForMatch = { id: string; name: string | null; email: string | null; here?: boolean };

/** Who a row says it is. */
export type Asked = { row: number; name: string | null; code: string | null; email: string | null };

export type Match =
  | { row: number; staffId: string }
  | { row: number; problem: "notFound"; words: string }
  | { row: number; problem: "sameName"; words: string }
  | { row: number; problem: "disagree" }
  | { row: number; problem: "twice"; other: number };

/** A name without titles, dots, case or extra spaces: "Smt. Sunita  Verma" is "sunita verma". */
export function nameKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/\./g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^(mr|mrs|ms|miss|dr|shri|sri|smt|kumari|km|prof)\s+/, "")
    .trim();
}

/**
 * An employee code compared without case or spaces, "e-014" is "E-014", and
 * a code of digits alone without its leading zeros, since Excel drops them
 * from a number cell: "0014" is "14".
 */
export function codeKey(code: string): string {
  const key = code.replace(/\s+/g, "").toUpperCase();
  return /^\d+$/.test(key) ? key.replace(/^0+(?=\d)/, "") : key;
}

/**
 * Each row's member of staff, or why there is none. `staff` is everyone of
 * the school, each marked whether on the staff that month. `codes` maps an
 * employee code (codeKey) to the member of staff an earlier payslip gave it;
 * a code given to two people is left out of it.
 */
export function matchRows(rows: Asked[], staff: StaffForMatch[], codes: Map<string, string>): Match[] {
  const byEmail = new Map<string, string>();
  const byName = new Map<string, string[]>();
  const here = new Set(staff.filter((s) => s.here !== false).map((s) => s.id));
  for (const s of staff) {
    if (s.email) byEmail.set(s.email.trim().toLowerCase(), s.id);
    const key = s.name && here.has(s.id) ? nameKey(s.name) : "";
    if (key) byName.set(key, [...(byName.get(key) ?? []), s.id]);
  }

  const taken = new Map<string, number>();
  return rows.map((r): Match => {
    const found: string[] = [];
    if (r.email) {
      const id = byEmail.get(r.email.trim().toLowerCase());
      if (id) found.push(id);
    }
    if (r.code) {
      const id = codes.get(codeKey(r.code));
      if (id) found.push(id);
    }
    let sameName = false;
    if (r.name) {
      const ids = byName.get(nameKey(r.name)) ?? [];
      if (ids.length === 1) found.push(ids[0]!);
      if (ids.length > 1) sameName = true;
    }

    const people = [...new Set(found)];
    if (people.length > 1) return { row: r.row, problem: "disagree" };
    if (people.length === 0 && sameName) return { row: r.row, problem: "sameName", words: r.name! };
    // No one, or someone the email or the code names who is not on the staff that month.
    if (people.length === 0 || !here.has(people[0]!)) return { row: r.row, problem: "notFound", words: r.name ?? r.email ?? r.code ?? "" };
    // Where two people share the name, a match by the email or the code stands.
    const staffId = people[0]!;
    const other = taken.get(staffId);
    if (other !== undefined) return { row: r.row, problem: "twice", other };
    taken.set(staffId, r.row);
    return { row: r.row, staffId };
  });
}
