import { beforeEach, describe, expect, it, vi } from "vitest";
import { handOnClockHadWork, handOnOutcome, runHandOnClock, HAND_ONS_PER_RUN } from "./hand-on-clock";

/**
 * Rahat's clock doing the steps of a hand-over of an admin account left after
 * its transaction (reviews of #1571), with the database, the emails and
 * Supermemory mocked. Which hand-overs are listed, with which steps, and when,
 * is the database's (the RLS suite's "the admin account handed on", checks 21
 * and 22); here: what the clock does with each, and what it counts.
 */

const SCHOOL = "school-1";
const ANITAS_SIGN_IN = "user-anita";

const row = (over: Record<string, unknown> = {}) => ({
  hand_over: 41,
  school_id: SCHOOL,
  school_name: "Sunrise Public School",
  staff_id: "staff-admin",
  user_id: ANITAS_SIGN_IN,
  previous_name: "Anita Desai",
  previous_email: "anita@example.test",
  next_name: "Kavita Rao",
  next_email: "kavita.rao@example.test",
  by_name: "Meera Kapoor",
  tell_next: true,
  tell_before: true,
  copies: ["doc-a1", "doc-a2"],
  ...over,
});

const db = { rpc: vi.fn() };
const copy = { remove: vi.fn() };
const send = { to: vi.fn(), from: vi.fn() };
let listed: unknown[] = [];

function finishedLines() {
  return db.rpc.mock.calls.filter(([name]) => name === "admin_hand_on_finished").map(([, args]) => args);
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  listed = [row()];
  db.rpc.mockImplementation(async (name: string) =>
    name === "admin_hand_ons_to_finish" ? { data: listed, error: null } : { data: null, error: null },
  );
  copy.remove.mockResolvedValue(true);
  send.to.mockResolvedValue({ ok: true });
  send.from.mockResolvedValue({ ok: true });
});

const run = (over: Partial<Parameters<typeof runHandOnClock>[1]> = {}) =>
  runHandOnClock(db as never, { copy: copy as never, send: send as never, ...over });

const NOTE = { school: "Sunrise Public School", by: "Meera Kapoor", previousName: "Anita Desai", nextName: "Kavita Rao", nextEmail: "kavita.rao@example.test" };

describe("finishing hand-overs of an admin account on Rahat's clock", () => {
  it("tells Kavita's address and Anita's, each note under its own key, removes Anita's diary copies by their ids, and writes each step once it is done", async () => {
    expect(await run()).toEqual({ told: 2, copiesRemoved: 1, waiting: 0, failed: 0, listFailed: false });
    expect(db.rpc).toHaveBeenCalledWith("admin_hand_ons_to_finish", { p_limit: HAND_ONS_PER_RUN });
    expect(send.to).toHaveBeenCalledWith(NOTE, `rahat-admin-hand-on-${SCHOOL}-41-next`);
    expect(send.from).toHaveBeenCalledWith({ ...NOTE, previousEmail: "anita@example.test" }, `rahat-admin-hand-on-${SCHOOL}-41-before`);
    expect(copy.remove).toHaveBeenCalledWith(`school-${SCHOOL}-staff-${ANITAS_SIGN_IN}`, ["doc-a1", "doc-a2"]);
    expect(finishedLines()).toEqual([
      { p_hand_over: 41, p_step: "told_next" },
      { p_hand_over: 41, p_step: "told_before" },
      { p_hand_over: 41, p_step: "copies" },
    ]);
  });

  it("a note that did not go is not written as told, is counted as failed, and makes the hour partial, so the next hour sends it again under the same key (part 45's second review of #1571)", async () => {
    send.from.mockResolvedValue({ ok: false, skipped: false, error: "resend_500" });
    const counts = await run();
    expect(counts).toEqual({ told: 1, copiesRemoved: 1, waiting: 0, failed: 1, listFailed: false });
    expect(finishedLines()).toEqual([
      { p_hand_over: 41, p_step: "told_next" },
      { p_hand_over: 41, p_step: "copies" },
    ]);
    expect(handOnOutcome(counts)).toBe("partial");
    // Next hour the database lists only that note; it goes under the key it had.
    listed = [row({ tell_next: false, copies: [] })];
    send.from.mockResolvedValue({ ok: true });
    expect(await run()).toMatchObject({ told: 1, failed: 0 });
    expect(send.from).toHaveBeenLastCalledWith({ ...NOTE, previousEmail: "anita@example.test" }, `rahat-admin-hand-on-${SCHOOL}-41-before`);
  });

  it("when no note goes and nothing else is done, the hour is failed, and nothing is written", async () => {
    listed = [row({ copies: [] })];
    send.to.mockResolvedValue({ ok: false, skipped: false, error: "network" });
    send.from.mockResolvedValue({ ok: false, skipped: false, error: "network" });
    const counts = await run();
    expect(counts).toMatchObject({ told: 0, failed: 2 });
    expect(finishedLines()).toEqual([]);
    expect(handOnOutcome(counts)).toBe("failed");
  });

  it("sends only the notes the database lists: an earlier hand-over tells only the person before, never Kavita again", async () => {
    listed = [row({ tell_next: false, copies: [] })];
    expect(await run()).toMatchObject({ told: 1 });
    expect(send.to).not.toHaveBeenCalled();
    expect(send.from).toHaveBeenCalledTimes(1);
  });

  it("a copy of Rahat that sends no email waits, unwritten, and the hour stays ok", async () => {
    listed = [row({ copies: [] })];
    send.to.mockResolvedValue({ ok: false, skipped: true });
    send.from.mockResolvedValue({ ok: false, skipped: true });
    const counts = await run();
    expect(counts).toMatchObject({ told: 0, waiting: 2, failed: 0 });
    expect(finishedLines()).toEqual([]);
    expect(handOnOutcome(counts)).toBe("ok");
  });

  it("copies Supermemory kept, or a copy of Rahat without its Supermemory key, wait for the next hour, unwritten", async () => {
    listed = [row({ tell_next: false, tell_before: false })];
    copy.remove.mockResolvedValue(false);
    expect(await run()).toMatchObject({ copiesRemoved: 0, waiting: 1 });
    expect(await run({ copy: null })).toMatchObject({ copiesRemoved: 0, waiting: 1 });
    expect(finishedLines()).toEqual([]);
  });

  it("starts no hand-over once the moment to stop has come, and counts it as waiting", async () => {
    listed = [row(), row({ hand_over: 42 })];
    expect(await run({ now: () => 100, stopBy: 100 })).toMatchObject({ told: 0, copiesRemoved: 0, waiting: 2 });
    expect(send.to).not.toHaveBeenCalled();
  });

  it("an hour with nothing to finish does not count, and a list that cannot be read fails it", async () => {
    listed = [];
    expect(handOnClockHadWork(await run())).toBe(false);
    db.rpc.mockResolvedValue({ data: null, error: { code: "XX000", message: "down" } });
    const counts = await run();
    expect(counts.listFailed).toBe(true);
    expect(handOnClockHadWork(counts)).toBe(true);
    expect(handOnOutcome(counts)).toBe("failed");
  });
});
