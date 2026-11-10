import { beforeEach, describe, expect, it, vi } from "vitest";
import { defaultKind } from "@/lib/permissions/catalogue";

/**
 * The office's parent sign-in actions (docs/admissions.md, steps 9 and 9a),
 * with "who is asking" and the work mocked: who may, the ids checked first,
 * which refusals belong beside the email field, and the page redrawn. The work
 * itself is tested in lib/admissions/parent-sign-in.test.ts; the database's
 * rule (only whoever admits children) in the tenant-isolation suite.
 */

const { mockStaffForAction, mockRevalidatePath, mockSetParentSignIn, mockGiveParentSignIn, mockResend } = vi.hoisted(() => ({
  mockStaffForAction: vi.fn(),
  mockRevalidatePath: vi.fn(),
  mockSetParentSignIn: vi.fn(),
  mockGiveParentSignIn: vi.fn(),
  mockResend: vi.fn(),
}));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));
vi.mock("@/lib/admissions/parent-sign-in", () => ({
  setParentSignIn: mockSetParentSignIn,
  giveParentSignIn: mockGiveParentSignIn,
  resendParentWelcome: mockResend,
}));

import { changeParentSignIn, sendWelcomeAgain } from "./parent-sign-in";

const CHILD = "00000000-0000-4000-8000-000000000003";
const GUARDIAN = "00000000-0000-4000-8000-000000000004";
const input = { studentId: CHILD, guardianId: GUARDIAN, email: "pooja@example.test" };

function as(role: string) {
  mockStaffForAction.mockResolvedValue({ ok: true, actor: { schoolId: "school", slug: "sunrise", staffId: "staff", role, codes: defaultKind(role)?.codes ?? [] } });
}

beforeEach(() => {
  vi.clearAllMocks();
  as("office");
  mockSetParentSignIn.mockResolvedValue({ ok: true, kind: "created", email: "pooja@example.test", emailed: true, movedFrom: [] });
});

describe("changing a parent's sign-in from the child's record", () => {
  it("is for whoever admits children, in the school from the address, and redraws the school's pages", async () => {
    expect(await changeParentSignIn("sunrise", input)).toMatchObject({ ok: true, kind: "created" });
    expect(mockStaffForAction).toHaveBeenCalledWith("sunrise");
    expect(mockSetParentSignIn).toHaveBeenCalledWith(expect.objectContaining({ schoolId: "school" }), input);
    expect(mockRevalidatePath).toHaveBeenCalledWith("/[school]", "layout");
  });

  it("refuses staff who don't admit children, the admin included, before any work", async () => {
    for (const role of ["teacher", "principal", "counselor", "admin"]) {
      as(role);
      expect(await changeParentSignIn("sunrise", input), role).toEqual({ ok: false, error: "Only staff who admit children can give a parent their sign-in." });
    }
    expect(mockSetParentSignIn).not.toHaveBeenCalled();
  });

  it("refuses ids that aren't ids, and says when the person must sign in again", async () => {
    expect(await changeParentSignIn("sunrise", { ...input, guardianId: "nope" })).toMatchObject({ ok: false });
    expect(mockStaffForAction).not.toHaveBeenCalled();
    mockStaffForAction.mockResolvedValue({ ok: false, refusal: "sign_in" });
    expect(await changeParentSignIn("sunrise", input)).toMatchObject({ ok: false });
    expect(mockSetParentSignIn).not.toHaveBeenCalled();
  });

  it("puts a refusal about the email beside the email field, and any other above the buttons", async () => {
    mockSetParentSignIn.mockResolvedValue({ ok: false, error: "That email address doesn't look right." });
    expect(await changeParentSignIn("sunrise", input)).toEqual({ ok: false, error: "That email address doesn't look right.", field: "email" });
    mockSetParentSignIn.mockResolvedValue({ ok: false, error: "Couldn't reach Rahat just now. Try again in a moment." });
    expect(await changeParentSignIn("sunrise", input)).toEqual({ ok: false, error: "Couldn't reach Rahat just now. Try again in a moment." });
    // Even a refusal redraws: a half-done move must show on the page.
    expect(mockRevalidatePath).toHaveBeenCalledTimes(2);
  });
});

describe("sending the welcome email again from a conversation (requests, R9)", () => {
  const ids = { studentId: CHILD, guardianId: GUARDIAN };

  it("is for whoever admits children, in the school from the address", async () => {
    mockResend.mockResolvedValue({ ok: true, email: "pooja@example.test", emailed: true });
    expect(await sendWelcomeAgain("sunrise", ids)).toEqual({ ok: true, email: "pooja@example.test", emailed: true });
    expect(mockStaffForAction).toHaveBeenCalledWith("sunrise");
    expect(mockResend).toHaveBeenCalledWith(expect.objectContaining({ schoolId: "school" }), ids);
  });

  it("refuses anyone else, and ids that aren't ids, before any work", async () => {
    for (const role of ["teacher", "principal", "admin"]) {
      as(role);
      expect(await sendWelcomeAgain("sunrise", ids), role).toEqual({ ok: false, error: "Only staff who admit children can give a parent their sign-in." });
    }
    expect(await sendWelcomeAgain("sunrise", { ...ids, studentId: "nope" })).toMatchObject({ ok: false });
    expect(mockResend).not.toHaveBeenCalled();
  });
});
