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
 * Rahat holds back only what it filled in itself (#1895, option B, which the
 * coordinator chose on 26 December 2026, in place of holding back every
 * admission older than the school's first day in Rahat). The list import
 * marks an admission's day when the Rahat team named it for a row that gave
 * none (admitted_on_filled_in), and its Class when the list said nothing of
 * the Class the child was admitted into, so the import wrote the one they are
 * in now (class_level_filled_in; lib/adapting/student-list.ts). A marked day
 * is printed with a note to check it against the school's admission register
 * (dayToCheck), and a marked Class is not printed (joinedClassId). What the
 * school's own records gave, the list's words or the office's, prints as it
 * stands, however old. The office corrects a first admission from the
 * admission register with correct_first_admission() (migration
 * 20261227140000), which clears both marks.
 *
 * The rows are read through the caller's own sign-in, so someone who may not
 * read the child's admissions gets no first admission at all.
 */

export type AdmissionStart = {
  admitted_on: string;
  class_level_id: string | null;
  entered_in_error_at: string | null;
  /** Rahat filled the day in: the Rahat team named it for a list row that gave none. */
  admitted_on_filled_in: boolean;
  /** Rahat filled the Class in: the list said nothing of the Class the child joined. */
  class_level_filled_in: boolean;
};

export type FirstAdmission = { admittedOn: string; classLevelId: string | null; dayFilledIn: boolean; classFilledIn: boolean };

/**
 * The latest day "Correct" offers for a first admission: today, or the day that stands when it is still to
 * come. correct_first_admission() refuses a new day after today but lets a coming day stay while only the
 * Class is put right (#2037's first reading); a day between today and that coming day is refused, which the
 * box says beside the field. Compared with the database on a real Postgres in supabase/rls.integration.test.ts.
 */
export function latestFirstDay(standing: string, today: string): string {
  return standing > today ? standing : today;
}

/** The earliest admission not entered in error, with the Class it was into and what Rahat filled in; null when there is none. */
export function firstAdmission(rows: readonly AdmissionStart[]): FirstAdmission | null {
  let first: AdmissionStart | null = null;
  for (const row of rows) {
    if (row.entered_in_error_at !== null) continue;
    // Two admissions on one day: the one that names its Class.
    if (!first || row.admitted_on < first.admitted_on || (row.admitted_on === first.admitted_on && first.class_level_id === null)) first = row;
  }
  return first
    ? {
        admittedOn: first.admitted_on,
        classLevelId: first.class_level_id ?? null,
        dayFilledIn: first.admitted_on_filled_in === true,
        classFilledIn: first.class_level_filled_in === true,
      }
    : null;
}

/** The Class of the first admission, unless Rahat filled it in; null otherwise, never a guess. */
export function joinedClassId(first: FirstAdmission | null): string | null {
  return first && first.classLevelId && !first.classFilledIn ? first.classLevelId : null;
}

/** Whether the first admission's day is one Rahat filled in, to be checked against the admission register. */
export function dayToCheck(first: FirstAdmission | null): boolean {
  return first?.dayFilledIn === true;
}
