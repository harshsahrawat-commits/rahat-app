import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";

/**
 * The report card filled in for one child (pull request 9, part 2): its two
 * reads with the admin gate, the child search and the records mocked (the
 * search's own rules are the Students page's, the records' are
 * lib/documents/card-records.test.ts's). Here: only the signed-in admin, read
 * through their own sign-in; a search too short to ask; each child with
 * where they are today; a document that needs no term read as the child
 * stands today; and a child with no place, an id that isn't one and a failed
 * read, each in words. Nothing is written.
 */

const { mockGateAdmin, mockSearch, mockRecords, mockChildRecords, mockSchoolRecords } = vi.hoisted(() => ({
  mockGateAdmin: vi.fn(),
  mockSearch: vi.fn(),
  mockRecords: vi.fn(),
  mockChildRecords: vi.fn(),
  mockSchoolRecords: vi.fn(),
}));
vi.mock("@/app/[school]/admin/action-gate", () => ({ gateAdmin: mockGateAdmin }));
vi.mock("@/app/[school]/students/read", () => ({ searchChildren: mockSearch }));
vi.mock("@/lib/documents/card-records", () => ({ readCardRecords: mockRecords, readChildRecords: mockChildRecords, readSchoolRecords: mockSchoolRecords }));

import { cardChildSearch, cardRecordsFor, childRecordsFor, schoolRecordsFor } from "./setup-card-fill";

const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";
const CHILD = "22222222-0000-4000-8000-000000000001";
const TERM = "11111111-0000-4000-8000-000000000001";
// A look-only page: a failed read is said as a read, never "Couldn't save" (#513).
const TRY_AGAIN = "Rahat couldn't read the school's records just now. Try again in a moment.";
const RECORDS = { values: { "child.name": "Aarav Sharma" }, lists: { subjects: [], assessments: [], areas: [] } };

function setup(user: { id: string } | null = { id: "admin-user" }) {
  const supabase = createMockSupabase({ user });
  mockGateAdmin.mockResolvedValue({ ok: true, actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: "staff-admin" } });
  return supabase;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("cardChildSearch", () => {
  it("finds children by what the admin typed, each with where they are today", async () => {
    const supabase = setup();
    mockSearch.mockResolvedValue({
      children: [
        { id: CHILD, name: "Aarav Sharma", admissionNo: "NG-2019-0142", place: { kind: "in", label: "6-B" } },
        { id: "c2", name: "Aarav Mehta", admissionNo: null, place: { kind: "never" } },
        { id: "c3", name: "Aarav Rao", admissionNo: null, place: { kind: "withdrawn", label: "5-A", on: "2026-08-01" } },
        { id: "c4", name: "Aarav Singh", admissionNo: null, place: { kind: "joins", label: "6-A", on: "2026-11-10" } },
      ],
      more: true,
    });
    expect(await cardChildSearch("sunrise", { q: "  aarav " })).toEqual({
      ok: true,
      children: [
        { id: CHILD, name: "Aarav Sharma", admissionNo: "NG-2019-0142", where: "6-B" },
        { id: "c2", name: "Aarav Mehta", admissionNo: null, where: "Not placed yet" },
        { id: "c3", name: "Aarav Rao", admissionNo: null, where: "Last in 5-A" },
        { id: "c4", name: "Aarav Singh", admissionNo: null, where: "Joins 6-A" },
      ],
      more: true,
    });
    // Through the admin's own sign-in, in their school.
    expect(mockSearch).toHaveBeenCalledWith(expect.objectContaining({ supabase, schoolId: SCHOOL }), "aarav", expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/));
  });

  it("doesn't ask for fewer than two letters", async () => {
    setup();
    expect(await cardChildSearch("sunrise", { q: " a " })).toEqual({ ok: true, children: [], more: false });
    expect(mockGateAdmin).not.toHaveBeenCalled();
    expect(mockSearch).not.toHaveBeenCalled();
  });

  it("refuses anyone but the signed-in admin, and says try again when the search fails", async () => {
    mockGateAdmin.mockResolvedValue({ ok: false, error: "Only the school's admin can do that." });
    expect(await cardChildSearch("sunrise", { q: "aarav" })).toEqual({ ok: false, error: "Only the school's admin can do that." });
    setup(null);
    expect(await cardChildSearch("sunrise", { q: "aarav" })).toMatchObject({ ok: false });
    expect(mockSearch).not.toHaveBeenCalled();
    setup();
    mockSearch.mockRejectedValue(new Error("boom"));
    expect(await cardChildSearch("sunrise", { q: "aarav" })).toEqual({ ok: false, error: TRY_AGAIN });
  });
});

