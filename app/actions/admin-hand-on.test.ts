import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * "Hand on" with Supabase, the admin client, the emails and the memory copy
 * mocked. Who may hand which account on, and what is erased, is the
 * database's (the RLS suite's "the admin account handed on", checks 1 to 10);
 * here: the checks that come first, that nothing changes before the database
 * says yes, that the sign-in then moves with every session ended before and
 * after, what each refusal says, that a half-finished hand-over asks to be
 * pressed again, and who is told.
 */

const { mockStaffForAction, mockRevalidatePath, mockSend, mockAdmin, mockAfter, mockCopy } = vi.hoisted(() => ({
  mockStaffForAction: vi.fn(),
  mockRevalidatePath: vi.fn(),
  mockSend: vi.fn(),
  mockAdmin: { rpc: vi.fn(), auth: { admin: { updateUserById: vi.fn() } } },
  mockAfter: vi.fn(),
  mockCopy: { removeNamespace: vi.fn() },
}));
let adminUnavailable = false;
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));
vi.mock("next/server", () => ({ after: mockAfter }));
vi.mock("@/lib/email/admin-hand-on", () => ({ sendAdminHandOn: mockSend }));
vi.mock("@/lib/memory/operations", () => ({ memoryCopy: () => mockCopy }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => {
    if (adminUnavailable) throw new Error("no service key");
    return mockAdmin;
  },
}));

import { handOnAdminAccount } from "./admin-hand-on";

const SCHOOL = "school-1";
const ANITAS_ACCOUNT = "00000000-0000-4000-8000-0000000000a1";
const ANITAS_SIGN_IN = "user-anita";
const KAVITA = { name: "  Kavita   Rao ", email: " Kavita.Rao@Example.test " };
const HANDED = { user_id: ANITAS_SIGN_IN, previous_name: "Anita Desai", previous_email: "anita@example.test", copies: [] };

function setup(responses: MockResponses = {}) {
  const supabase = createMockSupabase({
    user: { id: "user-kapoor" },
    responses: {
      "schools.select": { data: { name: "Sunrise Public School" } },
      "rpc.hand_on_admin_account": { data: HANDED },
      ...responses,
    },
  });
  mockStaffForAction.mockResolvedValue({
    ok: true,
    actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: "staff-kapoor", userId: "user-kapoor", role: "principal", fullName: "Meera Kapoor", codes: [] },
  });
  return supabase;
}

beforeEach(() => {
  vi.clearAllMocks();
  adminUnavailable = false;
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockAdmin.rpc.mockResolvedValue({ data: 2, error: null });
  mockAdmin.auth.admin.updateUserById.mockResolvedValue({ data: { user: {} }, error: null });
  mockSend.mockResolvedValue({ before: { ok: true }, next: { ok: true } });
  mockCopy.removeNamespace.mockResolvedValue(true);
});

