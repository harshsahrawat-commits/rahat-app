import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

// The fee pages open only for whoever keeps fees at the school of the address,
// as the database answers it (schools_i_keep_fees()); everyone else finds the
// page not there (docs/fees.md, part 2; #1505's review planted `return true`
// in keepsFeesAt and no test noticed).

const { mockStaffForPage } = vi.hoisted(() => ({ mockStaffForPage: vi.fn() }));
vi.mock("@/lib/school/staff-actor", () => ({ staffForPage: mockStaffForPage }));

import { feesForPage, keepsFeesAt } from "./reads";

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
