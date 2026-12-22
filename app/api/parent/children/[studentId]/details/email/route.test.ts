import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

const { mockResolveApiSession, mockAdminRpc, mockSend, mockTell } = vi.hoisted(() => ({
  mockResolveApiSession: vi.fn(),
  mockAdminRpc: vi.fn(),
  mockSend: vi.fn(),
  mockTell: vi.fn(),
}));
vi.mock("@/lib/supabase/api-session", () => ({ resolveApiSession: mockResolveApiSession }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ rpc: mockAdminRpc }) }));
vi.mock("@/lib/email/contact-email-code", () => ({ sendContactEmailCode: mockSend }));
vi.mock("@/lib/email/resend", () => ({ sendEmail: mockTell }));

import { CONTACT_EMAIL_REFUSALS as R } from "@/lib/parent/contact-email";
import { POST } from "./route";

/**
 * A parent's own contact email, set from their child's page (the families
 * plan, reading 5; audit F-011 b; check 5: "Aarav's mother changes her
 * contact email; the sign-in code still goes to the sign-in email"), with the
 * session, the secret-key client and the email mocked: the code goes to the
 * NEW address, the database is given only its hash and the signed-in
 * person's own id, and its answers come back in words. Who may set it, the
 * pace, the ten minutes and the five tries are proven in the tenant-isolation
 * suite (20261222175000).
 */

const SCHOOL = "00000000-0000-4000-8000-000000000001";
const AARAV = "11111111-2222-4333-8444-555555555555";
/** Priya, Aarav's mother, whose sign-in it is, and Rajesh, his father, who has none of his own. */
const PRIYA = "22222222-2222-4333-8444-555555555555";
const RAJESH = "22222222-2222-4333-8444-666666666666";
const STRANGER = "11111111-2222-4333-8444-999999999999";
/** The email Priya signs in with, which the office keeps. */
const SIGN_IN = "priya@mail.test";

const responses = (over: MockResponses = {}): MockResponses => ({
  "rpc.parent_children_display": { data: [{ student_id: AARAV, school_id: SCHOOL, school_name: "Dev School", class_label: "3-A" }] },
  "rpc.child_family_contacts": {
    data: [
      { guardian_id: PRIYA, full_name: "Priya Test", relation: "mother", contact_email: null },
      { guardian_id: RAJESH, full_name: "Rajesh Test", relation: "father", contact_email: null },
    ],
  },
  "guardians.select": { data: { id: PRIYA } },
  "rpc.family_clear_contact_email": { data: null },
  ...over,
});

let adminAnswers: Record<string, { data: unknown; error: unknown }>;

function signedIn(over: MockResponses = {}) {
  const userId = `p-${Math.random()}`;
  const supabase = createMockSupabase({ user: { id: userId }, responses: responses(over) });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId, email: SIGN_IN }, via: "cookie" });
  return { supabase, userId };
}

const at = (studentId = AARAV) => ({ params: Promise.resolve({ studentId }) });
/** Made by Aarav's mother, unless the step names someone else. */
const post = (step: Record<string, unknown>, studentId = AARAV) =>
  new Request(`http://localhost/api/parent/children/${studentId}/details/email`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ who: PRIYA, ...step }) });
const adminArgs = (name: string) => mockAdminRpc.mock.calls.filter((c) => c[0] === name).map((c) => c[1] as Record<string, unknown>);

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  adminAnswers = {
    family_email_code_make: { data: "priya.work@mail.test", error: null },
    family_email_code_check: { data: [{ outcome: "ok", email: "priya.work@mail.test" }], error: null },
  };
  mockAdminRpc.mockImplementation(async (name: string) => adminAnswers[name] ?? { data: null, error: { message: `unexpected ${name}` } });
  mockSend.mockResolvedValue({ ok: true });
  mockTell.mockResolvedValue({ ok: true });
});

/** Priya's contact email before the change. */
const had = (contact: string | null): MockResponses => ({
  "rpc.child_family_contacts": { data: [{ guardian_id: PRIYA, full_name: "Priya Test", relation: "mother", contact_email: contact }] },
});
const told = () => mockTell.mock.calls.map((c) => c[0] as { to: string; subject: string; text: string });

