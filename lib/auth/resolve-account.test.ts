import { beforeEach, describe, expect, it, vi } from "vitest";
import { CREATE_FAILED, LOOKUP_FAILED, resolveStaffAccount } from "./resolve-account";

type Admin = Parameters<typeof resolveStaffAccount>[0];

function admin(overrides: { lookup?: { data?: unknown; error?: unknown }; created?: { user?: { id: string } | null; error?: unknown } }) {
  const rpc = vi.fn().mockResolvedValue({ data: null, error: null, ...overrides.lookup });
  const createUser = vi.fn().mockResolvedValue({
    data: { user: overrides.created?.user ?? null },
    error: overrides.created?.error ?? null,
  });
  return { client: { rpc, auth: { admin: { createUser } } } as unknown as Admin, rpc, createUser };
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("resolveStaffAccount", () => {
  it("reuses a sign-in the address already has, and creates none", async () => {
    const a = admin({ lookup: { data: "user-1" } });
    expect(await resolveStaffAccount(a.client, "ritu@example.test")).toEqual({ kind: "existing", userId: "user-1" });
    expect(a.rpc).toHaveBeenCalledWith("auth_account_id", { addr: "ritu@example.test" });
    expect(a.createUser).not.toHaveBeenCalled();
  });

  it("creates a confirmed sign-in when there is none", async () => {
    const a = admin({ lookup: { data: null }, created: { user: { id: "user-2" } } });
    expect(await resolveStaffAccount(a.client, "new@example.test")).toEqual({ kind: "created", userId: "user-2" });
    expect(a.createUser).toHaveBeenCalledWith({ email: "new@example.test", email_confirm: true });
  });

  it("refuses when the lookup fails or answers nothing usable, and never creates then", async () => {
    const failed = admin({ lookup: { error: { message: "boom" } } });
    expect(await resolveStaffAccount(failed.client, "x@example.test")).toEqual({ kind: "failed", error: LOOKUP_FAILED });
    expect(failed.createUser).not.toHaveBeenCalled();
    const odd = admin({ lookup: { data: 42 } });
    expect(await resolveStaffAccount(odd.client, "x@example.test")).toEqual({ kind: "failed", error: LOOKUP_FAILED });
    expect(odd.createUser).not.toHaveBeenCalled();
  });

  it("refuses when the sign-in could not be created", async () => {
    const a = admin({ lookup: { data: null }, created: { user: null, error: { message: "smtp" } } });
    expect(await resolveStaffAccount(a.client, "x@example.test")).toEqual({ kind: "failed", error: CREATE_FAILED });
  });
});
