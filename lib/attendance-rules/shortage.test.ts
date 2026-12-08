// Tests the Board's shortage list: who is on it once the rule's day has passed, the evidence beside each child, the file to download and the item in "For your information".
import { describe, expect, it } from "vitest";
import type { AttendanceRule } from "./count";
import type { SchoolCountRow } from "./school";
import { SHORTAGE_WORDS as W, shortageCsv, shortageHref, shortageInfoItems, shortageList, type ShortageLeaveRow, type ShortageWarningRow } from "./shortage";

const rule: AttendanceRule = { id: "r10", setBy: "board", minPercent: 75, countedUntil: "2027-01-01", closeDays: 5, source: "CBSE circular" };
const count = (student_id: string, section_id: string, present: number, absent: number, approved_leave = 0, medical_leave = 0): SchoolCountRow => ({
  student_id,
  section_id,
  present,
  absent,
  approved_leave,
  medical_leave,
});
const leave = (student_id: string, starts_on: string, ends_on: string, more: Partial<ShortageLeaveRow> = {}): ShortageLeaveRow => ({
  student_id,
  starts_on,
  ends_on,
  reason: "unwell",
  note: null,
  reason_note: null,
  withdrawn_at: null,
  ...more,
});
const warning = (student_id: string, band: string, sent_at: string, more: Partial<ShortageWarningRow> = {}): ShortageWarningRow => ({
  student_id,
  band,
  sent_at,
  request_id: "req-1",
  told_another_way: null,
  sent_by_name: "Asha Verma",
  min_percent: 75,
  ...more,
});

const base = {
  rule,
  className: "Class 10",
  sessionStarts: "2026-04-01",
  today: "2027-01-02",
  counts: [
    count("aarav", "s10a", 60, 30, 5, 5), // 60 of 100: under.
    count("kabir", "s10a", 80, 20), // 80%: meets it.
    count("diya", "s10b", 70, 30), // 70%: under.
    count("meera", "s10b", 0, 0), // nothing marked.
    count("riya", "s10c", 10, 90), // in a Section the person does not read.
  ],
  sectionLabels: new Map([
    ["s10a", "10-A"],
    ["s10b", "10-B"],
  ]),
  students: new Map([
    ["aarav", { name: "Aarav Test", admissionNo: "A-101" }],
    ["kabir", { name: "Kabir Test", admissionNo: "A-102" }],
    ["diya", { name: "Diya Test", admissionNo: null }],
    ["meera", { name: "Meera Test", admissionNo: "A-104" }],
    ["riya", { name: "Riya Test", admissionNo: "A-105" }],
  ]),
  leaves: [] as ShortageLeaveRow[],
  warnings: [] as ShortageWarningRow[],
};

