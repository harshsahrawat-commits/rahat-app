import { describe, expect, it, vi } from "vitest";
import {
  contextFor,
  createSupermemoryCopy,
  describeError,
  diaryNamespace,
  documentFor,
  namespaceFor,
  productKey,
  schoolPrefix,
  sharedNamespace,
} from "./copy.mjs";
import { createStandInCopy } from "./stand-in-copy.mjs";

/**
 * Memory's copy in Supermemory, without Supermemory: the namespaces, the
 * document a version becomes, the key (Rahat's own, never the agents'), and
 * the copy over a fake of the v5 SDK, which never throws. The stand-in the
 * other tests use is checked against the same interface.
 */

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const USER = id(2);
const CHILD = id(3);

const diaryRow = {
  id: id(10),
  school_id: SCHOOL,
  owner_user_id: USER,
  side: "staff",
  chain_id: id(10),
  replaces_id: null,
  kind: "commitment",
  body: "  Call Aarav's mother about the trip form.  ",
  about_on: "2026-10-30",
  until_on: null,
  due_on: "2026-11-02",
  done_at: null,
  noted_at: "2026-10-30T09:00:00Z",
  source: "page",
  student_id: CHILD,
  section_id: null,
  application_id: null,
  staff_id: null,
};

describe("namespaces", () => {
  it("names a diary by school, side and person, and the shared file by school, all under the school's prefix", () => {
    expect(diaryNamespace(SCHOOL, "staff", USER)).toBe(`school-${SCHOOL}-staff-${USER}`);
    expect(diaryNamespace(SCHOOL, "parent", USER)).toBe(`school-${SCHOOL}-parent-${USER}`);
    expect(sharedNamespace(SCHOOL)).toBe(`school-${SCHOOL}-shared`);
    for (const ns of [diaryNamespace(SCHOOL, "staff", USER), sharedNamespace(SCHOOL)]) {
      expect(ns.startsWith(schoolPrefix(SCHOOL))).toBe(true);
      expect(ns.length).toBeLessThanOrEqual(100);
    }
  });

  it("refuses a side that is neither, and anything Supermemory would not accept", () => {
    expect(() => diaryNamespace(SCHOOL, "admin", USER)).toThrow();
    expect(() => sharedNamespace("a b")).toThrow();
  });

  it("puts a diary version in its owner's namespace and a note on record in the school's shared one", () => {
    expect(namespaceFor("personal_memory", diaryRow)).toBe(`school-${SCHOOL}-staff-${USER}`);
    expect(namespaceFor("record_notes", { ...diaryRow, side: undefined })).toBe(`school-${SCHOOL}-shared`);
  });
});

describe("documentFor", () => {
  it("is the version's own id, the words with the dates that change how they read, dated by the day it is about", () => {
    const doc = documentFor("personal_memory", { ...diaryRow, done_at: "2026-11-01T10:00:00Z", until_on: "2026-11-03" });
    expect(doc.id).toBe(id(10));
    expect(doc.date).toBe("2026-10-30");
    expect(doc.content).toBe("Call Aarav's mother about the trip form.\nDue by 2026-11-02.\nDone.\nNo longer true from 2026-11-03.");
  });

  it("carries ids in the metadata and leaves out what is empty", () => {
    const doc = documentFor("personal_memory", diaryRow);
    expect(doc.metadata).toEqual({
      rahat_table: "personal_memory",
      entry_id: id(10),
      chain_id: id(10),
      about_on: "2026-10-30",
      source: "page",
      on_record: false,
      kind: "commitment",
      side: "staff",
      due_on: "2026-11-02",
      student_id: CHILD,
    });
  });

  it("marks a note on record as on record, with its writer and the version it replaces", () => {
    const doc = documentFor("record_notes", {
      ...diaryRow,
      id: id(11),
      replaces_id: id(10),
      kind: undefined,
      side: undefined,
      due_on: undefined,
      writer_staff_id: id(12),
    });
    expect(doc.metadata).toMatchObject({ rahat_table: "record_notes", on_record: true, replaces_id: id(10), writer_staff_id: id(12) });
    expect(doc.metadata).not.toHaveProperty("kind");
  });
});

