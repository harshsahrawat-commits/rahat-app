// GET /api/team/files/[fileId]: a case's file opens for a member of the Rahat
// team only, by a short link to the place the case itself recorded. Anyone
// else is told the page doesn't exist, and nothing is asked of storage for
// them. The case is read through the team's functions, never from a table.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";

const { mockResolveApiSession, mockSignedUrl, mockBucket, mockAdmin } = vi.hoisted(() => ({
  mockResolveApiSession: vi.fn(),
  mockSignedUrl: vi.fn(),
  mockBucket: vi.fn(),
  mockAdmin: vi.fn(),
}));
vi.mock("@/lib/supabase/api-session", () => ({ resolveApiSession: mockResolveApiSession }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: mockAdmin }));

import { CASE_COPY } from "@/app/team/[school]/case-view";
import { FILE_LINK_SECONDS, WORKSPACE_BUCKET } from "@/lib/documents/rules";
import { GET } from "./route";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const CASE = id(3);
const FILE = id(6);
const PATH = `${SCHOOL}/case/${CASE}/${FILE}.pdf`;
const w = CASE_COPY;

type Answer = { data?: unknown; error?: unknown };

function signedIn(answers: { onTeam?: Answer; files?: Answer; aal?: "aal1" | "aal2" } = {}, userId = `u-${Math.random()}`) {
  const supabase = createMockSupabase({
    user: { id: userId },
    aal: answers.aal,
    responses: {
      "rpc.is_rahat_team": answers.onTeam ?? { data: true },
      "rpc.case_rows": answers.files ?? { data: [{ file_id: id(7), storage_path: `${SCHOOL}/case/${CASE}/${id(7)}.jpg` }, { file_id: FILE, storage_path: PATH }] },
    },
  });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "cookie" });
  return { supabase, userId };
}

const get = (file = FILE, query = `?case=${CASE}`) => GET(new Request(`http://localhost/api/team/files/${file}${query}`), { params: Promise.resolve({ fileId: file }) });
/** What the member reads in the tab the link opened: plain words, never JSON. */
const body = async (res: Response) => {
  expect(res.headers.get("Content-Type")).toBe("text/plain; charset=utf-8");
  expect(res.headers.get("Cache-Control")).toBe("private, no-store");
  return res.text();
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockSignedUrl.mockResolvedValue({ data: { signedUrl: "https://storage.test/signed?token=abc" }, error: null });
  mockAdmin.mockReturnValue({ storage: { from: (name: string) => (mockBucket(name), { createSignedUrl: mockSignedUrl }) } });
});

