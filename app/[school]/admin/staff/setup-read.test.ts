import { describe, expect, it, vi } from "vitest";
import { createMockSupabase, type CallRecord } from "@/lib/test-utils/supabase-mock";
import { DEFAULT_TERMS } from "@/lib/terms";

/**
 * What the Staff pages say a responsibility reaches, with Supabase mocked: the
 * same as the database reads it (#1578). A job given for Classes holds them in
 * a list; one saved with only the one-Class column reaches the whole school
 * (in_charge aside, whose one Class the database copies into the list).
 */

const { mockCreateClient } = vi.hoisted(() => ({ mockCreateClient: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: mockCreateClient }));

import { readStaffSetUp } from "./setup-read";
import { readStaffWork } from "./work-read";

const row = (id: string, over: object) => ({
  id,
  staff_id: "sunita",
  code: "leave_approver",
  section_id: null,
  class_level_id: null,
  subject_id: null,
  class_level_ids: null,
  department_ids: null,
  valid_from: "2026-04-01",
  valid_to: null,
  ...over,
});

// These reads go on until an empty page: the rows answer the first page only.
const paged = (data: object[]) => (chain: CallRecord[]) => ({ data: chain.some((c) => c.method === "range" && c.args[0] !== 0) ? [] : data });

const school = () =>
  createMockSupabase({
    user: { id: "admin-user" },
    responses: {
      "class_levels.select": {
        data: [
          { id: "c1", name: "Class I", standard_level: 1 },
          { id: "c4", name: "Class IV", standard_level: 4 },
        ],
      },
      "departments.select": { data: [{ id: "d1", name: "Finance", sort_order: 1 }] },
      "responsibility_assignments.select": paged([
        row("one", { class_level_ids: ["c4"] }),
        row("two", { class_level_ids: ["c4", "c1"] }),
        row("department", { department_ids: ["d1"] }),
        row("both", { class_level_ids: ["c4"], department_ids: ["d1"] }),
        row("whole", {}),
        row("one column only", { class_level_id: "c4" }),
        row("own kind", { code: "quiz_club", class_level_id: "c4" }),
        // As the old page saved it: a Section picked too. The database reaches the Class.
        row("section beside", { code: "in_charge", section_id: "s1", class_level_id: "c4", class_level_ids: ["c4"] }),
      ]),
    },
  });

const said = [
  ["one", "Class IV"],
  ["two", "Class I and Class IV"],
  ["department", "Finance"],
  ["both", "Class IV and Finance"],
  ["whole", null],
  // The database reads this Leave approver as the whole school, so no Class is named.
  ["one column only", null],
  // A school's own job is not given for Classes: its one Class is still named.
  ["own kind", "Class IV"],
  ["section beside", "Class IV"],
];

describe("what the Staff pages say a responsibility reaches", () => {
  it("names on the Responsibilities page the Classes and departments held, and no Class for one that reaches the whole school", async () => {
    mockCreateClient.mockResolvedValue(school());
    const found = await readStaffSetUp({ id: "school-1", slug: "sunrise" }, DEFAULT_TERMS, undefined);
    expect(found.otherRows.map((r) => [r.id, r.className])).toEqual(said);
  });

  it("says the same on a person's own page", async () => {
    const work = await readStaffWork(school() as never, "school-1", new Map());
    expect(work.get("sunita")!.duties.map((d) => [d.id, d.where])).toEqual(said);
  });
});

describe("what Your staff says of a person's sign-in", () => {
  it("Ramesh (driver) has one, with the address he signs in to his own bus with; Suresh (driver), added before the school had his address, has none; and Mrs Sharma (teacher) has hers, with no such address", async () => {
    const person = (id: string, over: object) => ({ id, full_name: id, email: null, user_id: null, bus_user_id: null, kind_id: null, designation_id: null, joined_on: null, left_on: null, ...over });
    mockCreateClient.mockResolvedValue(
      createMockSupabase({
        user: { id: "admin-user" },
        responses: {
          "staff.select": paged([
            person("Ramesh", { bus_user_id: "u-ramesh", email: "ramesh@mail.test" }),
            person("Suresh", {}),
            person("Mrs Sharma", { user_id: "u-sharma", email: "sharma@school.test" }),
          ]),
        },
      }),
    );
    const found = await readStaffSetUp({ id: "school-1", slug: "sunrise" }, DEFAULT_TERMS, undefined);
    expect(found.staff.map((s) => [s.name, s.signIn, s.busEmail])).toEqual([
      ["Ramesh", true, "ramesh@mail.test"],
      ["Suresh", false, null],
      ["Mrs Sharma", true, null],
    ]);
  });
});
