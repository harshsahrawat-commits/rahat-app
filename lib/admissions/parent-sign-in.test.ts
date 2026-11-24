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

import { giveParentSignIn, resendParentWelcome, setParentSignIn } from "./parent-sign-in";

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
    // The record's email becomes the one the sign-in is for (the same here).
    expect(chain[update]?.args[0]).toEqual({ user_id: USER, email: EMAIL });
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
      [{ error: { code: "23514", hint: "rahat_team_account" } }, "That email cannot be a parent's sign-in"],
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

describe("changing a child's parent sign-in from the child's record (step 9a)", () => {
  const MOTHER = GUARDIAN;
  const FATHER = id(10);
  const OLD = id(11);
  const family = (over: MockResponses = {}): MockResponses => ({
    "student_guardians.select": { data: [{ guardian_id: MOTHER }, { guardian_id: FATHER }] },
    "students.select": { data: { full_name: "Anika Test" } },
    "schools.select": { data: { name: "Sunrise School" } },
    "guardians.select": {
      data: [
        { id: MOTHER, full_name: "Pooja Parent Test", email: "pooja@exmaple.test", user_id: OLD },
        { id: FATHER, full_name: "Vikram Test", email: "vikram@example.test", user_id: null },
      ],
    },
    "guardians.update": { data: [{ id: "row" }] },
    ...over,
  });
  /** Each update of guardians, with the filters that followed it. */
  const guardianUpdates = (supabase: ReturnType<typeof actorWith>["supabase"]) => {
    const calls = supabase.callsFor("guardians");
    return calls.flatMap((c, i) => {
      if (c.method !== "update") return [];
      const next = calls.findIndex((d, j) => j > i && ["select", "update"].includes(d.method) && d.args.length !== 1);
      return [{ set: c.args[0], filters: calls.slice(i + 1, next === -1 ? undefined : next + 1) }];
    });
  };

  it("corrects the email a parent signs in with: the record and its sign-in move to the right address, which is welcomed", async () => {
    const { supabase, actor } = actorWith(family());
    const outcome = await setParentSignIn(actor, { studentId: CHILD, guardianId: MOTHER, email: " Pooja@Example.test " });
    expect(outcome).toEqual({ ok: true, kind: "created", email: "pooja@example.test", emailed: true, movedFrom: [] });
    expect(mockResolveAccount).toHaveBeenCalledWith(expect.anything(), "pooja@example.test");
    const [put] = guardianUpdates(supabase);
    expect(put?.set).toEqual({ user_id: USER, email: "pooja@example.test" });
    // A compare-and-set against the sign-in read: never over a change made a moment ago.
    expect(put?.filters).toContainEqual(expect.objectContaining({ method: "eq", args: ["user_id", OLD] }));
    expect(put?.filters).toContainEqual(expect.objectContaining({ method: "eq", args: ["school_id", SCHOOL] }));
    // The old sign-in's answers go; the new one confirms the child itself.
    const links = supabase.callsFor("student_guardians");
    expect(links.filter((c) => c.method === "update").map((c) => c.args[0])).toEqual(
      expect.arrayContaining([{ confirmed_at: null, confirmed_by: null }, { denied_at: null, denied_by: null }]),
    );
    expect(links).toContainEqual(expect.objectContaining({ method: "neq", args: ["confirmed_by", USER] }));
    expect(mockSendWelcome).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "new", reason: "given", to: "pooja@example.test", childName: "Anika Test", school: "Sunrise School" }),
    );
    const event = mockRecordEvent.mock.calls.find((c) => c[1].action === "guardian.sign_in_given")![1];
    expect(event.payload).toEqual({ student_id: CHILD, account: "created", emailed: true, corrected: true, moved_from: [] });
    expect(JSON.stringify(mockRecordEvent.mock.calls.map((c) => c[1]))).not.toContain("example.test");
  });

  it("gives the sign-in to the other parent and takes it from the one who had it: one parent signs in for a child", async () => {
    const { supabase, actor } = actorWith(family());
    const outcome = await setParentSignIn(actor, { studentId: CHILD, guardianId: FATHER, email: "vikram@example.test" });
    expect(outcome).toEqual({ ok: true, kind: "created", email: "vikram@example.test", emailed: true, movedFrom: ["Pooja Parent Test"] });
    const [put, letGo] = guardianUpdates(supabase);
    expect(put?.set).toEqual({ user_id: USER, email: "vikram@example.test" });
    expect(put?.filters).toContainEqual(expect.objectContaining({ method: "eq", args: ["id", FATHER] }));
    expect(put?.filters).toContainEqual(expect.objectContaining({ method: "is", args: ["user_id", null] }));
    expect(letGo?.set).toEqual({ user_id: null });
    expect(letGo?.filters).toContainEqual(expect.objectContaining({ method: "eq", args: ["id", MOTHER] }));
    expect(letGo?.filters).toContainEqual(expect.objectContaining({ method: "eq", args: ["user_id", OLD] }));
    const actions = mockRecordEvent.mock.calls.map((c) => [c[1].action, c[1].entityId]);
    expect(actions).toEqual(expect.arrayContaining([["guardian.account_unlinked", MOTHER], ["guardian.sign_in_given", FATHER]]));
    expect(mockRecordEvent.mock.calls.find((c) => c[1].action === "guardian.sign_in_given")![1].payload).toMatchObject({ corrected: false, moved_from: [MOTHER] });
  });

  it("moves a family's one sign-in between its parents when the father is to use the same email: the mother lets go of it first", async () => {
    mockResolveAccount.mockResolvedValue({ kind: "existing", userId: OLD });
    const { supabase, actor } = actorWith(family());
    const outcome = await setParentSignIn(actor, { studentId: CHILD, guardianId: FATHER, email: "pooja@exmaple.test" });
    expect(outcome).toEqual({ ok: true, kind: "existing", email: "pooja@exmaple.test", emailed: true, movedFrom: ["Pooja Parent Test"] });
    expect(guardianUpdates(supabase).map((u) => u.set)).toEqual([{ user_id: null }, { user_id: OLD, email: "pooja@exmaple.test" }]);
    expect(mockSendWelcome).toHaveBeenCalledWith(expect.objectContaining({ kind: "existing", reason: "given" }));
  });

  it("refuses a malformed email, a parent no longer on the child's record, and an email that is already the sign-in's, changing nothing", async () => {
    let { supabase, actor } = actorWith(family());
    expect(await setParentSignIn(actor, { studentId: CHILD, guardianId: MOTHER, email: "not an email" })).toEqual({
      ok: false,
      error: "That email address doesn't look right.",
    });
    expect(supabase.calls).toHaveLength(0);
    ({ supabase, actor } = actorWith(family()));
    expect(await setParentSignIn(actor, { studentId: CHILD, guardianId: id(99), email: "x@example.test" })).toEqual({
      ok: false,
      error: "That parent isn't on this child's record any more. Reload the page.",
    });
    mockResolveAccount.mockResolvedValue({ kind: "existing", userId: OLD });
    ({ supabase, actor } = actorWith(family()));
    expect(await setParentSignIn(actor, { studentId: CHILD, guardianId: MOTHER, email: "Pooja.Sharma@example.test" })).toEqual({
      ok: false,
      error: "That is already the email this parent signs in with.",
    });
    expect(supabase.callsFor("guardians").some((c) => c.method === "update")).toBe(false);
    expect(mockSendWelcome).not.toHaveBeenCalled();
  });

  it("says why the database refused, and removes a sign-in it made for nothing", async () => {
    const refusing = (error: object): MockResponses["guardians.update"] => (chain) =>
      chain.some((c) => c.method === "update" && (c.args[0] as { user_id: string | null }).user_id) ? { error } : { data: [{ id: "row" }] };
    for (const [error, said] of [
      [{ code: "23514", hint: "parent_is_admin" }, "That email is a school admin's sign-in"],
      [{ code: "23514", hint: "rahat_team_account" }, "That email cannot be a parent's sign-in"],
      [{ code: "23505" }, "That email already signs in for another parent at your school"],
    ] as const) {
      mockDeleteUser.mockClear();
      const { supabase, actor } = actorWith(family({ "guardians.update": refusing(error) }));
      const outcome = await setParentSignIn(actor, { studentId: CHILD, guardianId: FATHER, email: "vikram@example.test" });
      expect(outcome.ok ? "" : outcome.error).toContain(said);
      expect(mockDeleteUser).toHaveBeenCalledWith(USER);
      // Nothing was taken from the mother when the father could not be given it.
      expect(guardianUpdates(supabase).some((u) => (u.set as { user_id: unknown }).user_id === null)).toBe(false);
    }
    expect(mockSendWelcome).not.toHaveBeenCalled();
  });

  it("says plainly when the sign-in was given but the other parent's could not be taken away", async () => {
    const { actor } = actorWith(
      family({
        "guardians.update": (chain) =>
          chain.some((c) => c.method === "update" && (c.args[0] as { user_id: string | null }).user_id === null) ? { data: [] } : { data: [{ id: "row" }] },
      }),
    );
    expect(await setParentSignIn(actor, { studentId: CHILD, guardianId: FATHER, email: "vikram@example.test" })).toEqual({
      ok: false,
      error: "The sign-in was given, but Pooja Parent Test still signs in too. Take that sign-in away below.",
    });
    expect(mockSendWelcome).toHaveBeenCalled();
  });

  it("reports a welcome that couldn't be sent, with the sign-in given", async () => {
    mockSendWelcome.mockResolvedValue({ ok: false, skipped: true });
    const { actor } = actorWith(family());
    expect(await setParentSignIn(actor, { studentId: CHILD, guardianId: MOTHER, email: "pooja@example.test" })).toMatchObject({ ok: true, emailed: false });
  });
});

