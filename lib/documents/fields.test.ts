import { describe, expect, it } from "vitest";
import { asksAboutDues, fieldChip, layoutNeeds } from "./fields";

/** What a page needs before Rahat can fill it in: a child, a term, or only the school's own records. */

describe("what a page needs to be filled in", () => {
  const page = (...keys: string[]) => ({ type: "doc", content: [{ type: "paragraph", content: keys.map((k) => fieldChip(k)) }] });

  it("needs nothing for a page of the school's own records, such as a circular", () => {
    expect(layoutNeeds(page("card.school", "card.today", "card.number", "card.principal", "card.session"))).toEqual({ child: false, term: false });
    expect(layoutNeeds({ type: "doc", content: [] })).toEqual({ child: false, term: false });
  });

  it("needs a child, and no term, for a certificate", () => {
    expect(layoutNeeds(page("card.today", "child.name", "child.father", "child.class", "child.date_of_birth"))).toEqual({ child: true, term: false });
  });

  it("needs a child and a term for anything about a term", () => {
    for (const key of ["attendance.present", "subjects.marks", "assessments.name", "areas.level", "words.class_teacher", "card.period", "card.report", "card.class_teacher"]) {
      expect(layoutNeeds(page("card.school", key)), key).toEqual({ child: true, term: true });
    }
  });

  it("ignores a record Rahat doesn't know", () => {
    expect(layoutNeeds({ type: "doc", content: [{ type: "paragraph", content: [{ type: "field", attrs: { key: "child.house", label: "House" } }] }] })).toEqual({ child: false, term: false });
  });
});

/**
 * A transfer certificate that asks about school dues gets a note beside Make
 * certificate: never write what the family still owes on it (the Madras High
 * Court, W.A. 3075 of 2021, 19 July 2024; audit F-021, item d55).
 */
describe("a certificate that asks about school dues is noticed", () => {
  const rows = (...words: string[]) => ({
    type: "doc",
    content: [{ type: "table", content: words.map((w) => ({ type: "tableRow", content: [{ type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: w }] }] }] })) }],
  });

  it("the CBSE-shaped transfer certificate's \"Month up to which the pupil has paid school dues\" is a dues row", () => {
    expect(asksAboutDues(rows("Name of the pupil", "Month up to which the pupil has paid school dues", "General conduct"))).toBe(true);
  });

  it("other ways schools ask it count too: arrears, fees due or paid, paid all fees", () => {
    expect(asksAboutDues(rows("Fee arrears, if any"))).toBe(true);
    expect(asksAboutDues(rows("Fees due up to"))).toBe(true);
    expect(asksAboutDues(rows("Whether the pupil has paid all fees"))).toBe(true);
    expect(asksAboutDues(rows("Fees paid up to the month of"))).toBe(true);
  });

  // Part 46's first review of #1577, finding 2: these five wordings carried no note.
  it("the words may sit apart or in the other order: fees have been paid, all fees are paid, paid tuition fees, Fee(s) paid, cleared all fees", () => {
    expect(asksAboutDues(rows("Month up to which fees have been paid"))).toBe(true);
    expect(asksAboutDues(rows("Whether all fees are paid"))).toBe(true);
    expect(asksAboutDues(rows("Has the pupil paid tuition fees"))).toBe(true);
    expect(asksAboutDues(rows("Fee(s) paid up to"))).toBe(true);
    expect(asksAboutDues(rows("Whether the pupil has cleared all fees"))).toBe(true);
  });

  // Part 46's second review of #1577, finding 1: punctuation beside "fees" or "paid", and four more paying words, carried no note.
  it("punctuation between the words, and unpaid, payable, remitted or payment, still make a dues row", () => {
    expect(asksAboutDues(rows("School fees: paid up to"))).toBe(true);
    expect(asksAboutDues(rows("Fees (paid up to)"))).toBe(true);
    expect(asksAboutDues(rows("Fees, if any, due"))).toBe(true);
    expect(asksAboutDues(rows("Unpaid fees, if any"))).toBe(true);
    expect(asksAboutDues(rows("Fees payable up to"))).toBe(true);
    expect(asksAboutDues(rows("Month up to which fees were remitted"))).toBe(true);
    expect(asksAboutDues(rows("Fee/s paid up to"))).toBe(true);
    expect(asksAboutDues(rows("Date of last fee payment"))).toBe(true);
  });

  // Part 48's third review of #1577, finding 3: once every mark read as a space, a mark inside a word ("school's",
  // "up-to-date", "tuition/transport/hostel", "2026-27") made two words of it and used up the three-word gap.
  it("a mark inside a word does not use up the words allowed between \"fees\" and \"paid\": school's, up-to-date, tuition/transport/hostel, 2026-27", () => {
    expect(asksAboutDues(rows("Has the pupil paid the school's tuition fees"))).toBe(true);
    expect(asksAboutDues(rows("Has the pupil paid up-to-date school fees"))).toBe(true);
    expect(asksAboutDues(rows("Whether the pupil has paid all tuition/transport/hostel fees"))).toBe(true);
    expect(asksAboutDues(rows("Fees for 2026-27 session paid"))).toBe(true);
    expect(asksAboutDues(rows("Fees/charges paid"))).toBe(true);
  });

  it("a paying word reached only across \"concession\" is no dues row: \"Fee concession, if any, paid\"", () => {
    expect(asksAboutDues(rows("Fee concession, if any, paid"))).toBe(false);
    expect(asksAboutDues(rows("Paid concession on fees"))).toBe(false);
  });

  it("a certificate asking only about a fee concession, or nothing about fees, has no dues row", () => {
    expect(asksAboutDues(rows("Any fee concession availed of; if so, the nature of such concession"))).toBe(false);
    expect(asksAboutDues(rows("Whether in receipt of any fee concession", "Date of application for certificate", "Reason for leaving the school"))).toBe(false);
    expect(asksAboutDues(rows("Name of the pupil", "Reason for leaving the school"))).toBe(false);
    expect(asksAboutDues(null)).toBe(false);
  });

  it("words split across a chip still read as one line: \"paid school\" then \"dues\"", () => {
    const body = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Month up to which the pupil has paid school" }, fieldChip("child.name"), { type: "text", text: "dues" }] }] };
    expect(asksAboutDues(body)).toBe(true);
  });
});
