import { describe, expect, it } from "vitest";
import { firstAdmission, type AdmissionStart } from "./first-admission";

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
