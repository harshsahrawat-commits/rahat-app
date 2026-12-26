import { describe, expect, it } from "vitest";
import { firstAdmission, joinedClassId, madeInRahat, rahatStartOf, type AdmissionStart } from "./first-admission";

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

const admission = (admitted_on: string, class_level_id: string | null, entered_in_error_at: string | null = null): AdmissionStart => ({
  admitted_on,
  class_level_id,
  entered_in_error_at,
});

describe("the child's first real admission", () => {
  it("Meera, admitted on 12 August 2026 in the middle of the session into Class 6, was first admitted on 12 August 2026 into Class 6", () => {
    expect(firstAdmission([admission("2026-08-12", CLASS_6)])).toEqual({ admittedOn: "2026-08-12", classLevelId: CLASS_6 });
  });

  it("Ishaan, on the school's old list since 4 April 2019 in Class 1, was first admitted on 4 April 2019 into Class 1", () => {
    expect(firstAdmission([admission("2019-04-04", CLASS_1)])).toEqual({ admittedOn: "2019-04-04", classLevelId: CLASS_1 });
  });

  it("Zoya, admitted on 2 April 2018 into Class 3, gone in 2021 and admitted again on 5 April 2024 into Class 6, was first admitted on 2 April 2018 into Class 3", () => {
    // In either order, as the database may return them.
    const rows = [admission("2024-04-05", CLASS_6), admission("2018-04-02", CLASS_3)];
    expect(firstAdmission(rows)).toEqual({ admittedOn: "2018-04-02", classLevelId: CLASS_3 });
    expect(firstAdmission([...rows].reverse())).toEqual({ admittedOn: "2018-04-02", classLevelId: CLASS_3 });
  });

  it("leaves out an admission entered in error: Kabir's of 1 June 2025, taken back, leaves his real one of 10 June 2025", () => {
    const rows = [admission("2025-06-01", CLASS_6, "2025-06-02T10:00:00+05:30"), admission("2025-06-10", CLASS_6)];
    expect(firstAdmission(rows)).toEqual({ admittedOn: "2025-06-10", classLevelId: CLASS_6 });
  });

  it("gives no first admission for a child whose every admission was entered in error, or whose admissions cannot be read", () => {
    expect(firstAdmission([admission("2025-06-01", CLASS_6, "2025-06-02T10:00:00+05:30")])).toBeNull();
    expect(firstAdmission([])).toBeNull();
  });

  it("keeps the day of a first admission that names no Class, and no Class: never a guess", () => {
    expect(firstAdmission([admission("2026-08-12", null)])).toEqual({ admittedOn: "2026-08-12", classLevelId: null });
  });
});

/**
 * Rahat vouches only for an admission it saw: one made on or after the
 * school's first day in Rahat. When the school's old list says nothing of the
 * Class a child was admitted into, the list import writes the Class the child
 * is in now (lib/adapting/student-list.ts), and for a row with no admission
 * day the Rahat team names a stand-in day; so an older admission's Class is
 * never printed, and its day is printed with a note to check it (#1873; the
 * coordinator's option A, 26 December 2026).
 */
describe("an admission Rahat saw, and one from the school's old list", () => {
  // NextGen Public School came to Rahat on 15 July 2026, in the middle of its 2026-27 session.
  const STARTED = "2026-07-15";

  it("the school's first day in Rahat is the day in India its record was made", () => {
    // 20:00 on 14 July in London is 01:30 on 15 July in India.
    expect(rahatStartOf("2026-07-14T20:00:00+00:00")).toBe(STARTED);
    expect(rahatStartOf("2026-07-15T12:00:00+05:30")).toBe(STARTED);
    expect(rahatStartOf(null)).toBeNull();
  });

  it("Meera, admitted in Rahat on 12 August 2026 into Class 6, joined Class 6, and her day needs no check", () => {
    const meera = { admittedOn: "2026-08-12", classLevelId: CLASS_6 };
    expect(madeInRahat(meera, STARTED)).toBe(true);
    expect(joinedClassId(meera, STARTED)).toBe(CLASS_6);
  });

  it("a child admitted on 15 July 2026, the school's first day in Rahat, joined the Class of that admission", () => {
    expect(joinedClassId({ admittedOn: "2026-07-15", classLevelId: CLASS_6 }, STARTED)).toBe(CLASS_6);
  });

  it("Ishaan, on the school's old list since 4 April 2019, has no Class and his day needs a check: the list's Class may be the one he is in now", () => {
    const ishaan = { admittedOn: "2019-04-04", classLevelId: CLASS_1 };
    expect(madeInRahat(ishaan, STARTED)).toBe(false);
    expect(joinedClassId(ishaan, STARTED)).toBeNull();
  });

  it("a child the old list gave 1 April 2026, the session's first day, as a stand-in day is from the list too, since the school came to Rahat later", () => {
    const standIn = { admittedOn: "2026-04-01", classLevelId: CLASS_6 };
    expect(madeInRahat(standIn, STARTED)).toBe(false);
    expect(joinedClassId(standIn, STARTED)).toBeNull();
  });

  it("no Class and no vouching when the school's first day is not known, and no Class for an admission that names none or no admission", () => {
    expect(madeInRahat({ admittedOn: "2026-08-12", classLevelId: CLASS_6 }, null)).toBe(false);
    expect(joinedClassId({ admittedOn: "2026-08-12", classLevelId: CLASS_6 }, null)).toBeNull();
    expect(joinedClassId({ admittedOn: "2026-08-12", classLevelId: null }, STARTED)).toBeNull();
    expect(joinedClassId(null, STARTED)).toBeNull();
  });
});
