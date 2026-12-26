import { describe, expect, it } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { currentStaff, listVersions, listWorkspace, readDocument, readDocumentOnScreen, readOriginalUpload, shareCandidates, signersAmong } from "./reads";

/**
 * The Workspace's reads with Supabase mocked. What each person may open is
 * row-level security's answer, proven in the tenant-isolation suite; here:
 * how the rows become My documents, Shared with me and Deleted, the names,
 * the live lock, and a failed read thrown rather than shown as empty.
 */

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const ME = id(2);
const MEENA = id(3);
const RITU = id(4);
const NOW = new Date("2026-11-02T10:00:00Z");

const staff = [
  { user_id: ME, full_name: "Asha Rao", email: "asha@x.test", role: "teacher", joined_on: null, left_on: null },
  { user_id: MEENA, full_name: "Meena Iyer", email: "meena@x.test", role: "teacher", joined_on: "2026-06-01", left_on: null },
  { user_id: RITU, full_name: null, email: "ritu@x.test", role: "office", joined_on: null, left_on: null },
];

const doc = (n: number, extra: Record<string, unknown> = {}) => ({
  id: id(100 + n),
  title: `Doc ${n}`,
  kind: "document",
  is_template: false,
  owner_id: ME,
  version_no: 0,
  locked_by: null,
  locked_until: null,
  deleted_at: null,
  updated_at: `2026-11-0${n % 2 ? 1 : 2}T09:00:00Z`,
  ...extra,
});

const db = (responses: MockResponses) => createMockSupabase({ user: { id: ME }, responses: { "staff.select": { data: staff }, ...responses } });

