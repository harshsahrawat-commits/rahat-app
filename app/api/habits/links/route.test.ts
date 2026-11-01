import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

const { mockResolveApiSession } = vi.hoisted(() => ({
  mockResolveApiSession: vi.fn(),
}));
vi.mock("@/lib/supabase/api-session", () => ({
  resolveApiSession: mockResolveApiSession,
}));

import { POST } from "./route";

const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";
const SECTION = "1f0c2a4e-5b6d-4e7f-8a9b-0c1d2e3f4a5b";
const ROW = "2a0c2a4e-5b6d-4e7f-8a9b-0c1d2e3f4a5b";

function signedIn(responses: MockResponses = {}, userId = `t-${Math.random()}`) {
  const supabase = createMockSupabase({ user: { id: userId }, responses });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "cookie" });
  return supabase;
}

const req = (body: unknown) =>
  new Request("http://localhost/api/habits/links", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

const pinRegister = { action: "pin", schoolId: SCHOOL, screen: "/sections/[sectionId]/attendance", subjectKind: "section", subjectId: SECTION };

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("POST /api/habits/links", () => {
  it("401s when signed out", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    expect((await POST(req(pinRegister))).status).toBe(401);
  });

  it("pins the page, and the record it is about", async () => {
    const supabase = signedIn({ "rpc.pin_page": { data: ROW, error: null } });
    const res = await POST(req(pinRegister));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(supabase.callsFor("rpc.pin_page")[0]!.args).toEqual([
      { p_school_id: SCHOOL, p_screen: "/sections/[sectionId]/attendance", p_subject_kind: "section", p_subject_id: SECTION },
    ]);
  });

  it("pins a page about nothing without a record", async () => {
    const supabase = signedIn({ "rpc.pin_page": { data: ROW, error: null } });
    expect((await POST(req({ action: "pin", schoolId: SCHOOL, screen: "/your-class", subjectKind: null, subjectId: null }))).status).toBe(200);
    expect(supabase.callsFor("rpc.pin_page")[0]!.args).toEqual([
      { p_school_id: SCHOOL, p_screen: "/your-class", p_subject_kind: undefined, p_subject_id: undefined },
    ]);
  });

  it("unpins a pin, and takes a suggestion away by putting it back", async () => {
    const supabase = signedIn({
      "rpc.unpin_page": { data: null, error: null },
      "rpc.put_it_back": { data: null, error: null },
    });
    expect((await POST(req({ action: "unpin", id: ROW }))).status).toBe(200);
    expect((await POST(req({ action: "remove", id: ROW }))).status).toBe(200);
    expect(supabase.callsFor("rpc.unpin_page")[0]!.args).toEqual([{ p_pin: ROW }]);
    expect(supabase.callsFor("rpc.put_it_back")[0]!.args).toEqual([{ p_change: ROW }]);
  });

  it("400s, and writes nothing, for anything that is not a page Quick links can hold or a change they know", async () => {
    const supabase = signedIn();
    for (const body of [
      { ...pinRegister, schoolId: "sunrise" },
      { ...pinRegister, screen: `/students/${SECTION}` },
      { ...pinRegister, subjectKind: "pupil" },
      { ...pinRegister, subjectId: null },
      { action: "pin", schoolId: SCHOOL, screen: "/", subjectKind: null, subjectId: null },
      { action: "pin", schoolId: SCHOOL, screen: "/admin/[area]", subjectKind: null, subjectId: null },
      { action: "unpin", id: "1" },
      { action: "remove" },
      { action: "forget", id: ROW },
      "not json",
    ]) {
      expect((await POST(req(body))).status, JSON.stringify(body)).toBe(400);
    }
    expect(supabase.calls.filter((c) => c.method === "rpc")).toEqual([]);
  });

  it("answers 409 with four pins already, 403 for what is not the person's, logging neither", async () => {
    signedIn({ "rpc.pin_page": { data: null, error: { code: "23514", hint: "habits_four_pins", message: "four" } } });
    const full = await POST(req(pinRegister));
    expect(full.status).toBe(409);
    expect(await full.json()).toEqual({ ok: false, error: "full" });
    signedIn({ "rpc.unpin_page": { data: null, error: { code: "42501", hint: "habits_not_yours", message: "not yours" } } });
    expect((await POST(req({ action: "unpin", id: ROW }))).status).toBe(403);
    expect(console.error).not.toHaveBeenCalled();
  });

  it("answers 502 and logs any other failure, never caching the answer", async () => {
    signedIn({ "rpc.put_it_back": { data: null, error: { code: "57014", message: "timeout" } } });
    const res = await POST(req({ action: "remove", id: ROW }));
    expect(res.status).toBe(502);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(console.error).toHaveBeenCalled();
  });

  it("429s after 30 changes in a minute from one person", async () => {
    signedIn({ "rpc.unpin_page": { data: null, error: null } }, "busy-person");
    for (let i = 0; i < 30; i++) expect((await POST(req({ action: "unpin", id: ROW }))).status).toBe(200);
    const res = await POST(req({ action: "unpin", id: ROW }));
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBeTruthy();
  });
});
