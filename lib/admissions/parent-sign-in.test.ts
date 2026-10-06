import { beforeEach, describe, expect, it, vi } from "vitest";
import { defaultKind } from "@/lib/permissions/catalogue";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * Giving an accepted application's parent their sign-in, with Supabase, the
 * account lookup, the email and the ledger mocked. The database's own rules
 * (only whoever admits children puts a sign-in on a guardian; never a school
 * admin's) are proven in the tenant-isolation suite.
 */

const { mockCreateAdminClient, mockResolveAccount, mockSendWelcome, mockRecordEvent, mockDeleteUser, mockGetUserById } = vi.hoisted(() => ({
  mockCreateAdminClient: vi.fn(),
  mockResolveAccount: vi.fn(),
  mockSendWelcome: vi.fn(),
  mockRecordEvent: vi.fn(),
  mockDeleteUser: vi.fn(),
  mockGetUserById: vi.fn(),
}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: mockCreateAdminClient }));
vi.mock("@/lib/auth/resolve-account", () => ({ resolveAccount: mockResolveAccount }));
vi.mock("@/lib/email/parent-welcome", () => ({ sendParentWelcome: mockSendWelcome }));
vi.mock("@/lib/events", () => ({ recordEvent: mockRecordEvent }));

import { giveParentSignIn } from "./parent-sign-in";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const APP = id(2);
const CHILD = id(3);
const GUARDIAN = id(4);
const USER = id(5);
const EMAIL = "pooja@example.test";

const world = (over: MockResponses = {}): MockResponses => ({
  "admission_applications.select": {
    data: { id: APP, status: "accepted", student_id: CHILD, first_name: "Anika", last_name: "Test", class_level_id: id(6), session_id: id(7) },
  },
  "admission_application_people.select": { data: { id: id(8), full_name: "Pooja Parent Test", email: EMAIL, guardian_id: GUARDIAN } },
  "schools.select": { data: { name: "Sunrise School" } },
  "guardians.select": { data: { id: GUARDIAN, user_id: null } },
  "students.select": { data: { full_name: "Anika Test" } },
  "class_levels.select": { data: { name: "Class VIII" } },
  "academic_sessions.select": { data: { name: "2026-27" } },
  "guardians.update": { data: [{ id: GUARDIAN }] },
  ...over,
});

function actorWith(responses: MockResponses) {
  const supabase = createMockSupabase({ user: { id: "user-1" }, responses });
  const actor = { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: id(9), role: "office", fullName: "Omkar", codes: defaultKind("office")?.codes ?? [] };
  return { supabase, actor: actor as never };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockDeleteUser.mockResolvedValue({ error: null });
  mockGetUserById.mockResolvedValue({ data: { user: { id: USER, email: EMAIL } }, error: null });
  mockCreateAdminClient.mockReturnValue({ auth: { admin: { deleteUser: mockDeleteUser, getUserById: mockGetUserById } } });
  mockResolveAccount.mockResolvedValue({ kind: "created", userId: USER });
  mockSendWelcome.mockResolvedValue({ ok: true });
});

