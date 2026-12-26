import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * Early collection on a child's record (docs/early-collection.md), as server
 * actions with Supabase and "who is asking" mocked: the checks before
 * anything is sent, a child, a collection and a listed person of the school
 * in the address, what the four database functions are asked, their
 * refusals in words, and the child's early collection answered afterwards.
 * Who may record, mark a wrong entry and keep the list is the database's
 * (migration 20261222210000, the tenant-isolation suite).
 */

const { mockStaffForAction, mockRevalidatePath } = vi.hoisted(() => ({ mockStaffForAction: vi.fn(), mockRevalidatePath: vi.fn() }));
vi.mock("@/lib/school/staff-actor", () => ({ staffForAction: mockStaffForAction }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));

import { addCollectPersonAsOffice, markCollectionWrong, recordEarlyCollection, removeCollectPersonAsOffice } from "./early-collection";
import { todayInIndia } from "@/lib/attendance/register";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const CHILD = id(2);
const FATHER = id(3);
const UNCLE = id(4);
const COLLECTION = id(5);

const PERSON_ROW = {
  id: UNCLE,
  full_name: "Vikram Kumar",
  relation: "uncle",
  phone: "9876543210",
  added_by_name: "Mrs Gupta",
  added_by_relation: null,
  added_at: "2026-12-22T04:00:00Z",
  removed_at: null,
  removed_by_name: null,
};
const COLLECTION_ROW = {
  id: COLLECTION,
  collected_on: "2026-12-22",
  collected_at: "2026-12-22T06:12:00Z",
  collector_name: "Rajesh Kumar",
  collector_relation: "Father",
  id_checked: "parent_card",
  recorded_by_name: "Mrs Gupta",
  in_error_at: null,
  in_error_by_name: null,
};

function setup(responses: MockResponses = {}) {
  const supabase = createMockSupabase({
    user: { id: id(9) },
    responses: {
      "students.select": { data: { id: CHILD, full_name: "Aarav Kumar" }, error: null },
      "rpc.child_collect_rule": { data: [{ rule: "office_list", keeps_list: "office", may_add: true, may_record: true, may_mark_wrong: true }], error: null },
      "rpc.child_collect_parents": { data: [{ guardian_id: FATHER, full_name: "Rajesh Kumar", relation: "father" }], error: null },
      "early_collection_people.select": (chain) =>
        chain.some((c) => c.method === "maybeSingle")
          ? { data: { id: UNCLE, full_name: "Vikram Kumar", removed_at: null }, error: null }
          : { data: [PERSON_ROW], error: null },
      "early_collections.select": (chain) =>
        chain.some((c) => c.method === "maybeSingle")
          ? { data: { id: COLLECTION, collected_on: todayInIndia(), in_error_at: null, in_error_by_name: null }, error: null }
          : { data: [COLLECTION_ROW], error: null },
      "rpc.record_early_collection": { data: COLLECTION, error: null },
      "rpc.early_collection_in_error": { data: null, error: null },
      "rpc.add_collect_person": { data: UNCLE, error: null },
      "rpc.remove_collect_person": { data: null, error: null },
      ...responses,
    },
  });
  mockStaffForAction.mockResolvedValue({
    ok: true,
    actor: { supabase, schoolId: SCHOOL, slug: "sunrise", staffId: id(7), userId: id(9), role: "office", fullName: "Mrs Gupta", codes: [] },
  });
  return supabase;
}

