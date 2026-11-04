import { beforeEach, describe, expect, it, vi } from "vitest";
import { BAR_WORDS } from "@/lib/agent/bar-words";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";

const { mockResolveApiSession } = vi.hoisted(() => ({ mockResolveApiSession: vi.fn() }));
vi.mock("@/lib/supabase/api-session", () => ({ resolveApiSession: mockResolveApiSession }));

import { GET } from "./route";

const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";
const CHAT = "cccccccc-0000-4000-8000-000000000001";

const req = (query: string) => new Request(`http://localhost/api/parent/rahat/chat?${query}`);

beforeEach(() => {
  vi.clearAllMocks();
});

describe("GET /api/parent/rahat/chat", () => {
  it("reads a parent's chat back on the parent side of that school, under their own sign-in", async () => {
    const supabase = createMockSupabase({
      user: { id: "parent-1" },
      responses: {
        "rahat_chats.select": { data: { id: CHAT, title: "Aarav's Section" }, error: null },
        "rahat_messages.select": { data: [{ author: "person", body: "Which Section is Aarav in?", run_id: null }], error: null },
        "rahat_runs.select": { data: [], error: null },
      },
    });
    mockResolveApiSession.mockResolvedValue({ supabase, user: { id: "parent-1" }, via: "cookie" });
    const res = await GET(req(`schoolId=${SCHOOL}&chatId=${CHAT}`));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, chat: { id: CHAT, messages: [{ author: "person", body: "Which Section is Aarav in?" }] } });
    const filters = supabase.callsFor("rahat_chats").filter((c) => c.method === "eq").map((c) => c.args);
    expect(filters).toEqual([
      ["id", CHAT],
      ["school_id", SCHOOL],
      ["side", "parent"],
    ]);
  });

  it("asks a signed-out person to sign in, and refuses an address that is not a chat", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    const signedOut = await GET(req(`schoolId=${SCHOOL}&chatId=${CHAT}`));
    expect(signedOut.status).toBe(401);
    expect(await signedOut.json()).toEqual({ ok: false, error: BAR_WORDS.signIn });
    mockResolveApiSession.mockResolvedValue({ supabase: createMockSupabase({ user: { id: "parent-1" } }), user: { id: "parent-1" }, via: "cookie" });
    expect((await GET(req(`schoolId=dev-school&chatId=${CHAT}`))).status).toBe(400);
    expect((await GET(req(`schoolId=${SCHOOL}`))).status).toBe(400);
  });

  it("reads a chat at any school of the family's when the Your chats page names none", async () => {
    const supabase = createMockSupabase({ user: { id: "parent-1" }, responses: { "rahat_chats.select": { data: null, error: null } } });
    mockResolveApiSession.mockResolvedValue({ supabase, user: { id: "parent-1" }, via: "cookie" });
    expect((await GET(req(`chatId=${CHAT}`))).status).toBe(404);
    const filters = supabase.callsFor("rahat_chats").filter((c) => c.method === "eq").map((c) => c.args);
    expect(filters).toEqual([
      ["id", CHAT],
      ["side", "parent"],
    ]);
  });

  it("says a chat has gone when the parent has no confirmed child there any more", async () => {
    const supabase = createMockSupabase({ user: { id: "parent-1" }, responses: { "rahat_chats.select": { data: null, error: null } } });
    mockResolveApiSession.mockResolvedValue({ supabase, user: { id: "parent-1" }, via: "cookie" });
    const res = await GET(req(`schoolId=${SCHOOL}&chatId=${CHAT}`));
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ ok: false, error: BAR_WORDS.refused.no_chat });
  });
});
