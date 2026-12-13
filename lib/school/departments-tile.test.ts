// The principal's "Departments" tile: who is asked, what it reads, and what it says.
import { describe, expect, it, vi } from "vitest";
import { departmentsTileWords, readDepartmentsTile, type DepartmentsTile } from "./departments-tile";

const SCHOOL = "11111111-1111-4111-8111-111111111111";
const FIN = "22222222-2222-4222-8222-222222222222";
const OFF = "33333333-3333-4333-8333-333333333333";

type Rpc = Record<string, { data?: unknown; error?: unknown }>;

function actor(role: string, rpc: Rpc, departments: { data?: unknown; error?: unknown }) {
  const calls: string[] = [];
  const supabase = {
    rpc: vi.fn(async (name: string) => {
      calls.push(name);
      return { data: null, error: null, ...rpc[name] };
    }),
    from: vi.fn(() => ({
      select: () => ({ eq: async () => ({ data: null, error: null, ...departments }) }),
    })),
  };
  return { actor: { supabase, schoolId: SCHOOL, role } as never, calls, supabase };
}

describe("readDepartmentsTile", () => {
  it("asks nobody but a principal's account", async () => {
    const a = actor("teacher", {}, {});
    expect(await readDepartmentsTile(a.actor)).toBeNull();
    expect(a.calls).toEqual([]);
  });

  it("gives no tile to a principal the database does not count as the principal", async () => {
    const a = actor("principal", { schools_i_principal: { data: [] } }, {});
    expect(await readDepartmentsTile(a.actor)).toBeNull();
    expect(a.calls).toEqual(["schools_i_principal"]);
  });

  it("gives Anita, the admin, the tile without asking whether she is the principal (Harsh, 13 December 2026)", async () => {
    const a = actor("admin", { department_work_counts: { data: [] } }, { data: [] });
    expect(await readDepartmentsTile(a.actor)).toEqual({ lines: [] });
    expect(a.calls).toEqual(["department_work_counts"]);
  });

  it("names each department and keeps the order department_work_counts() gives", async () => {
    const a = actor(
      "principal",
      {
        schools_i_principal: { data: [SCHOOL] },
        department_work_counts: {
          data: [
            { department_id: OFF, open_count: 3, unhandled_count: 1, oldest_since: "2026-11-20T04:00:00Z" },
            { department_id: FIN, open_count: 0, unhandled_count: 0, oldest_since: null },
          ],
        },
      },
      { data: [{ id: FIN, name: "Finance" }, { id: OFF, name: "Office" }] },
    );
    expect(await readDepartmentsTile(a.actor)).toEqual({
      lines: [
        { name: "Office", open: 3, oldestSince: "2026-11-20T04:00:00Z" },
        { name: "Finance", open: 0, oldestSince: null },
      ],
    });
    expect(a.supabase.rpc).toHaveBeenCalledWith("department_work_counts", { s: SCHOOL });
  });

  it("says a failed read on the tile instead of showing nothing", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    const a = actor(
      "principal",
      { schools_i_principal: { data: [SCHOOL] }, department_work_counts: { error: { message: "denied" } } },
      { data: [] },
    );
    expect(await readDepartmentsTile(a.actor)).toEqual({ failed: true });
    quiet.mockRestore();
  });
});

describe("departmentsTileWords", () => {
  // 22 November 2026, 4:00 PM in India.
  const now = Date.parse("2026-11-22T10:30:00Z");

  it("gives the total large and one line for each department, counting whole days in India's time", () => {
    const tile: DepartmentsTile = {
      lines: [
        { name: "Office", open: 3, oldestSince: "2026-11-19T20:00:00Z" }, // 20 November in India
        { name: "Finance", open: 1, oldestSince: "2026-11-21T19:00:00Z" }, // 22 November in India
        { name: "Medical", open: 1, oldestSince: "2026-11-21T12:00:00Z" },
        { name: "Library", open: 0, oldestSince: null },
      ],
    };
    expect(departmentsTileWords(tile, now)).toEqual({
      label: "Departments",
      count: "5 open",
      line: "messages to the school's departments",
      lines: ["Office: 3 open, the oldest for 2 days", "Finance: 1 open, since today", "Medical: 1 open, for 1 day", "Library: nothing open"],
      failed: false,
    });
  });

  it("says nothing is open when nothing is, still listing the departments", () => {
    const words = departmentsTileWords({ lines: [{ name: "Office", open: 0, oldestSince: null }] }, now);
    expect(words.count).toBeNull();
    expect(words.line).toBe("Nothing is open in any department.");
    expect(words.lines).toEqual(["Office: nothing open"]);
  });

  it("says when the count failed, with no number", () => {
    expect(departmentsTileWords({ failed: true }, now)).toEqual({
      label: "Departments",
      count: null,
      line: "Couldn't count the departments' work. Reload the page to try again.",
      lines: [],
      failed: true,
    });
  });
});
