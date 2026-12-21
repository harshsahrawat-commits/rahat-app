import { describe, expect, it, vi } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import type { ServerSupabase } from "../tools/context";
import { applyLeaveChange, leaveSummary, leaveWhen, type ApplyForLeave } from "./leave";
import { applyLeaveRuntime, LEAVE_REFUSED, REAL_LEAVE_ACTIONS, type LeaveActions } from "./leave-run";
import { draftFrom, editedVersion } from "./spec";

// "Apply for leave" from the Rahat bar (docs/leave.md, "From the Rahat bar"):
// the card, and its server half through the Leave page's own actions.

const CASUAL = "11111111-1111-4111-8111-111111111111";
const CARD = "cccccccc-0000-4000-8000-0000000000c1";
const LEAVE = "aaaaaaaa-0000-4000-8000-0000000000a1";
const db = {} as ServerSupabase;
const ctx = { slug: "dev-school", db, cardId: CARD };

const FRIDAY: ApplyForLeave = {
  typeId: CASUAL,
  typeName: "Casual leave",
  startsOn: "2026-11-20",
  endsOn: "2026-11-21",
  half: null,
  note: "Sister's wedding",
  when: "Friday, 20 November 2026 to Saturday, 21 November 2026",
  counts: "2 school days",
  balance: "You have 12 of 12 days of Casual leave left this leave year. If this is approved, 10 will be left.",
};

describe("the Apply for leave card", () => {
  it("reads the days, the kind, what it counts, what is left, the note, who decides and what colleagues see", () => {
    expect(applyLeaveChange.lines(FRIDAY)).toEqual([
      "Friday, 20 November 2026 to Saturday, 21 November 2026",
      "Kind: Casual leave",
      "It counts 2 school days.",
      "You have 12 of 12 days of Casual leave left this leave year. If this is approved, 10 will be left.",
      "Note for whoever approves it: Sister's wedding",
      "It goes to whoever approves your leave, and you'll see their answer on your Leave page.",
      "Colleagues see only that you're away and when, never the kind or the note.",
    ]);
    expect(applyLeaveChange.lines({ ...FRIDAY, note: null, balance: null })).not.toContainEqual(expect.stringMatching(/^Note|You have/));
    // The principal's own may be approved as they apply, so their card promises no answer to come.
    expect(applyLeaveChange.lines({ ...FRIDAY, principal: true })).toContain(
      "If someone approves your leave, it goes to them and you'll see their answer on your Leave page. If nobody does, it is approved as you apply.",
    );
  });

  it("says when in the card's words, and what Rahat did", () => {
    expect(leaveWhen("2026-11-20", "2026-11-20", null)).toBe("Friday, 20 November 2026, the whole day");
    expect(leaveWhen("2026-11-20", "2026-11-20", "first")).toBe("Friday, 20 November 2026, first half");
    expect(leaveWhen("2026-11-20", "2026-11-20", "second")).toBe("Friday, 20 November 2026, second half");
    expect(leaveWhen("2026-11-20", "2026-11-21", null)).toBe("Friday, 20 November 2026 to Saturday, 21 November 2026");
    expect(leaveSummary(FRIDAY, false)).toBe("Applied for leave: Casual leave, Friday, 20 November 2026 to Saturday, 21 November 2026");
    expect(leaveSummary(FRIDAY, undefined)).toMatch(/^Applied for leave/);
    expect(leaveSummary(FRIDAY, true)).toMatch(/^Leave approved: Casual leave/);
  });

  it("lets Edit change only the note, and keeps half a day to one day", () => {
    expect(draftFrom(applyLeaveChange, FRIDAY)).toEqual({ note: "Sister's wedding" });
    expect(editedVersion(applyLeaveChange, FRIDAY, { note: "" })).toMatchObject({ note: null, startsOn: "2026-11-20", typeId: CASUAL });
    expect(editedVersion(applyLeaveChange, FRIDAY, { note: "x".repeat(301) })).toBeNull();
    expect(applyLeaveChange.schema.safeParse({ ...FRIDAY, half: "first" }).success).toBe(false);
    expect(applyLeaveChange.schema.safeParse({ ...FRIDAY, endsOn: "2026-11-19" }).success).toBe(false);
    expect(applyLeaveChange.schema.safeParse({ ...FRIDAY, endsOn: "2026-11-20", half: "second" }).success).toBe(true);
  });
});

// Tuesday 17 November 2026, 9:30 am in India.
const NOW = new Date("2026-11-17T04:00:00Z");

