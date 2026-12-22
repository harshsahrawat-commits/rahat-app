import { beforeEach, describe, expect, it, vi } from "vitest";
import { handOnClockHadWork, handOnOutcome, runHandOnClock, HAND_ONS_PER_RUN } from "./hand-on-clock";

/**
 * Rahat's clock finishing a hand-over of an admin account that nobody
 * finished (review of #1571, finding 5), with the database, the admin API,
 * the emails and Supermemory mocked. Which hand-overs are listed, and when,
 * is the database's (the RLS suite's "the admin account handed on", check
 * 21); here: what the clock does with each, and what it counts.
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
  sign_in: true,
  copies: ["doc-a1", "doc-a2"],
  ...over,
});

const db = {
  rpc: vi.fn(),
  auth: { admin: { getUserById: vi.fn(), updateUserById: vi.fn() } },
};
const copy = { remove: vi.fn() };
const send = vi.fn();
let listed: unknown[] = [];

function finishedLines() {
  return db.rpc.mock.calls.filter(([name]) => name === "admin_hand_on_finished").map(([, args]) => args);
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  listed = [row()];
  db.rpc.mockImplementation(async (name: string) =>
    name === "admin_hand_ons_to_finish" ? { data: listed, error: null } : { data: 1, error: null },
  );
  db.auth.admin.getUserById.mockResolvedValue({ data: { user: { email: "anita@example.test" } }, error: null });
  db.auth.admin.updateUserById.mockResolvedValue({ data: { user: {} }, error: null });
  copy.remove.mockResolvedValue(true);
  send.mockResolvedValue({ before: { ok: true }, next: { ok: true } });
});

const run = (over: Partial<Parameters<typeof runHandOnClock>[1]> = {}) =>
  runHandOnClock(db as never, { copy: copy as never, send, ...over });

describe("finishing hand-overs of an admin account on Rahat's clock", () => {
  it("finishes the hand-over to Kavita that nobody finished: her sign-in moves, both addresses are told, Anita's diary copies go by their ids, and each step is written down", async () => {
    expect(await run()).toEqual({ signedIn: 1, copiesRemoved: 1, waiting: 0, failed: 0, listFailed: false });
    expect(db.rpc).toHaveBeenCalledWith("admin_hand_ons_to_finish", { p_limit: HAND_ONS_PER_RUN });
    expect(db.auth.admin.updateUserById).toHaveBeenCalledWith(ANITAS_SIGN_IN, { email: "kavita.rao@example.test", email_confirm: true });
    expect(db.rpc.mock.calls.filter(([name]) => name === "auth_end_sessions")).toHaveLength(2);
    expect(send).toHaveBeenCalledWith({
      school: "Sunrise Public School",
      by: "Meera Kapoor",
      previousName: "Anita Desai",
      previousEmail: "anita@example.test",
      nextName: "Kavita Rao",
      nextEmail: "kavita.rao@example.test",
    });
    expect(copy.remove).toHaveBeenCalledWith(`school-${SCHOOL}-staff-${ANITAS_SIGN_IN}`, ["doc-a1", "doc-a2"]);
    expect(finishedLines()).toEqual([
      { p_hand_over: 41, p_step: "signed_in" },
      { p_hand_over: 41, p_step: "copies" },
    ]);
  });

  it("does not move a sign-in that already moved to Kavita's address, and still tells both addresses", async () => {
    db.auth.admin.getUserById.mockResolvedValue({ data: { user: { email: "kavita.rao@example.test" } }, error: null });
    expect(await run()).toMatchObject({ signedIn: 1 });
    expect(db.auth.admin.updateUserById).not.toHaveBeenCalled();
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("an address another sign-in took waits for the principal to press Hand on again: no step written, not a failure", async () => {
    db.auth.admin.updateUserById.mockResolvedValue({ data: { user: null }, error: { code: "email_exists", message: "taken" } });
    const counts = await run();
    expect(counts).toMatchObject({ signedIn: 0, waiting: 1, failed: 0 });
    expect(send).not.toHaveBeenCalled();
    expect(finishedLines()).toEqual([{ p_hand_over: 41, p_step: "copies" }]);
    expect(handOnOutcome(counts)).toBe("ok");
  });

  it("a sign-in that could not move is a failure, written nowhere, and listed again next hour", async () => {
    db.auth.admin.updateUserById.mockResolvedValue({ data: { user: null }, error: { code: "unexpected_failure", message: "boom" } });
    listed = [row({ copies: [] })];
    const counts = await run();
    expect(counts).toMatchObject({ signedIn: 0, failed: 1 });
    expect(finishedLines()).toEqual([]);
    expect(handOnOutcome(counts)).toBe("failed");
  });

  it("an earlier hand-over replaced by a press again with another address has only its copies removed, and its sign-in is left alone", async () => {
    listed = [row({ sign_in: false })];
    expect(await run()).toMatchObject({ signedIn: 0, copiesRemoved: 1 });
    expect(db.auth.admin.getUserById).not.toHaveBeenCalled();
    expect(db.rpc.mock.calls.filter(([name]) => name === "auth_end_sessions")).toEqual([]);
  });

  it("copies Supermemory kept, or a copy of Rahat without its Supermemory key, wait for the next hour, unwritten", async () => {
    listed = [row({ sign_in: false })];
    copy.remove.mockResolvedValue(false);
    expect(await run()).toMatchObject({ copiesRemoved: 0, waiting: 1 });
    expect(await run({ copy: null })).toMatchObject({ copiesRemoved: 0, waiting: 1 });
    expect(finishedLines()).toEqual([]);
  });

  it("starts no hand-over once the moment to stop has come, and counts it as waiting", async () => {
    listed = [row(), row({ hand_over: 42 })];
    expect(await run({ now: () => 100, stopBy: 100 })).toMatchObject({ signedIn: 0, copiesRemoved: 0, waiting: 2 });
    expect(db.auth.admin.getUserById).not.toHaveBeenCalled();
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
