import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * A parent's own memory, with the session and next/server's after() mocked.
 * Who keeps a diary where and about which child is the database's rule
 * (proven in the tenant-isolation suite); here: the checks that come first,
 * the calls, the refusals with their status, and the copy after the answer.
 */

const { mockResolveApiSession, afterWork } = vi.hoisted(() => ({
  mockResolveApiSession: vi.fn(),
  afterWork: [] as Array<() => unknown>,
}));
vi.mock("@/lib/supabase/api-session", () => ({ resolveApiSession: mockResolveApiSession }));
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: (work: () => unknown) => afterWork.push(work),
}));

import { GET, POST } from "./route";
import { DELETE, PATCH } from "./[entryId]/route";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const CHILD = id(2);
const KEY = id(5);
const ENTRY = id(6);

function signedIn(responses: MockResponses = {}, userId = `p-${Math.random()}`) {
  const supabase = createMockSupabase({ user: { id: userId }, responses });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "bearer" });
  return supabase;
}

const post = (body: unknown) =>
  new Request("http://localhost/api/parent/memory", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const patch = (body: unknown) =>
  new Request(`http://localhost/api/parent/memory/${ENTRY}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const params = (entryId = ENTRY) => ({ params: Promise.resolve({ entryId }) });

beforeEach(() => {
  vi.clearAllMocks();
  afterWork.length = 0;
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("GET /api/parent/memory", () => {
  it("401s when signed out", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    expect((await GET(new Request(`http://localhost/api/parent/memory?schoolId=${SCHOOL}`))).status).toBe(401);
  });

  it("lists the parent's own diary on the parent side, every version when asked", async () => {
    const supabase = signedIn({ "rpc.my_memory_list": { data: [{ entry_id: ENTRY }] } });
    const res = await GET(new Request(`http://localhost/api/parent/memory?schoolId=${SCHOOL}&all=1`));
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await res.json()).toEqual({ ok: true, entries: [{ entry_id: ENTRY }] });
    expect(supabase.callsFor("rpc.my_memory_list")[0]!.args[0]).toEqual({ s: SCHOOL, p_side: "parent", p_all: true });
  });

  it("answers the parent's own entries about one of their children", async () => {
    const supabase = signedIn({ "rpc.memory_about": { data: [] } });
    const res = await GET(new Request(`http://localhost/api/parent/memory?schoolId=${SCHOOL}&studentId=${CHILD}`));
    expect(await res.json()).toEqual({ ok: true, entries: [] });
    expect(supabase.callsFor("rpc.memory_about")[0]!.args[0]).toEqual({ s: SCHOOL, p_student: CHILD });
  });

  it("says couldn't reach, never an empty list, when the read fails", async () => {
    signedIn({ "rpc.my_memory_list": { error: { message: "down" } } });
    const res = await GET(new Request(`http://localhost/api/parent/memory?schoolId=${SCHOOL}`));
    expect(res.status).toBe(502);
  });
});

describe("POST /api/parent/memory", () => {
  const entry = { schoolId: SCHOOL, key: KEY, kind: "preference", body: " Calls after 6 pm, please. ", studentId: CHILD };

  it("writes a parent-side entry and copies it after the answer", async () => {
    const supabase = signedIn({ "rpc.remember": { data: ENTRY } });
    const res = await POST(post(entry));
    expect(await res.json()).toEqual({ ok: true, id: ENTRY });
    expect(supabase.callsFor("rpc.remember")[0]!.args[0]).toMatchObject({
      s: SCHOOL,
      p_key: KEY,
      p_side: "parent",
      p_kind: "preference",
      p_body: "Calls after 6 pm, please.",
      p_student: CHILD,
      p_due_on: null,
      p_section: null,
    });
    expect(afterWork).toHaveLength(1);
  });

  it("refuses a promise, a bad date or empty words before asking the database", async () => {
    const supabase = signedIn();
    expect((await POST(post({ ...entry, kind: "commitment" }))).status).toBe(400);
    expect((await POST(post({ ...entry, aboutOn: "30-10-2026" }))).status).toBe(400);
    expect((await POST(post({ ...entry, body: "   " }))).status).toBe(400);
    expect((await POST(post({ ...entry, studentId: "someone" }))).status).toBe(403);
    expect(supabase.calls).toHaveLength(0);
  });

  it("answers the database's refusal with its status", async () => {
    signedIn({ "rpc.remember": { error: { code: "42501", hint: "memory_out_of_reach" } } });
    const res = await POST(post(entry));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ ok: false, error: "You can't write about this child or application." });
    expect(afterWork).toHaveLength(0);
  });
});

describe("PATCH and DELETE /api/parent/memory/[entryId]", () => {
  it("corrects an entry with a new version", async () => {
    const supabase = signedIn({ "rpc.correct_memory": { data: id(8) } });
    const res = await PATCH(patch({ action: "correct", key: KEY, body: "Calls after 7 pm." }), params());
    expect(await res.json()).toEqual({ ok: true, id: id(8) });
    expect(supabase.callsFor("rpc.correct_memory")[0]!.args[0]).toEqual({
      p_entry: ENTRY,
      p_key: KEY,
      p_body: "Calls after 7 pm.",
      p_about_on: null,
      p_due_on: null,
    });
    expect(afterWork).toHaveLength(1);
  });

  it("closes an entry from a day, or opens it again", async () => {
    const supabase = signedIn();
    expect((await PATCH(patch({ action: "close", until: "2026-11-01" }), params())).status).toBe(200);
    expect((await PATCH(patch({ action: "close", until: null }), params())).status).toBe(200);
    expect(supabase.callsFor("rpc.close_memory").map((c) => c.args[0])).toEqual([
      { p_entry: ENTRY, p_until: "2026-11-01" },
      { p_entry: ENTRY, p_until: null },
    ]);
  });

  it("refuses an unknown action and an id that is not one", async () => {
    signedIn();
    expect((await PATCH(patch({ action: "share" }), params())).status).toBe(400);
    expect((await PATCH(patch({ action: "close", until: null }), params("x"))).status).toBe(404);
  });

  it("deletes an entry for good and removes its copies after the answer", async () => {
    const supabase = signedIn({
      "personal_memory.select": { data: { school_id: SCHOOL, side: "parent", owner_user_id: "p" } },
      "rpc.forget_memory": { data: [ENTRY] },
    });
    const res = await DELETE(new Request(`http://localhost/api/parent/memory/${ENTRY}`, { method: "DELETE" }), params());
    expect(await res.json()).toEqual({ ok: true });
    expect(supabase.callsFor("rpc.forget_memory")).toHaveLength(1);
    expect(afterWork).toHaveLength(1);
  });

  it("answers someone else's entry as not theirs", async () => {
    signedIn({ "personal_memory.select": { data: null } });
    const res = await DELETE(new Request(`http://localhost/api/parent/memory/${ENTRY}`, { method: "DELETE" }), params());
    expect(res.status).toBe(403);
  });
});
