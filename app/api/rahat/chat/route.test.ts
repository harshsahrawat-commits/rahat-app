import { beforeEach, describe, expect, it, vi } from "vitest";
import { BAR_WORDS } from "@/lib/agent/bar-words";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

const { mockStaffForAction } = vi.hoisted(() => ({ mockStaffForAction: vi.fn() }));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));

import { GET } from "./route";

const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";
const CHAT = "cccccccc-0000-4000-8000-000000000001";

const req = (query: string) => new Request(`http://localhost/api/rahat/chat?${query}`);

function staff(responses: MockResponses) {
  const supabase = createMockSupabase({ user: { id: "teacher-1" }, responses });
  mockStaffForAction.mockResolvedValue({ ok: true, actor: { supabase, schoolId: SCHOOL, slug: "dev-school", staffId: "staff-1", role: "teacher", fullName: null, codes: [] } });
  return supabase;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("GET /api/rahat/chat", () => {
  it("reads a member of staff's chat back in the school in the address, private and never cached", async () => {
    const supabase = staff({
      "rahat_chats.select": { data: { id: CHAT, title: "Who was absent" }, error: null },
      "rahat_messages.select": { data: [{ author: "person", body: "Who was absent?", run_id: null }], error: null },
      "rahat_runs.select": { data: [], error: null },
    });
    const res = await GET(req(`school=dev-school&chatId=${CHAT}`));
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await res.json()).toEqual({ ok: true, chat: { id: CHAT, title: "Who was absent", messages: [{ author: "person", body: "Who was absent?", stopped: false }] } });
    expect(mockStaffForAction).toHaveBeenCalledWith("dev-school");
    expect(supabase.callsFor("rahat_chats")).toContainEqual(expect.objectContaining({ method: "eq", args: ["side", "staff"] }));
  });

  it("says a chat has gone when it is not the person's here", async () => {
    staff({ "rahat_chats.select": { data: null, error: null } });
    const res = await GET(req(`school=dev-school&chatId=${CHAT}`));
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ ok: false, error: BAR_WORDS.refused.no_chat });
  });

  it("refuses an address that is not a chat before reading anything", async () => {
    expect((await GET(req("school=dev-school&chatId=chat-1"))).status).toBe(400);
    expect((await GET(req(`chatId=${CHAT}`))).status).toBe(400);
    expect(mockStaffForAction).not.toHaveBeenCalled();
  });

  it("answers a signed-out person, someone not on the staff and a failed read in words", async () => {
    mockStaffForAction.mockResolvedValueOnce({ ok: false, refusal: "sign_in" });
    expect((await GET(req(`school=dev-school&chatId=${CHAT}`))).status).toBe(401);
    mockStaffForAction.mockResolvedValueOnce({ ok: false, refusal: "not_staff" });
    const notStaff = await GET(req(`school=dev-school&chatId=${CHAT}`));
    expect(notStaff.status).toBe(403);
    expect(await notStaff.json()).toEqual({ ok: false, error: BAR_WORDS.notYours });
    staff({ "rahat_chats.select": { data: null, error: { message: "timeout" } } });
    const failed = await GET(req(`school=dev-school&chatId=${CHAT}`));
    expect(failed.status).toBe(502);
    expect(await failed.json()).toEqual({ ok: false, error: BAR_WORDS.unreachable });
  });
});
