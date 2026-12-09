import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { NO_GUESSES, REGISTER_SCREEN } from "@/lib/habits/guesses";
import { guessesFor, readGuesses } from "./guesses";

// The guesses' read: the person's own changes in force, and their latest
// summary's habits only when a guess is on. Row rules keeping both the
// person's own are the tenant-isolation suite's.

const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

function db(responses: MockResponses) {
  const mock = createMockSupabase({ user: { id: "t-1" }, responses });
  return { mock, client: mock as unknown as SupabaseClient<Database> };
}

describe("readGuesses", () => {
  it("reads nothing more for someone with no guess switched on", async () => {
    const { client, mock } = db({ "habit_arrangement.select": { data: [], error: null } });
    expect(await readGuesses(client as never, SCHOOL)).toEqual(NO_GUESSES);
    expect(mock.callsFor("habit_summaries")).toEqual([]);
    const rows = mock.callsFor("habit_arrangement");
    expect(rows).toContainEqual(expect.objectContaining({ method: "eq", args: ["kind", "change"] }));
    expect(rows).toContainEqual(expect.objectContaining({ method: "in", args: ["key", ["prefill", "order"]] }));
    expect(rows).toContainEqual(expect.objectContaining({ method: "is", args: ["ended_at", null] }));
  });

  it("names each guess's change and reads the latest summary's habits", async () => {
    const { client, mock } = db({
      "habit_arrangement.select": { data: [{ id: id(1), key: "order" }, { id: id(2), key: "prefill" }], error: null },
      "habit_summaries.select": {
        data: { habits: [{ key: "a", screen: REGISTER_SCREEN, subject_kind: "section", subject_id: id(7), weekday: 2, hour: 9, days: 5 }] },
        error: null,
      },
    });
    expect(await readGuesses(client as never, SCHOOL)).toEqual({
      order: id(1),
      prefill: id(2),
      habits: [{ key: "a", screen: REGISTER_SCREEN, subjectKind: "section", subjectId: id(7), weekday: 2, hour: 9, days: 5 }],
    });
    const summary = mock.callsFor("habit_summaries");
    expect(summary).toContainEqual(expect.objectContaining({ method: "order", args: ["summarised_on", { ascending: false }] }));
    expect(summary).toContainEqual(expect.objectContaining({ method: "limit", args: [1] }));
  });

  it("guesses from nothing when no summary is left", async () => {
    const { client } = db({
      "habit_arrangement.select": { data: [{ id: id(1), key: "order" }], error: null },
      "habit_summaries.select": { data: null, error: null },
    });
    expect(await readGuesses(client as never, SCHOOL)).toEqual({ order: id(1), prefill: null, habits: [] });
  });

  it("throws on a failed read rather than guessing", async () => {
    const { client } = db({ "habit_arrangement.select": { data: null, error: { code: "42501", message: "denied" } } });
    await expect(readGuesses(client as never, SCHOOL)).rejects.toThrow();
  });
});

// Harsh, 5 December 2026 (audit F-254): Rahat never arranges the admin's screens.
describe("whose guesses Rahat shows: never the admin's (audit F-254)", () => {
  const changes = { "habit_arrangement.select": { data: [{ id: id(1), key: "order" }, { id: id(2), key: "prefill" }], error: null }, "habit_summaries.select": { data: { habits: [] }, error: null } };

  it("Mrs Rao (admin): no guess, neither the class chooser by the day nor same-day work in her order, even when one was switched on", async () => {
    const { client, mock } = db(changes);
    expect(await guessesFor({ supabase: client as never, schoolId: SCHOOL, role: "admin" })).toEqual(NO_GUESSES);
    expect(mock.callsFor("habit_arrangement")).toEqual([]);
  });

  it("Mrs Sharma (teacher; Class teacher of 3-A): her guesses switched on still show", async () => {
    const { client } = db(changes);
    expect(await guessesFor({ supabase: client as never, schoolId: SCHOOL, role: "teacher" })).toEqual({ order: id(1), prefill: id(2), habits: [] });
  });
});
