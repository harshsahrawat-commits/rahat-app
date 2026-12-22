import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * The office's "Save" for a child's APAAR ID or PEN (saveChildId), with Supabase and "who is asking" mocked. Who may
 * save one, what a number looks like and that no other child holds it are set_child_id()'s answers, proven on a real
 * database in the tenant-isolation suite ("the office types a child's APAAR ID and PEN"); here: what the action sends
 * it and how its answer reaches the page.
 */

const { mockStaffForAction, mockRevalidatePath } = vi.hoisted(() => ({
  mockStaffForAction: vi.fn(),
  mockRevalidatePath: vi.fn(),
}));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));

import { saveChildId } from "./child-ids";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const GUPTA = id(2);
const AARAV = id(3);

function setup(responses: MockResponses = {}) {
  const supabase = createMockSupabase({ user: { id: "user-gupta" }, responses });
  mockStaffForAction.mockResolvedValue({ ok: true, actor: { supabase, schoolId: SCHOOL, slug: "ngps", staffId: GUPTA, role: "office", fullName: "Meena Gupta", codes: ["pupils.admit"] } });
  return supabase;
}
const sent = (supabase: ReturnType<typeof setup>) => supabase.callsFor("rpc.set_child_id").map((c) => c.args[0]);

beforeEach(() => {
  vi.clearAllMocks();
});

describe("Mrs Gupta (office) saves Aarav's APAAR ID", () => {
  it("as she typed it, spaces and all, for the database to check, and his page is drawn again", async () => {
    const supabase = setup({ "rpc.set_child_id": { data: "added", error: null } });
    expect(await saveChildId("ngps", { studentId: AARAV, kind: "apaar", value: "1234 5678 9012" })).toEqual({ ok: true, outcome: "added" });
    expect(sent(supabase)).toEqual([{ p_school: SCHOOL, p_student: AARAV, p_kind: "apaar", p_value: "1234 5678 9012" }]);
    expect(mockRevalidatePath).toHaveBeenCalledWith(`/ngps/students/${AARAV}`);
  });

  it("a correction is answered changed; the same number again is answered unchanged and draws nothing again", async () => {
    setup({ "rpc.set_child_id": { data: "changed", error: null } });
    expect(await saveChildId("ngps", { studentId: AARAV, kind: "pen", value: "12345678901" })).toEqual({ ok: true, outcome: "changed" });
    vi.clearAllMocks();
    setup({ "rpc.set_child_id": { data: "unchanged", error: null } });
    expect(await saveChildId("ngps", { studentId: AARAV, kind: "pen", value: "12345678901" })).toEqual({ ok: true, outcome: "unchanged" });
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("an empty box sent on a number typed on the wrong child is answered removed, and his page is drawn again", async () => {
    const supabase = setup({ "rpc.set_child_id": { data: "removed", error: null } });
    expect(await saveChildId("ngps", { studentId: AARAV, kind: "apaar", value: "" })).toEqual({ ok: true, outcome: "removed" });
    expect(sent(supabase)).toEqual([{ p_school: SCHOOL, p_student: AARAV, p_kind: "apaar", p_value: "" }]);
    expect(mockRevalidatePath).toHaveBeenCalledWith(`/ngps/students/${AARAV}`);
  });

  it("a number another child of the school holds comes back in words that say so", async () => {
    setup({ "rpc.set_child_id": { data: null, error: { message: "another child of the school has this number", hint: "child_id_taken" } } });
    expect(await saveChildId("ngps", { studentId: AARAV, kind: "apaar", value: "111122223333" })).toEqual({
      ok: false,
      error: "Another child of the school has this APAAR ID. Check the number.",
    });
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("a PEN that is not 11 digits comes back in words that say how long it is", async () => {
    setup({ "rpc.set_child_id": { data: null, error: { message: "an APAAR ID is 12 digits and a PEN 11", hint: "child_id_format" } } });
    expect(await saveChildId("ngps", { studentId: AARAV, kind: "pen", value: "1234" })).toEqual({ ok: false, error: "A PEN is 11 digits." });
  });

  it("a teacher who is refused is told only the office and the admin type these numbers", async () => {
    setup({ "rpc.set_child_id": { data: null, error: { message: "only the office and the admin", hint: "child_id_not_allowed" } } });
    expect(await saveChildId("ngps", { studentId: AARAV, kind: "apaar", value: "123456789012" })).toEqual({
      ok: false,
      error: "Only the office and the admin type these numbers.",
    });
  });

  it("another kind of number, a child's address that names no child, or a box of more than 40 characters never reaches the database", async () => {
    const supabase = setup();
    expect((await saveChildId("ngps", { studentId: AARAV, kind: "aadhaar" as never, value: "123456789012" })).ok).toBe(false);
    expect((await saveChildId("ngps", { studentId: "not-a-child", kind: "apaar", value: "123456789012" })).ok).toBe(false);
    expect(await saveChildId("ngps", { studentId: AARAV, kind: "apaar", value: "1".repeat(41) })).toEqual({ ok: false, error: "An APAAR ID is 12 digits." });
    expect(sent(supabase)).toEqual([]);
  });
});
