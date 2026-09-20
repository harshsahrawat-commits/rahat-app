import { describe, it, expect, vi, beforeEach } from "vitest";
import type { NextRequest } from "next/server";

// safeNext (@/lib/redirects) is intentionally NOT mocked — exercising the
// real open-redirect guard makes the malicious-`next` test an honest check
// that the callback route actually wires it up.
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));

import { GET } from "./route";
import { createClient } from "@/lib/supabase/server";

const mockedCreateClient = vi.mocked(createClient);

// The callback route only touches supabase.auth.exchangeCodeForSession — a
// purpose-built stub is cleaner here than the from()/getUser()-shaped
// createMockSupabase helper.
function stubSupabase(exchangeResult: { error: unknown }) {
  const exchangeCodeForSession = vi.fn().mockResolvedValue(exchangeResult);
  return {
    client: { auth: { exchangeCodeForSession } },
    exchangeCodeForSession,
  };
}

function makeReq(params: Record<string, string>): NextRequest {
  const qs = new URLSearchParams(params).toString();
  return new Request(
    `http://localhost/auth/callback${qs ? `?${qs}` : ""}`,
  ) as NextRequest;
}

beforeEach(() => {
  mockedCreateClient.mockReset();
});

describe("GET /auth/callback — magic-link code exchange", () => {
  it("redirects to /app when the code exchanges successfully and no next is given", async () => {
    const { client } = stubSupabase({ error: null });
    mockedCreateClient.mockResolvedValue(client as never);

    const res = await GET(makeReq({ code: "valid-code" }));
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("http://localhost/app");
  });

  it("hands a remembered address to /app instead of going to it directly", async () => {
    // The callback cannot tell whether an in-app address exists or belongs to
    // this person; /app can. Going straight to `next` is how a sign-in begun at
    // /login ended on "Page not found".
    const { client } = stubSupabase({ error: null });
    mockedCreateClient.mockResolvedValue(client as never);

    const res = await GET(
      makeReq({
        code: "valid-code",
        next: "/sunrise/classes/c1/attendance?day=2026-09-01",
      }),
    );
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe(
      "http://localhost/app?next=%2Fsunrise%2Fclasses%2Fc1%2Fattendance%3Fday%3D2026-09-01",
    );
  });

  it("routes a non-existent address the same way, never to the address itself", async () => {
    const { client } = stubSupabase({ error: null });
    mockedCreateClient.mockResolvedValue(client as never);

    const res = await GET(makeReq({ code: "valid-code", next: "/login" }));
    expect(res.headers.get("location")).toBe("http://localhost/app?next=%2Flogin");
  });

  it("carries the parent invite's /parent through the entry point", async () => {
    const { client } = stubSupabase({ error: null });
    mockedCreateClient.mockResolvedValue(client as never);

    const res = await GET(makeReq({ code: "valid-code", next: "/parent" }));
    expect(res.headers.get("location")).toBe("http://localhost/app?next=%2Fparent");
  });

  it("does not wrap /app in itself", async () => {
    const { client } = stubSupabase({ error: null });
    mockedCreateClient.mockResolvedValue(client as never);

    const plain = await GET(makeReq({ code: "valid-code", next: "/app" }));
    expect(plain.headers.get("location")).toBe("http://localhost/app");

    const carrying = await GET(
      makeReq({ code: "valid-code", next: "/app?next=%2Fsunrise" }),
    );
    expect(carrying.headers.get("location")).toBe(
      "http://localhost/app?next=%2Fsunrise",
    );
  });

  it("strips an off-origin `next` (open-redirect guard) and falls back to /app", async () => {
    const { client } = stubSupabase({ error: null });
    mockedCreateClient.mockResolvedValue(client as never);

    const res = await GET(
      makeReq({ code: "valid-code", next: "https://evil.com" }),
    );
    expect(res.status).toBe(307);
    // Must NOT honour the attacker's host — safeNext() collapses it to /app.
    expect(res.headers.get("location")).toBe("http://localhost/app");
  });

  it("redirects to /sign-in?error=auth_failed when the exchange returns an error", async () => {
    const { client, exchangeCodeForSession } = stubSupabase({
      error: { message: "invalid or expired code" },
    });
    mockedCreateClient.mockResolvedValue(client as never);

    const res = await GET(makeReq({ code: "stale-code" }));
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe(
      "http://localhost/sign-in?error=auth_failed",
    );
    expect(exchangeCodeForSession).toHaveBeenCalledWith("stale-code");
  });

  it("keeps the remembered address when the link fails, so the retry lands where it was headed", async () => {
    // A link opened in a different browser has no PKCE verifier and fails.
    const { client } = stubSupabase({ error: { message: "invalid or expired code" } });
    mockedCreateClient.mockResolvedValue(client as never);

    const res = await GET(
      makeReq({ code: "stale-code", next: "/sunrise/classes/c1/attendance" }),
    );
    expect(res.headers.get("location")).toBe(
      "http://localhost/sign-in?error=auth_failed&next=%2Fsunrise%2Fclasses%2Fc1%2Fattendance",
    );
  });

  it("drops an off-origin `next` on the failure path too", async () => {
    const { client } = stubSupabase({ error: { message: "invalid or expired code" } });
    mockedCreateClient.mockResolvedValue(client as never);

    const res = await GET(makeReq({ code: "stale-code", next: "https://evil.com" }));
    expect(res.headers.get("location")).toBe(
      "http://localhost/sign-in?error=auth_failed",
    );
  });

  it("says the link was used or expired when Supabase refuses it before issuing a code", async () => {
    // What a second load of the same link looks like: Supabase redirects here
    // with no `code` and its own reason on the address.
    const res = await GET(
      makeReq({
        error: "access_denied",
        error_code: "otp_expired",
        error_description: "Email link is invalid or has expired",
        next: "/sunrise",
      }),
    );
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe(
      "http://localhost/sign-in?error=link_expired&next=%2Fsunrise",
    );
    expect(mockedCreateClient).not.toHaveBeenCalled();
  });

  it("says the link was opened somewhere else when this browser holds no code verifier", async () => {
    // A code was issued, so the link itself was fine; the exchange fails
    // locally because the link was asked for in another browser context.
    const { client } = stubSupabase({
      error: {
        message: "PKCE code verifier not found in storage.",
        code: "pkce_code_verifier_not_found",
      },
    });
    mockedCreateClient.mockResolvedValue(client as never);

    const res = await GET(makeReq({ code: "fresh-code" }));
    expect(res.headers.get("location")).toBe(
      "http://localhost/sign-in?error=wrong_window",
    );
  });

  it("never copies Supabase's words from the address onto the sign-in address", async () => {
    // Anyone can craft a callback address; only our own fixed reasons travel on.
    const res = await GET(
      makeReq({ error_code: "<script>", error_description: "Call 555 to sign in" }),
    );
    expect(res.headers.get("location")).toBe(
      "http://localhost/sign-in?error=auth_failed",
    );
  });

  it("redirects to /sign-in?error=auth_failed when no code is present, without calling Supabase", async () => {
    const res = await GET(makeReq({}));
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe(
      "http://localhost/sign-in?error=auth_failed",
    );
    expect(mockedCreateClient).not.toHaveBeenCalled();
  });
});
