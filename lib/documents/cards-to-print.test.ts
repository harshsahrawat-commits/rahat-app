import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import type { StaffActor } from "@/lib/school/staff-actor";
import { readCardsToPrint } from "./cards-to-print";

/**
 * Finding a Section's issued report cards for printing (pull request 11,
 * part c, second half), with the database mocked: the children placed today
 * in roll-number order, each one's card standing for the term (never one a
 * reissue replaced), each card's issued PDF, and nothing for a Section out of
 * reach. Which rows come back is the database's, proven in the
 * tenant-isolation suite.
 */

const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";
const SESSION = "cccccccc-0000-4000-8000-000000000001";
const TERM = "11111111-0000-4000-8000-000000000001";
const S4A = "bbbbbbbb-0000-4000-8000-000000000001";
const S4B = "bbbbbbbb-0000-4000-8000-000000000002";
const AARAV = "22222222-0000-4000-8000-000000000001";
const DIYA = "22222222-0000-4000-8000-000000000002";
const KABIR = "22222222-0000-4000-8000-000000000003";
const ISHA = "22222222-0000-4000-8000-000000000004";
const TODAY = "2026-11-03";

function actor(responses: MockResponses) {
  const supabase = createMockSupabase({
    user: { id: "x" },
    responses: {
      "schools.select": { data: { current_session_id: SESSION } },
      "sections.select": {
        data: [
          { id: S4A, name: "A", class_levels: { name: "Class 4", short_name: "4", sort_order: 4 } },
          { id: S4B, name: "B", class_levels: { name: "Class 4", short_name: "4", sort_order: 4 } },
        ],
      },
      "session_terms.select": { data: { id: TERM, name: "Term II" } },
      ...responses,
    },
  });
  return {
    actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: "s", role: "admin", fullName: "Anita Rao", codes: [] } as unknown as StaffActor,
    supabase,
  };
}

// Placed out of order, with Diya twice (two rows the same day) and Isha with no roll number yet.
const placed = {
  data: [
    { student_id: KABIR, roll_no: "10", students: { full_name: "Kabir Shah" } },
    { student_id: ISHA, roll_no: null, students: { full_name: "Isha Rao" } },
    { student_id: AARAV, roll_no: "2", students: { full_name: "Aarav Test" } },
    { student_id: DIYA, roll_no: "3", students: { full_name: "Diya Kapoor" } },
    { student_id: DIYA, roll_no: "3", students: { full_name: "Diya Kapoor" } },
  ],
};

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("readCardsToPrint", () => {
  it("gives each child's standing card in roll-number order, leaving out a child with none", async () => {
    const { actor: a, supabase } = actor({
      "enrollments.select": placed,
      "issued_documents.select": {
        data: [
          { id: "c1", number: "DPS/RC/2026-27/0001", replaces_id: null, student_id: AARAV, pdf_file_id: "f1" },
          { id: "c5", number: "DPS/RC/2026-27/0005", replaces_id: "c1", student_id: AARAV, pdf_file_id: "f5" },
          { id: "c3", number: "DPS/RC/2026-27/0003", replaces_id: null, student_id: KABIR, pdf_file_id: "f3" },
          { id: "c6", number: "DPS/RC/2026-27/0006", replaces_id: null, student_id: ISHA, pdf_file_id: "f6" },
        ],
      },
      "files.select": {
        data: [
          { id: "f3", storage_path: `${SCHOOL}/issued/c3.pdf` },
          { id: "f5", storage_path: `${SCHOOL}/issued/c5.pdf` },
          { id: "f6", storage_path: `${SCHOOL}/issued/c6.pdf` },
        ],
      },
    });
    expect(await readCardsToPrint(a, { sectionId: S4A, termId: TERM, today: TODAY })).toEqual({
      title: "Report cards for 4-A, Term II",
      cards: [
        { number: "DPS/RC/2026-27/0005", path: `${SCHOOL}/issued/c5.pdf` },
        { number: "DPS/RC/2026-27/0003", path: `${SCHOOL}/issued/c3.pdf` },
        { number: "DPS/RC/2026-27/0006", path: `${SCHOOL}/issued/c6.pdf` },
      ],
    });
    // The children placed in this Section today, and the term's cards only.
    const placements = supabase.callsFor("enrollments");
    expect(placements.some((c) => c.method === "eq" && c.args[0] === "section_id" && c.args[1] === S4A)).toBe(true);
    expect(placements.some((c) => c.method === "lte" && c.args[0] === "valid_from" && c.args[1] === TODAY)).toBe(true);
    expect(placements.some((c) => c.method === "or" && c.args[0] === `valid_to.is.null,valid_to.gte.${TODAY}`)).toBe(true);
    expect(supabase.callsFor("issued_documents").some((c) => c.method === "eq" && c.args[0] === "term_id" && c.args[1] === TERM)).toBe(true);
    const fileIds = supabase.callsFor("files").find((c) => c.method === "in")!.args[1] as string[];
    expect([...fileIds].sort()).toEqual(["f3", "f5", "f6"]);
  });

  it("has no cards when none is issued, and reads no files", async () => {
    const { actor: a, supabase } = actor({ "enrollments.select": placed, "issued_documents.select": { data: [] } });
    expect(await readCardsToPrint(a, { sectionId: S4A, termId: TERM, today: TODAY })).toEqual({ title: "Report cards for 4-A, Term II", cards: [] });
    expect(supabase.callsFor("files")).toHaveLength(0);
  });

  it("is nothing for a Section out of reach or a term that isn't the school's", async () => {
    const other = "bbbbbbbb-0000-4000-8000-000000000009";
    expect(await readCardsToPrint(actor({ "enrollments.select": placed }).actor, { sectionId: other, termId: TERM, today: TODAY })).toBeNull();
    expect(
      await readCardsToPrint(actor({ "enrollments.select": placed, "session_terms.select": { data: null } }).actor, { sectionId: S4A, termId: TERM, today: TODAY }),
    ).toBeNull();
  });

  it("throws rather than leave out a card whose file can't be read, or when a read fails", async () => {
    const issued = {
      data: [
        { id: "c3", number: "DPS/RC/2026-27/0003", replaces_id: null, student_id: KABIR, pdf_file_id: "f3" },
        { id: "c5", number: "DPS/RC/2026-27/0005", replaces_id: null, student_id: AARAV, pdf_file_id: "f5" },
      ],
    };
    await expect(
      readCardsToPrint(
        actor({ "enrollments.select": placed, "issued_documents.select": issued, "files.select": { data: [{ id: "f3", storage_path: "p3" }] } }).actor,
        { sectionId: S4A, termId: TERM, today: TODAY },
      ),
    ).rejects.toThrow("DPS/RC/2026-27/0005");
    await expect(
      readCardsToPrint(actor({ "enrollments.select": { data: null, error: { message: "boom" } } }).actor, { sectionId: S4A, termId: TERM, today: TODAY }),
    ).rejects.toThrow();
  });
});
