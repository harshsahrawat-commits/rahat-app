import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import {
  commentOnDocument,
  createDocument,
  createUploadEntry,
  handOverDocuments,
  lockDocument,
  recordUpload,
  refusalFor,
  restoreDocument,
  saveAsCopy,
  saveDocument,
  schoolSlidesTemplate,
  setSchoolSlidesTemplate,
  shareDocument,
  unshareDocument,
} from "./operations";
import { DOCUMENTS_WORDS } from "./words";

/**
 * The Workspace's operations with Supabase mocked. The database's own rules
 * (who may open, edit or own a document, the lock, the version check, current
 * staff only) are proven in the tenant-isolation suite; here: what each
 * function asks the database, and its refusals as reasons.
 */

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const DOC = id(2);

const db = (responses: MockResponses = {}) => createMockSupabase({ user: { id: id(9) }, responses });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("refusalFor", () => {
  it("reads every hint the migration raises, takes 42501 as no access, and logs anything else as try again", () => {
    expect(refusalFor({ hint: "documents_stale" }, "x")).toBe("stale");
    expect(refusalFor({ hint: "documents_locked" }, "x")).toBe("locked");
    expect(refusalFor({ code: "42501" }, "x")).toBe("no_access");
    expect(refusalFor({ code: "08006", message: "connection lost" }, "x")).toBe("try_again");
    expect(console.error).toHaveBeenCalledTimes(1);
  });

  it("has words for every reason", () => {
    for (const hint of ["not_staff", "title", "kind", "not_found", "no_access", "locked", "not_locked", "stale", "body", "share", "comment", "deleted", "file", "not_admin"]) {
      const reason = refusalFor({ hint: `documents_${hint}` }, "x");
      expect(reason).toBe(hint);
      expect(DOCUMENTS_WORDS.refusals[reason]).toBeTruthy();
    }
  });
});

describe("restoreDocument", () => {
  it("brings the document back, and answers the admin's relieving letter for Mr Khan, while Mr Verma (office) writes his, as a colleague now writing one (#1573 review)", async () => {
    const ok = db({ "rpc.restore_document": { data: null, error: null } });
    expect(await restoreDocument(ok as never, DOC)).toEqual({ ok: true, value: null });
    expect(ok.callsFor("rpc.restore_document").map((c) => c.args[0])).toEqual([{ p_document: DOC }]);
    const refused = db({ "rpc.restore_document": { data: null, error: { code: "23505", hint: "documents_letter_being_written", message: "someone else is now writing" } } });
    expect(await restoreDocument(refused as never, DOC)).toEqual({ ok: false, refusal: "letter_being_written" });
    expect(DOCUMENTS_WORDS.refusals.letter_being_written).toBe(
      "Someone else is now writing a relieving letter about this person, so this one can't come back. Ask them to share theirs with you.",
    );
  });
});

describe("createDocument", () => {
  it("makes a document in the person's school, leaving the body to the database when none is given", async () => {
    const supabase = db({ "rpc.create_document": { data: DOC } });
    expect(await createDocument(supabase as never, { schoolId: SCHOOL, title: "PTM letter" })).toEqual({ ok: true, value: DOC });
    expect(supabase.callsFor("rpc.create_document")[0]!.args[0]).toEqual({
      p_school_id: SCHOOL,
      p_kind: "document",
      p_title: "PTM letter",
      p_is_template: false,
    });
  });

  it("passes a body, a template flag and the original Word file when given", async () => {
    const supabase = db({ "rpc.create_document": { data: DOC } });
    const body = { type: "doc", content: [{ type: "paragraph" }] };
    await createDocument(supabase as never, { schoolId: SCHOOL, title: "T", body, isTemplate: true, fileId: id(5) });
    expect(supabase.callsFor("rpc.create_document")[0]!.args[0]).toMatchObject({ p_body: body, p_is_template: true, p_file_id: id(5) });
  });

  it("answers the database's refusal as a reason", async () => {
    const supabase = db({ "rpc.create_document": { error: { hint: "documents_not_staff", code: "42501" } } });
    expect(await createDocument(supabase as never, { schoolId: SCHOOL, title: "T" })).toEqual({ ok: false, refusal: "not_staff" });
  });
});

