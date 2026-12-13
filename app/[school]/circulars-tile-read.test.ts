import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * Who has the "CBSE circulars" tile on the home page (./circulars-tile-read.ts),
 * with Supabase mocked: the principal as the database knows them, holding
 * "Receive the board's circulars", at a school whose own board is CBSE, and
 * nobody else; a failed read is said on the tile. Which circulars each person
 * reads is the database's (boards_i_follow()), tested in the RLS suite.
 */

const { mockCirculars, mockWaiting, mockInformation } = vi.hoisted(() => ({ mockCirculars: vi.fn(), mockWaiting: vi.fn(), mockInformation: vi.fn() }));
vi.mock("./circulars-read", () => ({ RECEIVE_CODE: "circulars.receive", staffBoardCirculars: mockCirculars }));
vi.mock("./waiting", () => ({ staffWaiting: mockWaiting }));
vi.mock("./information", () => ({ staffInformation: mockInformation }));

import { readCircularsTile } from "./circulars-tile-read";
import type { StaffActor } from "@/lib/school/staff-actor";

const SCHOOL = "11111111-1111-4111-8111-111111111111";
const TODAY = "2026-11-30";

function actor(role: string, codes: string[], responses: MockResponses = {}) {
  const supabase = createMockSupabase({ user: { id: "u1" }, responses });
  return { supabase, schoolId: SCHOOL, role, codes } as unknown as StaffActor;
}
const principalOf = (board: string) => ({
  "rpc.schools_i_principal": { data: [SCHOOL], error: null },
  "rpc.boards_i_follow": { data: ["cbse"], error: null },
  "schools.select": { data: { board }, error: null },
  "board_checks.select": { data: [], error: null },
});

beforeEach(() => {
  vi.clearAllMocks();
  mockCirculars.mockResolvedValue([]);
  mockWaiting.mockResolvedValue({ today: TODAY, items: [], order: null });
  mockInformation.mockResolvedValue({ items: [] });
});

describe("who has the CBSE circulars tile on the home page", () => {
  it("gives Mrs Mehta, the principal of a CBSE school who receives the circulars, the tile", async () => {
    expect(await readCircularsTile(actor("principal", ["circulars.receive"], principalOf("CBSE")), "sunrise", TODAY)).toEqual({ newThisWeek: 0, actBy: [], noDate: 0, couldntCheck: false });
  });

  it("gives no tile to the principal of a school whose board is not CBSE", async () => {
    expect(await readCircularsTile(actor("principal", ["circulars.receive"], principalOf("ICSE")), "sunrise", TODAY)).toBeNull();
  });

  it("gives Anita, the admin of a CBSE school, the tile as the principal has it (Harsh, 13 December 2026)", async () => {
    const { "rpc.schools_i_principal": _, ...responses } = principalOf("CBSE");
    expect(await readCircularsTile(actor("admin", ["circulars.receive"], responses), "sunrise", TODAY)).toEqual({ newThisWeek: 0, actBy: [], noDate: 0, couldntCheck: false });
  });

  it("gives no tile to a teacher or the vice principal, who have the circulars in their lists instead", async () => {
    for (const role of ["teacher", "vice_principal"]) {
      expect(await readCircularsTile(actor(role, ["circulars.receive"], principalOf("CBSE")), "sunrise", TODAY)).toBeNull();
    }
  });

  it("gives no tile to a principal whose tick to receive the circulars was taken away", async () => {
    expect(await readCircularsTile(actor("principal", [], principalOf("CBSE")), "sunrise", TODAY)).toBeNull();
  });

  it("gives no tile to an in-charge with a principal's account whom the database does not count as the principal", async () => {
    const responses = { ...principalOf("CBSE"), "rpc.schools_i_principal": { data: [], error: null } };
    expect(await readCircularsTile(actor("principal", ["circulars.receive"], responses), "sunrise", TODAY)).toBeNull();
  });

  it("gives no tile to a principal whose first day at the school has not come, whom the database does not yet send the circulars", async () => {
    const responses = { ...principalOf("CBSE"), "rpc.boards_i_follow": { data: [], error: null } };
    expect(await readCircularsTile(actor("principal", ["circulars.receive"], responses), "sunrise", TODAY)).toBeNull();
  });

  it("says on the tile that the circulars couldn't be read when the read fails, never a number", async () => {
    mockCirculars.mockRejectedValue(new Error("board_circulars refused"));
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await readCircularsTile(actor("principal", ["circulars.receive"], principalOf("CBSE")), "sunrise", TODAY)).toEqual({ failed: true });
    spy.mockRestore();
  });
});
