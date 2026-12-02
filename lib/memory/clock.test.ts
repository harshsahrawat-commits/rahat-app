import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { memoryOutcome, runMemoryClock, SENDS_PER_RUN } from "./clock";
import { diaryNamespace, sharedNamespace } from "./copy.mjs";
import { createStandInCopy } from "./stand-in-copy.mjs";

/**
 * Memory's work on Rahat's clock, over a fake of the four database functions
 * it calls (their own rules are tested in supabase/rls.integration.test.ts)
 * and the stand-in copy: a leaver's space goes before their rows, unsent
 * copies are sent and recorded, a version deleted while it was being sent has
 * its copy removed again, a 402 puts the rest off, and one time limit covers
 * the whole run, leavers in its first half, taken in a fresh order each hour.
 */

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const LEAVER = id(2);
const WRITER = id(3);

function diaryRow(n: number) {
  return {
    id: id(100 + n),
    school_id: SCHOOL,
    owner_user_id: WRITER,
    side: "staff",
    chain_id: id(100 + n),
    replaces_id: null,
    kind: "note",
    body: `Note ${n}`,
    about_on: "2026-10-30",
    until_on: null,
    due_on: null,
    done_at: null,
    noted_at: "2026-10-30T09:00:00Z",
    source: "typed",
    student_id: null,
    section_id: null,
    application_id: null,
    staff_id: null,
    copy_state: "waiting",
  };
}

function recordRow(n: number) {
  return {
    id: id(200 + n),
    school_id: SCHOOL,
    student_id: id(300 + n),
    application_id: null,
    writer_staff_id: id(400),
    chain_id: id(200 + n),
    replaces_id: null,
    body: `On record ${n}`,
    about_on: "2026-10-30",
    until_on: null,
    noted_at: "2026-10-30T09:00:00Z",
    source: "typed",
    copy_state: "failed",
  };
}

type Answer = { data: unknown; error: { code: string; message: string; hint?: string } | null };

/** A fake service-role client whose rpc answers from `answers`, by function name. */
function fakeDb(answers: Record<string, (args: Record<string, unknown>) => Answer>) {
  const calls: Array<{ fn: string; args: Record<string, unknown> }> = [];
  const rpc = vi.fn(async (fn: string, args: Record<string, unknown> = {}) => {
    calls.push({ fn, args });
    // A family's diary (20261202210000) is due nowhere unless a test says so.
    const defaults: Record<string, (args: Record<string, unknown>) => Answer> = { memory_family_leavers_due: () => ok([]) };
    const answerFor = { ...defaults, ...answers }[fn];
    if (!answerFor) throw new Error(`unexpected rpc ${fn}`);
    return answerFor(args);
  });
  return { db: { rpc } as unknown as SupabaseClient<Database>, calls };
}

