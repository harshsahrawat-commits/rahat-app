import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import type { StaffActor } from "@/lib/school/staff-actor";
import { issuesCards, readCardCounts, readIssuerSections, readStandingCards } from "./issuer-cards";

/**
 * What whoever issues report cards reads (pull request 11, part b), with the
 * database mocked: who issues, the Sections in their reach in the Classes'
 * order, each Section's cards by where they stand, and each child's card
 * standing for the term. Which rows come back is the database's, proven in
 * the tenant-isolation suite.
 */

const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";
const SESSION = "cccccccc-0000-4000-8000-000000000001";
const TERM = "11111111-0000-4000-8000-000000000001";
const S4A = "bbbbbbbb-0000-4000-8000-000000000001";
const S4B = "bbbbbbbb-0000-4000-8000-000000000002";
const S10A = "bbbbbbbb-0000-4000-8000-000000000003";
const AARAV = "22222222-0000-4000-8000-000000000001";
const DIYA = "22222222-0000-4000-8000-000000000002";

function actor(role: string, codes: string[], responses: MockResponses = {}) {
  const supabase = createMockSupabase({ user: { id: "x" }, responses });
  return {
    actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: "s", role, fullName: "Anita Rao", codes } as unknown as StaffActor,
    supabase,
  };
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("issuesCards", () => {
  it("is the admin, and whoever holds reports.issue anywhere", () => {
    expect(issuesCards(actor("admin", []).actor)).toBe(true);
    expect(issuesCards(actor("principal", ["reports.issue"]).actor)).toBe(true);
    expect(issuesCards(actor("teacher", ["reports.issue"]).actor)).toBe(true);
    expect(issuesCards(actor("teacher", ["pupils.view"]).actor)).toBe(false);
  });
});

describe("readIssuerSections", () => {
  const sections = {
    data: [
      { id: S10A, name: "A", class_levels: { name: "Class 10", short_name: "10", sort_order: 10 } },
      { id: S4B, name: "B", class_levels: { name: "Class 4", short_name: "4", sort_order: 4 } },
      { id: S4A, name: "A", class_levels: { name: "Class 4", short_name: "4", sort_order: 4 } },
    ],
  };

  it("gives the admin every Section of the session in the Classes' order, without asking for a reach", async () => {
    const { actor: a, supabase } = actor("admin", [], { "schools.select": { data: { current_session_id: SESSION } }, "sections.select": sections });
    expect(await readIssuerSections(a)).toEqual([
      { id: S4A, label: "4-A" },
      { id: S4B, label: "4-B" },
      { id: S10A, label: "10-A" },
    ]);
    expect(supabase.callsFor("rpc.sections_in_scope_list")).toHaveLength(0);
    expect(supabase.callsFor("sections").some((c) => c.method === "eq" && c.args[0] === "session_id" && c.args[1] === SESSION)).toBe(true);
  });

  it("gives anyone else only the Sections their reports.issue reaches", async () => {
    const { actor: a, supabase } = actor("principal", ["reports.issue"], {
      "schools.select": { data: { current_session_id: SESSION } },
      "sections.select": sections,
      "rpc.sections_in_scope_list": { data: [S4B, S10A] },
    });
    expect((await readIssuerSections(a)).map((s) => s.id)).toEqual([S4B, S10A]);
    expect(supabase.callsFor("rpc.sections_in_scope_list")[0]!.args[0]).toEqual({ p_code: "reports.issue" });
  });

  it("has nothing without a current session, and throws when a read fails", async () => {
    expect(await readIssuerSections(actor("admin", [], { "schools.select": { data: { current_session_id: null } } }).actor)).toEqual([]);
    await expect(
      readIssuerSections(
        actor("admin", [], { "schools.select": { data: { current_session_id: SESSION } }, "sections.select": { data: null, error: { message: "boom" } } }).actor,
      ),
    ).rejects.toThrow();
  });
});

