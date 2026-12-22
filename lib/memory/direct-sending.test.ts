// The principal's switch for Rahat's messages to families, in words, and the
// calls that read and press it (audit F-044; lib/memory/direct-sending.ts).
// Who may press it and what it stops are proven on a real database in
// supabase/rls.integration.test.ts ("The principal's switch").
import { describe, expect, it, vi } from "vitest";
import { DIRECT_SENDING_WORDS as W, directSendingTileWords, readDirectSending, switchDirectSending, type DirectSending } from "./direct-sending";

const never: DirectSending = { open: true, switchedOn: true, switchedAt: null, switchedBy: null, stoppedAt: null };
// 21 December 2026, 3:30 PM in India.
const MONDAY = "2026-12-21T10:00:00Z";

function dbAnswering(answer: { data: unknown; error: unknown }) {
  const rpc = vi.fn().mockResolvedValue(answer);
  return { db: { rpc } as never, rpc };
}

describe("The tile Mrs Kapoor (principal) and Anita (admin) see on Home", () => {
  it("reads On, says what Rahat tells families by itself, and offers Turn off while nobody has pressed it", () => {
    expect(directSendingTileWords(never)).toEqual({ value: "On", line: W.openLine, detail: null, button: "turn_off" });
  });

  it("reads Off since Monday, 21 December 2026, by Priya Kapoor, says every note waits for its writer, and offers Turn on", () => {
    const t = directSendingTileWords({ open: false, switchedOn: false, switchedAt: MONDAY, switchedBy: "Priya Kapoor", stoppedAt: null });
    expect(t).toEqual({ value: "Off", line: W.offLine, detail: "Off since Monday, 21 December 2026, by Priya Kapoor.", button: "turn_on" });
  });

  it("reads On again since the day Anita turned it back on, with her name", () => {
    const t = directSendingTileWords({ open: true, switchedOn: true, switchedAt: MONDAY, switchedBy: "Anita Rao", stoppedAt: null });
    expect(t).toMatchObject({ value: "On", detail: "On again since Monday, 21 December 2026, by Anita Rao.", button: "turn_off" });
  });

  it("after Mr Tarun marks a line 'Shouldn't have gone', reads Off with the day of the mark and offers no button, whatever the switch says", () => {
    for (const switchedOn of [true, false]) {
      const t = directSendingTileWords({ open: false, switchedOn, switchedAt: switchedOn ? null : MONDAY, switchedBy: "Priya Kapoor", stoppedAt: MONDAY });
      expect(t, String(switchedOn)).toEqual({ value: "Off", line: W.stoppedLine("Monday, 21 December 2026"), detail: null, button: null });
    }
  });

  it("keeps every button to one or two words", () => {
    for (const label of [W.turnOff, W.turnOn, W.keepOn, W.keepOff]) expect(label.split(" ").length, label).toBeLessThanOrEqual(2);
  });
});

describe("Reading and pressing the switch", () => {
  it("reads the database's one row for the principal or the admin, and null for anyone else", async () => {
    const row = { open: false, switched_on: false, switched_at: MONDAY, switched_by_name: "Priya Kapoor", stopped_at: null };
    const { db, rpc } = dbAnswering({ data: [row], error: null });
    expect(await readDirectSending(db, "school-1")).toEqual({ open: false, switchedOn: false, switchedAt: MONDAY, switchedBy: "Priya Kapoor", stoppedAt: null });
    expect(rpc).toHaveBeenCalledWith("direct_sending_now", { p_school: "school-1" });
    expect(await readDirectSending(dbAnswering({ data: [], error: null }).db, "school-1")).toBeNull();
  });

  it("throws on a failed read, so the tile never shows a switch Rahat could not read", async () => {
    await expect(readDirectSending(dbAnswering({ data: null, error: { message: "boom" } }).db, "school-1")).rejects.toThrow();
  });

  it("presses it and answers the switch as it now stands", async () => {
    const { db, rpc } = dbAnswering({ data: false, error: null });
    expect(await switchDirectSending(db, "school-1", false)).toEqual({ ok: true, value: false });
    expect(rpc).toHaveBeenCalledWith("switch_direct_sending", { p_school: "school-1", p_on: false });
  });

  it("puts the database's refusals into reasons: not the principal or admin, stopped by a mark, anything else try again", async () => {
    const refusal = async (error: object) => switchDirectSending(dbAnswering({ data: null, error }).db, "school-1", true);
    expect(await refusal({ code: "42501", hint: "direct_sending_not_yours" })).toEqual({ ok: false, refusal: "not_yours" });
    expect(await refusal({ code: "23514", hint: "direct_sending_stopped" })).toEqual({ ok: false, refusal: "stopped" });
    expect(await refusal({ code: "42501" })).toEqual({ ok: false, refusal: "not_yours" });
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await refusal({ code: "XX000", message: "lost" })).toEqual({ ok: false, refusal: "try_again" });
    quiet.mockRestore();
  });
});
