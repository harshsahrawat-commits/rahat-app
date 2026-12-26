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
 * The rows are read through the caller's own sign-in, so someone who may not
 * read the child's admissions gets no first admission at all.
 */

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
