import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
import { MARKER_COOKIE } from "./session-cookies";

type CookieToSet = { name: string; value: string; options?: Record<string, unknown> };
type ClientOptions = { cookies: { setAll: (cookies: CookieToSet[]) => void } };

/**
 * Wire the client. `rotate` makes getUser() write cookies through the adapter,
 * which is what @supabase/ssr does when it refreshes a session mid-request.
 */
const signOut = vi.fn();

function wire(user: { id: string } | null, rotate: CookieToSet[] = []) {
  mockCreateServerClient.mockImplementation((_url: string, _key: string, options: ClientOptions) => ({
    auth: {
      getUser: vi.fn(async () => {
        if (rotate.length) options.cookies.setAll(rotate);
        return { data: { user }, error: null };
      }),
      // What @supabase/ssr does on sign-out: delete its cookies through the adapter.
      signOut: signOut.mockImplementation(async () => {
        options.cookies.setAll([{ name: "sb-test-auth-token", value: "", options: { path: "/", maxAge: 0 } }]);
        return { error: null };
      }),
    },
  }));
}

const req = (path: string, cookies: Record<string, string> = {}) =>
  new NextRequest(`http://localhost${path}`, {
    headers: { cookie: Object.entries(cookies).map(([name, value]) => `${name}=${value}`).join("; ") },
  });
const location = (res: Response) => res.headers.get("location");

