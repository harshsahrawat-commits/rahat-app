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
import { COULDNT_REACH } from "@/lib/supabase/access";
import { confirmEmailChange, parentSideSignIn, requestEmailChange, updateMyDetails } from "./my-details";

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

  describe("Kavita (marshal of Bus 4, also a parent), whose school keeps her sign-in apart from other staff's", () => {
    /** What the database answers her: the schools she is a marshal at, and whom to tell once her address has moved. */
    const kavita = (hasLeft = false) => {
      from.mockReturnValue(answering({ data: [], error: null })); // no row of the ordinary sign-in
      rpc.mockImplementation(async (fn: string) =>
        fn === "my_bus_schools"
          ? { data: [{ school_id: "sch1", kind: "marshal", has_left: hasLeft }], error: null }
          : { data: [{ full_name: "Kavita", admin_email: "admin@school.test" }], error: null },
      );
    };

    it("changes the address she signs in with on the parent side, as other staff do: a code goes to the new address, and once she types it her staff row follows and the school's admin is told", async () => {
      kavita();
      auth.updateUser.mockResolvedValue({ error: null });
      auth.verifyOtp.mockResolvedValue({ error: null });
      expect(await parentSideSignIn()).toEqual({ email: "old@school.test", mayChange: true });

      expect(await requestEmailChange("new@school.test")).toEqual({ ok: true });
      expect(auth.updateUser).toHaveBeenCalledWith({ email: "new@school.test" });
      expect(rpc).not.toHaveBeenCalledWith("bus_sign_in_address_moved");

      expect(await confirmEmailChange("new@school.test", "123456")).toEqual({ ok: true, told: true });
      // Only once the address is hers: the database brings the row up to the one she signs in with.
      const moved = rpc.mock.calls.findIndex((c) => c[0] === "bus_sign_in_address_moved");
      expect(rpc.mock.invocationCallOrder[moved]!).toBeGreaterThan(auth.verifyOtp.mock.invocationCallOrder[0]!);
      expect(mockSendEmail.mock.calls.map((c) => c[0].to)).toEqual(["old@school.test", "admin@school.test"]);
      expect(mockSendEmail.mock.calls[1]![0].text).toMatch(/Kavita changed the email they sign in to Rahat with, from old@school.test to new@school.test/);
    });

    it("after her last day is a parent like any other: the office keeps the address and no code is sent", async () => {
      kavita(true);
      expect(await parentSideSignIn()).toEqual({ email: "old@school.test", mayChange: false });
      expect(await requestEmailChange("new@school.test")).toEqual({ ok: false, error: COPY.email.officeKeeps });
      expect(auth.updateUser).not.toHaveBeenCalled();
    });

    it("is told Rahat couldn't be reached, not that the office keeps her address, when her schools can't be read", async () => {
      from.mockReturnValue(answering({ data: [], error: null }));
      rpc.mockResolvedValue({ data: null, error: { message: "no answer" } });
      expect(await parentSideSignIn()).toEqual({ email: "old@school.test", mayChange: false, error: COULDNT_REACH });
      expect(await requestEmailChange("new@school.test")).toEqual({ ok: false, error: COULDNT_REACH });
      expect(auth.updateUser).not.toHaveBeenCalled();
    });
  });

  it("Aarav's mother, on no school's staff, is only shown the address she signs in with", async () => {
    expect(await parentSideSignIn()).toEqual({ email: "old@school.test", mayChange: false });
    auth.getUser.mockResolvedValue({ data: { user: null } });
    expect(await parentSideSignIn()).toEqual({ email: null, mayChange: false });
  });
});
