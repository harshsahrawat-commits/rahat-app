import { describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import type { createClient } from "@/lib/supabase/server";
import { signedInAs } from "@/lib/school/signed-in-as";
import { isParent } from "./is-parent";

type Server = Awaited<ReturnType<typeof createClient>>;
const KABIR = { student_id: "kabir" };
const signedIn = (responses: MockResponses) => createMockSupabase({ user: { id: "singh" }, responses }) as unknown as Server;

describe("whether the signed-in person is a parent, for the staff menu's way to the parent side", () => {
  it("Mr Singh (teacher), whose son Kabir's family pages are open to him, is a parent", async () => {
    expect(await isParent(signedIn({ "rpc.parent_children_display": { data: [KABIR] }, "rpc.parent_consents": { data: [KABIR] } }))).toBe(true);
  });

  it("Mr Singh pressed Don't agree, or has not answered yet, so Kabir's family pages are closed to him: he is still a parent, and the menu still takes him to the page where he can answer", async () => {
    expect(await isParent(signedIn({ "rpc.parent_children_display": { data: [] }, "rpc.parent_consents": { data: [KABIR] } }))).toBe(true);
  });

  it("While no consent words are in force only the open children count, as before", async () => {
    expect(await isParent(signedIn({ "rpc.parent_children_display": { data: [KABIR] }, "rpc.parent_consents": { data: [] } }))).toBe(true);
    expect(await isParent(signedIn({ "rpc.parent_children_display": { data: [] }, "rpc.parent_consents": { data: [] } }))).toBe(false);
  });

  it("One of the two reads failing leaves the other's answer; both failing says no, and the menu is only plainer", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const down = { error: { message: "down" } };
    expect(await isParent(signedIn({ "rpc.parent_children_display": down, "rpc.parent_consents": { data: [KABIR] } }))).toBe(true);
    expect(await isParent(signedIn({ "rpc.parent_children_display": { data: [KABIR] }, "rpc.parent_consents": down }))).toBe(true);
    expect(await isParent(signedIn({ "rpc.parent_children_display": down, "rpc.parent_consents": down }))).toBe(false);
    log.mockRestore();
  });

  it("Sunita (parent), whose only child's pages are closed, opens a staff page: the refusal names her as a parent", async () => {
    const supabase = signedIn({ "staff.select": { data: [] }, "rpc.parent_children_display": { data: [] }, "rpc.parent_consents": { data: [KABIR] } });
    expect(await signedInAs(supabase, "sunita")).toEqual({ as: "parent" });
  });
});