describe("listWorkspace", () => {
  it("puts the person's own in My documents, others' shared ones in Shared with me, and the last 30 days' deleted in Deleted", async () => {
    const supabase = db({
      "workspace_documents.select": {
        data: [
          doc(1),
          doc(2, { owner_id: MEENA, locked_by: MEENA, locked_until: "2026-11-02T10:01:00Z" }),
          doc(3, { deleted_at: "2026-10-20T09:00:00Z", deleted_by: ME }),
          doc(4, { owner_id: RITU, deleted_at: "2026-11-01T09:00:00Z" }),
          doc(5, { deleted_at: "2026-09-01T09:00:00Z" }),
          doc(6, { owner_id: RITU }),
        ],
      },
      "document_shares.select": { data: [{ document_id: id(102), access: "edit" }, { document_id: id(104), access: "view" }] },
    });
    const w = await listWorkspace(supabase as never, { schoolId: SCHOOL, userId: ME, now: NOW });
    expect(w.mine.map((d) => d.title)).toEqual(["Doc 1"]);
    expect(w.mine[0]).toMatchObject({ ownerName: "You", access: "own", editingBy: null });
    expect(w.shared).toEqual([expect.objectContaining({ title: "Doc 2", ownerName: "Meena Iyer", access: "edit", editingBy: "Meena Iyer" })]);
    // Ritu's document 6 has no share for the person (taken back meanwhile): left out.
    expect(w.deleted.map((d) => d.title)).toEqual(["Doc 4", "Doc 3"]);
    expect(w.deleted[0]).toMatchObject({ ownerName: "ritu@x.test", access: "view" });
    expect(supabase.callsFor("document_shares")).toContainEqual(expect.objectContaining({ method: "eq", args: ["user_id", ME] }));
  });

  it("reads each upload's kind of file, and only the uploads'", async () => {
    const supabase = db({
      "workspace_documents.select": {
        data: [
          doc(1, { kind: "upload", file_id: id(901) }),
          doc(2, { kind: "upload", file_id: id(902) }),
          doc(3, { file_id: id(903) }),
        ],
      },
      "document_shares.select": { data: [] },
      "files.select": { data: [{ id: id(901), content_type: "text/csv" }, { id: id(902), content_type: "application/pdf" }] },
    });
    const w = await listWorkspace(supabase as never, { schoolId: SCHOOL, userId: ME, now: NOW });
    expect(w.mine.map((d) => [d.title, d.fileType])).toEqual([
      ["Doc 2", "application/pdf"],
      ["Doc 1", "text/csv"],
      ["Doc 3", null],
    ]);
    // A Rahat document made from a Word file keeps the file beside it, but is no upload: its file is not read.
    expect(supabase.callsFor("files")).toContainEqual(expect.objectContaining({ method: "in", args: ["id", [id(901), id(902)]] }));
  });

  it("says who saved each document last and when, who the person's own are shared with, and puts the newest change first", async () => {
    const supabase = db({
      "workspace_documents.select": {
        data: [
          doc(1, { version_no: 4, updated_at: "2026-11-02T09:59:00Z" }),
          doc(2, { version_no: 0, updated_at: "2026-11-01T08:00:00Z" }),
          doc(3, { owner_id: MEENA, version_no: 2 }),
        ],
      },
      "document_versions.select": {
        data: [
          { document_id: id(101), saved_at: "2026-10-30T09:00:00Z", saved_by: MEENA },
          { document_id: id(103), saved_at: "2026-11-01T07:00:00Z", saved_by: ME },
        ],
      },
      // The person's own shares (by user), then the shares of their own documents (by document).
      "document_shares.select": (chain) =>
        chain.some((c) => c.method === "in")
          ? { data: [{ document_id: id(101), user_id: MEENA, access: "edit", shared_at: "2026-10-29T09:00:00Z" }] }
          : { data: [{ document_id: id(103), access: "view" }] },
    });
    const w = await listWorkspace(supabase as never, { schoolId: SCHOOL, userId: ME, now: NOW });
    // Doc 2 was never saved: its own change (Sunday) is newer than Doc 1's last save (Friday).
    expect(w.mine.map((d) => d.title)).toEqual(["Doc 2", "Doc 1"]);
    expect(w.mine[1]).toMatchObject({ savedAt: "2026-10-30T09:00:00Z", savedByName: "Meena Iyer", sharedWith: [{ name: "Meena Iyer", access: "edit" }] });
    expect(w.mine[0]).toMatchObject({ savedAt: null, savedByName: null, sharedWith: [] });
    expect(w.shared[0]).toMatchObject({ title: "Doc 3", savedByName: "You", sharedWith: [] });
    // Only the newest version of each saved document is asked for.
    expect(supabase.callsFor("document_versions")).toContainEqual(
      expect.objectContaining({ method: "or", args: [`and(document_id.eq.${id(101)},version_no.eq.4),and(document_id.eq.${id(103)},version_no.eq.2)`] }),
    );
  });

  it("does not list the person among those their own document is shared with, as when a leaver's files passed to Mr Rao, who had it shared with him before", async () => {
    const supabase = db({
      "workspace_documents.select": { data: [doc(1)] },
      "document_shares.select": (chain) =>
        chain.some((c) => c.method === "in")
          ? {
              data: [
                { document_id: id(101), user_id: ME, access: "view", shared_at: "2026-10-28T09:00:00Z" },
                { document_id: id(101), user_id: MEENA, access: "edit", shared_at: "2026-10-29T09:00:00Z" },
              ],
            }
          : { data: [] },
    });
    const w = await listWorkspace(supabase as never, { schoolId: SCHOOL, userId: ME, now: NOW });
    expect(w.mine[0]!.sharedWith).toEqual([{ name: "Meena Iyer", access: "edit" }]);
  });

  it("does not show a lock that has run out", async () => {
    const supabase = db({
      "workspace_documents.select": { data: [doc(1, { locked_by: MEENA, locked_until: "2026-11-02T09:59:00Z" })] },
      "document_shares.select": { data: [] },
    });
    const w = await listWorkspace(supabase as never, { schoolId: SCHOOL, userId: ME, now: NOW });
    expect(w.mine[0]!.editingBy).toBeNull();
  });

  it("throws on a failed read rather than showing an empty Workspace", async () => {
    const supabase = db({ "workspace_documents.select": { error: { message: "down" } }, "document_shares.select": { data: [] } });
    await expect(listWorkspace(supabase as never, { schoolId: SCHOOL, userId: ME, now: NOW })).rejects.toThrow("Supabase read failed");
  });
});