describe("handOnAdminAccount", () => {
  it("Mrs Kapoor hands Anita's admin account to Kavita: the database is asked first, then the sign-in moves to Kavita's address with every session ended before and after, and both addresses are told", async () => {
    const supabase = setup();
    const result = await handOnAdminAccount("sunrise", ANITAS_ACCOUNT, KAVITA);
    expect(result).toEqual({ ok: true, name: "Kavita Rao", email: "kavita.rao@example.test", told: { before: true, next: true } });

    expect(supabase.callsFor("rpc.hand_on_admin_account")[0]!.args[0]).toEqual({
      p_school: SCHOOL,
      p_staff: ANITAS_ACCOUNT,
      p_name: "Kavita Rao",
      p_email: "kavita.rao@example.test",
    });
    // Sessions end, the address changes at once (no confirmation email), and sessions end again.
    expect(mockAdmin.rpc.mock.calls).toEqual([
      ["auth_end_sessions", { target: ANITAS_SIGN_IN }],
      ["auth_end_sessions", { target: ANITAS_SIGN_IN }],
    ]);
    expect(mockAdmin.auth.admin.updateUserById).toHaveBeenCalledWith(ANITAS_SIGN_IN, { email: "kavita.rao@example.test", email_confirm: true });
    const order = [
      mockAdmin.rpc.mock.invocationCallOrder[0]!,
      mockAdmin.auth.admin.updateUserById.mock.invocationCallOrder[0]!,
      mockAdmin.rpc.mock.invocationCallOrder[1]!,
    ];
    expect(order).toEqual([...order].sort((a, b) => a - b));

    expect(mockSend).toHaveBeenCalledWith({
      school: "Sunrise Public School",
      by: "Meera Kapoor",
      previousName: "Anita Desai",
      previousEmail: "anita@example.test",
      nextName: "Kavita Rao",
      nextEmail: "kavita.rao@example.test",
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("removes the copies of Anita's diary from Supermemory after answering, as for someone who leaves", async () => {
    setup();
    await handOnAdminAccount("sunrise", ANITAS_ACCOUNT, KAVITA);
    expect(mockAfter).toHaveBeenCalledTimes(1);
    await mockAfter.mock.calls[0]![0]();
    expect(mockCopy.removeNamespace).toHaveBeenCalledWith(`school-${SCHOOL}-staff-${ANITAS_SIGN_IN}`);
  });

  it("refuses a missing name, a name over 80 characters, an address that is not one, or a page that is not a person's, before asking anyone", async () => {
    setup();
    expect(await handOnAdminAccount("sunrise", ANITAS_ACCOUNT, { name: " ", email: "kavita@example.test" })).toEqual({
      ok: false,
      error: "Type the next person's name.",
      field: "name",
    });
    expect(await handOnAdminAccount("sunrise", ANITAS_ACCOUNT, { name: "K".repeat(81), email: "kavita@example.test" })).toEqual({
      ok: false,
      error: "A name can be at most 80 characters.",
      field: "name",
    });
    expect(await handOnAdminAccount("sunrise", ANITAS_ACCOUNT, { name: "Kavita Rao", email: "kavita.example.test" })).toEqual({
      ok: false,
      error: "That doesn't look like an email address.",
      field: "email",
    });
    expect(await handOnAdminAccount("sunrise", "not-an-id", KAVITA)).toEqual({ ok: false, error: "This is no longer an admin account in use. Reload the page." });
    expect(mockStaffForAction).not.toHaveBeenCalled();
    expect(mockAdmin.rpc).not.toHaveBeenCalled();
  });

  it("puts each of the database's refusals into words and moves no sign-in", async () => {
    const cases: [string, object][] = [
      ["admin_hand_on_who", { ok: false, error: "Only the principal or another admin can hand on this account." }],
      ["admin_hand_on_account", { ok: false, error: "This is no longer an admin account in use. Reload the page." }],
      ["admin_hand_on_own", { ok: false, error: "You look after this account, so the principal or another admin hands it on." }],
      [
        "admin_hand_on_shared",
        {
          ok: false,
          error: "This account's sign-in also opens another account in Rahat, so it cannot be handed on here. Write to the Rahat team and they will help.",
        },
      ],
      ["admin_hand_on_same", { ok: false, error: "The account already signs in with this address. Type the next person's own address.", field: "email" }],
      ["admin_hand_on_taken", { ok: false, error: "This address already signs in to Rahat. Type an address of theirs that signs in to nothing else.", field: "email" }],
    ];
    for (const [hint, words] of cases) {
      setup({ "rpc.hand_on_admin_account": { error: { code: "42501", hint, message: "refused" } } });
      expect(await handOnAdminAccount("sunrise", ANITAS_ACCOUNT, KAVITA), hint).toEqual(words);
    }
    expect(mockAdmin.rpc).not.toHaveBeenCalled();
    expect(mockAdmin.auth.admin.updateUserById).not.toHaveBeenCalled();
    expect(mockSend).not.toHaveBeenCalled();
  });

  it("says try again, and moves nothing, when the database cannot be reached or a copy of Rahat cannot change sign-ins", async () => {
    setup({ "rpc.hand_on_admin_account": { error: { code: "08006", message: "connection lost" } } });
    expect(await handOnAdminAccount("sunrise", ANITAS_ACCOUNT, KAVITA)).toEqual({ ok: false, error: "Couldn't hand the account on. Try again in a moment." });
    adminUnavailable = true;
    const supabase = setup();
    expect(await handOnAdminAccount("sunrise", ANITAS_ACCOUNT, KAVITA)).toEqual({ ok: false, error: "Rahat can't change sign-ins just now. Try again in a moment." });
    expect(supabase.callsFor("rpc.hand_on_admin_account")).toEqual([]);
    expect(mockAdmin.auth.admin.updateUserById).not.toHaveBeenCalled();
  });

  it("someone not signed in, or not at this school, is refused before anything is asked", async () => {
    mockStaffForAction.mockResolvedValue({ ok: false, refusal: "not_staff" });
    expect(await handOnAdminAccount("sunrise", ANITAS_ACCOUNT, KAVITA)).toEqual({ ok: false, error: "Only the principal or another admin can hand on this account." });
    expect(mockAdmin.rpc).not.toHaveBeenCalled();
  });

  it("when the sign-in could not move after the records changed, asks to press Hand on again, and tells nobody yet", async () => {
    setup();
    mockAdmin.auth.admin.updateUserById.mockResolvedValue({ data: { user: null }, error: { code: "unexpected_failure", message: "boom" } });
    expect(await handOnAdminAccount("sunrise", ANITAS_ACCOUNT, KAVITA)).toEqual({
      ok: false,
      error: "The account now carries Kavita Rao's name, but its sign-in has not moved yet. Press Hand on again to finish.",
    });
    // Sessions ending first failed: the same words, and the address is not touched.
    vi.clearAllMocks();
    setup();
    mockAdmin.rpc.mockResolvedValue({ data: null, error: { message: "boom" } });
    expect(await handOnAdminAccount("sunrise", ANITAS_ACCOUNT, KAVITA)).toMatchObject({ ok: false, error: expect.stringMatching(/Press Hand on again/) });
    expect(mockAdmin.auth.admin.updateUserById).not.toHaveBeenCalled();
    expect(mockSend).not.toHaveBeenCalled();
  });

  it("an address another sign-in took after the database checked it is refused under Email, saying the account carries Kavita's name but its sign-in has not moved", async () => {
    setup();
    mockAdmin.auth.admin.updateUserById.mockResolvedValue({ data: { user: null }, error: { code: "email_exists", message: "already registered" } });
    expect(await handOnAdminAccount("sunrise", ANITAS_ACCOUNT, KAVITA)).toEqual({
      ok: false,
      error:
        "The account now carries Kavita Rao's name, but this address already signs in to Rahat, so its sign-in has not moved. Type another address of theirs and press Hand on again.",
      field: "email",
    });
  });

  it("says which address could not be emailed, and still hands the account on", async () => {
    setup();
    mockSend.mockResolvedValue({ before: { ok: false, skipped: false, error: "bounced" }, next: { ok: true } });
    expect(await handOnAdminAccount("sunrise", ANITAS_ACCOUNT, KAVITA)).toMatchObject({ ok: true, told: { before: false, next: true } });
    // An account with no address before had nobody to tell.
    setup({ "rpc.hand_on_admin_account": { data: { ...HANDED, previous_email: null } } });
    mockSend.mockResolvedValue({ before: null, next: { ok: false, skipped: true } });
    expect(await handOnAdminAccount("sunrise", ANITAS_ACCOUNT, KAVITA)).toMatchObject({ ok: true, told: { before: true, next: false } });
  });
});
