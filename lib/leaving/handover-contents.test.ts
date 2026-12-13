/**
 * What a class part of Mrs Gupta's handover holds, in words (L16c; checks 2
 * and 4 of the plan Harsh approved on 3 December 2026, and audit phase 4 F1
 * of 8 December). Her last day is Thursday 31 December 2026; Mr Verma takes
 * Hindi in 6-A from Friday 1 January 2027.
 */

import { describe, expect, it } from "vitest";
import { bookListItem, noticeIsOpen, openItem, periodsItem, opensTest, remarksItem, testItems, type HeldTest } from "./handover-contents";

const TODAY = "2027-01-01";
const counts = (marked: number, absent: number, total: number) => ({ marked, absent, missing: total - marked - absent, total });

const TESTS: HeldTest[] = [
  { id: "t1", name: "Unit Test 1", conductedOn: "2026-07-20", publishedAt: "2026-07-30T10:00:00Z", sharedAt: "2026-08-01T10:00:00Z", counts: counts(33, 1, 34) },
  { id: "t2", name: "Half-yearly", conductedOn: "2026-09-25", publishedAt: "2026-10-05T10:00:00Z", sharedAt: null, counts: counts(34, 0, 34) },
  { id: "t3", name: "Unit Test 2", conductedOn: "2026-12-18", publishedAt: null, sharedAt: null, counts: counts(20, 2, 34) },
  { id: "t4", name: "Unit Test 3", conductedOn: "2027-01-22", publishedAt: null, sharedAt: null, counts: counts(0, 0, 34) },
  { id: "t5", name: "Recitation", conductedOn: null, publishedAt: null, sharedAt: null, counts: counts(0, 0, 34) },
];

