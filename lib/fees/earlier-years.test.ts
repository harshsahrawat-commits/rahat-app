import { describe, expect, it, vi } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import { owedAcrossYears, owedByChild, owedByYear, owedOf, pickYear, readChildEarlierYears, readEarlierOwedByChild, readEarlierYears, type EarlierYear } from "./earlier-years";
import type { FeeLine } from "./reads";

/**
 * Last year's unpaid fees after the school makes the new year current
 * (#1606, docs/fees.md, part 10). Which earlier years a child or the school
 * has is the database's answer (fees_child_earlier_sessions(),
 * fees_earlier_sessions(), tested on a real database in
 * supabase/rls.integration.test.ts, "Part 10"); here: the page opens only
 * this year or one of those years, and what is still owed is due less paid,
 * added in paise.
 */

const THIS_YEAR = { id: "2026-27-id", name: "2026-27" };
const LAST_YEAR: EarlierYear = { id: "2025-26-id", name: "2025-26", startsOn: "2025-04-01" };

const line = (month: string, due: number, paid: number): FeeLine => ({
  month,
  headId: "tuition",
  head: "Tuition",
  choice: null,
  amount: due,
  concession: 0,
  due,
  dueOn: `${month.slice(0, 7)}-10`,
  paid,
});

describe("which year a child's fees page shows", () => {
  it("with no year asked, Kabir's page shows this year, 2026-27", () => {
    expect(pickYear(THIS_YEAR, [LAST_YEAR], undefined)).toEqual({ ...THIS_YEAR, earlier: false });
    expect(pickYear(THIS_YEAR, [LAST_YEAR], "")).toEqual({ ...THIS_YEAR, earlier: false });
  });

  it("asked for 2025-26, a year Kabir held a place with fees, it shows 2025-26, marked as an earlier year", () => {
    expect(pickYear(THIS_YEAR, [LAST_YEAR], "2025-26-id")).toEqual({ id: "2025-26-id", name: "2025-26", earlier: true });
  });

  it("asked for this year by its id, it shows this year", () => {
    expect(pickYear(THIS_YEAR, [LAST_YEAR], "2026-27-id")).toEqual({ ...THIS_YEAR, earlier: false });
  });

  it("asked for a year that is not one of Kabir's earlier years, such as one where he had no place, the page is not found", () => {
    expect(pickYear(THIS_YEAR, [LAST_YEAR], "2024-25-id")).toBeNull();
    expect(pickYear(THIS_YEAR, [], "2025-26-id")).toBeNull();
  });
});

describe("what is still owed for an earlier year", () => {
  it("Kabir's February and March 2026, ₹4,000 each, with ₹1,500 paid of March, leave ₹6,500 owed", () => {
    expect(owedOf([line("2026-02-01", 4000, 0), line("2026-03-01", 4000, 1500)])).toBe(6500);
  });

  it("a line paid in full, or paid over, adds nothing and never takes away from another month", () => {
    expect(owedOf([line("2026-02-01", 4000, 4000), line("2026-03-01", 4000, 4500), line("2025-12-01", 0.1, 0)])).toBe(0.1);
  });

  it("each child's owed across the school's months, added in paise: ₹0.10 three times is ₹0.30", () => {
    const rows = [
      { student_id: "kabir", month: "2026-01-01", due: 0.1, due_on: "2026-01-10", paid: 0, waiting: 0 },
      { student_id: "kabir", month: "2026-02-01", due: 0.1, due_on: "2026-02-10", paid: 0, waiting: 0 },
      { student_id: "kabir", month: "2026-03-01", due: 0.1, due_on: "2026-03-10", paid: 0, waiting: 0 },
      { student_id: "meera", month: "2026-03-01", due: 4000, due_on: "2026-03-10", paid: 4000, waiting: 0 },
    ];
    const owed = owedByChild(rows);
    expect(owed.get("kabir")).toBe(0.3);
    expect(owed.has("meera")).toBe(false);
  });
});

