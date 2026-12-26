import { describe, expect, it } from "vitest";
import { dayToCheck, firstAdmission, joinedClassId, type AdmissionStart } from "./first-admission";

/**
 * The child's first real admission to the school, which every certificate's
 * "Date of admission" prints (#1873; the coordinator's decision of
 * 26 December 2026, from CBSE's transfer certificate, which asks for the
 * "Date of first admission in the school with Class"): the earliest
 * admission the office did not enter in error, with the Class it names,
 * and no Class when it names none.
 */

const CLASS_1 = "c1000000-0000-4000-8000-000000000001";
const CLASS_3 = "c1000000-0000-4000-8000-000000000003";
const CLASS_6 = "c1000000-0000-4000-8000-000000000006";

const admission = (
  admitted_on: string,
  class_level_id: string | null,
  entered_in_error_at: string | null = null,
  filled: { day?: boolean; klass?: boolean } = {},
): AdmissionStart => ({
  admitted_on,
  class_level_id,
  entered_in_error_at,
  admitted_on_filled_in: filled.day ?? false,
  class_level_filled_in: filled.klass ?? false,
});
/** A first admission as firstAdmission() gives it, with nothing Rahat filled in unless named. */
const first = (admittedOn: string, classLevelId: string | null, filled: { day?: boolean; klass?: boolean } = {}) => ({
  admittedOn,
  classLevelId,
  dayFilledIn: filled.day ?? false,
  classFilledIn: filled.klass ?? false,
});

describe("the child's first real admission", () => {
  it("Meera, admitted on 12 August 2026 in the middle of the session into Class 6, was first admitted on 12 August 2026 into Class 6", () => {
    expect(firstAdmission([admission("2026-08-12", CLASS_6)])).toEqual(first("2026-08-12", CLASS_6));
  });

  it("Ishaan, on the school's old list since 4 April 2019 in Class 1, was first admitted on 4 April 2019 into Class 1", () => {
    expect(firstAdmission([admission("2019-04-04", CLASS_1)])).toEqual(first("2019-04-04", CLASS_1));
  });

  it("Zoya, admitted on 2 April 2018 into Class 3, gone in 2021 and admitted again on 5 April 2024 into Class 6, was first admitted on 2 April 2018 into Class 3", () => {
    // In either order, as the database may return them.
    const rows = [admission("2024-04-05", CLASS_6), admission("2018-04-02", CLASS_3)];
    expect(firstAdmission(rows)).toEqual(first("2018-04-02", CLASS_3));
    expect(firstAdmission([...rows].reverse())).toEqual(first("2018-04-02", CLASS_3));
  });

  it("leaves out an admission entered in error: Kabir's of 1 June 2025, taken back, leaves his real one of 10 June 2025", () => {
    const rows = [admission("2025-06-01", CLASS_6, "2025-06-02T10:00:00+05:30"), admission("2025-06-10", CLASS_6)];
    expect(firstAdmission(rows)).toEqual(first("2025-06-10", CLASS_6));
  });

  it("gives no first admission for a child whose every admission was entered in error, or whose admissions cannot be read", () => {
    expect(firstAdmission([admission("2025-06-01", CLASS_6, "2025-06-02T10:00:00+05:30")])).toBeNull();
    expect(firstAdmission([])).toBeNull();
  });

  it("keeps the day of a first admission that names no Class, and no Class: never a guess", () => {
    expect(firstAdmission([admission("2026-08-12", null)])).toEqual(first("2026-08-12", null));
  });
});

/**
 * Rahat holds back only what it filled in itself (#1895, option B, which the
 * coordinator chose on 26 December 2026): the list import marks an
 * admission's day when the Rahat team named it for a row with none, and its
 * Class when the list said nothing of the Class the child was admitted into,
 * so the import wrote the one they are in now (lib/adapting/student-list.ts).
 * A certificate prints a marked day with a note to check it against the
 * school's admission register, and leaves a marked Class out. Everything the
 * school's own records gave, the list's or the office's, prints as it stands,
 * however old. The office's correction from the admission register clears
 * both marks.
 */
describe("what Rahat filled in, and what the school's own records gave", () => {
  it("Meera, admitted by the office on 12 August 2026 into Class 6, joined Class 6, and her day needs no check", () => {
    const meera = firstAdmission([admission("2026-08-12", CLASS_6)]);
    expect(joinedClassId(meera)).toBe(CLASS_6);
    expect(dayToCheck(meera)).toBe(false);
  });

  it("Ishaan, on the school's old list as admitted on 4 April 2019 into Class 1, both in the list's own words, joined Class 1, and his day needs no check", () => {
    const ishaan = firstAdmission([admission("2019-04-04", CLASS_1)]);
    expect(joinedClassId(ishaan)).toBe(CLASS_1);
    expect(dayToCheck(ishaan)).toBe(false);
  });

  it("Kabir, whose row gives 10 April 2019 but no Class he joined, has no Class: the one written is the Class he is in now", () => {
    const kabir = firstAdmission([admission("2019-04-10", CLASS_6, null, { klass: true })]);
    expect(kabir).toEqual(first("2019-04-10", CLASS_6, { klass: true }));
    expect(joinedClassId(kabir)).toBeNull();
    expect(dayToCheck(kabir)).toBe(false);
  });

  it("Aarav, whose row gives no admission day, has the 1 April 2027 the Rahat team named, to be checked, and no Class", () => {
    const aarav = firstAdmission([admission("2027-04-01", CLASS_6, null, { day: true, klass: true })]);
    expect(dayToCheck(aarav)).toBe(true);
    expect(joinedClassId(aarav)).toBeNull();
  });

  it("once the office corrects Aarav's first admission to 4 April 2019, Class 1, from the admission register, it prints as it stands", () => {
    const corrected = firstAdmission([admission("2019-04-04", CLASS_1)]);
    expect([joinedClassId(corrected), dayToCheck(corrected)]).toEqual([CLASS_1, false]);
  });

  it("a mark on a later admission, or on one entered in error, says nothing of the first", () => {
    const rows = [admission("2019-04-04", CLASS_1), admission("2024-04-05", CLASS_6, null, { day: true, klass: true }), admission("2018-04-01", CLASS_1, "2018-04-02T10:00:00+05:30", { day: true })];
    expect([joinedClassId(firstAdmission(rows)), dayToCheck(firstAdmission(rows))]).toEqual([CLASS_1, false]);
  });

  it("no Class for an admission that names none, and nothing to print or check without an admission", () => {
    expect(joinedClassId(firstAdmission([admission("2026-08-12", null)]))).toBeNull();
    expect(joinedClassId(null)).toBeNull();
    expect(dayToCheck(null)).toBe(false);
  });
});