describe("readDocument", () => {
  const row = {
    id: id(101),
    school_id: SCHOOL,
    title: "PTM letter",
    kind: "document",
    is_template: false,
    owner_id: MEENA,
    version_no: 3,
    locked_by: MEENA,
    locked_until: "2026-11-02T10:01:30Z",
    deleted_at: null,
    file_id: null,
  };

  it("answers the newest version, the live lock, the shares and the comments with names", async () => {
    const supabase = db({
      "workspace_documents.select": { data: row },
      "rpc.document_access": { data: "edit" },
      "document_versions.select": { data: { body: { type: "doc", content: [] }, saved_at: "2026-11-02T09:58:00Z", saved_by: MEENA } },
      "document_shares.select": { data: [{ user_id: ME, access: "edit", shared_at: "2026-11-01T08:00:00Z" }] },
      "document_comments.select": {
        data: [{ id: id(7), parent_id: null, author_id: ME, body: "Check the date", anchor: { block: "b1" }, created_at: "2026-11-02T09:00:00Z", resolved_at: null }],
      },
    });
    const view = await readDocument(supabase as never, { schoolId: SCHOOL, documentId: id(101), userId: ME, now: NOW });
    expect(view).toMatchObject({
      title: "PTM letter",
      access: "edit",
      ownerName: "Meena Iyer",
      versionNo: 3,
      savedByName: "Meena Iyer",
      lock: { byMe: false, name: "Meena Iyer", until: "2026-11-02T10:01:30Z" },
      shares: [{ userId: ME, name: "You", access: "edit" }],
      comments: [{ id: id(7), authorName: "You", body: "Check the date", anchor: { block: "b1" }, resolved: false }],
      file: null,
    });
    expect(supabase.callsFor("document_versions")).toContainEqual(expect.objectContaining({ method: "eq", args: ["version_no", 3] }));
  });

  it("opens Mr Khan's own last version of the plans in his last days, when the newer version Mrs Sharma saved after they passed to her is closed to him", async () => {
    const his = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Week 3: fractions" }] }] };
    const supabase = db({
      "workspace_documents.select": { data: { ...row, locked_by: null, locked_until: null } },
      "rpc.document_access": { data: "view" },
      // The database lets him read only the versions saved by the end of his last day (20261202230000).
      "document_versions.select": (chain) =>
        chain.some((c) => c.method === "eq" && c.args[0] === "version_no")
          ? { data: null }
          : { data: { body: his, saved_at: "2026-11-16T09:00:00Z", saved_by: ME } },
      "document_shares.select": { data: [] },
      "document_comments.select": { data: [] },
    });
    const view = await readDocument(supabase as never, { schoolId: SCHOOL, documentId: id(101), userId: ME, now: NOW });
    expect(view).toMatchObject({ access: "view", body: his, savedAt: "2026-11-16T09:00:00Z", savedByName: "You" });
  });

  it("does not list the owner among those their document is shared with, as when a leaver's files passed to Mr Rao, who had it shared with him before", async () => {
    const supabase = db({
      "workspace_documents.select": { data: { ...row, owner_id: ME, locked_by: null, locked_until: null } },
      "rpc.document_access": { data: "own" },
      "document_versions.select": { data: { body: { type: "doc", content: [] }, saved_at: "2026-11-02T09:58:00Z", saved_by: MEENA } },
      "document_shares.select": {
        data: [
          { user_id: ME, access: "view", shared_at: "2026-10-28T09:00:00Z" },
          { user_id: MEENA, access: "edit", shared_at: "2026-10-29T09:00:00Z" },
        ],
      },
      "document_comments.select": { data: [] },
    });
    const view = await readDocument(supabase as never, { schoolId: SCHOOL, documentId: id(101), userId: ME, now: NOW });
    expect(view?.shares).toEqual([{ userId: MEENA, name: "Meena Iyer", access: "edit", sharedAt: "2026-10-29T09:00:00Z" }]);
  });

  it("answers nothing when row-level security finds no document, or the person has no access", async () => {
    expect(await readDocument(db({ "workspace_documents.select": { data: null } }) as never, { schoolId: SCHOOL, documentId: id(101), userId: ME })).toBeNull();
    const noAccess = db({ "workspace_documents.select": { data: row }, "rpc.document_access": { data: null } });
    expect(await readDocument(noAccess as never, { schoolId: SCHOOL, documentId: id(101), userId: ME })).toBeNull();
  });

  it("carries an upload's file", async () => {
    const supabase = db({
      "workspace_documents.select": { data: { ...row, kind: "upload", version_no: 0, locked_by: null, locked_until: null, file_id: id(9), owner_id: ME } },
      "rpc.document_access": { data: "own" },
      "files.select": { data: { id: id(9), original_name: "old.docx", content_type: "application/msword", size_bytes: 2048 } },
    });
    const view = await readDocument(supabase as never, { schoolId: SCHOOL, documentId: id(101), userId: ME, now: NOW });
    expect(view).toMatchObject({ kind: "upload", body: null, lock: null, file: { id: id(9), name: "old.docx", sizeBytes: 2048 } });
    expect(supabase.callsFor("document_versions")).toEqual([]);
  });
});

