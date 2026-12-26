import { describe, expect, it } from "vitest";
import { createMockSupabase, type CallRecord, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { readCertificatesLeftAsIs, readClassChoices, readFirstAdmission, readFirstAdmissionCorrections } from "./first-admission-read";

/**
 * The reads behind "First admission" on a child's page and its "Correct" (#1895, option B). Which admission is the
 * first, and that it is the one correct_first_admission() corrects, is proven on a real database in the
 * tenant-isolation suite ("the office corrects a child's first admission from the admission register"); who may
 * read the corrections is the database's too.
 */

const SCHOOL = "school-1";
const AARAV = "aarav";
const filters = (calls: CallRecord[]) => calls.filter((c) => c.method === "eq" || c.method === "in").map((c) => [c.method, ...c.args]);
const db = (responses: MockResponses) => createMockSupabase({ responses });
const CLASS_NAMES: Record<string, string> = { "cl-1": "Class I", "cl-6": "Class VI" };
const classLevels = (chain: CallRecord[]) => {
  const one = chain.find((c) => c.method === "eq" && c.args[0] === "id")?.args[1] as string | undefined;
  if (one) return { data: CLASS_NAMES[one] ? { name: CLASS_NAMES[one] } : null };
  const many = (chain.find((c) => c.method === "in")?.args[1] as string[] | undefined) ?? [];
  return { data: many.filter((x) => CLASS_NAMES[x]).map((x) => ({ id: x, name: CLASS_NAMES[x] })) };
};

describe("Aarav's first admission on his page", () => {
  it("is his earliest admission not entered in error, with its Class's own name and what the list import filled in", async () => {
    const supabase = db({
      "student_admissions.select": {
        data: [
          { admitted_on: "2024-04-05", class_level_id: "cl-6", entered_in_error_at: null, admitted_on_filled_in: false, class_level_filled_in: false },
          { admitted_on: "2019-04-01", class_level_id: "cl-1", entered_in_error_at: null, admitted_on_filled_in: true, class_level_filled_in: true },
          { admitted_on: "2018-06-01", class_level_id: "cl-1", entered_in_error_at: "2018-06-02T10:00:00+05:30", admitted_on_filled_in: false, class_level_filled_in: false },
        ],
      },
      "class_levels.select": classLevels,
    });
    expect(await readFirstAdmission(supabase as never, { schoolId: SCHOOL, studentId: AARAV })).toEqual({
      admittedOn: "2019-04-01",
      classLevelId: "cl-1",
      dayFilledIn: true,
      classFilledIn: true,
      className: "Class I",
    });
    expect(filters(supabase.callsFor("student_admissions"))).toEqual([["eq", "school_id", SCHOOL], ["eq", "student_id", AARAV]]);
    expect(filters(supabase.callsFor("class_levels"))).toEqual([["eq", "school_id", SCHOOL], ["eq", "id", "cl-1"]]);
  });

  it("is none for someone who may not read his admissions, and a failed read throws rather than showing a dash", async () => {
    expect(await readFirstAdmission(db({ "student_admissions.select": { data: [] } }) as never, { schoolId: SCHOOL, studentId: AARAV })).toBeNull();
    const broken = db({ "student_admissions.select": { data: null, error: { code: "42501", message: "permission denied" } } });
    await expect(readFirstAdmission(broken as never, { schoolId: SCHOOL, studentId: AARAV })).rejects.toThrow();
  });

  it("lists each correction newest first, with who made it, the day in India, what stood before and why", async () => {
    const supabase = db({
      "first_admission_corrections.select": {
        data: [
          {
            was_admitted_on: "2019-04-04",
            was_class_level_id: "cl-1",
            was_admitted_on_filled_in: false,
            was_class_level_filled_in: false,
            why: "Register, page 12, read again",
            recorded_by: "st-gupta",
            recorded_at: "2026-12-27T20:00:00+00:00",
          },
          {
            was_admitted_on: "2026-04-01",
            was_class_level_id: null,
            was_admitted_on_filled_in: false,
            was_class_level_filled_in: false,
            why: "Admission register, page 12",
            recorded_by: null,
            recorded_at: "2026-12-27T05:00:00+00:00",
          },
        ],
      },
      "staff.select": { data: [{ id: "st-gupta", full_name: "Meena Gupta" }] },
      "class_levels.select": classLevels,
    });
    expect(await readFirstAdmissionCorrections(supabase as never, { schoolId: SCHOOL, studentId: AARAV })).toEqual([
      // 8 PM in London on 27 December is 28 December in India.
      { line: "Corrected by Meena Gupta on 28 December 2026, from 4 April 2019, Class I: Register, page 12, read again" },
      // Someone who has since left the staff list is not named.
      { line: "Corrected on 27 December 2026, from 1 April 2026: Admission register, page 12" },
    ]);
    expect(supabase.callsFor("first_admission_corrections").find((c) => c.method === "order")?.args).toEqual(["recorded_at", { ascending: false }]);
    // Only Aarav's own corrections, in his school: a colleague's corrections of another child never show on his page.
    expect(filters(supabase.callsFor("first_admission_corrections"))).toEqual([["eq", "school_id", SCHOOL], ["eq", "student_id", AARAV]]);
    expect(filters(supabase.callsFor("staff"))).toEqual([["eq", "school_id", SCHOOL], ["in", "id", ["st-gupta"]]]);
  });

  it("says what Rahat had filled in before Aarav's correction: the stand-in day 1 April 2026 is named as Rahat's, and Class VI, which the list never gave, is left out", async () => {
    const supabase = db({
      "first_admission_corrections.select": {
        data: [
          {
            was_admitted_on: "2026-04-01",
            was_class_level_id: "cl-6",
            was_admitted_on_filled_in: true,
            was_class_level_filled_in: true,
            why: "Admission register, page 31",
            recorded_by: "st-gupta",
            recorded_at: "2026-12-27T05:00:00+00:00",
          },
          {
            was_admitted_on: "2019-04-10",
            was_class_level_id: "cl-6",
            was_admitted_on_filled_in: false,
            was_class_level_filled_in: true,
            why: "Admission register, page 3",
            recorded_by: "st-gupta",
            recorded_at: "2026-12-26T05:00:00+00:00",
          },
          {
            was_admitted_on: "2026-04-01",
            was_class_level_id: "cl-1",
            was_admitted_on_filled_in: true,
            was_class_level_filled_in: false,
            why: "Admission register, page 5",
            recorded_by: "st-gupta",
            recorded_at: "2026-12-25T05:00:00+00:00",
          },
        ],
      },
      "staff.select": { data: [{ id: "st-gupta", full_name: "Meena Gupta" }] },
      "class_levels.select": classLevels,
    });
    expect(await readFirstAdmissionCorrections(supabase as never, { schoolId: SCHOOL, studentId: AARAV })).toEqual([
      { line: "Corrected by Meena Gupta on 27 December 2026, from 1 April 2026 (filled in by Rahat): Admission register, page 31" },
      { line: "Corrected by Meena Gupta on 26 December 2026, from 10 April 2019: Admission register, page 3" },
      { line: "Corrected by Meena Gupta on 25 December 2026, from 1 April 2026 (filled in by Rahat), Class I: Admission register, page 5" },
    ]);
    // Only the Class that was the school's own is looked up.
    expect(filters(supabase.callsFor("class_levels"))).toEqual([["eq", "school_id", SCHOOL], ["in", "id", ["cl-1"]]]);
  });

  it("reads no staff or Classes when there is no correction", async () => {
    const supabase = db({ "first_admission_corrections.select": { data: [] } });
    expect(await readFirstAdmissionCorrections(supabase as never, { schoolId: SCHOOL, studentId: AARAV })).toEqual([]);
    expect([supabase.callsFor("staff"), supabase.callsFor("class_levels")]).toEqual([[], []]);
  });
});

describe("what a correction leaves as it is", () => {
  it("names each certificate printed and still standing, and each still being signed, never one a later copy replaced", async () => {
    const supabase = db({
      "issued_documents.select": {
        data: [
          { id: "tc-1", title: "Transfer certificate", number: "CT/2026-27/0004", issued_on: "2026-09-20", pdf_file_id: "f1", replaces_id: null },
          { id: "tc-2", title: "Transfer certificate", number: "CT/2026-27/0005", issued_on: "2026-09-22", pdf_file_id: "f2", replaces_id: "tc-1" },
          { id: "ch-1", title: "Character certificate", number: "CT/2026-27/0009", issued_on: "2026-12-01", pdf_file_id: null, replaces_id: null },
          { id: "bf-1", title: "Bonafide certificate", number: "CT/2026-27/0010", issued_on: "2026-12-02", pdf_file_id: null, replaces_id: null },
        ],
      },
      "document_signings.select": { data: [{ issue_id: "ch-1", sent_at: "2026-12-01T06:00:00+00:00" }] },
    });
    expect(await readCertificatesLeftAsIs(supabase as never, { schoolId: SCHOOL, studentId: AARAV })).toEqual({
      printed: ["Transfer certificate, CT/2026-27/0005, 22 September 2026"],
      signing: ["Character certificate, sent on 1 December 2026"],
    });
    expect(filters(supabase.callsFor("issued_documents"))).toEqual([["eq", "school_id", SCHOOL], ["eq", "student_id", AARAV], ["eq", "kind", "certificate"]]);
    const signings = supabase.callsFor("document_signings");
    expect(filters(signings)).toEqual([["eq", "school_id", SCHOOL], ["in", "issue_id", ["ch-1", "bf-1"]]]);
    expect(signings.filter((c) => c.method === "is").map((c) => c.args)).toEqual([["completed_at", null], ["withdrawn_at", null]]);
  });

  it("still names a printed transfer certificate whose replacement is only being signed, or was never finished", async () => {
    const supabase = db({
      "issued_documents.select": {
        data: [
          { id: "tc-1", title: "Transfer certificate", number: "CT/2026-27/0004", issued_on: "2026-09-20", pdf_file_id: "f1", replaces_id: null },
          { id: "tc-2", title: "Transfer certificate", number: "CT/2026-27/0005", issued_on: "2026-12-20", pdf_file_id: null, replaces_id: "tc-1" },
        ],
      },
      "document_signings.select": { data: [{ issue_id: "tc-2", sent_at: "2026-12-20T06:00:00+00:00" }] },
    });
    expect(await readCertificatesLeftAsIs(supabase as never, { schoolId: SCHOOL, studentId: AARAV })).toEqual({
      printed: ["Transfer certificate, CT/2026-27/0004, 20 September 2026"],
      signing: ["Transfer certificate, sent on 20 December 2026"],
    });
  });

  it("asks about no signing when every certificate is printed, and none when there is none", async () => {
    const none = db({ "issued_documents.select": { data: [] } });
    expect(await readCertificatesLeftAsIs(none as never, { schoolId: SCHOOL, studentId: AARAV })).toEqual({ printed: [], signing: [] });
    expect(none.callsFor("document_signings")).toEqual([]);
  });

  it("offers the school's Classes in its own order", async () => {
    const supabase = db({ "class_levels.select": { data: [{ id: "cl-1", name: "Class I" }, { id: "cl-6", name: "Class VI" }] } });
    expect(await readClassChoices(supabase as never, SCHOOL)).toEqual([{ id: "cl-1", name: "Class I" }, { id: "cl-6", name: "Class VI" }]);
    expect(supabase.callsFor("class_levels").find((c) => c.method === "order")?.args[0]).toBe("sort_order");
  });
});
