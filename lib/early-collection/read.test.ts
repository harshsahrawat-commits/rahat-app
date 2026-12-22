import { describe, expect, it } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { readChildCollect } from "./read";

/**
 * The read behind early collection on a child's record (docs/early-collection.md),
 * with Supabase mocked: what the person may do comes from child_collect_rule()
 * right by right, and the parents' names are asked only for whoever may record.
 * Who gets which right is the database's (migration 20261222210000, the
 * tenant-isolation suite).
 */

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const CHILD = id(2);
const FATHER = id(3);

function read(rule: Record<string, unknown>, responses: MockResponses = {}) {
  const db = createMockSupabase({
    user: { id: id(9) },
    responses: {
      "rpc.child_collect_rule": { data: [{ rule: "office_list", keeps_list: "office", may_add: false, may_record: false, may_mark_wrong: false, ...rule }], error: null },
      "rpc.child_collect_parents": { data: [{ guardian_id: FATHER, full_name: "Rajesh Kumar", relation: "father" }], error: null },
      "early_collection_people.select": { data: [], error: null },
      "early_collections.select": { data: [], error: null },
      ...responses,
    },
  });
  return { db, result: readChildCollect(db as never, { schoolId: SCHOOL, studentId: CHILD }) };
}

const asked = (db: ReturnType<typeof createMockSupabase>) => db.calls.filter((c) => c.method === "rpc").map((c) => c.table);

describe("What Aarav's record lets each person do about collecting him early", () => {
  it("Mrs Gupta (office), who may record but not mark a wrong entry, sees his parents to choose from and no Wrong entry", async () => {
    const { db, result } = read({ may_record: true, may_mark_wrong: false });
    const { data } = await result;
    expect(data).toMatchObject({ mayRecord: true, mayMarkWrong: false, parents: [{ id: FATHER, name: "Rajesh Kumar", relation: "father" }] });
    expect(asked(db)).toEqual(["rpc.child_collect_rule", "rpc.child_collect_parents"]);
  });

  it("Mr Singh (admin), who may mark a wrong entry but not record, gets Wrong entry and is never sent his parents' names", async () => {
    const { db, result } = read({ may_record: false, may_mark_wrong: true });
    const { data } = await result;
    expect(data).toMatchObject({ mayRecord: false, mayMarkWrong: true, parents: [] });
    expect(asked(db)).toEqual(["rpc.child_collect_rule"]);
  });

  it("Mrs Rao (Class teacher of 8-B), who may only read, gets neither right and no parents' names", async () => {
    const { db, result } = read({});
    const { data } = await result;
    expect(data).toMatchObject({ mayAdd: false, mayRecord: false, mayMarkWrong: false, parents: [] });
    expect(asked(db)).toEqual(["rpc.child_collect_rule"]);
  });

  it("shows nothing at all to someone the database gives no row", async () => {
    const { db, result } = read({}, { "rpc.child_collect_rule": { data: [], error: null } });
    expect(await result).toEqual({ data: null, error: null });
    expect(db.callsFor("early_collection_people")).toEqual([]);
  });
});
