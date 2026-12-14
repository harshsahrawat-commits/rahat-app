import { describe, expect, it } from "vitest";
import { STAFF_LIST_WORDS, staffListRows, type StaffListSource } from "./list";

const TODAY = "2026-12-14";
const person = (id: string, name: string | null, more: Partial<StaffListSource> = {}): StaffListSource => ({
  id,
  full_name: name,
  joined_on: null,
  left_on: null,
  staff_designations: null,
  ...more,
});

describe("the Staff list in every employee's menu (Harsh's answer (a), 14 December 2026)", () => {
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

  it("leaves out Ravi Kumar until the day he joins", () => {
    expect(staffListRows([person("k", "Ravi Kumar", { joined_on: "2026-12-15" })], TODAY)).toEqual([]);
    expect(staffListRows([person("k", "Ravi Kumar", { joined_on: TODAY })], TODAY)).toHaveLength(1);
  });

  it("never shows a blank row for a person with no name", () => {
    expect(staffListRows([person("x", null), person("y", "  ")], TODAY)).toEqual([]);
  });

  it("names the page Staff, as the menu row does, and counts the people on it", () => {
    expect(STAFF_LIST_WORDS.heading).toBe("Staff");
    expect(STAFF_LIST_WORDS.count(1)).toBe("1 person");
    expect(STAFF_LIST_WORDS.count(42)).toBe("42 people");
  });
});