describe("shortageList", () => {
  it("is empty and not final until the rule's day has passed, and says the day it is made", () => {
    const list = shortageList({ ...base, today: "2027-01-01" });
    expect([list.final, list.below, list.noDays, list.readyOn, list.correctableUntil]).toEqual([false, [], [], "2027-01-02", null]);
  });

  it("lists the children under the line on the rule's day in the Sections the person reads, by Section and then name", () => {
    const list = shortageList(base);
    expect(list.final).toBe(true);
    expect(list.counted).toBe(4);
    expect(list.below.map((c) => [c.name, c.section, c.admissionNo, c.standing.percent])).toEqual([
      ["Aarav Test", "10-A", "A-101", 60],
      ["Diya Test", "10-B", null, 70],
    ]);
    // Every day away counts as away; the medical days are kept apart.
    expect([list.below[0]!.standing.marked, list.below[0]!.standing.medicalLeave, list.below[0]!.standing.approvedLeave]).toEqual([100, 5, 5]);
    expect(list.noDays).toEqual([{ studentId: "meera", name: "Meera Test", section: "10-B" }]);
  });

  it("says the register can still be corrected for the seven days it stays open, and not after", () => {
    expect(shortageList(base).correctableUntil).toBe("2027-01-07");
    expect(shortageList({ ...base, today: "2027-01-07" }).correctableUntil).toBe("2027-01-07");
    expect(shortageList({ ...base, today: "2027-01-08" }).correctableUntil).toBeNull();
  });

  it("gives each child the leaves the family told this school year up to the rule's day, none taken back, in order", () => {
    const list = shortageList({
      ...base,
      leaves: [
        leave("aarav", "2026-11-10", "2026-11-12", { reason: "family", note: "Wedding in Jaipur" }),
        leave("aarav", "2026-08-03", "2026-08-03", { reason: null, note: "Fever", reason_note: "Saw the doctor" }),
        leave("aarav", "2026-09-01", "2026-09-02", { withdrawn_at: "2026-08-30T10:00:00Z" }), // taken back
        leave("aarav", "2027-01-05", "2027-01-06"), // after the rule's day
        leave("aarav", "2026-03-20", "2026-03-25"), // last school year
        leave("kabir", "2026-10-01", "2026-10-01"), // meets the line
      ],
    });
    expect(list.below[0]!.leaves).toEqual([
      { startsOn: "2026-08-03", endsOn: "2026-08-03", reason: null, words: "Fever / Saw the doctor" },
      { startsOn: "2026-11-10", endsOn: "2026-11-12", reason: "family", words: "Wedding in Jaipur" },
    ]);
    expect(list.below[1]!.leaves).toEqual([]);
  });

  it("gives each child the warnings kept under any rule of the Class up to the rule's day, in order, on India's day", () => {
    const list = shortageList({
      ...base,
      warnings: [
        warning("aarav", "below", "2026-12-10T05:00:00Z"),
        // 11:30 PM UTC on 1 November is 2 November in India.
        warning("aarav", "close", "2026-11-01T23:30:00Z", { request_id: null, told_another_way: "Phoned the father", min_percent: 80 }),
        warning("aarav", "met", "2026-12-11T05:00:00Z"), // not a band Rahat warns about
        // 7 PM UTC on 1 January is 2 January in India: after the rule's day, so not evidence for it.
        warning("aarav", "below", "2027-01-01T19:00:00Z"),
        warning("diya", "below", "2026-12-12T05:00:00Z"),
        warning("diya", "below", "2027-01-01T18:00:00Z"), // 11:30 PM on 1 January in India: kept
      ],
    });
    expect(list.below[0]!.warnings).toEqual([
      { on: "2026-11-02", band: "close", percent: 80, byMessage: false, words: "Phoned the father", by: "Asha Verma" },
      { on: "2026-12-10", band: "below", percent: 75, byMessage: true, words: null, by: "Asha Verma" },
    ]);
    expect(list.below[1]!.warnings.map((w) => w.on)).toEqual(["2026-12-12", "2027-01-01"]);
  });
});