const rpcs = (db: ReturnType<typeof createMockSupabase>) => db.calls.filter((c) => c.method === "rpc").map((c) => [c.table, c.args[0]]);
/** The child's early collection as it now stands, answered beside a refusal that means the page is older than the record (#1631). */
const NOW_READ = expect.objectContaining({ rule: "office_list", people: [expect.objectContaining({ id: UNCLE })], collections: [expect.objectContaining({ id: COLLECTION })] });
const RECORD = { studentId: CHILD, parentId: FATHER, personId: null, idChecked: "parent_card" };

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("Mrs Gupta (office) records Aarav collected early by his father after checking his parent card", () => {
  it("asks record_early_collection() for the child of the school in the address, and answers his early collection as it now stands", async () => {
    const db = setup();
    const done = await recordEarlyCollection("sunrise", RECORD);
    expect(done).toMatchObject({
      ok: true,
      collect: {
        rule: "office_list",
        keepsList: "office",
        mayRecord: true,
        mayMarkWrong: true,
        people: [{ id: UNCLE, name: "Vikram Kumar", relation: "uncle" }],
        collections: [{ id: COLLECTION, collectorName: "Rajesh Kumar", idChecked: "parent_card", recordedBy: "Mrs Gupta" }],
        parents: [{ id: FATHER, name: "Rajesh Kumar", relation: "father" }],
      },
    });
    expect(rpcs(db)).toEqual([
      ["rpc.record_early_collection", { p_student: CHILD, p_parent: FATHER, p_person: null, p_id_checked: "parent_card" }],
      ["rpc.child_collect_rule", { p_student: CHILD }],
      ["rpc.child_collect_parents", { p_student: CHILD }],
    ]);
    expect(db.callsFor("students")).toContainEqual({ table: "students", method: "eq", args: ["school_id", SCHOOL] });
    expect(mockRevalidatePath.mock.calls).toEqual([[`/sunrise/students/${CHILD}`], ["/sunrise/sections", "layout"]]);
  });

  it("asks for a person on the list by the person's id, not a parent's", async () => {
    const db = setup();
    await recordEarlyCollection("sunrise", { ...RECORD, parentId: null, personId: UNCLE, idChecked: "photo_id" });
    expect(rpcs(db)[0]).toEqual(["rpc.record_early_collection", { p_student: CHILD, p_parent: null, p_person: UNCLE, p_id_checked: "photo_id" }]);
  });

  it("refuses nobody chosen, both chosen and no ID checked before the database is asked", async () => {
    const db = setup();
    expect(await recordEarlyCollection("sunrise", { ...RECORD, parentId: null })).toEqual({
      ok: false,
      error: "Choose who is collecting Aarav: one of the parents, or a person on the list.",
    });
    expect(await recordEarlyCollection("sunrise", { ...RECORD, personId: UNCLE })).toMatchObject({ ok: false, error: expect.stringContaining("Choose who is collecting Aarav") });
    expect(await recordEarlyCollection("sunrise", { ...RECORD, idChecked: "" })).toEqual({
      ok: false,
      error: "Check the person's ID first: the school's parent ID card or another photo ID.",
    });
    expect(rpcs(db)).toEqual([]);
  });

  it("refuses a child of another school and a made-up id without asking", async () => {
    const db = setup({ "students.select": { data: null, error: null } });
    expect(await recordEarlyCollection("sunrise", RECORD)).toEqual({ ok: false, error: "Only the office records a child collected early." });
    expect(await recordEarlyCollection("sunrise", { ...RECORD, studentId: "aarav" })).toEqual({ ok: false, error: "Rahat couldn't save that just now. Try again in a moment." });
    expect(rpcs(db)).toEqual([]);
  });

  it("puts the database's refusals into words: off, parents only, not on the list, already collected, not the office", async () => {
    // The school's rule, the list or the day's collection changed since the page read them: each refusal comes with the
    // record as it now stands (#1631). "Not the office" and "try again" change nothing on the record, and come alone.
    setup({ "rpc.record_early_collection": { data: null, error: { code: "42501", hint: "off" } } });
    expect(await recordEarlyCollection("sunrise", RECORD)).toEqual({
      ok: false,
      error: "Early collection is off at this school until it names who may collect, so Aarav can't be recorded as collected.",
      present: NOW_READ,
    });
    setup({ "rpc.record_early_collection": { data: null, error: { code: "42501", hint: "parents_only" } } });
    expect(await recordEarlyCollection("sunrise", RECORD)).toEqual({
      ok: false,
      error: "Only Aarav's parents may collect Aarav at this school: call a parent first.",
      present: NOW_READ,
    });
    setup({ "rpc.record_early_collection": { data: null, error: { code: "42501", hint: "not_listed" } } });
    expect(await recordEarlyCollection("sunrise", RECORD)).toEqual({
      ok: false,
      error: "That person is not on Aarav's list, so they can't collect Aarav: call a parent first.",
      present: NOW_READ,
    });
    setup({ "rpc.record_early_collection": { data: null, error: { code: "23505", hint: "already" } } });
    expect(await recordEarlyCollection("sunrise", RECORD)).toEqual({ ok: false, error: "Aarav was already collected early today.", present: NOW_READ });
    setup({ "rpc.record_early_collection": { data: null, error: { code: "23505", message: "duplicate key value violates unique constraint" } } });
    expect(await recordEarlyCollection("sunrise", RECORD)).toEqual({ ok: false, error: "Aarav was already collected early today.", present: NOW_READ });
    setup({ "rpc.record_early_collection": { data: null, error: { code: "42501" } } });
    expect(await recordEarlyCollection("sunrise", RECORD)).toEqual({ ok: false, error: "Only the office records a child collected early." });
    setup({ "rpc.record_early_collection": { data: null, error: { code: "XX000", message: "boom" } } });
    expect(await recordEarlyCollection("sunrise", RECORD)).toEqual({ ok: false, error: "Rahat couldn't save that just now. Try again in a moment." });
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("shows Aarav's parents as they now stand when his father, picked under Collected by, stopped being linked to him since the page was read", async () => {
    // #1663: the refusal named "who", though Mrs Gupta did choose, and his father stayed on offer, so each try was refused again.
    setup({
      "rpc.record_early_collection": { data: null, error: { code: "22023", hint: "who" } },
      "rpc.child_collect_parents": { data: [], error: null },
    });
    expect(await recordEarlyCollection("sunrise", RECORD)).toEqual({
      ok: false,
      error: "Choose who is collecting Aarav: one of the parents, or a person on the list.",
      present: expect.objectContaining({ rule: "office_list", parents: [] }),
    });
  });

  it("puts the gate's refusals into words", async () => {
    mockStaffForAction.mockResolvedValue({ ok: false, refusal: "sign_in" });
    expect(await recordEarlyCollection("sunrise", RECORD)).toEqual({ ok: false, error: "Your sign-in has ended. Sign in again, then try once more." });
    mockStaffForAction.mockResolvedValue({ ok: false, refusal: "not_staff" });
    expect(await recordEarlyCollection("sunrise", RECORD)).toEqual({ ok: false, error: "Only the office records a child collected early." });
  });

  it("still answers ok when the collection cannot be read again, with nothing rather than an empty record: it is saved", async () => {
    setup({ "rpc.child_collect_rule": { data: null, error: { message: "down" } } });
    expect(await recordEarlyCollection("sunrise", RECORD)).toEqual({ ok: true, collect: null });
  });

  it("shows Mr Singh's collection when he recorded Aarav at the other desk since Mrs Gupta's page was read", async () => {
    // His collection is on the record now: the answer carries it, so her page stops offering Collect early as if none were.
    const singh = { ...COLLECTION_ROW, recorded_by_name: "Mr Singh" };
    setup({
      "rpc.record_early_collection": { data: null, error: { code: "23505", hint: "already" } },
      "early_collections.select": { data: [singh], error: null },
    });
    const answer = await recordEarlyCollection("sunrise", RECORD);
    expect(answer).toMatchObject({ ok: false, error: "Aarav was already collected early today.", present: { collections: [{ id: COLLECTION, recordedBy: "Mr Singh" }] } });
  });

  it("gives the refusal's words alone when the record cannot be read again after it", async () => {
    setup({ "rpc.record_early_collection": { data: null, error: { code: "23505", hint: "already" } }, "rpc.child_collect_rule": { data: null, error: { message: "down" } } });
    expect(await recordEarlyCollection("sunrise", RECORD)).toEqual({ ok: false, error: "Aarav was already collected early today." });
  });
});

describe("Mrs Gupta marks today's collection a wrong entry", () => {
  const input = { studentId: CHILD, collectionId: COLLECTION };

  it("asks early_collection_in_error() for a collection of this child at this school", async () => {
    // The read that finds the collection is checked on its own, apart from the reads that answer afterwards.
    const looked: unknown[][] = [];
    const db = setup({
      "early_collections.select": (chain) => {
        if (!chain.some((c) => c.method === "maybeSingle")) return { data: [COLLECTION_ROW], error: null };
        looked.push(...chain.filter((c) => c.method === "eq").map((c) => c.args));
        return { data: { id: COLLECTION, collected_on: todayInIndia(), in_error_at: null, in_error_by_name: null }, error: null };
      },
    });
    expect(await markCollectionWrong("sunrise", input)).toMatchObject({ ok: true });
    expect(rpcs(db)[0]).toEqual(["rpc.early_collection_in_error", { p_collection: COLLECTION }]);
    expect(looked).toEqual([["id", COLLECTION], ["school_id", SCHOOL], ["student_id", CHILD]]);
  });

  it("refuses another school's collection, another child's and a made-up id without asking", async () => {
    const db = setup({ "early_collections.select": { data: null, error: null } });
    expect(await markCollectionWrong("sunrise", input)).toEqual({ ok: false, error: "Only the office records a child collected early." });
    expect(await markCollectionWrong("sunrise", { ...input, collectionId: "today" })).toEqual({ ok: false, error: "Rahat couldn't save that just now. Try again in a moment." });
    expect(rpcs(db)).toEqual([]);
  });

  it("says only the office may when the database refuses someone else", async () => {
    setup({ "rpc.early_collection_in_error": { data: null, error: { code: "42501" } } });
    expect(await markCollectionWrong("sunrise", input)).toEqual({ ok: false, error: "Only the office records a child collected early." });
  });

  it("says Mr Singh already marked it when he did so since the page was read, shows his mark, and asks early_collection_in_error() nothing", async () => {
    const marked = { id: COLLECTION, collected_on: todayInIndia(), in_error_at: "2026-12-22T07:00:00Z", in_error_by_name: "Mr Singh" };
    const db = setup({
      "early_collections.select": (chain) =>
        chain.some((c) => c.method === "maybeSingle")
          ? { data: marked, error: null }
          : { data: [{ ...COLLECTION_ROW, in_error_at: marked.in_error_at, in_error_by_name: "Mr Singh" }], error: null },
    });
    // The record as it now stands comes with the words, so Wrong entry is no longer offered on her older page (#1631).
    expect(await markCollectionWrong("sunrise", input)).toEqual({
      ok: false,
      error: "Mr Singh already marked it a wrong entry.",
      present: expect.objectContaining({ collections: [expect.objectContaining({ id: COLLECTION, inErrorBy: "Mr Singh" })] }),
    });
    expect(db.callsFor("rpc.early_collection_in_error")).toHaveLength(0);
  });

  it("says a wrong entry can be marked only on the day of the collection when yesterday's is pressed, without asking the database", async () => {
    const yesterday = { id: COLLECTION, collected_on: "2000-01-01", in_error_at: null, in_error_by_name: null };
    const db = setup({ "early_collections.select": { data: yesterday, error: null } });
    expect(await markCollectionWrong("sunrise", input)).toEqual({ ok: false, error: "A wrong entry can be marked only on the day of the collection." });
    expect(rpcs(db)).toEqual([]);
  });
});

describe("Mrs Gupta keeps the office's list of who else may collect Aarav", () => {
  it("adds his uncle by name, relation and mobile, as typed, for the database to check", async () => {
    const db = setup();
    expect(await addCollectPersonAsOffice("sunrise", { studentId: CHILD, name: " Vikram Kumar ", relation: "uncle", phone: "98765 43210" })).toMatchObject({ ok: true });
    expect(rpcs(db)[0]).toEqual(["rpc.add_collect_person", { p_student: CHILD, p_name: " Vikram Kumar ", p_relation: "uncle", p_phone: "98765 43210" }]);
  });

  it("puts the list's refusals into words: a name, a relation, a mobile, a full list", async () => {
    const add = { studentId: CHILD, name: "", relation: "uncle", phone: "9876543210" };
    setup({ "rpc.add_collect_person": { data: null, error: { code: "22023", hint: "name" } } });
    expect(await addCollectPersonAsOffice("sunrise", add)).toEqual({ ok: false, error: "Write the person's name, at most 80 letters." });
    setup({ "rpc.add_collect_person": { data: null, error: { code: "22023", hint: "relation" } } });
    expect(await addCollectPersonAsOffice("sunrise", add)).toEqual({ ok: false, error: "Write how the person is related to Aarav, at most 40 letters." });
    setup({ "rpc.add_collect_person": { data: null, error: { code: "22023", hint: "phone" } } });
    expect(await addCollectPersonAsOffice("sunrise", add)).toEqual({ ok: false, error: "Write the person's mobile number, ten digits." });
    // A full list and a list the school handed to someone else changed since the page read it: the list comes as it now stands (#1631).
    setup({ "rpc.add_collect_person": { data: null, error: { code: "23514", hint: "full" } } });
    expect(await addCollectPersonAsOffice("sunrise", add)).toEqual({ ok: false, error: "A list holds at most ten people. Take someone off first.", present: NOW_READ });
    setup({ "rpc.add_collect_person": { data: null, error: { code: "42501" } } });
    expect(await addCollectPersonAsOffice("sunrise", add)).toEqual({ ok: false, error: "You can't change this list: the school chose who keeps it.", present: NOW_READ });
  });

  it("takes his uncle off the list, a person of this child at this school only", async () => {
    // The read that finds the person is checked on its own, apart from the reads that answer afterwards.
    const looked: unknown[][] = [];
    const db = setup({
      "early_collection_people.select": (chain) => {
        if (!chain.some((c) => c.method === "maybeSingle")) return { data: [PERSON_ROW], error: null };
        looked.push(...chain.filter((c) => c.method === "eq").map((c) => c.args));
        return { data: { id: UNCLE, full_name: "Vikram Kumar", removed_at: null }, error: null };
      },
    });
    expect(await removeCollectPersonAsOffice("sunrise", { studentId: CHILD, personId: UNCLE })).toMatchObject({ ok: true });
    expect(rpcs(db)[0]).toEqual(["rpc.remove_collect_person", { p_person: UNCLE }]);
    expect(looked).toEqual([["id", UNCLE], ["school_id", SCHOOL], ["student_id", CHILD]]);
  });

  it("says his uncle is already off the list when Mr Singh took him off since the page was read, shows the list without him, and asks remove_collect_person() nothing", async () => {
    const off = { id: UNCLE, full_name: "Vikram Kumar", removed_at: "2026-12-22T07:00:00Z" };
    const db = setup({
      "early_collection_people.select": (chain) =>
        chain.some((c) => c.method === "maybeSingle")
          ? { data: off, error: null }
          : { data: [{ ...PERSON_ROW, removed_at: off.removed_at, removed_by_name: "Mr Singh" }], error: null },
    });
    // The list as it now stands comes with the words, so her older page stops offering him (#1631).
    expect(await removeCollectPersonAsOffice("sunrise", { studentId: CHILD, personId: UNCLE })).toEqual({
      ok: false,
      error: "Vikram Kumar is already off the list.",
      present: expect.objectContaining({ people: [expect.objectContaining({ id: UNCLE, removedBy: "Mr Singh" })] }),
    });
    expect(db.callsFor("rpc.remove_collect_person")).toHaveLength(0);
  });

  it("shows the list as it now stands when the school handed it to the family since the page was read", async () => {
    setup({ "rpc.remove_collect_person": { data: null, error: { code: "42501" } } });
    expect(await removeCollectPersonAsOffice("sunrise", { studentId: CHILD, personId: UNCLE })).toEqual({
      ok: false,
      error: "You can't change this list: the school chose who keeps it.",
      present: NOW_READ,
    });
  });

  it("refuses another school's person without asking", async () => {
    const db = setup({ "early_collection_people.select": { data: null, error: null } });
    expect(await removeCollectPersonAsOffice("sunrise", { studentId: CHILD, personId: UNCLE })).toEqual({ ok: false, error: "You can't change this list: the school chose who keeps it." });
    expect(rpcs(db)).toEqual([]);
  });
});
