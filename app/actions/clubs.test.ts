import { beforeEach, describe, expect, it, vi } from "vitest";
import { groupCopy } from "@/app/[school]/clubs/copy";

/**
 * Naming a captain, with the sign-in and Supabase mocked. Who may, and that a
 * child holds one post at a time, are the database's own rules
 * (set_student_group_post(), proven in supabase/rls.integration.test.ts);
 * here: what is sent, and how each refusal is worded.
 */

const { mockStaff, mockRevalidatePath, mockRpc, mockPlace } = vi.hoisted(() => ({ mockStaff: vi.fn(), mockRevalidatePath: vi.fn(), mockRpc: vi.fn(), mockPlace: vi.fn() }));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaff }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));

import { setStudentGroupPost } from "./clubs";

const E = groupCopy().errors;
const ROHAN = "00000000-0000-4000-8000-000000000001";

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockStaff.mockResolvedValue({ ok: true, actor: { supabase: { rpc: mockRpc, from: (table: string) => ({ select: () => ({ eq: (_: string, id: string) => ({ maybeSingle: () => mockPlace(table, id) }) }) }) } } });
  mockPlace.mockResolvedValue({ data: { id: ROHAN }, error: null });
  mockRpc.mockResolvedValue({ error: null });
});

describe("the captains of a house, a club or a team", () => {
  it("Sunita names Rohan captain of the Chess Club, and later takes the post away; the page shows it", async () => {
    expect(await setStudentGroupPost("sunrise", ROHAN, "captain")).toEqual({ ok: true, id: ROHAN });
    expect(await setStudentGroupPost("sunrise", ROHAN, null)).toEqual({ ok: true, id: ROHAN });
    expect(mockRpc.mock.calls).toEqual([
      ["set_student_group_post", { p_member: ROHAN, p_post: "captain" }],
      ["set_student_group_post", { p_member: ROHAN, p_post: null }],
    ]);
    expect(mockRevalidatePath.mock.calls).toEqual([["/[school]/clubs/[studentGroupId]", "page"], ["/[school]/clubs/[studentGroupId]", "page"]]);
  });

  it("sends nothing for a post Rahat does not know, or a place that is not one", async () => {
    expect(await setStudentGroupPost("sunrise", ROHAN, "prefect" as never)).toEqual({ ok: false, error: E.childGone });
    expect(await setStudentGroupPost("sunrise", "rohan", "captain")).toEqual({ ok: false, error: E.childGone });
    expect(mockStaff).not.toHaveBeenCalled();
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it("sends nothing for someone signed out, or not of this school", async () => {
    for (const [refusal, error] of [["sign_in", E.signIn], ["not_staff", E.notStaff], ["try_again", E.tryAgain]] as const) {
      mockStaff.mockResolvedValue({ ok: false, refusal });
      expect(await setStudentGroupPost("sunrise", ROHAN, "captain")).toEqual({ ok: false, error });
    }
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it("puts the database's refusals into words: not hers to change, a child no longer in it, and anything else", async () => {
    for (const [hint, error] of [["student_group_not_yours", E.notYours], ["student_group_child_gone", E.childGone], [undefined, E.tryAgain]] as const) {
      const code = hint === "student_group_not_yours" ? "42501" : hint ? "23514" : "08006";
      mockRpc.mockResolvedValue({ error: { code, message: "refused", hint } });
      expect(await setStudentGroupPost("sunrise", ROHAN, "captain")).toEqual({ ok: false, error });
    }
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("tells Sunita that Rohan is no longer there, not that she may not, when he joined and was taken out on the same day", async () => {
    mockRpc.mockResolvedValue({ error: { code: "42501", message: "refused", hint: "student_group_not_yours" } });
    mockPlace.mockResolvedValue({ data: null, error: null });
    expect(await setStudentGroupPost("sunrise", ROHAN, "captain")).toEqual({ ok: false, error: E.childGone });
    expect(mockPlace).toHaveBeenCalledWith("student_group_members", ROHAN);
    // A look that failed proves nothing about the place.
    mockPlace.mockResolvedValue({ data: null, error: { message: "down" } });
    expect(await setStudentGroupPost("sunrise", ROHAN, "captain")).toEqual({ ok: false, error: E.notYours });
  });
});
