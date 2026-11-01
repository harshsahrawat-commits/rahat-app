import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { createStandInCopy } from "./stand-in-copy.mjs";
import {
  copyAfterWrite,
  forgetEntry,
  refusalFor,
  remember,
  removeCopies,
  removeRecordNote,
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
