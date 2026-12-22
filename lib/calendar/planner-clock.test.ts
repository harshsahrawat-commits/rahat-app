import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { GUIDE_BUCKET } from "@/lib/school/welcome-guide-rules";
import { PLANNER_PAGES_PER_CALL, plannerClockHadWork, plannerOutcome, runPlannerClock } from "./planner-clock";

// The year planner's part of Rahat's clock (audit F-096): a planner read in
// has its bytes erased through the Storage API, each page confirmed with the
// fingerprint of the bytes removed, and only what is gone is confirmed; a
// page that arrived but was never recorded has its bytes removed 30 days on.
// Which pages are read in, and which were never recorded, is the database's (migration 20261222070000, tested in
// supabase/rls.integration.test.ts); here the database and the Storage API
// are mocked.

type Failure = { code?: string; message: string; status?: number; statusCode?: string };
type Answer = { data: unknown; error: Failure | null };

const page = (n: number) => ({ page_id: `page-${n}`, storage_path: `school/calendars/session/upload-${n}.pdf` });
const bytesOf = (path: string) => `the pages of ${path}`;
const sha = (path: string) => createHash("sha256").update(bytesOf(path)).digest("hex");
const NONE_UNRECORDED = { calendar_unrecorded_planner_pages: { data: [], error: null } };

