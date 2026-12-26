/**
 * The child's first real admission to the school, the day every certificate
 * prints as its "Date of admission" and a character certificate as the
 * "from" of "was a student of this school from ... to ..." (#1873). The
 * coordinator decided it on 26 December 2026 from CBSE's own transfer
 * certificate, which asks for the "Date of first admission in the school with
 * Class"; Harsh can change it.
 *
 * It is the admission's own day (student_admissions.admitted_on), never the
 * day the child's first place in a Section began: admit_student() starts that
 * place no earlier than the session's first day, so a child from the school's
 * old list, admitted years before Rahat, would print the session's first day.
 * An admission the office entered in error is left out. The Class is the one
 * that admission was into, and none when it names none: never a guess.
 *
 * Rahat vouches only for an admission it saw itself: one made on or after
 * the school's first day in Rahat (madeInRahat). An older one came from the
 * school's old list, or was typed in after the fact: when the list says
 * nothing of the Class a child was admitted into, its import writes the Class
 * the child is in now (lib/adapting/student-list.ts), and for a row with no
 * admission day the Rahat team names a stand-in day. So the Class of such an
 * admission is never printed, and its day is printed with a note to check it
 * against the school's admission register (the coordinator's option A,
 * 26 December 2026). Rahat cannot tell the two from the admission row alone
 * (issue #1895 asks the import to mark what it filled in), so the line is the
 * day the school came to Rahat.
 *
 * The rows are read through the caller's own sign-in, so someone who may not
 * read the child's admissions gets no first admission at all.
 */

import { dayInIndia } from "@/lib/attendance-rules/section";

export type AdmissionStart = { admitted_on: string; class_level_id: string | null; entered_in_error_at: string | null };

export type FirstAdmission = { admittedOn: string; classLevelId: string | null };

/** The earliest admission not entered in error, with the Class it was into; null when there is none. */
export function firstAdmission(rows: readonly AdmissionStart[]): FirstAdmission | null {
  let first: AdmissionStart | null = null;
  for (const row of rows) {
    if (row.entered_in_error_at !== null) continue;
    // Two admissions on one day: the one that names its Class.
    if (!first || row.admitted_on < first.admitted_on || (row.admitted_on === first.admitted_on && first.class_level_id === null)) first = row;
  }
  return first ? { admittedOn: first.admitted_on, classLevelId: first.class_level_id ?? null } : null;
}

/** The school's first day in Rahat: the day in India its record was made. Null when it was not read. */
export function rahatStartOf(createdAt: string | null | undefined): string | null {
  return createdAt ? dayInIndia(createdAt) : null;
}

/**
 * Whether Rahat saw this admission itself: made on or after the school's first
 * day in Rahat. Without that day, Rahat vouches for nothing.
 */
export function madeInRahat(first: FirstAdmission, rahatStart: string | null): boolean {
  return rahatStart !== null && first.admittedOn >= rahatStart;
}

/** The Class of the first admission, only when Rahat saw that admission; null otherwise, never a guess. */
export function joinedClassId(first: FirstAdmission | null, rahatStart: string | null): string | null {
  return first && first.classLevelId && madeInRahat(first, rahatStart) ? first.classLevelId : null;
}
