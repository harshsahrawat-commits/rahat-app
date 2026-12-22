import { beforeEach, describe, expect, it, vi } from "vitest";

// The two things the helper wires together: @supabase/ssr's client factory and
// next/headers' cookie store. Both are mocked so this stays a pure unit test —
// what it proves is the BRANCHING (which credential wins, what the client is
// built with, how a bad token is handled), which is where the bugs would be.
const { mockCreateServerClient } = vi.hoisted(() => ({
  mockCreateServerClient: vi.fn(),
}));
vi.mock("@supabase/ssr", () => ({ createServerClient: mockCreateServerClient }));

const { mockCookies } = vi.hoisted(() => ({ mockCookies: vi.fn() }));
vi.mock("next/headers", () => ({
  cookies: mockCookies,
  // server.ts reads the forwarded protocol to decide whether its own small
  // cookie is marked Secure; absent here, as it is on a local machine.
  headers: vi.fn(async () => new Headers()),
}));

// The cookie branch is server.ts's createClient — the same client every server
// component and server action uses. Spied, not replaced: the real function still
// runs (through the two mocks above), so every assertion below still exercises
// the genuine wiring while the spy proves there is no second copy of it.
const { spiedServerCreateClient } = vi.hoisted(() => ({
  spiedServerCreateClient: vi.fn(),
}));
vi.mock("./server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./server")>();
  spiedServerCreateClient.mockImplementation(actual.createClient);
  return { createClient: spiedServerCreateClient };
});

import { bearerToken, resolveApiSession } from "./api-session";

const USER = { id: "user-1" };

/** Wire createServerClient to a stub whose getUser resolves to `result`. */
function wireClient(result: { data: { user: unknown }; error: unknown }) {
  const getUser = vi.fn().mockResolvedValue(result);
  const client = { auth: { getUser } };
  mockCreateServerClient.mockReturnValue(client);
  return { client, getUser };
}

function req(headers: Record<string, string> = {}): Request {
  return new Request("http://localhost/api/parent/children", { headers });
}

/** The options object createServerClient was last built with. */
function lastOptions(): Record<string, unknown> {
  const call = mockCreateServerClient.mock.calls.at(-1);
  return (call?.[2] ?? {}) as Record<string, unknown>;
}

beforeEach(() => {
  vi.clearAllMocks();
  mockCookies.mockResolvedValue({ getAll: () => [], set: () => {} });
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "publishable-key";
});

describe("bearerToken", () => {
  it("extracts the token from a well-formed header, case-insensitively", () => {
    expect(bearerToken("Bearer abc.def.ghi")).toBe("abc.def.ghi");
    expect(bearerToken("bearer abc.def.ghi")).toBe("abc.def.ghi");
    expect(bearerToken("  Bearer   abc.def.ghi  ")).toBe("abc.def.ghi");
  });

  it("returns null for an absent, empty or non-bearer header", () => {
    expect(bearerToken(null)).toBeNull();
    expect(bearerToken("")).toBeNull();
    expect(bearerToken("Bearer")).toBeNull();
    expect(bearerToken("Bearer   ")).toBeNull();
    expect(bearerToken("Basic abc")).toBeNull();
  });
});

describe("resolveApiSession — cookie sessions (the web app)", () => {
  it("resolves the user and reports the cookie channel", async () => {
    const { getUser } = wireClient({ data: { user: USER }, error: null });

    const session = await resolveApiSession(req());

    expect(session?.user).toEqual(USER);
    expect(session?.via).toBe("cookie");
    // No argument: the session comes from the cookie store, not a token.
    expect(getUser).toHaveBeenCalledWith();
  });

  it("reads the cookie store and sends no Authorization header", async () => {
    wireClient({ data: { user: USER }, error: null });

    await resolveApiSession(req());

    expect(mockCookies).toHaveBeenCalled();
    expect(lastOptions().global).toBeUndefined();
  });

  it("returns null when there is no session", async () => {
    wireClient({ data: { user: null }, error: null });
    expect(await resolveApiSession(req())).toBeNull();
  });

  it("builds its client with server.ts's createClient rather than a second copy", async () => {
    // Two hand-rolled cookie clients are two things free to drift apart — a
    // changed cookie option landing on one path and not the other.
    wireClient({ data: { user: USER }, error: null });

    await resolveApiSession(req());

    expect(spiedServerCreateClient).toHaveBeenCalledTimes(1);
  });
});

describe("resolveApiSession — bearer sessions (the native apps)", () => {
  it("verifies the token with the auth server rather than reading its claims", async () => {
    const { getUser } = wireClient({ data: { user: USER }, error: null });

    const session = await resolveApiSession(
      req({ authorization: "Bearer tok-123" }),
    );

    expect(session?.user).toEqual(USER);
    expect(session?.via).toBe("bearer");
    // Kept, so a check of the sign-in's claims reads this token (#1003).
    expect(session?.token).toBe("tok-123");
    // The token is handed to getUser — the round trip that checks the signature.
    expect(getUser).toHaveBeenCalledWith("tok-123");
  });

  it("attaches the caller's own token to every PostgREST request", async () => {
    wireClient({ data: { user: USER }, error: null });

    await resolveApiSession(req({ authorization: "Bearer tok-123" }));

    expect(lastOptions().global).toEqual({
      headers: { Authorization: "Bearer tok-123" },
    });
  });

  it("ignores cookies entirely, so a stale cookie can never win over a token", async () => {
    wireClient({ data: { user: USER }, error: null });

    await resolveApiSession(req({ authorization: "Bearer tok-123" }));

    expect(mockCookies).not.toHaveBeenCalled();
    // …which is the whole reason this branch stays hand-built: server.ts's
    // createClient awaits cookies() unconditionally.
    expect(spiedServerCreateClient).not.toHaveBeenCalled();
    const cookieAdapter = lastOptions().cookies as { getAll: () => unknown[] };
    expect(cookieAdapter.getAll()).toEqual([]);
  });

  it("returns null for a rejected token instead of throwing", async () => {
    wireClient({ data: { user: null }, error: { message: "bad jwt" } });
    expect(
      await resolveApiSession(req({ authorization: "Bearer nope" })),
    ).toBeNull();
  });

  it("falls back to the cookie session when the header is not a bearer one", async () => {
    const { getUser } = wireClient({ data: { user: USER }, error: null });

    const session = await resolveApiSession(req({ authorization: "Basic abc" }));

    expect(session?.via).toBe("cookie");
    expect(getUser).toHaveBeenCalledWith();
  });
});

describe("resolveApiSession — never the admin client", () => {
  it("builds the client from the publishable key, never the secret one", async () => {
    process.env.SUPABASE_SECRET_KEY = "secret-key-must-not-be-used";
    wireClient({ data: { user: USER }, error: null });

    await resolveApiSession(req({ authorization: "Bearer tok-123" }));

    const [, key] = mockCreateServerClient.mock.calls.at(-1) as [
      string,
      string,
      unknown,
    ];
    expect(key).toBe("publishable-key");
    expect(key).not.toBe("secret-key-must-not-be-used");
  });
});