describe("the shortage list's words and file", () => {
  it("says how many were under the line, and when nobody was or nobody is counted", () => {
    expect(W.summary(2, 40, 75, "1 January 2027")).toBe("2 of the 40 children counted were under 75% on 1 January 2027.");
    expect(W.summary(1, 40, 75, "1 January 2027")).toBe("1 of the 40 children counted was under 75% on 1 January 2027.");
    expect(W.summary(0, 40, 75, "1 January 2027")).toBe("None of the 40 children counted was under 75% on 1 January 2027.");
    expect(W.summary(0, 0, 75, "1 January 2027")).toBe("No child is counted under it in a Section whose register you read.");
  });

  it("says only the last few days up to the rule's day can still be corrected, since each day stays open for a week", () => {
    expect(W.correctable("1 January 2027", "7 January 2027")).toBe(
      "The register for the last few days up to 1 January 2027 can still be corrected until 7 January 2027. The list follows the register as it stands.",
    );
  });

  it("says once that the leaves and warnings are those up to the rule's day (#996)", () => {
    expect(W.evidenceUpTo("1 January 2027")).toBe("Leaves and warnings up to 1 January 2027, the rule's day.");
  });

  it("puts a leave and a warning in words", () => {
    // The year always: the school year crosses two, and the file goes outside the school.
    expect(W.leave({ startsOn: "2026-11-10", endsOn: "2026-11-12", reason: "family", words: "Wedding" })).toBe("10 to 12 November 2026, Family matter: Wedding");
    expect(W.leave({ startsOn: "2026-08-03", endsOn: "2026-08-03", reason: null, words: null })).toBe("3 August 2026, No reason given");
    expect(W.leave({ startsOn: "2026-12-30", endsOn: "2027-01-01", reason: "travelling", words: null })).toBe("30 December 2026 to 1 January 2027, Travelling");
    expect(W.warning({ on: "2026-12-10", band: "below", percent: 75, byMessage: true, words: null, by: "Asha Verma" })).toBe(
      "10 December 2026, under 75%, a letter in Rahat (Asha Verma)",
    );
    expect(W.warning({ on: "2026-11-02", band: "close", percent: 80, byMessage: false, words: "Phoned the father", by: "Asha Verma" })).toBe(
      "2 November 2026, close to 80%, told another way: Phoned the father (Asha Verma)",
    );
  });

  it("makes a CSV file with one row a child, the UTF-8 mark first, CRLF line ends and the formula guard", () => {
    const list = shortageList({
      ...base,
      students: new Map([...base.students, ["diya", { name: "=Diya, Test", admissionNo: null }]]),
      leaves: [leave("aarav", "2026-11-10", "2026-11-12", { reason: "family" }), leave("aarav", "2026-08-03", "2026-08-03")],
    });
    const csv = shortageCsv(list);
    expect(csv.startsWith("﻿")).toBe(true);
    const lines = csv.slice(1).split("\r\n");
    expect(lines).toHaveLength(4);
    expect(lines[3]).toBe("");
    expect(lines[0]).toBe("Name,Admission no.,Section,In school,Days marked,Attendance,Absent,On leave,Medical leave,Leaves told,Warnings kept");
    // The leaves in one cell, in order; no warning kept leaves the last cell empty.
    expect(lines[1]).toBe('Aarav Test,A-101,10-A,60,100,60.0%,30,5,5,"3 August 2026, Unwell; 10 to 12 November 2026, Family matter",');
    // A name that would start a formula in a spreadsheet is kept as text, and a comma is quoted.
    expect(lines[2]!.startsWith("\"'=Diya, Test\",,10-B,70,100,70.0%,30,0,0,,")).toBe(true);
  });

  it("writes a child's attendance with one decimal in the file: Aarav, present on 373 of 500 marked days, reads 74.6%", () => {
    const list = shortageList({ ...base, counts: [count("aarav", "s10a", 373, 127)] });
    const lines = shortageCsv(list).slice(1).split("\r\n");
    expect(lines[1]).toBe("Aarav Test,A-101,10-A,373,500,74.6%,127,0,0,,");
  });

  it("says a child's leaves or warnings are not shown to the person, in place of none, on the list and in the file", () => {
    const list = shortageList({
      ...base,
      warnings: [warning("diya", "below", "2026-12-01T06:00:00Z")],
      // Aarav has since left the in-charge's Classes: neither is readable. Diya's warnings were read.
      hidden: { leaves: new Set(["aarav", "diya"]), warnings: new Set(["aarav"]) },
    });
    const [aarav, diya] = list.below;
    expect([aarav!.leavesHidden, aarav!.warningsHidden, diya!.leavesHidden, diya!.warningsHidden]).toEqual([true, true, true, false]);
    const lines = shortageCsv(list).slice(1).split("\r\n");
    expect(lines[1]!.endsWith(`,${W.hidden},${W.hidden}`)).toBe(true);
    expect(lines[2]!.endsWith(`,${W.hidden},"1 December 2026, under 75%, a letter in Rahat (Asha Verma)"`)).toBe(true);
    expect(W.hidden).toBe("Not shown to you. The principal or the admin sees them.");
  });

  it("names the file after the Class and the day", () => {
    expect(W.fileName("Class 10", "1 January 2027")).toBe("Shortage list, Class 10, 1 January 2027.csv");
  });
});

describe("shortageInfoItems", () => {
  const news = [
    { ruleId: "r10", classLevelId: "c10", className: "Class 10", minPercent: 75, countedUntil: "2027-01-01" },
    { ruleId: "r12", classLevelId: "c12", className: "Class 12", minPercent: 75, countedUntil: "2027-01-10" },
  ];

  it("tells the principal and the admin of each list from midnight in India on the day after the rule's day, for 30 days", () => {
    expect(shortageInfoItems("dev-school", news, "2027-01-01")).toEqual([]);
    expect(shortageInfoItems("dev-school", news, "2027-01-02")).toEqual([
      {
        // By the Class and the day: a change to the rule is a new row, and a list cleared stays cleared.
        key: "attendance-shortage:c10:2027-01-01",
        what: "Shortage list for Class 10: the children under the Board's 75% on 1 January 2027",
        detail: "Attendance rules",
        arrivedAt: "2027-01-02T00:00:00+05:30",
        href: "/dev-school/classes/attendance-rules/r10",
        action: "See the list",
      },
    ]);
    expect(shortageInfoItems("dev-school", news, "2027-01-31").map((i) => i.href)).toEqual([
      "/dev-school/classes/attendance-rules/r10",
      "/dev-school/classes/attendance-rules/r12",
    ]);
    expect(shortageInfoItems("dev-school", news, "2027-02-01").map((i) => i.key)).toEqual(["attendance-shortage:c12:2027-01-10"]);
  });

  it("leads to the rule's list", () => {
    expect(shortageHref("dev-school", "r10")).toBe("/dev-school/classes/attendance-rules/r10");
  });
});