const ok = (data: unknown): Answer => ({ data, error: null });

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("runMemoryClock: a leaver's diary", () => {
  it("removes the leaver's Supermemory space, then their rows, and counts the versions", async () => {
    const copy = createStandInCopy();
    const space = diaryNamespace(SCHOOL, "staff", LEAVER);
    await copy.send(space, { id: id(9), content: "x", date: "2026-10-01", metadata: {}, context: "" });
    const { db, calls } = fakeDb({
      memory_leavers_due: () => ok([{ school_id: SCHOOL, owner_user_id: LEAVER, entries: 3 }]),
      memory_remove_leaver: () => ok(3),
      memory_unsent_copies: () => ok([]),
    });

    const counts = await runMemoryClock(db, copy);

    expect(copy.namespaces.has(space)).toBe(false);
    // Families' diaries are read too, before any is removed (20261202210000); none is due here.
    expect(calls.map((c) => c.fn)).toEqual(["memory_leavers_due", "memory_family_leavers_due", "memory_remove_leaver", "memory_unsent_copies"]);
    expect(calls[2].args).toEqual({ s: SCHOOL, p_user: LEAVER });
    expect(counts).toMatchObject({ leaversRemoved: 1, versionsRemoved: 3, leaversWaiting: 0 });
    expect(memoryOutcome(counts)).toBe("ok");
  });

  it("Aarav's parents' diary, due on 22 March, seven days after their 90 days: their parent-side space goes, then their rows, and a staff diary of theirs is not touched", async () => {
    const copy = createStandInCopy();
    const theirs = diaryNamespace(SCHOOL, "parent", LEAVER);
    const asStaff = diaryNamespace(SCHOOL, "staff", LEAVER);
    await copy.send(theirs, { id: id(8), content: "x", date: "2026-10-01", metadata: {}, context: "" });
    await copy.send(asStaff, { id: id(7), content: "y", date: "2026-10-01", metadata: {}, context: "" });
    const { db, calls } = fakeDb({
      memory_leavers_due: () => ok([]),
      memory_family_leavers_due: () => ok([{ school_id: SCHOOL, owner_user_id: LEAVER, entries: 2 }]),
      memory_remove_family_leaver: () => ok(2),
      memory_unsent_copies: () => ok([]),
    });

    const counts = await runMemoryClock(db, copy);

    expect(copy.namespaces.has(theirs)).toBe(false);
    expect(copy.namespaces.has(asStaff)).toBe(true);
    expect(calls.map((c) => c.fn)).toEqual(["memory_leavers_due", "memory_family_leavers_due", "memory_remove_family_leaver", "memory_unsent_copies"]);
    expect(calls[2].args).toEqual({ s: SCHOOL, p_user: LEAVER });
    expect(counts).toMatchObject({ leaversRemoved: 1, versionsRemoved: 2, leaversWaiting: 0 });
  });

  it("keeps the rows when the space could not be removed, so the next hour tries again", async () => {
    const copy = createStandInCopy();
    copy.failing = true;
    const { db, calls } = fakeDb({
      memory_leavers_due: () => ok([{ school_id: SCHOOL, owner_user_id: LEAVER, entries: 3 }]),
      memory_unsent_copies: () => ok([]),
    });

    const counts = await runMemoryClock(db, copy);

    expect(calls.map((c) => c.fn)).not.toContain("memory_remove_leaver");
    expect(counts).toMatchObject({ leaversRemoved: 0, leaversWaiting: 1 });
    expect(memoryOutcome(counts)).toBe("partial");
  });

  it("still removes the rows without a product key, and sends nothing", async () => {
    const { db, calls } = fakeDb({
      memory_leavers_due: () => ok([{ school_id: SCHOOL, owner_user_id: LEAVER, entries: 2 }]),
      memory_remove_leaver: () => ok(2),
    });

    const counts = await runMemoryClock(db, null);

    expect(calls.map((c) => c.fn)).toEqual(["memory_leavers_due", "memory_family_leavers_due", "memory_remove_leaver"]);
    expect(counts).toMatchObject({ leaversRemoved: 1, versionsRemoved: 2, copiesSent: 0 });
  });

  it("counts a refusal from the database as a leaver waiting, and logs only its hint", async () => {
    const { db } = fakeDb({
      memory_leavers_due: () => ok([{ school_id: SCHOOL, owner_user_id: LEAVER, entries: 1 }]),
      memory_remove_leaver: () => ({ data: null, error: { code: "42501", message: "x", hint: "memory_not_due" } }),
    });

    const counts = await runMemoryClock(db, null);

    expect(counts).toMatchObject({ leaversRemoved: 0, leaversWaiting: 1 });
    expect(vi.mocked(console.error).mock.calls.flat().join(" ")).toContain("memory_not_due");
  });
});