function actions(over: Partial<LeaveActions> = {}) {
  return {
    now: () => NOW,
    apply: vi.fn(async () => ({ ok: true as const, approved: false, leaveId: LEAVE })),
    withdraw: vi.fn(async () => ({ ok: true as const })),
    cancel: vi.fn(async () => ({ ok: true as const })),
    read: vi.fn(async (): Promise<{ state: string; startsOn: string; endsOn: string; ownApproval: boolean } | null> => ({ state: "applied", startsOn: "2026-11-20", endsOn: "2026-11-20", ownApproval: false })),
    ...over,
  } satisfies LeaveActions;
}

describe("applying from the card", () => {
  it("applies for exactly the card's kind, days, half and note as the person's own leave, keyed by the card", async () => {
    const a = actions();
    const done = await applyLeaveRuntime(a).carryOut(FRIDAY, ctx);
    expect(a.apply).toHaveBeenCalledWith("dev-school", {
      staffId: null,
      typeId: CASUAL,
      startsOn: "2026-11-20",
      endsOn: "2026-11-21",
      half: null,
      note: "Sister's wedding",
      key: CARD,
    });
    expect(done).toEqual({
      ok: true,
      summary: "Applied for leave: Casual leave, Friday, 20 November 2026 to Saturday, 21 November 2026",
      before: null,
      after: { leaveId: LEAVE, typeName: "Casual leave", startsOn: "2026-11-20", endsOn: "2026-11-21", half: null, approved: false },
      undoWith: { leave: LEAVE },
    });
  });

  it("sends a training she chose as one, and says on the card her approver decides whether it is paid", async () => {
    const a = actions();
    await applyLeaveRuntime(a).carryOut({ ...FRIDAY, training: true }, ctx);
    expect(a.apply).toHaveBeenCalledWith("dev-school", expect.objectContaining({ training: true }));
    expect(applyLeaveChange.lines({ ...FRIDAY, training: true })).toContainEqual(expect.stringMatching(/training/i));
    expect(applyLeaveChange.lines(FRIDAY)).not.toContainEqual(expect.stringMatching(/training/i));
  });

  it("says the principal's own leave was approved, and promises neither when where it stands was not read back", async () => {
    const approved = await applyLeaveRuntime(actions({ apply: vi.fn(async () => ({ ok: true as const, approved: true, leaveId: LEAVE })) })).carryOut(FRIDAY, ctx);
    expect(approved).toMatchObject({ ok: true, summary: expect.stringMatching(/^Leave approved/), after: { approved: true } });
    const unknown = await applyLeaveRuntime(actions({ apply: vi.fn(async () => ({ ok: true as const, leaveId: LEAVE })) })).carryOut(FRIDAY, ctx);
    expect(unknown).toMatchObject({ ok: true, summary: expect.stringMatching(/^Applied for leave/) });
    expect((unknown as { after: Record<string, unknown> }).after).not.toHaveProperty("approved");
  });

  it("says the database's refusal in the Leave page's words, and applies for nothing for a card that is not right or has passed", async () => {
    const refused = actions({ apply: vi.fn(async () => ({ ok: false as const, error: "You're already on leave, or waiting for leave, on some of those days." })) });
    expect(await applyLeaveRuntime(refused).carryOut(FRIDAY, ctx)).toEqual({
      ok: false,
      reason: "refused",
      words: "You're already on leave, or waiting for leave, on some of those days.",
    });
    const a = actions();
    expect(await applyLeaveRuntime(a).carryOut({ ...FRIDAY, staffId: "someone-else", startsOn: "tomorrow" }, ctx)).toMatchObject({ ok: false, reason: "not_valid" });
    expect(await applyLeaveRuntime(a).carryOut({ ...FRIDAY, startsOn: "2026-11-16" }, ctx)).toMatchObject({ ok: false, reason: "passed" });
    expect(a.apply).not.toHaveBeenCalled();
    // Today is still to come.
    expect(await applyLeaveRuntime(a).carryOut({ ...FRIDAY, startsOn: "2026-11-17" }, ctx)).toMatchObject({ ok: true });
  });

  it("takes back an application nobody has decided on Undo, and cancels the principal's own approved leave not yet begun", async () => {
    const a = actions();
    expect(await applyLeaveRuntime(a).undo({ after: { approved: false }, undoWith: { leave: LEAVE } }, ctx)).toEqual({ ok: true, outcome: "undone" });
    expect(a.withdraw).toHaveBeenCalledWith("dev-school", LEAVE);
    expect(a.cancel).not.toHaveBeenCalled();

    const own = actions({ read: vi.fn(async () => ({ state: "approved", startsOn: "2026-11-20", endsOn: "2026-11-20", ownApproval: true })) });
    expect(await applyLeaveRuntime(own).undo({ after: { approved: true }, undoWith: { leave: LEAVE } }, ctx)).toEqual({ ok: true, outcome: "undone" });
    expect(own.cancel).toHaveBeenCalledWith("dev-school", LEAVE);
    // Also when where it stood was not read back as they applied: the row says who approved it.
    const unread = actions({ read: vi.fn(async () => ({ state: "approved", startsOn: "2026-11-20", endsOn: "2026-11-20", ownApproval: true })) });
    expect(await applyLeaveRuntime(unread).undo({ after: {}, undoWith: { leave: LEAVE } }, ctx)).toEqual({ ok: true, outcome: "undone" });
  });

  it("leaves a leave decided, taken back or begun since as it is, saying so", async () => {
    const cases: [Record<string, unknown>, { state: string; startsOn: string; endsOn: string; ownApproval: boolean }][] = [
      // Approved by whoever approves their leave since: theirs to cancel on the Leave page.
      [{ approved: false }, { state: "approved", startsOn: "2026-11-20", endsOn: "2026-11-20", ownApproval: false }],
      // Approved as they applied, but begun: "Back today" on the Leave page.
      [{ approved: true }, { state: "approved", startsOn: "2026-11-17", endsOn: "2026-11-17", ownApproval: true }],
      // Approved by whoever approves their leave and begun: the same words.
      [{ approved: false }, { state: "approved", startsOn: "2026-11-17", endsOn: "2026-11-17", ownApproval: false }],
      [{ approved: false }, { state: "declined", startsOn: "2026-11-20", endsOn: "2026-11-20", ownApproval: false }],
      [{ approved: false }, { state: "withdrawn", startsOn: "2026-11-20", endsOn: "2026-11-20", ownApproval: false }],
      [{ approved: true }, { state: "cancelled", startsOn: "2026-11-20", endsOn: "2026-11-20", ownApproval: true }],
    ];
    for (const [after, now] of cases) {
      const a = actions({ read: vi.fn(async () => now) });
      const told = await applyLeaveRuntime(a).undo({ after, undoWith: { leave: LEAVE } }, ctx);
      // A leave that began is not "changed after Rahat did it": the words point to the Leave page (#913).
      expect(told).toEqual({ ok: true, outcome: "changed_since", ...(now.startsOn === "2026-11-17" ? { words: LEAVE_REFUSED.begun } : {}) });
      expect(a.withdraw).not.toHaveBeenCalled();
      expect(a.cancel).not.toHaveBeenCalled();
    }
  });

  it("says what stopped an Undo", async () => {
    const refused = actions({ withdraw: vi.fn(async () => ({ ok: false as const, error: "It has already been decided or taken back. Reload the page." })) });
    expect(await applyLeaveRuntime(refused).undo({ after: {}, undoWith: { leave: LEAVE } }, ctx)).toEqual({ ok: false, words: "It has already been decided or taken back. Reload the page." });
    const unread = actions({ read: vi.fn(async () => null) });
    expect(await applyLeaveRuntime(unread).undo({ after: {}, undoWith: { leave: LEAVE } }, ctx)).toEqual({ ok: false, words: "Rahat can't find the leave it applied for." });
    expect(await applyLeaveRuntime(actions()).undo({ after: {}, undoWith: {} }, ctx)).toMatchObject({ ok: false });
  });
});

