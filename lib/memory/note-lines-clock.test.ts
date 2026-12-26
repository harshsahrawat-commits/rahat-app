import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { AnthropicError, APIError } from "@anthropic-ai/sdk";
import type { Database } from "@/lib/supabase/database.types";
import { takeClaudeRefusals } from "@/lib/claude-credit";
import { claudeNoteLines, type NoteLinesClaude } from "./note-lines";
import { NOTES_PER_RUN, noteLinesOutcome, runNoteLinesClock } from "./note-lines-clock";

// Rahat's lines on the clock: each unread note through the reader, then
// recorded. Which notes are listed and who reads a line is the database's
// rule, tested in supabase/rls.integration.test.ts.

type Answer = { data: unknown; error: { code: string; message: string } | null };

function dbAnswering(handler: (fn: string, args: Record<string, unknown>) => Answer) {
  const rpc = vi.fn(async (fn: string, args: Record<string, unknown>) => handler(fn, args));
  return { db: { rpc } as unknown as SupabaseClient<Database>, rpc };
}

const raoNote = { note_id: "n1", school_id: "s1", student_id: "aarav", body: "Aarav's mother says to call her after 6 pm.", writer_name: "Mr Rao", about_on: "2026-12-14" };

function claudeSaying(...lines: string[]) {
  const parse = vi.fn(async () => ({ parsed_output: { lines }, usage: { input_tokens: 500, output_tokens: 50 } }));
  return { reader: claudeNoteLines({ messages: { parse } } as unknown as NoteLinesClaude), parse };
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Rahat's lines on the clock", () => {
  it("Mr Rao's note is read once, and only 'Mother prefers calls after 6 pm' is recorded, never the guess", async () => {
    const recorded: Record<string, unknown>[] = [];
    const { db, rpc } = dbAnswering((fn, args) => {
      if (fn === "child_notes_to_read") return { data: [raoNote], error: null };
      recorded.push(args);
      return { data: 1, error: null };
    });
    const { reader, parse } = claudeSaying("Mother prefers calls after 6 pm.", "Aarav probably struggles at home.");

    const counts = await runNoteLinesClock(db, { reader });

    expect(rpc).toHaveBeenCalledWith("child_notes_to_read", { p_limit: NOTES_PER_RUN });
    expect(recorded).toEqual([{ p_note: "n1", p_lines: ["Mother prefers calls after 6 pm."], p_model: "claude-sonnet-5-5" }]);
    expect(JSON.stringify(parse.mock.calls)).not.toContain("Aarav Mehta");
    expect(counts).toMatchObject({ read: 1, lines: 1, dropped: 1, failed: 0, listFailed: false });
    expect(noteLinesOutcome(counts)).toBe("ok");
  });

  it("a note whose reading fails stays unread and the run says partial", async () => {
    const { db } = dbAnswering((fn) => (fn === "child_notes_to_read" ? { data: [raoNote, { ...raoNote, note_id: "n2" }], error: null } : { data: 1, error: null }));
    let calls = 0;
    const reader = { id: "x", read: vi.fn(async () => { calls += 1; if (calls === 1) throw new Error("timeout"); return { lines: [], dropped: 0, model: "m", usd: 0 }; }) };
    const counts = await runNoteLinesClock(db, { reader });
    expect(counts).toMatchObject({ read: 1, failed: 1 });
    expect(noteLinesOutcome(counts)).toBe("partial");
  });

  it("counts a call Claude refused for want of credit, so the clock emails the Rahat team (#1812)", async () => {
    const { db } = dbAnswering((fn) => (fn === "child_notes_to_read" ? { data: [raoNote], error: null } : { data: 1, error: null }));
    const message = "Your credit balance is too low to access the Anthropic API.";
    const parse = vi.fn(async () => {
      throw APIError.generate(400, { type: "error", error: { type: "invalid_request_error", message } }, undefined, new Headers());
    });
    takeClaudeRefusals();
    const counts = await runNoteLinesClock(db, { reader: claudeNoteLines({ messages: { parse } } as unknown as NoteLinesClaude) });
    expect(counts).toMatchObject({ read: 0, unreadable: 0, failed: 1 });
    expect(takeClaudeRefusals()).toEqual({ credit: 1, setup: 0 });
  });

  it("a note Claude answers with nothing readable is recorded with no lines, so it never comes back, and the notes after it are read", async () => {
    const recorded: Record<string, unknown>[] = [];
    const { db } = dbAnswering((fn, args) => {
      if (fn === "child_notes_to_read") return { data: [raoNote, { ...raoNote, note_id: "n2" }], error: null };
      recorded.push(args);
      return { data: 1, error: null };
    });
    let calls = 0;
    const parse = vi.fn(async () => {
      calls += 1;
      if (calls === 1) throw new AnthropicError("Failed to parse structured output: SyntaxError: Unexpected end of JSON input");
      return { parsed_output: { lines: ["Mother prefers calls after 6 pm."] }, usage: { input_tokens: 10, output_tokens: 10 } };
    });
    const counts = await runNoteLinesClock(db, { reader: claudeNoteLines({ messages: { parse } } as unknown as NoteLinesClaude) });
    expect(recorded.map((r) => [r.p_note, r.p_lines])).toEqual([
      ["n1", []],
      ["n2", ["Mother prefers calls after 6 pm."]],
    ]);
    expect(counts).toMatchObject({ read: 1, unreadable: 1, failed: 0 });
    expect(noteLinesOutcome(counts)).toBe("ok");
  });

  it("an unreadable note whose record was refused counts as failed, not unreadable, so it is tried again", async () => {
    const { db } = dbAnswering((fn) => {
      if (fn === "child_notes_to_read") return { data: [raoNote], error: null };
      return { data: null, error: { code: "42501", message: "permission denied" } };
    });
    const parse = vi.fn(async () => {
      throw new AnthropicError("Failed to parse structured output: SyntaxError: Unexpected end of JSON input");
    });
    const counts = await runNoteLinesClock(db, { reader: claudeNoteLines({ messages: { parse } } as unknown as NoteLinesClaude) });
    expect(counts).toMatchObject({ read: 0, unreadable: 0, failed: 1 });
    expect(noteLinesOutcome(counts)).toBe("failed");
  });

  it("stops waiting for an answer at the run's end, so the run is still recorded", async () => {
    const { db, rpc } = dbAnswering((fn) => (fn === "child_notes_to_read" ? { data: [raoNote, { ...raoNote, note_id: "n2" }], error: null } : { data: 1, error: null }));
    const reader = { id: "x", read: vi.fn(() => new Promise<never>(() => {})) };
    const counts = await runNoteLinesClock(db, { reader, endBy: Date.now() + 20 });
    expect(reader.read).toHaveBeenCalledTimes(1);
    expect(rpc.mock.calls.filter(([fn]) => fn === "child_note_lines_record")).toHaveLength(0);
    expect(counts).toMatchObject({ read: 0, failed: 1 });
  });

  it("starts no note at the run's moment to stop", async () => {
    const { db } = dbAnswering(() => ({ data: [raoNote], error: null }));
    const reader = { id: "x", read: vi.fn() };
    const counts = await runNoteLinesClock(db, { reader, now: () => 10, stopBy: 5 });
    expect(reader.read).not.toHaveBeenCalled();
    expect(counts.read).toBe(0);
  });

  it("a list that cannot be read is a failed run", async () => {
    const { db } = dbAnswering(() => ({ data: null, error: { code: "42501", message: "denied" } }));
    const counts = await runNoteLinesClock(db, { reader: { id: "x", read: vi.fn() } });
    expect(noteLinesOutcome(counts)).toBe("failed");
  });
});
