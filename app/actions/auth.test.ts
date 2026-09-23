import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
const { cookieDelete } = vi.hoisted(() => ({ cookieDelete: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: vi.fn(async () => ({ delete: cookieDelete })) }));

import { signOut, signOutOtherDevices } from "./auth";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";

const mockedCreateClient = vi.mocked(createClient);
const mockedRedirect = vi.mocked(redirect);

beforeEach(() => {
  mockedCreateClient.mockReset();
  mockedRedirect.mockReset();
  cookieDelete.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("signOut", () => {
  it("signs out this device only (scope: local) and redirects to /sign-in", async () => {
    const authSignOut = vi.fn().mockResolvedValue({ error: null });
    mockedCreateClient.mockResolvedValue({
      auth: { signOut: authSignOut },
    } as never);

    await signOut();

    // scope: "local" is deliberate — a routine sign-out on a shared school
    // computer must not kill the teacher's phone session too.
    expect(authSignOut).toHaveBeenCalledWith({ scope: "local" });
    expect(mockedRedirect).toHaveBeenCalledWith("/sign-in");
  });

  it("swallows a Supabase sign-out failure and still redirects", async () => {
    const authSignOut = vi.fn().mockRejectedValue(new Error("network down"));
    mockedCreateClient.mockResolvedValue({
      auth: { signOut: authSignOut },
    } as never);

    await signOut();

    expect(mockedRedirect).toHaveBeenCalledWith("/sign-in");
    expect(console.error).toHaveBeenCalled();
  });

  it("still redirects even when the client can't be created at all", async () => {
    mockedCreateClient.mockRejectedValue(new Error("no cookies context"));

    await signOut();

    expect(mockedRedirect).toHaveBeenCalledWith("/sign-in");
  });

  it("forgets the device, so the next sign-in here chooses again whether to be remembered", async () => {
    mockedCreateClient.mockResolvedValue({
      auth: { signOut: vi.fn().mockResolvedValue({ error: null }) },
    } as never);

    await signOut();

    expect(cookieDelete).toHaveBeenCalledWith("rahat-device");
  });

  it("forgets the device even when Supabase could not be reached", async () => {
    mockedCreateClient.mockRejectedValue(new Error("network down"));

    await signOut();

    expect(cookieDelete).toHaveBeenCalledWith("rahat-device");
    expect(mockedRedirect).toHaveBeenCalledWith("/sign-in");
  });

  it("still redirects when the marker cannot be deleted", async () => {
    mockedCreateClient.mockResolvedValue({
      auth: { signOut: vi.fn().mockResolvedValue({ error: null }) },
    } as never);
    cookieDelete.mockImplementation(() => {
      throw new Error("read-only cookies");
    });

    await signOut();

    expect(mockedRedirect).toHaveBeenCalledWith("/sign-in");
  });
});

describe("signOutOtherDevices", () => {
  function client(user: { id: string } | null, signOutResult: { error: unknown } = { error: null }) {
    const getUser = vi.fn().mockResolvedValue({ data: { user } });
    const authSignOut = vi.fn().mockResolvedValue(signOutResult);
    mockedCreateClient.mockResolvedValue({ auth: { getUser, signOut: authSignOut } } as never);
    return { getUser, authSignOut };
  }

  it("re-reads the person, then ends every session except this one (scope: others)", async () => {
    const { getUser, authSignOut } = client({ id: "u1" });

    expect(await signOutOtherDevices()).toEqual({ ok: true });

    expect(getUser).toHaveBeenCalled();
    expect(authSignOut).toHaveBeenCalledWith({ scope: "others" });
    expect(getUser.mock.invocationCallOrder[0]).toBeLessThan(authSignOut.mock.invocationCallOrder[0]);
  });

  it("keeps this device signed in and remembered: no redirect, no forgotten marker", async () => {
    client({ id: "u1" });

    await signOutOtherDevices();

    expect(mockedRedirect).not.toHaveBeenCalled();
    expect(cookieDelete).not.toHaveBeenCalled();
  });

  it("sends someone who is not signed in to the sign-in page, and signs nothing out", async () => {
    const { authSignOut } = client(null);
    mockedRedirect.mockImplementation(() => {
      throw new Error("NEXT_REDIRECT");
    });

    await expect(signOutOtherDevices()).rejects.toThrow("NEXT_REDIRECT");

    expect(mockedRedirect).toHaveBeenCalledWith("/sign-in");
    expect(authSignOut).not.toHaveBeenCalled();
  });

  it("says so when Supabase refuses, instead of claiming the devices are out", async () => {
    client({ id: "u1" }, { error: { message: "boom", status: 500 } });

    expect(await signOutOtherDevices()).toEqual({ ok: false });
    expect(console.error).toHaveBeenCalled();
  });
});