function dbAnswering(
  rpcAnswers: Record<string, Answer>,
  options: { downloads?: Record<string, Failure | Error>; removal?: Answer | Error; tick?: () => void } = {},
) {
  const rpc = vi.fn(async (name: string) => {
    options.tick?.();
    // Recording a fingerprint answers by default; everything else must be given.
    return rpcAnswers[name] ?? (name === "calendar_planner_pages_read" ? { data: 1, error: null } : { data: null, error: { code: "XX000", message: "no answer" } });
  });
  const download = vi.fn(async (path: string) => {
    options.tick?.();
    const failure = options.downloads?.[path];
    if (failure instanceof Error) throw failure;
    if (failure) return { data: null, error: failure };
    return { data: new Blob([bytesOf(path)]), error: null };
  });
  const remove = vi.fn(async (paths: string[]) => {
    options.tick?.();
    const r = options.removal ?? { data: paths.map((name) => ({ name })), error: null };
    if (r instanceof Error) throw r;
    return r;
  });
  const from = vi.fn(() => ({ download, remove }));
  return { db: { rpc, storage: { from } } as unknown as SupabaseClient<Database>, rpc, download, remove, from };
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("runPlannerClock", () => {
  it("reads each claimed page for its fingerprint, removes the bytes in one request and confirms each page with its fingerprint", async () => {
    const claimed = [page(1), page(2)];
    const { db, rpc, download, remove, from } = dbAnswering({
      calendar_claim_read_planners: { data: claimed, error: null },
      calendar_planner_pages_erased: { data: 2, error: null },
      ...NONE_UNRECORDED,
    });

    const counts = await runPlannerClock(db);

    expect(from).toHaveBeenCalledWith(GUIDE_BUCKET);
    expect(download.mock.calls.map((c) => c[0])).toEqual(claimed.map((p) => p.storage_path));
    expect(remove).toHaveBeenCalledTimes(1);
    expect(remove).toHaveBeenCalledWith(claimed.map((p) => p.storage_path));
    expect(rpc.mock.calls).toEqual([
      ["calendar_claim_read_planners", { p_limit: PLANNER_PAGES_PER_CALL }],
      ["calendar_planner_pages_read", { p_pages: claimed.map((p) => ({ page: p.page_id, sha256: sha(p.storage_path) })) }],
      [
        "calendar_planner_pages_erased",
        { p_pages: claimed.map((p) => ({ page: p.page_id, sha256: sha(p.storage_path) })) },
      ],
      ["calendar_unrecorded_planner_pages", { p_limit: PLANNER_PAGES_PER_CALL }],
    ]);
    expect(counts).toEqual({ erased: 2, unrecorded: 0, waiting: 0, calls: 7, callsFailed: 0 });
    expect(plannerClockHadWork(counts)).toBe(true);
    expect(plannerOutcome(counts)).toBe("ok");
  });

  it("makes two calls and no storage request when no planner is read in or left unrecorded, and the hour does not count", async () => {
    const { db, rpc, download, remove } = dbAnswering({ calendar_claim_read_planners: { data: [], error: null }, ...NONE_UNRECORDED });

    const counts = await runPlannerClock(db);

    expect(rpc).toHaveBeenCalledTimes(2);
    expect(download).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
    expect(counts).toEqual({ erased: 0, unrecorded: 0, waiting: 0, calls: 2, callsFailed: 0 });
    expect(plannerClockHadWork(counts)).toBe(false);
  });

  it("confirms a page already gone from the bucket with no fingerprint, and leaves a page it could not read for the next hour", async () => {
    const [gone, unread, fine] = [page(1), page(2), page(3)];
    const { db, rpc, remove } = dbAnswering(
      {
        calendar_claim_read_planners: { data: [gone, unread, fine], error: null },
        calendar_planner_pages_erased: { data: 2, error: null },
        ...NONE_UNRECORDED,
      },
      {
        downloads: {
          // The Storage API's "Object not found".
          [gone.storage_path]: { message: "Object not found", status: 400, statusCode: "404" },
          [unread.storage_path]: { message: "upstream timeout", status: 504, statusCode: "504" },
        },
      },
    );

    const counts = await runPlannerClock(db);

    expect(remove).toHaveBeenCalledWith([fine.storage_path]);
    expect(rpc.mock.calls[1]).toEqual(["calendar_planner_pages_read", { p_pages: [{ page: fine.page_id, sha256: sha(fine.storage_path) }] }]);
    expect(rpc.mock.calls[2]).toEqual([
      "calendar_planner_pages_erased",
      { p_pages: [{ page: gone.page_id, sha256: null }, { page: fine.page_id, sha256: sha(fine.storage_path) }] },
    ]);
    expect(counts).toEqual({ erased: 2, unrecorded: 0, waiting: 1, calls: 8, callsFailed: 1 });
    expect(plannerOutcome(counts)).toBe("partial");
  });

  it("confirms nothing it read when the removal fails or throws: the next hour tries again", async () => {
    for (const removal of [{ data: null, error: { code: "500", message: "storage down" } }, new Error("socket hang up")]) {
      const { db, rpc } = dbAnswering({ calendar_claim_read_planners: { data: [page(1), page(2)], error: null }, ...NONE_UNRECORDED }, { removal });

      const counts = await runPlannerClock(db);

      expect(rpc.mock.calls.map((c) => c[0])).toEqual(["calendar_claim_read_planners", "calendar_planner_pages_read", "calendar_unrecorded_planner_pages"]);
      expect(counts).toEqual({ erased: 0, unrecorded: 0, waiting: 2, calls: 6, callsFailed: 1 });
      expect(plannerOutcome(counts)).toBe("failed");
    }
  });

  it("records each fingerprint in the database before the bytes are removed, so it is the first thing kept", async () => {
    const order: string[] = [];
    const { db, rpc, remove } = dbAnswering({
      calendar_claim_read_planners: { data: [page(1)], error: null },
      calendar_planner_pages_erased: { data: 1, error: null },
      ...NONE_UNRECORDED,
    });
    rpc.mockImplementation(async (name: string) => {
      order.push(name);
      return name === "calendar_claim_read_planners" ? { data: [page(1)], error: null } : { data: name === "calendar_unrecorded_planner_pages" ? [] : 1, error: null };
    });
    remove.mockImplementation(async (paths: string[]) => {
      order.push("remove");
      return { data: paths.map((name) => ({ name })), error: null };
    });

    await runPlannerClock(db);

    expect(order).toEqual(["calendar_claim_read_planners", "calendar_planner_pages_read", "remove", "calendar_planner_pages_erased", "calendar_unrecorded_planner_pages"]);
  });

  it("removes nothing when a fingerprint could not be recorded: the bytes stay for the next hour", async () => {
    const { db, remove, rpc } = dbAnswering({
      calendar_claim_read_planners: { data: [page(1), page(2)], error: null },
      calendar_planner_pages_read: { data: null, error: { code: "57014", message: "statement timeout" } },
      ...NONE_UNRECORDED,
    });

    const counts = await runPlannerClock(db);

    expect(remove).not.toHaveBeenCalled();
    expect(rpc.mock.calls.map((c) => c[0])).toEqual(["calendar_claim_read_planners", "calendar_planner_pages_read", "calendar_unrecorded_planner_pages"]);
    expect(counts).toEqual({ erased: 0, unrecorded: 0, waiting: 2, calls: 5, callsFailed: 1 });
    expect(plannerOutcome(counts)).toBe("failed");
  });

  it("confirms the pages it removed even when the moment to stop has passed meanwhile: the bytes are gone, so the confirming call is never left for the next hour", async () => {
    let t = 0;
    const { db, rpc } = dbAnswering(
      { calendar_claim_read_planners: { data: [page(1)], error: null }, calendar_planner_pages_erased: { data: 1, error: null }, ...NONE_UNRECORDED },
      { tick: () => (t += 1) },
    );

    // The claim, the read, the fingerprint record and the removal are four ticks; the moment to stop (4) falls just before the removal starts.
    const counts = await runPlannerClock(db, { now: () => t, stopBy: 4 });

    expect(rpc.mock.calls.map((c) => c[0])).toContain("calendar_planner_pages_erased");
    expect(rpc).toHaveBeenCalledWith("calendar_planner_pages_erased", { p_pages: [{ page: page(1).page_id, sha256: sha(page(1).storage_path) }] });
    expect(counts.erased).toBe(1);
  });

  it("stops at the claim when it fails, and starts no call at or after the moment to stop", async () => {
    const refused = dbAnswering({ calendar_claim_read_planners: { data: null, error: { code: "42501", message: "permission denied" } } });
    const counts = await runPlannerClock(refused.db);
    expect(refused.download).not.toHaveBeenCalled();
    expect(counts).toEqual({ erased: 0, unrecorded: 0, waiting: 0, calls: 1, callsFailed: 1 });
    expect(plannerOutcome(counts)).toBe("failed");

    // The clock moves one step a call; the moment to stop falls after the first read.
    let t = 0;
    const late = dbAnswering(
      { calendar_claim_read_planners: { data: [page(1), page(2), page(3)], error: null } },
      { tick: () => (t += 1) },
    );
    const cut = await runPlannerClock(late.db, { now: () => t, stopBy: 2 });
    expect(late.download).toHaveBeenCalledTimes(1);
    expect(late.remove).not.toHaveBeenCalled();
    expect(cut).toEqual({ erased: 0, unrecorded: 0, waiting: 3, calls: 2, callsFailed: 0 });
    expect(plannerOutcome(cut)).toBe("partial");

    const none = await runPlannerClock(late.db, { now: () => 10, stopBy: 5 });
    expect(none).toEqual({ erased: 0, unrecorded: 0, waiting: 0, calls: 0, callsFailed: 0 });
    expect(plannerOutcome(none)).toBe("partial");
  });

  it("removes the pages that arrived but were never recorded, 30 days on, in one request; a failed listing or removal leaves them for the next hour", async () => {
    const strays = ["school/calendars/session/upload-9-1.jpg", "school/calendars/session/upload-9-2.jpg"];
    const { db, rpc, remove } = dbAnswering({
      calendar_claim_read_planners: { data: [], error: null },
      calendar_unrecorded_planner_pages: { data: strays, error: null },
    });
    const counts = await runPlannerClock(db);
    expect(rpc.mock.calls[1]).toEqual(["calendar_unrecorded_planner_pages", { p_limit: PLANNER_PAGES_PER_CALL }]);
    expect(remove).toHaveBeenCalledTimes(1);
    expect(remove).toHaveBeenCalledWith(strays);
    expect(counts).toEqual({ erased: 0, unrecorded: 2, waiting: 0, calls: 3, callsFailed: 0 });
    expect(plannerClockHadWork(counts)).toBe(true);
    expect(plannerOutcome(counts)).toBe("ok");

    const stuck = dbAnswering(
      { calendar_claim_read_planners: { data: [], error: null }, calendar_unrecorded_planner_pages: { data: strays, error: null } },
      { removal: { data: null, error: { code: "500", message: "storage down" } } },
    );
    const failed = await runPlannerClock(stuck.db);
    expect(failed).toEqual({ erased: 0, unrecorded: 0, waiting: 0, calls: 3, callsFailed: 1 });
    expect(plannerOutcome(failed)).toBe("failed");

    const unlisted = dbAnswering({
      calendar_claim_read_planners: { data: [], error: null },
      calendar_unrecorded_planner_pages: { data: null, error: { code: "42501", message: "permission denied" } },
    });
    const listFailed = await runPlannerClock(unlisted.db);
    expect(unlisted.remove).not.toHaveBeenCalled();
    expect(listFailed).toEqual({ erased: 0, unrecorded: 0, waiting: 0, calls: 2, callsFailed: 1 });
    expect(plannerOutcome(listFailed)).toBe("failed");
  });
});
