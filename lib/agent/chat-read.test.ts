import { describe, expect, it } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { containsPattern, linksIn, listChats, readChat, readDoneChanges, readWaitingCards, tookOver } from "./chat-read";

const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";
const CHAT = "cccccccc-0000-4000-8000-000000000001";

function db(responses: MockResponses) {
  return createMockSupabase({ user: { id: "teacher-1" }, responses });
}

describe("readChat", () => {
  it("reads the chat in this school and side, its messages in order, and marks an answer cut off by leaving", async () => {
    const supabase = db({
      "rahat_chats.select": { data: { id: CHAT, title: "Who in 3-A was absent", school_id: SCHOOL, started_at: "2026-11-04T02:42:00Z" }, error: null },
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
      schoolId: SCHOOL,
      startedAt: "2026-11-04T02:42:00Z",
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

  it("puts each card under the answer of its question, as it stands now, with an approved card's change", async () => {
    const card = (id: string, run: string | null, status: string, outcome: string | null = null) => ({
      id,
      run_id: run,
      tool: "add_to_diary",
      title: "Add to your diary",
      proposal: { words: "Call Aarav's mother", dueOn: "2026-11-06" },
      final: status === "approved" ? { words: "Call Aarav's mother", dueOn: "2026-11-06" } : null,
      edited: false,
      cannot_undo: false,
      status,
      outcome,
      outcome_reason: null,
      expires_at: "2026-11-11T02:42:00Z",
    });
    const supabase = db({
      "rahat_chats.select": { data: { id: CHAT, title: "Remind me", school_id: SCHOOL, started_at: "2026-11-04T02:42:00Z" }, error: null },
      "rahat_messages.select": {
        data: [
          { author: "person", body: "Remind me to call Aarav's mother on Friday", run_id: "run-1" },
          { author: "rahat", body: "Approve the card.", run_id: "run-1" },
          { author: "person", body: "And note that she prefers calls after 5", run_id: "run-2" },
          { author: "rahat", body: "Approve this one too.", run_id: "run-2" },
        ],
        error: null,
      },
      "rahat_runs.select": { data: [{ id: "run-1", outcome: "done" }, { id: "run-2", outcome: "done" }], error: null },
      "rahat_cards.select": { data: [card("card-1", "run-1", "approved", "done"), card("card-2", "run-2", "waiting"), card("card-3", null, "declined")], error: null },
      "rahat_steps.select": {
        data: [{ id: "step-9", card_id: "card-1", summary: "Added to your diary: Call Aarav's mother", done_at: "2026-11-04T02:43:00Z", undo_outcome: null }],
        error: null,
      },
    });
    const chat = await readChat(supabase as never, { schoolId: SCHOOL, side: "staff" }, CHAT, new Date("2026-11-04T02:50:00Z"));
    const rahat = chat!.messages.filter((m) => m.author === "rahat");
    expect(rahat[0].cards?.map((c) => [c.id, c.state, c.change?.stepId ?? null])).toEqual([["card-1", "done", "step-9"]]);
    // A card whose question has gone shows after the last answer.
    expect(rahat[1].cards?.map((c) => [c.id, c.state])).toEqual([
      ["card-2", "waiting"],
      ["card-3", "declined"],
    ]);
    expect(chat!.messages.filter((m) => m.author === "person").every((m) => m.cards === undefined)).toBe(true);
    expect(supabase.callsFor("rahat_cards")).toContainEqual(expect.objectContaining({ method: "eq", args: ["chat_id", CHAT] }));
    expect(supabase.callsFor("rahat_steps")).toContainEqual(expect.objectContaining({ method: "in", args: ["card_id", ["card-1"]] }));
  });

  it("puts a card Claude proposed before the backup took its question over under the backup's answer", async () => {
    const card = (id: string, run: string) => ({
      id,
      run_id: run,
      tool: "add_to_diary",
      title: "Add to your diary",
      proposal: { words: "Call Aarav's mother", dueOn: "2026-11-06" },
      final: null,
      edited: false,
      cannot_undo: false,
      status: "waiting",
      outcome: null,
      outcome_reason: null,
      expires_at: "2026-11-11T02:42:00Z",
    });
    const supabase = db({
      "rahat_chats.select": { data: { id: CHAT, title: "Remind me", school_id: SCHOOL, started_at: "2026-11-04T02:42:00Z" }, error: null },
      "rahat_messages.select": {
        data: [
          // The question is on Claude's run; the answer on the backup's, naming Claude's (socket.ts).
          { author: "person", body: "Remind me to call Aarav's mother on Friday", run_id: "run-claude", parts: [] },
          { author: "rahat", body: "Approve the card.", run_id: "run-backup", parts: [{ type: "step", callId: "toolu_1", tool: "add_to_diary", input: {}, output: {} }, { type: "took_over", runId: "run-claude" }] },
          { author: "person", body: "Thanks", run_id: "run-3", parts: [] },
          { author: "rahat", body: "You're welcome.", run_id: "run-3", parts: [] },
        ],
        error: null,
      },
      "rahat_runs.select": { data: [{ id: "run-claude", outcome: "unavailable" }, { id: "run-backup", outcome: "done" }, { id: "run-3", outcome: "done" }], error: null },
      "rahat_cards.select": { data: [card("card-1", "run-claude")], error: null },
    });
    const chat = await readChat(supabase as never, { schoolId: SCHOOL, side: "staff" }, CHAT, new Date("2026-11-04T02:50:00Z"));
    const rahat = chat!.messages.filter((m) => m.author === "rahat");
    expect(rahat[0].cards?.map((c) => c.id)).toEqual(["card-1"]);
    expect(rahat[1].cards).toBeUndefined();
    expect(tookOver([{ type: "link", href: "/x", title: "x" }, { type: "took_over", runId: "run-claude" }, { type: "took_over", runId: 7 }, null])).toEqual(["run-claude"]);
    expect(tookOver(null)).toEqual([]);
  });

  it("reads back the buttons an answer showed, never the tool calls, and only paths on Rahat's own site", async () => {
    const supabase = db({
      "rahat_chats.select": { data: { id: CHAT, title: "Anything to do?", school_id: SCHOOL, started_at: "2026-11-04T02:42:00Z" }, error: null },
      "rahat_messages.select": {
        data: [
          { author: "person", body: "Anything to do?", run_id: "run-1", parts: [] },
          {
            author: "rahat",
            body: "The trip form needs your Done.",
            run_id: "run-1",
            parts: [
              { type: "step", callId: "c1", tool: "family_notices", input: {}, output: { notices: [] } },
              { type: "link", href: "/parent/notices/n-1", title: "Open the notice: Trip forms" },
              { type: "link", href: "https://evil.example", title: "Another site" },
            ],
          },
        ],
        error: null,
      },
      "rahat_runs.select": { data: [{ id: "run-1", outcome: "done" }], error: null },
    });
    const chat = await readChat(supabase as never, { schoolId: SCHOOL, side: "parent" }, CHAT);
    expect(chat?.messages[1]).toEqual({ author: "rahat", body: "The trip form needs your Done.", stopped: false, links: [{ href: "/parent/notices/n-1", title: "Open the notice: Trip forms" }] });
    expect(JSON.stringify(chat)).not.toContain("family_notices");
    expect(linksIn(null)).toEqual([]);
    expect(linksIn([{ type: "link", href: 5, title: "x" }])).toEqual([]);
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

describe("readChat on the parent side's Your chats page", () => {
  it("leaves the school open when none is named, keeping the side", async () => {
    const supabase = db({ "rahat_chats.select": { data: null, error: null } });
    await readChat(supabase as never, { schoolId: null, side: "parent" }, CHAT);
    const filters = supabase.callsFor("rahat_chats").filter((c) => c.method === "eq").map((c) => c.args);
    expect(filters).toEqual([
      ["id", CHAT],
      ["side", "parent"],
    ]);
  });
});

describe("listChats", () => {
  const rows = [
    { id: "chat-1", title: "Who in 3-A was absent", school_id: SCHOOL, last_message_at: "2026-11-04T08:00:00Z" },
    { id: "chat-2", title: "Sports day notice", school_id: SCHOOL, last_message_at: "2026-11-03T08:00:00Z" },
    { id: "chat-3", title: "PTM slips", school_id: SCHOOL, last_message_at: "2026-11-01T08:00:00Z" },
  ];

  it("lists the person's chats at this school on this side, newest first", async () => {
    const supabase = db({ "rahat_chats.select": { data: rows, error: null } });
    const chats = await listChats(supabase as never, { schoolId: SCHOOL, side: "staff" });
    expect(chats.map((c) => c.id)).toEqual(["chat-1", "chat-2", "chat-3"]);
    expect(chats[0]).toEqual({ id: "chat-1", title: "Who in 3-A was absent", schoolId: SCHOOL, lastMessageAt: "2026-11-04T08:00:00Z" });
    const calls = supabase.callsFor("rahat_chats");
    expect(calls).toContainEqual(expect.objectContaining({ method: "eq", args: ["side", "staff"] }));
    expect(calls).toContainEqual(expect.objectContaining({ method: "eq", args: ["school_id", SCHOOL] }));
    expect(calls).toContainEqual(expect.objectContaining({ method: "order", args: ["last_message_at", { ascending: false }] }));
    expect(supabase.callsFor("rahat_messages")).toEqual([]);
  });

  it("finds the chats whose name or any message holds the words, in any case", async () => {
    const supabase = db({
      "rahat_messages.select": { data: [{ chat_id: "chat-3" }, { chat_id: "chat-3" }], error: null },
      "rahat_chats.select": { data: rows, error: null },
    });
    const chats = await listChats(supabase as never, { schoolId: null, side: "parent" }, "  sports  ");
    expect(chats.map((c) => c.id)).toEqual(["chat-2", "chat-3"]);
    expect(supabase.callsFor("rahat_messages")).toContainEqual(expect.objectContaining({ method: "ilike", args: ["body", "%sports%"] }));
    // The parent side lists every school of the family's.
    expect(supabase.callsFor("rahat_chats")).not.toContainEqual(expect.objectContaining({ method: "eq", args: ["school_id", expect.anything()] }));
  });

  it("throws on a failed read rather than show no chats", async () => {
    const supabase = db({ "rahat_chats.select": { data: null, error: { message: "timeout" } } });
    await expect(listChats(supabase as never, { schoolId: SCHOOL, side: "staff" })).rejects.toThrow("timeout");
  });
});

describe("readWaitingCards", () => {
  const row = (id: string, chat: string | null, created: string) => ({
    id,
    run_id: "run-1",
    tool: "add_to_diary",
    title: "Add to your diary",
    proposal: { words: "Call Aarav's mother", dueOn: null },
    final: null,
    edited: false,
    cannot_undo: false,
    status: "waiting",
    outcome: null,
    outcome_reason: null,
    expires_at: "2026-11-11T02:42:00Z",
    chat_id: chat,
    created_at: created,
  });
  const NOW = new Date("2026-11-04T10:00:00Z");

  it("reads the person's cards still waiting and inside their 7 days at this school and side, each with its chat", async () => {
    const supabase = db({
      "rahat_cards.select": { data: [row("card-2", "chat-2", "2026-11-04T09:00:00Z"), row("card-1", "chat-gone", "2026-11-04T08:00:00Z"), row("card-0", null, "2026-11-03T08:00:00Z")], error: null },
      "rahat_chats.select": { data: [{ id: "chat-2", title: "Remind me" }], error: null },
    });
    const cards = await readWaitingCards(supabase as never, { schoolId: SCHOOL, side: "staff" }, NOW);
    expect(cards.map((c) => [c.card.id, c.card.state, c.chat, c.createdAt])).toEqual([
      ["card-2", "waiting", { id: "chat-2", title: "Remind me" }, "2026-11-04T09:00:00Z"],
      ["card-1", "waiting", null, "2026-11-04T08:00:00Z"],
      ["card-0", "waiting", null, "2026-11-03T08:00:00Z"],
    ]);
    const filters = supabase.callsFor("rahat_cards").filter((c) => c.method === "eq" || c.method === "gt" || c.method === "order").map((c) => [c.method, ...c.args]);
    expect(filters).toEqual([
      ["eq", "school_id", SCHOOL],
      ["eq", "side", "staff"],
      ["eq", "status", "waiting"],
      ["gt", "expires_at", NOW.toISOString()],
      ["order", "created_at", { ascending: false }],
    ]);
    expect(supabase.callsFor("rahat_chats")).toContainEqual(expect.objectContaining({ method: "in", args: ["id", ["chat-2", "chat-gone"]] }));
  });

  it("says which cards Rahat prepared while the person was away, from their own runs, and when", async () => {
    const supabase = db({
      "rahat_cards.select": { data: [{ ...row("card-2", null, "2026-11-04T09:00:00Z"), run_id: "run-away" }, row("card-1", null, "2026-11-04T08:00:00Z")], error: null },
      "rahat_runs.select": { data: [{ id: "run-away", started_at: "2026-11-04T09:30:00Z" }], error: null },
    });
    const cards = await readWaitingCards(supabase as never, { schoolId: SCHOOL, side: "staff" }, NOW);
    expect(cards.map((c) => [c.card.id, c.card.awayAt])).toEqual([
      ["card-2", "2026-11-04T09:30:00Z"],
      ["card-1", undefined],
    ]);
    const runs = supabase.callsFor("rahat_runs").filter((c) => c.method === "eq" || c.method === "in").map((c) => [c.method, ...c.args]);
    expect(runs).toEqual([
      ["eq", "started_by", "while_away"],
      ["in", "id", ["run-away", "run-1"]],
    ]);
  });

  it("reads no chats when nothing waits, and throws on a failed read rather than say nothing waits", async () => {
    const none = db({ "rahat_cards.select": { data: [], error: null } });
    expect(await readWaitingCards(none as never, { schoolId: SCHOOL, side: "staff" }, NOW)).toEqual([]);
    expect(none.callsFor("rahat_chats")).toEqual([]);
    const failed = db({ "rahat_cards.select": { data: null, error: { message: "timeout" } } });
    await expect(readWaitingCards(failed as never, { schoolId: SCHOOL, side: "staff" }, NOW)).rejects.toThrow("timeout");
  });
});

describe("readDoneChanges", () => {
  it("reads the person's changes at this school, the newest first, on this side only, each with its chat", async () => {
    const step = (id: string, run: string, undo: string | null) => ({
      id,
      run_id: run,
      tool: "add_to_diary",
      summary: `Added to your diary: ${id}`,
      done_at: "2026-11-04T10:00:00Z",
      undo_outcome: undo,
      cannot_undo: false,
    });
    const supabase = db({
      "rahat_steps.select": { data: [step("step-3", "run-2", null), step("step-2", "run-1", "undone"), step("step-1", "run-parent", null)], error: null },
      "rahat_runs.select": {
        data: [
          { id: "run-1", side: "staff", chat_id: "chat-1" },
          { id: "run-2", side: "staff", chat_id: "chat-gone" },
          { id: "run-parent", side: "parent", chat_id: "chat-p" },
        ],
        error: null,
      },
      "rahat_chats.select": { data: [{ id: "chat-1", title: "Remind me" }], error: null },
    });
    const done = await readDoneChanges(supabase as never, { schoolId: SCHOOL, side: "staff" });
    expect(done).toEqual([
      { stepId: "step-3", tool: "add_to_diary", summary: "Added to your diary: step-3", doneAt: "2026-11-04T10:00:00Z", undo: null, cannotUndo: false, chat: null },
      { stepId: "step-2", tool: "add_to_diary", summary: "Added to your diary: step-2", doneAt: "2026-11-04T10:00:00Z", undo: "undone", cannotUndo: false, chat: { id: "chat-1", title: "Remind me" } },
    ]);
    const filters = supabase.callsFor("rahat_steps").filter((c) => ["eq", "order", "limit"].includes(c.method)).map((c) => [c.method, ...c.args]);
    expect(filters).toEqual([
      ["eq", "school_id", SCHOOL],
      ["eq", "does", "change"],
      ["order", "done_at", { ascending: false }],
      ["limit", 200],
    ]);
  });

  it("reads nothing more when Rahat changed nothing, and throws on a failed read", async () => {
    const none = db({ "rahat_steps.select": { data: [], error: null } });
    expect(await readDoneChanges(none as never, { schoolId: SCHOOL, side: "staff" })).toEqual([]);
    expect(none.callsFor("rahat_runs")).toEqual([]);
    const failed = db({ "rahat_steps.select": { data: null, error: { message: "timeout" } } });
    await expect(readDoneChanges(failed as never, { schoolId: SCHOOL, side: "staff" })).rejects.toThrow("timeout");
  });
});

describe("containsPattern", () => {
  it("takes the search's own wildcards literally", () => {
    expect(containsPattern("50% of 3_A \\ B")).toBe("%50\\% of 3\\_A \\\\ B%");
  });
});
