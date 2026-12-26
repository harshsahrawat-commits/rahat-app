import { beforeEach, describe, expect, it, vi } from "vitest";
import { groupCopy } from "@/app/[school]/clubs/copy";

/**
 * Naming a captain and choosing a club's children, with the sign-in and
 * Supabase mocked. Who may, and that a child holds one post at a time, are
 * the database's own rules (set_student_group_post() and
 * change_student_group_children(), proven in
 * supabase/rls.integration.test.ts); here: what is sent, and how each refusal
 * is worded.
 */

const { mockStaff, mockRevalidatePath, mockRpc, mockPlace } = vi.hoisted(() => ({ mockStaff: vi.fn(), mockRevalidatePath: vi.fn(), mockRpc: vi.fn(), mockPlace: vi.fn() }));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaff }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));

import { saveGroupChildren, setStudentGroupPost } from "./clubs";

const E = groupCopy().errors;
const ROHAN = "00000000-0000-4000-8000-000000000001";
const AARAV = "00000000-0000-4000-8000-000000000002";
const CHESS = "00000000-0000-4000-8000-000000000003";

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockStaff.mockResolvedValue({ ok: true, actor: { schoolId: "school-1", supabase: { rpc: mockRpc, from: (table: string) => ({ select: () => ({ eq: (_: string, id: string) => ({ maybeSingle: () => mockPlace(table, id) }) }) }) } } });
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

describe("the children of a club or a team", () => {
  const change = [{ student: AARAV, joins: true }, { student: ROHAN, joins: false }];

  it("Sunita adds Aarav to the Chess Club and takes Rohan out, in one save", async () => {
    expect(await saveGroupChildren("sunrise", CHESS, change)).toEqual({ ok: true, changed: 2 });
    expect(mockRpc.mock.calls).toEqual([
      ["change_student_group_children", { p_school: "school-1", p_changes: [{ group: CHESS, student: AARAV, joins: true }, { group: CHESS, student: ROHAN, joins: false }] }],
    ]);
  });

  /** So many children who join the club, each a different one. */
  const children = (n: number) => Array.from({ length: n }, (_, i) => ({ student: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`, joins: true }));

  it("one save takes 500 children, as many as the database does", async () => {
    expect(await saveGroupChildren("sunrise", CHESS, children(500))).toEqual({ ok: true, changed: 500 });
    expect(mockRpc).toHaveBeenCalledTimes(1);
    expect(mockRpc.mock.calls[0]![1].p_changes).toHaveLength(500);
  });

  it("sends nothing for a save with no child, one child twice, more children than one save takes, or a name that is not one", async () => {
    const many = children(501);
    for (const bad of [[], [change[0]!, change[0]!], many, [{ student: "aarav", joins: true }], [{ student: AARAV } as never], null as never]) {
      expect(await saveGroupChildren("sunrise", CHESS, bad)).toEqual({ ok: false, error: E.tryAgain });
    }
    expect(await saveGroupChildren("sunrise", "chess", change)).toEqual({ ok: false, error: E.tryAgain });
    expect(mockStaff).not.toHaveBeenCalled();
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it("sends nothing for someone signed out", async () => {
    mockStaff.mockResolvedValue({ ok: false, refusal: "sign_in" });
    expect(await saveGroupChildren("sunrise", CHESS, change)).toEqual({ ok: false, error: E.signIn });
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it("puts the database's refusals into words: not hers to change, a closed club, a child who has left, and anything else", async () => {
    for (const [hint, code, error] of [
      ["student_group_not_yours", "42501", E.childrenNotYours],
      ["student_group_closed", "23514", E.closed],
      ["student_group_child_gone", "23514", E.childLeft],
      [undefined, "08006", E.tryAgain],
    ] as const) {
      mockRpc.mockResolvedValue({ error: { code, message: "refused", hint } });
      expect(await saveGroupChildren("sunrise", CHESS, change)).toEqual({ ok: false, error });
    }
  });
});