describe("what Mr Verma finds in the part for Hindi in 6-A on Friday 1 January", () => {
  it("lists the class's periods Monday first, each period once, with its times", () => {
    const item = periodsItem([
      { weekday: 3, periodName: "Period 2", startsAt: "08:40:00", endsAt: "09:20:00" },
      { weekday: 1, periodName: "Period 4", startsAt: "10:20:00", endsAt: "11:00:00" },
      { weekday: 1, periodName: "Period 4", startsAt: "10:20:00", endsAt: "11:00:00" },
    ]);
    expect(item.lines.map((l) => l.text)).toEqual(["Monday, Period 4 (10:20 to 11:00)", "Wednesday, Period 2 (08:40 to 09:20)"]);
  });

  it("lists the tests held this session newest first, each with how far its marks have got", () => {
    const [held] = testItems("dps", TESTS, TODAY);
    expect(held.lines.map((l) => l.text)).toEqual([
      "Unit Test 2, held Friday, 18 December 2026: marks entered for 22 of 34",
      "Half-yearly, held Friday, 25 September 2026: published",
      "Unit Test 1, held Monday, 20 July 2026: published and shared with families",
    ]);
    expect(held.lines[0].href).toBe("/dps/marks/tests/t3");
  });

  it("lists the tests still to come soonest first, a test with no day yet last", () => {
    const [, coming] = testItems("dps", TESTS, TODAY);
    expect(coming.lines.map((l) => l.text)).toEqual(["Unit Test 3 on Friday, 22 January 2027", "Recitation, day not set yet"]);
  });

  it("counts the children with no remark from the person looking yet for the next parents' meeting", () => {
    const item = remarksItem("/dps/remarks/groups/g", ["a", "b", "c", "c"], new Set(["a"]));
    expect(item.lines).toEqual([{ text: "2 of 3 children have no remark from you yet for the next parents' meeting.", href: "/dps/remarks/groups/g" }]);
  });

  it("tells the admin, who cannot read remarks not yet shared, that only their writer sees them, instead of counting every child as missing one", () => {
    expect(remarksItem("/dps/remarks/groups/g", ["a", "b"], null).lines).toEqual([{ text: "Remarks not yet shared are seen only by the teacher who writes them." }]);
  });

  it("shows the Class's book list with a link to each page", () => {
    const item = bookListItem([{ className: "Class 6", uploadedAt: "2026-04-01T09:00:00Z", pages: [{ n: 2, url: "https://x/2" }, { n: 1, url: "https://x/1" }] }]);
    expect(item.lines).toEqual([
      { text: "Class 6's book list, 2 pages, from Wednesday, 1 April 2026" },
      { text: "Page 1", href: "https://x/1" },
      { text: "Page 2", href: "https://x/2" },
    ]);
  });

  it("lists the notices whose deadline has not passed, soonest first, and the messages still open, and nothing closed", () => {
    const item = openItem(
      "dps",
      [
        { id: "n1", title: "Bring the picnic form", dueOn: "2027-01-08", withdrawnAt: null },
        { id: "n2", title: "Old trip", dueOn: "2026-12-20", withdrawnAt: null },
        { id: "n3", title: "Cancelled fair", dueOn: "2027-01-10", withdrawnAt: "2026-12-30T10:00:00Z" },
        { id: "n4", title: "Sports day kit", dueOn: "2027-01-05", withdrawnAt: null },
        { id: "n1", title: "Bring the picnic form", dueOn: "2027-01-08", withdrawnAt: null },
      ],
      [
        { id: "m1", title: "Hindi homework", askerName: "Anita Sharma", state: "open", lastMessageAt: "2026-12-30T10:00:00Z" },
        { id: "m2", title: "Answered", askerName: "Ravi Rao", state: "done", lastMessageAt: "2026-12-31T10:00:00Z" },
      ],
      TODAY,
    );
    expect(item.lines).toEqual([
      { text: "Notice: Sports day kit, due Tuesday, 5 January 2027", href: "/dps/notices/n4" },
      { text: "Notice: Bring the picnic form, due Friday, 8 January 2027", href: "/dps/notices/n1" },
      { text: "Message: Hindi homework, from Anita Sharma", href: "/dps/messages/m1" },
    ]);
  });

  it("says a notice due today is still open, one due yesterday is not, and one with no deadline leaves nothing waiting", () => {
    expect(noticeIsOpen({ id: "n", title: "", dueOn: TODAY, withdrawnAt: null }, TODAY)).toBe(true);
    expect(noticeIsOpen({ id: "n", title: "", dueOn: "2026-12-31", withdrawnAt: null }, TODAY)).toBe(false);
    expect(noticeIsOpen({ id: "n", title: "", dueOn: null, withdrawnAt: null }, TODAY)).toBe(false);
  });
});

describe("what the admin finds in a class part (every test, Harsh, 13 December 2026)", () => {
  it("names every test to the admin, unpublished and planned too, and links only the published ones, whose page opens to the admin", () => {
    const [held, coming] = testItems("dps", TESTS, TODAY, (t) => opensTest(t, true, false));
    expect(held.lines.map((l) => [l.text, l.href ?? null])).toEqual([
      ["Unit Test 2, held Friday, 18 December 2026: marks entered for 22 of 34", null],
      ["Half-yearly, held Friday, 25 September 2026: published", "/dps/marks/tests/t2"],
      ["Unit Test 1, held Monday, 20 July 2026: published and shared with families", "/dps/marks/tests/t1"],
    ]);
    expect(coming.lines.map((l) => [l.text, l.href ?? null])).toEqual([
      ["Unit Test 3 on Friday, 22 January 2027", null],
      ["Recitation, day not set yet", null],
    ]);
  });

  it("links every test for an admin who keeps the class's marks, and for every teacher", () => {
    const unpublished = { publishedAt: null };
    expect(opensTest(unpublished, true, true)).toBe(true);
    expect(opensTest(unpublished, false, false)).toBe(true);
    expect(opensTest(unpublished, true, false)).toBe(false);
  });
});