describe("giving the parent their sign-in", () => {
  it("makes a new sign-in for the email the family chose, puts it on their family record, and welcomes them", async () => {
    const { supabase, actor } = actorWith(world());
    expect(await giveParentSignIn(actor, APP)).toEqual({ ok: true, kind: "created", email: EMAIL, emailed: true });
    expect(mockResolveAccount).toHaveBeenCalledWith(expect.anything(), EMAIL);
    const chain = supabase.callsFor("guardians");
    const update = chain.findIndex((c) => c.method === "update");
    expect(chain[update]?.args[0]).toEqual({ user_id: USER });
    expect(chain.slice(update)).toContainEqual(expect.objectContaining({ method: "is", args: ["user_id", null] }));
    expect(chain.slice(update)).toContainEqual(expect.objectContaining({ method: "eq", args: ["school_id", SCHOOL] }));
    expect(mockSendWelcome).toHaveBeenCalledWith({
      kind: "new",
      to: EMAIL,
      parentName: "Pooja Parent Test",
      childName: "Anika Test",
      school: "Sunrise School",
      className: "Class VIII",
      sessionName: "2026-27",
    });
    const event = mockRecordEvent.mock.calls[0]![1];
    expect(event).toMatchObject({ entityType: "guardian", entityId: GUARDIAN, action: "guardian.sign_in_given" });
    expect(event.payload).toEqual({ application_id: APP, student_id: CHILD, account: "created", emailed: true });
    expect(JSON.stringify(event.payload)).not.toContain(EMAIL);
  });

  it("keeps a sign-in the email already has, and tells the parent the child joined it", async () => {
    mockResolveAccount.mockResolvedValue({ kind: "existing", userId: USER });
    const { actor } = actorWith(world());
    expect(await giveParentSignIn(actor, APP)).toEqual({ ok: true, kind: "existing", email: EMAIL, emailed: true });
    expect(mockSendWelcome).toHaveBeenCalledWith(expect.objectContaining({ kind: "existing" }));
  });

  it("adds the child to the sign-in a brother's or sister's parent already has, making and changing nothing", async () => {
    const { supabase, actor } = actorWith(world({ "guardians.select": { data: { id: GUARDIAN, user_id: USER } } }));
    expect(await giveParentSignIn(actor, APP)).toEqual({ ok: true, kind: "existing", email: EMAIL, emailed: true });
    expect(mockResolveAccount).not.toHaveBeenCalled();
    expect(supabase.callsFor("guardians").some((c) => c.method === "update")).toBe(false);
    expect(mockSendWelcome).toHaveBeenCalledWith(expect.objectContaining({ kind: "existing", to: EMAIL }));
    expect(mockRecordEvent.mock.calls[0]![1].payload).toMatchObject({ account: "already" });
  });

  it("welcomes that parent at the address they sign in with, when the office linked them by their mobile and the form has another email", async () => {
    mockGetUserById.mockResolvedValue({ data: { user: { id: USER, email: "pooja.sharma@example.test" } }, error: null });
    const { actor } = actorWith(world({ "guardians.select": { data: { id: GUARDIAN, user_id: USER } } }));
    expect(await giveParentSignIn(actor, APP)).toEqual({ ok: true, kind: "existing", email: "pooja.sharma@example.test", emailed: true });
    expect(mockGetUserById).toHaveBeenCalledWith(USER);
    expect(mockSendWelcome).toHaveBeenCalledWith(expect.objectContaining({ kind: "existing", to: "pooja.sharma@example.test" }));
  });

  it("falls back to the form's email when the sign-in's own address can't be read", async () => {
    const cases = [
      () => mockGetUserById.mockResolvedValue({ data: { user: null }, error: { message: "unavailable" } }),
      () =>
        mockCreateAdminClient.mockImplementation(() => {
          throw new Error("SUPABASE_SECRET_KEY is not set.");
        }),
    ];
    for (const fail of cases) {
      fail();
      const { actor } = actorWith(world({ "guardians.select": { data: { id: GUARDIAN, user_id: USER } } }));
      expect(await giveParentSignIn(actor, APP)).toEqual({ ok: true, kind: "existing", email: EMAIL, emailed: true });
    }
  });

  it("says when the welcome email couldn't be sent, with the sign-in given", async () => {
    mockSendWelcome.mockResolvedValue({ ok: false, skipped: true });
    const { actor } = actorWith(world());
    expect(await giveParentSignIn(actor, APP)).toEqual({ ok: true, kind: "created", email: EMAIL, emailed: false });
  });

  it("gives nothing before the application is accepted", async () => {
    const { actor } = actorWith(
      world({
        "admission_applications.select": {
          data: { id: APP, status: "under_review", student_id: null, first_name: "Anika", last_name: "Test", class_level_id: id(6), session_id: id(7) },
        },
      }),
    );
    expect(await giveParentSignIn(actor, APP)).toEqual({ ok: false, error: "A parent's sign-in is given once the application is accepted." });
    expect(mockResolveAccount).not.toHaveBeenCalled();
  });

  it("undoes a sign-in it just made when it can't be put on the record, and says why", async () => {
    const cases: [MockResponses["guardians.update"], string][] = [
      [{ error: { code: "23514", hint: "parent_is_admin" } }, "That email is a school admin's sign-in"],
      [{ error: { code: "23505" } }, "That email already signs in for another parent at your school"],
      [{ data: [] }, "Couldn't reach Rahat just now"],
    ];
    for (const [update, said] of cases) {
      mockDeleteUser.mockClear();
      const { actor } = actorWith(world({ "guardians.update": update }));
      const outcome = await giveParentSignIn(actor, APP);
      expect(outcome.ok).toBe(false);
      expect(outcome.ok ? "" : outcome.error).toContain(said);
      expect(mockDeleteUser).toHaveBeenCalledWith(USER);
    }
    expect(mockSendWelcome).not.toHaveBeenCalled();
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });

  it("never removes a sign-in the parent already had", async () => {
    mockResolveAccount.mockResolvedValue({ kind: "existing", userId: USER });
    const { actor } = actorWith(world({ "guardians.update": { error: { code: "23505" } } }));
    expect((await giveParentSignIn(actor, APP)).ok).toBe(false);
    expect(mockDeleteUser).not.toHaveBeenCalled();
  });

  it("passes on a lookup that couldn't answer, and says plainly when sign-ins can't be given", async () => {
    mockResolveAccount.mockResolvedValue({ kind: "failed", error: "Couldn't check that email address. Try again in a moment." });
    const first = actorWith(world());
    expect(await giveParentSignIn(first.actor, APP)).toEqual({ ok: false, error: "Couldn't check that email address. Try again in a moment." });
    expect(first.supabase.callsFor("guardians").some((c) => c.method === "update")).toBe(false);
    mockCreateAdminClient.mockImplementation(() => {
      throw new Error("SUPABASE_SECRET_KEY is not set.");
    });
    const second = actorWith(world());
    expect(await giveParentSignIn(second.actor, APP)).toEqual({ ok: false, error: "Sign-ins can't be given just now. Try again later." });
  });
});
