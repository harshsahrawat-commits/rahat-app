import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { inRecentOrder, readLastOpened, readRecent, RECENT_LIMIT } from "./recent";

// Recent and "Last opened" read the person's own visits; row-level security
// keeping them to their own rows is the tenant-isolation suite's
// (supabase/rls.integration.test.ts). Here: the order, each record once, the
// removed ones left out, the limit, and a failed read failing.

const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

function db(responses: MockResponses) {
  const mock = createMockSupabase({ user: { id: "t-1" }, responses });
  return { mock, client: mock as unknown as SupabaseClient<Database> };
}

describe("readRecent", () => {
  it("answers each record once, newest first, leaving out what the person removed", async () => {
    const { client, mock } = db({
      "habit_visits.select": {
        data: [1, 2, 1, 3, 2, 4, 5].map((n) => ({ subject_id: id(n) })),
        error: null,
      },
      "habit_arrangement.select": { data: [{ key: `child:${id(3)}` }], error: null },
    });

    expect(await readRecent(client, SCHOOL, "child")).toEqual([id(1), id(2), id(4), id(5)]);

    const visits = mock.callsFor("habit_visits");
    expect(visits).toContainEqual(expect.objectContaining({ method: "eq", args: ["subject_kind", "child"] }));
    expect(visits).toContainEqual(expect.objectContaining({ method: "order", args: ["visited_at", { ascending: false }] }));
    const removed = mock.callsFor("habit_arrangement");
    expect(removed).toContainEqual(expect.objectContaining({ method: "eq", args: ["kind", "recent_removed"] }));
    expect(removed).toContainEqual(expect.objectContaining({ method: "like", args: ["key", "child:%"] }));
    expect(removed).toContainEqual(expect.objectContaining({ method: "is", args: ["ended_at", null] }));
  });

  it("stops at the limit, six by default", async () => {
    const { client } = db({
      "habit_visits.select": { data: Array.from({ length: 20 }, (_, n) => ({ subject_id: id(n + 1) })), error: null },
      "habit_arrangement.select": { data: [], error: null },
    });
    expect(RECENT_LIMIT).toBe(6);
    expect(await readRecent(client, SCHOOL, "staff")).toHaveLength(6);
    expect(await readRecent(client, SCHOOL, "section", { limit: 3 })).toEqual([id(1), id(2), id(3)]);
  });

  it("counts only the screens it is given", async () => {
    const { client, mock } = db({
      "habit_visits.select": { data: [], error: null },
      "habit_arrangement.select": { data: [], error: null },
    });
    await readRecent(client, SCHOOL, "section", { screens: ["/sections/[sectionId]/attendance"] });
    expect(mock.callsFor("habit_visits")).toContainEqual(
      expect.objectContaining({ method: "in", args: ["screen", ["/sections/[sectionId]/attendance"]] }),
    );
  });

  it("throws when a read fails, rather than showing an empty Recent", async () => {
    const { client } = db({
      "habit_visits.select": { data: null, error: { code: "42501", message: "permission denied" } },
      "habit_arrangement.select": { data: [], error: null },
    });
    await expect(readRecent(client, SCHOOL, "child")).rejects.toBeTruthy();
  });
});

describe("readLastOpened", () => {
  it("answers the latest visit to one of the picker's screens, and what it was about", async () => {
    const { client, mock } = db({
      "habit_visits.select": { data: [{ screen: "/marks/groups/[groupId]", subject_id: id(7) }], error: null },
    });
    expect(await readLastOpened(client, SCHOOL, ["/marks/groups/[groupId]", "/marks/sections/[sectionId]"])).toEqual({
      screen: "/marks/groups/[groupId]",
      subjectId: id(7),
    });
    expect(mock.callsFor("habit_visits")).toContainEqual(expect.objectContaining({ method: "limit", args: [1] }));
  });

  it("answers null when the person has opened none of them", async () => {
    const { client } = db({ "habit_visits.select": { data: [], error: null } });
    expect(await readLastOpened(client, SCHOOL, ["/remarks/groups/[groupId]"])).toBeNull();
  });
});

describe("inRecentOrder", () => {
  it("keeps Recent's order and drops what the page could not read", () => {
    const found = new Map([
      [id(2), "Bina"],
      [id(1), "Asha"],
    ]);
    expect(inRecentOrder([id(1), id(9), id(2)], found)).toEqual(["Asha", "Bina"]);
  });
});
