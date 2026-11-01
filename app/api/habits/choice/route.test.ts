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

function signedIn(responses: MockResponses = {}, userId = `t-${Math.random()}`) {
  const supabase = createMockSupabase({ user: { id: userId }, responses });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "cookie" });
  return supabase;
}

const req = (body: unknown) =>
  new Request("http://localhost/api/habits/choice", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("POST /api/habits/choice", () => {
  it("401s when signed out", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    expect((await POST(req({ schoolId: SCHOOL, control: "home.another_class", value: SECTION }))).status).toBe(401);
  });

  it("keeps the person's choice on a known control", async () => {
    const supabase = signedIn({ "rpc.remember_choice": { data: null, error: null } });
    const res = await POST(req({ schoolId: SCHOOL, control: "admissions.filters", value: { class: SECTION, status: "submitted" } }));
    expect(res.status).toBe(200);
    expect(supabase.callsFor("rpc.remember_choice")).toEqual([
      {
        table: "rpc.remember_choice",
        method: "rpc",
        args: [{ p_school_id: SCHOOL, p_control: "admissions.filters", p_value: { class: SECTION, status: "submitted" } }],
      },
    ]);
  });

  it("resets the choice when the value is null", async () => {
    const supabase = signedIn({ "rpc.remember_choice": { data: null, error: null } });
    expect((await POST(req({ schoolId: SCHOOL, control: "admissions.filters", value: null }))).status).toBe(200);
    expect(supabase.callsFor("rpc.remember_choice")[0]!.args).toEqual([
      { p_school_id: SCHOOL, p_control: "admissions.filters", p_value: null },
    ]);
  });

  it("400s, and writes nothing, for an unknown control, a missing value, a big value or a body that is not JSON", async () => {
    const supabase = signedIn();
    for (const body of [
      { schoolId: SCHOOL, control: "anything.else", value: SECTION },
      { schoolId: SCHOOL, control: "home.another_class" },
      { schoolId: "sunrise", control: "home.another_class", value: SECTION },
      { schoolId: SCHOOL, control: "home.another_class", value: "x".repeat(3000) },
      "not json",
    ]) {
      expect((await POST(req(body))).status).toBe(400);
    }
    expect(supabase.callsFor("rpc.remember_choice")).toEqual([]);
  });

  it("answers 403 for a school the person is not staff of without logging it, and 502 for any other failure", async () => {
    signedIn({ "rpc.remember_choice": { data: null, error: { code: "42501", message: "not staff" } } });
    expect((await POST(req({ schoolId: SCHOOL, control: "home.another_class", value: SECTION }))).status).toBe(403);
    expect(console.error).not.toHaveBeenCalled();
    signedIn({ "rpc.remember_choice": { data: null, error: { code: "57014", message: "timeout" } } });
    const res = await POST(req({ schoolId: SCHOOL, control: "home.another_class", value: SECTION }));
    expect(res.status).toBe(502);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(console.error).toHaveBeenCalled();
  });
});