describe("POST /api/parent/children/[studentId]/details/email", () => {
  it("401s when signed out", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    expect((await POST(post({ step: "send", email: "a@b.test" }), at())).status).toBe(401);
  });

  it("Aarav's mother asks to use her work email: six digits go to the new address, and the database is given only their hash and her own id", async () => {
    const { userId } = signedIn();
    const res = await POST(post({ step: "send", email: " Priya.Work@Mail.test " }), at());
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await res.json()).toEqual({ ok: true, email: "priya.work@mail.test" });
    const [made] = adminArgs("family_email_code_make");
    expect(made).toMatchObject({ p_user: userId, p_student: AARAV, p_email: "priya.work@mail.test" });
    const sent = mockSend.mock.calls[0]![0] as Record<string, string>;
    expect(sent).toMatchObject({ to: "priya.work@mail.test", name: "Priya Test", school: "Dev School" });
    // The address may be a stranger's until the code is typed: nothing names the child.
    expect(JSON.stringify(sent)).not.toContain("Aarav");
    expect(sent.code).toMatch(/^[0-9]{6}$/);
    expect(made!.p_code_hash).toBe(createHash("sha256").update(`${made!.p_code_id}:${sent.code}`).digest("hex"));
    expect(JSON.stringify(made)).not.toContain(sent.code);
  });

  it("then types the code back, and the work email is her contact email from now on", async () => {
    const { userId } = signedIn();
    const res = await POST(post({ step: "check", code: "042 917" }), at());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, email: "priya.work@mail.test" });
    expect(adminArgs("family_email_code_check")).toEqual([{ p_user: userId, p_student: AARAV, p_who: PRIYA, p_code: "042917" }]);
  });

  it("refuses a child who isn't hers with the same 404 as a made-up id, and asks the database nothing", async () => {
    signedIn();
    const res = await POST(post({ step: "send", email: "a@b.test" }, STRANGER), at(STRANGER));
    expect(res.status).toBe(404);
    expect(mockAdminRpc).not.toHaveBeenCalled();
    expect(mockSend).not.toHaveBeenCalled();
    expect((await POST(post({ step: "send", email: "a@b.test" }, "not-an-id"), at("not-an-id"))).status).toBe(404);
  });

  it("says in words what the database refused: not an address, the same address, a code a moment ago", async () => {
    signedIn();
    adminAnswers.family_email_code_make = { data: null, error: { code: "22023", hint: "email" } };
    let res = await POST(post({ step: "send", email: "not an address" }), at());
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ ok: false, error: R.invalid, field: "email" });
    adminAnswers.family_email_code_make = { data: null, error: { code: "22023", hint: "same" } };
    res = await POST(post({ step: "send", email: "priya.work@mail.test" }), at());
    expect(await res.json()).toEqual({ ok: false, error: R.same, field: "email" });
    adminAnswers.family_email_code_make = { data: null, error: { code: "23514", hint: "too_soon" } };
    res = await POST(post({ step: "send", email: "priya.work@mail.test" }), at());
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ ok: false, error: R.tooSoon, field: null });
    expect(mockSend).not.toHaveBeenCalled();
  });

  it("after Aarav's last day the database refuses her, and the page says so", async () => {
    signedIn();
    adminAnswers.family_email_code_make = { data: null, error: { code: "42501" } };
    const res = await POST(post({ step: "send", email: "priya.work@mail.test" }), at());
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe(R.notFamily);
  });

  it("says when the email couldn't go, so she asks again", async () => {
    signedIn();
    mockSend.mockResolvedValue({ ok: false });
    const res = await POST(post({ step: "send", email: "priya.work@mail.test" }), at());
    expect(res.status).toBe(502);
    expect((await res.json()).error).toBe(R.notSent);
  });

  it("a wrong, expired or used code is told in words; one that isn't six digits never reaches the database", async () => {
    signedIn();
    for (const outcome of ["wrong", "expired", "used", "tries", "none"] as const) {
      adminAnswers.family_email_code_check = { data: [{ outcome, email: null }], error: null };
      const res = await POST(post({ step: "check", code: "123456" }), at());
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ ok: false, error: R[outcome], field: "code" });
    }
    mockAdminRpc.mockClear();
    const res = await POST(post({ step: "check", code: "12345" }), at());
    expect(await res.json()).toEqual({ ok: false, error: R.badCode, field: "code" });
    expect(mockAdminRpc).not.toHaveBeenCalled();
  });

  it("removing needs no code and goes through her own session, never the secret key", async () => {
    const { supabase } = signedIn();
    const res = await POST(post({ step: "remove" }), at());
    expect(await res.json()).toEqual({ ok: true, email: null });
    expect(supabase.callsFor("rpc.family_clear_contact_email").map((c) => c.args[0])).toEqual([{ p_student: AARAV, p_who: PRIYA }]);
    expect(mockAdminRpc).not.toHaveBeenCalled();
  });

  it("on the sign-in the family shares, Aarav's father says it is him: the email greets him, and the change and the removal are kept in his name", async () => {
    const { supabase } = signedIn();
    await POST(post({ step: "send", email: "rajesh.work@mail.test", who: RAJESH }), at());
    expect(mockSend.mock.calls[0]![0]).toMatchObject({ name: "Rajesh Test" });
    await POST(post({ step: "check", code: "042917", who: RAJESH }), at());
    expect(adminArgs("family_email_code_check")[0]).toMatchObject({ p_who: RAJESH });
    await POST(post({ step: "remove", who: RAJESH }), at());
    expect(supabase.callsFor("rpc.family_clear_contact_email").map((c) => c.args[0])).toEqual([{ p_student: AARAV, p_who: RAJESH }]);
  });

  it("asks who is making the change when nobody is named, or someone the sign-in may not speak for, and emails nothing", async () => {
    signedIn({ "rpc.family_clear_contact_email": { data: null, error: { message: "who", code: "22023", hint: "who" } } });
    const refused = { ok: false, error: R.who, field: "who" };
    for (const step of [{ step: "send", email: "a@b.test" }, { step: "check", code: "123456" }, { step: "remove" }]) {
      const res = await POST(post({ ...step, who: undefined }), at());
      expect(res.status, step.step).toBe(400);
      expect(await res.json(), step.step).toEqual(refused);
    }
    expect(mockAdminRpc).not.toHaveBeenCalled();
    expect(await (await POST(post({ step: "send", email: "a@b.test", who: STRANGER }), at())).json()).toEqual(refused);
    expect(mockSend).not.toHaveBeenCalled();
    adminAnswers.family_email_code_check = { data: [{ outcome: "who", email: null }], error: null };
    expect(await (await POST(post({ step: "check", code: "123456" }), at())).json()).toEqual(refused);
    expect(await (await POST(post({ step: "remove" }), at())).json()).toEqual(refused);
  });

  it("Priya's first contact email: the address she signs in with is told what changed and what to do if it wasn't her", async () => {
    signedIn();
    expect((await POST(post({ step: "check", code: "042917" }), at())).status).toBe(200);
    expect(told().map((m) => m.to)).toEqual([SIGN_IN]);
    expect(told()[0]!.text).toContain("changed to priya.work@mail.test");
    expect(told()[0]!.text).toContain("If this wasn't you or your family");
  });

  it("someone at Priya's open sign-in sets an address that is somebody else's: the address she signs in with is told all the same", async () => {
    signedIn();
    adminAnswers.family_email_code_check = { data: [{ outcome: "ok", email: "sunita@mail.test" }], error: null };
    await POST(post({ step: "check", code: "042917" }), at());
    expect(told().map((m) => m.to)).toEqual([SIGN_IN]);
    expect(told()[0]!.text).toContain("changed to sunita@mail.test");
  });

  it("she changes it: the earlier contact email is told it stopped, without the new address", async () => {
    signedIn(had("priya.old@mail.test"));
    await POST(post({ step: "check", code: "042917" }), at());
    expect(told().map((m) => m.to).sort()).toEqual(["priya.old@mail.test", SIGN_IN]);
    const earlier = told().find((m) => m.to === "priya.old@mail.test")!;
    expect(`${earlier.subject} ${earlier.text}`).not.toContain("priya.work@mail.test");
  });

  it("she removes it: both addresses are told; with none to remove, nobody is", async () => {
    signedIn(had("priya.old@mail.test"));
    await POST(post({ step: "remove" }), at());
    expect(told().map((m) => m.to).sort()).toEqual(["priya.old@mail.test", SIGN_IN]);
    expect(told().find((m) => m.to === SIGN_IN)!.subject).toBe("Your contact email at Dev School was removed");
    mockTell.mockClear();
    signedIn();
    expect((await POST(post({ step: "remove" }), at())).status).toBe(200);
    expect(mockTell).not.toHaveBeenCalled();
  });

  it("asking for a code tells the address she signs in with first, naming the address asked for, whoever it belongs to", async () => {
    signedIn();
    const order: string[] = [];
    mockTell.mockImplementation(async () => (order.push("told"), { ok: true }));
    mockSend.mockImplementation(async () => (order.push("code"), { ok: true }));
    adminAnswers.family_email_code_make = { data: "sunita@mail.test", error: null };
    expect((await POST(post({ step: "send", email: "Sunita@Mail.test" }), at())).status).toBe(200);
    expect(order).toEqual(["told", "code"]);
    expect(told().map((m) => [m.to, m.subject])).toEqual([[SIGN_IN, "A new contact email was asked for at Dev School"]]);
    expect(told()[0]!.text).toContain("asked to make sunita@mail.test your contact email");
    expect(told()[0]!.text).toContain("If this wasn't you or your family, tell the school's office.");
  });

  it("when the address she signs in with can't be told, no code goes out, so no address is ever used unannounced", async () => {
    signedIn();
    mockTell.mockResolvedValue({ ok: false, skipped: false, error: "resend_500" });
    const res = await POST(post({ step: "send", email: "priya.work@mail.test" }), at());
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ ok: false, error: R.untold, field: null });
    expect(mockSend).not.toHaveBeenCalled();
  });

  it("a sign-in with no email has nowhere to be told, so no code goes out", async () => {
    const { supabase, userId } = signedIn();
    mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "cookie" });
    const res = await POST(post({ step: "send", email: "priya.work@mail.test" }), at());
    expect((await res.json()).error).toBe(R.untold);
    expect(mockSend).not.toHaveBeenCalled();
  });

  it("the code is right but the email about the change can't go: the change stands, because she was told when the code was asked for", async () => {
    const { supabase } = signedIn();
    mockTell.mockResolvedValue({ ok: false, skipped: false, error: "resend_500" });
    const res = await POST(post({ step: "check", code: "042917" }), at());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, email: "priya.work@mail.test" });
    expect(supabase.callsFor("rpc.family_clear_contact_email")).toEqual([]);
  });

  it("the earlier address couldn't be read: the address she signs in with is still told", async () => {
    signedIn({ "guardians.select": { data: null, error: { message: "down", code: "08006" } } });
    await POST(post({ step: "check", code: "042917" }), at());
    await POST(post({ step: "remove" }), at());
    expect(told().map((m) => m.to)).toEqual([SIGN_IN, SIGN_IN]);
  });

  it("a request the database refuses, or a code that isn't right, tells nobody", async () => {
    signedIn();
    adminAnswers.family_email_code_make = { data: null, error: { code: "23514", hint: "too_soon" } };
    await POST(post({ step: "send", email: "priya.work@mail.test" }), at());
    adminAnswers.family_email_code_check = { data: [{ outcome: "wrong", email: null }], error: null };
    await POST(post({ step: "check", code: "123456" }), at());
    expect(mockTell).not.toHaveBeenCalled();
  });

  it("refuses any other step", async () => {
    signedIn();
    expect((await POST(post({ step: "set", email: "a@b.test" }), at())).status).toBe(400);
    expect(mockAdminRpc).not.toHaveBeenCalled();
  });
});
