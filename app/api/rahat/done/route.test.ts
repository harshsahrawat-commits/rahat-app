import { beforeEach, describe, expect, it, vi } from "vitest";
import { BAR_WORDS } from "@/lib/agent/bar-words";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

const { mockStaffForAction } = vi.hoisted(() => ({ mockStaffForAction: vi.fn() }));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));

import { GET } from "./route";

const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";
const req = (query: string) => new Request(`http://localhost/api/rahat/done?${query}`);

function staff(responses: MockResponses) {
  const supabase = createMockSupabase({ user: { id: "teacher-1" }, responses });
  mockStaffForAction.mockResolvedValue({ ok: true, actor: { supabase, schoolId: SCHOOL, slug: "dev-school", staffId: "staff-1", role: "teacher", fullName: null, codes: [] } });
  return supabase;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("GET /api/rahat/done", () => {
  it("lists what Rahat did for a member of staff at the school in the address, private and never cached", async () => {
    const supabase = staff({
      "rahat_steps.select": {
        data: [{ id: "step-1", run_id: "run-1", summary: "Added to your diary: Call Aarav's mother", done_at: "2026-11-04T10:00:00Z", undo_outcome: null, cannot_undo: false }],
        error: null,
      },
      "rahat_runs.select": { data: [{ id: "run-1", side: "staff", chat_id: "chat-1" }], error: null },
      "rahat_chats.select": { data: [{ id: "chat-1", title: "Remind me" }], error: null },
    });
    const res = await GET(req("school=dev-school"));
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await res.json()).toEqual({
      ok: true,
      changes: [
        {
          stepId: "step-1",
          summary: "Added to your diary: Call Aarav's mother",
          doneAt: "2026-11-04T10:00:00Z",
          undo: null,
          cannotUndo: false,
          chat: { id: "chat-1", title: "Remind me" },
        },
      ],
    });
    expect(mockStaffForAction).toHaveBeenCalledWith("dev-school");
    expect(supabase.callsFor("rahat_steps")).toContainEqual(expect.objectContaining({ method: "eq", args: ["school_id", SCHOOL] }));
  });

  it("refuses no school, a signed-out person and someone not on the staff, and says when the read failed", async () => {
    expect((await GET(req(""))).status).toBe(400);
    mockStaffForAction.mockResolvedValueOnce({ ok: false, refusal: "sign_in" });
    expect((await GET(req("school=dev-school"))).status).toBe(401);
    mockStaffForAction.mockResolvedValueOnce({ ok: false, refusal: "not_staff" });
    expect((await GET(req("school=dev-school"))).status).toBe(403);
    staff({ "rahat_steps.select": { data: null, error: { message: "timeout" } } });
    const failed = await GET(req("school=dev-school"));
    expect(failed.status).toBe(502);
    expect(await failed.json()).toEqual({ ok: false, error: BAR_WORDS.unreachable });
  });
});