describe("readOriginalUpload", () => {
  it("finds the upload holding the file, one still in the Workspace before one in Deleted, the oldest first", async () => {
    const supabase = db({ "workspace_documents.select": { data: [{ id: id(150) }] } });
    expect(await readOriginalUpload(supabase as never, { schoolId: SCHOOL, fileId: id(9) })).toBe(id(150));
    const calls = supabase.callsFor("workspace_documents");
    expect(calls).toContainEqual(expect.objectContaining({ method: "eq", args: ["school_id", SCHOOL] }));
    expect(calls).toContainEqual(expect.objectContaining({ method: "eq", args: ["file_id", id(9)] }));
    expect(calls).toContainEqual(expect.objectContaining({ method: "eq", args: ["kind", "upload"] }));
    expect(calls).toContainEqual(expect.objectContaining({ method: "order", args: ["deleted_at", { ascending: true, nullsFirst: true }] }));
    expect(calls).toContainEqual(expect.objectContaining({ method: "order", args: ["created_at", { ascending: true }] }));
    expect(calls).toContainEqual(expect.objectContaining({ method: "limit", args: [1] }));
  });

  it("answers nothing when no upload of the file is the person's to open, and throws a failed read", async () => {
    expect(await readOriginalUpload(db({ "workspace_documents.select": { data: [] } }) as never, { schoolId: SCHOOL, fileId: id(9) })).toBeNull();
    const failed = db({ "workspace_documents.select": { data: null, error: { message: "boom" } } });
    await expect(readOriginalUpload(failed as never, { schoolId: SCHOOL, fileId: id(9) })).rejects.toThrow();
  });
});

describe("readDocumentOnScreen", () => {
  const row = { title: "4-A marks, UT1 and UT2", kind: "sheet", locked_by: ME, locked_until: "2026-11-02T10:01:30Z", deleted_at: null, file_id: null };
  const at = { schoolId: SCHOOL, documentId: id(101), userId: ME, now: NOW };

  it("answers the name, the kind and who is editing it, in two reads", async () => {
    const supabase = db({ "workspace_documents.select": { data: row }, "rpc.document_access": { data: "own" } });
    expect(await readDocumentOnScreen(supabase as never, at)).toEqual({ title: "4-A marks, UT1 and UT2", kind: "sheet", contentType: null, access: "own", editing: "you" });
    expect(supabase.callsFor("workspace_documents")).toContainEqual(expect.objectContaining({ method: "eq", args: ["school_id", SCHOOL] }));
    expect(supabase.callsFor("document_versions")).toEqual([]);
    expect(supabase.callsFor("document_comments")).toEqual([]);
  });

  it("says a colleague holds the lock without naming them, and nobody once it has run out", async () => {
    const colleague = db({ "workspace_documents.select": { data: { ...row, locked_by: MEENA } }, "rpc.document_access": { data: "edit" } });
    expect(await readDocumentOnScreen(colleague as never, at)).toMatchObject({ access: "edit", editing: "colleague" });
    const ranOut = db({ "workspace_documents.select": { data: { ...row, locked_until: "2026-11-02T09:59:00Z" } }, "rpc.document_access": { data: "view" } });
    expect(await readDocumentOnScreen(ranOut as never, at)).toMatchObject({ access: "view", editing: null });
  });

  it("carries an upload's kind of file", async () => {
    const supabase = db({
      "workspace_documents.select": { data: { ...row, kind: "upload", locked_by: null, locked_until: null, file_id: id(9) } },
      "rpc.document_access": { data: "own" },
      "files.select": { data: { content_type: "application/vnd.ms-excel" } },
    });
    expect(await readDocumentOnScreen(supabase as never, at)).toMatchObject({ kind: "upload", contentType: "application/vnd.ms-excel", editing: null });
  });

  it("answers nothing for a document the person cannot open, or one in the Deleted list", async () => {
    expect(await readDocumentOnScreen(db({ "workspace_documents.select": { data: null }, "rpc.document_access": { data: null } }) as never, at)).toBeNull();
    expect(await readDocumentOnScreen(db({ "workspace_documents.select": { data: row }, "rpc.document_access": { data: null } }) as never, at)).toBeNull();
    const deleted = db({ "workspace_documents.select": { data: { ...row, deleted_at: "2026-11-01T08:00:00Z" } }, "rpc.document_access": { data: "own" } });
    expect(await readDocumentOnScreen(deleted as never, at)).toBeNull();
  });

  it("throws a failed read rather than answering nothing", async () => {
    const failed = db({ "workspace_documents.select": { data: null, error: { message: "boom" } }, "rpc.document_access": { data: "own" } });
    await expect(readDocumentOnScreen(failed as never, at)).rejects.toThrow();
  });
});

