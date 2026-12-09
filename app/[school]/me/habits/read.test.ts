import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { createMockSupabase, type CallRecord, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { HABITS_PAGE_COPY } from "@/lib/habits/arrangement";
import { CONTROLS } from "@/lib/habits/choices";
import { REGISTER_SCREEN } from "@/lib/habits/guesses";

// The reads behind "How Rahat arranges your screens" and the one-time notice.
// Quick links' names are their own module's (../../quick-links.test.ts); row
// rules keeping every row the person's own are the tenant-isolation suite's.

const mocks = vi.hoisted(() => ({ readNames: vi.fn() }));
vi.mock("../../quick-links", () => ({ readNames: mocks.readNames }));

import { readHabitsExit, readHabitsPage, readShowsHabitsNotice } from "./read";

const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

function db(responses: MockResponses) {
  const mock = createMockSupabase({ user: { id: "t-1" }, responses });
  return { mock, client: mock as unknown as SupabaseClient<Database> };
}

const has = (chain: CallRecord[], method: string, ...args: unknown[]) =>
  chain.some((c) => c.method === method && JSON.stringify(c.args) === JSON.stringify(args));

const habit = (n: number, more: Record<string, unknown>) => ({ key: `h${n}`, subject_kind: null, subject_id: null, days: 14, of: 20, ...more });

beforeEach(() => {
  mocks.readNames.mockReset();
  mocks.readNames.mockResolvedValue(new Map());
});

describe("readHabitsPage", () => {
  it("says only that Rahat is learning in the person's first month", async () => {
    const { client } = db({
      "habit_arrangement.select": { data: [], error: null },
      "habit_summaries.select": { data: null, error: null },
    });
    expect(await readHabitsPage(client as never, SCHOOL, "dev-school")).toEqual({ exit: null, learning: true, changes: [], habits: [] });
    expect(mocks.readNames).not.toHaveBeenCalled();
  });

  it("lists the changes in force oldest first, and the habits by the hour, each in words", async () => {
    const { client, mock } = db({
      "habit_arrangement.select": {
        data: [
          { id: id(2), kind: "change", key: "order", value: { slot: "order" }, because: null, started_at: "2026-10-30T00:00:00Z" },
          {
            id: id(1),
            kind: "change",
            key: "link",
            value: { slot: "link", screen: REGISTER_SCREEN, subject_kind: "section", subject_id: id(7), hour: 8, weekday: null },
            because: null,
            started_at: "2026-10-28T00:00:00Z",
          },
          { id: id(3), kind: "change", key: "lead", value: { slot: "lead" }, because: null, started_at: "2026-10-29T00:00:00Z" },
        ],
        error: null,
      },
      "habit_summaries.select": {
        data: {
          school_days: 20,
          habits: [
            habit(1, { screen: "/calendar", hour: 15, weekday: 2 }),
            habit(2, { screen: REGISTER_SCREEN, subject_kind: "section", subject_id: id(7), hour: 8 }),
            habit(3, { screen: REGISTER_SCREEN, subject_kind: "section", subject_id: id(8), hour: 9, weekday: 4 }),
          ],
        },
        error: null,
      },
    });
    mocks.readNames.mockResolvedValue(new Map([[id(7), "8-B"]]));

    expect(await readHabitsPage(client as never, SCHOOL, "dev-school")).toEqual({
      exit: null,
      learning: false,
      changes: [
        { id: id(1), what: "8-B register in your Quick links", why: "You open it most mornings" },
        { id: id(2), what: expect.stringMatching(/Waiting for you/), why: expect.any(String) },
      ],
      habits: [
        { key: "h2", words: "Most days around 8 am, you open 8-B register" },
        { key: "h3", words: "Most Thursdays around 9 am, you opened a page you can no longer open" },
        { key: "h1", words: "Most Tuesdays around 3 pm, you open Calendar" },
      ],
    });

    // Every record named at once, under the person's own row rules.
    expect(mocks.readNames).toHaveBeenCalledTimes(1);
    const [, schoolId, slug, about] = mocks.readNames.mock.calls[0]!;
    expect([schoolId, slug]).toEqual([SCHOOL, "dev-school"]);
    expect(about).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ subjectKind: "section", subjectId: id(7) }),
        expect.objectContaining({ subjectKind: "section", subjectId: id(8) }),
      ]),
    );

    // Only the rows in force, and only the latest summary.
    const rows = mock.callsFor("habit_arrangement");
    expect(rows).toContainEqual(expect.objectContaining({ method: "in", args: ["kind", ["change", "exit"]] }));
    expect(rows).toContainEqual(expect.objectContaining({ method: "is", args: ["ended_at", null] }));
    const summary = mock.callsFor("habit_summaries");
    expect(summary).toContainEqual(expect.objectContaining({ method: "order", args: ["summarised_on", { ascending: false }] }));
    expect(summary).toContainEqual(expect.objectContaining({ method: "limit", args: [1] }));
  });

  it("names the exit in force", async () => {
    const { client } = db({
      "habit_arrangement.select": {
        data: [
          { id: id(1), kind: "exit", key: "stop_changing", value: {}, because: null, started_at: "2026-10-30T00:00:00Z" },
          { id: id(2), kind: "exit", key: "forget_everything", value: {}, because: null, started_at: "2026-10-30T00:00:00Z" },
        ],
        error: null,
      },
      "habit_summaries.select": { data: null, error: null },
    });
    expect((await readHabitsPage(client as never, SCHOOL, "dev-school")).exit).toBe("forget_everything");
  });

  it("throws on a failed read rather than saying nothing is arranged", async () => {
    const { client } = db({
      "habit_arrangement.select": { data: null, error: { code: "42501", message: "denied" } },
      "habit_summaries.select": { data: null, error: null },
    });
    await expect(readHabitsPage(client as never, SCHOOL, "dev-school")).rejects.toThrow();
  });

  it("says a suggested page Rahat cannot name now without its name", async () => {
    const { client } = db({
      "habit_arrangement.select": {
        data: [
          {
            id: id(1),
            kind: "change",
            key: "link",
            value: { slot: "link", screen: REGISTER_SCREEN, subject_kind: "section", subject_id: id(9), hour: 8, weekday: null },
            because: null,
            started_at: "2026-10-28T00:00:00Z",
          },
        ],
        error: null,
      },
      "habit_summaries.select": { data: { school_days: 25, habits: [] }, error: null },
    });
    const page = await readHabitsPage(client as never, SCHOOL, "dev-school");
    expect(page.changes).toEqual([{ id: id(1), what: HABITS_PAGE_COPY.unnamedLink, why: "You open it most mornings" }]);
  });
});

