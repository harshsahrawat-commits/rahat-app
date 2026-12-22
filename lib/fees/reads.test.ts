import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

// The fee pages open only for whoever keeps fees at the school of the address,
// as the database answers it (schools_i_keep_fees()); everyone else finds the
// page not there (docs/fees.md, part 2; #1505's review planted `return true`
// in keepsFeesAt and no test noticed).

const { mockStaffForPage } = vi.hoisted(() => ({ mockStaffForPage: vi.fn() }));
vi.mock("@/lib/school/staff-actor", () => ({ staffForPage: mockStaffForPage }));

import { feesForPage, keepsFeesAt, readLeaverOwed } from "./reads";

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

/**
 * What a leaving child's family still owes reaches only whoever keeps fees
 * (Accounts, the admin), who follows it up in the notice period (Harsh,
 * 2 December 2026, option a; audit F-021, item d55). Nobody new learns what
 * a family owes.
 */
describe("what a leaving child's family still owes, on the child's page", () => {
  const KABIR = "33333333-3333-3333-3333-333333333333";
  const SESSION = "44444444-4444-4444-4444-444444444444";
  const owing = {
    "rpc.schools_i_keep_fees": { data: [SCHOOL] },
    "academic_sessions.select": { data: { id: SESSION } },
    "students.select": { data: { id: KABIR, full_name: "Kabir Rao", admission_no: "1042" } },
    "rpc.fee_child_months": {
      data: [
        { month: "2026-12-01", head_id: "h1", head: "Tuition", choice: null, amount: 7000, concession: 0, due: 7000, due_on: "2026-12-10", paid: 0 },
        { month: "2026-11-01", head_id: "h1", head: "Tuition", choice: null, amount: 7000, concession: 0, due: 7000, due_on: "2026-11-10", paid: 7000 },
      ],
    },
    "fee_child_choices.select": { data: [] },
    "fee_child_concessions.select": { data: [] },
  } satisfies MockResponses;

  it("Mr Arun (Accounts; keeps fees) sees that Kabir, leaving on 15 January 2027, still owes ₹7,000 for December", async () => {
    expect(await readLeaverOwed(actorWith(owing), KABIR, "2027-01-15")).toEqual({ amount: 7000, months: ["2026-12-01"] });
  });

  it("Mrs Iyer (office; admits children), who keeps no fees, is told nothing, and no fee is read for her", async () => {
    const actor = actorWith({ ...owing, "rpc.schools_i_keep_fees": { data: [] } });
    expect(await readLeaverOwed(actor, KABIR, "2027-01-15")).toBeNull();
    expect((actor.supabase as unknown as { callsFor: (t: string) => unknown[] }).callsFor("students")).toEqual([]);
  });

  it("a last day no session of the school holds shows nothing rather than a wrong ₹0", async () => {
    expect(await readLeaverOwed(actorWith({ ...owing, "academic_sessions.select": { data: null } }), KABIR, "2030-01-15")).toBeNull();
  });

  it("the session asked for is the one holding the last day, at this school", async () => {
    const actor = actorWith(owing);
    await readLeaverOwed(actor, KABIR, "2027-01-15");
    const calls = (actor.supabase as unknown as { callsFor: (t: string) => { method: string; args: unknown[] }[] }).callsFor("academic_sessions");
    expect(calls).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ method: "eq", args: ["school_id", SCHOOL] }),
        expect.objectContaining({ method: "lte", args: ["starts_on", "2027-01-15"] }),
        expect.objectContaining({ method: "gte", args: ["ends_on", "2027-01-15"] }),
      ]),
    );
  });
});
