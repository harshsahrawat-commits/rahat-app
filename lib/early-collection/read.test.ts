import { describe, expect, it } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { readChildCollect, readCollectionsToTellMe } from "./read";

/**
 * The read behind early collection on a child's record (docs/early-collection.md),
 * with Supabase mocked: what the person may do comes from child_collect_rule()
 * right by right (the right to mark a wrong entry outlasts the right to record
 * when early collection is turned off on the day), and the parents' names are
 * asked only for whoever may record.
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
  it("Mrs Gupta (office) at a school on Office list may record and mark a wrong entry, and is offered his parents", async () => {
    const { db, result } = read({ may_add: true, may_record: true, may_mark_wrong: true });
    const { data } = await result;
    expect(data).toMatchObject({ mayAdd: true, mayRecord: true, mayMarkWrong: true, parents: [{ id: FATHER, name: "Rajesh Kumar", relation: "father" }] });
    expect(asked(db)).toEqual(["rpc.child_collect_rule", "rpc.child_collect_parents"]);
  });

  it("after the admin turns early collection off with today's collection on record, Mrs Gupta (office) still gets Wrong entry but no Collect early and no parents' names", async () => {
    const { db, result } = read({ rule: null, keeps_list: null, may_record: false, may_mark_wrong: true });
    const { data } = await result;
    expect(data).toMatchObject({ rule: null, mayRecord: false, mayMarkWrong: true, parents: [] });
    expect(asked(db)).toEqual(["rpc.child_collect_rule"]);
  });

  it("Aarav's mother (family) at a school on Office list reads his collections with neither right and no parents' names", async () => {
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

describe("What Mrs Iyer is told of at the school in the address", () => {
  it("as Class teacher at Dev School and at another school, she reads only Dev School's child, though the database answers both", async () => {
    const OTHER_SCHOOL = id(11);
    const row = (n: number, school: string, name: string) => ({
      id: id(20 + n), school_id: school, student_id: id(30 + n), student_name: name,
      collected_at: "2026-12-22T06:12:00Z", collector_name: "Ramesh Kumar", collector_relation: "grandfather", in_error_at: null,
    });
    const db = createMockSupabase({
      user: { id: id(9) },
      responses: { "rpc.early_collections_to_tell_me": { data: [row(1, SCHOOL, "Aarav Kumar"), row(2, OTHER_SCHOOL, "Kabir Singh")], error: null } },
    });
    const told = await readCollectionsToTellMe(db as never, SCHOOL, "2026-11-23T00:00:00+05:30");
    expect(told.error).toBeNull();
    expect(told.data?.map((c) => c.studentName)).toEqual(["Aarav Kumar"]);
  });
});
