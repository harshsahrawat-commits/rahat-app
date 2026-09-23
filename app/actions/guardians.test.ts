import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createMockSupabase,
  type MockResponses,
  type MockResult,
} from "@/lib/test-utils/supabase-mock";

const { mockedCreateClient } = vi.hoisted(() => ({ mockedCreateClient: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: mockedCreateClient }));

const { mockRequireRole, mockCurrentActor } = vi.hoisted(() => ({
  mockRequireRole: vi.fn(),
  mockCurrentActor: vi.fn(),
}));
vi.mock("@/lib/supabase/access", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/supabase/access")>();
  const { fakeActorForAction } = await import("@/lib/test-utils/actor-for-action");
  return {
    ...actual,
    requireRole: mockRequireRole,
    currentActor: mockCurrentActor,
    actorForAction: fakeActorForAction({ couldntReach: actual.COULDNT_REACH, requireRole: mockRequireRole, currentActor: mockCurrentActor }),
  };
});

const { mockCreateAdminClient } = vi.hoisted(() => ({
  mockCreateAdminClient: vi.fn(),
}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: mockCreateAdminClient }));

const { mockRevalidatePath } = vi.hoisted(() => ({ mockRevalidatePath: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));

const { mockRecordEvent } = vi.hoisted(() => ({ mockRecordEvent: vi.fn() }));
vi.mock("@/lib/events", () => ({ recordEvent: mockRecordEvent }));

import { createParentAccount, unlinkParentAccount } from "./guardians";

const SCHOOL = "school-1";
const STAFF = "clerk-1";
const GUARDIAN = "guardian-1";
const AUTH_USER = "auth-user-1";
const EMAIL = "parent@example.test";

// The exact copy the confirmation gate returns. Asserted verbatim because its
// wording is the safety feature: it must state the stakes and name nobody.
const EXISTING_ACCOUNT_MESSAGE =
  "That email address already has a Rahat sign-in. Linking it will let that person see this child's records. Check the address before you continue.";

/** GoTrue's answer when the address is already registered. */
const EMAIL_EXISTS = { code: "email_exists", message: "A user with this email address has already been registered" };

function setup(responses: MockResponses = {}) {
  const supabase = createMockSupabase({ user: { id: "clerk-user" }, responses });
  mockedCreateClient.mockResolvedValue(supabase as never);
  return supabase;
}

/** Wire the admin client: the account-existence lookup, the two auth calls, and
 *  the guardians probe that answers "does this sign-in already guard a child
 *  anywhere?". */
function wireAdmin(opts: {
  invite?: { data?: unknown; error?: unknown };
  link?: { data?: unknown; error?: unknown };
  /**
   * What `public.auth_account_exists` answers for the address. Defaults to a
   * definite `false` — a genuinely new address — because that is the only
   * answer that lets the invite go out.
   */
  exists?: MockResult;
  /** Rows the cross-school guardian probe finds for the existing user. */
  guardianRows?: unknown[];
  guardianError?: unknown;
  throws?: boolean;
} = {}) {
  if (opts.throws) {
    mockCreateAdminClient.mockImplementation(() => {
      throw new Error("SUPABASE_SECRET_KEY is not set.");
    });
    return { inviteUserByEmail: vi.fn(), generateLink: vi.fn(), adminDb: null };
  }
  const inviteUserByEmail = vi
    .fn()
    .mockResolvedValue(opts.invite ?? { data: { user: { id: AUTH_USER } }, error: null });
  const generateLink = vi
    .fn()
    .mockResolvedValue(opts.link ?? { data: { user: null }, error: null });
  const adminDb = createMockSupabase({
    responses: {
      "guardians.select": opts.guardianError
        ? { error: opts.guardianError }
        : { data: opts.guardianRows ?? [] },
      "rpc.auth_account_exists": opts.exists ?? { data: false },
    },
  });
  mockCreateAdminClient.mockReturnValue({
    auth: { admin: { inviteUserByEmail, generateLink } },
    from: adminDb.from,
    rpc: adminDb.rpc,
  } as never);
  return { inviteUserByEmail, generateLink, adminDb };
}

/** The admin world for an address that already has a sign-in: the lookup says
 *  so, and GoTrue would too. */
function wireExistingAccount(over: Parameters<typeof wireAdmin>[0] = {}) {
  return wireAdmin({
    exists: { data: true },
    invite: { data: { user: null }, error: EMAIL_EXISTS },
    link: { data: { user: { id: AUTH_USER } }, error: null },
    ...over,
  });
}

/** The default happy world: a privileged clerk, an unlinked guardian on the
 *  register, and an update that matches one row. */
function happyResponses(over: MockResponses = {}): MockResponses {
  return {
    "guardians.select": { data: { id: GUARDIAN, user_id: null } },
    "guardians.update": { data: [{ id: GUARDIAN }] },
    ...over,
  };
}

/** The unlink world: a guardian on this school's register who already HOLDS a
 *  sign-in, and a clear that matches that one row. */
function linkedResponses(over: MockResponses = {}): MockResponses {
  return {
    "guardians.select": { data: { id: GUARDIAN, user_id: AUTH_USER } },
    "guardians.update": { data: [{ id: GUARDIAN }] },
    ...over,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockRequireRole.mockResolvedValue(true);
  mockCurrentActor.mockResolvedValue({ schoolId: SCHOOL, staffId: STAFF });
  // The invite's redirect target is configuration (see "where the invitation
  // lands", below). Cleared here so every other case runs in one known world
  // rather than inheriting whatever the developer's shell happens to hold.
  delete process.env.NEXT_PUBLIC_SITE_URL;
  wireAdmin();
});

describe("createParentAccount — the gates", () => {
  it("refuses a signed-out caller before anything else", async () => {
    const supabase = createMockSupabase({ user: null });
    mockedCreateClient.mockResolvedValue(supabase as never);

    const r = await createParentAccount({ guardianId: GUARDIAN, contact: EMAIL });

    expect(r).toEqual({ ok: false, error: "Sign in again." });
    expect(mockCreateAdminClient).not.toHaveBeenCalled();
    expect(supabase.callsFor("guardians")).toHaveLength(0);
  });

  it("refuses a teacher — only principal and office may mint a parent sign-in", async () => {
    const supabase = setup(happyResponses());
    mockRequireRole.mockResolvedValue(false);

    const r = await createParentAccount({ guardianId: GUARDIAN, contact: EMAIL });

    expect(r).toEqual({ ok: false, error: "Only the office can do this." });
    expect(mockRequireRole).toHaveBeenCalledWith(["principal", "office"]);
    // The admin client is the sharp edge: a wrong-role caller must never reach it.
    expect(mockCreateAdminClient).not.toHaveBeenCalled();
    expect(supabase.callsFor("guardians")).toHaveLength(0);
  });

  it("refuses a guardian that is not on the caller's own register", async () => {
    // The ownership pre-check reads through the caller's RLS session scoped by
    // school_id, so another school's guardian reads back as nothing.
    setup(happyResponses({ "guardians.select": { data: null } }));

    const r = await createParentAccount({ guardianId: GUARDIAN, contact: EMAIL });

    expect(r).toEqual({ ok: false, error: "That parent is no longer on the register." });
    expect(mockCreateAdminClient).not.toHaveBeenCalled();
  });

  it("scopes the ownership pre-check by school_id as well as id", async () => {
    const supabase = setup(happyResponses());

    await createParentAccount({ guardianId: GUARDIAN, contact: EMAIL });

    const reads = supabase.callsFor("guardians").filter((c) => c.method === "eq");
    expect(reads).toContainEqual(
      expect.objectContaining({ args: ["school_id", SCHOOL] }),
    );
  });

  it("refuses a guardian that already has a sign-in", async () => {
    setup(happyResponses({
      "guardians.select": { data: { id: GUARDIAN, user_id: "someone-else" } },
    }));

    const r = await createParentAccount({ guardianId: GUARDIAN, contact: EMAIL });

    expect(r).toEqual({ ok: false, error: "That parent already has a sign-in." });
    expect(mockCreateAdminClient).not.toHaveBeenCalled();
  });
});

describe("createParentAccount — input validation", () => {
  it("requires a guardian", async () => {
    setup(happyResponses());
    const r = await createParentAccount({ guardianId: "   ", contact: EMAIL });
    expect(r).toEqual({ ok: false, error: "Pick a parent first." });
  });

  it("requires a contact", async () => {
    setup(happyResponses());
    const r = await createParentAccount({ guardianId: GUARDIAN, contact: "  " });
    expect(r).toEqual({ ok: false, error: "Enter the parent's email address." });
  });

  it("caps the contact length", async () => {
    setup(happyResponses());
    const huge = "a".repeat(250) + "@example.test";
    const r = await createParentAccount({ guardianId: GUARDIAN, contact: huge });
    expect(r).toEqual({ ok: false, error: "That email address is too long." });
  });

  it("rejects a malformed email", async () => {
    setup(happyResponses());
    const r = await createParentAccount({ guardianId: GUARDIAN, contact: "not-an-email" });
    expect(r).toEqual({ ok: false, error: "That email address doesn't look right." });
  });

  it("refuses the SMS channel honestly — it is not built yet", async () => {
    setup(happyResponses());
    const r = await createParentAccount({
      guardianId: GUARDIAN,
      contact: EMAIL,
      channel: "sms",
    });
    expect(r).toEqual({ ok: false, error: "Text message sign-in isn't available yet." });
    expect(mockCreateAdminClient).not.toHaveBeenCalled();
  });
});

describe("createParentAccount — the write", () => {
  it("creates the account, links it, and records an event carrying no contact", async () => {
    const supabase = setup(happyResponses());
    const admin = wireAdmin();

    const r = await createParentAccount({ guardianId: GUARDIAN, contact: EMAIL });

    expect(r).toEqual({ ok: true, guardianId: GUARDIAN, accountCreated: true });
    expect(admin.inviteUserByEmail).toHaveBeenCalledWith(EMAIL);

    const update = supabase
      .callsFor("guardians")
      .find((c) => c.method === "update");
    expect(update?.args[0]).toEqual({ user_id: AUTH_USER });

    const event = mockRecordEvent.mock.calls[0]![1];
    expect(event).toMatchObject({
      schoolId: SCHOOL,
      actorId: STAFF,
      entityType: "guardian",
      entityId: GUARDIAN,
      action: "guardian.account_linked",
    });
    // Ids and counts only — a parent's address is not audit material.
    expect(JSON.stringify(event.payload)).not.toContain(EMAIL);
    expect(event.payload).toEqual({
      guardian_id: GUARDIAN,
      channel: "email",
      account_created: true,
      link_mode: "invited",
      linked_count: 1,
    });

    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("scopes the link by school_id and only writes an unlinked row", async () => {
    const supabase = setup(happyResponses());

    await createParentAccount({ guardianId: GUARDIAN, contact: EMAIL });

    const chain = supabase.callsFor("guardians");
    const updateIndex = chain.findIndex((c) => c.method === "update");
    const afterUpdate = chain.slice(updateIndex);
    expect(afterUpdate).toContainEqual(
      expect.objectContaining({ method: "eq", args: ["school_id", SCHOOL] }),
    );
    // Compare-and-set: two clerks clicking at once, and the second matches
    // nothing rather than overwriting the first one's link.
    expect(afterUpdate).toContainEqual(
      expect.objectContaining({ method: "is", args: ["user_id", null] }),
    );
    // The zero-rows check needs the affected rows back.
    expect(afterUpdate).toContainEqual(
      expect.objectContaining({ method: "select" }),
    );
  });

  it("reports a zero-rows update as a refusal, never a success", async () => {
    // The trap that bites: a PostgREST update matching no rows is NOT an error.
    // Here another clerk linked the guardian between the read and the write.
    setup(happyResponses({ "guardians.update": { data: [] } }));

    const r = await createParentAccount({ guardianId: GUARDIAN, contact: EMAIL });

    expect(r).toEqual({ ok: false, error: "That parent already has a sign-in." });
    expect(mockRecordEvent).not.toHaveBeenCalled();
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("reports a null-data update as a refusal too", async () => {
    setup(happyResponses({ "guardians.update": { data: null } }));
    const r = await createParentAccount({ guardianId: GUARDIAN, contact: EMAIL });
    expect(r).toEqual({ ok: false, error: "That parent already has a sign-in." });
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });

  it("names the one-guardian-row-per-school index when it trips", async () => {
    setup(happyResponses({
      "guardians.update": { error: { code: "23505", message: "duplicate key" } },
    }));

    const r = await createParentAccount({ guardianId: GUARDIAN, contact: EMAIL });

    expect(r).toEqual({
      ok: false,
      error: "That email already signs in for another parent record here.",
    });
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });

  it("returns calm microcopy on any other write failure", async () => {
    setup(happyResponses({
      "guardians.update": { error: { code: "08006", message: "connection lost" } },
    }));
    const r = await createParentAccount({ guardianId: GUARDIAN, contact: EMAIL });
    expect(r).toEqual({ ok: false, error: "Couldn't save. Try again in a moment." });
  });

  it("degrades calmly when GoTrue says the address exists but cannot produce the user", async () => {
    const supabase = setup(happyResponses());
    wireExistingAccount({ link: { data: { user: null }, error: { message: "boom" } } });

    const r = await createParentAccount({
      guardianId: GUARDIAN,
      contact: EMAIL,
      linkExisting: true,
    });

    expect(r).toEqual({
      ok: false,
      error: "Couldn't create the sign-in. Try again in a moment.",
    });
    // Nothing was linked — the guardian row is untouched.
    expect(supabase.callsFor("guardians").some((c) => c.method === "update")).toBe(false);
  });

  it("degrades calmly when the service-role key is missing", async () => {
    setup(happyResponses());
    wireAdmin({ throws: true });

    const r = await createParentAccount({ guardianId: GUARDIAN, contact: EMAIL });

    expect(r).toEqual({ ok: false, error: "Sign-ins aren't wired up yet." });
  });
});

// ── D2: an invite that failed to send is never "already registered" ──────────
// The old code fell through to the email-keyed lookup on ANY invite failure. If
// GoTrue had created the user and then the send failed, that lookup found the
// user, linked it, and returned success — while no invite was ever delivered.
// Only an explicit already-exists code may take the existing-account branch.
describe("createParentAccount — an undelivered invite is an error, not an existing account", () => {
  it("surfaces a send failure honestly and links nothing", async () => {
    const supabase = setup(happyResponses());
    const admin = wireAdmin({
      invite: {
        data: { user: null },
        error: { code: "over_email_send_rate_limit", message: "email rate limit exceeded" },
      },
    });

    const r = await createParentAccount({ guardianId: GUARDIAN, contact: EMAIL });

    expect(r).toEqual({
      ok: false,
      error: "Couldn't send the invite. Try again in a moment.",
    });
    // `generateLink` — the email-keyed user lookup, not the account-existence
    // lookup that now runs first — is never reached, so there is no user to
    // link by accident.
    expect(admin.generateLink).not.toHaveBeenCalled();
    expect(supabase.callsFor("guardians").some((c) => c.method === "update")).toBe(false);
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });

  it("treats an error carrying no code as a failure, never as already-registered", async () => {
    // An older GoTrue, or a transport-level error, gives no code at all.
    // Undistinguishable is not the same as already-exists.
    const admin = wireAdmin({
      invite: { data: { user: null }, error: { message: "smtp down" } },
    });

    const r = await createParentAccount({ guardianId: GUARDIAN, contact: EMAIL });

    expect(r).toEqual({
      ok: false,
      error: "Couldn't send the invite. Try again in a moment.",
    });
    expect(admin.generateLink).not.toHaveBeenCalled();
  });

  it("accepts user_already_exists as well as email_exists", async () => {
    setup(happyResponses());
    // `exists: false` on purpose: this case is about the SECOND layer — what
    // the invite's own error code is allowed to mean — so the lookup must let
    // the invite go out for the code to be reached at all.
    const admin = wireExistingAccount({
      exists: { data: false },
      invite: {
        data: { user: null },
        error: { code: "user_already_exists", message: "User already registered" },
      },
    });

    const r = await createParentAccount({ guardianId: GUARDIAN, contact: EMAIL });

    expect(r).toMatchObject({ ok: false, existingAccount: true });
    expect(admin.generateLink).toHaveBeenCalledWith({ type: "magiclink", email: EMAIL });
  });
});

// ── D1: linking an existing account is a deliberate act ─────────────────────
// A mistyped address that happens to match an existing Rahat sign-in used to
// link that stranger's account to this guardian row — which grants read on a
// child's register entry, across the tenant boundary, from a typo. The default
// call now refuses; only an explicit second call links.
describe("createParentAccount — the existing-account confirmation gate", () => {
  it("refuses to link an account it did not create, and writes nothing", async () => {
    const supabase = setup(happyResponses());
    wireExistingAccount();

    const r = await createParentAccount({ guardianId: GUARDIAN, contact: EMAIL });

    expect(r).toEqual({
      ok: false,
      existingAccount: true,
      alreadyGuardian: false,
      message: EXISTING_ACCOUNT_MESSAGE,
    });
    expect(supabase.callsFor("guardians").some((c) => c.method === "update")).toBe(false);
    expect(mockRecordEvent).not.toHaveBeenCalled();
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("leaks nothing identifying about the account it found", async () => {
    // The caller may have reached this account by mistyping one character. The
    // answer must not hand them the address back, the user id, or anything of
    // the person behind it.
    setup(happyResponses());
    wireExistingAccount({ guardianRows: [{ id: "guardian-at-another-school" }] });

    const r = await createParentAccount({ guardianId: GUARDIAN, contact: EMAIL });

    const serialized = JSON.stringify(r);
    expect(serialized).not.toContain(EMAIL);
    expect(serialized).not.toContain(AUTH_USER);
    expect(serialized).not.toContain("guardian-at-another-school");
    // Exactly four keys — nothing rode along.
    expect(Object.keys(r).sort()).toEqual([
      "alreadyGuardian",
      "existingAccount",
      "message",
      "ok",
    ]);
  });

  it("says whether that sign-in already guards a child, and nothing more", async () => {
    setup(happyResponses());
    wireExistingAccount({ guardianRows: [{ id: "guardian-at-another-school" }] });

    const r = await createParentAccount({ guardianId: GUARDIAN, contact: EMAIL });

    expect(r).toMatchObject({ existingAccount: true, alreadyGuardian: true });
  });

  it("biases away from linking when the guardian check itself fails", async () => {
    setup(happyResponses());
    wireExistingAccount({ guardianError: { message: "connection lost" } });

    const r = await createParentAccount({ guardianId: GUARDIAN, contact: EMAIL });

    expect(r).toMatchObject({ existingAccount: true, alreadyGuardian: false });
  });

  it("links only when the school confirms, and records a distinct event", async () => {
    const supabase = setup(happyResponses());
    const admin = wireExistingAccount();

    const r = await createParentAccount({
      guardianId: GUARDIAN,
      contact: EMAIL,
      linkExisting: true,
    });

    expect(r).toEqual({ ok: true, guardianId: GUARDIAN, accountCreated: false });
    expect(admin.generateLink).toHaveBeenCalledWith({ type: "magiclink", email: EMAIL });

    const update = supabase.callsFor("guardians").find((c) => c.method === "update");
    expect(update?.args[0]).toEqual({ user_id: AUTH_USER });

    // The ledger can list confirmed links on their own — the risky path is a
    // different action, not the same action with a flag buried in the payload.
    const event = mockRecordEvent.mock.calls[0]![1];
    expect(event.action).toBe("guardian.existing_account_linked");
    expect(event.payload).toEqual({
      guardian_id: GUARDIAN,
      channel: "email",
      account_created: false,
      link_mode: "confirmed_existing",
      linked_count: 1,
    });
    expect(JSON.stringify(event.payload)).not.toContain(EMAIL);
  });

  it("leaves a fresh invite unchanged — the flag only governs existing accounts", async () => {
    setup(happyResponses());
    wireAdmin();

    const r = await createParentAccount({
      guardianId: GUARDIAN,
      contact: EMAIL,
      linkExisting: true,
    });

    expect(r).toEqual({ ok: true, guardianId: GUARDIAN, accountCreated: true });
    expect(mockRecordEvent.mock.calls[0]![1].action).toBe("guardian.account_linked");
    expect(mockRecordEvent.mock.calls[0]![1].payload).toMatchObject({
      link_mode: "invited",
    });
  });

  it("probes for an existing guardian by user id alone — never by school", async () => {
    // The question is "does this login guard a child ANYWHERE in Rahat?", which
    // is why it needs the admin client at all. A school filter would answer a
    // different, useless question.
    setup(happyResponses());
    const admin = wireExistingAccount();

    await createParentAccount({ guardianId: GUARDIAN, contact: EMAIL });

    const probe = admin.adminDb!.callsFor("guardians");
    expect(probe).toContainEqual(
      expect.objectContaining({ method: "eq", args: ["user_id", AUTH_USER] }),
    );
    expect(probe.filter((c) => c.method === "eq").map((c) => c.args[0])).toEqual([
      "user_id",
    ]);
    // A boolean is all that is wanted, so the read never pulls a second row.
    expect(probe).toContainEqual(
      expect.objectContaining({ method: "limit", args: [1] }),
    );
  });
});

// ── slice 1d: ask first, then invite ────────────────────────────────────────
// Slice 1b INFERRED "this address already has a sign-in" from the invite's
// error code — which means the answer only ever arrived after GoTrue had been
// asked to create the user, and it is an answer a third party controls. For an
// invited-but-never-confirmed account GoTrue can accept the invite again and
// hand back the same user, and the inference read that as "brand new" and
// linked a stranger's account to a child with no gate at all.
//
// So the order is inverted: public.auth_account_exists() is consulted FIRST,
// through the admin client, and the invite goes out only on a definite false.
// Three rules the cases below pin:
//
//   * pending and active accounts are treated identically — that is the point;
//   * the lookup fails CLOSED, because a gate that falls through to inviting
//     when it cannot check is not a gate;
//   * slice 1b's error handling stays as a second, independent layer, for the
//     race and for an address that is a secondary identity on the account
//     rather than the primary one auth.users.email carries.
//
// The function is service-role only — an authenticated caller holding EXECUTE
// would have an email-enumeration oracle over every account on the platform.
// That grant is proven where it can only be proven, against a real database, in
// supabase/rls.integration.test.ts.
const LOOKUP_FAILED_MESSAGE = "Couldn't check that email address. Try again in a moment.";

describe("createParentAccount — the account-existence lookup comes first", () => {
  /** Every call the action made to public.auth_account_exists. */
  const lookups = (admin: ReturnType<typeof wireAdmin>) =>
    admin.adminDb!.callsFor("rpc.auth_account_exists");

  it("refuses a PENDING account, even though the invite would have succeeded", async () => {
    // The hazard measured in slice 1c: model an invited-but-unconfirmed
    // account, where GoTrue re-sends and returns the SAME user rather than
    // erroring. Under the old inference that was indistinguishable from a
    // brand-new account, and it linked. Here the invite is never even called.
    const supabase = setup(happyResponses());
    const admin = wireAdmin({
      exists: { data: true },
      invite: { data: { user: { id: AUTH_USER } }, error: null },
      link: { data: { user: { id: AUTH_USER } }, error: null },
    });

    const r = await createParentAccount({ guardianId: GUARDIAN, contact: EMAIL });

    expect(r).toEqual({
      ok: false,
      existingAccount: true,
      alreadyGuardian: false,
      message: EXISTING_ACCOUNT_MESSAGE,
    });
    expect(admin.inviteUserByEmail).not.toHaveBeenCalled();
    expect(supabase.callsFor("guardians").some((c) => c.method === "update")).toBe(false);
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });

  it("refuses a CONFIRMED account identically, and never asks GoTrue to invite it", async () => {
    // Same answer, same gate, no invite. Pending and active are deliberately
    // indistinguishable to this action.
    const supabase = setup(happyResponses());
    const admin = wireExistingAccount();

    const r = await createParentAccount({ guardianId: GUARDIAN, contact: EMAIL });

    expect(r).toEqual({
      ok: false,
      existingAccount: true,
      alreadyGuardian: false,
      message: EXISTING_ACCOUNT_MESSAGE,
    });
    expect(admin.inviteUserByEmail).not.toHaveBeenCalled();
    expect(supabase.callsFor("guardians").some((c) => c.method === "update")).toBe(false);
  });

  it("invites a genuinely new address, having asked about it first", async () => {
    setup(happyResponses());
    const admin = wireAdmin({ exists: { data: false } });

    const r = await createParentAccount({ guardianId: GUARDIAN, contact: EMAIL });

    expect(r).toEqual({ ok: true, guardianId: GUARDIAN, accountCreated: true });
    // Asked once, about the address the clerk typed, before anything was sent.
    expect(lookups(admin)).toEqual([
      { table: "rpc.auth_account_exists", method: "rpc", args: [{ addr: EMAIL }] },
    ]);
    expect(admin.inviteUserByEmail).toHaveBeenCalledWith(EMAIL);
  });

  it("refuses and invites nothing when the lookup itself fails — the gate fails closed", async () => {
    // A gate that falls through to inviting when it cannot check is not a gate.
    // The school is sent back to retry, which costs a minute; the alternative
    // costs a stranger read access to a child's record.
    const supabase = setup(happyResponses());
    const admin = wireAdmin({ exists: { error: { message: "connection lost" } } });

    const r = await createParentAccount({ guardianId: GUARDIAN, contact: EMAIL });

    expect(r).toEqual({ ok: false, error: LOOKUP_FAILED_MESSAGE });
    expect(admin.inviteUserByEmail).not.toHaveBeenCalled();
    expect(admin.generateLink).not.toHaveBeenCalled();
    expect(supabase.callsFor("guardians").some((c) => c.method === "update")).toBe(false);
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });

  it("refuses an answer that is neither true nor false — the branch fails closed both ways", async () => {
    // The lookup answers a boolean. `null` is not "no account": it is a read
    // that returned nothing and set no error. Routing it to the existing-account
    // path would call generateLink, which its own documentation says CREATES the
    // user when there is none — so a brand-new address would mint an orphan auth
    // account, be reported to the school as already existing, and, if the school
    // then confirmed, link an account no invite was ever sent for. A parent who
    // can never sign in, plus an orphan that poisons every future lookup of that
    // address. Only `true` takes the existing path and only `false` invites.
    const supabase = setup(happyResponses());
    const admin = wireAdmin({ exists: { data: null } });

    const r = await createParentAccount({ guardianId: GUARDIAN, contact: EMAIL });

    expect(r).toEqual({ ok: false, error: LOOKUP_FAILED_MESSAGE });
    expect(admin.generateLink).not.toHaveBeenCalled();
    expect(admin.inviteUserByEmail).not.toHaveBeenCalled();
    expect(supabase.callsFor("guardians").some((c) => c.method === "update")).toBe(false);
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });

  it("does not link when the lookup says no and the invite then says the address exists", async () => {
    // The second layer, kept on purpose. Two things can put us here: a race,
    // and an address that is a SECONDARY identity on an account rather than the
    // primary one auth.users.email carries — which the lookup cannot see by
    // construction. Either check refusing is enough.
    const supabase = setup(happyResponses());
    const admin = wireAdmin({
      exists: { data: false },
      invite: { data: { user: null }, error: EMAIL_EXISTS },
      link: { data: { user: { id: AUTH_USER } }, error: null },
    });

    const r = await createParentAccount({ guardianId: GUARDIAN, contact: EMAIL });

    expect(r).toEqual({
      ok: false,
      existingAccount: true,
      alreadyGuardian: false,
      message: EXISTING_ACCOUNT_MESSAGE,
    });
    expect(lookups(admin)).toHaveLength(1);
    expect(supabase.callsFor("guardians").some((c) => c.method === "update")).toBe(false);
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });

  it("links an existing account when the school confirms, without inviting it", async () => {
    const supabase = setup(happyResponses());
    const admin = wireExistingAccount();

    const r = await createParentAccount({
      guardianId: GUARDIAN,
      contact: EMAIL,
      linkExisting: true,
    });

    expect(r).toEqual({ ok: true, guardianId: GUARDIAN, accountCreated: false });
    expect(lookups(admin)).toHaveLength(1);
    expect(admin.inviteUserByEmail).not.toHaveBeenCalled();

    const update = supabase.callsFor("guardians").find((c) => c.method === "update");
    expect(update?.args[0]).toEqual({ user_id: AUTH_USER });
    expect(mockRecordEvent.mock.calls[0]![1].action).toBe(
      "guardian.existing_account_linked",
    );
  });
});

// ── slice 1c / D2: unlink ────────────────────────────────────────────────────
// A parent's access to a child must be removable without a database edit. What
// unlink clears is user_id and NOTHING else:
//
//   * the guardian ROW stays — it carries provenance (who entered this parent,
//     from which document, verified by whom), and a family does not vanish from
//     the register because one login was removed;
//   * the AUTH USER stays — that account may legitimately be a parent at another
//     school, and deleting it would be a cross-tenant act this school has no
//     authority to perform.
//
// The cross-school half of that is proven where it can only be proven — against
// a real database, in supabase/rls.integration.test.ts.
const UNLINKED_MESSAGE = "That parent doesn't have a sign-in to remove.";

describe("unlinkParentAccount — the gates", () => {
  it("refuses a signed-out caller before anything else", async () => {
    const supabase = createMockSupabase({ user: null });
    mockedCreateClient.mockResolvedValue(supabase as never);

    const r = await unlinkParentAccount({ guardianId: GUARDIAN });

    expect(r).toEqual({ ok: false, error: "Sign in again." });
    expect(supabase.callsFor("guardians")).toHaveLength(0);
  });

  it("requires a guardian", async () => {
    setup(linkedResponses());
    const r = await unlinkParentAccount({ guardianId: "   " });
    expect(r).toEqual({ ok: false, error: "Pick a parent first." });
  });

  it("refuses a teacher — removing a parent's access is a privileged act", async () => {
    const supabase = setup(linkedResponses());
    mockRequireRole.mockResolvedValue(false);

    const r = await unlinkParentAccount({ guardianId: GUARDIAN });

    expect(r).toEqual({ ok: false, error: "Only the office can do this." });
    expect(supabase.callsFor("guardians").some((c) => c.method === "update")).toBe(false);
  });

  it("refuses a counselor — the application half of a two-layer rule", async () => {
    // guardians_update_privileged (20260727120000) grants the UPDATE to
    // principal, office AND counselor, so the POLICY alone would let a
    // counselor strip a parent's access. Two things stop them now: this role
    // list, and — since migration 20260805150000 — a trigger on the user_id
    // column itself, which is what holds when the action is bypassed entirely.
    // That half is proven against a real database in
    // supabase/rls.integration.test.ts; this case pins the half that lives here.
    const supabase = setup(linkedResponses());
    mockRequireRole.mockResolvedValue(false);

    const r = await unlinkParentAccount({ guardianId: GUARDIAN });

    expect(r).toEqual({ ok: false, error: "Only the office can do this." });
    expect(mockRequireRole).toHaveBeenCalledWith(["principal", "office"]);
    expect(supabase.callsFor("guardians").some((c) => c.method === "update")).toBe(false);
  });

  it("refuses a guardian that is not on the caller's own register", async () => {
    // A principal of ANOTHER school: the ownership pre-check reads through
    // their own RLS session scoped by school_id, so this school's guardian
    // reads back as nothing and gets the same calm answer as a deleted one.
    const supabase = setup(linkedResponses({ "guardians.select": { data: null } }));

    const r = await unlinkParentAccount({ guardianId: GUARDIAN });

    expect(r).toEqual({ ok: false, error: "That parent is no longer on the register." });
    expect(supabase.callsFor("guardians").some((c) => c.method === "update")).toBe(false);
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });

  it("scopes the ownership pre-check by school_id as well as id", async () => {
    const supabase = setup(linkedResponses());

    await unlinkParentAccount({ guardianId: GUARDIAN });

    const chain = supabase.callsFor("guardians");
    const beforeUpdate = chain.slice(0, chain.findIndex((c) => c.method === "update"));
    expect(beforeUpdate).toContainEqual(
      expect.objectContaining({ method: "eq", args: ["school_id", SCHOOL] }),
    );
  });
});

describe("unlinkParentAccount — the write", () => {
  it("clears user_id, records a distinct event carrying no contact, and revalidates", async () => {
    const supabase = setup(linkedResponses());

    const r = await unlinkParentAccount({ guardianId: GUARDIAN });

    expect(r).toEqual({ ok: true, guardianId: GUARDIAN });

    const update = supabase.callsFor("guardians").find((c) => c.method === "update");
    // user_id and nothing else — no status flag, no tombstone column.
    expect(update?.args[0]).toEqual({ user_id: null });

    const event = mockRecordEvent.mock.calls[0]![1];
    expect(event).toMatchObject({
      schoolId: SCHOOL,
      actorId: STAFF,
      entityType: "guardian",
      entityId: GUARDIAN,
      // Distinct from both linking actions, so the ledger can list removals on
      // their own without parsing payloads.
      action: "guardian.account_unlinked",
    });
    expect(event.action).not.toBe("guardian.account_linked");
    expect(event.action).not.toBe("guardian.existing_account_linked");
    // Ids and counts only — neither the address nor the login travels here.
    expect(event.payload).toEqual({ guardian_id: GUARDIAN, unlinked_count: 1 });
    expect(JSON.stringify(event.payload)).not.toContain(EMAIL);
    expect(JSON.stringify(event.payload)).not.toContain(AUTH_USER);

    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("scopes the clear by school_id and only writes a row that still holds a sign-in", async () => {
    const supabase = setup(linkedResponses());

    await unlinkParentAccount({ guardianId: GUARDIAN });

    const chain = supabase.callsFor("guardians");
    const afterUpdate = chain.slice(chain.findIndex((c) => c.method === "update"));
    expect(afterUpdate).toContainEqual(
      expect.objectContaining({ method: "eq", args: ["id", GUARDIAN] }),
    );
    expect(afterUpdate).toContainEqual(
      expect.objectContaining({ method: "eq", args: ["school_id", SCHOOL] }),
    );
    // Compare-and-set, the mirror of the link: two clerks clicking at once, and
    // the second one matches nothing rather than re-clearing a cleared row.
    expect(afterUpdate).toContainEqual(
      expect.objectContaining({ method: "not", args: ["user_id", "is", null] }),
    );
    // The zero-rows check needs the affected rows back.
    expect(afterUpdate).toContainEqual(expect.objectContaining({ method: "select" }));
  });

  it("never deletes the guardian row, and never reaches for the auth user", async () => {
    // The two things unlink must NOT do. The guardian row carries provenance;
    // the auth user may be a legitimate parent at another school, and removing
    // it from here would be a cross-tenant act this school cannot authorize.
    const supabase = setup(linkedResponses());

    await unlinkParentAccount({ guardianId: GUARDIAN });

    expect(supabase.callsFor("guardians").some((c) => c.method === "delete")).toBe(false);
    expect(supabase.calls.some((c) => c.method === "delete")).toBe(false);
    // No admin client at all: no deleteUser, and no cross-school read either.
    expect(mockCreateAdminClient).not.toHaveBeenCalled();
  });

  it("reports an already-unlinked guardian calmly, never as a success", async () => {
    // The trap that bites: a PostgREST update matching no rows is NOT an error.
    // Here the guardian never had a sign-in, or another clerk removed it first.
    const supabase = setup(linkedResponses({ "guardians.update": { data: [] } }));

    const r = await unlinkParentAccount({ guardianId: GUARDIAN });

    expect(r).toEqual({ ok: false, error: UNLINKED_MESSAGE });
    expect(mockRecordEvent).not.toHaveBeenCalled();
    expect(mockRevalidatePath).not.toHaveBeenCalled();
    expect(supabase.callsFor("guardians").some((c) => c.method === "delete")).toBe(false);
  });

  it("reports a null-data update as a refusal too", async () => {
    setup(linkedResponses({ "guardians.update": { data: null } }));
    const r = await unlinkParentAccount({ guardianId: GUARDIAN });
    expect(r).toEqual({ ok: false, error: UNLINKED_MESSAGE });
    expect(mockRecordEvent).not.toHaveBeenCalled();
  });

  it("returns calm microcopy on a write failure", async () => {
    setup(linkedResponses({
      "guardians.update": { error: { code: "08006", message: "connection lost" } },
    }));

    const r = await unlinkParentAccount({ guardianId: GUARDIAN });

    expect(r).toEqual({ ok: false, error: "Couldn't save. Try again in a moment." });
    expect(mockRecordEvent).not.toHaveBeenCalled();
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });
});

// ── slice 2b / D3: where the invitation lands ────────────────────────────────
// The invite mail is the parent's first and only door into Rahat. Without a
// redirect target GoTrue sends them to the project's Site URL — the app root —
// which is a signed-in session standing on a page that is not theirs. The
// parent surface is /parent, so the invitation has to point there.
//
// The origin cannot be inferred: this runs on a server with no request in hand,
// so it comes from configuration (NEXT_PUBLIC_SITE_URL) or not at all. Unset,
// the call is exactly what it was before — GoTrue's own default — because a
// half-built URL in an invitation is worse than no URL at all.
//
// FLAGGED, NOT ASSUMED: this only takes effect once the callback URL is on the
// Supabase Auth redirect allow-list. That is dashboard configuration, by hand.
const SITE_URL_VAR = "NEXT_PUBLIC_SITE_URL";
const PARENT_CALLBACK = "/auth/callback?next=/parent";

describe("createParentAccount — where the invitation lands", () => {
  const original = process.env[SITE_URL_VAR];

  function setSiteUrl(value: string | undefined) {
    if (value === undefined) delete process.env[SITE_URL_VAR];
    else process.env[SITE_URL_VAR] = value;
  }

  afterAll(() => setSiteUrl(original));

  it("sends the parent to the parent surface, not the app root", async () => {
    setSiteUrl("https://app.userahat.com");
    setup(happyResponses());
    const admin = wireAdmin();

    await createParentAccount({ guardianId: GUARDIAN, contact: EMAIL });

    expect(admin.inviteUserByEmail).toHaveBeenCalledWith(EMAIL, {
      redirectTo: `https://app.userahat.com${PARENT_CALLBACK}`,
    });
  });

  it("tolerates a trailing slash on the configured origin", async () => {
    // A double slash would not match the Supabase allow-list entry, and the
    // failure would only ever show up in production, in someone's inbox.
    setSiteUrl("https://app.userahat.com/");
    setup(happyResponses());
    const admin = wireAdmin();

    await createParentAccount({ guardianId: GUARDIAN, contact: EMAIL });

    expect(admin.inviteUserByEmail).toHaveBeenCalledWith(EMAIL, {
      redirectTo: `https://app.userahat.com${PARENT_CALLBACK}`,
    });
  });

  it("falls back to GoTrue's own default when the origin is not configured", async () => {
    setup(happyResponses());
    const admin = wireAdmin();

    const r = await createParentAccount({ guardianId: GUARDIAN, contact: EMAIL });

    // Unchanged from before this slice: one argument, no options object.
    expect(admin.inviteUserByEmail).toHaveBeenCalledWith(EMAIL);
    expect(r).toEqual({ ok: true, guardianId: GUARDIAN, accountCreated: true });
  });

  it("treats a blank origin as unset rather than building a relative URL", async () => {
    setSiteUrl("   ");
    setup(happyResponses());
    const admin = wireAdmin();

    await createParentAccount({ guardianId: GUARDIAN, contact: EMAIL });

    expect(admin.inviteUserByEmail).toHaveBeenCalledWith(EMAIL);
  });
});
