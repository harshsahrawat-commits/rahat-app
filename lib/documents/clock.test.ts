import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { ARRIVING_KEPT_MS, ERASE_PER_CALL, PATHS_PER_REMOVE, PURGE_PER_CALL, documentsOutcome, runDocumentsClock } from "./clock";
import { WORKSPACE_BUCKET } from "./rules";

// The Workspace's part of Rahat's clock: it empties the Deleted list after 30
// days and erases the bytes of uploads nothing refers to, through the
// Storage API, confirming only what is gone, then takes out what came up over
// a day ago and was never kept, and what was never recorded (#1950). Which
// documents and uploads qualify is the database's (migrations 20261101200000 and
// 20261227130000); here the database and the Storage API are mocked.

type Failure = { code: string; message: string };
type Answer = { data: unknown; error: Failure | null };
type Removal = { data: unknown; error: Failure | null } | Error;
/** A file that came up and is not kept, and when it came. */
type Came = { name: string; created_at: string };

const upload = (n: number) => ({ file_id: `file-${n}`, storage_path: `school/uploads/${n}.pdf` });
const uploads = (count: number) => Array.from({ length: count }, (_, i) => upload(i + 1));

function dbAnswering(rpcAnswers: Record<string, Answer>, removals: Removal[] = [], tick?: () => void, came: Came[] | Failure = []) {
  const answers: Record<string, Answer> = { documents_unrecorded_uploads: { data: [], error: null }, ...rpcAnswers };
  const rpc = vi.fn(async (name: string) => {
    tick?.();
    return answers[name] ?? { data: null, error: { code: "XX000", message: "no answer" } };
  });
  const remove = vi.fn(async (paths: string[]) => {
    tick?.();
    const next = removals.shift() ?? { data: paths.map((name) => ({ name })), error: null };
    if (next instanceof Error) throw next;
    return next;
  });
  const listV2 = vi.fn(async () => {
    tick?.();
    return Array.isArray(came) ? { data: { hasNext: false, folders: [], objects: came }, error: null } : { data: null, error: came };
  });
  // What is listed here came up into the Workspace's bucket; the other buckets are empty.
  const empty = async () => {
    tick?.();
    return { data: { hasNext: false, folders: [], objects: [] }, error: null };
  };
  const from = vi.fn((bucket: string) => ({ remove, listV2: bucket === "workspace-files" ? listV2 : empty }));
  return { db: { rpc, storage: { from } } as unknown as SupabaseClient<Database>, rpc, remove, from, listV2 };
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

// The counts of calls include one listing for each bucket files come up into: three since #1916.
describe("runDocumentsClock", () => {
  it("looks for files that were never kept in every bucket a browser or phone sends to", async () => {
    const { db, from } = dbAnswering({ documents_purge_deleted: { data: 0, error: null }, documents_claim_unused_uploads: { data: [], error: null } });
    await runDocumentsClock(db);
    expect((from.mock.calls as unknown as [string][]).map(([bucket]) => bucket)).toEqual(["workspace-files", "admission-documents", "school-guides"]);
  });

  it("empties the Deleted list, then removes the unused uploads' bytes and confirms them erased", async () => {
    const claimed = uploads(3);
    const { db, rpc, remove, from } = dbAnswering({
      documents_purge_deleted: { data: 2, error: null },
      documents_claim_unused_uploads: { data: claimed, error: null },
      documents_uploads_erased: { data: 3, error: null },
    });

    const counts = await runDocumentsClock(db);

    expect(rpc.mock.calls).toEqual([
      ["documents_purge_deleted", { p_limit: PURGE_PER_CALL }],
      ["documents_claim_unused_uploads", { p_limit: ERASE_PER_CALL }],
      ["documents_uploads_erased", { p_files: ["file-1", "file-2", "file-3"] }],
      ["documents_unrecorded_uploads", { p_limit: PATHS_PER_REMOVE }],
    ]);
    expect(from).toHaveBeenCalledWith(WORKSPACE_BUCKET);
    expect(remove).toHaveBeenCalledWith(claimed.map((u) => u.storage_path));
    expect(counts).toEqual({ purged: 2, erased: 3, waiting: 0, neverKept: 0, calls: 8, callsFailed: 0 });
    expect(documentsOutcome(counts)).toBe("ok");
  });

  it("removes nothing when nothing is due", async () => {
    const { db, rpc, remove } = dbAnswering({
      documents_purge_deleted: { data: 0, error: null },
      documents_claim_unused_uploads: { data: [], error: null },
    });

    const counts = await runDocumentsClock(db);

    expect(rpc).toHaveBeenCalledTimes(3);
    expect(remove).not.toHaveBeenCalled();
    expect(counts).toEqual({ purged: 0, erased: 0, waiting: 0, neverKept: 0, calls: 6, callsFailed: 0 });
    expect(documentsOutcome(counts)).toBe("ok");
  });

  it("asks the Storage API in pieces, and confirms only the pieces it removed", async () => {
    const claimed = uploads(PATHS_PER_REMOVE * 2 + 5);
    const { db, rpc, remove } = dbAnswering(
      {
        documents_purge_deleted: { data: 0, error: null },
        documents_claim_unused_uploads: { data: claimed, error: null },
        documents_uploads_erased: { data: PATHS_PER_REMOVE + 5, error: null },
      },
      // The first piece removed, the second refused, the third removed.
      [{ data: [], error: null }, { data: null, error: { code: "500", message: "storage down" } }, { data: [], error: null }],
    );

    const counts = await runDocumentsClock(db);

    expect(remove.mock.calls.map(([paths]) => paths.length)).toEqual([PATHS_PER_REMOVE, PATHS_PER_REMOVE, 5]);
    const confirmed = (rpc.mock.calls as unknown as [string, { p_files: string[] }][]).find(([name]) => name === "documents_uploads_erased")?.[1];
    expect(confirmed?.p_files).toEqual([...claimed.slice(0, PATHS_PER_REMOVE), ...claimed.slice(PATHS_PER_REMOVE * 2)].map((u) => u.file_id));
    expect(counts).toEqual({ purged: 0, erased: PATHS_PER_REMOVE + 5, waiting: PATHS_PER_REMOVE, neverKept: 0, calls: 10, callsFailed: 1 });
    expect(documentsOutcome(counts)).toBe("partial");
  });

  it("confirms nothing when the Storage API throws, so the next hour tries again, and logs no path", async () => {
    const { db, rpc } = dbAnswering(
      {
        documents_purge_deleted: { data: 0, error: null },
        documents_claim_unused_uploads: { data: uploads(2), error: null },
      },
      [new Error("network")],
    );

    const counts = await runDocumentsClock(db);

    expect(rpc.mock.calls.map(([name]) => name)).not.toContain("documents_uploads_erased");
    expect(counts).toEqual({ purged: 0, erased: 0, waiting: 2, neverKept: 0, calls: 7, callsFailed: 1 });
    expect(documentsOutcome(counts)).toBe("failed");
    const logged = JSON.stringify(vi.mocked(console.error).mock.calls);
    expect(logged).toContain("network");
    expect(logged).not.toContain("uploads/");
  });

  it("goes on to the next step when emptying the Deleted list fails, and when claiming the unused uploads fails (#1950)", async () => {
    const first = dbAnswering({
      documents_purge_deleted: { data: null, error: { code: "57014", message: "timeout" } },
      documents_claim_unused_uploads: { data: uploads(1), error: null },
      documents_uploads_erased: { data: 1, error: null },
    });
    const one = await runDocumentsClock(first.db);
    expect(one).toEqual({ purged: 0, erased: 1, waiting: 0, neverKept: 0, calls: 8, callsFailed: 1 });
    expect(documentsOutcome(one)).toBe("partial");

    // Nothing to erase was named, but what came up and was never kept need not wait for that.
    const second = dbAnswering(
      {
        documents_purge_deleted: { data: 4, error: null },
        documents_claim_unused_uploads: { data: null, error: { code: "57014", message: "timeout" } },
        documents_unrecorded_uploads: { data: ["school/uploads/mrs-rao/lost.pdf"], error: null },
      },
      [],
      undefined,
      [{ name: "arriving/school/uploads/mrs-rao/left.jpg", created_at: "2026-01-01T00:00:00Z" }],
    );
    const two = await runDocumentsClock(second.db);
    expect(second.remove.mock.calls).toEqual([[["arriving/school/uploads/mrs-rao/left.jpg"]], [["school/uploads/mrs-rao/lost.pdf"]]]);
    expect(two).toEqual({ purged: 4, erased: 0, waiting: 0, neverKept: 2, calls: 8, callsFailed: 1 });
    expect(documentsOutcome(two)).toBe("partial");
  });

  it("leaves the removed uploads waiting when confirming them fails", async () => {
    const { db } = dbAnswering({
      documents_purge_deleted: { data: 0, error: null },
      documents_claim_unused_uploads: { data: uploads(2), error: null },
      documents_uploads_erased: { data: null, error: { code: "40001", message: "conflict" } },
    });

    const counts = await runDocumentsClock(db);

    expect(counts).toEqual({ purged: 0, erased: 0, waiting: 2, neverKept: 0, calls: 8, callsFailed: 1 });
    expect(documentsOutcome(counts)).toBe("failed");
  });

  it("starts no call at or after the moment the route gives", async () => {
    const none = dbAnswering({});
    const idle = await runDocumentsClock(none.db, { now: () => 1_000, stopBy: 1_000 });
    expect(none.rpc).not.toHaveBeenCalled();
    expect(idle).toEqual({ purged: 0, erased: 0, waiting: 0, neverKept: 0, calls: 0, callsFailed: 0 });
    expect(documentsOutcome(idle)).toBe("partial");

    // Each call takes ten seconds; the moment comes after the first storage request.
    let t = 0;
    const claimed = uploads(PATHS_PER_REMOVE * 2);
    const timed = dbAnswering(
      {
        documents_purge_deleted: { data: 1, error: null },
        documents_claim_unused_uploads: { data: claimed, error: null },
        documents_uploads_erased: { data: PATHS_PER_REMOVE, error: null },
      },
      [],
      () => {
        t += 10_000;
      },
    );
    const counts = await runDocumentsClock(timed.db, { now: () => t, stopBy: 30_000 });
    expect(timed.remove).toHaveBeenCalledTimes(1);
    // The removed piece can't be confirmed either: there is no time left to start the call.
    expect(timed.rpc.mock.calls.map(([name]) => name)).toEqual(["documents_purge_deleted", "documents_claim_unused_uploads"]);
    expect(counts).toEqual({ purged: 1, erased: 0, waiting: PATHS_PER_REMOVE * 2, neverKept: 0, calls: 3, callsFailed: 0 });
    expect(timed.listV2).not.toHaveBeenCalled();
    expect(documentsOutcome(counts)).toBe("partial");
  });

  it("skips a claimed row it can't read", async () => {
    const { db, remove } = dbAnswering({
      documents_purge_deleted: { data: 0, error: null },
      documents_claim_unused_uploads: { data: [upload(1), { file_id: null, storage_path: "x" }], error: null },
      documents_uploads_erased: { data: 1, error: null },
    });

    const counts = await runDocumentsClock(db);

    expect(remove).toHaveBeenCalledWith([upload(1).storage_path]);
    expect(counts).toMatchObject({ erased: 1, waiting: 0 });
  });
});

describe("A photo that came up and was never kept, because Mrs Rao closed the page first", () => {
  const NOW = Date.parse("2027-01-06T10:00:00Z");
  const came = (name: string, ago: number): Came => ({ name: `arriving/school/uploads/mrs-rao/${name}.jpg`, created_at: new Date(NOW - ago).toISOString() });
  const nothingElse = {
    documents_purge_deleted: { data: 0, error: null },
    documents_claim_unused_uploads: { data: [], error: null },
  };

  it("goes a day later, and one that came up today is left for her to keep", async () => {
    const { db, remove, listV2, from } = dbAnswering(nothingElse, [], undefined, [came("yesterday", ARRIVING_KEPT_MS + 1), came("today", ARRIVING_KEPT_MS)]);
    const counts = await runDocumentsClock(db, { now: () => NOW });
    expect(from).toHaveBeenCalledWith(WORKSPACE_BUCKET);
    // Only the folder where files come up is looked at, the oldest first, so a kept file is never among them.
    expect(listV2).toHaveBeenCalledWith({ prefix: "arriving/", limit: PATHS_PER_REMOVE, sortBy: { column: "created_at", order: "asc" } });
    expect(remove.mock.calls).toEqual([[["arriving/school/uploads/mrs-rao/yesterday.jpg"]]]);
    expect(counts).toEqual({ purged: 0, erased: 0, waiting: 0, neverKept: 1, calls: 7, callsFailed: 0 });
    expect(documentsOutcome(counts)).toBe("ok");
  });

  it("stays for the next hour when the store can't be read or refuses, which counts as a failed call and logs no address", async () => {
    const unread = dbAnswering(nothingElse, [], undefined, { code: "500", message: "storage down" });
    const one = await runDocumentsClock(unread.db, { now: () => NOW });
    expect(unread.remove).not.toHaveBeenCalled();
    expect(one).toMatchObject({ neverKept: 0, callsFailed: 1 });
    const refused = dbAnswering(nothingElse, [{ data: null, error: { code: "500", message: "storage down" } }], undefined, [came("yesterday", ARRIVING_KEPT_MS + 1)]);
    const two = await runDocumentsClock(refused.db, { now: () => NOW });
    expect(two).toMatchObject({ neverKept: 0, callsFailed: 1 });
    expect(documentsOutcome(two)).toBe("failed");
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("uploads/");
  });
});

describe("A worksheet that was put in Mrs Rao's folder and never written down, because the database could not be reached", () => {
  const NOW = Date.parse("2027-01-06T10:00:00Z");
  const lost = ["school/uploads/mrs-rao/page-12.pdf", "school/uploads/mrs-rao/page-13.pdf"];
  const nothingElse = {
    documents_purge_deleted: { data: 0, error: null },
    documents_claim_unused_uploads: { data: [], error: null },
  };

  it("is taken out of the store once the database lists it, with nothing to confirm", async () => {
    const { db, rpc, remove, from } = dbAnswering({ ...nothingElse, documents_unrecorded_uploads: { data: lost, error: null } });
    const counts = await runDocumentsClock(db, { now: () => NOW });
    expect(from).toHaveBeenCalledWith(WORKSPACE_BUCKET);
    expect(remove.mock.calls).toEqual([[lost]]);
    expect(rpc.mock.calls.at(-1)).toEqual(["documents_unrecorded_uploads", { p_limit: PATHS_PER_REMOVE }]);
    expect(counts).toEqual({ purged: 0, erased: 0, waiting: 0, neverKept: 2, calls: 7, callsFailed: 0 });
    expect(documentsOutcome(counts)).toBe("ok");
  });

  it("is looked for also when the folder where files come up can't be read, and goes the next hour when it can't be listed or taken out", async () => {
    const down = { code: "500", message: "storage down" };
    const unread = dbAnswering({ ...nothingElse, documents_unrecorded_uploads: { data: lost, error: null } }, [], undefined, down);
    // The two other buckets are still looked at.
    expect(await runDocumentsClock(unread.db, { now: () => NOW })).toMatchObject({ neverKept: 2, calls: 7, callsFailed: 1 });
    const unlisted = dbAnswering({ ...nothingElse, documents_unrecorded_uploads: { data: null, error: { code: "57014", message: "timeout" } } });
    const one = await runDocumentsClock(unlisted.db, { now: () => NOW });
    expect(unlisted.remove).not.toHaveBeenCalled();
    expect(one).toMatchObject({ neverKept: 0, calls: 6, callsFailed: 1 });
    const refused = dbAnswering({ ...nothingElse, documents_unrecorded_uploads: { data: lost, error: null } }, [{ data: null, error: down }]);
    const two = await runDocumentsClock(refused.db, { now: () => NOW });
    expect(two).toMatchObject({ neverKept: 0, callsFailed: 1 });
    expect(documentsOutcome(two)).toBe("failed");
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("uploads/");
  });

  it("waits for the next hour when the run has no time left to look for it, or to take it out", async () => {
    // The Deleted list, the claim, the three buckets' folders and this list each take ten seconds.
    const run = async (stopBy: number) => {
      let t = 0;
      const late = dbAnswering({ ...nothingElse, documents_unrecorded_uploads: { data: lost, error: null } }, [], () => {
        t += 10_000;
      });
      const counts = await runDocumentsClock(late.db, { now: () => t, stopBy });
      expect(late.remove).not.toHaveBeenCalled();
      expect(counts).toMatchObject({ neverKept: 0, callsFailed: 0 });
      return late.rpc.mock.calls.map(([name]) => name);
    };
    expect(await run(50_000)).toEqual(["documents_purge_deleted", "documents_claim_unused_uploads"]);
    expect(await run(60_000)).toEqual(["documents_purge_deleted", "documents_claim_unused_uploads", "documents_unrecorded_uploads"]);
  });
});