describe("listVersions and shareCandidates", () => {
  it("lists versions newest first with who saved them", async () => {
    const supabase = db({
      "document_versions.select": {
        data: [
          { version_no: 2, name: "Sent to the principal", saved_at: "2026-11-02T09:00:00Z", saved_by: ME },
          { version_no: 1, name: null, saved_at: "2026-11-01T09:00:00Z", saved_by: MEENA },
        ],
      },
    });
    expect(await listVersions(supabase as never, { schoolId: SCHOOL, documentId: id(101), userId: ME })).toEqual([
      { versionNo: 2, name: "Sent to the principal", savedAt: "2026-11-02T09:00:00Z", savedByName: "You" },
      { versionNo: 1, name: null, savedAt: "2026-11-01T09:00:00Z", savedByName: "Meena Iyer" },
    ]);
  });

  it("offers the school's current staff with a sign-in, by name, without the person", async () => {
    const supabase = db({});
    expect(await shareCandidates(supabase as never, { schoolId: SCHOOL, userId: ME, now: NOW })).toEqual([
      { userId: MEENA, name: "Meena Iyer" },
      { userId: RITU, name: "ritu@x.test" },
    ]);
    expect(supabase.callsFor("staff")).toContainEqual(expect.objectContaining({ method: "or", args: ["left_on.is.null,left_on.gte.2026-11-02"] }));
  });
});

// Before their first day a colleague signs in and sees the staff list, but no work waits on them (#1580, Harsh,
// 22 December 2026): send_for_signing() refuses them through signing_staff_today(), so the Issue panel does not
// offer them. supabase/rls.integration.test.ts compares this list with the database's answer.
describe("who an issuer can ask to sign, before and after a colleague's first day", () => {
  const KUMAR = id(5);
  const ADMIN = id(6);
  const joining = [
    ...staff,
    { user_id: KUMAR, full_name: "Mr Kumar", email: "kumar@x.test", role: "teacher", joined_on: "2026-11-09", left_on: null },
    { user_id: ADMIN, full_name: "School admin", email: "admin@x.test", role: "admin", joined_on: "2026-11-09", left_on: null },
  ];
  const joiningDb = () => createMockSupabase({ user: { id: ME }, responses: { "staff.select": { data: joining } } });

  it("Mr Kumar, added on 2 November with his first day on 9 November, can be shared with but is not offered as a signer", async () => {
    const all = await currentStaff(joiningDb() as never, { schoolId: SCHOOL, now: NOW });
    expect(signersAmong(all).map((x) => x.name)).toEqual(["Asha Rao", "Meena Iyer", "ritu@x.test", "School admin"]);
    expect((await shareCandidates(joiningDb() as never, { schoolId: SCHOOL, userId: ME, now: NOW })).map((x) => x.name)).toContain("Mr Kumar");
  });

  it("on 9 November, his first day, Mr Kumar is offered as a signer", async () => {
    const all = await currentStaff(joiningDb() as never, { schoolId: SCHOOL, now: new Date("2026-11-09T03:00:00Z") });
    expect(signersAmong(all).map((x) => x.name)).toContain("Mr Kumar");
  });

  it("the admin account is offered as a signer from the day it is set up, whatever its joining day says", async () => {
    const all = await currentStaff(joiningDb() as never, { schoolId: SCHOOL, now: NOW });
    expect(signersAmong(all)).toContainEqual({ userId: ADMIN, name: "School admin" });
  });

  it("reads each colleague's role and joining day, which decide whether they can sign", async () => {
    const supabase = joiningDb();
    await currentStaff(supabase as never, { schoolId: SCHOOL, now: NOW });
    const select = supabase.callsFor("staff").find((c) => c.method === "select");
    expect(String(select?.args[0]).split(/,\s*/)).toEqual(expect.arrayContaining(["role", "joined_on"]));
  });
});
