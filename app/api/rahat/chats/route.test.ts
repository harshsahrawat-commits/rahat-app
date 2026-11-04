import { beforeEach, describe, expect, it, vi } from "vitest";
import { BAR_WORDS } from "@/lib/agent/bar-words";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

const { mockStaffForAction } = vi.hoisted(() => ({ mockStaffForAction: vi.fn() }));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));

import { GET } from "./route";

const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";
const req = (query: string) => new Request(`http://localhost/api/rahat/chats?${query}`);

function staff(responses: MockResponses) {
  const supabase = createMockSupabase({ user: { id: "teacher-1" }, responses });
  mockStaffForAction.mockResolvedValue({ ok: true, actor: { supabase, schoolId: SCHOOL, slug: "dev-school", staffId: "staff-1", role: "teacher", fullName: null, codes: [] } });
  return supabase;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("GET /api/rahat/chats", () => {
  it("lists a member of staff's chats at the school in the address, private and never cached", async () => {
    const supabase = staff({ "rahat_chats.select": { data: [{ id: "chat-1", title: "Who was absent", school_id: SCHOOL, last_message_at: "2026-11-04T08:00:00Z" }], error: null } });
    const res = await GET(req("school=dev-school"));
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await res.json()).toEqual({ ok: true, chats: [{ id: "chat-1", title: "Who was absent", schoolId: SCHOOL, lastMessageAt: "2026-11-04T08:00:00Z" }] });
    expect(mockStaffForAction).toHaveBeenCalledWith("dev-school");
    expect(supabase.callsFor("rahat_chats")).toContainEqual(expect.objectContaining({ method: "eq", args: ["school_id", SCHOOL] }));
  });

  it("searches the chats' names and messages", async () => {
    const supabase = staff({ "rahat_messages.select": { data: [], error: null }, "rahat_chats.select": { data: [], error: null } });
    await GET(req("school=dev-school&q=Aarav"));
    expect(supabase.callsFor("rahat_messages")).toContainEqual(expect.objectContaining({ method: "ilike", args: ["body", "%Aarav%"] }));
  });

  it("refuses no school or a search too long, a signed-out person and someone not on the staff, and says when the read failed", async () => {
    expect((await GET(req(""))).status).toBe(400);
    staff({});
    expect((await GET(req(`school=dev-school&q=${"a".repeat(201)}`))).status).toBe(400);
    mockStaffForAction.mockResolvedValueOnce({ ok: false, refusal: "sign_in" });
    expect((await GET(req("school=dev-school"))).status).toBe(401);
    mockStaffForAction.mockResolvedValueOnce({ ok: false, refusal: "not_staff" });
    expect((await GET(req("school=dev-school"))).status).toBe(403);
    staff({ "rahat_chats.select": { data: null, error: { message: "timeout" } } });
    const failed = await GET(req("school=dev-school"));
    expect(failed.status).toBe(502);
    expect(await failed.json()).toEqual({ ok: false, error: BAR_WORDS.unreachable });
  });
});
