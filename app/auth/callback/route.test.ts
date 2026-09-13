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

  it("redirects to a safe in-app `next` after a successful exchange", async () => {
    const { client } = stubSupabase({ error: null });
    mockedCreateClient.mockResolvedValue(client as never);

    const res = await GET(
      makeReq({ code: "valid-code", next: "/app/classes/c1" }),
    );
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe(
      "http://localhost/app/classes/c1",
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

  it("redirects to /sign-in?error=auth_failed when no code is present, without calling Supabase", async () => {
    const res = await GET(makeReq({}));
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe(
      "http://localhost/sign-in?error=auth_failed",
    );
    expect(mockedCreateClient).not.toHaveBeenCalled();
  });
});
