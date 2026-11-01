import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { createStandInCopy } from "./stand-in-copy.mjs";
import { diaryNamespace, documentFor, sharedNamespace } from "./copy.mjs";
import {
  copyAfterWrite,
  findRelated,
  forgetEntry,
  refusalFor,
  remember,
  removeCopies,
  removeRecordNote,
  searchOwnMemory,
  sendCopies,
} from "./operations";

/**
 * Memory's operations with Supabase mocked and the copy as the stand-in. The
 * database's own rules (whose diary, which child, versions, permanence) are
 * proven in the tenant-isolation suite; here: what each function asks the
 * database, the refusals as reasons, and the copy: sent in order, recorded on
 * the row, never failing a write, left unsent for later when it fails, and
 * removed again when its version was deleted meanwhile.
 */

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const USER = id(2);

const row = (n: number, extra: Record<string, unknown> = {}) => ({
  id: id(n),
  school_id: SCHOOL,
  owner_user_id: USER,
  side: "staff",
  chain_id: id(n),
  replaces_id: null,
  kind: "note",
  body: `Note ${n}`,
  about_on: "2026-10-30",
  until_on: null,
  due_on: null,
  done_at: null,
  noted_at: `2026-10-30T09:0${n % 10}:00Z`,
  source: "page",
  copy_state: "waiting",
  ...extra,
});

const db = (responses: MockResponses = {}) => createMockSupabase({ user: { id: USER }, responses });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("refusalFor", () => {
  it("reads the database's hints, takes 42501 as not yours, and logs anything else as try again", () => {
    expect(refusalFor({ hint: "memory_out_of_reach" }, "x")).toBe("out_of_reach");
    expect(refusalFor({ hint: "memory_replaced" }, "x")).toBe("replaced");
    expect(refusalFor({ code: "42501" }, "x")).toBe("not_yours");
    expect(refusalFor({ code: "08006", message: "connection lost" }, "x")).toBe("try_again");
    expect(console.error).toHaveBeenCalledTimes(1);
  });
});

describe("remember", () => {
  it("passes every field, null for what is left out, and answers the new id", async () => {
    const supabase = db({ "rpc.remember": { data: id(10) } });
    const result = await remember(supabase as never, {
      schoolId: SCHOOL,
      key: id(9),
      side: "parent",
      kind: "preference",
      body: "Prefers a call after 6 pm.",
      aboutOn: null,
      dueOn: null,
      studentId: id(3),
      sectionId: null,
      applicationId: null,
      staffId: null,
      sourcePlace: "/parent/memory",
    });
    expect(result).toEqual({ ok: true, value: id(10) });
    expect(supabase.callsFor("rpc.remember")[0]!.args[0]).toEqual({
      s: SCHOOL,
      p_key: id(9),
      p_side: "parent",
      p_kind: "preference",
      p_body: "Prefers a call after 6 pm.",
      p_about_on: null,
      p_due_on: null,
      p_student: id(3),
      p_section: null,
      p_application: null,
      p_staff: null,
      p_source_place: "/parent/memory",
    });
  });

  it("answers the database's refusal as a reason", async () => {
    const supabase = db({ "rpc.remember": { error: { code: "42501", hint: "memory_not_member" } } });
    const result = await remember(supabase as never, {
      schoolId: SCHOOL, key: id(9), side: "staff", kind: "note", body: "x", aboutOn: null, dueOn: null,
      studentId: null, sectionId: null, applicationId: null, staffId: null, sourcePlace: null,
    });
    expect(result).toEqual({ ok: false, refusal: "not_member" });
  });
});

describe("deleting", () => {
  it("forgets an entry and answers its copies in the owner's namespace", async () => {
    const supabase = db({
      "personal_memory.select": { data: { school_id: SCHOOL, side: "staff", owner_user_id: USER } },
      "rpc.forget_memory": { data: [id(10), id(11)] },
    });
    expect(await forgetEntry(supabase as never, id(11))).toEqual({
      ok: true,
      value: { namespace: `school-${SCHOOL}-staff-${USER}`, documentIds: [id(10), id(11)] },
    });
  });

  it("refuses an entry the person cannot read without asking to delete it", async () => {
    const supabase = db({ "personal_memory.select": { data: null } });
    expect(await forgetEntry(supabase as never, id(11))).toEqual({ ok: false, refusal: "not_yours" });
    expect(supabase.callsFor("rpc.forget_memory")).toHaveLength(0);
  });

  it("removes a note on record as the admin, its copies in the school's shared namespace", async () => {
    const supabase = db({
      "record_notes.select": { data: { school_id: SCHOOL } },
      "rpc.remove_record_note": { data: [id(20)] },
    });
    expect(await removeRecordNote(supabase as never, id(20))).toEqual({
      ok: true,
      value: { namespace: `school-${SCHOOL}-shared`, documentIds: [id(20)] },
    });
  });

  it("removes copies from Supermemory, and leaves a failure to the re-index command", async () => {
    const copy = createStandInCopy();
    await copy.send("ns-1", { id: "d1", content: "x", date: "2026-10-30", metadata: { entry_id: "d1" }, context: "" });
    await removeCopies(copy, { namespace: "ns-1", documentIds: ["d1"] });
    expect(await copy.listDocuments("ns-1")).toEqual([]);
    copy.failing = true;
    await removeCopies(copy, { namespace: "ns-1", documentIds: ["d2"] });
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining("re-index"));
  });
});

