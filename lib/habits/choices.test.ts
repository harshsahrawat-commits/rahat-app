import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { CONTROLS, isControl, oneOf, readChoice } from "./choices";
import { sameChoiceText } from "./remember";

// Remembered choices read the person's own arrangement row; row-level
// security keeping it theirs is the tenant-isolation suite's.

const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";

function db(responses: MockResponses) {
  const mock = createMockSupabase({ user: { id: "t-1" }, responses });
  return { mock, client: mock as unknown as SupabaseClient<Database> };
}

describe("readChoice", () => {
  it("answers the value kept for the control, in force", async () => {
    const { client, mock } = db({ "habit_arrangement.select": { data: { value: { value: { class: "c1" } } }, error: null } });
    expect(await readChoice(client, SCHOOL, CONTROLS.applicationsFilters)).toEqual({ class: "c1" });
    const calls = mock.callsFor("habit_arrangement");
    expect(calls).toContainEqual(expect.objectContaining({ method: "eq", args: ["kind", "choice"] }));
    expect(calls).toContainEqual(expect.objectContaining({ method: "eq", args: ["key", "admissions.filters"] }));
    expect(calls).toContainEqual(expect.objectContaining({ method: "is", args: ["ended_at", null] }));
  });

  it("answers null when nothing is kept", async () => {
    expect(await readChoice(db({ "habit_arrangement.select": { data: null, error: null } }).client, SCHOOL, CONTROLS.claimsClass)).toBeNull();
    expect(
      await readChoice(db({ "habit_arrangement.select": { data: { value: {} }, error: null } }).client, SCHOOL, CONTROLS.claimsClass),
    ).toBeNull();
  });

  it("throws when the read fails, rather than opening as if nothing were kept", async () => {
    const { client } = db({ "habit_arrangement.select": { data: null, error: { code: "42501", message: "permission denied" } } });
    await expect(readChoice(client, SCHOOL, CONTROLS.anotherClass)).rejects.toBeTruthy();
  });
});

describe("the controls and their values", () => {
  it("knows only its own controls", () => {
    expect(isControl("home.another_class")).toBe(true);
    // The admin's Subjects page no longer remembers its session: the admin's screens stay as they are (audit F-254).
    expect(isControl("admin.subjects_session")).toBe(false);
    expect(isControl("anything.else")).toBe(false);
    expect(isControl(null)).toBe(false);
  });

  it("applies a remembered id only while it is still offered", () => {
    expect(oneOf("s1", ["s1", "s2"])).toBe("s1");
    expect(oneOf("gone", ["s1"])).toBeNull();
    expect(oneOf({ id: "s1" }, ["s1"])).toBeNull();
    expect(oneOf(null, ["s1"])).toBeNull();
  });

  it("compares a choice whatever order its keys were kept in", () => {
    expect(sameChoiceText({ session: "a", class: "b", status: "submitted" })).toBe(
      sameChoiceText({ class: "b", status: "submitted", session: "a" }),
    );
    expect(sameChoiceText({ class: "b" })).not.toBe(sameChoiceText({ class: "c" }));
    expect(sameChoiceText(null)).toBe(sameChoiceText(undefined));
  });
});
