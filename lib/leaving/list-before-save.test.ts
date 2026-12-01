// The list before Save covers every link the registry says changes or waits
// after a last day (L7b; docs/leaving-plan.md, Part 4, check 5: "A test
// fails when a kind in docs/leaving.md's registry is missing from it").

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CHILD_STAND_ORDER, STAND_ORDER } from "@/lib/school/leaving-stands";
import { readRegistry } from "./every-link";
import { CHILD_LIST_COVERS, CHILD_WHO, STAFF_LIST_COVERS, STAFF_WHO } from "./list-before-save";

const registry = readRegistry(readFileSync(join(process.cwd(), "docs", "leaving.md"), "utf8"));
const changing = registry.filter((r) => r.rule !== "kept");
const key = (r: { table: string; column: string }) => `${r.table}.${r.column}`;

describe("the list before Save shows every kind of link the registry says changes or waits after a last day", () => {
  it("the staff list has a line, or says why it has none, for every such link of a member of staff", () => {
    const missing = changing.filter((r) => STAFF_WHO.includes(r.who) && !(key(r) in STAFF_LIST_COVERS)).map(key);
    expect(missing).toEqual([]);
  });

  it("the child list has a line, or says why it has none, for every such link of a child or his family", () => {
    const missing = changing.filter((r) => CHILD_WHO.includes(r.who) && !(key(r) in CHILD_LIST_COVERS)).map(key);
    expect(missing).toEqual([]);
  });

  it("every line it names is one the list shows, and every entry is still a row of the registry", () => {
    const rows = new Set(registry.map(key));
    for (const [k, v] of Object.entries(STAFF_LIST_COVERS)) {
      expect(rows.has(k), k).toBe(true);
      if (Array.isArray(v)) for (const kind of v) expect(STAND_ORDER, k).toContain(kind);
    }
    for (const [k, v] of Object.entries(CHILD_LIST_COVERS)) {
      expect(rows.has(k), k).toBe(true);
      if (Array.isArray(v)) for (const kind of v) expect(CHILD_STAND_ORDER, k).toContain(kind);
    }
  });
});