describe("the copy", () => {
  it("sends versions in the order they were noted and records each as sent", async () => {
    const supabase = db({ "personal_memory.select": { data: [row(1), row(2)] } });
    const copy = createStandInCopy();
    expect(await sendCopies(supabase as never, copy, "personal_memory", [id(1), id(2)])).toEqual({ sent: 2, failed: 0 });
    expect(copy.sent.map((s) => s.id)).toEqual([id(1), id(2)]);
    expect(supabase.callsFor("personal_memory").map((c) => c.method)).toContain("order");
    expect(supabase.callsFor("rpc.memory_copy_made").map((c) => c.args[0])).toEqual([
      { p_entry: id(1), p_state: "sent", p_document_id: id(1) },
      { p_entry: id(2), p_state: "sent", p_document_id: id(2) },
    ]);
  });

  it("sends a version closed after its copy was made as a replacement of that copy, not an addition to it", async () => {
    const space = `school-${SCHOOL}-staff-${USER}`;
    const copy = createStandInCopy();
    await sendCopies(db({ "personal_memory.select": { data: [row(1)] } }) as never, copy, "personal_memory", [id(1)]);
    const closed = row(1, { until_on: "2026-11-01", copy_state: "sent", copy_document_id: id(1) });
    await sendCopies(db({ "personal_memory.select": { data: [closed] } }) as never, copy, "personal_memory", [id(1)]);
    expect(copy.namespaces.get(space)!.get(id(1))!.content).toBe("Note 1\nNo longer true from 2026-11-01.");
  });

  it("records a failed send as failed, to be sent again", async () => {
    const supabase = db({ "personal_memory.select": { data: [row(1)] } });
    const copy = createStandInCopy();
    copy.failing = true;
    expect(await sendCopies(supabase as never, copy, "personal_memory", [id(1)])).toEqual({ sent: 0, failed: 1 });
    expect(supabase.callsFor("rpc.memory_copy_made")[0]!.args[0]).toEqual({ p_entry: id(1), p_state: "failed" });
  });

  it("removes the new copy again when its version was deleted while it was being sent", async () => {
    const supabase = db({
      "personal_memory.select": { data: [row(1)] },
      "rpc.memory_copy_made": { error: { code: "42501", hint: "memory_not_yours" } },
    });
    const copy = createStandInCopy();
    await sendCopies(supabase as never, copy, "personal_memory", [id(1)]);
    expect(await copy.listDocuments(`school-${SCHOOL}-staff-${USER}`)).toEqual([]);
  });

  it("does nothing without a copy (no product key), so a write never waits on Supermemory", async () => {
    const supabase = db();
    expect(await sendCopies(supabase as never, null, "personal_memory", [id(1)])).toEqual({ sent: 0, failed: 0 });
    await copyAfterWrite(supabase as never, null, { table: "personal_memory", ids: [id(1)], schoolId: SCHOOL });
    expect(supabase.calls).toHaveLength(0);
  });

  it("after a write, sends it and then the person's own versions still unsent at that school", async () => {
    let reads = 0;
    const supabase = db({
      // First the version just written; then the unsent lists (the diary's,
      // then the notes on record's); then the unsent diary version itself.
      "personal_memory.select": () => {
        reads += 1;
        if (reads === 1) return { data: [row(1)] };
        if (reads === 2) return { data: [{ id: id(1) }, { id: id(5) }] };
        return { data: [row(5, { copy_state: "failed" })] };
      },
      "record_notes.select": { data: [] },
    });
    const copy = createStandInCopy();
    await copyAfterWrite(supabase as never, copy, { table: "personal_memory", ids: [id(1)], schoolId: SCHOOL });
    expect(copy.sent.map((s) => s.id)).toEqual([id(1), id(5)]);
    const unsentQuery = supabase.callsFor("personal_memory").filter((c) => c.method === "eq").map((c) => c.args);
    expect(unsentQuery).toContainEqual(["owner_user_id", USER]);
  });
});