describe("runMemoryClock: unsent copies", () => {
  it("sends each to its own space, oldest first, and records what Supermemory answered", async () => {
    const copy = createStandInCopy();
    const { db, calls } = fakeDb({
      memory_leavers_due: () => ok([]),
      memory_unsent_copies: () =>
        ok([
          { rahat_table: "personal_memory", entry: diaryRow(1) },
          { rahat_table: "record_notes", entry: recordRow(1) },
        ]),
      memory_copy_recorded: () => ok(true),
    });

    const counts = await runMemoryClock(db, copy);

    expect(calls.find((c) => c.fn === "memory_unsent_copies")?.args).toEqual({ p_limit: SENDS_PER_RUN });
    expect(copy.sent).toEqual([
      { namespace: diaryNamespace(SCHOOL, "staff", WRITER), id: id(101) },
      { namespace: sharedNamespace(SCHOOL), id: id(201) },
    ]);
    expect(calls.filter((c) => c.fn === "memory_copy_recorded").map((c) => c.args)).toEqual([
      { p_table: "personal_memory", p_entry: id(101), p_state: "sent", p_document_id: id(101) },
      { p_table: "record_notes", p_entry: id(201), p_state: "sent", p_document_id: id(201) },
    ]);
    expect(counts).toMatchObject({ copiesSent: 2, copiesFailed: 0 });
    expect(memoryOutcome(counts)).toBe("ok");
  });

  it("records a failed send as failed, for the next hour", async () => {
    const copy = createStandInCopy();
    copy.failing = true;
    const { db, calls } = fakeDb({
      memory_leavers_due: () => ok([]),
      memory_unsent_copies: () => ok([{ rahat_table: "personal_memory", entry: diaryRow(1) }]),
      memory_copy_recorded: () => ok(true),
    });

    const counts = await runMemoryClock(db, copy);

    expect(calls.find((c) => c.fn === "memory_copy_recorded")?.args).toEqual({
      p_table: "personal_memory",
      p_entry: id(101),
      p_state: "failed",
    });
    expect(counts).toMatchObject({ copiesSent: 0, copiesFailed: 1 });
    expect(memoryOutcome(counts)).toBe("partial");
  });

  it("removes the new copy again when its version was deleted while it was being sent", async () => {
    const copy = createStandInCopy();
    const { db } = fakeDb({
      memory_leavers_due: () => ok([]),
      memory_unsent_copies: () => ok([{ rahat_table: "personal_memory", entry: diaryRow(1) }]),
      memory_copy_recorded: () => ok(false),
    });

    await runMemoryClock(db, copy);

    expect(copy.namespaces.get(diaryNamespace(SCHOOL, "staff", WRITER))?.has(id(101))).toBe(false);
  });

  it("stops at the first 402 and puts the rest off, rather than be refused one by one", async () => {
    const copy = createStandInCopy();
    const send = vi.spyOn(copy, "send").mockResolvedValue({ ok: false, reason: "402 Payment Required" });
    const { db } = fakeDb({
      memory_leavers_due: () => ok([]),
      memory_unsent_copies: () => ok([1, 2, 3].map((n) => ({ rahat_table: "personal_memory", entry: diaryRow(n) }))),
      memory_copy_recorded: () => ok(true),
    });

    const counts = await runMemoryClock(db, copy);

    expect(send).toHaveBeenCalledTimes(1);
    expect(counts).toMatchObject({ outOfCredit: 1, copiesPutOff: 2, copiesFailed: 0 });
    expect(memoryOutcome(counts)).toBe("partial");
  });

  it("starts no new send once its time is up", async () => {
    const copy = createStandInCopy();
    let clock = 0;
    vi.spyOn(copy, "send").mockImplementation(async (_namespace, doc) => {
      clock += 40_000;
      return { ok: true, documentId: doc.id };
    });
    const { db } = fakeDb({
      memory_leavers_due: () => ok([]),
      memory_unsent_copies: () => ok([1, 2, 3, 4].map((n) => ({ rahat_table: "personal_memory", entry: diaryRow(n) }))),
      memory_copy_recorded: () => ok(true),
    });

    const counts = await runMemoryClock(db, copy, { now: () => clock, budgetMs: 60_000 });

    expect(counts).toMatchObject({ copiesSent: 2, copiesPutOff: 2 });
    expect(memoryOutcome(counts)).toBe("partial");
  });
});