describe("readCardCounts", () => {
  it("counts each Section's cards for the term by where they stand", async () => {
    const { actor: a, supabase } = actor("admin", [], {
      "report_card_requests.select": {
        data: [
          { id: "1", section_id: S4A, status: "waiting" },
          { id: "2", section_id: S4A, status: "waiting" },
          { id: "3", section_id: S4A, status: "issued" },
          { id: "4", section_id: S4B, status: "sent_back" },
        ],
      },
    });
    const counts = await readCardCounts(a, TERM);
    expect(counts.get(S4A)).toEqual({ waiting: 2, sent_back: 0, issued: 1 });
    expect(counts.get(S4B)).toEqual({ waiting: 0, sent_back: 1, issued: 0 });
    expect(counts.get(S10A)).toBeUndefined();
    const calls = supabase.callsFor("report_card_requests");
    expect(calls.some((c) => c.method === "eq" && c.args[0] === "term_id" && c.args[1] === TERM)).toBe(true);
    expect(calls.some((c) => c.method === "range" && c.args[0] === 0 && c.args[1] === 999)).toBe(true);
  });

  // #1541's review: the Section page lists the children placed in it today, so its counts follow them.
  it("counts a card under the Section the child is in today: Diya's card sent from 4-A counts in 4-B once she has moved there", async () => {
    const { actor: a, supabase } = actor("admin", [], {
      "report_card_requests.select": {
        data: [
          { id: "1", section_id: S4A, student_id: AARAV, status: "waiting" },
          { id: "2", section_id: S4A, student_id: DIYA, status: "sent_back" },
        ],
      },
      "enrollments.select": (chain) =>
        chain.some((c) => c.method === "range" && c.args[0] === 0)
          ? {
              data: [
                { student_id: AARAV, section_id: S4A },
                { student_id: DIYA, section_id: S4B },
              ],
            }
          : { data: [] },
    });
    const counts = await readCardCounts(a, TERM);
    expect(counts.get(S4A)).toEqual({ waiting: 1, sent_back: 0, issued: 0 });
    expect(counts.get(S4B)).toEqual({ waiting: 0, sent_back: 1, issued: 0 });
    // Each child's place today: begun by today and not yet ended.
    const places = supabase.callsFor("enrollments");
    expect(places.some((c) => c.method === "lte" && c.args[0] === "valid_from")).toBe(true);
    expect(places.some((c) => c.method === "or" && String(c.args[0]).startsWith("valid_to.is.null,valid_to.gte."))).toBe(true);
  });
});

describe("readStandingCards", () => {
  it("gives each child the printed card no printed card replaces", async () => {
    const { actor: a, supabase } = actor("principal", ["reports.issue"], {
      "issued_documents.select": {
        data: [
          { id: "c1", number: "DPS/RC/2026-27/0001", replaces_id: null, student_id: AARAV, pdf_file_id: "f1" },
          { id: "c2", number: "DPS/RC/2026-27/0004", replaces_id: "c1", student_id: AARAV, pdf_file_id: "f2" },
          { id: "c3", number: "DPS/RC/2026-27/0002", replaces_id: null, student_id: DIYA, pdf_file_id: "f3" },
        ],
      },
    });
    const standing = await readStandingCards(a, TERM, [AARAV, DIYA]);
    expect(standing.get(AARAV)).toEqual({ id: "c2", number: "DPS/RC/2026-27/0004", pdfFileId: "f2" });
    expect(standing.get(DIYA)).toEqual({ id: "c3", number: "DPS/RC/2026-27/0002", pdfFileId: "f3" });
    const calls = supabase.callsFor("issued_documents");
    expect(calls.some((c) => c.method === "eq" && c.args[0] === "kind" && c.args[1] === "report_card")).toBe(true);
    expect(calls.some((c) => c.method === "not" && c.args[0] === "pdf_file_id")).toBe(true);
  });

  it("reads nothing for no children", async () => {
    const { actor: a, supabase } = actor("admin", []);
    expect((await readStandingCards(a, TERM, [])).size).toBe(0);
    expect(supabase.callsFor("issued_documents")).toHaveLength(0);
  });
});