describe("a hidden record: a child whose admission was taken back as entered in error (#894)", () => {
  const HIDDEN = "This child's admission was taken back, so no sign-in is given or sent for this record. Use the record of the child who was admitted instead.";
  const hidden = { "students.select": { data: { full_name: "Anika Test", archived_at: "2026-11-20T10:00:00Z" } } };

  it("gives or changes no sign-in for it, and sends no welcome again", async () => {
    const give = actorWith(
      world({
        "student_guardians.select": { data: [{ guardian_id: GUARDIAN }] },
        "guardians.select": { data: [{ id: GUARDIAN, full_name: "Pooja Parent Test", email: EMAIL, user_id: null }] },
        ...hidden,
      }),
    );
    expect(await setParentSignIn(give.actor, { studentId: CHILD, guardianId: GUARDIAN, email: "pooja@example.test" })).toEqual({ ok: false, error: HIDDEN });
    expect(give.supabase.callsFor("guardians")).toEqual([]);
    const again = actorWith(
      world({
        "student_guardians.select": { data: { guardian_id: GUARDIAN } },
        "guardians.select": { data: { full_name: "Pooja Parent Test", user_id: USER } },
        ...hidden,
      }),
    );
    expect(await resendParentWelcome(again.actor, { studentId: CHILD, guardianId: GUARDIAN })).toEqual({ ok: false, error: HIDDEN });
    expect(mockResolveAccount).not.toHaveBeenCalled();
    expect(mockSendWelcome).not.toHaveBeenCalled();
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });
});