describe("an upload's entry", () => {
  it("is an upload in the Workspace, naming the recorded file", async () => {
    const supabase = db({ "rpc.create_document": { data: DOC } });
    await createUploadEntry(supabase as never, { schoolId: SCHOOL, title: "Old circular", fileId: id(5) });
    expect(supabase.callsFor("rpc.create_document")[0]!.args[0]).toEqual({
      p_school_id: SCHOOL,
      p_kind: "upload",
      p_title: "Old circular",
      p_file_id: id(5),
    });
  });

  it("records the file with the server's fingerprint", async () => {
    const supabase = db({ "rpc.record_upload": { data: id(5) } });
    expect(await recordUpload(supabase as never, { schoolId: SCHOOL, fileId: id(5), originalName: "a.pdf", sha256: "ab".repeat(32) })).toEqual({
      ok: true,
      value: id(5),
    });
    expect(supabase.callsFor("rpc.record_upload")[0]!.args[0]).toEqual({
      p_school_id: SCHOOL,
      p_file_id: id(5),
      p_original_name: "a.pdf",
      p_sha256: "ab".repeat(32),
    });
  });
});

describe("the lock and saving", () => {
  it("asks for the lock, taking over only when told to", async () => {
    const supabase = db({ "rpc.lock_document": { data: "2026-11-02T10:02:00Z" } });
    expect(await lockDocument(supabase as never, DOC)).toEqual({ ok: true, value: "2026-11-02T10:02:00Z" });
    await lockDocument(supabase as never, DOC, true);
    expect(supabase.callsFor("rpc.lock_document").map((c) => c.args[0])).toEqual([
      { p_document: DOC, p_take_over: false },
      { p_document: DOC, p_take_over: true },
    ]);
  });

  it("answers someone else's lock as locked", async () => {
    const supabase = db({ "rpc.lock_document": { error: { hint: "documents_locked", code: "55P03" } } });
    expect(await lockDocument(supabase as never, DOC)).toEqual({ ok: false, refusal: "locked" });
  });

  it("saves on top of the version seen, with a name only when there is one", async () => {
    const supabase = db({ "rpc.save_document": { data: 4 } });
    const body = { type: "doc", content: [] };
    expect(await saveDocument(supabase as never, { documentId: DOC, seenVersion: 3, body })).toEqual({ ok: true, value: 4 });
    await saveDocument(supabase as never, { documentId: DOC, seenVersion: 4, body, name: "Sent to the principal" });
    expect(supabase.callsFor("rpc.save_document").map((c) => c.args[0])).toEqual([
      { p_document: DOC, p_seen_version: 3, p_body: body },
      { p_document: DOC, p_seen_version: 4, p_body: body, p_name: "Sent to the principal" },
    ]);
  });

  it("answers a save behind someone else's as stale, and keeps the words as a copy", async () => {
    const supabase = db({
      "rpc.save_document": { error: { hint: "documents_stale", code: "P0001" } },
      "rpc.create_document": { data: id(7) },
    });
    const body = { type: "doc", content: [{ type: "paragraph" }] };
    expect(await saveDocument(supabase as never, { documentId: DOC, seenVersion: 2, body })).toEqual({ ok: false, refusal: "stale" });
    expect(await saveAsCopy(supabase as never, { schoolId: SCHOOL, title: "PTM letter", body })).toEqual({ ok: true, value: id(7) });
    expect(supabase.callsFor("rpc.create_document")[0]!.args[0]).toMatchObject({ p_title: "PTM letter (copy)", p_body: body, p_kind: "document" });
  });

  const LOCKED = new Date(Date.now() + 60_000).toISOString();

  // The database refused a stale save with 40001 until 20261226080000, which
  // PostgREST 14 repeats without end, so the save is not sent at all (#1817).
  it.each([
    ["document", { type: "doc", content: [] }],
    ["sheet", { type: "sheet", version: 1, tabs: [] }],
    ["presentation", { type: "slides", version: 1, theme: "school", slides: [] }],
  ])("a %s saved from an older tab is answered as stale without sending the save", async (_kind, body) => {
    const supabase = db({
      "workspace_documents.select": { data: { version_no: 3, locked_until: LOCKED } },
      "rpc.lock_document": { data: "2026-12-23T10:02:00Z" },
    });
    expect(await saveDocument(supabase as never, { documentId: DOC, seenVersion: 2, body })).toEqual({ ok: false, refusal: "stale" });
    expect(supabase.callsFor("workspace_documents")).toContainEqual(expect.objectContaining({ method: "eq", args: ["id", DOC] }));
    expect(supabase.callsFor("rpc.save_document")).toHaveLength(0);
  });

  it.each([
    ["documents_locked", "locked"],
    ["documents_waiting", "waiting"],
    ["documents_signing", "signing"],
    ["documents_deleted", "deleted"],
    ["documents_no_access", "no_access"],
  ])("a save from an older tab that would be refused with %s first still says so", async (hint, refusal) => {
    const supabase = db({
      "workspace_documents.select": { data: { version_no: 3, locked_until: LOCKED } },
      "rpc.lock_document": { error: { hint, code: "23514" } },
    });
    expect(await saveDocument(supabase as never, { documentId: DOC, seenVersion: 2, body: {} })).toEqual({ ok: false, refusal });
    expect(supabase.callsFor("rpc.save_document")).toHaveLength(0);
  });

  it("a save whose version cannot be read is not sent, and is tried again", async () => {
    const supabase = db({ "workspace_documents.select": { error: { code: "08006", message: "connection lost" } } });
    expect(await saveDocument(supabase as never, { documentId: DOC, seenVersion: 2, body: {} })).toEqual({ ok: false, refusal: "try_again" });
    expect(supabase.callsFor("rpc.save_document")).toHaveLength(0);
  });

  it("a save from an older tab whose lock was let go is answered by the database, and takes no lock", async () => {
    for (const locked_until of [null, new Date(Date.now() - 120_000).toISOString()]) {
      const supabase = db({
        "workspace_documents.select": { data: { version_no: 3, locked_until } },
        "rpc.save_document": { error: { hint: "documents_not_locked", code: "55P03" } },
      });
      expect(await saveDocument(supabase as never, { documentId: DOC, seenVersion: 2, body: {} })).toEqual({ ok: false, refusal: "not_locked" });
      expect(supabase.callsFor("rpc.lock_document")).toHaveLength(0);
    }
  });

  it("a save from the newest version, or of a document the person cannot see, goes to the database and takes no lock", async () => {
    for (const read of [{ data: { version_no: 2, locked_until: LOCKED } }, { data: null }]) {
      const supabase = db({ "workspace_documents.select": read, "rpc.save_document": { data: 3 } });
      expect(await saveDocument(supabase as never, { documentId: DOC, seenVersion: 2, body: {} })).toEqual({ ok: true, value: 3 });
      expect(supabase.callsFor("rpc.lock_document")).toHaveLength(0);
    }
  });
});