describe("searching by meaning (the memory plan, pull request 8)", () => {
  const STAFF = id(3);
  const CHILD = id(40);

  async function filled() {
    const copy = createStandInCopy();
    const mine = diaryNamespace(SCHOOL, "staff", USER);
    await copy.send(mine, documentFor("personal_memory", row(10, { body: "Kabir's reading log is missing again.", student_id: CHILD })));
    await copy.send(mine, documentFor("personal_memory", row(11, { body: "Library books to return before the reading week." })));
    const shared = sharedNamespace(SCHOOL);
    await copy.send(shared, documentFor("record_notes", row(20, { body: "Reading glasses: Kabir sits in front.", student_id: CHILD, writer_staff_id: STAFF })));
    await copy.send(shared, documentFor("record_notes", row(21, { body: "Kabir's reading log: support twice a week.", student_id: CHILD, writer_staff_id: id(4) })));
    return copy;
  }

  it("looks in the person's own diary and their own notes on record, never a colleague's", async () => {
    const hits = await searchOwnMemory(await filled(), { schoolId: SCHOOL, userId: USER, staffId: STAFF }, "reading");
    expect(hits!.map((h) => h.entryId).sort()).toEqual([id(10), id(11), id(20)]);
  });

  it("asks for close matches only, so a search does not list every note it holds", async () => {
    const copy = await filled();
    const search = vi.spyOn(copy, "search");
    await searchOwnMemory(copy, { schoolId: SCHOOL, userId: USER, staffId: STAFF }, "reading");
    expect(search).toHaveBeenCalledTimes(2);
    for (const call of search.mock.calls) expect(call[2]).toEqual(expect.objectContaining({ threshold: 0.5 }));
  });

  it("answers null without a copy, without words, or when a search fails, so the page matches the words itself", async () => {
    const who = { schoolId: SCHOOL, userId: USER, staffId: STAFF };
    expect(await searchOwnMemory(null, who, "reading")).toBeNull();
    const copy = await filled();
    expect(await searchOwnMemory(copy, who, "  ")).toBeNull();
    copy.failing = true;
    expect(await searchOwnMemory(copy, who, "reading")).toBeNull();
  });

  it("finds what is related to a note about a child among what the reader may see about that child, the entry itself left out", async () => {
    const copy = await filled();
    const supabase = db({
      "personal_memory.select": { data: { chain_id: id(10), body: "Kabir's reading log is missing again.", student_id: CHILD, application_id: null } },
      "rpc.memory_about": {
        data: [
          { entry_id: id(10), chain_id: id(10), on_record: false, mine: true, kind: "note", body: "Kabir's reading log is missing again.", about_on: "2026-10-30", until_on: null, due_on: null, done_at: null, noted_at: "2026-10-30T09:00:00Z", corrected: false, writer_name: null },
          { entry_id: id(21), chain_id: id(21), on_record: true, mine: false, kind: "note", body: "Kabir's reading log: support twice a week.", about_on: "2026-10-30", until_on: null, due_on: null, done_at: null, noted_at: "2026-10-30T09:01:00Z", corrected: false, writer_name: "Ritu Sharma" },
        ],
      },
    });
    const related = await findRelated(supabase as never, copy, { schoolId: SCHOOL, userId: USER }, { id: id(10), onRecord: false });
    expect(related!.map((r) => r.entry_id)).toEqual([id(21)]);
    expect(supabase.callsFor("personal_memory")).toContainEqual(expect.objectContaining({ method: "eq", args: ["id", id(10)] }));
  });

  it("answers nothing for an entry the reader may not see, and null when Supermemory cannot say", async () => {
    const copy = await filled();
    const none = db({ "record_notes.select": { data: null } });
    expect(await findRelated(none as never, copy, { schoolId: SCHOOL, userId: USER }, { id: id(20), onRecord: true })).toEqual([]);
    const seen = db({
      "personal_memory.select": { data: { chain_id: id(11), body: "Library books to return.", student_id: null, application_id: null } },
      "rpc.my_memory_list": { data: [] },
    });
    copy.failing = true;
    expect(await findRelated(seen as never, copy, { schoolId: SCHOOL, userId: USER }, { id: id(11), onRecord: false })).toBeNull();
    expect(await findRelated(seen as never, null, { schoolId: SCHOOL, userId: USER }, { id: id(11), onRecord: false })).toBeNull();
  });
});
