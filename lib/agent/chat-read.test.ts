import { describe, expect, it } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { readChat } from "./chat-read";

const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";
const CHAT = "cccccccc-0000-4000-8000-000000000001";

function db(responses: MockResponses) {
  return createMockSupabase({ user: { id: "teacher-1" }, responses });
}

describe("readChat", () => {
  it("reads the chat in this school and side, its messages in order, and marks an answer cut off by leaving", async () => {
    const supabase = db({
      "rahat_chats.select": { data: { id: CHAT, title: "Who in 3-A was absent" }, error: null },
      "rahat_messages.select": {
        data: [
          { author: "person", body: "Who in 3-A was absent?", run_id: "run-1" },
          { author: "rahat", body: "Aarav Mehta.", run_id: "run-1" },
          { author: "person", body: "And 3-B?", run_id: "run-2" },
          { author: "rahat", body: "Two", run_id: "run-2" },
        ],
        error: null,
      },
      "rahat_runs.select": { data: [{ id: "run-1", outcome: "done" }, { id: "run-2", outcome: "cancelled" }], error: null },
    });
    const chat = await readChat(supabase as never, { schoolId: SCHOOL, side: "staff" }, CHAT);
    expect(chat).toEqual({
      id: CHAT,
      title: "Who in 3-A was absent",
      messages: [
        { author: "person", body: "Who in 3-A was absent?", stopped: false },
        { author: "rahat", body: "Aarav Mehta.", stopped: false },
        { author: "person", body: "And 3-B?", stopped: false },
        { author: "rahat", body: "Two", stopped: true },
      ],
    });
    const chatFilters = supabase.callsFor("rahat_chats").filter((c) => c.method === "eq").map((c) => c.args);
    expect(chatFilters).toEqual([
      ["id", CHAT],
      ["school_id", SCHOOL],
      ["side", "staff"],
    ]);
    expect(supabase.callsFor("rahat_messages")).toContainEqual(expect.objectContaining({ method: "order", args: ["n"] }));
  });

  it("answers null for a chat that is not the person's here, without reading its messages", async () => {
    const supabase = db({ "rahat_chats.select": { data: null, error: null } });
    expect(await readChat(supabase as never, { schoolId: SCHOOL, side: "parent" }, CHAT)).toBeNull();
    expect(supabase.callsFor("rahat_messages")).toEqual([]);
  });

  it("throws on a failed read rather than draw an empty chat", async () => {
    const supabase = db({
      "rahat_chats.select": { data: { id: CHAT, title: "A chat" }, error: null },
      "rahat_messages.select": { data: null, error: { message: "permission denied" } },
    });
    await expect(readChat(supabase as never, { schoolId: SCHOOL, side: "staff" }, CHAT)).rejects.toThrow("permission denied");
  });
});
