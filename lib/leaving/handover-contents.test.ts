/**
 * What a class part of Mrs Gupta's handover holds, in words (L16c; checks 2
 * and 4 of the plan Harsh approved on 3 December 2026, and audit phase 4 F1
 * of 8 December). Her last day is Thursday 31 December 2026; Mr Verma takes
 * Hindi in 6-A from Friday 1 January 2027.
 */

import { describe, expect, it } from "vitest";
import {
  attendanceItem,
  childNoticeOpenUntil,
  bookListItem,
  childRemarksItem,
  childrenItem,
  documentsItem,
  healthItem,
  jobsItem,
  leaveItem,
  noticeIsOpen,
  openItem,
  opensTest,
  periodsItem,
  remarksItem,
  requestsItem,
  sectionTestsItem,
  testItems,
  warningsItem,
  type HeldTest,
} from "./handover-contents";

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
    expect(item.lines.map((l) => l.text)).toEqual(["Monday, Period 4 (10:20 am to 11:00 am)", "Wednesday, Period 2 (8:40 am to 9:20 am)"]);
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

  // The school has someone else enter Meera Nair's marks (#1672): she isn't in the count, and the line says so.
  it("says beside a test's marks how many children they don't count, because Mr Verma doesn't enter their marks", () => {
    const line = (c: HeldTest["counts"], over: Partial<HeldTest> = {}) =>
      testItems("dps", [{ id: "t3", name: "Unit Test 2", conductedOn: "2026-12-18", publishedAt: null, sharedAt: null, counts: c, ...over }], TODAY)[0]!.lines[0]!.text;
    const held = "Unit Test 2, held Friday, 18 December 2026: ";
    expect(line({ ...counts(1, 0, 1), elsewhere: 1 })).toBe(`${held}marks entered for 1 of 1; 1 child isn't counted, because you don't enter their marks`);
    expect(line({ ...counts(20, 2, 30), elsewhere: 4 })).toBe(`${held}marks entered for 22 of 30; 4 children aren't counted, because you don't enter their marks`);
    expect(line({ ...counts(0, 0, 0), elsewhere: 34 })).toBe(`${held}you enter none of its marks`);
    expect(line({ ...counts(1, 0, 1), elsewhere: 1 }, { publishedAt: "2026-12-22T10:00:00Z" })).toBe(`${held}published`);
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
    expect(childRemarksItem("/dps/remarks/sections/b", ["s1", "s2"], null).lines).toEqual([{ text: "Remarks not yet shared are seen only by the Class teacher." }]);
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

  it("keeps a child's notice that asks for a reply open while the family may reply: seven days after sending, or its deadline if later", () => {
    // Sent on Friday 25 December with no deadline: replies close on Friday 1 January.
    expect(childNoticeOpenUntil({ asksReply: true, sentAt: "2026-12-25T05:00:00Z", dueOn: null })).toBe("2027-01-01");
    expect(childNoticeOpenUntil({ asksReply: true, sentAt: "2026-12-25T05:00:00Z", dueOn: "2026-12-26" })).toBe("2027-01-01");
    expect(childNoticeOpenUntil({ asksReply: true, sentAt: "2026-12-25T05:00:00Z", dueOn: "2027-01-08" })).toBe("2027-01-08");
    expect(childNoticeOpenUntil({ asksReply: false, sentAt: "2026-12-25T05:00:00Z", dueOn: null })).toBeNull();
  });

  it("says a notice due today is still open, one due yesterday is not, and one with no deadline leaves nothing waiting", () => {
    expect(noticeIsOpen({ id: "n", title: "", dueOn: TODAY, withdrawnAt: null }, TODAY)).toBe(true);
    expect(noticeIsOpen({ id: "n", title: "", dueOn: "2026-12-31", withdrawnAt: null }, TODAY)).toBe(false);
    expect(noticeIsOpen({ id: "n", title: "", dueOn: null, withdrawnAt: null }, TODAY)).toBe(false);
  });

  it("says a child's notice its sender closed past its deadline is no longer open, though its replies would have stayed open until next Friday (should-have a46)", () => {
    const trip = { id: "n", title: "Trip consent", dueOn: "2026-12-31", withdrawnAt: null, openUntil: "2027-01-08" };
    expect(noticeIsOpen(trip, TODAY)).toBe(true);
    expect(noticeIsOpen({ ...trip, closedAt: "2027-01-01T05:00:00Z" }, TODAY)).toBe(false);
  });

  it("keeps a child's notice open until its replies close while naming its own deadline, and words one with no deadline by the day replies close", () => {
    const item = openItem(
      "dps",
      [
        // Deadline yesterday, replies open until next Friday: still open, still "due" its own deadline.
        { id: "n1", title: "Trip consent", dueOn: "2026-12-31", withdrawnAt: null, openUntil: "2027-01-08" },
        { id: "n2", title: "Uniform size", dueOn: null, withdrawnAt: null, openUntil: "2027-01-06" },
        { id: "n3", title: "Replies closed", dueOn: null, withdrawnAt: null, openUntil: "2026-12-31" },
      ],
      [],
      TODAY,
    );
    expect(item.lines.map((l) => l.text)).toEqual(["Notice: Trip consent, due Thursday, 31 December 2026", "Notice: Uniform size, replies until Wednesday, 6 January 2027"]);
  });

  it("tells the admin, who reads only messages sent to her or to a department, who sees those sent to a teacher", () => {
    const item = openItem("dps", [], [], TODAY, undefined, false);
    expect(item.lines).toEqual([{ text: "Messages sent to a teacher are seen only by that teacher." }]);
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

describe("what Ms Kapoor finds in the part for Class teacher of 6-B from Monday 11 January", () => {
  const TODAY_K = "2027-01-11";
  const KIDS = [
    { studentId: "s1", name: "Aarav Sharma", rollNo: "1" },
    { studentId: "s2", name: "Diya Nair", rollNo: "2" },
    { studentId: "s3", name: "Rohan Gupta", rollNo: "3" },
  ];

  it("lists the children of 6-B with their roll numbers, each opening the child's page", () => {
    expect(childrenItem("dps", KIDS).lines).toEqual([
      { text: "1. Aarav Sharma", href: "/dps/students/s1" },
      { text: "2. Diya Nair", href: "/dps/students/s2" },
      { text: "3. Rohan Gupta", href: "/dps/students/s3" },
    ]);
  });

  it("lists only the children with a health note to know, in roll order", () => {
    const item = healthItem(KIDS, [
      { studentId: "s3", allergies: null, conditions: "Asthma", notes: "Inhaler in the bag" },
      { studentId: "s1", allergies: "Peanuts", conditions: null, notes: null },
      { studentId: "s2", allergies: " ", conditions: null, notes: null },
    ]);
    expect(item.lines.map((l) => l.text)).toEqual(["Aarav Sharma: allergies: Peanuts", "Rohan Gupta: conditions: Asthma; Inhaler in the bag"]);
  });

  it("gives the Section's attendance this term and the children below a line of the Class's rules this school year, lowest first", () => {
    const item = attendanceItem({
      term: "Term 2",
      days: 60,
      percent: 91.46,
      below: [
        { name: "Diya Nair", percent: 74.9, min: 75 },
        { name: "Rohan Gupta", percent: 70, min: 75 },
      ],
    });
    // One decimal cut down, never rounded up (Harsh, 5 and 8 December 2026, #1237): 91.46 shows as 91.4%.
    expect(item.lines.map((l) => l.text)).toEqual([
      "91.4% present in Term 2, over 60 days marked",
      "Rohan Gupta: 70.0% this school year, below 75%",
      "Diya Nair: 74.9% this school year, below 75%",
    ]);
  });

  it("still names Rohan, below the rule this school year, before Term 2's register is taken, and where the school set no terms", () => {
    const below = [{ name: "Rohan Gupta", percent: 68, min: 75 }];
    expect(attendanceItem({ term: "Term 2", days: 0, percent: null, below }).lines.map((l) => l.text)).toEqual([
      "The register has not been taken this term yet.",
      "Rohan Gupta: 68.0% this school year, below 75%",
    ]);
    expect(attendanceItem({ term: null, days: 0, percent: null, below }).lines.map((l) => l.text)).toEqual(["Rohan Gupta: 68.0% this school year, below 75%"]);
  });

  it("says when the register has not been taken this term", () => {
    expect(attendanceItem({ term: "Term 2", days: 0, percent: null, below: [] }).lines).toEqual([{ text: "The register has not been taken this term yet." }]);
  });

  it("lists this session's attendance warnings, the latest first", () => {
    const item = warningsItem(KIDS, [
      { studentId: "s3", sentAt: "2026-11-02T06:00:00Z", presentDays: 120, markedDays: 170 },
      { studentId: "s2", sentAt: "2026-12-07T06:00:00Z", presentDays: 140, markedDays: 190 },
      { studentId: "elsewhere", sentAt: "2026-12-08T06:00:00Z", presentDays: 1, markedDays: 2 },
    ]);
    expect(item.lines.map((l) => l.text)).toEqual([
      "Diya Nair: warned on Monday, 7 December 2026 (present 140 of 190 days)",
      "Rohan Gupta: warned on Monday, 2 November 2026 (present 120 of 170 days)",
    ]);
  });

  it("dates a warning sent at 00:30 India time on Friday 4 December as the 4th, not the day before", () => {
    const item = warningsItem(KIDS, [{ studentId: "s2", sentAt: "2026-12-03T19:00:00Z", presentDays: 140, markedDays: 190 }]);
    expect(item.lines[0].text).toBe("Diya Nair: warned on Friday, 4 December 2026 (present 140 of 190 days)");
  });

  it("lists leave told ahead that has not ended, and leaves out leave taken back or over", () => {
    const item = leaveItem(
      KIDS,
      [
        { studentId: "s1", startsOn: "2027-01-18", endsOn: "2027-01-22", withdrawnAt: null },
        { studentId: "s2", startsOn: "2027-01-12", endsOn: "2027-01-12", withdrawnAt: null },
        { studentId: "s3", startsOn: "2027-01-13", endsOn: "2027-01-14", withdrawnAt: "2027-01-05T10:00:00Z" },
        { studentId: "s3", startsOn: "2027-01-04", endsOn: "2027-01-08", withdrawnAt: null },
      ],
      TODAY_K,
    );
    expect(item.lines.map((l) => l.text)).toEqual(["Diya Nair: Tuesday, 12 January 2027", "Aarav Sharma: 18 January to 22 January 2027"]);
  });

  it("lists documents asked for and not issued, and documents sent for signing and not signed", () => {
    const item = documentsItem(KIDS, [
      { kind: "signing", title: "Transfer certificate", studentId: "s2", on: "2027-01-08T05:00:00Z" },
      { kind: "asked", title: "Bonafide certificate", studentId: "s1", on: "2027-01-05T05:00:00Z" },
    ]);
    expect(item.lines.map((l) => l.text)).toEqual([
      "Bonafide certificate for Aarav Sharma, asked on Tuesday, 5 January 2027: waiting to be issued",
      "Transfer certificate for Diya Nair, sent on Friday, 8 January 2027: waiting to be signed",
    ]);
  });

  it("gives each class of the Section its line of counts, never a test's name, one held test in the singular", () => {
    const item = sectionTestsItem([
      { label: "Hindi, 6-B", held: 3, published: 2, toCome: 2 },
      { label: "Sanskrit, 6-B", held: 1, published: 0, toCome: 0 },
    ]);
    expect(item.lines).toEqual([{ text: "Hindi, 6-B: 3 tests held, 2 published; 2 to come" }, { text: "Sanskrit, 6-B: 1 test held, 0 published; 0 to come" }]);
  });

  it("counts the children with no remark as a whole yet for the next parents' meeting", () => {
    expect(childRemarksItem("/dps/remarks/sections/b", ["s1", "s2", "s3"], new Set(["s2"])).lines[0].text).toBe(
      "2 of 3 children have no remark as a whole yet for the next parents' meeting.",
    );
  });
});

describe("what Mr Bose finds in the Finance parts from Friday 1 January", () => {
  it("lists Finance's open requests, the longest waiting first", () => {
    const item = requestsItem("dps", [
      { id: "r2", title: "Salary not received", askerName: "Ravi Rao", sentOn: "2026-12-30" },
      { id: "r1", title: "Form 16", askerName: "Anita Sharma", sentOn: "2026-12-21" },
    ]);
    expect(item.lines).toEqual([
      { text: "Form 16, from Anita Sharma, sent Monday, 21 December 2026", href: "/dps/messages/r1" },
      { text: "Salary not received, from Ravi Rao, sent Wednesday, 30 December 2026", href: "/dps/messages/r2" },
    ]);
  });

  it("names the Payslips job and what it does, after what Finance is for", () => {
    const item = jobsItem({ name: "Finance", purpose: "Salaries and fees" }, [
      { name: "Payslips", builtInKey: "payslips" },
      { name: "Fee receipts", builtInKey: null },
    ]);
    expect(item.lines.map((l) => l.text)).toEqual([
      "Finance is for: Salaries and fees",
      "Fee receipts: messages sent to this job come to whoever holds it.",
      "Payslips: questions from staff about their salary come to whoever holds this job.",
    ]);
  });
});
