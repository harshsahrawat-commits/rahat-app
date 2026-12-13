import { describe, expect, it } from "vitest";
import { leaveNewsItems, leaveTileOf, leaveTileWords, readLeaveTile, type LeaveAhead, type OnLeaveRow } from "./leave-news";

const today = "2026-11-17";
const row = (staffId: string, name: string, startsOn: string, endsOn: string, half = false): OnLeaveRow => ({ staffId, name, startsOn, endsOn, half });

describe("colleagues on leave in What's happening in school", () => {
  const ahead: LeaveAhead = {
    rows: [
      row("me", "Asha Rao", today, today),
      row("a", "Ritu Sharma", today, today),
      row("b", "Amit Verma", "2026-11-15", "2026-11-19"),
      row("c", "Neha Gupta", "2026-11-20", "2026-11-21"),
      row("d", "Sunil Das", "2026-11-18", "2026-11-18", true),
      row("e", "Kiran Mehta", today, today, true),
      row("f", "Far Away", "2026-11-25", "2026-11-26"),
    ],
  };
  const items = leaveNewsItems(ahead, "me", today);
  const words = items.map((i) => i.what);

  it("names each colleague and when, never the person's own leave", () => {
    expect(words).toContain("Ritu Sharma is on leave today");
    expect(words).toContain("Kiran Mehta is on leave today, for half a day");
    expect(words).toContain("Amit Verma is on leave until 19 November 2026");
    expect(words).toContain("Neha Gupta will be on leave, 20 November to 21 November 2026");
    expect(words).toContain("Sunil Das will be on leave for half a day, 18 November 2026");
    expect(words.some((w) => w.startsWith("Asha Rao"))).toBe(false);
  });

  it("shows only today and the next seven days, with no kind of leave and no link", () => {
    expect(words.some((w) => w.startsWith("Far Away"))).toBe(false);
    for (const item of items) {
      expect(item.detail).toBe("Staff leave");
      expect(item.href).toBeNull();
    }
  });

  it("arrives a week before its first day, so a running leave is not new each morning", () => {
    const amit = items.find((i) => i.what.startsWith("Amit Verma"));
    expect(amit?.arrivedAt).toBe(new Date("2026-11-08T00:00:00+05:30").toISOString());
  });

  it("says nothing when the read failed", () => {
    expect(leaveNewsItems({ failed: true }, "me", today)).toEqual([]);
  });

  it("makes one whole day of two halves on one day, with one line", () => {
    // A sick day reported as Periods 1 to 4 and then 5 to 8 is two half-day leaves.
    const two = leaveNewsItems({ rows: [row("a", "Ritu Sharma", today, today, true), row("a", "Ritu Sharma", today, today, true)] }, "me", today);
    expect(two.map((i) => i.what)).toEqual(["Ritu Sharma is on leave today"]);
    expect(leaveTileOf({ rows: [row("a", "Ritu Sharma", today, today, true), row("a", "Ritu Sharma", today, today, true)] }, today)).toEqual({
      today: 1,
      half: 0,
      later: 0,
    });
  });
});

describe("one absence in two leaves", () => {
  it("reads leaves that follow on each other as one line, from the first day to the last", () => {
    // Two days of casual leave, then the third day from another kind: two rows, one absence.
    const rows = [row("a", "Ritu Sharma", "2026-11-17", "2026-11-18"), row("a", "Ritu Sharma", "2026-11-19", "2026-11-19")];
    const items = leaveNewsItems({ rows }, "me", today);
    expect(items.map((i) => i.what)).toEqual(["Ritu Sharma is on leave until 19 November 2026"]);
  });

  it("keeps a half day beside another day as its own line, so half a day is still said", () => {
    const rows = [row("a", "Ritu Sharma", today, today, true), row("a", "Ritu Sharma", "2026-11-18", "2026-11-18")];
    expect(leaveNewsItems({ rows }, "me", today).map((i) => i.what)).toEqual(["Ritu Sharma is on leave today, for half a day", "Ritu Sharma will be on leave, 18 November 2026"]);
    expect(leaveTileOf({ rows }, today)).toMatchObject({ today: 1, half: 1 });
  });

  it("keeps two separate absences, and two people, apart", () => {
    const rows = [row("a", "Ritu Sharma", "2026-11-17", "2026-11-17"), row("a", "Ritu Sharma", "2026-11-20", "2026-11-20"), row("b", "Amit Verma", "2026-11-18", "2026-11-18")];
    expect(leaveNewsItems({ rows }, "me", today)).toHaveLength(3);
  });
});

describe("the principal's On leave today tile", () => {
  it("counts people away today, those for half a day, and more in the next seven days", () => {
    const tile = leaveTileOf(
      {
        rows: [
          row("a", "Ritu Sharma", today, today),
          row("b", "Amit Verma", "2026-11-15", "2026-11-19"),
          row("e", "Kiran Mehta", today, today, true),
          row("c", "Neha Gupta", "2026-11-20", "2026-11-21"),
          row("c", "Neha Gupta", "2026-11-23", "2026-11-23"),
          row("a", "Ritu Sharma", "2026-11-19", "2026-11-19"),
        ],
      },
      today,
    );
    expect(tile).toEqual({ today: 3, half: 1, later: 1 });
    expect(leaveTileWords(tile)).toEqual({
      label: "On leave today",
      count: "3",
      line: "members of staff",
      detail: "1 of them for half a day · 1 more in the next 7 days",
      failed: false,
    });
  });

  it("says nobody is away today, and still counts the week", () => {
    const words = leaveTileWords(leaveTileOf({ rows: [row("c", "Neha Gupta", "2026-11-20", "2026-11-21")] }, today));
    expect(words).toMatchObject({ count: null, line: "Nobody is on leave today.", detail: "1 in the next 7 days" });
  });

  it("puts a failed read on the tile, never a count", () => {
    expect(leaveTileWords(leaveTileOf({ failed: true }, today))).toMatchObject({ count: null, failed: true });
  });
});

describe("who has the On leave today tile", () => {
  const ahead: LeaveAhead = { rows: [row("a", "Ritu Sharma", today, today)] };
  const actor = (role: string, principalOf: string[]) => {
    const calls: string[] = [];
    const supabase = { rpc: async (name: string) => (calls.push(name), { data: principalOf, error: null }) };
    return { actor: { supabase, schoolId: "s1", role } as never, calls };
  };

  it("gives Anita, the admin, the tile without asking whether she is the principal (Harsh, 13 December 2026)", async () => {
    const a = actor("admin", []);
    expect(await readLeaveTile(a.actor, ahead, today)).toEqual({ today: 1, half: 0, later: 0 });
    expect(a.calls).toEqual([]);
  });

  it("gives the principal the tile, and nothing to a teacher or an in-charge the database does not count as the principal", async () => {
    expect(await readLeaveTile(actor("principal", ["s1"]).actor, ahead, today)).toEqual({ today: 1, half: 0, later: 0 });
    expect(await readLeaveTile(actor("principal", []).actor, ahead, today)).toBeNull();
    expect(await readLeaveTile(actor("teacher", ["s1"]).actor, ahead, today)).toBeNull();
  });
});