describe("sharing, comments and handing over", () => {
  it("shares and unshares by name", async () => {
    const supabase = db();
    expect(await shareDocument(supabase as never, DOC, id(4), "edit")).toEqual({ ok: true, value: null });
    expect(await unshareDocument(supabase as never, DOC, id(4))).toEqual({ ok: true, value: null });
    expect(supabase.callsFor("rpc.share_document")[0]!.args[0]).toEqual({ p_document: DOC, p_user: id(4), p_access: "edit" });
    expect(supabase.callsFor("rpc.unshare_document")[0]!.args[0]).toEqual({ p_document: DOC, p_user: id(4) });
  });

  it("answers a share with a leaver as the share refusal", async () => {
    const supabase = db({ "rpc.share_document": { error: { hint: "documents_share" } } });
    expect(await shareDocument(supabase as never, DOC, id(4), "view")).toEqual({ ok: false, refusal: "share" });
  });

  it("comments with an anchor, and replies naming the comment", async () => {
    const supabase = db({ "rpc.comment_on_document": { data: id(8) } });
    await commentOnDocument(supabase as never, { documentId: DOC, body: "Check the date", anchor: { block: "b1", quote: "14 Nov" } });
    await commentOnDocument(supabase as never, { documentId: DOC, body: "Done", anchor: {}, parentId: id(8) });
    expect(supabase.callsFor("rpc.comment_on_document").map((c) => c.args[0])).toEqual([
      { p_document: DOC, p_body: "Check the date", p_anchor: { block: "b1", quote: "14 Nov" } },
      { p_document: DOC, p_body: "Done", p_anchor: {}, p_parent: id(8) },
    ]);
  });

  it("hands a leaver's documents over and answers how many moved", async () => {
    const supabase = db({ "rpc.hand_over_documents": { data: 3 } });
    expect(await handOverDocuments(supabase as never, { schoolId: SCHOOL, fromUserId: id(4), toUserId: id(5) })).toEqual({ ok: true, value: 3 });
    const refused = db({ "rpc.hand_over_documents": { error: { hint: "documents_not_admin", code: "42501" } } });
    expect(await handOverDocuments(refused as never, { schoolId: SCHOOL, fromUserId: id(4), toUserId: id(5) })).toEqual({
      ok: false,
      refusal: "not_admin",
    });
  });
});