describe("Undo's read", () => {
  it("reads where the leave stands by its id, under the person's own sign-in", async () => {
    const mock = createMockSupabase({ user: { id: "u" }, responses: { "staff_leaves.select": { data: { state: "applied", starts_on: "2026-11-20", ends_on: "2026-11-20", staff_id: "s", decided_by: null } } } });
    expect(await REAL_LEAVE_ACTIONS.read(mock as unknown as ServerSupabase, LEAVE)).toEqual({ state: "applied", startsOn: "2026-11-20", endsOn: "2026-11-20", ownApproval: false });
    const own = createMockSupabase({ user: { id: "u" }, responses: { "staff_leaves.select": { data: { state: "approved", starts_on: "2026-11-20", ends_on: "2026-11-20", staff_id: "s", decided_by: "s" } } } });
    expect(await REAL_LEAVE_ACTIONS.read(own as unknown as ServerSupabase, LEAVE)).toMatchObject({ ownApproval: true });
    const theirs = createMockSupabase({ user: { id: "u" }, responses: { "staff_leaves.select": { data: { state: "approved", starts_on: "2026-11-20", ends_on: "2026-11-20", staff_id: "s", decided_by: "p" } } } });
    expect(await REAL_LEAVE_ACTIONS.read(theirs as unknown as ServerSupabase, LEAVE)).toMatchObject({ ownApproval: false });
    expect(mock.callsFor("staff_leaves")).toContainEqual({ table: "staff_leaves", method: "eq", args: ["id", LEAVE] });
    const gone = createMockSupabase({ user: { id: "u" }, responses: { "staff_leaves.select": { data: null } } });
    expect(await REAL_LEAVE_ACTIONS.read(gone as unknown as ServerSupabase, LEAVE)).toBeNull();
  });
});