beforeEach(() => {
  mockCreateServerClient.mockReset();
  signOut.mockReset();
  // Tests do not load .env.local; give every case the settings a real
  // deployment has, and take them away only where a case says so.
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:54321");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("updateSession — a deployment with no Supabase settings (a Preview)", () => {
  function withoutSettings(which: "both" | "url" | "key" = "both") {
    if (which !== "key") vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    if (which !== "url") vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "");
  }

  it("opens the public pages without making a client, which would throw", async () => {
    withoutSettings();
    for (const path of ["/", "/meet-rahat", "/our-journey", "/trust", "/privacy", "/terms", "/sign-in", "/sign-up", "/sign-in/team", "/sign-in/team/password", "/api/health"]) {
      const res = await updateSession(req(path));
      expect(res.status, path).toBe(200);
      expect(location(res), path).toBeNull();
    }
    expect(mockCreateServerClient).not.toHaveBeenCalled();
  });

  it("sends a private page to sign in, keeping the address", async () => {
    withoutSettings();
    const res = await updateSession(req("/sunrise/students?q=a"));
    expect(res.status).toBe(307);
    expect(location(res)).toBe("http://localhost/sign-in?next=%2Fsunrise%2Fstudents%3Fq%3Da");
    expect(mockCreateServerClient).not.toHaveBeenCalled();
  });

  it("steps aside when either setting alone is missing", async () => {
    for (const which of ["url", "key"] as const) {
      vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:54321");
      vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
      withoutSettings(which);
      const res = await updateSession(req("/"));
      expect(location(res), which).toBeNull();
    }
    expect(mockCreateServerClient).not.toHaveBeenCalled();
  });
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
    for (const path of ["/", "/meet-rahat", "/our-journey", "/trust", "/privacy", "/terms", "/sign-in", "/sign-up", "/sign-in/team", "/sign-in/team/password", "/sign-in/team/code", "/auth/callback", "/api/waitlist", "/apply/sunrise", "/check", "/check/K7P29QXM4DHT"]) {
      wire(null);
      const res = await updateSession(req(path));
      expect(location(res), path).toBeNull();
    }
  });

  it("shows the page it is given in place of the one the address names (the website on a phone)", async () => {
    wire(null);
    const res = await updateSession(req("/trust"), new URL("http://localhost/marketing/phone/trust"));
    expect(location(res)).toBeNull();
    expect(res.headers.get("x-middleware-rewrite")).toBe("http://localhost/marketing/phone/trust");
  });

  it("does not remember /app, where every sign-in goes anyway", async () => {
    // app.userahat.com/ sends people to /app (lib/site-address.ts), so a
    // signed-out visitor meets a plain /sign-in, not /sign-in?next=%2Fapp.
    wire(null);
    expect(location(await updateSession(req("/app")))).toBe("http://localhost/sign-in");
    wire(null);
    expect(location(await updateSession(req("/app?next=%2Fsunrise")))).toBe(
      "http://localhost/sign-in?next=%2Fapp%3Fnext%3D%252Fsunrise",
    );
  });

  it("treats a path that only LOOKS public as private", async () => {
    // /authors starts with "/auth" and /apiary with "/api"; neither is public.
    for (const path of ["/authors", "/apiary", "/checkout", "/auth-settings", "/trust/students", "/meet-rahat-school", "/our-journey/admin", "/sign-in/teams", "/sign-in/team/x", "/sign-in/team/passwords", "/sign-in/team/password/x"]) {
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

  it("does the same from the team's sign-in, /sign-in/team", async () => {
    wire({ id: "user-1" });
    const res = await updateSession(req("/sign-in/team?next=%2Fsunrise"));
    expect(location(res)).toBe("http://localhost/app?next=%2Fsunrise");
  });

  it("does the same from the Rahat team's password sign-in, /sign-in/team/password", async () => {
    wire({ id: "user-1" });
    const res = await updateSession(req("/sign-in/team/password?next=%2Fteam%2Fdev-school"));
    expect(location(res)).toBe("http://localhost/app?next=%2Fteam%2Fdev-school");
  });

  it("lets a signed-in Rahat team member reach the authenticator step, /sign-in/team/code, after the password (#1003)", async () => {
    wire({ id: "user-1" });
    const res = await updateSession(req("/sign-in/team/code?next=%2Fteam%2Fdev-school"));
    expect(location(res)).toBeNull();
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

  it("keeps a renewed session on a phone page too", async () => {
    // A member of staff reading the website on their phone: the renewed
    // session travels with the phone page, as it does with any other.
    wire({ id: "user-1" }, [{ name: "sb-test-auth-token", value: "rotated" }]);
    const res = await updateSession(req("/"), new URL("http://localhost/marketing/phone"));
    expect(res.headers.get("x-middleware-rewrite")).toBe("http://localhost/marketing/phone");
    expect(res.cookies.get("sb-test-auth-token")?.value).toBe("rotated");
  });
});

// ── "Remember device" (session-cookies.ts) ──────────────────────────────
describe("updateSession — how long a device keeps its sign-in", () => {
  const NOW = 1_800_000_000;
  const HOUR = 3600;
  const DAY = 24 * HOUR;
  const SESSION = { "sb-test-auth-token": "session" };
  const gone = (res: Awaited<ReturnType<typeof updateSession>>, name: string) => {
    const cookie = res.cookies.get(name);
    return cookie !== undefined && cookie.value === "" && cookie.maxAge === 0;
  };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW * 1000);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("a session with no marker (from before this shipped) becomes un-remembered at once", async () => {
    wire({ id: "user-1" });
    const res = await updateSession(req("/sunrise/classes", SESSION));
    expect(location(res)).toBeNull();
    expect(res.cookies.get(MARKER_COOKIE)?.value).toBe(`s.${NOW}`);
    // Re-issued without a life of its own, so it goes when the browser closes.
    expect(res.cookies.get("sb-test-auth-token")?.value).toBe("session");
    expect(res.cookies.get("sb-test-auth-token")?.maxAge).toBeUndefined();
    expect(res.cookies.get(MARKER_COOKIE)?.maxAge).toBeUndefined();
  });

  it("an un-remembered device is left alone inside its 12 hours", async () => {
    wire({ id: "user-1" });
    const res = await updateSession(req("/sunrise/classes", { ...SESSION, [MARKER_COOKIE]: `s.${NOW - 11 * HOUR}` }));
    expect(location(res)).toBeNull();
    expect(signOut).not.toHaveBeenCalled();
    expect(res.cookies.get(MARKER_COOKIE)).toBeUndefined();
  });

  it("a token refresh never gives an un-remembered device the library's 400 days", async () => {
    wire({ id: "user-1" }, [{ name: "sb-test-auth-token", value: "rotated", options: { path: "/", maxAge: 400 * DAY } }]);
    const res = await updateSession(req("/sunrise/classes", { ...SESSION, [MARKER_COOKIE]: `s.${NOW - HOUR}` }));
    expect(res.cookies.get("sb-test-auth-token")?.value).toBe("rotated");
    expect(res.cookies.get("sb-test-auth-token")?.maxAge).toBeUndefined();
  });

  it("a token refresh gives a remembered device the time it has LEFT", async () => {
    wire({ id: "user-1" }, [{ name: "sb-test-auth-token", value: "rotated", options: { path: "/", maxAge: 400 * DAY } }]);
    const res = await updateSession(req("/sunrise/classes", { ...SESSION, [MARKER_COOKIE]: `r.${NOW - 30 * DAY}` }));
    expect(res.cookies.get("sb-test-auth-token")?.maxAge).toBe(60 * DAY);
    expect(signOut).not.toHaveBeenCalled();
  });

  it("ends an un-remembered sign-in after 12 hours: revoked, every cookie expired, and told why", async () => {
    wire({ id: "user-1" });
    const res = await updateSession(
      req("/sunrise/classes?tab=marks", { ...SESSION, "sb-test-auth-token.1": "rest", [MARKER_COOKIE]: `s.${NOW - 13 * HOUR}` }),
    );
    expect(signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(res.status).toBe(307);
    expect(location(res)).toBe("http://localhost/sign-in?error=session_ended&next=%2Fsunrise%2Fclasses%3Ftab%3Dmarks");
    expect(gone(res, "sb-test-auth-token")).toBe(true);
    expect(gone(res, "sb-test-auth-token.1")).toBe(true);
    expect(gone(res, MARKER_COOKIE)).toBe(true);
  });

  it("ends a remembered sign-in after 90 days, with its own reason", async () => {
    wire({ id: "user-1" });
    const res = await updateSession(req("/sunrise", { ...SESSION, [MARKER_COOKIE]: `r.${NOW - 91 * DAY}` }));
    expect(signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(location(res)).toBe("http://localhost/sign-in?error=remember_ended&next=%2Fsunrise");
    expect(gone(res, "sb-test-auth-token")).toBe(true);
  });

  it("still clears the browser when Supabase cannot be reached to revoke the session", async () => {
    wire({ id: "user-1" });
    signOut.mockRejectedValueOnce(new Error("network"));
    const res = await updateSession(req("/sunrise", { ...SESSION, [MARKER_COOKIE]: `s.${NOW - 13 * HOUR}` }));
    expect(location(res)).toContain("/sign-in?error=session_ended");
    expect(gone(res, "sb-test-auth-token")).toBe(true);
    expect(gone(res, MARKER_COOKIE)).toBe(true);
  });

  it("an ended sign-in on /sign-in stays on /sign-in — it is not bounced into the app", async () => {
    wire({ id: "user-1" });
    const res = await updateSession(req("/sign-in", { ...SESSION, [MARKER_COOKIE]: `s.${NOW - 13 * HOUR}` }));
    expect(location(res)).toBeNull();
    expect(gone(res, "sb-test-auth-token")).toBe(true);
  });

  it("an ended sign-in on an API route passes through signed out, never redirected to a page", async () => {
    wire({ id: "user-1" });
    const res = await updateSession(req("/api/parent/children", { ...SESSION, [MARKER_COOKIE]: `s.${NOW - 13 * HOUR}` }));
    expect(location(res)).toBeNull();
    expect(gone(res, "sb-test-auth-token")).toBe(true);
    // The route handler downstream reads the REQUEST's cookies: the session must be gone from there too.
    expect(res.headers.get("x-middleware-override-headers")).toContain("cookie");
    expect(res.headers.get("x-middleware-request-cookie") ?? "").not.toContain("sb-test-auth-token=session");
  });

  it("a remembered device whose cookies expired by themselves is told why, once", async () => {
    wire(null);
    const res = await updateSession(req("/sunrise", { [MARKER_COOKIE]: `r.${NOW - 91 * DAY}` }));
    expect(location(res)).toBe("http://localhost/sign-in?error=remember_ended&next=%2Fsunrise");
    expect(gone(res, MARKER_COOKIE)).toBe(true);
    expect(signOut).not.toHaveBeenCalled();
  });

  it("a signed-out browser keeps no marker, so the next sign-in makes its own choice", async () => {
    wire(null);
    const res = await updateSession(req("/sign-in", { [MARKER_COOKIE]: `r.${NOW - DAY}` }));
    expect(location(res)).toBeNull();
    expect(gone(res, MARKER_COOKIE)).toBe(true);
  });
});