describe("the school's slide template", () => {
  it("reads it as staff start from it, or nothing when there is none", async () => {
    const BODY = { type: "slides", version: 1, theme: "school", slides: [] };
    let d = db({ "rpc.school_slides_template": { data: [{ document_id: DOC, title: "PTM", body: BODY }] } });
    expect(await schoolSlidesTemplate(d as never, SCHOOL)).toEqual({ ok: true, value: { documentId: DOC, title: "PTM", body: BODY } });
    expect(d.callsFor("rpc.school_slides_template")[0]!.args[0]).toEqual({ p_school_id: SCHOOL });
    d = db({ "rpc.school_slides_template": { data: [] } });
    expect(await schoolSlidesTemplate(d as never, SCHOOL)).toEqual({ ok: true, value: null });
    d = db({ "rpc.school_slides_template": { error: { code: "08006", message: "down" } } });
    expect(await schoolSlidesTemplate(d as never, SCHOOL)).toEqual({ ok: false, refusal: "try_again" });
  });

  it("sets it to one of the person's presentations, or clears it, and reads the database's refusals", async () => {
    let d = db({ "rpc.set_school_slides_template": { data: null } });
    expect(await setSchoolSlidesTemplate(d as never, { schoolId: SCHOOL, documentId: DOC })).toEqual({ ok: true, value: null });
    expect(d.callsFor("rpc.set_school_slides_template")[0]!.args[0]).toEqual({ p_school_id: SCHOOL, p_document: DOC });
    d = db({ "rpc.set_school_slides_template": { data: null } });
    await setSchoolSlidesTemplate(d as never, { schoolId: SCHOOL, documentId: null });
    expect(d.callsFor("rpc.set_school_slides_template")[0]!.args[0]).toEqual({ p_school_id: SCHOOL, p_document: null });
    d = db({ "rpc.set_school_slides_template": { error: { code: "42501", hint: "documents_not_admin" } } });
    expect(await setSchoolSlidesTemplate(d as never, { schoolId: SCHOOL, documentId: DOC })).toEqual({ ok: false, refusal: "not_admin" });
    d = db({ "rpc.set_school_slides_template": { error: { code: "23514", hint: "documents_kind" } } });
    expect(await setSchoolSlidesTemplate(d as never, { schoolId: SCHOOL, documentId: DOC })).toEqual({ ok: false, refusal: "kind" });
  });
});
