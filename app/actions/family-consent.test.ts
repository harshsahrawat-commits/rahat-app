import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * Whom families ask about their child's data, as the admin saves it. The admin
 * gate and the ledger are stand-ins; the database's own rules are in the RLS
 * suite. Here: the checks before anything is written, what is sent, and how
 * each refusal reads.
 */

const { mockGateAdmin, mockRevalidatePath, mockRecordEvent } = vi.hoisted(() => ({
  mockGateAdmin: vi.fn(),
  mockRevalidatePath: vi.fn(),
  mockRecordEvent: vi.fn(),
}));
vi.mock("@/app/[school]/admin/action-gate", () => ({ gateAdmin: mockGateAdmin }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));
vi.mock("@/lib/events", () => ({ recordEvent: mockRecordEvent }));

import { saveFamilyContact } from "./family-consent";

const GUPTA = "staff-gupta";
const RPC = "rpc.set_family_consent_contact";

function setup(responses: MockResponses = {}) {
  const supabase = createMockSupabase({ user: { id: "admin-user" }, responses });
  mockGateAdmin.mockResolvedValue({ ok: true, actor: { supabase, schoolId: "school-1", slug: "sunrise", staffId: "staff-admin" } });
  return supabase;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("The admin chooses whom families ask about their child's data", () => {
  it("Mrs Rao (admin) names Mrs Gupta with a phone alone: it is saved without the spaces around it, and the ledger holds no phone", async () => {
    const supabase = setup({ [RPC]: { data: null, error: null } });
    expect(await saveFamilyContact("sunrise", { staffId: GUPTA, phone: " 0141 2701234 ", email: " " })).toEqual({ ok: true });
    expect(supabase.callsFor(RPC).map((c) => c.args[0])).toEqual([{ p_school: "school-1", p_staff: GUPTA, p_phone: "0141 2701234", p_email: null }]);
    expect(mockRecordEvent).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(mockRecordEvent.mock.calls[0][1])).not.toContain("2701234");
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("nobody chosen, no way to reach them, or a phone or email that is not one: said beside its box, and nothing is sent", async () => {
    const supabase = setup();
    const said = async (input: { staffId: string; phone: string; email: string }) => {
      const r = await saveFamilyContact("sunrise", input);
      return r.ok ? "saved" : [r.field, r.error];
    };
    expect(await said({ staffId: "", phone: "0141 2701234", email: "" })).toEqual(["staff", "Choose a person."]);
    expect(await said({ staffId: GUPTA, phone: "", email: "" })).toEqual(["phone", "Give a phone or an email families can use."]);
    expect(await said({ staffId: GUPTA, phone: "the office", email: "" })).toEqual(["phone", "Check the phone: 6 to 20 digits, spaces and hyphens, such as 98765 43210."]);
    expect(await said({ staffId: GUPTA, phone: "", email: "office@school" })).toEqual(["email", "Check the email. It reads like office@school.in."]);
    expect(supabase.calls).toEqual([]);
    expect(mockGateAdmin).not.toHaveBeenCalled();
  });

  it("someone who left while the page was open is refused beside the person's box; anything else asks to try again; a teacher is told only the admin can", async () => {
    const input = { staffId: GUPTA, phone: "0141 2701234", email: "" };
    setup({ [RPC]: { error: { code: "22023", hint: "staff" } } });
    expect(await saveFamilyContact("sunrise", input)).toEqual({ ok: false, field: "staff", error: "Choose someone who works at the school today." });
    setup({ [RPC]: { error: { code: "42501", hint: "not_admin" } } });
    expect(await saveFamilyContact("sunrise", input)).toEqual({ ok: false, error: "Only your school's admin can change this." });
    setup({ [RPC]: { error: { code: "57014" } } });
    expect(await saveFamilyContact("sunrise", input)).toEqual({ ok: false, error: "Couldn't save. Try again in a moment." });
    mockGateAdmin.mockResolvedValue({ ok: false, error: "Only your school's admin can change this." });
    expect(await saveFamilyContact("sunrise", input)).toEqual({ ok: false, error: "Only your school's admin can change this." });
    expect(mockRecordEvent).not.toHaveBeenCalled();
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });
});
