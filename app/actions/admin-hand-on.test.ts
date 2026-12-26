import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * "Hand on" with Supabase, the admin client, the emails and the memory copy
 * mocked. Who may hand which account on, and what is erased, is the
 * database's, and so is moving the sign-in and ending its sessions, in the
 * same transaction (the RLS suite's "the admin account handed on", checks 1
 * to 24); here: the checks that come first, that nothing is asked of the
 * admin client before the database says yes, what each refusal says, who is
 * told and under which key, that only a note that went is written down, and
 * that the diary's copies go after answering.
 */

const { mockStaffForAction, mockRevalidatePath, mockTo, mockFrom, mockAdmin, mockAfter, mockCopy } = vi.hoisted(() => ({
  mockStaffForAction: vi.fn(),
  mockRevalidatePath: vi.fn(),
  mockTo: vi.fn(),
  mockFrom: vi.fn(),
  mockAdmin: { rpc: vi.fn() },
  mockAfter: vi.fn(),
  mockCopy: { remove: vi.fn() },
}));
let adminUnavailable = false;
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));
vi.mock("next/server", () => ({ after: mockAfter }));
vi.mock("@/lib/email/admin-hand-on", () => ({ sendHandedOnTo: mockTo, sendHandedOnFrom: mockFrom }));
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
const NOTE = { school: "Sunrise Public School", by: "Meera Kapoor", previousName: "Anita Desai", nextName: "Kavita Rao", nextEmail: "kavita.rao@example.test" };
const KAVITA = { name: "  Kavita   Rao ", email: " Kavita.Rao@Example.test " };
const HANDED = {
  hand_over: 41,
  user_id: ANITAS_SIGN_IN,
  previous_name: "Anita Desai",
  previous_email: "anita@example.test",
  next_name: "Kavita Rao",
  copies: ["doc-a1", "doc-a2"],
};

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
  mockAdmin.rpc.mockResolvedValue({ data: null, error: null });
  mockTo.mockResolvedValue({ ok: true });
  mockFrom.mockResolvedValue({ ok: true });
  mockCopy.remove.mockResolvedValue(true);
});

