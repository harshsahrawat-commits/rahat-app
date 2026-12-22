import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A person's own details (#225), with Supabase and the email sender mocked.
 * The database's part (a person changes only their own name, phone, and email
 * to their sign-in address) is proven in the RLS suite; here: the checks that
 * come first, that nothing changes before the code, and who is told after.
 */

const { auth, from, rpc, mockSendEmail } = vi.hoisted(() => ({
  auth: { getUser: vi.fn(), updateUser: vi.fn(), verifyOtp: vi.fn() },
  from: vi.fn(),
  rpc: vi.fn(),
  mockSendEmail: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth, from, rpc }) }));
vi.mock("@/lib/email/resend", () => ({ sendEmail: mockSendEmail }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { MY_DETAILS_COPY as COPY } from "@/components/app/my-details-copy";
import { confirmEmailChange, requestEmailChange, updateMyDetails } from "./my-details";

/** A query that answers `result` however it is chained. */
function answering(result: unknown) {
  const q: Record<string, unknown> = {};
  for (const m of ["update", "select", "eq", "in", "not", "limit"]) q[m] = vi.fn(() => q);
  q.then = (resolve: (v: unknown) => void) => resolve(result);
  return q;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  auth.getUser.mockResolvedValue({ data: { user: { id: "u1", email: "old@school.test" } } });
  rpc.mockResolvedValue({ data: [], error: null });
  mockSendEmail.mockResolvedValue({ ok: true });
});

describe("updateMyDetails", () => {
  it("checks the name and phone first, and stores the phone as digits with the country code", async () => {
    expect(await updateMyDetails({ name: " ", phone: "" })).toMatchObject({ ok: false, field: "name" });
    expect(await updateMyDetails({ name: "Ritu", phone: "12345" })).toMatchObject({ ok: false, field: "value" });
    expect(from).not.toHaveBeenCalled();

    const q = answering({ data: [{ id: "s1" }], error: null });
    from.mockReturnValue(q);
    expect(await updateMyDetails({ name: "  Ritu   Verma ", phone: "098765 43210" })).toEqual({ ok: true });
    expect(q.update).toHaveBeenCalledWith({ full_name: "Ritu Verma", phone: "919876543210" });
    expect(q.eq).toHaveBeenCalledWith("user_id", "u1");
  });

  it("tells a parent the school keeps their name and phone", async () => {
    from.mockReturnValue(answering({ data: [], error: null }));
    expect(await updateMyDetails({ name: "Ritu", phone: "" })).toMatchObject({ ok: false });
  });
});

describe("changing the sign-in email", () => {
  it("sends a code to the new address only, and refuses the same address", async () => {
    auth.updateUser.mockResolvedValue({ error: null });
    from.mockReturnValue(answering({ data: [{ id: "s1" }], error: null }));
    expect(await requestEmailChange("Old@School.test")).toMatchObject({ ok: false, field: "email" });
    expect(await requestEmailChange("not an email")).toMatchObject({ ok: false, field: "email" });
    expect(await requestEmailChange(" New@School.test ")).toEqual({ ok: true });
    expect(auth.updateUser).toHaveBeenCalledWith({ email: "new@school.test" });
    expect(mockSendEmail).not.toHaveBeenCalled();
  });

  it("Aarav's mother, who has no staff row, is not sent a code: the office keeps the email she signs in with (audit F-011 b; the families plan, check 5)", async () => {
    auth.updateUser.mockResolvedValue({ error: null });
    const staff = answering({ data: [], error: null });
    from.mockReturnValue(staff);
    expect(await requestEmailChange("priya.new@mail.test")).toEqual({ ok: false, error: COPY.email.officeKeeps });
    expect(staff.eq).toHaveBeenCalledWith("user_id", "u1");
    expect(auth.updateUser).not.toHaveBeenCalled();
  });

  it("changes nothing on a wrong code", async () => {
    auth.verifyOtp.mockResolvedValue({ error: { message: "Token has expired or is invalid" } });
    expect(await confirmEmailChange("new@school.test", "123456")).toMatchObject({ ok: false, field: "code" });
    expect(from).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
    expect(mockSendEmail).not.toHaveBeenCalled();
  });

  it("after the code, moves the staff rows, tells the old address and the school's other admins", async () => {
    auth.verifyOtp.mockResolvedValue({ error: null });
    const staffRows = answering({ data: [{ id: "s1", school_id: "sch1", full_name: "Ritu Verma" }], error: null });
    const admins = answering({
      data: [
        { email: "admin@school.test", user_id: "a1" },
        { email: "old@school.test", user_id: "u1" },
      ],
      error: null,
    });
    from.mockReturnValueOnce(staffRows).mockReturnValueOnce(admins);
    expect(await confirmEmailChange("new@school.test", "12 34 56")).toEqual({ ok: true, told: true });
    expect(auth.verifyOtp).toHaveBeenCalledWith({ email: "new@school.test", token: "123456", type: "email_change" });
    expect(staffRows.update).toHaveBeenCalledWith({ email: "new@school.test" });
    const sentTo = mockSendEmail.mock.calls.map((c) => c[0].to);
    expect(sentTo).toEqual(["old@school.test", "admin@school.test"]);
    expect(mockSendEmail.mock.calls[1]![0].text).toMatch(/Ritu Verma changed the email they sign in to Rahat with, from old@school.test to new@school.test/);
  });

  it("a marshal who is also a parent changes their address on the parent side: their staff row follows and the school's admin is told", async () => {
    auth.verifyOtp.mockResolvedValue({ error: null });
    from.mockReturnValue(answering({ data: [], error: null })); // no row of the ordinary sign-in
    rpc.mockResolvedValue({ data: [{ full_name: "Kavita", admin_email: "admin@school.test" }], error: null });
    expect(await confirmEmailChange("new@school.test", "123456")).toEqual({ ok: true, told: true });
    expect(rpc).toHaveBeenCalledWith("bus_sign_in_address_moved");
    // Only once the address is theirs: the database brings the row up to the one they sign in with.
    expect(rpc.mock.invocationCallOrder[0]!).toBeGreaterThan(auth.verifyOtp.mock.invocationCallOrder[0]!);
    expect(mockSendEmail.mock.calls.map((c) => c[0].to)).toEqual(["old@school.test", "admin@school.test"]);
    expect(mockSendEmail.mock.calls[1]![0].text).toMatch(/Kavita changed the email they sign in to Rahat with, from old@school.test to new@school.test/);
  });
});
