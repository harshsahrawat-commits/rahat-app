// A family's form signed on paper (should-have a80), with Supabase mocked:
// which waiting families "Signed on paper" shows beside, and which say they
// signed already. Who follows which family, and whether a form is signed, is
// paper_form_families()'s answer, proven on a real database in the
// tenant-isolation suite ("a notice that asks Aarav's family to sign and to
// upload ...").

import { describe, expect, it } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { paperFormFamilies, paperFormsOf } from "./paper-forms";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const TRIP = id(1);
const MELA = id(2);
const AARAV = id(11);
const KABIR = id(12);
const DIYA = id(13);

const db = (responses: MockResponses) => createMockSupabase({ user: { id: id(9) }, responses });

describe("paperFormFamilies", () => {
  it("shows Signed on paper beside Aarav, who has not signed, and says Kabir signed on Rahat and Diya on paper, each with a file still to come", async () => {
    const supabase = db({
      "rpc.paper_form_families": {
        data: [
          { notice_id: TRIP, student_id: AARAV, signed_on: null },
          { notice_id: TRIP, student_id: KABIR, signed_on: "rahat" },
          { notice_id: MELA, student_id: DIYA, signed_on: "paper" },
        ],
      },
    });
    const paper = await paperFormFamilies(supabase as never, [TRIP, MELA]);
    expect([...paper.keys()]).toEqual([TRIP, MELA]);
    expect([...paper.get(TRIP)!]).toEqual([
      [AARAV, null],
      [KABIR, "rahat"],
    ]);
    expect([...paper.get(MELA)!]).toEqual([[DIYA, "paper"]]);
    expect(supabase.callsFor("rpc.paper_form_families")).toEqual([expect.objectContaining({ args: [{ p_notices: [TRIP, MELA] }] })]);
  });

  it("offers Aarav's trip slip, and Diya's mela slip, to record again where the database says so, and not Kabir, who signed on Rahat, nor Meera, still to sign (#1779)", async () => {
    const MEERA = id(14);
    const supabase = db({
      "rpc.paper_form_families": {
        data: [
          { notice_id: TRIP, student_id: AARAV, signed_on: "paper", record_again: true },
          { notice_id: TRIP, student_id: KABIR, signed_on: "rahat", record_again: false },
          { notice_id: TRIP, student_id: MEERA, signed_on: null, record_again: false },
          { notice_id: MELA, student_id: DIYA, signed_on: "paper", record_again: true },
        ],
      },
    });
    const { families, again } = await paperFormsOf(supabase as never, [TRIP, MELA]);
    expect([...again.get(TRIP)!]).toEqual([AARAV]);
    expect([...again.get(MELA)!]).toEqual([DIYA]);
    // The waiting list still reads each family's line: Meera gets the first Signed on paper.
    expect(families.get(TRIP)?.get(MEERA)).toBeNull();
    expect(families.get(TRIP)?.get(KABIR)).toBe("rahat");
  });

  it("offers no slip again on a notice the database marks for none, as one closed past its deadline", async () => {
    const supabase = db({ "rpc.paper_form_families": { data: [{ notice_id: TRIP, student_id: AARAV, signed_on: "paper", record_again: false }] } });
    const { families, again } = await paperFormsOf(supabase as never, [TRIP]);
    expect(again.has(TRIP)).toBe(false);
    expect(families.get(TRIP)?.get(AARAV)).toBe("paper");
  });

  it("leaves out a notice with no family to record, and asks nothing when no notice is shown", async () => {
    const supabase = db({ "rpc.paper_form_families": { data: [{ notice_id: TRIP, student_id: AARAV, signed_on: null }] } });
    const paper = await paperFormFamilies(supabase as never, [TRIP, MELA]);
    expect(paper.has(MELA)).toBe(false);
    expect((await paperFormFamilies(supabase as never, [])).size).toBe(0);
    expect(supabase.callsFor("rpc.paper_form_families")).toHaveLength(1);
  });

  it("lists every one of 3,500 families waiting on a whole-school notice, reading them a page at a time in a fixed order", async () => {
    const families = Array.from({ length: 3500 }, (_, i) => ({ notice_id: TRIP, student_id: id(10000 + i), signed_on: null }));
    const supabase = db({ "rpc.paper_form_families": { data: families } });
    // The order each page asks for: without one, the database may answer the pages from different orders, so some
    // families would come twice and others never, with no "Signed on paper" beside them (part 57's review of #1772).
    const asked: string[][] = [];
    const rpc = supabase.rpc.bind(supabase);
    supabase.rpc = ((fn: string, args?: unknown) => {
      const page = rpc(fn, args);
      const order = page.order;
      const columns: string[] = [];
      asked.push(columns);
      page.order = (column: string) => (columns.push(column), order(column));
      return page;
    }) as typeof supabase.rpc;
    const paper = await paperFormFamilies(supabase as never, [TRIP]);
    expect(paper.get(TRIP)?.size).toBe(3500);
    expect(paper.get(TRIP)?.has(id(13499))).toBe(true);
    // Four pages of at most 1,000 rows (the most one request answers), each asking the same list in the same order.
    expect(supabase.callsFor("rpc.paper_form_families")).toHaveLength(4);
    expect(asked).toEqual(Array.from({ length: 4 }, () => ["notice_id", "student_id"]));
  });

  it("throws when the read fails, rather than showing no button", async () => {
    const supabase = db({ "rpc.paper_form_families": { data: null, error: { message: "permission denied", code: "42501" } } });
    await expect(paperFormFamilies(supabase as never, [TRIP])).rejects.toThrow();
  });
});
