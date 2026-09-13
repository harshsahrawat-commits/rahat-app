import { describe, expect, it } from "vitest";
import { createMockSupabase, type CallRecord } from "@/lib/test-utils/supabase-mock";
import { fetchRegisterRows } from "./register";

const PAGE_SIZE = 1000;

// Synthetic register: names are only there to prove order is preserved.
function roster(n: number, prefix = "s") {
  return Array.from({ length: n }, (_, i) => ({
    id: `${prefix}-${i}`,
    full_name: `Student ${i}`,
    admission_no: `A-${i}`,
    division: "primary",
    verified_at: null,
  }));
}

/**
 * A mock that serves `rows` in range-sized slices, exactly like PostgREST.
 * `serverCap` models the project's own max-rows: the server never returns more
 * than that many rows however wide a range is asked for.
 */
function registerMock(
  rows: ReturnType<typeof roster>,
  opts: { failOnCall?: number; serverCap?: number } = {},
) {
  let call = 0;
  return createMockSupabase({
    user: { id: "u1" },
    responses: {
      "students.select": (chain: CallRecord[]) => {
        call++;
        if (call === opts.failOnCall) return { error: { message: "connection reset" } };
        const range = chain.find((c) => c.method === "range");
        const [from, to] = range!.args as [number, number];
        const end = opts.serverCap ? Math.min(to + 1, from + opts.serverCap) : to + 1;
        return { data: rows.slice(from, end) };
      },
    },
  });
}

const ranges = (mock: ReturnType<typeof registerMock>) =>
  mock.callsFor("students").filter((c) => c.method === "range");

describe("fetchRegisterRows — the register is read whole, never truncated", () => {
  it("accumulates two full pages and a short one, in order", async () => {
    const rows = roster(2 * PAGE_SIZE + 137);
    const mock = registerMock(rows);

    const out = await fetchRegisterRows(mock as never, "school-1");

    expect(out).toHaveLength(rows.length);
    expect(out.map((s) => s.id)).toEqual(rows.map((s) => s.id));
    // Four round trips: two full pages, the short one, then the EMPTY page that
    // actually ends the loop. The cursor advances by rows received, so the
    // fourth range starts at the true row count, not at a PAGE_SIZE multiple.
    expect(ranges(mock).map((c) => c.args)).toEqual([
      [0, PAGE_SIZE - 1],
      [PAGE_SIZE, 2 * PAGE_SIZE - 1],
      [2 * PAGE_SIZE, 3 * PAGE_SIZE - 1],
      [rows.length, rows.length + PAGE_SIZE - 1],
    ]);
    // Deterministic total order: display order stays the database's collation of
    // full_name, with id as the tiebreaker so pages cannot shuffle or repeat.
    const orders = mock.callsFor("students").filter((c) => c.method === "order");
    expect(orders[0]!.args).toEqual(["full_name", { ascending: true }]);
    expect(orders[1]!.args).toEqual(["id", { ascending: true }]);
  });

  it("a short first page is followed by ONE final empty fetch, then stops", async () => {
    // Not "stop on a short page": that would be a bet on the server's cap being
    // at least PAGE_SIZE. One extra round trip is the price of not betting.
    const mock = registerMock(roster(3));

    const out = await fetchRegisterRows(mock as never, "school-1");

    expect(out.map((s) => s.id)).toEqual(["s-0", "s-1", "s-2"]);
    expect(ranges(mock).map((c) => c.args)).toEqual([
      [0, PAGE_SIZE - 1],
      [3, 3 + PAGE_SIZE - 1],
    ]);
  });

  it("a server that persistently caps pages BELOW the page size still reads everything", async () => {
    // The project's max-rows is a Supabase setting, not a code constant. If it
    // is under PAGE_SIZE, every page comes back "short" — short-page
    // termination would stop at the first one and the count line would report
    // 500 children for a school of 2,137.
    const rows = roster(2 * PAGE_SIZE + 137);
    const mock = registerMock(rows, { serverCap: 500 });

    const out = await fetchRegisterRows(mock as never, "school-1");

    expect(out.map((s) => s.id)).toEqual(rows.map((s) => s.id));
    // 500 × 4, then 137, then the empty page: 6 round trips, every row present.
    expect(ranges(mock).map((c) => c.args[0])).toEqual([0, 500, 1000, 1500, 2000, 2137]);
  });

  it("an empty register reads as an empty array, one round trip", async () => {
    const mock = registerMock([]);
    expect(await fetchRegisterRows(mock as never, "school-1")).toEqual([]);
    expect(ranges(mock)).toHaveLength(1);
  });

  it("a mid-loop failure THROWS — a half-read register is never returned", async () => {
    // The second page errors after a full first page: abort, don't hand back a
    // partial list the count line would then render as the school's whole roll.
    const mock = registerMock(roster(2 * PAGE_SIZE), { failOnCall: 2 });

    await expect(fetchRegisterRows(mock as never, "school-1")).rejects.toThrow(
      /Supabase read failed: connection reset/,
    );
    expect(ranges(mock)).toHaveLength(2);
  });
});
