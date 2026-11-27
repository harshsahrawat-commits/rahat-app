import { describe, expect, it } from "vitest";
import { addDays } from "@/lib/calendar/days";
import { dueClosedNote, type ClosedDay } from "./due-closed";

const words = (day: string, why: string, next: string | null) => `${day} | ${why} | ${next}`;
const closed: ClosedDay[] = [
  { day: "2026-11-27", why: "Diwali break" },
  { day: "2026-11-28", why: "Diwali break" },
  { day: "2026-11-29", why: "Sunday" },
];

describe("a notice's deadline on a closed day", () => {
  it("says nothing for an open day, or no deadline", () => {
    expect(dueClosedNote("2026-11-26", closed, words)).toBeNull();
    expect(dueClosedNote("2026-12-05", closed, words)).toBeNull();
  });

  it("names the closed day, why, and the next open day after the whole run of closed days", () => {
    expect(dueClosedNote("2026-11-27", closed, words)).toBe("Friday, 27 November 2026 | Diwali break | Monday, 30 November 2026");
  });

  it("still names the day when no open day is found within the look-ahead", () => {
    const long: ClosedDay[] = [];
    for (let d = "2026-12-01", i = 0; i < 80; d = addDays(d, 1), i += 1) long.push({ day: d, why: "x" });
    expect(dueClosedNote("2026-12-01", long, words)).toBe("Tuesday, 1 December 2026 | x | null");
  });
});