describe("contextFor", () => {
  it("describes each kind of space in Rahat's words, within Supermemory's 1500 characters", () => {
    const spaces = [contextFor("personal_memory", "staff"), contextFor("personal_memory", "parent"), contextFor("record_notes", undefined)];
    for (const text of spaces) {
      expect(text.length).toBeLessThanOrEqual(1500);
      expect(text).toContain("a Section is its division (8-B)");
      expect(text).toContain("never join facts about two different children");
    }
    expect(spaces[0]).toContain("member of staff's private diary");
    expect(spaces[1]).toContain("one parent's private diary");
    expect(spaces[2]).toContain("shared file");
    expect(documentFor("personal_memory", diaryRow).context).toBe(spaces[0]);
  });
});

describe("productKey", () => {
  it("is only SUPERMEMORY_PRODUCT_KEY, never the coding agents' SUPERMEMORY_API_KEY", () => {
    expect(productKey({ SUPERMEMORY_PRODUCT_KEY: " sm_product " })).toBe("sm_product");
    expect(productKey({ SUPERMEMORY_API_KEY: "sm_agents" })).toBeNull();
    expect(productKey({ SUPERMEMORY_PRODUCT_KEY: "  " })).toBeNull();
  });

  it("makes no copy at all without a key", () => {
    expect(createSupermemoryCopy(null)).toBeNull();
  });
});

function fakeClient() {
  return {
    add: vi.fn(async (_ns: string, req: { id?: string }) => ({ id: req.id ?? "generated", status: "queued" })),
    search: vi.fn(),
    list: vi.fn(),
    documents: { delete: vi.fn(async () => ({})), update: vi.fn(async () => ({})) },
    namespaces: { list: vi.fn(), delete: vi.fn(async () => ({})) },
  };
}

