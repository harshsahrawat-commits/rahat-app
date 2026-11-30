import { describe, expect, it } from "vitest";
import type { WaitingItem } from "@/lib/waiting/items";
import { circularsTile, circularsTileWords } from "./tile";
import type { BoardCircular, CircularReading } from "./read";

// Mrs Mehta is the principal of a CBSE school; today is Monday 30 November 2026.
const TODAY = "2026-11-30";
const reading = (o: Partial<CircularReading> = {}): CircularReading => ({
  summary: "CBSE changes the practical exam dates.\nSchools upload marks by 15 December.",
  action: "info",
  actBy: null,
  stages: [],
  everyClass: false,
  aboutAssessment: false,
  readAt: "2026-11-29T00:40:00Z",
  ...o,
});
const circular = (id: string, o: Partial<BoardCircular> = {}): BoardCircular => ({
  id,
  board: "cbse",
  title: `Circular ${id}`,
  publishedOn: "2026-11-28",
  foundAt: "2026-11-29T00:10:00Z",
  hasCopy: true,
  reading: reading(),
  ...o,
});
// "Waiting for you" as the home page reads it, after the person's Done: the circulars' own items carry the key "circular:<id>:act-by".
const toAct = (id: string, dueOn: string): WaitingItem =>
  ({ key: `circular:${id}:act-by`, what: `CBSE: ${id}`, detail: null, dueOn, arrivedOn: TODAY, arrived: null, urgent: false, href: `/dev-school/circulars#circular-${id}` }) as WaitingItem;
const other: WaitingItem = { key: "register:4-a", what: "Your class: 4-A", detail: null, dueOn: TODAY, arrivedOn: TODAY, arrived: null, urgent: false, href: "/dev-school/sections/x/attendance" } as WaitingItem;

describe("the principal's CBSE circulars tile on the home page", () => {
  it("says 2 new circulars this week, 1 needs action by 15 Dec 2026, when Rahat read two this week and one asks the school to act by 15 December", () => {
    const circulars = [
      circular("exam", { reading: reading({ action: "by_date", actBy: "2026-12-15", readAt: "2026-11-29T00:40:00Z" }) }),
      circular("sports", { foundAt: "2026-11-26T00:10:00Z", reading: reading({ readAt: "2026-11-26T00:40:00Z" }) }),
    ];
    const words = circularsTileWords(circularsTile(circulars, [other, toAct("exam", "2026-12-15")], [], TODAY, null));
    expect(words).toMatchObject({ label: "CBSE circulars", count: "2", line: "new circulars this week", detail: "1 needs action by 15 Dec 2026", failed: false });
  });

  it("does not count a circular Rahat first read on 20 November as new in the week of 24 to 30 November", () => {
    const circulars = [
      circular("old", { foundAt: "2026-11-20T00:10:00Z", reading: reading({ readAt: "2026-11-20T00:40:00Z" }) }),
      circular("fresh", { foundAt: "2026-11-24T00:10:00Z", reading: reading({ readAt: "2026-11-24T00:40:00Z" }) }),
    ];
    const words = circularsTileWords(circularsTile(circulars, [], [], TODAY, null));
    expect(words).toMatchObject({ count: "1", line: "new circular this week" });
  });

  it("no longer counts a circular as needing action once Mrs Mehta marks it Done in Waiting for you", () => {
    const circulars = [circular("exam", { reading: reading({ action: "by_date", actBy: "2026-12-15" }) })];
    // Done takes the item out of Waiting for you, so it is not among the items.
    const words = circularsTileWords(circularsTile(circulars, [other], [], TODAY, null));
    expect(words.detail).toBe("Nothing to act on");
  });

  it("counts two circulars to act on by 10 and 15 December as 2 need action, the first by 10 Dec 2026", () => {
    const circulars = [
      circular("a", { reading: reading({ action: "by_date", actBy: "2026-12-15" }) }),
      circular("b", { reading: reading({ action: "by_date", actBy: "2026-12-10" }) }),
    ];
    const words = circularsTileWords(circularsTile(circulars, [toAct("a", "2026-12-15"), toAct("b", "2026-12-10")], [], TODAY, null));
    expect(words.detail).toBe("2 need action, the first by 10 Dec 2026");
  });

  it("counts a circular that asks the school to act with no last date as 1 needs action, no last date given", () => {
    const circulars = [circular("fit", { reading: reading({ action: "no_date" }) })];
    const words = circularsTileWords(circularsTile(circulars, [], [{ key: "circular:fit" }], TODAY, null));
    expect(words.detail).toBe("1 needs action, no last date given");
  });

  it("counts one to act on by 15 December and one with no last date as 2 need action, the first by 15 Dec 2026", () => {
    const circulars = [
      circular("exam", { reading: reading({ action: "by_date", actBy: "2026-12-15" }) }),
      circular("fit", { reading: reading({ action: "no_date" }) }),
      circular("info", { reading: reading({ action: "info" }) }),
    ];
    const words = circularsTileWords(circularsTile(circulars, [toAct("exam", "2026-12-15")], [{ key: "circular:fit" }, { key: "circular:info" }], TODAY, null));
    expect(words.detail).toBe("2 need action, the first by 15 Dec 2026");
  });

  it("does not count a circular Rahat is still reading, so it arrives on the tile once with its lines", () => {
    const circulars = [circular("new", { foundAt: "2026-11-30T00:10:00Z", reading: null })];
    const words = circularsTileWords(circularsTile(circulars, [], [], TODAY, null));
    expect(words).toMatchObject({ count: null, line: "No new circulars this week" });
  });

  it("counts a circular CBSE gave no PDF for from the day Rahat found it", () => {
    const circulars = [circular("titled", { foundAt: "2026-11-27T00:10:00Z", hasCopy: false, reading: null })];
    expect(circularsTileWords(circularsTile(circulars, [], [], TODAY, null)).count).toBe("1");
  });

  it("says No new circulars this week and Nothing to act on in a quiet week", () => {
    const words = circularsTileWords(circularsTile([], [], [], TODAY, null));
    expect(words).toMatchObject({ count: null, line: "No new circulars this week", detail: "Nothing to act on", note: null, failed: false });
  });

  it("says Rahat couldn't check CBSE's site today when this morning's check failed, so a quiet tile is not read as a quiet week", () => {
    const words = circularsTileWords(circularsTile([], [], [], TODAY, { checkedAt: "2026-11-30T00:10:00Z", failed: true }));
    expect(words.note).toBe("Rahat couldn't check CBSE's site today.");
    // Yesterday's failed check says nothing today.
    expect(circularsTileWords(circularsTile([], [], [], TODAY, { checkedAt: "2026-11-29T00:10:00Z", failed: true })).note).toBeNull();
  });

  it("tags the tile as Rahat's own reading with a one-line reason", () => {
    const words = circularsTileWords(circularsTile([], [], [], TODAY, null));
    expect(words.fromRahat).toBe("From Rahat");
    expect(words.why).toBe("Rahat reads CBSE's site each morning and says which circulars ask your school to act.");
  });

  it("says the circulars couldn't be read, with no number, when the read fails", () => {
    expect(circularsTileWords({ failed: true })).toMatchObject({ count: null, line: "Couldn't read the CBSE circulars. Reload the page to try again.", detail: null, failed: true });
  });
});
