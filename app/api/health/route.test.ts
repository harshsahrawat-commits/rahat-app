import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "./route";
import { createAdminClient } from "@/lib/supabase/admin";

// The route wires two probes together: a HEAD read through the service-role
// client, and a fetch of GoTrue's health address. Both are faked so what is
// tested is the contract an uptime monitor relies on: 200 only when BOTH halves
// answer, 503 otherwise, and never a reason in the body.
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }));
const mockedCreateAdmin = vi.mocked(createAdminClient);

/** Wire `.from().select().limit().abortSignal()` to resolve with `result`. */
function wireDatabase(result: { error: { code: string; message: string } | null } | Error) {
  const abortSignal = vi.fn(() =>
    result instanceof Error ? Promise.reject(result) : Promise.resolve(result),
  );
  const limit = vi.fn(() => ({ abortSignal }));
  const select = vi.fn(() => ({ limit }));
  const from = vi.fn(() => ({ select }));
  mockedCreateAdmin.mockReturnValue({ from } as unknown as ReturnType<typeof createAdminClient>);
  return { from, select };
}

function wireAuth(response: Response | Error) {
  const fetchMock = vi.fn(() =>
    response instanceof Error ? Promise.reject(response) : Promise.resolve(response),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const ENV = {
  NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "publishable-key",
  SUPABASE_SECRET_KEY: "secret-key-must-not-leak",
};

beforeEach(() => {
  mockedCreateAdmin.mockReset();
  for (const [k, v] of Object.entries(ENV)) vi.stubEnv(k, v);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("GET /api/health", () => {
  it("answers 200 when the database and auth both answer", async () => {
    const { from, select } = wireDatabase({ error: null });
    const fetchMock = wireAuth(new Response("{}", { status: 200 }));

    const res = await GET();

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, checks: { database: "ok", auth: "ok" } });
    // The probe is a constant HEAD read of the one table service_role is granted.
    expect(from).toHaveBeenCalledWith("waitlist");
    expect(select).toHaveBeenCalledWith("id", { head: true });
    expect(fetchMock).toHaveBeenCalledWith(
      "https://example.supabase.co/auth/v1/health",
      expect.objectContaining({ headers: { apikey: "publishable-key" } }),
    );
  });

  it("lets a healthy answer be cached briefly, so it cannot be used to load the database", async () => {
    wireDatabase({ error: null });
    wireAuth(new Response("{}", { status: 200 }));
    const res = await GET();
    expect(res.headers.get("cache-control")).toBe("public, s-maxage=30");
  });

  it("answers 503 and names the database when the read fails", async () => {
    wireDatabase({ error: { code: "42501", message: "permission denied for table waitlist" } });
    wireAuth(new Response("{}", { status: 200 }));

    const res = await GET();

    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ ok: false, checks: { database: "down", auth: "ok" } });
  });

  it("answers 503 when the database probe throws (timeout, network)", async () => {
    wireDatabase(new Error("The operation was aborted due to timeout"));
    wireAuth(new Response("{}", { status: 200 }));
    const res = await GET();
    expect(res.status).toBe(503);
    expect((await res.json()).checks.database).toBe("down");
  });

  it("answers 503 and names auth when GoTrue does not answer ok", async () => {
    wireDatabase({ error: null });
    wireAuth(new Response("bad gateway", { status: 502 }));

    const res = await GET();

    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ ok: false, checks: { database: "ok", auth: "down" } });
  });

  it("answers 503 when the auth probe throws", async () => {
    wireDatabase({ error: null });
    wireAuth(new Error("fetch failed"));
    const res = await GET();
    expect(res.status).toBe(503);
    expect((await res.json()).checks.auth).toBe("down");
  });

  it("never caches a failing answer", async () => {
    wireDatabase({ error: { code: "57014", message: "canceling statement due to statement timeout" } });
    wireAuth(new Response("{}", { status: 200 }));
    const res = await GET();
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("never puts the reason, or a key, in the body", async () => {
    wireDatabase({ error: { code: "42501", message: "permission denied for table waitlist" } });
    wireAuth(new Error("connect ECONNREFUSED 10.0.0.1:443"));

    const body = JSON.stringify(await (await GET()).json());

    expect(body).not.toMatch(/permission denied|42501|ECONNREFUSED|10\.0\.0\.1/);
    expect(body).not.toContain(ENV.SUPABASE_SECRET_KEY);
    expect(body).not.toContain(ENV.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
  });

  it("reports 'unconfigured', not a crash, where Supabase is deliberately absent (a Preview)", async () => {
    vi.stubEnv("SUPABASE_SECRET_KEY", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "");
    const fetchMock = wireAuth(new Response("{}", { status: 200 }));

    const res = await GET();

    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({
      ok: false,
      checks: { database: "unconfigured", auth: "unconfigured" },
    });
    expect(mockedCreateAdmin).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("asks to stay out of search engines", async () => {
    wireDatabase({ error: null });
    wireAuth(new Response("{}", { status: 200 }));
    expect((await GET()).headers.get("x-robots-tag")).toBe("noindex");
  });
});
