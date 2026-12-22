import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { FEEDBACK_PICTURES_PER_CALL, feedbackPicturesHadWork, feedbackPicturesOutcome, runFeedbackPictureClock } from "./picture-clock";

// The feedback pictures' part of Rahat's clock: a picture past its last day
// has its bytes removed through the Storage API and only then is confirmed
// erased, and a copy no row names goes a day after it arrived. Which pictures
// those are is the database's (migration 20261225050000, tested in
// supabase/rls.integration.test.ts); here both are stood in for.

type Answer = { data: unknown; error: { code?: string; message: string } | null };
const picture = (n: number) => ({ feedback_id: `piece-${n}`, storage_path: `school/piece-${n}/copy.jpg` });
const none: Answer = { data: [], error: null };
const down = { code: "08006", message: "down" };

function dbAnswering(answers: Record<string, Answer>, removal: (Answer | Error)[] = [], tick?: () => void) {
  const rpc = vi.fn(async (name: string) => {
    tick?.();
    return answers[name] ?? none;
  });
  const remove = vi.fn(async (paths: string[]) => {
    tick?.();
    const next = removal.shift() ?? { data: paths, error: null };
    if (next instanceof Error) throw next;
    return next;
  });
  const from = vi.fn(() => ({ remove }));
  return { db: { rpc, storage: { from } } as unknown as SupabaseClient<Database>, rpc, remove, from };
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("runFeedbackPictureClock", () => {
  it("removes the bytes of the pictures past their last day, then confirms them erased", async () => {
    const { db, rpc, remove, from } = dbAnswering({
      claim_old_feedback_pictures: { data: [picture(1), picture(2)], error: null },
      feedback_pictures_erased: { data: 2, error: null },
    });
    const counts = await runFeedbackPictureClock(db);
    expect(from).toHaveBeenCalledWith("feedback-pictures");
    expect(remove.mock.calls).toEqual([[[picture(1).storage_path, picture(2).storage_path]]]);
    expect(rpc.mock.calls).toEqual([
      ["claim_old_feedback_pictures", { p_limit: FEEDBACK_PICTURES_PER_CALL }],
      ["feedback_pictures_erased", { p_pieces: ["piece-1", "piece-2"] }],
      ["unrecorded_feedback_pictures", { p_limit: FEEDBACK_PICTURES_PER_CALL }],
    ]);
    expect(remove.mock.invocationCallOrder[0]!).toBeLessThan(rpc.mock.invocationCallOrder[1]!);
    expect(counts).toEqual({ erased: 2, unrecorded: 0, waiting: 0, calls: 4, callsFailed: 0 });
    expect(feedbackPicturesOutcome(counts)).toBe("ok");
    expect(feedbackPicturesHadWork(counts)).toBe(true);
  });

  it("asks twice, touches no storage and does not count in an hour with nothing to erase", async () => {
    const { db, remove } = dbAnswering({});
    const counts = await runFeedbackPictureClock(db);
    expect(remove).not.toHaveBeenCalled();
    expect(counts).toEqual({ erased: 0, unrecorded: 0, waiting: 0, calls: 2, callsFailed: 0 });
    expect(feedbackPicturesHadWork(counts)).toBe(false);
  });

  it("never confirms a picture whose removal failed: it waits for the next hour, and the copies no row names still go", async () => {
    for (const failure of [{ data: null, error: down }, new Error("network")]) {
      const { db, rpc, remove } = dbAnswering(
        { claim_old_feedback_pictures: { data: [picture(1)], error: null }, unrecorded_feedback_pictures: { data: ["school/piece-9/left.jpg"], error: null } },
        [failure],
      );
      const counts = await runFeedbackPictureClock(db);
      expect(rpc.mock.calls.map((c) => c[0])).not.toContain("feedback_pictures_erased");
      expect(remove).toHaveBeenLastCalledWith(["school/piece-9/left.jpg"]);
      expect(counts).toEqual({ erased: 0, unrecorded: 1, waiting: 1, calls: 4, callsFailed: 1 });
      expect(feedbackPicturesOutcome(counts)).toBe("partial");
    }
  });

  it("counts a failed read of the database as failed, never as nothing to erase", async () => {
    const { db } = dbAnswering({ claim_old_feedback_pictures: { data: null, error: down }, unrecorded_feedback_pictures: { data: null, error: down } });
    const counts = await runFeedbackPictureClock(db);
    expect(counts).toEqual({ erased: 0, unrecorded: 0, waiting: 0, calls: 2, callsFailed: 2 });
    expect(feedbackPicturesOutcome(counts)).toBe("failed");
    expect(feedbackPicturesHadWork(counts)).toBe(true);
  });

  it("starts nothing once the run's time is up, but still confirms the bytes it has already removed", async () => {
    const late = dbAnswering({});
    const nothing = await runFeedbackPictureClock(late.db, { now: () => 100, stopBy: 100 });
    expect(late.rpc).not.toHaveBeenCalled();
    expect(feedbackPicturesOutcome(nothing)).toBe("partial");
    expect(feedbackPicturesHadWork(nothing)).toBe(true);

    let t = 0;
    const { db, rpc } = dbAnswering(
      { claim_old_feedback_pictures: { data: [picture(1)], error: null }, feedback_pictures_erased: { data: 1, error: null } },
      [],
      () => (t += 60),
    );
    const counts = await runFeedbackPictureClock(db, { now: () => t, stopBy: 100 });
    expect(rpc.mock.calls.map((c) => c[0])).toEqual(["claim_old_feedback_pictures", "feedback_pictures_erased"]);
    expect(counts).toEqual({ erased: 1, unrecorded: 0, waiting: 0, calls: 3, callsFailed: 0 });
  });
});