describe("sending the welcome email again (requests, R9: \"Send it again?\")", () => {
  const resendWorld = (over: MockResponses = {}) =>
    world({
      "student_guardians.select": { data: { guardian_id: GUARDIAN } },
      "guardians.select": { data: { full_name: "Pooja Parent Test", user_id: USER } },
      ...over,
    });

  it("emails the address the sign-in uses, as a sign-in the school gave, and writes ids only in the ledger", async () => {
    mockSendWelcome.mockResolvedValue({ ok: true });
    const { actor } = actorWith(resendWorld());
    expect(await resendParentWelcome(actor, { studentId: CHILD, guardianId: GUARDIAN })).toEqual({ ok: true, email: EMAIL, emailed: true });
    expect(mockGetUserById).toHaveBeenCalledWith(USER);
    expect(mockSendWelcome).toHaveBeenCalledWith({
      kind: "new",
      reason: "given",
      to: EMAIL,
      parentName: "Pooja Parent Test",
      childName: "Anika Test",
      school: "Sunrise School",
      className: "",
      sessionName: "",
    });
    expect(mockRecordEvent).toHaveBeenCalledWith(expect.anything(), {
      schoolId: SCHOOL,
      actorId: id(9),
      entityType: "guardian",
      entityId: GUARDIAN,
      action: "guardian.welcome_sent_again",
      payload: { student_id: CHILD, emailed: true },
    });
  });

  it("says when the email couldn't go, and still records the try", async () => {
    mockSendWelcome.mockResolvedValue({ ok: false });
    const { actor } = actorWith(resendWorld());
    expect(await resendParentWelcome(actor, { studentId: CHILD, guardianId: GUARDIAN })).toEqual({ ok: true, email: EMAIL, emailed: false });
    expect(mockRecordEvent).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ payload: { student_id: CHILD, emailed: false } }));
  });

  it("sends nothing for a parent not on the child's record, or one with no sign-in", async () => {
    const notLinked = actorWith(resendWorld({ "student_guardians.select": { data: null } }));
    expect(await resendParentWelcome(notLinked.actor, { studentId: CHILD, guardianId: GUARDIAN })).toEqual({
      ok: false,
      error: "That parent isn't on this child's record any more. Reload the page.",
    });
    const noSignIn = actorWith(resendWorld({ "guardians.select": { data: { full_name: "Pooja Parent Test", user_id: null } } }));
    expect(await resendParentWelcome(noSignIn.actor, { studentId: CHILD, guardianId: GUARDIAN })).toEqual({
      ok: false,
      error: "That parent doesn't sign in to Rahat any more. Reload the page.",
    });
    expect(mockSendWelcome).not.toHaveBeenCalled();
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });
});
