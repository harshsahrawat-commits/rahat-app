import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

// The fee pages open only for whoever keeps fees at the school of the address,
// as the database answers it (schools_i_keep_fees()); everyone else finds the
// page not there (docs/fees.md, part 2; #1505's review planted `return true`
// in keepsFeesAt and no test noticed).

const { mockStaffForPage } = vi.hoisted(() => ({ mockStaffForPage: vi.fn() }));
vi.mock("@/lib/school/staff-actor", () => ({ staffForPage: mockStaffForPage }));

import { feesForPage, keepsFeesAt, readChildTaxYears, readFeePlan, readTaxHeads } from "./reads";

const SCHOOL = "11111111-1111-1111-1111-111111111111";
const OTHER = "22222222-2222-2222-2222-222222222222";

function actorWith(responses: MockResponses) {
  return { supabase: createMockSupabase({ user: { id: "u" }, responses }) as never, schoolId: SCHOOL };
}

describe("who may open the fee pages", () => {
  beforeEach(() => mockStaffForPage.mockReset());

  it("Mr Arun (Accounts; keeps fees) opens them at his own school", async () => {
    const actor = actorWith({ "rpc.schools_i_keep_fees": { data: [SCHOOL] } });
    expect(await keepsFeesAt(actor)).toBe(true);
    mockStaffForPage.mockResolvedValue(actor);
    expect(await feesForPage("nextgen-a")).toBe(actor);
  });

  it("Mrs Iyer (teacher), who keeps no fees, finds them not there", async () => {
    const actor = actorWith({ "rpc.schools_i_keep_fees": { data: [] } });
    expect(await keepsFeesAt(actor)).toBe(false);
    mockStaffForPage.mockResolvedValue(actor);
    expect(await feesForPage("nextgen-b")).toBeNull();
  });

  it("someone who keeps fees at another school only finds this school's pages not there", async () => {
    const actor = actorWith({ "rpc.schools_i_keep_fees": { data: [OTHER] } });
    expect(await keepsFeesAt(actor)).toBe(false);
    mockStaffForPage.mockResolvedValue(actor);
    expect(await feesForPage("nextgen-c")).toBeNull();
  });

  it("someone who is not staff of the school finds them not there, without asking the database", async () => {
    mockStaffForPage.mockResolvedValue(null);
    expect(await feesForPage("nextgen-d")).toBeNull();
  });

  it("a failed answer from the database shows an error, never the pages", async () => {
    const actor = actorWith({ "rpc.schools_i_keep_fees": { error: { message: "down" } } });
    await expect(keepsFeesAt(actor)).rejects.toThrow();
  });
});

describe("the Fee plan page", () => {
  it("leaves out the Library's own head, which has no amounts to type and nobody may change", async () => {
    const actor = actorWith({
      "fee_plans.select": { data: { id: OTHER, concessions_combine: "larger" } },
      "fee_heads.select": { data: [] },
      "fee_concessions.select": { data: [] },
    });
    await readFeePlan(actor, OTHER);
    const calls = (actor.supabase as unknown as ReturnType<typeof createMockSupabase>).callsFor("fee_heads");
    expect(calls.filter((c) => c.method === "neq").map((c) => c.args)).toEqual([["charged_by", "library"]]);
  });
});

// Accounts' side of the yearly fee certificate for income tax (docs/fees.md, part 9).
describe("marking which fees count for income tax, and a child's tax years", () => {
  const page = (rows: unknown[]) => (chain: { method: string; args: unknown[] }[]) => ({ data: chain.some((c) => c.method === "range" && c.args[0] === 0) ? rows : [] });

  it("check 4: in April 2027 Mr Arun finds last session's heads beside the new session's, the newest first, with Transport still to be marked", async () => {
    const actor = actorWith({
      "fee_plans.select": { data: [{ id: "plan-26", session_id: "s-26" }, { id: "plan-27", session_id: "s-27" }, { id: "plan-28", session_id: "s-28" }] },
      "academic_sessions.select": { data: [{ id: "s-28", name: "2028-29" }, { id: "s-27", name: "2027-28" }, { id: "s-26", name: "2026-27" }] },
      "fee_heads.select": page([
        { id: "h1", plan_id: "plan-26", name: "Tuition", counts_for_tax: true },
        { id: "h2", plan_id: "plan-26", name: "Transport", counts_for_tax: null },
        { id: "h3", plan_id: "plan-27", name: "Tuition", counts_for_tax: false },
      ]),
    });
    // The 2028-29 plan has no heads yet, so there is nothing to mark there.
    expect(await readTaxHeads(actor)).toEqual([
      { sessionId: "s-27", session: "2027-28", heads: [{ id: "h3", name: "Tuition", counts: false }] },
      { sessionId: "s-26", session: "2026-27", heads: [{ id: "h1", name: "Tuition", counts: true }, { id: "h2", name: "Transport", counts: null }] },
    ]);
    const calls = (actor.supabase as unknown as { calls: { table: string; method: string; args: unknown[] }[] }).calls;
    // The Library's own head is Rahat's: it never counts, and Mr Arun is not asked about it.
    expect(calls).toContainEqual({ table: "fee_heads", method: "neq", args: ["charged_by", "library"] });
    for (const table of ["fee_plans", "academic_sessions", "fee_heads"]) {
      expect(calls, table).toContainEqual({ table, method: "eq", args: ["school_id", SCHOOL] });
    }
  });

  it("a school with no fee plan yet has nothing to mark", async () => {
    expect(await readTaxHeads(actorWith({ "fee_plans.select": { data: [] } }))).toEqual([]);
  });

  it("check 8: Mr Arun reads Kabir's years from the database, which answers only whoever keeps fees here", async () => {
    const actor = actorWith({
      "rpc.fees_tax_years": { data: [{ tax_year: 2026, state: "due", counted: 60000, unsaid: [], issue_id: null, number: null, issued_on: null, paid_to: null, total: null, stands: null }] },
    });
    expect(await readChildTaxYears(actor, "kabir")).toEqual([{ year: 2026, state: "due", counted: 60000, unsaid: [], certificate: null }]);
    expect((actor.supabase as unknown as { calls: unknown[] }).calls).toContainEqual({ table: "rpc.fees_tax_years", method: "rpc", args: [{ s: SCHOOL, stu: "kabir" }] });
  });

  it("a failed read shows an error, never a child with no years or a plan with nothing to mark", async () => {
    await expect(readChildTaxYears(actorWith({ "rpc.fees_tax_years": { error: { message: "down" } } }), "kabir")).rejects.toThrow();
    await expect(readTaxHeads(actorWith({ "fee_plans.select": { error: { message: "down" } } }))).rejects.toThrow();
  });
});
