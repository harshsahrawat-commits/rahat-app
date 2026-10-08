import { describe, expect, it } from "vitest";
import { blocksNeeded, drawDay, drawDayReached, drawSlip, drawWhen, enoughNotice, istMoment, istParts, orderComplete, screenNumber, screenOrder, slipReference, undoSlip } from "./entry-draws";
import type { ListEntry, ListGroup } from "./entry-lists";

/**
 * The draws page's own reckoning (docs/admissions.md, step 19): which draws a
 * list needs, a draw's time in India, Delhi's two days' notice, and the order
 * built as the slips come out. The rules themselves are the database's,
 * proven in the tenant-isolation suite.
 */

const entry = (over: Partial<ListEntry> & Pick<ListEntry, "applicationId" | "outcome">): ListEntry => ({
  childName: over.applicationId,
  reference: "ADM-0000-0000",
  seatGroup: "general",
  appliedGroup: "general",
  points: 0,
  breakdown: [],
  twinSet: null,
  place: null,
  ...over,
});

describe("blocksNeeded", () => {
  const fills = (g: ListGroup) => (g === "sibling" ? "lottery" : "points");

  it("needs one draw per lottery group and one per tie, the groups in the scheme's order and the higher tie first", () => {
    const entries = [
      entry({ applicationId: "Ana", outcome: "draw", points: 50 }),
      entry({ applicationId: "Bina", outcome: "draw", points: 70 }),
      entry({ applicationId: "Chen", outcome: "draw", points: 70 }),
      entry({ applicationId: "Dev", outcome: "draw", points: 50 }),
      entry({ applicationId: "Eli", outcome: "draw", seatGroup: "sibling", points: 40 }),
      entry({ applicationId: "Farah", outcome: "draw", seatGroup: "sibling", points: 90 }),
      entry({ applicationId: "Gita", outcome: "offered", points: 90 }),
      entry({ applicationId: "Hari", outcome: "waiting", points: 30 }),
    ];
    expect(blocksNeeded(entries, fills)).toEqual([
      { seatGroup: "sibling", kind: "lottery", points: null },
      { seatGroup: "general", kind: "tie", points: 70 },
      { seatGroup: "general", kind: "tie", points: 50 },
    ]);
  });

  it("puts twins in the tie at the higher twin's points", () => {
    const entries = [
      entry({ applicationId: "Tara", outcome: "draw", points: 70, twinSet: "t" }),
      entry({ applicationId: "Tarun", outcome: "draw", points: 65, twinSet: "t" }),
      entry({ applicationId: "Bina", outcome: "draw", points: 70 }),
    ];
    expect(blocksNeeded(entries, fills)).toEqual([{ seatGroup: "general", kind: "tie", points: 70 }]);
  });

  it("needs nothing when no child is in a draw", () => {
    expect(blocksNeeded([entry({ applicationId: "Gita", outcome: "offered" })], fills)).toEqual([]);
  });
});

describe("a draw's time, in India", () => {
  it("reads a date and time in India as one moment, and refuses anything else", () => {
    expect(istMoment("2027-01-21", "10:00")).toBe("2027-01-21T04:30:00.000Z");
    expect(istMoment("2027-1-21", "10:00")).toBeNull();
    expect(istMoment("2027-01-21", "10")).toBeNull();
    expect(istMoment("", "")).toBeNull();
  });

  it("gives back the date and time in India, past midnight there too", () => {
    expect(istParts("2027-01-21T04:30:00.000Z")).toEqual({ date: "2027-01-21", time: "10:00" });
    expect(istParts("2027-01-20T20:00:00.000Z")).toEqual({ date: "2027-01-21", time: "01:30" });
  });

  it("writes the day and the time as people say them", () => {
    expect(drawDay("2027-01-21T04:30:00.000Z")).toBe("Thursday, 21 January 2027");
    expect(drawWhen("2027-01-21T04:30:00.000Z")).toBe("Thursday, 21 January 2027, 10:00 am");
    expect(drawWhen("2027-01-21T09:00:00.000Z")).toBe("Thursday, 21 January 2027, 2:30 pm");
  });
});