describe("the copy over Supermemory's SDK", () => {
  it("sends a version with its id, date and metadata into the namespace", async () => {
    const client = fakeClient();
    const copy = createSupermemoryCopy("sm_product", { client: client as never, log: () => {} })!;
    const doc = documentFor("personal_memory", diaryRow);
    expect(await copy.send("ns-1", doc)).toEqual({ ok: true, documentId: id(10) });
    expect(client.add).toHaveBeenCalledWith("ns-1", {
      content: doc.content,
      id: doc.id,
      date: doc.date,
      metadata: doc.metadata,
      supportingContext: doc.context,
      dreaming: "instant",
    });
  });

  it("replaces the words of a version sent before, and adds it afresh when Supermemory no longer has it", async () => {
    const client = fakeClient();
    const copy = createSupermemoryCopy("sm_product", { client: client as never, log: () => {} })!;
    const doc = documentFor("personal_memory", { ...diaryRow, until_on: "2026-11-03" });
    expect(await copy.send("ns-1", doc, id(10))).toEqual({ ok: true, documentId: id(10) });
    expect(client.documents.update).toHaveBeenCalledWith("ns-1", id(10), {
      content: doc.content,
      date: doc.date,
      metadata: doc.metadata,
      supportingContext: doc.context,
      dreaming: "instant",
    });
    expect(client.add).not.toHaveBeenCalled();

    client.documents.update.mockRejectedValueOnce(Object.assign(new Error("Not found"), { statusCode: 404 }));
    expect(await copy.send("ns-1", doc, id(10))).toEqual({ ok: true, documentId: id(10) });
    expect(client.add).toHaveBeenCalledTimes(1);

    client.documents.update.mockRejectedValueOnce(Object.assign(new Error("Payment required"), { statusCode: 402 }));
    expect(await copy.send("ns-1", doc, id(10))).toEqual({ ok: false, reason: "402 Payment required" });
    expect(client.add).toHaveBeenCalledTimes(1);
  });

  it("answers a failure instead of throwing, and names it without the request", async () => {
    const client = fakeClient();
    client.add.mockRejectedValueOnce(Object.assign(new Error("Payment required"), { statusCode: 402, rawResponse: { headers: { authorization: "Bearer sm_product" } } }));
    const log = vi.fn();
    const copy = createSupermemoryCopy("sm_product", { client: client as never, log })!;
    expect(await copy.send("ns-1", documentFor("personal_memory", diaryRow))).toEqual({ ok: false, reason: "402 Payment required" });
    expect(describeError(log.mock.calls[0]![1])).not.toContain("sm_product");
  });

  it("removes documents a hundred at a time, and says when it could not", async () => {
    const client = fakeClient();
    const copy = createSupermemoryCopy("sm_product", { client: client as never, log: () => {} })!;
    const ids = Array.from({ length: 150 }, (_, i) => `doc-${i}`);
    expect(await copy.remove("ns-1", ids)).toBe(true);
    expect(client.documents.delete).toHaveBeenCalledTimes(2);
    expect(client.documents.delete.mock.calls[1]).toEqual(["ns-1", { ids: ids.slice(100) }]);
    client.documents.delete.mockRejectedValueOnce(new Error("down"));
    expect(await copy.remove("ns-1", ["doc-1"])).toBe(false);
    expect(await copy.remove("ns-1", [])).toBe(true);
  });

  it("says it could not remove them when Supermemory kept one, as one still being processed, and takes one no longer there as removed", async () => {
    const client = fakeClient();
    const copy = createSupermemoryCopy("sm_product", { client: client as never, log: () => {} })!;
    client.documents.delete.mockResolvedValueOnce({ count: 1, errors: [{ id: "doc-2", error: "Document is still processing" }] } as never);
    expect(await copy.remove("ns-1", ["doc-1", "doc-2"])).toBe(false);
    client.documents.delete.mockResolvedValueOnce({ count: 1, errors: [{ id: "doc-2", error: "Document not found" }] } as never);
    expect(await copy.remove("ns-1", ["doc-1", "doc-2"])).toBe(true);
  });

  it("removes a whole namespace, takes one that is not there as removed, and says when it could not", async () => {
    const client = fakeClient();
    const copy = createSupermemoryCopy("sm_product", { client: client as never, log: () => {} })!;
    expect(await copy.removeNamespace("ns-1")).toBe(true);
    expect(client.namespaces.delete).toHaveBeenCalledWith("ns-1");
    client.namespaces.delete.mockRejectedValueOnce(Object.assign(new Error("Not found"), { statusCode: 404 }));
    expect(await copy.removeNamespace("ns-2")).toBe(true);
    client.namespaces.delete.mockRejectedValueOnce(Object.assign(new Error("Server error"), { statusCode: 500 }));
    expect(await copy.removeNamespace("ns-3")).toBe(false);
  });

  it("searches one namespace, narrowed to a child when asked, and answers each version once at its best", async () => {
    const client = fakeClient();
    client.search.mockResolvedValue({
      results: [
        { id: "m1", metadata: { entry_id: id(10) }, similarity: 0.5 },
        { id: "c1", metadata: { entry_id: id(10) }, similarity: 0.9 },
        { id: "c2", metadata: { entry_id: id(11) }, similarity: 0.7 },
        { id: "x", metadata: {}, similarity: 0.99 },
      ],
      searchTime: 12,
    });
    const copy = createSupermemoryCopy("sm_product", { client: client as never, log: () => {} })!;
    expect(await copy.search("ns-1", "trip form", { studentId: CHILD })).toEqual([
      { entryId: id(10), similarity: 0.9 },
      { entryId: id(11), similarity: 0.7 },
    ]);
    expect(client.search.mock.calls[0]![1]).toMatchObject({ query: "trip form", filter: { field: "student_id", operator: "eq", value: CHILD } });
    client.search.mockRejectedValueOnce(new Error("timeout"));
    expect(await copy.search("ns-1", "trip form")).toBeNull();
  });

  it("narrows a search to one writer's notes, to a child and a writer together, and to a threshold", async () => {
    const client = fakeClient();
    client.search.mockResolvedValue({ results: [], searchTime: 3 });
    const copy = createSupermemoryCopy("sm_product", { client: client as never, log: () => {} })!;
    await copy.search("ns-1", "reading", { writerStaffId: id(5) });
    await copy.search("ns-1", "reading", { studentId: CHILD, writerStaffId: id(5), threshold: 0.5 });
    await copy.search("ns-1", "reading");
    expect(client.search.mock.calls[0]![1]).toMatchObject({ filter: { field: "writer_staff_id", operator: "eq", value: id(5) } });
    expect(client.search.mock.calls[1]![1]).toMatchObject({
      threshold: 0.5,
      filter: {
        operator: "and",
        operands: [
          { field: "student_id", operator: "eq", value: CHILD },
          { field: "writer_staff_id", operator: "eq", value: id(5) },
        ],
      },
    });
    expect(client.search.mock.calls[2]![1]).not.toHaveProperty("filter");
    expect(client.search.mock.calls[2]![1]).not.toHaveProperty("threshold");
  });

  it("lists every page of a namespace's documents with the version each copies and its fingerprint, and a school's namespaces by prefix", async () => {
    const client = fakeClient();
    client.list
      .mockResolvedValueOnce({ documents: [{ id: "d1", metadata: { entry_id: id(10), fingerprint: "ab12" } }], pagination: { currentPage: 1, totalItems: 2, totalPages: 2 } })
      .mockResolvedValueOnce({ documents: [{ id: "d2", metadata: {} }], pagination: { currentPage: 2, totalItems: 2, totalPages: 2 } });
    client.namespaces.list.mockResolvedValue({
      namespaces: [{ namespace: `school-${SCHOOL}-shared` }, { namespace: `other-school-${SCHOOL}-shared` }],
      pagination: { currentPage: 1, totalItems: 2, totalPages: 1 },
    });
    const copy = createSupermemoryCopy("sm_product", { client: client as never, log: () => {} })!;
    expect(await copy.listDocuments("ns-1")).toEqual([
      { documentId: "d1", entryId: id(10), fingerprint: "ab12" },
      { documentId: "d2", entryId: null, fingerprint: null },
    ]);
    expect(await copy.listNamespaces(schoolPrefix(SCHOOL))).toEqual([`school-${SCHOOL}-shared`]);
  });

  it("lists a namespace nothing was ever sent to (404) as empty, and any other failure as unknown", async () => {
    const client = fakeClient();
    client.list.mockRejectedValueOnce(Object.assign(new Error("Not found"), { statusCode: 404 }));
    client.list.mockRejectedValueOnce(Object.assign(new Error("Server error"), { statusCode: 500 }));
    const copy = createSupermemoryCopy("sm_product", { client: client as never, log: () => {} })!;
    expect(await copy.listDocuments("ns-new")).toEqual([]);
    expect(await copy.listDocuments("ns-new")).toBeNull();
  });
});

