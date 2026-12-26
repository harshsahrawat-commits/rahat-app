// Rahat's records of a chat as the database gives them back (records.ts). The bar judges a child's name by the message
// it came in, typed or spoken (the review of #1636), so a person's message read back from the database must still say
// it was typed; the socket's own tests keep the records in memory and never read this code.
import { describe, expect, it, vi } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import { supabaseRecords } from "./records";

vi.mock("server-only", () => ({}));

describe("a chat's messages read back from the database", () => {
  it("says a person's message was typed when its parts hold the typed mark, and spoken when they do not", async () => {
    const db = createMockSupabase({
      responses: {
        "rahat_messages.select": {
          data: [
            { author: "person", body: "Mark Mohammad absent today", parts: [{ type: "typed" }], run_id: "run-1" },
            { author: "rahat", body: "Which Section is Mohammad in?", parts: [], run_id: "run-1" },
            { author: "person", body: "4-A", parts: [], run_id: "run-2" },
            { author: "person", body: "yes", parts: null, run_id: "run-3" },
          ],
          error: null,
        },
        "rahat_runs.select": { data: [{ id: "run-1", effort: "medium" }], error: null },
      },
    });
    const messages = await supabaseRecords(db as never).history("chat-1");
    expect(messages.map((m) => ({ author: m.author, body: m.body, typed: m.typed }))).toEqual([
      { author: "person", body: "Mark Mohammad absent today", typed: true },
      { author: "rahat", body: "Which Section is Mohammad in?", typed: undefined },
      { author: "person", body: "4-A", typed: false },
      { author: "person", body: "yes", typed: false },
    ]);
  });

  it("says which conversation a prepared reply's question was about, by the id kept beside it", async () => {
    const id = "eeeeeeee-0000-4000-8000-000000000001";
    const db = createMockSupabase({
      responses: {
        "rahat_messages.select": {
          data: [
            { author: "person", body: "Prepare my reply to this message.", parts: [{ type: "about", requestId: id }], run_id: "run-1" },
            { author: "person", body: "try again", parts: [{ type: "about", requestId: "not an id" }], run_id: "run-2" },
          ],
          error: null,
        },
        "rahat_runs.select": { data: [], error: null },
      },
    });
    expect((await supabaseRecords(db as never).history("chat-1")).map((m) => m.about)).toEqual([id, undefined]);
  });
});