describe("what Mrs Rao's (admin) page reads: only whether she chose Forget everything (audit F-254)", () => {
  it("reads her exits in force and nothing that Rahat noticed or changed", async () => {
    const { client, mock } = db({
      "habit_arrangement.select": { data: [{ key: "stop_changing" }, { key: "forget_everything" }], error: null },
    });
    expect(await readHabitsExit(client as never, SCHOOL)).toBe("forget_everything");
    expect(mock.callsFor("habit_summaries")).toEqual([]);
    const rows = mock.callsFor("habit_arrangement");
    expect(rows).toContainEqual(expect.objectContaining({ method: "eq", args: ["kind", "exit"] }));
    expect(rows).toContainEqual(expect.objectContaining({ method: "is", args: ["ended_at", null] }));
    expect(mocks.readNames).not.toHaveBeenCalled();
  });

  it("throws on a failed read rather than saying she chose nothing", async () => {
    const { client } = db({ "habit_arrangement.select": { data: null, error: { code: "42501", message: "denied" } } });
    await expect(readHabitsExit(client as never, SCHOOL)).rejects.toThrow();
  });
});

describe("readShowsHabitsNotice", () => {
  const responses = (changes: number, seen: unknown) => ({
    "habit_arrangement.select": (chain: CallRecord[]) =>
      has(chain, "eq", "kind", "change")
        ? { count: changes, error: null }
        : has(chain, "eq", "key", CONTROLS.habitsNotice)
          ? { data: seen === undefined ? null : { value: { value: seen } }, error: null }
          : { data: null, error: { message: "unexpected read" } },
  });

  it("shows once Rahat has changed something, until the person has seen it", async () => {
    expect(await readShowsHabitsNotice(db(responses(1, undefined)).client as never, SCHOOL, "teacher")).toBe(true);
    expect(await readShowsHabitsNotice(db(responses(1, true)).client as never, SCHOOL, "teacher")).toBe(false);
  });

  it("never shows to Mrs Rao (admin), even after the night switched a change on, since Rahat arranges nothing for her (audit F-254)", async () => {
    const { client, mock } = db(responses(1, undefined));
    expect(await readShowsHabitsNotice(client as never, SCHOOL, "admin")).toBe(false);
    expect(mock.callsFor("habit_arrangement")).toEqual([]);
  });

  it("shows nothing while Rahat has changed nothing", async () => {
    expect(await readShowsHabitsNotice(db(responses(0, undefined)).client as never, SCHOOL, "teacher")).toBe(false);
  });

  it("counts only the person's changes in force", async () => {
    const { client, mock } = db(responses(0, undefined));
    await readShowsHabitsNotice(client as never, SCHOOL, "teacher");
    const rows = mock.callsFor("habit_arrangement");
    expect(rows).toContainEqual(expect.objectContaining({ method: "select", args: ["id", { count: "exact", head: true }] }));
    expect(rows).toContainEqual(expect.objectContaining({ method: "eq", args: ["school_id", SCHOOL] }));
  });

  it("throws on a failed read; the page leaves the notice out", async () => {
    const { client } = db({ "habit_arrangement.select": { data: null, error: { code: "57014", message: "timeout" } } });
    await expect(readShowsHabitsNotice(client as never, SCHOOL, "teacher")).rejects.toThrow();
  });
});