describe("runMemoryClock: one time limit for the whole run", () => {
  const leaver = (n: number) => ({ school_id: SCHOOL, owner_user_id: id(500 + n), entries: 1 });

  it("lets slow leavers use only the first half, so the hour's copies are still sent", async () => {
    const copy = createStandInCopy();
    let clock = 0;
    // Each removal times out: thirty seconds, then a failure.
    vi.spyOn(copy, "removeNamespace").mockImplementation(async () => {
      clock += 30_000;
      return false;
    });
    const { db } = fakeDb({
      memory_leavers_due: () => ok([1, 2, 3, 4, 5].map(leaver)),
      memory_unsent_copies: () => ok([{ rahat_table: "personal_memory", entry: diaryRow(1) }]),
      memory_copy_recorded: () => ok(true),
    });

    const counts = await runMemoryClock(db, copy, { now: () => clock, budgetMs: 90_000 });

    // Two removals start before 45 s; the other three wait for the next hour.
    expect(copy.removeNamespace).toHaveBeenCalledTimes(2);
    expect(counts).toMatchObject({ leaversRemoved: 0, leaversWaiting: 5, copiesSent: 1, copiesPutOff: 0 });
    expect(memoryOutcome(counts)).toBe("partial");
  });

  it("shuffles Aarav's parents in with two staff leavers whose removals keep timing out, so the family is not always left behind, and counts them waiting when they are", async () => {
    const run = async (random: () => number) => {
      const copy = createStandInCopy();
      let clock = 0;
      // A staff space times out (thirty seconds, then a failure); the family's goes at once.
      vi.spyOn(copy, "removeNamespace").mockImplementation(async (namespace) => {
        if (namespace.includes("staff")) {
          clock += 30_000;
          return false;
        }
        return true;
      });
      const { db, calls } = fakeDb({
        memory_leavers_due: () => ok([1, 2].map(leaver)),
        memory_family_leavers_due: () => ok([{ school_id: SCHOOL, owner_user_id: LEAVER, entries: 2 }]),
        memory_remove_family_leaver: () => ok(2),
        memory_unsent_copies: () => ok([]),
      });
      const counts = await runMemoryClock(db, copy, { now: () => clock, budgetMs: 90_000, random });
      return { counts, removedFamily: calls.some((c) => c.fn === "memory_remove_family_leaver") };
    };

    // Listed order, staff first: both staff use up the 45 seconds, and the family waits, counted.
    const late = await run(() => 0.999);
    expect(late.removedFamily).toBe(false);
    expect(late.counts).toMatchObject({ leaversRemoved: 0, leaversWaiting: 3 });
    // Another hour's order puts the family second, inside the 45 seconds: their diary goes.
    const early = await run(() => 0);
    expect(early.removedFamily).toBe(true);
    expect(early.counts).toMatchObject({ leaversRemoved: 1, versionsRemoved: 2, leaversWaiting: 2 });
  });

  it("takes leavers in a fresh order each hour, so one that keeps failing cannot hold the others back", async () => {
    const order = async (random: () => number) => {
      const copy = createStandInCopy();
      const { db, calls } = fakeDb({
        memory_leavers_due: () => ok([1, 2, 3].map(leaver)),
        memory_remove_leaver: () => ok(1),
        memory_unsent_copies: () => ok([]),
      });
      await runMemoryClock(db, copy, { random });
      return calls.filter((c) => c.fn === "memory_remove_leaver").map((c) => c.args.p_user);
    };

    expect(await order(() => 0.999)).toEqual([id(501), id(502), id(503)]);
    expect(await order(() => 0)).toEqual([id(502), id(503), id(501)]);
  });
});

describe("runMemoryClock: failed reads", () => {
  it("counts each failed read, never throws, and calls a run where nothing could be read failed", async () => {
    const refused = (): Answer => ({ data: null, error: { code: "42501", message: "permission denied" } });
    // Three reads since families' diaries came in (20261202210000, #453): staff, families, unsent copies.
    const { db } = fakeDb({ memory_leavers_due: refused, memory_family_leavers_due: refused, memory_unsent_copies: refused });

    const counts = await runMemoryClock(db, createStandInCopy());

    expect(counts.readsFailed).toBe(3);
    expect(memoryOutcome(counts)).toBe("failed");
  });

  it("calls a run partial, not failed, when both leavers' reads fail but the unsent copies are read and sent", async () => {
    const refused = (): Answer => ({ data: null, error: { code: "57014", message: "canceling statement due to statement timeout" } });
    const { db } = fakeDb({
      memory_leavers_due: refused,
      memory_family_leavers_due: refused,
      memory_unsent_copies: () => ok([{ rahat_table: "personal_memory", entry: diaryRow(1) }]),
      memory_copy_recorded: () => ok(true),
    });

    const counts = await runMemoryClock(db, createStandInCopy());

    expect(counts).toMatchObject({ readsFailed: 2, copiesSent: 1 });
    expect(memoryOutcome(counts)).toBe("partial");
  });

  it("logs counts and codes only, never a word of a note or a person's id", async () => {
    const copy = createStandInCopy();
    copy.failing = true;
    const { db } = fakeDb({
      memory_leavers_due: () => ok([{ school_id: SCHOOL, owner_user_id: LEAVER, entries: 1 }]),
      memory_unsent_copies: () => ok([{ rahat_table: "personal_memory", entry: diaryRow(7) }]),
      memory_copy_recorded: () => ({ data: null, error: { code: "57014", message: "canceling statement" } }),
    });

    await runMemoryClock(db, copy);

    const logged = vi.mocked(console.error).mock.calls.flat().map(String).join(" ");
    expect(logged).not.toContain("Note 7");
    expect(logged).not.toContain(LEAVER);
    expect(logged).not.toContain(WRITER);
    expect(logged).not.toContain(SCHOOL);
  });
});
