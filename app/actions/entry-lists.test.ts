import { beforeEach, describe, expect, it, vi } from "vitest";
import { defaultKind } from "@/lib/permissions/catalogue";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * The lists' actions (docs/admissions.md, step 16), with the staff check and
 * the database mocked: who may, what is checked first, what is sent, and the
 * database's refusals in words. The database's own rules are proven in the
 * tenant-isolation suite.
 */

const { mockStaffForAction, mockRevalidatePath } = vi.hoisted(() => ({
  mockStaffForAction: vi.fn(),
  mockRevalidatePath: vi.fn(),
}));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));

import { buildList, confirmTwins, publishList, separateTwins } from "./entry-lists";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const SCHEME = id(2);
const NURSERY = id(3);
const LIST = id(4);

function as(kind: "office" | "teacher" | "admin", responses: MockResponses = {}) {
  const supabase = createMockSupabase({ user: { id: "u" }, responses });
  const role = kind === "admin" ? "admin" : kind;
  mockStaffForAction.mockResolvedValue({
    ok: true,
    actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: id(9), role, codes: defaultKind(kind === "admin" ? "admin" : kind)?.codes ?? [] },
  });
  return supabase;
}
const sent = (supabase: ReturnType<typeof createMockSupabase>, fn: string) => supabase.callsFor(`rpc.${fn}`)[0]?.args[0];

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("who builds and publishes the lists", () => {
  it("whoever admits children; not the admin, who only sees, and not a teacher", async () => {
    for (const kind of ["admin", "teacher"] as const) {
      const supabase = as(kind);
      expect(await buildList("sunrise", SCHEME, NURSERY), kind).toEqual({ ok: false, error: "Only the staff who admit children build and publish the lists." });
      expect(supabase.callsFor("rpc.build_entry_list")).toHaveLength(0);
    }
    const supabase = as("office");
    expect(await buildList("sunrise", SCHEME, NURSERY)).toEqual({ ok: true });
    expect(sent(supabase, "build_entry_list")).toEqual({ p_scheme_id: SCHEME, p_class_level_id: NURSERY });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });
});

describe("what is sent", () => {
  it("publishes the draft the page showed", async () => {
    const supabase = as("office");
    expect(await publishList("sunrise", LIST, "2026-10-07 10:00:00.123456+00")).toEqual({ ok: true });
    expect(sent(supabase, "publish_entry_list")).toEqual({ p_list_id: LIST, p_seen: "2026-10-07 10:00:00.123456+00" });
  });

  it("confirms two to four applications as twins, and separates a set; refusing what can't be twins first", async () => {
    const supabase = as("office");
    expect(await confirmTwins("sunrise", [id(5), id(6)])).toEqual({ ok: true });
    expect(sent(supabase, "confirm_entry_twins")).toEqual({ p_application_ids: [id(5), id(6)] });
    expect(await separateTwins("sunrise", id(7))).toEqual({ ok: true });
    expect(sent(supabase, "separate_entry_twins")).toEqual({ p_twin_set: id(7) });
    mockStaffForAction.mockClear();
    expect((await confirmTwins("sunrise", [id(5)])).ok).toBe(false);
    expect((await confirmTwins("sunrise", [id(5), "not-an-id"])).ok).toBe(false);
    expect(mockStaffForAction).not.toHaveBeenCalled();
  });
});

describe("the database's refusals, in words", () => {
  it.each([
    ["build_entry_list", "entry_list_unchecked", "Some claims in this Class are still to check. Settle them in Checking claims, then build the list."],
    ["build_entry_list", "entry_list_twins_apart", "Twins are placed in different seats, because one's claim to a group was refused. Check their claims, or separate them."],
    ["build_entry_list", "entry_list_published", "This list is published and fixed. Reload the page."],
    ["publish_entry_list", "entry_list_forms_open", "Forms are still open. Publish the list once they have closed."],
    ["publish_entry_list", "entry_list_draw_pending", "This list needs a draw of lots before it can be published."],
    ["publish_entry_list", "entry_list_stale", "The applications or their claims changed since the list was built. Build it again, then publish."],
    ["publish_entry_list", "entry_list_changed", "The list was built again a moment ago. Reload the page to see it."],
  ])("%s: %s", async (fn, hint, words) => {
    as("office", { [`rpc.${fn}`]: { error: { code: "23514", hint } } });
    const result = fn === "build_entry_list" ? await buildList("sunrise", SCHEME, NURSERY) : await publishList("sunrise", LIST, "2026-10-07");
    expect(result).toEqual({ ok: false, error: words });
  });

  it("twins already drawn (step 19) can't be confirmed or separated", async () => {
    const words = "These children have been in a draw of lots already, so whether they are twins can't be changed now.";
    as("office", { "rpc.confirm_entry_twins": { error: { code: "23514", hint: "entry_twins_drawn" } } });
    expect(await confirmTwins("sunrise", [id(5), id(6)])).toEqual({ ok: false, error: words });
    as("office", { "rpc.separate_entry_twins": { error: { code: "23514", hint: "entry_twins_drawn" } } });
    expect(await separateTwins("sunrise", id(7))).toEqual({ ok: false, error: words });
  });

  it("an unexpected failure says to try again", async () => {
    as("office", { "rpc.build_entry_list": { error: { code: "08006" } } });
    expect(await buildList("sunrise", SCHEME, NURSERY)).toEqual({ ok: false, error: "Couldn't save. Try again in a moment." });
  });
});
