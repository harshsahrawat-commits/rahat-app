import { describe, expect, it, vi } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import { STAFF_LIST_WORDS, staffListRows, type StaffListSource } from "./list";
import { readStaffList } from "./read";

vi.mock("server-only", () => ({}));

const TODAY = "2026-12-14";
const person = (id: string, name: string | null, more: Partial<StaffListSource> = {}): StaffListSource => ({
  id,
  full_name: name,
  left_on: null,
  staff_designations: null,
  ...more,
});

describe("People, the staff list in every employee's menu (Harsh's answer (a) and his name for it, 14 December 2026)", () => {
  it("lists Mrs Sharma (teacher; Class teacher of 8-B) and Tarun (teacher; Class teacher of 4-A) by name, each with a post title", () => {
    const rows = staffListRows(
      [
        person("t", "Tarun Teacher", { staff_designations: { name: "PRT" } }),
        person("s", "Anjali Sharma", { staff_designations: { name: "TGT" } }),
        person("g", "Ramesh", { staff_designations: null }),
      ],
      TODAY,
    );
    expect(rows).toEqual([
      { id: "s", name: "Anjali Sharma", post: "TGT" },
      { id: "g", name: "Ramesh", post: null },
      { id: "t", name: "Tarun Teacher", post: "PRT" },
    ]);
  });

  it("keeps Mr Rao on the list on his last day, today, and leaves him out the day after, as his page stops showing Part B", () => {
    expect(staffListRows([person("r", "Mr Rao", { left_on: TODAY })], TODAY)).toHaveLength(1);
    expect(staffListRows([person("r", "Mr Rao", { left_on: "2026-12-13" })], TODAY)).toEqual([]);
  });

  it("lists Ravi Kumar, a new teacher, as soon as the admin adds him, before his joining day, as he can already sign in", () => {
    expect(staffListRows([person("k", "Ravi Kumar")], TODAY)).toHaveLength(1);
  });

  it("never shows a blank row for a person with no name", () => {
    expect(staffListRows([person("x", null), person("y", "  ")], TODAY)).toEqual([]);
  });

  it("names the page People, as the menu row does, and counts the people on it", () => {
    expect(STAFF_LIST_WORDS.heading).toBe("People");
    expect(STAFF_LIST_WORDS.count(1)).toBe("1 person");
    expect(STAFF_LIST_WORDS.count(42)).toBe("42 people");
  });

  it("reads this school's staff only, and leaves out Mr Rao, whose last day was yesterday, while keeping Mrs Iyer, whose last day is today", async () => {
    const supabase = createMockSupabase({
      user: { id: "sunita-user" },
      responses: {
        "staff.select": {
          data: [
            person("r", "Mr Rao", { left_on: "2026-12-13" }),
            person("i", "Mrs Iyer", { left_on: TODAY }),
            person("t", "Tarun Teacher"),
          ],
          error: null,
        },
      },
    });
    const rows = await readStaffList(supabase as never, "school-1", TODAY);
    expect(rows.map((r) => r.name)).toEqual(["Mrs Iyer", "Tarun Teacher"]);
    expect(supabase.callsFor("staff")).toContainEqual(expect.objectContaining({ method: "eq", args: ["school_id", "school-1"] }));
  });
});