describe("Delhi's two days' notice, and when a draw can be recorded", () => {
  const draw = "2027-01-23T04:30:00.000Z"; // Saturday 23 January, 10:00 am in India

  it("counts days in India: the 21st is two days before, the 22nd is not, even just after midnight", () => {
    expect(enoughNotice(draw, new Date("2027-01-21T17:30:00.000Z"))).toBe(true); // 21 Jan, 11:00 pm
    expect(enoughNotice(draw, new Date("2027-01-21T19:00:00.000Z"))).toBe(false); // 22 Jan, 12:30 am
  });

  it("lets a draw be recorded from its day in India, not before", () => {
    expect(drawDayReached(draw, new Date("2027-01-22T18:40:00.000Z"))).toBe(true); // 23 Jan, 12:10 am
    expect(drawDayReached(draw, new Date("2027-01-22T18:20:00.000Z"))).toBe(false); // 22 Jan, 11:50 pm
    expect(drawDayReached(draw, new Date("2027-02-01T00:00:00.000Z"))).toBe(true);
  });
});

describe("the order, as the slips come out", () => {
  const slips = [
    { key: "a", names: ["Ana"], references: ["ADM-1"] },
    { key: "t", names: ["Tara", "Tarun"], references: ["ADM-2", "ADM-3"] },
    { key: "c", names: ["Chen"], references: ["ADM-4"] },
  ];

  it("adds each slip once, takes back the last, and is complete when every slip is drawn", () => {
    let order = drawSlip([], "t");
    order = drawSlip(order, "a");
    expect(drawSlip(order, "t")).toEqual(["t", "a"]);
    expect(orderComplete(order, slips)).toBe(false);
    order = drawSlip(order, "c");
    expect(order).toEqual(["t", "a", "c"]);
    expect(orderComplete(order, slips)).toBe(true);
    expect(undoSlip(order)).toEqual(["t", "a"]);
    expect(undoSlip([])).toEqual([]);
    expect(orderComplete(["t", "a", "x"], slips)).toBe(false);
  });
});

describe("the order a draw held on screen gives (step 20)", () => {
  const refs = ["ADM-7F3A-91C2", "ADM-0001-0001", "ADM-B2EA-D5DB", "ADM-9921-EFAF", "ADM-1A5D-AB94"];

  it("is SHA-256 of \"<number>:<reference>\", smallest first, the same as the database gives", async () => {
    // Postgres: order by encode(sha256(convert_to('470291:' || r, 'UTF8')), 'hex') collate "C" gives this order too.
    expect(await screenOrder("470291", refs)).toEqual(["ADM-1A5D-AB94", "ADM-B2EA-D5DB", "ADM-0001-0001", "ADM-7F3A-91C2", "ADM-9921-EFAF"]);
  });

  it("is the same every time for the same number, whatever order the slips start in, and another for another number", async () => {
    const once = await screenOrder("470291", refs);
    expect(await screenOrder("470291", [...refs].reverse())).toEqual(once);
    expect(await screenOrder("470292", refs)).not.toEqual(once);
  });

  it("takes six to twelve digits, spaces and dashes left out", () => {
    expect(screenNumber("4 7 0-2 9 1")).toBe("470291");
    expect(screenNumber("12345")).toBeNull();
    expect(screenNumber("1234567890123")).toBeNull();
    expect(screenNumber("47029a")).toBeNull();
  });

  it("knows twins by the smaller reference, character by character", () => {
    expect(slipReference(["ADM-B2EA-D5DB", "ADM-1A5D-AB94"])).toBe("ADM-1A5D-AB94");
    expect(slipReference(["ADM-0001-0001"])).toBe("ADM-0001-0001");
  });
});

