import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

// updateSession builds its own Supabase client from the request's cookies.
// The factory is mocked so the BRANCHING is what gets tested: who is sent to
// sign in, who is moved off the sign-in page and where to, and which addresses
// count as public.
const { mockCreateServerClient } = vi.hoisted(() => ({
  mockCreateServerClient: vi.fn(),
}));
vi.mock("@supabase/ssr", () => ({ createServerClient: mockCreateServerClient }));

import { isUnderPath, updateSession } from "./middleware";

type CookieToSet = { name: string; value: string; options?: Record<string, unknown> };
type ClientOptions = { cookies: { setAll: (cookies: CookieToSet[]) => void } };

/**
 * Wire the client. `rotate` makes getUser() write cookies through the adapter,
 * which is what @supabase/ssr does when it refreshes a session mid-request.
 */
function wire(user: { id: string } | null, rotate: CookieToSet[] = []) {
  mockCreateServerClient.mockImplementation((_url: string, _key: string, options: ClientOptions) => ({
    auth: {
      getUser: vi.fn(async () => {
        if (rotate.length) options.cookies.setAll(rotate);
        return { data: { user }, error: null };
      }),
    },
  }));
}

const req = (path: string) => new NextRequest(`http://localhost${path}`);
const location = (res: Response) => res.headers.get("location");

beforeEach(() => {
  mockCreateServerClient.mockReset();
});

describe("isUnderPath", () => {
  it("matches the prefix itself and anything beneath it", () => {
    expect(isUnderPath("/auth", "/auth")).toBe(true);
    expect(isUnderPath("/auth/callback", "/auth")).toBe(true);
  });

  it("does not match a path that merely begins with the same letters", () => {
    expect(isUnderPath("/authors", "/auth")).toBe(false);
    expect(isUnderPath("/apiary", "/api")).toBe(false);
  });
});

describe("updateSession — a signed-out visitor", () => {
  it("is sent to sign in, with the whole address remembered", async () => {
    wire(null);
    const res = await updateSession(req("/sunrise/classes/c1/attendance?day=2026-09-01"));
    expect(res.status).toBe(307);
    expect(location(res)).toBe(
      "http://localhost/sign-in?next=%2Fsunrise%2Fclasses%2Fc1%2Fattendance%3Fday%3D2026-09-01",
    );
  });

  it("passes straight through the public pages", async () => {
    for (const path of ["/", "/privacy", "/terms", "/sign-in", "/sign-up", "/auth/callback", "/api/waitlist"]) {
      wire(null);
      const res = await updateSession(req(path));
      expect(location(res), path).toBeNull();
    }
  });

  it("treats a path that only LOOKS public as private", async () => {
    // /authors starts with "/auth" and /apiary with "/api"; neither is public.
    for (const path of ["/authors", "/apiary", "/auth-settings"]) {
      wire(null);
      const res = await updateSession(req(path));
      expect(location(res), path).toBe(
        `http://localhost/sign-in?next=${encodeURIComponent(path)}`,
      );
    }
  });
});

describe("updateSession — a signed-in person on the sign-in page", () => {
  it("is handed to /app with the remembered address, never sent to it directly", async () => {
    // /sign-in?next=/login used to redirect to /login: "Page not found".
    wire({ id: "user-1" });
    const res = await updateSession(req("/sign-in?next=%2Flogin"));
    expect(res.status).toBe(307);
    expect(location(res)).toBe("http://localhost/app?next=%2Flogin");
  });

  it("goes to plain /app when nothing, or nothing safe, was remembered", async () => {
    wire({ id: "user-1" });
    expect(location(await updateSession(req("/sign-in")))).toBe("http://localhost/app");
    wire({ id: "user-1" });
    expect(
      location(await updateSession(req("/sign-in?next=https%3A%2F%2Fevil.example.com"))),
    ).toBe("http://localhost/app");
    wire({ id: "user-1" });
    expect(location(await updateSession(req("/sign-in?next=%2Fapp")))).toBe(
      "http://localhost/app",
    );
  });

  it("does the same from /sign-up, encoding a real address once", async () => {
    wire({ id: "user-1" });
    const res = await updateSession(req("/sign-up?next=%2Fsunrise%2Fstudents%3Fq%3Da"));
    expect(location(res)).toBe("http://localhost/app?next=%2Fsunrise%2Fstudents%3Fq%3Da");
  });

  it("carries a session that was renewed during the request onto the redirect", async () => {
    // A fresh NextResponse.redirect() does not inherit cookies. Dropping a
    // rotated refresh token would sign the person out on a later request.
    wire({ id: "user-1" }, [
      { name: "sb-test-auth-token", value: "rotated", options: { path: "/", httpOnly: true } },
    ]);
    const res = await updateSession(req("/sign-in"));
    expect(location(res)).toBe("http://localhost/app");
    expect(res.cookies.get("sb-test-auth-token")?.value).toBe("rotated");
  });
});

describe("updateSession — a signed-in person elsewhere", () => {
  it("passes through a private page, keeping a renewed session", async () => {
    wire({ id: "user-1" }, [{ name: "sb-test-auth-token", value: "rotated" }]);
    const res = await updateSession(req("/sunrise/classes"));
    expect(location(res)).toBeNull();
    expect(res.cookies.get("sb-test-auth-token")?.value).toBe("rotated");
  });
});