describe("handOnAdminAccount", () => {
  it("Mrs Kapoor hands Anita's admin account to Kavita: the database is asked once, and then both addresses are told, each note under its own key, and each written down once it went", async () => {
    const supabase = setup();
    const result = await handOnAdminAccount("sunrise", ANITAS_ACCOUNT, KAVITA);
    expect(result).toEqual({ ok: true, name: "Kavita Rao", email: "kavita.rao@example.test", told: { before: true, next: true } });

    expect(supabase.callsFor("rpc.hand_on_admin_account")).toHaveLength(1);
    expect(supabase.callsFor("rpc.hand_on_admin_account")[0]!.args[0]).toEqual({
      p_school: SCHOOL,
      p_staff: ANITAS_ACCOUNT,
      p_name: "Kavita Rao",
      p_email: "kavita.rao@example.test",
    });
    expect(mockTo).toHaveBeenCalledWith(NOTE, `rahat-admin-hand-on-${SCHOOL}-41-next`);
    expect(mockFrom).toHaveBeenCalledWith({ ...NOTE, previousEmail: "anita@example.test" }, `rahat-admin-hand-on-${SCHOOL}-41-before`);
    // The sign-in moved inside the database's answer: the server settles a sign-in finished in that same second
    // (part 45's third review of #1571), then only writes down the notes that went, each after it went.
    expect(mockAdmin.rpc.mock.calls).toEqual([
      ["admin_hand_on_settle", { p_hand_over: 41 }],
      ["admin_hand_on_finished", { p_hand_over: 41, p_step: "told_next" }],
      ["admin_hand_on_finished", { p_hand_over: 41, p_step: "told_before" }],
    ]);
    expect(mockTo.mock.invocationCallOrder[0]!).toBeLessThan(mockAdmin.rpc.mock.invocationCallOrder[1]!);
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("ends a sign-in Anita finished in the same second as Hand on: straight after the database answers, before any note goes, Rahat's server asks the database to settle the account, says so in the log when one was ended, and still tells both addresses when the settle fails (part 45's third review of #1571)", async () => {
    setup();
    mockAdmin.rpc.mockImplementation(async (fn: string) => (fn === "admin_hand_on_settle" ? { data: true, error: null } : { data: null, error: null }));
    expect(await handOnAdminAccount("sunrise", ANITAS_ACCOUNT, KAVITA)).toMatchObject({ ok: true, told: { before: true, next: true } });
    expect(mockAdmin.rpc.mock.calls[0]).toEqual(["admin_hand_on_settle", { p_hand_over: 41 }]);
    expect(mockAdmin.rpc.mock.invocationCallOrder[0]!).toBeLessThan(mockTo.mock.invocationCallOrder[0]!);
    expect(mockAdmin.rpc.mock.invocationCallOrder[0]!).toBeLessThan(mockFrom.mock.invocationCallOrder[0]!);
    expect(console.error).toHaveBeenCalledWith("[admin-hand-on] hand-over 41: a sign-in finished in the same second was ended");

    vi.clearAllMocks();
    setup();
    mockAdmin.rpc.mockImplementation(async (fn: string) =>
      fn === "admin_hand_on_settle" ? { data: null, error: { code: "08006", message: "connection lost" } } : { data: null, error: null },
    );
    expect(await handOnAdminAccount("sunrise", ANITAS_ACCOUNT, KAVITA)).toMatchObject({ ok: true, told: { before: true, next: true } });
    expect(console.error).toHaveBeenCalledWith("[admin-hand-on] admin_hand_on_settle failed:", { code: "08006", message: "connection lost" });
    expect(mockTo).toHaveBeenCalledTimes(1);
    expect(mockFrom).toHaveBeenCalledTimes(1);
  });

  it("removes the copies of Anita's diary from Supermemory by their ids after answering, never the whole space Kavita's own diary now shares, and leaves the step for Rahat's clock to write after it removes them again", async () => {
    setup();
    await handOnAdminAccount("sunrise", ANITAS_ACCOUNT, KAVITA);
    expect(mockAfter).toHaveBeenCalledTimes(1);
    mockAdmin.rpc.mockClear();
    await mockAfter.mock.calls[0]![0]();
    expect(mockCopy.remove).toHaveBeenCalledWith(`school-${SCHOOL}-staff-${ANITAS_SIGN_IN}`, ["doc-a1", "doc-a2"]);
    expect(mockAdmin.rpc).not.toHaveBeenCalled();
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

  it("puts each of the database's refusals into words, and tells nobody and writes nothing", async () => {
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
    expect(mockTo).not.toHaveBeenCalled();
    expect(mockFrom).not.toHaveBeenCalled();
    expect(mockAfter).not.toHaveBeenCalled();
  });

  it("says try again, and tells nobody, when the database cannot be reached, which changes nothing, or when a copy of Rahat cannot write the steps, before the database is asked", async () => {
    setup({ "rpc.hand_on_admin_account": { error: { code: "08006", message: "connection lost" } } });
    expect(await handOnAdminAccount("sunrise", ANITAS_ACCOUNT, KAVITA)).toEqual({ ok: false, error: "Couldn't hand the account on. Try again in a moment." });
    expect(mockTo).not.toHaveBeenCalled();
    adminUnavailable = true;
    const supabase = setup();
    expect(await handOnAdminAccount("sunrise", ANITAS_ACCOUNT, KAVITA)).toEqual({ ok: false, error: "Rahat can't change sign-ins just now. Try again in a moment." });
    expect(supabase.callsFor("rpc.hand_on_admin_account")).toEqual([]);
    expect(mockTo).not.toHaveBeenCalled();
  });

  it("someone not signed in, or not at this school, is refused before anything is asked", async () => {
    mockStaffForAction.mockResolvedValue({ ok: false, refusal: "not_staff" });
    expect(await handOnAdminAccount("sunrise", ANITAS_ACCOUNT, KAVITA)).toEqual({ ok: false, error: "Only the principal or another admin can hand on this account." });
    expect(mockAdmin.rpc).not.toHaveBeenCalled();
  });

  it("says which address could not be emailed, still hands the account on, and writes down only the note that went, so Rahat's clock tries the other again (part 45's second review of #1571)", async () => {
    setup();
    mockFrom.mockResolvedValue({ ok: false, skipped: false, error: "bounced" });
    expect(await handOnAdminAccount("sunrise", ANITAS_ACCOUNT, KAVITA)).toMatchObject({ ok: true, told: { before: false, next: true } });
    expect(mockAdmin.rpc.mock.calls).toEqual([
      ["admin_hand_on_settle", { p_hand_over: 41 }],
      ["admin_hand_on_finished", { p_hand_over: 41, p_step: "told_next" }],
    ]);
    // An account with no address before had nobody to tell; a copy of Rahat that sends no email told nobody.
    vi.clearAllMocks();
    setup({ "rpc.hand_on_admin_account": { data: { ...HANDED, previous_email: null } } });
    mockAdmin.rpc.mockResolvedValue({ data: null, error: null });
    mockTo.mockResolvedValue({ ok: false, skipped: true });
    expect(await handOnAdminAccount("sunrise", ANITAS_ACCOUNT, KAVITA)).toMatchObject({ ok: true, told: { before: true, next: false } });
    expect(mockFrom).not.toHaveBeenCalled();
    expect(mockAdmin.rpc.mock.calls).toEqual([["admin_hand_on_settle", { p_hand_over: 41 }]]);
  });

  it("a note that went but whose step could not be written still answers done; Rahat's clock sends it again under the same key, which Resend sends only once", async () => {
    setup();
    mockAdmin.rpc.mockResolvedValue({ data: null, error: { code: "08006", message: "connection lost" } });
    expect(await handOnAdminAccount("sunrise", ANITAS_ACCOUNT, KAVITA)).toMatchObject({ ok: true, told: { before: true, next: true } });
    expect(mockTo).toHaveBeenCalledWith(NOTE, `rahat-admin-hand-on-${SCHOOL}-41-next`);
  });
});