describe("the stand-in", () => {
  it("keeps what was sent, finds it by its words, lists and removes it, and can be told to fail", async () => {
    const copy = createStandInCopy();
    const doc = documentFor("personal_memory", diaryRow);
    await copy.send("ns-1", doc);
    expect(await copy.search("ns-1", "trip form")).toEqual([{ entryId: id(10), similarity: 1 }]);
    expect(await copy.search("ns-1", "trip form", { studentId: id(99) })).toEqual([]);
    expect(await copy.listDocuments("ns-1")).toEqual([{ documentId: id(10), entryId: id(10), fingerprint: null }]);
    expect(await copy.listNamespaces("ns-")).toEqual(["ns-1"]);
    await copy.remove("ns-1", [id(10)]);
    expect(await copy.listDocuments("ns-1")).toEqual([]);
    await copy.send("ns-2", doc);
    await copy.removeNamespace("ns-2");
    expect(await copy.listNamespaces("ns-")).toEqual([]);
    copy.failing = true;
    expect(await copy.send("ns-1", doc)).toEqual({ ok: false, reason: "stand-in told to fail" });
    expect(await copy.search("ns-1", "trip")).toBeNull();
  });

  it("adds to a version's words when it is sent again under its id alone, as Supermemory does, and replaces them with the id it was sent under", async () => {
    const copy = createStandInCopy();
    const doc = documentFor("personal_memory", diaryRow);
    const closed = documentFor("personal_memory", { ...diaryRow, until_on: "2026-11-03" });
    await copy.send("ns-1", doc);
    await copy.send("ns-1", closed);
    expect(copy.namespaces.get("ns-1")!.get(id(10))!.content).toBe(`${doc.content}\n${closed.content}`);
    await copy.send("ns-1", closed, id(10));
    expect(copy.namespaces.get("ns-1")!.get(id(10))!.content).toBe(closed.content);
  });
});