describe("reading the earlier years", () => {
  it("Kabir's earlier years come from the database in its order, each with its name and first day", async () => {
    const rpc = vi.fn(async () => ({ data: [{ session_id: "2025-26-id", name: "2025-26", starts_on: "2025-04-01" }], error: null }));
    const years = await readChildEarlierYears({ supabase: { rpc } as never, schoolId: "school-1" }, "kabir");
    expect(rpc).toHaveBeenCalledWith("fees_child_earlier_sessions", { s: "school-1", stu: "kabir" });
    expect(years).toEqual([LAST_YEAR]);
  });

  it("the school's earlier years come from the database's own list", async () => {
    const rpc = vi.fn(async () => ({ data: [{ session_id: "2025-26-id", name: "2025-26", starts_on: "2025-04-01" }], error: null }));
    expect(await readEarlierYears({ supabase: { rpc } as never, schoolId: "school-1" })).toEqual([LAST_YEAR]);
    expect(rpc).toHaveBeenCalledWith("fees_earlier_sessions", { s: "school-1" });
  });

  it("a failed read says it failed, and never shows as no earlier years", async () => {
    const rpc = vi.fn(async () => ({ data: null, error: { message: "boom" } }));
    await expect(readChildEarlierYears({ supabase: { rpc } as never, schoolId: "school-1" }, "kabir")).rejects.toThrow(/boom/);
    await expect(readEarlierYears({ supabase: { rpc } as never, schoolId: "school-1" })).rejects.toThrow(/boom/);
  });
});

describe("what each earlier year still owes, year by year", () => {
  const Y2024: EarlierYear = { id: "2024-25-id", name: "2024-25", startsOn: "2024-04-01" };
  const linesOf: Record<string, FeeLine[]> = {
    "2024-25-id": [line("2025-03-01", 3000, 3000)],
    "2025-26-id": [line("2026-02-01", 4000, 0)],
    "2026-27-id": [line("2026-04-01", 9000, 0)],
  };

  it("on Kabir's page, 2025-26 is ₹4,000 from 2025-26's own lines and 2024-25 nothing, and this year's lines are never asked for", async () => {
    const asked: string[] = [];
    const owed = await owedByYear([Y2024, LAST_YEAR], async (id) => {
      asked.push(id);
      return linesOf[id];
    });
    expect(owed).toEqual([
      { ...Y2024, owed: 0 },
      { ...LAST_YEAR, owed: 4000 },
    ]);
    expect(asked.sort()).toEqual(["2024-25-id", "2025-26-id"]);
  });

  it("a 2023-24 plan that never charged Kabir anything is left out, so his page never says 2023-24 was paid in full", async () => {
    const Y2023: EarlierYear = { id: "2023-24-id", name: "2023-24", startsOn: "2023-04-01" };
    const owed = await owedByYear([Y2023, Y2024, LAST_YEAR], async (id) => linesOf[id] ?? []);
    expect(owed).toEqual([
      { ...Y2024, owed: 0 },
      { ...LAST_YEAR, owed: 4000 },
    ]);
  });
});

describe("a Section's Earlier years column", () => {
  const row = (student_id: string, month: string, due: number, paid: number) => ({ student_id, month, due, due_on: `${month.slice(0, 7)}-10`, paid, waiting: 0 });

  it("Kabir owes ₹3,000 from 2024-25 and ₹4,000 from 2025-26: the column reads ₹7,000, both years together, added in paise", () => {
    const owed = owedAcrossYears([
      [row("kabir", "2025-03-01", 3000, 0), row("meera", "2025-03-01", 0.1, 0)],
      [row("kabir", "2026-02-01", 4000, 0), row("meera", "2026-02-01", 0.2, 0), row("rohan", "2026-02-01", 5000, 5000)],
    ]);
    expect(owed.get("kabir")).toBe(7000);
    expect(owed.get("meera")).toBe(0.3);
    expect(owed.has("rohan")).toBe(false);
  });

  it("the column reads each earlier year's own months from the database, every year asked, never this year", async () => {
    const supabase = createMockSupabase({
      responses: {
        "rpc.fee_school_months": ((chain: { args: unknown[] }[]) => {
          const asked = (chain[0].args[0] as { p_session: string }).p_session;
          return asked === "2024-25-id"
            ? { data: [row("kabir", "2025-03-01", 3000, 0)], error: null }
            : asked === "2025-26-id"
              ? { data: [row("kabir", "2026-02-01", 4000, 0)], error: null }
              : { data: [row("kabir", "2026-04-01", 9000, 0)], error: null };
        }) as never,
      },
    });
    const owed = await readEarlierOwedByChild({ supabase: supabase as never, schoolId: "school-1" }, [
      { id: "2024-25-id", name: "2024-25", startsOn: "2024-04-01" },
      LAST_YEAR,
    ]);
    expect(owed.get("kabir")).toBe(7000);
  });
});
