import { describe, expect, it } from "vitest";
import { createMockSupabase, type CallRecord } from "@/lib/test-utils/supabase-mock";
import { DUE_MAX, PAST_MAX, readDueReminders, readReminders } from "./read";

const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";
const NOW = new Date("2026-11-06T10:30:00.000Z");
const row = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  words: "Call Aarav's mother",
  first_at: "2026-11-06T10:00:00Z",
  repeats: null,
  due_at: "2026-11-06T10:00:00Z",
  done_at: null,
  stopped_at: null,
  ...over,
});
const has = (chain: CallRecord[], method: string, ...args: unknown[]) => chain.some((c) => c.method === method && JSON.stringify(c.args.slice(0, args.length)) === JSON.stringify(args));

describe("readDueReminders", () => {
  it("reads the person's reminders due by now at the school, the oldest first, and when the next is due", async () => {
    const supabase = createMockSupabase({
      user: { id: "teacher-1" },
      responses: {
        "rahat_reminders.select": (chain) =>
          has(chain, "lte", "due_at", NOW.toISOString())
            ? { data: [row("r1"), row("r2", { repeats: "daily", due_at: "2026-11-06T10:15:00Z" })], error: null }
            : { data: [{ due_at: "2026-11-06T12:00:00Z" }], error: null },
      },
    });
    const read = await readDueReminders(supabase as never, SCHOOL, NOW);
    expect(read.due.map((r) => [r.id, r.repeats, r.dueAt])).toEqual([
      ["r1", null, "2026-11-06T10:00:00Z"],
      ["r2", "daily", "2026-11-06T10:15:00Z"],
    ]);
    expect(read.nextAt).toBe("2026-11-06T12:00:00Z");
    const calls = supabase.callsFor("rahat_reminders");
    expect(calls.filter((c) => c.method === "eq")).toEqual([
      expect.objectContaining({ args: ["school_id", SCHOOL] }),
      expect.objectContaining({ args: ["school_id", SCHOOL] }),
    ]);
    expect(calls).toContainEqual(expect.objectContaining({ method: "gt", args: ["due_at", NOW.toISOString()] }));
    expect(calls).toContainEqual(expect.objectContaining({ method: "limit", args: [DUE_MAX] }));
  });

  it("answers no next time when none is set", async () => {
    const supabase = createMockSupabase({ user: { id: "teacher-1" }, responses: { "rahat_reminders.select": { data: [], error: null } } });
    expect(await readDueReminders(supabase as never, SCHOOL, NOW)).toEqual({ due: [], nextAt: null });
  });

  it("throws on a failed read, never an empty bar", async () => {
    const supabase = createMockSupabase({ user: { id: "teacher-1" }, responses: { "rahat_reminders.select": { data: null, error: { message: "timeout" } } } });
    await expect(readDueReminders(supabase as never, SCHOOL, NOW)).rejects.toThrow();
  });
});

describe("readReminders", () => {
  it("lists the set ones by when they show next, then the latest finished or stopped ones", async () => {
    const supabase = createMockSupabase({
      user: { id: "teacher-1" },
      responses: {
        "rahat_reminders.select": (chain) =>
          has(chain, "not", "due_at", "is", null)
            ? { data: [row("set-1")], error: null }
            : { data: [row("done-1", { due_at: null, done_at: "2026-11-05T10:00:00Z" })], error: null },
      },
    });
    expect((await readReminders(supabase as never, SCHOOL)).map((r) => r.id)).toEqual(["set-1", "done-1"]);
    const calls = supabase.callsFor("rahat_reminders");
    expect(calls).toContainEqual(expect.objectContaining({ method: "is", args: ["due_at", null] }));
    expect(calls).toContainEqual(expect.objectContaining({ method: "order", args: ["changed_at", { ascending: false }] }));
    expect(calls).toContainEqual(expect.objectContaining({ method: "limit", args: [PAST_MAX] }));
  });
});
