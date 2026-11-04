import { beforeEach, describe, expect, it, vi } from "vitest";
import { BAR_WORDS } from "@/lib/agent/bar-words";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";

const { mockResolveApiSession } = vi.hoisted(() => ({ mockResolveApiSession: vi.fn() }));
vi.mock("@/lib/supabase/api-session", () => ({ resolveApiSession: mockResolveApiSession }));

import { GET } from "./route";

const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";
const OTHER = "aaaaaaaa-0000-4000-8000-000000000002";
const req = (query = "") => new Request(`http://localhost/api/parent/rahat/chats?${query}`);

beforeEach(() => {
  vi.clearAllMocks();
});

describe("GET /api/parent/rahat/chats", () => {
  it("lists a parent's chats at every school of their children, on the parent side, each naming its school", async () => {
    const supabase = createMockSupabase({
      user: { id: "parent-1" },
      responses: {
        "rahat_chats.select": {
          data: [
            { id: "chat-1", title: "Aarav's Section", school_id: SCHOOL, last_message_at: "2026-11-04T08:00:00Z" },
            { id: "chat-2", title: "Diya's bus", school_id: OTHER, last_message_at: "2026-11-03T08:00:00Z" },
          ],
          error: null,
        },
      },
    });
    mockResolveApiSession.mockResolvedValue({ supabase, user: { id: "parent-1" }, via: "cookie" });
    const res = await GET(req());
    expect(res.status).toBe(200);
    expect(((await res.json()) as { chats: { schoolId: string }[] }).chats.map((c) => c.schoolId)).toEqual([SCHOOL, OTHER]);
    const filters = supabase.callsFor("rahat_chats").filter((c) => c.method === "eq").map((c) => c.args);
    expect(filters).toEqual([["side", "parent"]]);
  });

  it("asks a signed-out person to sign in", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    const res = await GET(req());
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ ok: false, error: BAR_WORDS.signIn });
  });
});