describe("cardRecordsFor", () => {
  it("reads the child's records for the term through the admin's own sign-in, writing nothing", async () => {
    const supabase = setup();
    mockRecords.mockResolvedValue(RECORDS);
    expect(await cardRecordsFor("sunrise", { studentId: CHILD.toUpperCase(), termId: TERM })).toEqual({ ok: true, records: RECORDS });
    expect(mockRecords).toHaveBeenCalledWith(supabase, SCHOOL, { studentId: CHILD, termId: TERM, today: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) });
    expect(supabase.calls).toEqual([]);
  });

  it("fills a stage's card on that stage's grades, and ignores a stage that isn't one (#512)", async () => {
    setup();
    mockRecords.mockResolvedValue(RECORDS);
    await cardRecordsFor("sunrise", { studentId: CHILD, termId: TERM, stage: "preparatory" });
    expect(mockRecords.mock.calls[0]![2]).toMatchObject({ studentId: CHILD, termId: TERM, stage: "preparatory" });
    mockRecords.mockClear();
    await cardRecordsFor("sunrise", { studentId: CHILD, termId: TERM, stage: "class 6" });
    expect(mockRecords.mock.calls[0]![2]).not.toHaveProperty("stage");
  });

  it("says so for a child with no place that term, or ids that aren't ones", async () => {
    setup();
    mockRecords.mockResolvedValue(null);
    expect(await cardRecordsFor("sunrise", { studentId: CHILD, termId: TERM })).toEqual({
      ok: false,
      error: "That child wasn't on the school's register during this term. Choose another term or child.",
    });
    mockRecords.mockClear();
    expect(await cardRecordsFor("sunrise", { studentId: "aarav", termId: TERM })).toMatchObject({ ok: false });
    expect(mockRecords).not.toHaveBeenCalled();
  });

  it("refuses anyone but the admin, and says try again when a read fails", async () => {
    mockGateAdmin.mockResolvedValue({ ok: false, error: "Only the school's admin can do that." });
    expect(await cardRecordsFor("sunrise", { studentId: CHILD, termId: TERM })).toEqual({ ok: false, error: "Only the school's admin can do that." });
    expect(mockRecords).not.toHaveBeenCalled();
    setup();
    mockRecords.mockRejectedValue(new Error("boom"));
    expect(await cardRecordsFor("sunrise", { studentId: CHILD, termId: TERM })).toEqual({ ok: false, error: TRY_AGAIN });
  });
});

describe("childRecordsFor", () => {
  it("reads one child as they stand today through the admin's own sign-in, with no term", async () => {
    const supabase = setup();
    mockChildRecords.mockResolvedValue(RECORDS);
    expect(await childRecordsFor("sunrise", { studentId: CHILD.toUpperCase() })).toEqual({ ok: true, records: RECORDS });
    expect(mockChildRecords).toHaveBeenCalledWith(supabase, SCHOOL, { studentId: CHILD, today: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) });
    expect(mockRecords).not.toHaveBeenCalled();
  });

  it("says so for a child who never had a place, an id that isn't one, anyone but the admin and a failed read", async () => {
    setup();
    mockChildRecords.mockResolvedValue(null);
    expect(await childRecordsFor("sunrise", { studentId: CHILD })).toEqual({ ok: false, error: "That child has no place on the school's register yet. Choose another child." });
    expect(await childRecordsFor("sunrise", { studentId: "nope" })).toEqual({ ok: false, error: "Rahat couldn't find that child. Reload the page and choose again." });
    mockGateAdmin.mockResolvedValue({ ok: false, error: "Only the school's admin can do that." });
    expect(await childRecordsFor("sunrise", { studentId: CHILD })).toEqual({ ok: false, error: "Only the school's admin can do that." });
    setup();
    mockChildRecords.mockRejectedValue(new Error("boom"));
    expect(await childRecordsFor("sunrise", { studentId: CHILD })).toEqual({ ok: false, error: TRY_AGAIN });
  });
});

describe("schoolRecordsFor", () => {
  it("reads the school's own records through the admin's own sign-in, for a page that names no child", async () => {
    const supabase = setup();
    const school = { values: { "card.school": "NextGen Public School" }, lists: { subjects: [], assessments: [], areas: [] } };
    mockSchoolRecords.mockResolvedValue(school);
    expect(await schoolRecordsFor("sunrise")).toEqual({ ok: true, records: school });
    expect(mockSchoolRecords).toHaveBeenCalledWith(supabase, SCHOOL, expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/));
    expect(mockRecords).not.toHaveBeenCalled();
  });

  it("refuses anyone but the admin, and says try again when a read fails", async () => {
    mockGateAdmin.mockResolvedValue({ ok: false, error: "Only the school's admin can do that." });
    expect(await schoolRecordsFor("sunrise")).toEqual({ ok: false, error: "Only the school's admin can do that." });
    setup();
    mockSchoolRecords.mockRejectedValue(new Error("boom"));
    expect(await schoolRecordsFor("sunrise")).toEqual({ ok: false, error: TRY_AGAIN });
  });
});