describe("GET /api/team/files/[fileId]", () => {
  it("sends a member of the team to a ten-minute link to the place the case recorded, and stores nothing in the browser", async () => {
    const { supabase } = signedIn();
    const res = await get(FILE.toUpperCase(), `?case=${CASE.toUpperCase()}`);
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("https://storage.test/signed?token=abc");
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.headers.get("referrer-policy")).toBe("no-referrer");
    expect(mockBucket).toHaveBeenCalledWith(WORKSPACE_BUCKET);
    expect(mockSignedUrl).toHaveBeenCalledWith(PATH, FILE_LINK_SECONDS);
    expect(FILE_LINK_SECONDS).toBe(600);
    // The case's own files, through the team's function, and never a table.
    expect(supabase.callsFor("rpc.case_rows").map((c) => c.args[0])).toEqual([{ p_table: "case_files", p_case: CASE }]);
    expect(supabase.calls.map((c) => c.table)).toEqual(["rpc.is_rahat_team", "rpc.case_rows"]);
  });

  it("asks a signed-out person to sign in", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    const res = await get();
    expect(res.status).toBe(401);
    expect(await body(res)).toBe(w.refusals.signIn);
    expect(mockAdmin).not.toHaveBeenCalled();
  });

  it("tells anyone not on the Rahat team the page doesn't exist, before the case is read or storage asked", async () => {
    const { supabase } = signedIn({ onTeam: { data: false } });
    const res = await get();
    expect(res.status).toBe(404);
    expect(await body(res)).toBe(w.refusals.notFound);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(supabase.calls.map((c) => c.table)).toEqual(["rpc.is_rahat_team"]);
    expect(mockAdmin).not.toHaveBeenCalled();
  });

  it("tells a Rahat team member who has not typed the authenticator app's code after the password that the page doesn't exist, and makes no link (#1003)", async () => {
    const { supabase } = signedIn({ aal: "aal1" });
    const res = await get();
    expect(res.status).toBe(404);
    expect(await body(res)).toBe(w.refusals.notFound);
    expect(supabase.callsFor("rpc.case_rows")).toEqual([]);
    expect(mockAdmin).not.toHaveBeenCalled();
  });

  it("lets a Rahat team member who typed the code in and calls with their sign-in token, not a cookie, have the link (#1003)", async () => {
    const userId = `u-${Math.random()}`;
    const supabase = createMockSupabase({
      user: { id: userId },
      responses: { "rpc.is_rahat_team": { data: true }, "rpc.case_rows": { data: [{ file_id: FILE, storage_path: PATH }] } },
    });
    // A client made for a token holds no stored sign-in: its claims are read from the token it was given.
    supabase.auth.getClaims = vi.fn(async (jwt?: string) => (jwt === "the-token" ? { data: { claims: { aal: "aal2" } }, error: null } : { data: null, error: null })) as never;
    mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "bearer", token: "the-token" });
    const res = await get();
    expect(res.status).toBe(303);
    expect(supabase.auth.getClaims).toHaveBeenCalledWith("the-token");
  });

  it("answers an address that names no file or no case the same way, reading nothing", async () => {
    const { supabase } = signedIn();
    for (const [file, query] of [
      ["not-an-id", `?case=${CASE}`],
      [FILE, ""],
      [FILE, "?case=../other"],
      [FILE, `?school=${SCHOOL}`],
    ] as const) {
      const res = await get(file, query);
      expect(res.status, `${file}${query}`).toBe(404);
      expect(await body(res)).toBe(w.refusals.notFound);
    }
    expect(supabase.calls).toEqual([]);
    expect(mockAdmin).not.toHaveBeenCalled();
  });

  it("says a file is not in this case file when the case does not hold it, and makes no link", async () => {
    signedIn({ files: { data: [{ file_id: id(7), storage_path: `${SCHOOL}/case/${CASE}/${id(7)}.jpg` }] } });
    const other = await get();
    expect(other.status).toBe(404);
    expect(await body(other)).toBe(w.file.gone);
    signedIn({ files: { data: [] } });
    expect((await get()).status).toBe(404);
    expect(mockAdmin).not.toHaveBeenCalled();
  });

  it("says so when the database or storage cannot answer, and never guesses a place", async () => {
    signedIn({ onTeam: { error: { message: "down" } } });
    const who = await get();
    expect(who.status).toBe(502);
    expect(await body(who)).toBe(w.file.failed);

    signedIn({ files: { error: { code: "42501", hint: "case_team_only", message: "the case file is the Rahat team's" } } });
    expect((await get()).status).toBe(502);
    expect(mockAdmin).not.toHaveBeenCalled();

    signedIn();
    mockSignedUrl.mockResolvedValue({ data: null, error: { message: "no" } });
    const link = await get();
    expect(link.status).toBe(502);
    expect(await body(link)).toBe(w.file.failed);
  });

  it("keeps one member to a steady pace, and does not count a read that failed against them", async () => {
    const { userId } = signedIn({}, "steady-member");
    for (let i = 0; i < 60; i++) expect((await get()).status).toBe(303);
    const over = await get();
    expect(over.status).toBe(429);
    expect(await body(over)).toBe(w.file.tooMany);
    expect(Number(over.headers.get("retry-after"))).toBeGreaterThanOrEqual(1);

    signedIn({ files: { error: { message: "down" } } }, "unlucky-member");
    for (let i = 0; i < 70; i++) expect((await get()).status).toBe(502);
    expect(userId).toBe("steady-member");
  });
});
